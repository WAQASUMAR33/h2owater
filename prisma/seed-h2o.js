const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  await prisma.branch.update({
    where: { branch_id: 1 },
    data: { branch_name: 'H2O Enjoy Water', address: '', phone: '' },
  });

  await prisma.businessBranding.upsert({
    where: { branch_id: 1 },
    update: {
      title: 'H2O Enjoy Water',
      title_short: 'H2O Enjoy Water',
      subtitle: 'Pure Drinking Water & Production ERP',
      title_urdu: 'ایچ ٹو او انجوائے واٹر',
      address: '',
      address_urdu: '',
      phone_1: '',
      phone_2: '',
      receipt_notes: 'Thank you for choosing H2O Enjoy Water.',
      receipt_footer: 'Thank you for your business!',
    },
    create: {
      branch_id: 1,
      title: 'H2O Enjoy Water',
      title_short: 'H2O Enjoy Water',
      subtitle: 'Pure Drinking Water & Production ERP',
      title_urdu: 'ایچ ٹو او انجوائے واٹر',
      address: '',
      address_urdu: '',
      phone_1: '',
      phone_2: '',
      receipt_notes: 'Thank you for choosing H2O Enjoy Water.',
      receipt_footer: 'Thank you for your business!',
    },
  });

  const hash = await bcrypt.hash('Admin@123', 10);
  await prisma.users.upsert({
    where: { email: 'admin@h2owater.com' },
    update: {
      full_name: 'H2O Admin',
      password: hash,
      role: 'BRANCH_SUPER_ADMIN',
      branch_id: 1,
      is_verified: true,
      status: 'ACTIVE',
    },
    create: {
      full_name: 'H2O Admin',
      email: 'admin@h2owater.com',
      password: hash,
      role: 'BRANCH_SUPER_ADMIN',
      branch_id: 1,
      is_verified: true,
      status: 'ACTIVE',
    },
  });

  // Remove sample hardware products/categories if present and no sales/purchases reference them
  try {
    await prisma.product.deleteMany({ where: { branch_id: 1 } });
    await prisma.subCategory.deleteMany({ where: { branch_id: 1 } });
    await prisma.categories.deleteMany({ where: { branch_id: 1 } });
  } catch (e) {
    console.warn('Skipped clearing sample products:', e.message);
  }

  console.log('H2O Enjoy Water DB initialized successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
