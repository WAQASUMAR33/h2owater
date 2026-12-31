import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getNextId } from '@/lib/id-helper';
import { updateStoreStock } from '@/lib/storeStock';
import { resolveBranchId, mergeBranchWhere, withBranchData } from '@/lib/branch-server';
import { initBranchScope } from '@/lib/branch-server';

// Helper for JSON errors
function errorResponse(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function ensureProductBrandColumn() {
  try {
    const cols = await prisma.$queryRawUnsafe(`SHOW COLUMNS FROM products LIKE 'pro_brand'`);
    if (!Array.isArray(cols) || cols.length === 0) {
      await prisma.$executeRawUnsafe(`ALTER TABLE products ADD COLUMN pro_brand VARCHAR(120) NULL AFTER pro_title`);
    }
  } catch (e) {
    console.warn('pro_brand column check skipped:', e?.message || e);
  }
}

async function fetchBrandMap(branchId, proId = null) {
  try {
    const rows = proId
      ? await prisma.$queryRawUnsafe(`SELECT pro_id, pro_brand FROM products WHERE pro_id = ?`, Number(proId))
      : await prisma.$queryRawUnsafe(`SELECT pro_id, pro_brand FROM products WHERE branch_id = ?`, Number(branchId));
    const map = new Map();
    if (Array.isArray(rows)) {
      for (const r of rows) {
        map.set(Number(r.pro_id), r.pro_brand ?? '');
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

async function saveProductBrand(proId, brandValue) {
  const normalized = brandValue != null && String(brandValue).trim() !== '' ? String(brandValue).trim() : null;
  try {
    await ensureProductBrandColumn();
    await prisma.$executeRawUnsafe(`UPDATE products SET pro_brand = ? WHERE pro_id = ?`, normalized, Number(proId));
  } catch (e) {
    console.warn('Failed to persist pro_brand:', e?.message || e);
  }
  return normalized;
}

// ========================================
// GET — Get all products with relational data
// ========================================
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;
    const categoryId = searchParams.get('categoryId') ? parseInt(searchParams.get('categoryId')) : null;
    const subCategoryId = searchParams.get('subCategoryId') ? parseInt(searchParams.get('subCategoryId')) : null;

    if (id) {
      // Get single product
      const product = await prisma.product.findFirst({
        where: { pro_id: id, branch_id: branchId },
        include: {
          category: {
            select: {
              cat_id: true,
              cat_name: true,
              cat_code: true
            }
          },
          sub_category: {
            select: {
              sub_cat_id: true,
              sub_cat_name: true,
              sub_cat_code: true
            }
          },
          updated_by_user: {
            select: {
              user_id: true,
              full_name: true,
              email: true,
              role: true
            }
          }
        },
      });

      if (!product) return errorResponse('Product not found', 404);
      return NextResponse.json({ ...product, pro_brand: product.pro_brand ?? '' });
    }

    // Build where clause for filtering
    let whereClause = mergeBranchWhere(branchId, {});
    if (categoryId) whereClause.cat_id = categoryId;
    if (subCategoryId) whereClause.sub_cat_id = subCategoryId;

    // Get all products with relational data
    const isDropdown = searchParams.get('dropdown') === 'true' || searchParams.get('minimal') === 'true';
    if (isDropdown) {
      const skipStoreStocks = searchParams.get('noStoreStock') === 'true';
      const dropdownSelect = {
        pro_id: true,
        pro_title: true,
        pro_cost_price: true,
        pro_sale_price: true,
        pro_baser_price: true,
        pro_crate: true,
        pro_unit: true,
        pro_packing: true,
        pro_stock_qnty: true,
        ...(skipStoreStocks
          ? {}
          : {
              store_stocks: {
                select: {
                  store_id: true,
                  stock_quantity: true
                }
              }
            })
      };
      const products = await prisma.product.findMany({
        where: whereClause,
        select: dropdownSelect,
        orderBy: { created_at: 'desc' }
      });
      const brandMap = await fetchBrandMap(branchId);
      return NextResponse.json(products.map((p) => ({ ...p, pro_brand: brandMap.get(p.pro_id) ?? p.pro_brand ?? '' })));
    }

    try {
      const products = await prisma.product.findMany({
        where: whereClause,
        include: {
          category: {
            select: {
              cat_id: true,
              cat_name: true,
              cat_code: true
            }
          },
          sub_category: {
            select: {
              sub_cat_id: true,
              sub_cat_name: true,
              sub_cat_code: true
            }
          },
          updated_by_user: {
            select: {
              user_id: true,
              full_name: true,
              email: true,
              role: true
            }
          },
          store_stocks: {
            select: {
              store_id: true,
              stock_quantity: true
            }
          }
        },
        orderBy: { created_at: 'desc' },
      });

      return NextResponse.json(products.map((p) => ({ ...p, pro_brand: p.pro_brand ?? '' })));
    } catch (includeError) {
      console.error('❌ Error with include:', includeError);
      // Fallback to simple query
      const products = await prisma.product.findMany({
        where: whereClause,
        orderBy: { created_at: 'desc' },
      });
      return NextResponse.json(products.map((p) => ({ ...p, pro_brand: p.pro_brand ?? '' })));
    }
  } catch (err) {
    console.error('❌ Error fetching products:', err);
    return NextResponse.json([]);
  }
}

async function resolveSubCategoryId(branchId, catId, providedSubCatId, userId) {
  const parsedCatId = parseInt(catId, 10);
  if (providedSubCatId) {
    const sub = await prisma.subCategory.findUnique({
      where: { sub_cat_id: parseInt(providedSubCatId, 10) },
    });
    if (sub && sub.cat_id === parsedCatId) {
      return sub.sub_cat_id;
    }
  }
  const existing = await prisma.subCategory.findFirst({
    where: { cat_id: parsedCatId },
    orderBy: { sub_cat_id: 'asc' },
  });
  if (existing) return existing.sub_cat_id;

  const nextSubId = await getNextId('subCategory', 'sub_cat_id');
  const created = await prisma.subCategory.create({
    data: withBranchData(branchId, {
      sub_cat_id: nextSubId,
      cat_id: parsedCatId,
      sub_cat_name: 'General',
      sub_cat_code: `GEN-${parsedCatId}-${nextSubId}`,
      updated_by: userId || null,
    }),
  });
  return created.sub_cat_id;
}

// ========================================
// POST — Create a new product
// ========================================
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    console.log('✅ POST method called');
    
    const body = await request.json();
    console.log('✅ Request body received');
    
    // Simple validation
    if (!body.pro_title?.trim()) return errorResponse('Product title is required');
    
    // Get or create user
    let user = await prisma.users.findFirst();
    if (!user) {
      user = await prisma.users.create({
        data: {
          email: 'admin@example.com',
          full_name: 'System Administrator',
          password: 'hashedpassword',
          role: 'ADMIN',
          is_verified: true,
          status: 'ACTIVE'
        }
      });
    }

    // Validation for required fields
    if (!body.cat_id) return errorResponse('Category is required');
    if (!body.pro_title || !body.pro_title.trim()) return errorResponse('Product title is required');

    // Verify category exists
    const category = await prisma.categories.findUnique({
      where: { cat_id: parseInt(body.cat_id) }
    });
    if (!category) return errorResponse('Invalid category selected');

    // Auto-resolve or create default subcategory when omitted
    const resolvedSubCatId = await resolveSubCategoryId(branchId, body.cat_id, body.sub_cat_id, user.user_id);

    const pro_id = body.pro_id || await getNextId('product', 'pro_id');

    // Create new product with provided data
    const newProduct = await prisma.product.create({
      data: withBranchData(branchId, {
        pro_id,
        cat_id: parseInt(body.cat_id),
        sub_cat_id: resolvedSubCatId,
        pro_title: body.pro_title.trim(),
        pro_description: body.pro_description?.trim() || '',
        pro_cost_price: parseFloat(body.pro_cost_price) || 0,
        pro_sale_price: parseFloat(body.pro_sale_price) || 0,
        pro_baser_price: parseFloat(body.pro_baser_price) || 0,
        pro_crate: parseFloat(body.pro_crate) || 0,
        pro_stock_qnty: parseInt(body.pro_stock_qnty) || 0,
        low_stock_quantity: body.low_stock_quantity !== undefined ? parseInt(body.low_stock_quantity) || 10 : 10,
        pro_unit: body.pro_unit?.trim() || 'liter',
        pro_packing: body.pro_packing?.trim() || null,
        updated_by: user.user_id,
      })
    });

    let targetStoreId = body.store_id ? parseInt(body.store_id, 10) : null;
    if (!targetStoreId && (parseFloat(newProduct.pro_stock_qnty) || 0) > 0) {
      const defaultStore = await prisma.store.findFirst({
        where: { branch_id: branchId },
        orderBy: { storeid: 'asc' },
        select: { storeid: true },
      });
      targetStoreId = defaultStore?.storeid || null;
    }

    if (targetStoreId) {
      await updateStoreStock(
        targetStoreId,
        newProduct.pro_id,
        parseFloat(newProduct.pro_stock_qnty) || 0,
        'set',
        user.user_id
      );
    }

    const createdProductWithRelations = await prisma.product.findUnique({
      where: { pro_id: newProduct.pro_id },
      include: {
        category: {
          select: {
            cat_id: true,
            cat_name: true,
            cat_code: true
          }
        },
        sub_category: {
          select: {
            sub_cat_id: true,
            sub_cat_name: true,
            sub_cat_code: true
          }
        },
        updated_by_user: {
          select: {
            user_id: true,
            full_name: true,
            email: true,
            role: true
          }
        },
        store_stocks: {
          select: {
            store_id: true,
            stock_quantity: true
          }
        }
      }
    });

    const savedBrand = await saveProductBrand(newProduct.pro_id, body.pro_brand);

    console.log('✅ Product created successfully');
    return NextResponse.json({ ...createdProductWithRelations, pro_brand: savedBrand ?? '' }, { status: 201 });
  } catch (err) {
    console.error('❌ Error creating product:', err);
    return errorResponse('Failed to create product', 500);
  }
}

// ========================================
// PUT — Update a product
// ========================================
export async function PUT(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const body = await request.json();
    
    if (!body.id) return errorResponse('Product ID is required');

    // Get or create user
    let user = await prisma.users.findFirst();
    if (!user) {
      user = await prisma.users.create({
        data: {
          email: 'admin@example.com',
          full_name: 'System Administrator',
          password: 'hashedpassword',
          role: 'ADMIN',
          is_verified: true,
          status: 'ACTIVE'
        }
      });
    }

    // Prepare update data (preserve explicit 0 values and decimals)
    const parseOptFloat = (v) => (v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)) ? parseFloat(v) : undefined);
    const parseOptInt = (v) => (v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)) ? parseInt(v, 10) : undefined);

    const updateData = {
      pro_title: body.pro_title !== undefined ? body.pro_title?.trim() : undefined,
      pro_description: body.pro_description !== undefined ? body.pro_description?.trim() : undefined,
      pro_cost_price: parseOptFloat(body.pro_cost_price),
      pro_sale_price: parseOptFloat(body.pro_sale_price),
      pro_baser_price: parseOptFloat(body.pro_baser_price),
      pro_crate: parseOptFloat(body.pro_crate),
      pro_stock_qnty: parseOptFloat(body.pro_stock_qnty),
      low_stock_quantity: parseOptInt(body.low_stock_quantity),
      pro_unit: body.pro_unit !== undefined ? body.pro_unit?.trim() : undefined,
      pro_packing: body.pro_packing !== undefined ? (body.pro_packing?.trim() || null) : undefined,
      updated_by: user.user_id,
    };

    // Handle category (and optional subcategory) updates if provided
    if (body.cat_id) {
      const category = await prisma.categories.findUnique({
        where: { cat_id: parseInt(body.cat_id) }
      });
      if (!category) return errorResponse('Invalid category selected');

      const branchIdForPut = resolveBranchId(request);
      updateData.cat_id = parseInt(body.cat_id);
      updateData.sub_cat_id = await resolveSubCategoryId(branchIdForPut, body.cat_id, body.sub_cat_id, user.user_id);
    }

    const updatedProduct = await prisma.product.update({
      where: { pro_id: body.id },
      data: updateData,
      include: {
        category: {
          select: {
            cat_id: true,
            cat_name: true,
            cat_code: true
          }
        },
        sub_category: {
          select: {
            sub_cat_id: true,
            sub_cat_name: true,
            sub_cat_code: true
          }
        },
        updated_by_user: {
          select: {
            user_id: true,
            full_name: true,
            email: true,
            role: true
          }
        },
        store_stocks: {
          select: {
            store_id: true,
            stock_quantity: true
          }
        }
      }
    });

    const savedBrand = body.pro_brand !== undefined
      ? await saveProductBrand(updatedProduct.pro_id, body.pro_brand)
      : (await fetchBrandMap(updatedProduct.branch_id, updatedProduct.pro_id)).get(updatedProduct.pro_id) ?? '';

    if (body.pro_stock_qnty !== undefined && body.pro_stock_qnty !== null && body.pro_stock_qnty !== '') {
      let targetStoreId = body.store_id ? parseInt(body.store_id, 10) : null;
      if (!targetStoreId || Number.isNaN(targetStoreId)) {
        const defaultStore = await prisma.store.findFirst({
          where: { branch_id: updatedProduct.branch_id },
          orderBy: { storeid: 'asc' },
          select: { storeid: true },
        });
        targetStoreId = defaultStore?.storeid || null;
      }
      if (targetStoreId) {
        await updateStoreStock(
          targetStoreId,
          updatedProduct.pro_id,
          parseFloat(updatedProduct.pro_stock_qnty) || 0,
          'set',
          user.user_id
        );
      }

      const finalProduct = await prisma.product.findUnique({
        where: { pro_id: updatedProduct.pro_id },
        include: {
          category: {
            select: {
              cat_id: true,
              cat_name: true,
              cat_code: true
            }
          },
          sub_category: {
            select: {
              sub_cat_id: true,
              sub_cat_name: true,
              sub_cat_code: true
            }
          },
          updated_by_user: {
            select: {
              user_id: true,
              full_name: true,
              email: true,
              role: true
            }
          },
          store_stocks: {
            select: {
              store_id: true,
              stock_quantity: true
            }
          }
        }
      });
      return NextResponse.json({ ...finalProduct, pro_brand: savedBrand ?? '' });
    }

    return NextResponse.json({ ...updatedProduct, pro_brand: savedBrand ?? '' });
  } catch (err) {
    console.error('❌ Error updating product:', err);
    return errorResponse('Failed to update product', 500);
  }
}

