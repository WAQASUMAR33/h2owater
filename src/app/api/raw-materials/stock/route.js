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

// GET /api/raw-materials/stock
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const rawMaterialId = searchParams.get('raw_material_id')
      ? parseInt(searchParams.get('raw_material_id'), 10)
      : null;
    const movementType = (searchParams.get('movement_type') || '').trim();
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '100', 10) || 100, 1), 500);

    const materials = await prisma.rawMaterial.findMany({
      where: { branch_id: branchId },
      orderBy: [{ name: 'asc' }],
    });

    const movementWhere = { branch_id: branchId };
    if (rawMaterialId && !Number.isNaN(rawMaterialId)) {
      movementWhere.raw_material_id = rawMaterialId;
    }
    if (movementType && movementType !== 'ALL') {
      movementWhere.movement_type = movementType;
    }

    const movements = await prisma.rawMaterialStockMovement.findMany({
      where: movementWhere,
      include: {
        raw_material: { select: { raw_material_id: true, name: true, code: true, unit: true } },
        created_by_user: { select: { user_id: true, full_name: true } },
      },
      orderBy: [{ created_at: 'desc' }, { movement_id: 'desc' }],
      take: limit,
    });

    let totalValue = 0;
    let lowStockCount = 0;
    let outOrNegativeCount = 0;

    for (const m of materials) {
      const qty = parseFloat(m.stock_quantity || 0);
      const low = parseFloat(m.low_stock_quantity || 0);
      const cost = parseFloat(m.cost_price || 0);
      if (qty > 0) totalValue += qty * cost;
      if (qty <= 0) outOrNegativeCount += 1;
      else if (qty <= low) lowStockCount += 1;
    }

    return NextResponse.json({
      summary: {
        totalMaterials: materials.length,
        totalStockValue: Number(totalValue.toFixed(2)),
        lowStockCount,
        outOrNegativeCount,
      },
      materials,
      movements,
    });
  } catch (err) {
    console.error('GET /api/raw-materials/stock error:', err);
    return errorResponse(err?.message || 'Failed to load raw material stock', 500);
  }
}

// POST /api/raw-materials/stock — manual stock adjustment
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const userId = getUserIdFromRequest(request);
    const body = await request.json();

    const rawMaterialId = parseInt(body?.raw_material_id, 10);
    const adjustmentType = String(body?.adjustment_type || 'SET').toUpperCase();
    const quantity = parseFloat(body?.quantity);
    const notes = String(body?.notes || '').trim() || 'Manual stock adjustment';

    if (!rawMaterialId || Number.isNaN(rawMaterialId)) {
      return errorResponse('Raw material is required');
    }
    if (!Number.isFinite(quantity)) {
      return errorResponse('Valid quantity is required');
    }
    if (!['SET', 'ADD', 'SUBTRACT'].includes(adjustmentType)) {
      return errorResponse('Adjustment type must be SET, ADD, or SUBTRACT');
    }
    if ((adjustmentType === 'ADD' || adjustmentType === 'SUBTRACT') && quantity <= 0) {
      return errorResponse('Quantity must be greater than zero for ADD or SUBTRACT');
    }

    const result = await prisma.$transaction(async (tx) => {
      const rm = await tx.rawMaterial.findFirst({
        where: { raw_material_id: rawMaterialId, branch_id: branchId },
      });
      if (!rm) throw new Error('Raw material not found');

      const prevStock = parseFloat(rm.stock_quantity || 0);
      let newStock = prevStock;
      if (adjustmentType === 'SET') newStock = quantity;
      else if (adjustmentType === 'ADD') newStock = prevStock + quantity;
      else if (adjustmentType === 'SUBTRACT') newStock = prevStock - quantity;

      const delta = newStock - prevStock;

      const updated = await tx.rawMaterial.update({
        where: { raw_material_id: rawMaterialId },
        data: {
          stock_quantity: newStock,
          updated_by: userId,
        },
      });

      const movement = await tx.rawMaterialStockMovement.create({
        data: {
          branch_id: branchId,
          raw_material_id: rawMaterialId,
          movement_type: 'ADJUSTMENT',
          quantity_change: delta,
          previous_stock: prevStock,
          new_stock: newStock,
          unit_cost: rm.cost_price,
          reference_type: 'ADJUSTMENT',
          reference_id: rawMaterialId,
          notes,
          created_by: userId,
        },
      });

      return { material: updated, movement };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error('POST /api/raw-materials/stock error:', err);
    return errorResponse(err?.message || 'Failed to adjust raw material stock', 500);
  }
}
