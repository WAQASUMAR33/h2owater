const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function nextId(modelName, idField) {
  const result = await prisma[modelName].aggregate({ _max: { [idField]: true } });
  return (result._max[idField] || 0) + 1;
}

async function ensureCategory(branchId, name, code) {
  let cat = await prisma.categories.findFirst({ where: { cat_code: code } });
  if (!cat) {
    cat = await prisma.categories.create({
      data: {
        cat_id: await nextId('categories', 'cat_id'),
        branch_id: branchId,
        cat_name: name,
        cat_code: code,
      },
    });
    console.log(`  + category: ${name}`);
  }
  let sub = await prisma.subCategory.findFirst({ where: { cat_id: cat.cat_id } });
  if (!sub) {
    const subId = await nextId('subCategory', 'sub_cat_id');
    sub = await prisma.subCategory.create({
      data: {
        sub_cat_id: subId,
        branch_id: branchId,
        cat_id: cat.cat_id,
        sub_cat_name: 'General',
        sub_cat_code: `GEN-${cat.cat_id}-${subId}`,
      },
    });
  }
  return { cat, sub };
}

async function ensureProduct(branchId, storeId, catId, subCatId, p) {
  let prod = await prisma.product.findFirst({
    where: { branch_id: branchId, pro_title: p.title },
  });
  if (!prod) {
    prod = await prisma.product.create({
      data: {
        pro_id: await nextId('product', 'pro_id'),
        branch_id: branchId,
        cat_id: catId,
        sub_cat_id: subCatId,
        pro_title: p.title,
        pro_description: p.description,
        pro_cost_price: p.cost,
        pro_sale_price: p.sale,
        pro_baser_price: p.wholesale,
        pro_crate: 0,
        pro_stock_qnty: p.stock,
        low_stock_quantity: p.lowStock,
        pro_unit: 'liter',
        pro_packing: p.packing,
      },
    });
    console.log(`  + product: ${p.title} (stock: ${p.stock} liter)`);
  }
  await prisma.storeStock.upsert({
    where: { store_id_pro_id: { store_id: storeId, pro_id: prod.pro_id } },
    update: { stock_quantity: prod.pro_stock_qnty },
    create: {
      store_id: storeId,
      pro_id: prod.pro_id,
      stock_quantity: prod.pro_stock_qnty,
      min_stock: p.lowStock,
      max_stock: 0,
    },
  });
  return prod;
}

async function ensureRawMaterial(branchId, rm) {
  let existing = await prisma.rawMaterial.findFirst({
    where: { branch_id: branchId, name: rm.name },
  });
  if (!existing) {
    existing = await prisma.rawMaterial.create({
      data: {
        branch_id: branchId,
        name: rm.name,
        description: rm.description,
        unit: rm.unit,
        cost_price: rm.cost,
        stock_quantity: rm.stock,
        low_stock_quantity: rm.lowStock,
        status: 'ACTIVE',
      },
    });
    await prisma.rawMaterialStockMovement.create({
      data: {
        branch_id: branchId,
        raw_material_id: existing.raw_material_id,
        movement_type: 'OPENING',
        quantity_change: rm.stock,
        previous_stock: 0,
        new_stock: rm.stock,
        unit_cost: rm.cost,
        reference_type: 'OPENING',
        reference_id: existing.raw_material_id,
        notes: 'Initial demo opening stock',
      },
    });
    console.log(`  + raw material: ${rm.name} (${rm.stock} ${rm.unit})`);
  }
  return existing;
}

async function ensureAccount(branchId, { name, categoryTitle, typeTitle, phone, address }) {
  const existing = await prisma.customer.findFirst({ where: { branch_id: branchId, cus_name: name } });
  if (existing) return existing;
  const cat = await prisma.customerCategory.findFirst({ where: { cus_cat_title: categoryTitle } });
  const type = await prisma.customerType.findFirst({ where: { cus_type_title: typeTitle } });
  if (!cat || !type) return null;
  const created = await prisma.customer.create({
    data: {
      cus_id: await nextId('customer', 'cus_id'),
      branch_id: branchId,
      cus_name: name,
      cus_category: cat.cus_cat_id,
      cus_type: type.cus_type_id,
      cus_phone_no: phone,
      cus_address: address,
      cus_balance: 0,
    },
  });
  console.log(`  + account: ${name} (${typeTitle})`);
  return created;
}