// ========================================
// DELETE — Delete a product
// ========================================
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;

  if (!id) return errorResponse('Product ID is required');

  try {
    // Check if product exists
    const existing = await prisma.product.findUnique({
      where: { pro_id: id },
    });

    if (!existing) return errorResponse('Product not found', 404);

    // Clean up dependent records in parallel and delete product cleanly
    await prisma.$transaction(
      async (tx) => {
        const batches = await tx.productionBatch.findMany({
          where: { pro_id: id },
          select: { production_id: true },
        });
        const batchIds = batches.map((b) => b.production_id);

        if (batchIds.length > 0) {
          await tx.productionConsumption.deleteMany({ where: { production_id: { in: batchIds } } });
          await tx.productionBatch.deleteMany({ where: { production_id: { in: batchIds } } });
        }

        await Promise.all([
          tx.storeStock.deleteMany({ where: { pro_id: id } }),
          tx.productFormulaItem.deleteMany({ where: { pro_id: id } }),
          tx.saleDetail.deleteMany({ where: { pro_id: id } }),
          tx.saleReturnDetail.deleteMany({ where: { pro_id: id } }),
          tx.purchaseDetail.deleteMany({ where: { pro_id: id } }),
          tx.purchaseReturnDetail.deleteMany({ where: { pro_id: id } }),
          tx.holdBillDetail.deleteMany({ where: { pro_id: id } }),
          tx.stockTransferDetail.deleteMany({ where: { pro_id: id } }),
        ]);

        await tx.product.delete({ where: { pro_id: id } });
      },
      { maxWait: 15000, timeout: 30000 }
    );

    return NextResponse.json({ message: 'Product deleted successfully' });
  } catch (err) {
    console.error('❌ Error deleting product:', err);
    return errorResponse(err?.message || 'Failed to delete product', 500);
  }
}