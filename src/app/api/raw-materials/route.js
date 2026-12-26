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

// GET /api/raw-materials
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') ? parseInt(searchParams.get('id'), 10) : null;
    const search = (searchParams.get('search') || '').trim();
    const category = (searchParams.get('category') || '').trim();
    const status = (searchParams.get('status') || '').trim();
    const lowStockOnly = searchParams.get('lowStock') === 'true';

    if (id) {
      const item = await prisma.rawMaterial.findFirst({
        where: { raw_material_id: id, branch_id: branchId },
        include: {
          updated_by_user: { select: { user_id: true, full_name: true, email: true } },
          _count: {
            select: {
              formula_items: true,
              purchase_details: true,
              stock_movements: true,
            },
          },
        },
      });
      if (!item) return errorResponse('Raw material not found', 404);
      return NextResponse.json(item);
    }

    const where = { branch_id: branchId };
    if (category && category !== 'ALL') where.category = category;
    if (status && status !== 'ALL') where.status = status;
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { code: { contains: search } },
        { category: { contains: search } },
        { description: { contains: search } },
      ];
    }

    let items = await prisma.rawMaterial.findMany({
      where,
      include: {
        updated_by_user: { select: { user_id: true, full_name: true } },
        _count: {
          select: {
            formula_items: true,
            purchase_details: true,
          },
        },
      },
      orderBy: [{ name: 'asc' }],
    });

    if (lowStockOnly) {
      items = items.filter(
        (m) => parseFloat(m.stock_quantity || 0) <= parseFloat(m.low_stock_quantity || 0)
      );
    }

    return NextResponse.json(items);
  } catch (err) {
    console.error('GET /api/raw-materials error:', err);
    return errorResponse(err?.message || 'Failed to load raw materials', 500);
  }
}

// POST /api/raw-materials
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const userId = getUserIdFromRequest(request);
    const body = await request.json();

    const name = String(body?.name || '').trim();
    if (!name) return errorResponse('Raw material name is required');

    const code = body?.code != null && String(body.code).trim() !== '' ? String(body.code).trim() : null;
    const category = body?.category != null && String(body.category).trim() !== '' ? String(body.category).trim() : 'General';
    const unit = String(body?.unit || 'pcs').trim() || 'pcs';
    const costPrice = parseFloat(body?.cost_price ?? 0);
    const stockQuantity = parseFloat(body?.stock_quantity ?? 0);
    const lowStockQuantity = parseFloat(body?.low_stock_quantity ?? 10);
    const description = body?.description != null ? String(body.description).trim() : null;
    const status = body?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

    if (!Number.isFinite(costPrice) || costPrice < 0) {
      return errorResponse('Cost price must be a valid non-negative number');
    }
    if (!Number.isFinite(stockQuantity)) {
      return errorResponse('Opening stock must be a valid number');
    }
    if (!Number.isFinite(lowStockQuantity) || lowStockQuantity < 0) {
      return errorResponse('Low stock alert threshold must be a valid non-negative number');
    }

    const created = await prisma.$transaction(async (tx) => {
      const rm = await tx.rawMaterial.create({
        data: {
          branch_id: branchId,
          name,
          code,
          category,
          unit,
          cost_price: costPrice,
          stock_quantity: stockQuantity,
          low_stock_quantity: lowStockQuantity,
          description: description || null,
          status,
          updated_by: userId,
        },
      });

      if (stockQuantity !== 0) {
        await tx.rawMaterialStockMovement.create({
          data: {
            branch_id: branchId,
            raw_material_id: rm.raw_material_id,
            movement_type: 'OPENING',
            quantity_change: stockQuantity,
            previous_stock: 0,
            new_stock: stockQuantity,
            unit_cost: costPrice,
            reference_type: 'OPENING',
            reference_id: rm.raw_material_id,
            notes: 'Opening stock on raw material creation',
            created_by: userId,
          },
        });
      }

      return rm;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error('POST /api/raw-materials error:', err);
    return errorResponse(err?.message || 'Failed to create raw material', 500);
  }
}

