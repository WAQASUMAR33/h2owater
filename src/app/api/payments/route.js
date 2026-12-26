import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { calculateClosingBalance, createLedgerEntry, createPayableLedgerEntry } from '@/lib/ledger-helper';
import { getNextId } from '@/lib/id-helper';
import { initBranchScope, resolveUpdatedByUserId } from '@/lib/branch-server';
import { rejectIfDayClosed } from '@/lib/day-end-guard';
import { persistPaymentLedger, recalculateLedgerBalances } from '@/lib/payment-ledger-writer';
import { logActivity, AUDIT_ACTIONS, AUDIT_MODULES } from '@/lib/audit-logger';
import {
  LEDGER_AUDIT_CAUSE,
  logFinancePaymentLedgerCreate,
  logFinancePaymentLedgerUpdate,
  logLedgerAudit,
  logLedgerRowsDeleted,
} from '@/lib/ledger-audit';

// GET - Fetch all payments with related data
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;
    const accountId = searchParams.get('account_id') ? parseInt(searchParams.get('account_id')) : null;
    const type = searchParams.get('type');
    const status = searchParams.get('status');

    if (id) {
      // Fetch single payment
      const payment = await prisma.payment.findUnique({
        where: { payment_id: id },
        include: {
          account: {
            select: {
              cus_id: true,
              cus_name: true,
              cus_phone_no: true
            }
          },
          cash_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          bank_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          payment_details: {
            include: {
              account: {
                select: {
                  cus_id: true,
                  cus_name: true
                }
              }
            }
          },
          created_by_user: {
            select: {
              full_name: true,
              role: true
            }
          }
        }
      });

      if (!payment) {
        return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
      }

      return NextResponse.json(payment);
    } else {
      // Fetch all payments with filters
      const where = {};
      if (accountId) where.account_id = accountId;
      if (type) where.payment_type = type;
      if (status) where.status = status;

      const payments = await prisma.payment.findMany({
        where,
        include: {
          account: {
            select: {
              cus_id: true,
              cus_name: true,
              cus_phone_no: true
            }
          },
          cash_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          bank_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          created_by_user: {
            select: {
              full_name: true,
              role: true
            }
          }
        },
        orderBy: { created_at: 'desc' }
      });

      return NextResponse.json(payments);
    }
  } catch (error) {
    console.error('Error fetching payments:', error);
    return NextResponse.json({ error: 'Failed to fetch payments' }, { status: 500 });
  }
}