async function main() {
  const branchId = 1;
  const mainStore = await prisma.store.findFirst({ where: { branch_id: branchId }, orderBy: { storeid: 'asc' } });
  if (!mainStore) throw new Error('Main Store not found. Run master data seed first.');
  const storeId = mainStore.storeid;

  console.log('🌊 Seeding H2O Enjoy Water demo data...\n');

  // 1. Water Categories
  const cat19L = await ensureCategory(branchId, '19L Dispenser Bottles', 'H2O-19L');
  const catPet = await ensureCategory(branchId, 'PET Mineral Water', 'H2O-PET');
  const catPack = await ensureCategory(branchId, 'Mineral Water Packs', 'H2O-PACK');

  // 2. Final Water Products
  const p19L = await ensureProduct(branchId, storeId, cat19L.cat.cat_id, cat19L.sub.sub_cat_id, {
    title: 'H2O 19L Dispenser Bottle',
    description: '19 Liter purified mineral drinking water bottle',
    cost: 65,
    sale: 220,
    wholesale: 180,
    stock: 120,
    lowStock: 25,
    packing: '19L Returnable Bottle',
  });
  const p15L = await ensureProduct(branchId, storeId, catPack.cat.cat_id, catPack.sub.sub_cat_id, {
    title: 'H2O 1.5L Bottle (Pack of 6)',
    description: 'Shrink-wrapped pack of 6 x 1.5 Liter bottles',
    cost: 210,
    sale: 420,
    wholesale: 360,
    stock: 85,
    lowStock: 20,
    packing: '6 x 1.5L Shrink Pack',
  });
  const p500ml = await ensureProduct(branchId, storeId, catPack.cat.cat_id, catPack.sub.sub_cat_id, {
    title: 'H2O 500ml Bottle (Pack of 12)',
    description: 'Shrink-wrapped pack of 12 x 500ml bottles',
    cost: 190,
    sale: 380,
    wholesale: 320,
    stock: 150,
    lowStock: 30,
    packing: '12 x 500ml Shrink Pack',
  });
  const p6L = await ensureProduct(branchId, storeId, catPet.cat.cat_id, catPet.sub.sub_cat_id, {
    title: 'H2O 6L Family Bottle',
    description: '6 Liter family-size mineral water bottle with handle',
    cost: 55,
    sale: 140,
    wholesale: 115,
    stock: 60,
    lowStock: 15,
    packing: '6L Single Bottle',
  });
  const p19Refill = await ensureProduct(branchId, storeId, cat19L.cat.cat_id, cat19L.sub.sub_cat_id, {
    title: 'H2O 19L Refill Bottle',
    description: '19 Liter sanitized refill mineral water bottle',
    cost: 40,
    sale: 160,
    wholesale: 130,
    stock: 200,
    lowStock: 40,
    packing: '19L Refill Exchange',
  });
  const p1LPack = await ensureProduct(branchId, storeId, catPack.cat.cat_id, catPack.sub.sub_cat_id, {
    title: 'H2O 1L Bottle (Pack of 12)',
    description: 'Shrink-wrapped carton pack of 12 x 1 Liter bottles',
    cost: 290,
    sale: 580,
    wholesale: 500,
    stock: 95,
    lowStock: 20,
    packing: '12 x 1L Shrink Pack',
  });
  const p330mlPack = await ensureProduct(branchId, storeId, catPack.cat.cat_id, catPack.sub.sub_cat_id, {
    title: 'H2O 330ml Event Bottle (Pack of 24)',
    description: 'Mini 330ml mineral water bottles for offices & events',
    cost: 240,
    sale: 480,
    wholesale: 410,
    stock: 110,
    lowStock: 25,
    packing: '24 x 330ml Pack',
  });
  const p15Single = await ensureProduct(branchId, storeId, catPet.cat.cat_id, catPet.sub.sub_cat_id, {
    title: 'H2O 1.5L Single Bottle',
    description: '1.5 Liter single retail mineral water bottle',
    cost: 36,
    sale: 80,
    wholesale: 65,
    stock: 180,
    lowStock: 35,
    packing: '1.5L Single Bottle',
  });

  // 3. Raw Materials
  const rm19Cap = await ensureRawMaterial(branchId, {
    name: '19L Blue Cap & Seal',
    description: 'Food-grade 55mm dispenser cap with inner seal',
    unit: 'pcs',
    cost: 8,
    stock: 1200,
    lowStock: 200,
  });
  const rm15Preform = await ensureRawMaterial(branchId, {
    name: '1.5L PET Preform (32g)',
    description: 'Clear food-grade PET preform for 1.5L bottles',
    unit: 'pcs',
    cost: 18,
    stock: 3000,
    lowStock: 500,
  });
  const rm500Preform = await ensureRawMaterial(branchId, {
    name: '500ml PET Preform (16g)',
    description: 'Clear food-grade PET preform for 500ml bottles',
    unit: 'pcs',
    cost: 9.5,
    stock: 5000,
    lowStock: 800,
  });
  const rmPetCap = await ensureRawMaterial(branchId, {
    name: 'PET Bottle Cap (28mm)',
    description: 'Blue 28mm tamper-evident cap for 500ml & 1.5L bottles',
    unit: 'pcs',
    cost: 2.5,
    stock: 8000,
    lowStock: 1000,
  });
  const rmLabel = await ensureRawMaterial(branchId, {
    name: 'H2O Waterproof Label',
    description: 'Printed BOPP waterproof wrap-around bottle label',
    unit: 'pcs',
    cost: 2,
    stock: 10000,
    lowStock: 1500,
  });
  const rmShrink = await ensureRawMaterial(branchId, {
    name: 'Shrink Film Roll (LDPE)',
    description: 'Heat-shrink packaging film for 6-pack & 12-pack bundles',
    unit: 'kg',
    cost: 480,
    stock: 250,
    lowStock: 30,
  });
  const rmMineral = await ensureRawMaterial(branchId, {
    name: 'Mineral Premix (Ca/Mg/K)',
    description: 'Balanced food-grade drinking water mineral blend',
    unit: 'kg',
    cost: 1200,
    stock: 80,
    lowStock: 10,
  });
  const rm19Bottle = await ensureRawMaterial(branchId, {
    name: '19L Empty PC Bottle (New)',
    description: 'Heavy-duty polycarbonate 19L dispenser bottle',
    unit: 'pcs',
    cost: 520,
    stock: 350,
    lowStock: 50,
  });
  const rm1LPreform = await ensureRawMaterial(branchId, {
    name: '1L PET Preform (24g)',
    description: 'Clear food-grade PET preform for 1L bottles',
    unit: 'pcs',
    cost: 13.5,
    stock: 4000,
    lowStock: 600,
  });
  const rm330Preform = await ensureRawMaterial(branchId, {
    name: '330ml PET Preform (12g)',
    description: 'Clear food-grade PET preform for 330ml event bottles',
    unit: 'pcs',
    cost: 7.5,
    stock: 6000,
    lowStock: 1000,
  });
  const rmNeckSleeve = await ensureRawMaterial(branchId, {
    name: '19L Neck Shrink Sleeve',
    description: 'Tamper-evident heat-shrink neck seal for 19L bottles',
    unit: 'pcs',
    cost: 3.5,
    stock: 2500,
    lowStock: 400,
  });
  const rmAntiscalant = await ensureRawMaterial(branchId, {
    name: 'RO Membrane Antiscalant',
    description: 'Food-grade RO plant membrane protection chemical',
    unit: 'liter',
    cost: 650,
    stock: 45,
    lowStock: 10,
  });

  // 4. Product Formulas (BOM)
  const formulas = [
    {
      product: p19L,
      items: [
        { rm: rm19Cap, qty: 1 },
        { rm: rmLabel, qty: 1 },
        { rm: rmMineral, qty: 0.005 },
      ],
    },
    {
      product: p15L,
      items: [
        { rm: rm15Preform, qty: 6 },
        { rm: rmPetCap, qty: 6 },
        { rm: rmLabel, qty: 6 },
        { rm: rmShrink, qty: 0.04 },
        { rm: rmMineral, qty: 0.002 },
      ],
    },
    {
      product: p500ml,
      items: [
        { rm: rm500Preform, qty: 12 },
        { rm: rmPetCap, qty: 12 },
        { rm: rmLabel, qty: 12 },
        { rm: rmShrink, qty: 0.035 },
        { rm: rmMineral, qty: 0.0015 },
      ],
    },
    {
      product: p6L,
      items: [
        { rm: rm19Cap, qty: 1 },
        { rm: rmLabel, qty: 1 },
        { rm: rmMineral, qty: 0.002 },
      ],
    },
    {
      product: p19Refill,
      items: [
        { rm: rm19Cap, qty: 1 },
        { rm: rmNeckSleeve, qty: 1 },
        { rm: rmMineral, qty: 0.005 },
      ],
    },
    {
      product: p1LPack,
      items: [
        { rm: rm1LPreform, qty: 12 },
        { rm: rmPetCap, qty: 12 },
        { rm: rmLabel, qty: 12 },
        { rm: rmShrink, qty: 0.045 },
        { rm: rmMineral, qty: 0.003 },
      ],
    },
    {
      product: p330mlPack,
      items: [
        { rm: rm330Preform, qty: 24 },
        { rm: rmPetCap, qty: 24 },
        { rm: rmLabel, qty: 24 },
        { rm: rmShrink, qty: 0.04 },
        { rm: rmMineral, qty: 0.002 },
      ],
    },
    {
      product: p15Single,
      items: [
        { rm: rm15Preform, qty: 1 },
        { rm: rmPetCap, qty: 1 },
        { rm: rmLabel, qty: 1 },
        { rm: rmMineral, qty: 0.0005 },
      ],
    },
  ];

  for (const f of formulas) {
    for (const item of f.items) {
      await prisma.productFormulaItem.upsert({
        where: {
          branch_id_pro_id_raw_material_id: {
            branch_id: branchId,
            pro_id: f.product.pro_id,
            raw_material_id: item.rm.raw_material_id,
          },
        },
        update: { quantity_per_unit: item.qty, unit: item.rm.unit },
        create: {
          branch_id: branchId,
          pro_id: f.product.pro_id,
          raw_material_id: item.rm.raw_material_id,
          quantity_per_unit: item.qty,
          unit: item.rm.unit,
        },
      });
    }
    console.log(`  + formula set for: ${f.product.pro_title} (${f.items.length} raw materials)`);
  }

  // 5. Realistic Water-Plant Suppliers & Customers
  await ensureAccount(branchId, {
    name: 'Pak PET Preforms Pvt Ltd',
    categoryTitle: 'Supplier',
    typeTitle: 'Supplier',
    phone: '0300-1122334',
    address: 'Sundar Industrial Estate, Lahore',
  });
  await ensureAccount(branchId, {
    name: 'Crystal Caps & Labels',
    categoryTitle: 'Supplier',
    typeTitle: 'Supplier',
    phone: '0321-4455667',
    address: 'Kot Lakhpat Industrial Area, Lahore',
  });
  await ensureAccount(branchId, {
    name: 'Al-Madina Water Mart',
    categoryTitle: 'Customer',
    typeTitle: 'Customer',
    phone: '0301-7788990',
    address: 'Main Boulevard, Gulberg',
  });
  await ensureAccount(branchId, {
    name: 'City Superstore',
    categoryTitle: 'Customer',
    typeTitle: 'Customer',
    phone: '0333-5566778',
    address: 'Model Town Link Road',
  });

  // 6. Sample Production Batch (if none exist yet)
  const existingBatches = await prisma.productionBatch.count({ where: { branch_id: branchId } });
  if (existingBatches === 0) {
    const qtyProduced = 50;
    const batchNo = 'PRD-DEMO-001';
    const formulaItems = await prisma.productFormulaItem.findMany({
      where: { branch_id: branchId, pro_id: p15L.pro_id },
      include: { raw_material: true },
    });

    let totalCost = 0;
    const plan = formulaItems.map((fi) => {
      const perUnit = parseFloat(fi.quantity_per_unit);
      const consumed = Number((perUnit * qtyProduced).toFixed(4));
      const unitCost = parseFloat(fi.raw_material.cost_price);
      const lineCost = Number((consumed * unitCost).toFixed(2));
      const before = parseFloat(fi.raw_material.stock_quantity);
      const after = Number((before - consumed).toFixed(4));
      totalCost += lineCost;
      return { fi, perUnit, consumed, unitCost, lineCost, before, after };
    });

    const batch = await prisma.productionBatch.create({
      data: {
        branch_id: branchId,
        batch_no: batchNo,
        production_date: new Date(),
        pro_id: p15L.pro_id,
        store_id: storeId,
        quantity_produced: qtyProduced,
        total_raw_material_cost: Number(totalCost.toFixed(2)),
        unit_production_cost: Number((totalCost / qtyProduced).toFixed(2)),
        had_low_stock_warning: false,
        notes: 'Initial demo production batch (50 packs of 1.5L)',
      },
    });

    for (const item of plan) {
      await prisma.rawMaterial.update({
        where: { raw_material_id: item.fi.raw_material_id },
        data: { stock_quantity: item.after },
      });
      await prisma.productionConsumption.create({
        data: {
          production_id: batch.production_id,
          raw_material_id: item.fi.raw_material_id,
          quantity_per_unit: item.perUnit,
          total_quantity_consumed: item.consumed,
          unit: item.fi.unit || item.fi.raw_material.unit,
          unit_cost: item.unitCost,
          total_cost: item.lineCost,
          stock_before: item.before,
          stock_after: item.after,
        },
      });
      await prisma.rawMaterialStockMovement.create({
        data: {
          branch_id: branchId,
          raw_material_id: item.fi.raw_material_id,
          movement_type: 'PRODUCTION',
          quantity_change: -item.consumed,
          previous_stock: item.before,
          new_stock: item.after,
          unit_cost: item.unitCost,
          reference_type: 'PRODUCTION',
          reference_id: batch.production_id,
          notes: `Demo batch ${batchNo} (${qtyProduced} packs of ${p15L.pro_title})`,
        },
      });
    }

    await prisma.product.update({
      where: { pro_id: p15L.pro_id },
      data: { pro_stock_qnty: { increment: qtyProduced } },
    });
    await prisma.storeStock.update({
      where: { store_id_pro_id: { store_id: storeId, pro_id: p15L.pro_id } },
      data: { stock_quantity: { increment: qtyProduced } },
    });
    console.log(`  + production batch: ${batchNo} (${qtyProduced} packs of ${p15L.pro_title})`);
  }

  console.log('\n✅ H2O Enjoy Water demo data seeded successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Demo seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
