import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { initBranchScope, resolveBranchId } from '@/lib/branch-server';
import { updateStoreStock } from '@/lib/storeStock';

function errorResponse(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getUserIdFromRequest(request) {
  try {
    const raw = request.headers.get('x-user-json');
    if (!raw) return null;
    const u = JSON.parse(raw);
    const id = parseInt(u?.user_id ?? u?.id, 10);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

async function generateBatchNo(tx, branchId, dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  const prefix = `PRD-${y}${m}${d}-`;
  const existing = await tx.productionBatch.findMany({
    where: {
      branch_id: branchId,
      batch_no: { startsWith: prefix },
    },
    select: { batch_no: true },
  });
  let maxSeq = 0;
  for (const row of existing) {
    const suffix = parseInt(String(row.batch_no).slice(prefix.length), 10);
    if (Number.isFinite(suffix) && suffix > maxSeq) maxSeq = suffix;
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

// GET /api/production
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const proId = searchParams.get('pro_id') ? parseInt(searchParams.get('pro_id'), 10) : null;
    const storeId = searchParams.get('store_id') ? parseInt(searchParams.get('store_id'), 10) : null;
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '100', 10) || 100, 1), 500);

    const where = { branch_id: branchId };
    if (proId && !Number.isNaN(proId)) where.pro_id = proId;
    if (storeId && !Number.isNaN(storeId)) where.store_id = storeId;
    if (dateFrom || dateTo) {
      where.production_date = {};
      if (dateFrom) where.production_date.gte = new Date(`${dateFrom}T00:00:00`);
      if (dateTo) where.production_date.lte = new Date(`${dateTo}T23:59:59.999`);
    }

    const batches = await prisma.productionBatch.findMany({
      where,
      include: {
        product: { select: { pro_id: true, pro_title: true, pro_unit: true, pro_stock_qnty: true } },
        store: { select: { storeid: true, store_name: true } },
        created_by_user: { select: { user_id: true, full_name: true } },
        consumptions: {
          include: {
            raw_material: { select: { raw_material_id: true, name: true, code: true, unit: true, stock_quantity: true } },
          },
          orderBy: [{ consumption_id: 'asc' }],
        },
      },
      orderBy: [{ production_date: 'desc' }, { production_id: 'desc' }],
      take: limit,
    });

    return NextResponse.json(batches);
  } catch (err) {
    console.error('GET /api/production error:', err);
    return errorResponse(err?.message || 'Failed to load production history', 500);
  }
}