// POST - Create a new payment
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const dayClosed = await rejectIfDayClosed();
  if (dayClosed) return dayClosed;

  try {
    const body = await request.json();
    const {
      payment_date,
      payment_type,
      account_id,
      total_amount,
      discount_amount = 0,
      cash_account_id,
      cash_amount = 0,
      bank_account_id,
      bank_amount = 0,
      description,
      created_by
    } = body;

    // Validate required fields
    if (!payment_date || !payment_type || !account_id || parseFloat(total_amount) <= 0 || isNaN(parseFloat(total_amount))) {
      return NextResponse.json({ error: 'Missing required fields or invalid total amount' }, { status: 400 });
    }

    const validatedCreatedBy = await resolveUpdatedByUserId(request, created_by, prisma);
    if (!validatedCreatedBy) {
      return NextResponse.json(
        { error: 'Invalid user session. Please log in again and retry.' },
        { status: 400 }
      );
    }

    const netAmount = parseFloat(total_amount) - parseFloat(discount_amount);
    const totalPaymentAmount = parseFloat(cash_amount) + parseFloat(bank_amount);

    // Validate payment amounts
    if (Math.abs(netAmount - totalPaymentAmount) > 0.01) {
      return NextResponse.json({
        error: 'Payment amounts do not match net amount'
      }, { status: 400 });
    }

    // Affected accounts to load inside transaction for consistent opening balances
    const affectedAccountIds = Array.from(
      new Set(
        [
          parseInt(account_id, 10),
          cash_account_id ? parseInt(cash_account_id, 10) : null,
          bank_account_id ? parseInt(bank_account_id, 10) : null,
        ].filter(Boolean)
      )
    );

    // Use transaction to ensure atomic double-entry posting and accurate opening balances
    const result = await prisma.$transaction(
      async (tx) => {
        const accountBalances = await tx.customer.findMany({
          where: { cus_id: { in: affectedAccountIds } },
          select: {
            cus_id: true,
            cus_name: true,
            cus_balance: true,
            cus_category: true,
            customer_category: { select: { cus_cat_title: true } },
          },
        });

        const balanceMap = {};
        const categoryMap = {};
        const bankCashCategoryIds = new Set();
        accountBalances.forEach((acc) => {
          balanceMap[acc.cus_id] = parseFloat(acc.cus_balance || 0);
          categoryMap[acc.cus_id] = acc.cus_category;
          const catTitle = (acc.customer_category?.cus_cat_title || '').toLowerCase();
          if (catTitle.includes('cash') || catTitle.includes('bank')) {
            if (acc.cus_category) bankCashCategoryIds.add(acc.cus_category);
          }
        });

        const mainCustomer = accountBalances.find((acc) => acc.cus_id === parseInt(account_id, 10));
        const mainCustomerName = mainCustomer?.cus_name || '';

        // Universal formula: closing = opening - debit + credit
        // PAY (Debit Amount Form)     = Target DEBIT (-); Party target -> Counter Cash/Bank DEBIT (-); Cash/Bank target -> Counter CREDIT (+)
        // RECEIVE (Credit Amount Form) = Target CREDIT (+); Party target -> Counter Cash/Bank CREDIT (+); Cash/Bank target -> Counter DEBIT (-)
        const mainAccountIsBankOrCash = bankCashCategoryIds.has(categoryMap[parseInt(account_id, 10)]);

        // Create payment
        const payment = await tx.payment.create({
          data: {
            payment_date: new Date(payment_date),
            payment_type,
            account_id: parseInt(account_id),
            total_amount: parseFloat(total_amount),
            discount_amount: parseFloat(discount_amount),
            net_amount: netAmount,
            cash_account_id: cash_account_id ? parseInt(cash_account_id) : null,
            cash_amount: parseFloat(cash_amount),
            bank_account_id: bank_account_id ? parseInt(bank_account_id) : null,
            bank_amount: parseFloat(bank_amount),
            description,
            created_by: validatedCreatedBy
          }
        });

        const ledgerResult = await persistPaymentLedger(tx, {
          payment,
          payment_type,
          account_id,
          total_amount,
          discount_amount,
          netAmount,
          cash_account_id,
          cash_amount,
          bank_account_id,
          bank_amount,
          description,
          validatedCreatedBy,
          balanceMap,
          categoryMap,
          bankCashCategoryIds,
          mainCustomerName,
          mainAccountIsBankOrCash,
        });

        const paymentRecord = await tx.payment.findUnique({
          where: { payment_id: payment.payment_id },
          include: {
            account: {
              select: { cus_id: true, cus_name: true, cus_phone_no: true },
            },
            cash_account: {
              select: { cus_id: true, cus_name: true },
            },
            bank_account: {
              select: { cus_id: true, cus_name: true },
            },
            created_by_user: {
              select: { full_name: true, role: true },
            },
          },
        });

        return {
          ...paymentRecord,
          customer_opening_balance: ledgerResult.mainAccountEntry.opening_balance,
          customer_closing_balance: ledgerResult.mainAccountEntry.closing_balance,
          ledger_entries: ledgerResult.createdLedgerEntries,
          updated_balances: ledgerResult.updated_balances,
        };
      }, { timeout: 15000 });

    const actionDesc = result.payment_type === 'RECEIVE' ? 'Received from' : 'Paid to';
    const partyName = result.account?.cus_name || `Account #${result.account_id}`;
    logActivity({
      request,
      branchId: __branchScope.branchId,
      action: AUDIT_ACTIONS.CREATE,
      module: AUDIT_MODULES.PAYMENTS,
      entityId: result.payment_id,
      description: `Payment #${result.payment_id} (${result.payment_type}): Rs ${result.net_amount || 0} ${actionDesc} ${partyName}.`,
      details: {
        payment_id: result.payment_id,
        account_id: result.account_id,
        payment_type: result.payment_type,
        net_amount: result.net_amount,
        cash_amount: result.cash_amount,
        bank_amount: result.bank_amount,
      },
    }).catch(() => {});

    logFinancePaymentLedgerCreate({
      request,
      branchId: __branchScope.branchId,
      paymentRecord: result,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error creating payment:', error);
    return NextResponse.json({ error: 'Failed to create payment' }, { status: 500 });
  }
}

// PUT - Update payment transaction (full edit) or status-only
export async function PUT(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const dayClosed = await rejectIfDayClosed();
  if (dayClosed) return dayClosed;

  try {
    const body = await request.json();
    const {
      id,
      status,
      payment_date,
      payment_type,
      account_id,
      total_amount,
      discount_amount = 0,
      cash_account_id,
      cash_amount = 0,
      bank_account_id,
      bank_amount = 0,
      description,
      created_by,
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Payment ID is required' }, { status: 400 });
    }

    const paymentId = parseInt(id, 10);
    const isFullUpdate = payment_type && account_id != null && total_amount != null;

    if (!isFullUpdate) {
      if (!status) {
        return NextResponse.json({ error: 'Payment ID and status are required' }, { status: 400 });
      }
      const payment = await prisma.payment.update({
        where: { payment_id: paymentId },
        data: { status },
      });
      return NextResponse.json(payment);
    }

    if (!payment_date) {
      return NextResponse.json({ error: 'Payment date is required' }, { status: 400 });
    }

    const validatedCreatedBy = await resolveUpdatedByUserId(request, created_by, prisma);
    if (!validatedCreatedBy) {
      return NextResponse.json(
        { error: 'Invalid user session. Please log in again and retry.' },
        { status: 400 }
      );
    }

    const netAmount = parseFloat(total_amount) - parseFloat(discount_amount);
    const totalPaymentAmount = parseFloat(cash_amount) + parseFloat(bank_amount);
    if (Math.abs(netAmount - totalPaymentAmount) > 0.01) {
      return NextResponse.json({ error: 'Payment amounts do not match net amount' }, { status: 400 });
    }

    const existing = await prisma.payment.findUnique({ where: { payment_id: paymentId } });
    if (!existing) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    const billRefBeforeUpdate = `PAY-${paymentId}`;
    const ledgerRowsBeforePaymentUpdate = await prisma.ledger.findMany({
      where: { bill_no: billRefBeforeUpdate },
      orderBy: { l_id: 'asc' },
    });

    const affectedAccountIds = new Set([
      existing.account_id,
      existing.cash_account_id,
      existing.bank_account_id,
      parseInt(account_id),
      cash_account_id ? parseInt(cash_account_id) : null,
      bank_account_id ? parseInt(bank_account_id) : null,
    ].filter(Boolean));

    const result = await prisma.$transaction(async (tx) => {
      const billRef = `PAY-${paymentId}`;

      await tx.ledger.deleteMany({ where: { bill_no: billRef } });
      await tx.paymentDetail.deleteMany({ where: { payment_id: paymentId } });

      for (const cusId of affectedAccountIds) {
        await recalculateLedgerBalances(tx, cusId);
      }

      const payment = await tx.payment.update({
        where: { payment_id: paymentId },
        data: {
          payment_date: new Date(payment_date),
          payment_type,
          account_id: parseInt(account_id),
          total_amount: parseFloat(total_amount),
          discount_amount: parseFloat(discount_amount),
          net_amount: netAmount,
          cash_account_id: cash_account_id ? parseInt(cash_account_id) : null,
          cash_amount: parseFloat(cash_amount),
          bank_account_id: bank_account_id ? parseInt(bank_account_id) : null,
          bank_amount: parseFloat(bank_amount),
          description,
        },
      });

      const accountBalances = await tx.customer.findMany({
        where: { cus_id: { in: [...affectedAccountIds] } },
        select: {
          cus_id: true,
          cus_name: true,
          cus_balance: true,
          cus_category: true,
          customer_category: { select: { cus_cat_title: true } },
        },
      });

      const balanceMap = {};
      const categoryMap = {};
      const supplierAccountIds = new Set();
      const bankCashCategoryIds = new Set();
      accountBalances.forEach((acc) => {
        balanceMap[acc.cus_id] = parseFloat(acc.cus_balance || 0);
        categoryMap[acc.cus_id] = acc.cus_category;
        const catTitle = (acc.customer_category?.cus_cat_title || '').toLowerCase();
        if (catTitle.includes('supplier')) supplierAccountIds.add(acc.cus_id);
        if (catTitle.includes('cash') || catTitle.includes('bank')) {
          if (acc.cus_category) bankCashCategoryIds.add(acc.cus_category);
        }
      });

      const mainCustomer = accountBalances.find((acc) => acc.cus_id === parseInt(account_id));
      const mainCustomerName = mainCustomer?.cus_name || '';
      const mainAccountIsBankOrCash = bankCashCategoryIds.has(categoryMap[parseInt(account_id)]);

      const preservedCreatedAt =
        ledgerRowsBeforePaymentUpdate[0]?.created_at || existing.created_at || undefined;

      const ledgerResult = await persistPaymentLedger(tx, {
        payment,
        payment_type,
        account_id,
        total_amount,
        discount_amount,
        netAmount,
        cash_account_id,
        cash_amount,
        bank_account_id,
        bank_amount,
        description,
        validatedCreatedBy,
        balanceMap,
        categoryMap,
        bankCashCategoryIds,
        mainCustomerName,
        mainAccountIsBankOrCash,
        createdAt: preservedCreatedAt,
      });

      // Chronologically re-chain all affected accounts so preserved timestamps stay strictly ordered
      const recalcedBalances = {};
      for (const cusId of affectedAccountIds) {
        recalcedBalances[cusId] = await recalculateLedgerBalances(tx, cusId);
      }
      Object.assign(ledgerResult.updated_balances, recalcedBalances);

      const paymentRecord = await tx.payment.findUnique({
        where: { payment_id: payment.payment_id },
        include: {
          account: {
            select: { cus_id: true, cus_name: true, cus_phone_no: true },
          },
          cash_account: {
            select: { cus_id: true, cus_name: true },
          },
          bank_account: {
            select: { cus_id: true, cus_name: true },
          },
          created_by_user: {
            select: { full_name: true, role: true },
          },
        },
      });

      return {
        ...paymentRecord,
        customer_opening_balance: ledgerResult.mainAccountEntry.opening_balance,
        customer_closing_balance: ledgerResult.mainAccountEntry.closing_balance,
        ledger_entries: ledgerResult.createdLedgerEntries,
        updated_balances: ledgerResult.updated_balances,
      };
    }, { timeout: 20000 });

    const billRef = `PAY-${paymentId}`;
    const partyName = result.account?.cus_name || `Account #${result.account_id}`;

    logActivity({
      request,
      branchId: __branchScope.branchId,
      action: AUDIT_ACTIONS.UPDATE,
      module: AUDIT_MODULES.PAYMENTS,
      entityId: paymentId,
      description: `Payment #${paymentId} (${result.payment_type}) updated for ${partyName}. Net Rs ${result.net_amount ?? 0}.`,
      details: {
        payment_id: paymentId,
        payment_type: result.payment_type,
        account_id: result.account_id,
        net_amount: result.net_amount,
        cash_amount: result.cash_amount,
        bank_amount: result.bank_amount,
      },
    }).catch(() => {});

    logFinancePaymentLedgerUpdate({
      request,
      branchId: __branchScope.branchId,
      paymentRecord: result,
      rowsDeleted: ledgerRowsBeforePaymentUpdate,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error updating payment:', error);
    return NextResponse.json({ error: error.message || 'Failed to update payment' }, { status: 500 });
  }
}

// DELETE - Cancel payment
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const dayClosed = await rejectIfDayClosed();
  if (dayClosed) return dayClosed;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Payment ID is required' }, { status: 400 });
    }

    const paymentId = parseInt(id, 10);
    const billRef = `PAY-${paymentId}`;
    const ledgerBeforeCancel = await prisma.ledger.findMany({
      where: { bill_no: billRef },
      orderBy: { l_id: 'asc' },
    });

    let deletedPayment = null;
    const updatedBalances = {};

    // Use transaction to delete ledger rows, payment_details, and payment row, then recalculate all affected accounts
    await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { payment_id: paymentId },
        include: {
          payment_details: true,
          account: { select: { cus_id: true, cus_name: true } },
        },
      });

      if (!payment) {
        throw new Error('Payment not found');
      }

      deletedPayment = payment;

      // Collect all affected accounts (payment legs + any ledger rows for PAY-<id>)
      const affectedIds = new Set([
        payment.account_id,
        payment.cash_account_id,
        payment.bank_account_id,
        ...ledgerBeforeCancel.map((r) => r.cus_id),
      ].filter(Boolean));

      // Delete ledger rows for PAY-<id>, payment_details, and payments row
      await tx.ledger.deleteMany({ where: { bill_no: billRef } });
      await tx.paymentDetail.deleteMany({ where: { payment_id: paymentId } });
      await tx.payment.delete({ where: { payment_id: paymentId } });

      // Chronologically recalculate running balances & cus_balance on every affected account
      for (const cusId of affectedIds) {
        updatedBalances[cusId] = await recalculateLedgerBalances(tx, cusId);
      }
    }, { timeout: 20000 });

    logActivity({
      request,
      branchId: __branchScope.branchId,
      action: AUDIT_ACTIONS.DELETE,
      module: AUDIT_MODULES.PAYMENTS,
      entityId: id,
      description: `Payment #${id} (${deletedPayment?.payment_type || '?'}) was deleted and balances recalculated.`,
      details: { payment_id: id, payment_type: deletedPayment?.payment_type, account_id: deletedPayment?.account_id },
    }).catch(() => {});

    logLedgerAudit({
      request,
      branchId: __branchScope.branchId,
      action: AUDIT_ACTIONS.DELETE,
      cause: LEDGER_AUDIT_CAUSE.PAYMENT_CANCEL,
      entityId: billRef,
      description: `Payment #${paymentId} deleted (${deletedPayment?.payment_type || '?'}). Purged ${ledgerBeforeCancel.length} ledger row(s) for ${billRef}, deleted payment_details and payment row, and recalculated affected accounts.`,
      details: {
        payment_id: paymentId,
        payment_type: deletedPayment?.payment_type,
        account_id: deletedPayment?.account_id,
        account_name: deletedPayment?.account?.cus_name,
        updated_balances: updatedBalances,
        ledger_rows_deleted: ledgerBeforeCancel.map((r) => ({
          l_id: r.l_id,
          cus_id: r.cus_id,
          debit: r.debit_amount,
          credit: r.credit_amount,
        })),
      },
    });

    return NextResponse.json({
      message: 'Payment deleted successfully',
      payment_id: paymentId,
      updated_balances: updatedBalances,
    });
  } catch (error) {
    console.error('Error deleting payment:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete payment' }, { status: 500 });
  }
}