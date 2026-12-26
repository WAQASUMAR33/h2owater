import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { initBranchScope, resolveBranchId } from '@/lib/branch-server';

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

// GET /api/product-formulas?pro_id=...
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const proId = searchParams.get('pro_id') ? parseInt(searchParams.get('pro_id'), 10) : null;

    if (proId && !Number.isNaN(proId)) {
      const items = await prisma.productFormulaItem.findMany({
        where: { branch_id: branchId, pro_id: proId },
        include: {
          raw_material: true,
        },
        orderBy: [{ formula_item_id: 'asc' }],
      });
      return NextResponse.json(items);
    }

    const products = await prisma.product.findMany({
      where: { branch_id: branchId },
      include: {
        category: { select: { cat_id: true, cat_name: true } },
        sub_category: { select: { sub_cat_id: true, sub_cat_name: true } },
        formula_items: {
          where: { branch_id: branchId },
          include: {
            raw_material: true,
          },
          orderBy: [{ formula_item_id: 'asc' }],
        },
      },
      orderBy: [{ pro_title: 'asc' }],
    });

    const enriched = products.map((p) => {
      const estimatedCost = (p.formula_items || []).reduce((sum, fi) => {
        const qty = parseFloat(fi.quantity_per_unit || 0);
        const cost = parseFloat(fi.raw_material?.cost_price || 0);
        return sum + qty * cost;
      }, 0);
      return {
        ...p,
        estimated_unit_cost: Number(estimatedCost.toFixed(2)),
      };
    });

    return NextResponse.json(enriched);
  } catch (err) {
    console.error('GET /api/product-formulas error:', err);
    return errorResponse(err?.message || 'Failed to load product formulas', 500);
  }
}

// POST or PUT /api/product-formulas — save/replace complete formula for a product
async function saveFormula(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const userId = getUserIdFromRequest(request);
    const body = await request.json();

    const proId = parseInt(body?.pro_id, 10);
    if (!proId || Number.isNaN(proId)) {
      return errorResponse('Final product (pro_id) is required');
    }

    const product = await prisma.product.findFirst({
      where: { pro_id: proId, branch_id: branchId },
    });
    if (!product) return errorResponse('Final product not found', 404);

    const items = Array.isArray(body?.items) ? body.items : [];
    const seen = new Set();
    const cleaned = [];

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const rmId = parseInt(row?.raw_material_id, 10);
      const qty = parseFloat(row?.quantity_per_unit);
      if (!rmId || Number.isNaN(rmId)) {
        return errorResponse(`Row ${i + 1}: Please select a raw material`);
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        return errorResponse(`Row ${i + 1}: Quantity per unit must be greater than zero`);
      }
      if (seen.has(rmId)) {
        return errorResponse('Duplicate raw material in formula. Combine quantities into a single row.');
      }
      seen.add(rmId);
      cleaned.push({
        raw_material_id: rmId,
        quantity_per_unit: qty,
        unit: row?.unit ? String(row.unit).trim() : null,
        notes: row?.notes ? String(row.notes).trim() : null,
      });
    }

    const saved = await prisma.$transaction(async (tx) => {
      await tx.productFormulaItem.deleteMany({
        where: { branch_id: branchId, pro_id: proId },
      });

      if (cleaned.length > 0) {
        const rmList = await tx.rawMaterial.findMany({
          where: {
            branch_id: branchId,
            raw_material_id: { in: cleaned.map((c) => c.raw_material_id) },
          },
        });
        const rmMap = new Map(rmList.map((r) => [r.raw_material_id, r]));

        for (const c of cleaned) {
          const rm = rmMap.get(c.raw_material_id);
          if (!rm) throw new Error(`Raw material #${c.raw_material_id} not found`);
          await tx.productFormulaItem.create({
            data: {
              branch_id: branchId,
              pro_id: proId,
              raw_material_id: c.raw_material_id,
              quantity_per_unit: c.quantity_per_unit,
              unit: c.unit || rm.unit,
              notes: c.notes,
              updated_by: userId,
            },
          });
        }
      }

      return tx.productFormulaItem.findMany({
        where: { branch_id: branchId, pro_id: proId },
        include: { raw_material: true },
        orderBy: [{ formula_item_id: 'asc' }],
      });
    });

    return NextResponse.json({
      message: 'Product formula saved successfully',
      pro_id: proId,
      items: saved,
    });
  } catch (err) {
    console.error('SAVE /api/product-formulas error:', err);
    return errorResponse(err?.message || 'Failed to save product formula', 500);
  }
}

export async function POST(request) {
  return saveFormula(request);
}

export async function PUT(request) {
  return saveFormula(request);
}

// DELETE /api/product-formulas?pro_id=... OR ?formula_item_id=...
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const formulaItemId = searchParams.get('formula_item_id')
      ? parseInt(searchParams.get('formula_item_id'), 10)
      : null;
    const proId = searchParams.get('pro_id') ? parseInt(searchParams.get('pro_id'), 10) : null;

    if (formulaItemId && !Number.isNaN(formulaItemId)) {
      await prisma.productFormulaItem.deleteMany({
        where: { formula_item_id: formulaItemId, branch_id: branchId },
      });
      return NextResponse.json({ message: 'Formula item removed' });
    }

    if (proId && !Number.isNaN(proId)) {
      await prisma.productFormulaItem.deleteMany({
        where: { pro_id: proId, branch_id: branchId },
      });
      return NextResponse.json({ message: 'Product formula cleared' });
    }

    return errorResponse('Provide formula_item_id or pro_id to delete');
  } catch (err) {
    console.error('DELETE /api/product-formulas error:', err);
    return errorResponse(err?.message || 'Failed to delete formula', 500);
  }
}
