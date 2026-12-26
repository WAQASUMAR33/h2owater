import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

function formatBillLabel(sale) {
  if (!sale) return '';
  const bt = String(sale.bill_type || '').toUpperCase();
  const prefix = bt === 'BILL' ? 'B' : bt === 'ORDER' ? 'O' : bt === 'QUOTATION' ? 'Q' : '#';
  const num = sale.bill_number ?? sale.sale_id;
  return num ? `${prefix}-${num}` : `#${sale.sale_id || ''}`;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const cusId = parseInt(searchParams.get('cus_id') || '', 10);
    if (!Number.isFinite(cusId) || cusId <= 0) {
      return NextResponse.json({ success: true, cus_id: null, rates: {} });
    }

    const rawProIds = [
      ...(searchParams.get('pro_ids') || '').split(','),
      searchParams.get('pro_id') || '',
    ]
      .map((v) => parseInt(String(v).trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);

    const proIds = Array.from(new Set(rawProIds));
    if (proIds.length === 0) {
      return NextResponse.json({ success: true, cus_id: cusId, rates: {} });
    }

    const excludeSaleId = parseInt(searchParams.get('exclude_sale_id') || '', 10);
    const excludeFilter =
      Number.isFinite(excludeSaleId) && excludeSaleId > 0
        ? { sale_id: { not: excludeSaleId } }
        : {};

    // Fetch recent billed/ordered/quoted lines for this customer & requested products
    const rows = await prisma.saleDetail.findMany({
      where: {
        cus_id: cusId,
        pro_id: { in: proIds },
        sale: {
          bill_type: { in: ['BILL', 'ORDER', 'QUOTATION'] },
          ...excludeFilter,
        },
      },
      orderBy: [{ created_at: 'desc' }, { sale_detail_id: 'desc' }],
      select: {
        sale_detail_id: true,
        pro_id: true,
        unit_rate: true,
        qnty: true,
        created_at: true,
        sale: {
          select: {
            sale_id: true,
            bill_number: true,
            bill_type: true,
            sale_mode: true,
            created_at: true,
          },
        },
      },
      take: Math.min(proIds.length * 15, 500),
    });

    // Prefer actual BILL / ORDER rate over QUOTATION if both exist; within each tier pick most recent
    const rates = {};
    const fallbackQuotes = {};

    for (const row of rows) {
      const pid = Number(row.pro_id);
      const bt = String(row.sale?.bill_type || '').toUpperCase();
      const entry = {
        pro_id: pid,
        unit_rate: parseFloat(row.unit_rate || 0),
        qnty: parseFloat(row.qnty || 0),
        sale_id: row.sale?.sale_id ?? null,
        bill_number: row.sale?.bill_number ?? null,
        bill_type: bt,
        bill_label: formatBillLabel(row.sale),
        sale_mode: row.sale?.sale_mode || 'RETAIL',
        date: row.sale?.created_at || row.created_at || null,
      };

      if (bt === 'BILL' || bt === 'ORDER') {
        if (!rates[pid]) {
          rates[pid] = entry;
        }
      } else if (bt === 'QUOTATION') {
        if (!fallbackQuotes[pid]) {
          fallbackQuotes[pid] = entry;
        }
      }
    }

    for (const pid of proIds) {
      if (!rates[pid] && fallbackQuotes[pid]) {
        rates[pid] = fallbackQuotes[pid];
      }
    }

    return NextResponse.json({
      success: true,
      cus_id: cusId,
      rates,
    });
  } catch (err) {
    console.error('GET /api/sales/last-rate error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load last customer rates', rates: {} },
      { status: 500 }
    );
  }
}