// POST /api/production — manufacture final product & deduct raw materials per formula
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const userId = getUserIdFromRequest(request);
    const body = await request.json();

    const proId = parseInt(body?.pro_id, 10);
    const storeId = parseInt(body?.store_id, 10);
    const quantityProduced = parseFloat(body?.quantity_produced);
    const notes = body?.notes ? String(body.notes).trim() : null;
    const productionDate = body?.production_date ? new Date(body.production_date) : new Date();

    if (!proId || Number.isNaN(proId)) return errorResponse('Please select a final product');
    if (!storeId || Number.isNaN(storeId)) return errorResponse('Please select a destination store');
    if (!Number.isFinite(quantityProduced) || quantityProduced <= 0) {
      return errorResponse('Quantity produced must be greater than zero');
    }

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { pro_id: proId, branch_id: branchId },
      });
      if (!product) throw new Error('Final product not found');

      const store = await tx.store.findFirst({
        where: { storeid: storeId, branch_id: branchId },
      });
      if (!store) throw new Error('Selected store not found');

      const formulaItems = await tx.productFormulaItem.findMany({
        where: { branch_id: branchId, pro_id: proId },
        include: { raw_material: true },
        orderBy: [{ formula_item_id: 'asc' }],
      });

      if (!formulaItems || formulaItems.length === 0) {
        throw new Error(
          `No raw material formula found for "${product.pro_title}". Please configure its formula first on the Product Formula page.`
        );
      }

      const batchNo = body?.batch_no?.trim() || (await generateBatchNo(tx, branchId, productionDate));

      let totalRawMaterialCost = 0;
      let hadLowStockWarning = false;
      const shortages = [];
      const consumptionPlan = [];

      for (const fi of formulaItems) {
        const rm = fi.raw_material;
        const qtyPerUnit = parseFloat(fi.quantity_per_unit || 0);
        const totalConsumed = Number((qtyPerUnit * quantityProduced).toFixed(4));
        const unitCost = parseFloat(rm.cost_price || 0);
        const lineCost = Number((totalConsumed * unitCost).toFixed(2));
        const stockBefore = parseFloat(rm.stock_quantity || 0);
        const stockAfter = Number((stockBefore - totalConsumed).toFixed(4));

        if (stockAfter < 0) {
          hadLowStockWarning = true;
          shortages.push({
            raw_material_id: rm.raw_material_id,
            name: rm.name,
            unit: fi.unit || rm.unit,
            required: totalConsumed,
            available: stockBefore,
            deficit: Number(Math.abs(stockAfter).toFixed(4)),
          });
        }

        totalRawMaterialCost += lineCost;
        consumptionPlan.push({
          rm,
          qtyPerUnit,
          totalConsumed,
          unit: fi.unit || rm.unit,
          unitCost,
          lineCost,
          stockBefore,
          stockAfter,
        });
      }

      totalRawMaterialCost = Number(totalRawMaterialCost.toFixed(2));
      const unitProductionCost = Number((totalRawMaterialCost / quantityProduced).toFixed(2));

      // 1. Create production batch
      const batch = await tx.productionBatch.create({
        data: {
          branch_id: branchId,
          batch_no: batchNo,
          production_date: productionDate,
          pro_id: proId,
          store_id: storeId,
          quantity_produced: quantityProduced,
          total_raw_material_cost: totalRawMaterialCost,
          unit_production_cost: unitProductionCost,
          had_low_stock_warning: hadLowStockWarning,
          notes,
          created_by: userId,
        },
      });

      // 2. Deduct raw materials & record consumptions + stock movements
      for (const item of consumptionPlan) {
        await tx.rawMaterial.update({
          where: { raw_material_id: item.rm.raw_material_id },
          data: {
            stock_quantity: item.stockAfter,
            updated_by: userId,
          },
        });

        await tx.productionConsumption.create({
          data: {
            production_id: batch.production_id,
            raw_material_id: item.rm.raw_material_id,
            quantity_per_unit: item.qtyPerUnit,
            total_quantity_consumed: item.totalConsumed,
            unit: item.unit,
            unit_cost: item.unitCost,
            total_cost: item.lineCost,
            stock_before: item.stockBefore,
            stock_after: item.stockAfter,
          },
        });

        await tx.rawMaterialStockMovement.create({
          data: {
            branch_id: branchId,
            raw_material_id: item.rm.raw_material_id,
            movement_type: 'PRODUCTION',
            quantity_change: -item.totalConsumed,
            previous_stock: item.stockBefore,
            new_stock: item.stockAfter,
            unit_cost: item.unitCost,
            reference_type: 'PRODUCTION',
            reference_id: batch.production_id,
            notes: `Consumed for ${batchNo} (${quantityProduced} ${product.pro_unit || 'pcs'} of ${product.pro_title})`,
            created_by: userId,
          },
        });
      }

      // 3. Increment final product stock (both StoreStock and Product.pro_stock_qnty)
      await updateStoreStock(storeId, proId, quantityProduced, 'increment', userId, tx);
      await tx.product.update({
        where: { pro_id: proId },
        data: {
          pro_stock_qnty: { increment: quantityProduced },
          updated_by: userId,
        },
      });

      const fullBatch = await tx.productionBatch.findUnique({
        where: { production_id: batch.production_id },
        include: {
          product: { select: { pro_id: true, pro_title: true, pro_unit: true, pro_stock_qnty: true } },
          store: { select: { storeid: true, store_name: true } },
          created_by_user: { select: { user_id: true, full_name: true } },
          consumptions: {
            include: {
              raw_material: { select: { raw_material_id: true, name: true, unit: true, stock_quantity: true } },
            },
          },
        },
      });

      return { batch: fullBatch, shortages };
    }, { timeout: 20000 });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error('POST /api/production error:', err);
    const status = err?.message?.includes('formula') || err?.message?.includes('not found') ? 400 : 500;
    return errorResponse(err?.message || 'Failed to record production batch', status);
  }
}

// DELETE /api/production?id=... — reverse & delete a production batch
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const userId = getUserIdFromRequest(request);
    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get('id'), 10);
    if (!id || Number.isNaN(id)) return errorResponse('Production batch ID is required');

    await prisma.$transaction(async (tx) => {
      const batch = await tx.productionBatch.findFirst({
        where: { production_id: id, branch_id: branchId },
        include: {
          product: true,
          consumptions: { include: { raw_material: true } },
        },
      });
      if (!batch) throw new Error('Production batch not found');

      // 1. Restore raw materials
      for (const c of batch.consumptions) {
        const rm = c.raw_material;
        const restoreQty = parseFloat(c.total_quantity_consumed || 0);
        const prevStock = parseFloat(rm.stock_quantity || 0);
        const newStock = Number((prevStock + restoreQty).toFixed(4));

        await tx.rawMaterial.update({
          where: { raw_material_id: rm.raw_material_id },
          data: { stock_quantity: newStock, updated_by: userId },
        });

        await tx.rawMaterialStockMovement.create({
          data: {
            branch_id: branchId,
            raw_material_id: rm.raw_material_id,
            movement_type: 'PRODUCTION_REVERSAL',
            quantity_change: restoreQty,
            previous_stock: prevStock,
            new_stock: newStock,
            unit_cost: c.unit_cost,
            reference_type: 'PRODUCTION',
            reference_id: batch.production_id,
            notes: `Reversed production batch ${batch.batch_no}`,
            created_by: userId,
          },
        });
      }

      // 2. Decrement final product stock
      const qtyProduced = parseFloat(batch.quantity_produced || 0);
      await updateStoreStock(batch.store_id, batch.pro_id, qtyProduced, 'decrement', userId, tx);
      await tx.product.update({
        where: { pro_id: batch.pro_id },
        data: {
          pro_stock_qnty: { decrement: qtyProduced },
          updated_by: userId,
        },
      });

      // 3. Delete batch (cascades consumptions)
      await tx.productionBatch.delete({ where: { production_id: id } });
    }, { timeout: 20000 });

    return NextResponse.json({ message: 'Production batch reversed and deleted successfully' });
  } catch (err) {
    console.error('DELETE /api/production error:', err);
    return errorResponse(err?.message || 'Failed to delete production batch', 500);
  }
}