// PUT /api/raw-materials
export async function PUT(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const userId = getUserIdFromRequest(request);
    const body = await request.json();

    const id = parseInt(body?.raw_material_id ?? body?.id, 10);
    if (!id || Number.isNaN(id)) return errorResponse('Raw material ID is required');

    const existing = await prisma.rawMaterial.findFirst({
      where: { raw_material_id: id, branch_id: branchId },
    });
    if (!existing) return errorResponse('Raw material not found', 404);

    const name = body?.name != null ? String(body.name).trim() : existing.name;
    if (!name) return errorResponse('Raw material name cannot be empty');

    const code = body?.code !== undefined ? (String(body.code || '').trim() || null) : existing.code;
    const category = body?.category !== undefined ? (String(body.category || '').trim() || 'General') : existing.category;
    const unit = body?.unit !== undefined ? (String(body.unit || 'pcs').trim() || 'pcs') : existing.unit;
    const costPrice = body?.cost_price !== undefined ? parseFloat(body.cost_price) : parseFloat(existing.cost_price);
    const lowStockQuantity = body?.low_stock_quantity !== undefined
      ? parseFloat(body.low_stock_quantity)
      : parseFloat(existing.low_stock_quantity);
    const description = body?.description !== undefined ? (String(body.description || '').trim() || null) : existing.description;
    const status = body?.status !== undefined ? (body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') : existing.status;

    const prevStock = parseFloat(existing.stock_quantity || 0);
    const nextStock = body?.stock_quantity !== undefined ? parseFloat(body.stock_quantity) : prevStock;

    if (!Number.isFinite(costPrice) || costPrice < 0) return errorResponse('Invalid cost price');
    if (!Number.isFinite(lowStockQuantity) || lowStockQuantity < 0) return errorResponse('Invalid low stock quantity');
    if (!Number.isFinite(nextStock)) return errorResponse('Invalid stock quantity');

    const updated = await prisma.$transaction(async (tx) => {
      const rm = await tx.rawMaterial.update({
        where: { raw_material_id: id },
        data: {
          name,
          code,
          category,
          unit,
          cost_price: costPrice,
          stock_quantity: nextStock,
          low_stock_quantity: lowStockQuantity,
          description,
          status,
          updated_by: userId,
        },
      });

      const delta = nextStock - prevStock;
      if (Math.abs(delta) > 1e-9) {
        await tx.rawMaterialStockMovement.create({
          data: {
            branch_id: branchId,
            raw_material_id: id,
            movement_type: 'ADJUSTMENT',
            quantity_change: delta,
            previous_stock: prevStock,
            new_stock: nextStock,
            unit_cost: costPrice,
            reference_type: 'ADJUSTMENT',
            reference_id: id,
            notes: 'Stock updated from raw material edit form',
            created_by: userId,
          },
        });
      }

      return rm;
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error('PUT /api/raw-materials error:', err);
    return errorResponse(err?.message || 'Failed to update raw material', 500);
  }
}

// DELETE /api/raw-materials?id=...
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get('id'), 10);
    if (!id || Number.isNaN(id)) return errorResponse('Raw material ID is required');

    const existing = await prisma.rawMaterial.findFirst({
      where: { raw_material_id: id, branch_id: branchId },
      include: {
        _count: {
          select: {
            formula_items: true,
            purchase_details: true,
            production_consumptions: true,
          },
        },
      },
    });

    if (!existing) return errorResponse('Raw material not found', 404);

    if (existing._count.formula_items > 0) {
      return errorResponse(
        `Cannot delete "${existing.name}" because it is used in ${existing._count.formula_items} product formula(s). Remove it from formulas first or mark it Inactive.`,
        400
      );
    }
    if (existing._count.purchase_details > 0 || existing._count.production_consumptions > 0) {
      return errorResponse(
        `Cannot delete "${existing.name}" because it has purchase or production history. Mark it Inactive instead.`,
        400
      );
    }

    await prisma.rawMaterial.delete({ where: { raw_material_id: id } });
    return NextResponse.json({ message: 'Raw material deleted successfully' });
  } catch (err) {
    console.error('DELETE /api/raw-materials error:', err);
    return errorResponse(err?.message || 'Failed to delete raw material', 500);
  }
}
