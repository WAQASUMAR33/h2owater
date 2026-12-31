'use client';

import { TailwindDateInput } from '../components/date-filter-input';
import { useState, useEffect, useMemo } from 'react';
import { 
  Calendar,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Receipt,
  CreditCard,
  Package,
  ShoppingCart,
  Clock,
  CheckCircle,
  AlertTriangle,
  Printer,
  ArrowLeft,
  ArrowRight,
  Search,
  BarChart3,
  PieChart,
  RefreshCw,
  Calculator,
  Lock,
  Unlock,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Wallet,
  Building2,
  Check,
  Info,
  Scale,
  ShoppingBag,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  ShieldCheck,
  Layers,
  Droplets,
  Factory,
  FlaskConical,
  FileText
} from 'lucide-react';
import DashboardLayout from '../components/dashboard-layout';
import { hasDayEndProfitSummaryAccess } from '@/lib/staff-access';
import { getPkDateString, shiftPkDate } from '@/lib/date-helper';
import { usePinAuth } from '../../hooks/usePinAuth';
import BiometricAuthDialog from '../components/BiometricAuthDialog';

function readDayEndUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const n = (val) => parseFloat(val || 0);

const formatCurrency = (val) => {
  const num = n(val);
  return num.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const formatQty = (val) => {
  const num = n(val);
  return num.toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
};

const formatTimePK = (val) => {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Karachi',
    });
  } catch {
    return '-';
  }
};

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function DayEndPage() {
  // Main states
  const [dayEndData, setDayEndData] = useState(null);
  const [transactions, setTransactions] = useState(null);
  const [accountBalances, setAccountBalances] = useState(null);
  const [summary, setSummary] = useState(null);
  const [productionSummary, setProductionSummary] = useState(null);
  const [last7DaysTrend, setLast7DaysTrend] = useState([]);
  const [topSellingItems, setTopSellingItems] = useState([]);
  const [stockSummary, setStockSummary] = useState(null);
  const [closeReadiness, setCloseReadiness] = useState(null);
  const [detailTab, setDetailTab] = useState('all');
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('date');
      if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    }
    return getPkDateString();
  });
  const { requireAuth, authDialogOpen, handleAuthSuccess, handleAuthCancel } = usePinAuth();
  const [showHistory, setShowHistory] = useState(false);
  const [showDenominations, setShowDenominations] = useState(false);
  const [dayEndUser, setDayEndUser] = useState(null);
  const [permVersion, setPermVersion] = useState(0);

  // Form states
  const [openingCash, setOpeningCash] = useState('');
  const [closingCash, setClosingCash] = useState('');
  const [notes, setNotes] = useState('');

  // Checklist state
  const [checklist, setChecklist] = useState([
    { id: 1, title: 'All Sales Invoices are entered', status: 'Completed' },
    { id: 2, title: 'All Sales Returns are entered', status: 'Completed' },
    { id: 3, title: 'All Purchase Bills are entered', status: 'Completed' },
    { id: 4, title: 'All Purchase Returns are entered', status: 'Completed' },
    { id: 5, title: 'All Receipts are entered in Cash/Bank', status: 'Completed' },
    { id: 6, title: 'All Payments are entered in Cash/Bank', status: 'Completed' },
    { id: 7, title: 'Cash Count is Completed', status: 'Pending' },
    { id: 8, title: 'Bank Reconciliation is Completed', status: 'Pending' },
    { id: 9, title: 'All Adjustments are Completed', status: 'Completed' }
  ]);

  // Cash Denomination Calculator
  const [denominations, setDenominations] = useState({
    5000: 0,
    1000: 0,
    500: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
    coins: 0
  });

  const totalDenominationAmount = useMemo(() => {
    return (
      (denominations[5000] || 0) * 5000 +
      (denominations[1000] || 0) * 1000 +
      (denominations[500] || 0) * 500 +
      (denominations[100] || 0) * 100 +
      (denominations[50] || 0) * 50 +
      (denominations[20] || 0) * 20 +
      (denominations[10] || 0) * 10 +
      parseFloat(denominations.coins || 0)
    );
  }, [denominations]);

  const applyDenominations = () => {
    setClosingCash(totalDenominationAmount.toString());
    // Also mark Cash Count checklist task as completed
    setChecklist(prev => prev.map(item => item.id === 8 ? { ...item, status: 'Completed' } : item));
    setShowDenominations(false);
  };

  const toggleChecklist = (id) => {
    setChecklist(prev => prev.map(item =>
      item.id === id ? { ...item, status: item.status === 'Completed' ? 'Pending' : 'Completed' } : item
    ));
  };

  const markAllChecklistCompleted = () => {
    setChecklist(prev => prev.map(item => ({ ...item, status: 'Completed' })));
  };

  // Fetch day end data
  const fetchDayEndData = async (date = selectedDate) => {
    try {
      setLoading(true);
      const response = await fetch(`/api/day-end?date=${date}`);
      if (response.ok) {
        const data = await response.json();
        setDayEndData(data.dayEnd);
        setTransactions(data.transactions);
        setAccountBalances(data.accountBalances);
        setSummary(data.summary);
        setProductionSummary(data.productionSummary || null);
        setLast7DaysTrend(data.last7DaysTrend || []);
        setTopSellingItems(data.topSellingItems || []);
        setStockSummary(data.stockSummary || null);

        if (data.checklistStatus) setChecklist(data.checklistStatus);
        setCloseReadiness(data.closeReadiness || null);

        setOpeningCash(data.summary?.openingCash?.toString() || '0');
        const ledgerClose =
          data.summary?.expectedCashInHand ??
          data.dayEnd?.cash_in_hand ??
          data.dayEnd?.closing_cash;
        setClosingCash(
          ledgerClose !== null && ledgerClose !== undefined ? String(ledgerClose) : ''
        );
        setNotes(data.dayEnd?.notes || '');
      }
    } catch (error) {
      console.error('Error fetching day end data:', error);
    } finally {
      setLoading(false);
    }
  };

  const showProfitSummary = useMemo(
    () => hasDayEndProfitSummaryAccess(dayEndUser),
    [dayEndUser, permVersion]
  );

  useEffect(() => {
    setDayEndUser(readDayEndUser());
    const onUserUpdated = () => setDayEndUser(readDayEndUser());
    const onPermissionsUpdated = (e) => {
      const next = e?.detail || readDayEndUser();
      if (next?.user_id) setDayEndUser(next);
      setPermVersion((v) => v + 1);
    };
    const onRoleMapUpdated = () => {
      setDayEndUser(readDayEndUser());
      setPermVersion((v) => v + 1);
    };
    window.addEventListener('storage', onUserUpdated);
    window.addEventListener('branch-changed', onUserUpdated);
    window.addEventListener('user-permissions-updated', onPermissionsUpdated);
    window.addEventListener('role-permissions-updated', onRoleMapUpdated);
    return () => {
      window.removeEventListener('storage', onUserUpdated);
      window.removeEventListener('branch-changed', onUserUpdated);
      window.removeEventListener('user-permissions-updated', onPermissionsUpdated);
      window.removeEventListener('role-permissions-updated', onRoleMapUpdated);
    };
  }, []);

  useEffect(() => {
    fetchDayEndData(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    if (dayEndData?.status === 'CLOSED') return;
    if (summary?.expectedCashInHand != null) {
      setClosingCash(String(summary.expectedCashInHand));
    }
  }, [summary?.expectedCashInHand, dayEndData?.status]);

  const todayPk = getPkDateString();
  const handlePrevDay = () => setSelectedDate(shiftPkDate(selectedDate, -1));
  const handleNextDay = () => {
    const next = shiftPkDate(selectedDate, 1);
    if (next > todayPk) return;
    setSelectedDate(next);
  };
  const handleToday = () => setSelectedDate(todayPk);

  // Close Day / Save Action
  const handleCloseDay = async () => {
    if (closeReadiness && !closeReadiness.ok && closeReadiness.code !== 'ALREADY_CLOSED') {
      alert(closeReadiness.error || 'Close the previous business day first.');
      if (closeReadiness.previousOpenDate) setSelectedDate(closeReadiness.previousOpenDate);
      return;
    }
    if (selectedDate > getPkDateString()) {
      alert('Cannot close a future date.');
      return;
    }
    if ((summary?.holdBillsCount || 0) > 0 || (summary?.draftJournalsCount || 0) > 0) {
      const ok = window.confirm(
        `There are still ${summary?.holdBillsCount || 0} hold bill(s) and ${summary?.draftJournalsCount || 0} draft journal(s). Close anyway?`
      );
      if (!ok) return;
    }
    if (!window.confirm('Close this business day? Sales, purchases, payments, and expenses will be locked until you re-open.')) {
      return;
    }
    const authed = await requireAuth();
    if (!authed) return;

    try {
      setSaving(true);
      const response = await fetch('/api/day-end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_date: selectedDate,
          notes: notes,
          closed_by: dayEndUser?.user_id || dayEndUser?.id || null,
          action: 'CLOSE_DAY'
        })
      });

      if (response.ok) {
        const data = await response.json();
        alert('Day closed successfully. Closing cash matches Cash Report ledger.');
        if (data.nextRequiredDate && data.nextRequiredDate !== selectedDate) {
          setSelectedDate(data.nextRequiredDate);
        } else {
          fetchDayEndData(selectedDate);
        }
      } else {
        const err = await response.json();
        alert(err.error || 'Failed to close day');
      }
    } catch (error) {
      console.error('Error closing day:', error);
      alert('Failed to close day');
    } finally {
      setSaving(false);
    }
  };

  // Re-open Day
  const handleReopenDay = async () => {
    if (!window.confirm('Re-open this business day? Posting will be allowed again.')) return;
    const authed = await requireAuth();
    if (!authed) return;
      try {
        setSaving(true);
        const response = await fetch('/api/day-end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            business_date: selectedDate,
            notes: notes,
            action: 'REOPEN_DAY'
          })
        });

        if (response.ok) {
          alert('Day re-opened successfully!');
          fetchDayEndData(selectedDate);
        } else {
          const err = await response.json();
          alert(err.error || 'Failed to re-open day');
        }
      } catch (error) {
        console.error('Error re-opening day:', error);
        alert('Failed to re-open day');
      } finally {
        setSaving(false);
      }
  };

  const isClosed = dayEndData?.status === 'CLOSED';
  const closeBlocked = Boolean(
    closeReadiness && !closeReadiness.ok && closeReadiness.code !== 'ALREADY_CLOSED'
  );

  const effectiveOpeningCash = useMemo(() => {
    if (isClosed) return summary?.openingCash ?? 0;
    const val = parseFloat(openingCash);
    return !isNaN(val) ? val : (summary?.openingCash ?? 0);
  }, [isClosed, openingCash, summary?.openingCash]);

  const effectiveExpectedCash = useMemo(() => {
    if (isClosed) return summary?.expectedCashInHand ?? 0;
    const cashIn = summary?.totalCashInflow ?? 0;
    const cashOut = summary?.totalCashOutflow ?? 0;
    return Math.round((effectiveOpeningCash + cashIn - cashOut) * 100) / 100;
  }, [isClosed, effectiveOpeningCash, summary?.expectedCashInHand, summary?.totalCashInflow, summary?.totalCashOutflow]);

  const effectiveClosingCash = useMemo(() => {
    if (isClosed) return summary?.actualClosingCash;
    if (closingCash === '' || closingCash === null || closingCash === undefined) return null;
    const val = parseFloat(closingCash);
    return !isNaN(val) ? val : null;
  }, [isClosed, closingCash, summary?.actualClosingCash]);

  const effectiveVariance = useMemo(() => {
    if (effectiveClosingCash === null || effectiveClosingCash === undefined) {
      return isClosed ? (summary?.variance ?? 0) : null;
    }
    return Math.round((effectiveClosingCash - effectiveExpectedCash) * 100) / 100;
  }, [effectiveClosingCash, effectiveExpectedCash, isClosed, summary?.variance]);

  const bankAccountsLiveTotal = useMemo(() => {
    const accounts = accountBalances?.bankAccounts;
    if (!accounts?.length) return 0;
    return accounts.reduce((sum, acc) => sum + parseFloat(acc.balance || 0), 0);
  }, [accountBalances?.bankAccounts]);

  // SVG Chart Maximum calculation for Sales vs Purchases line chart
  const maxTrendVal = useMemo(() => {
    if (!last7DaysTrend.length) return 100;
    const maxVal = Math.max(...last7DaysTrend.map(t => Math.max(t.sales, t.purchases)));
    return maxVal > 0 ? maxVal * 1.15 : 100;
  }, [last7DaysTrend]);

  return (
    <DashboardLayout>
      <div className="min-h-screen bg-slate-100/70 p-2.5 sm:p-4 md:p-6 space-y-4 sm:space-y-6 text-slate-800 font-sans">

        {/* ---------------------------------------------------- */}
        {/* TOP HEADER & CONTROLS */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white p-4 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Calendar className="w-6 h-6 text-blue-600" />
              Day End Closing
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Dashboard &gt; Day End Closing
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Date Selector */}
            <div className="flex items-center bg-slate-50 border border-slate-200 p-1 space-x-1">
              <button
                onClick={handlePrevDay}
                className="p-1.5 hover:bg-slate-200/60 transition-colors text-slate-600"
                title="Previous Day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center space-x-1 px-1">
                <TailwindDateInput
                  value={selectedDate}
                  onChange={(val) => {
                    if (val && val > todayPk) return;
                    setSelectedDate(val);
                  }}
                  inputClassName="bg-transparent text-xs font-bold text-slate-800 border-none focus:outline-none cursor-pointer py-1"
                />
              </div>
              <button
                onClick={handleNextDay}
                disabled={selectedDate >= todayPk}
                className="p-1.5 hover:bg-slate-200/60 transition-colors text-slate-600 disabled:opacity-40"
                title="Next Day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={handleToday}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors"
            >
              Today
            </button>

            <button
              onClick={() => window.print()}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors flex items-center gap-1.5 no-print"
              title="Print Day-End Report"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>

            {/* Status Badge */}
            <div className={`px-3.5 py-1.5  text-xs font-bold flex items-center space-x-1.5 border ${
              isClosed
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}>
              <span className={`w-2 h-2  ${isClosed ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              <span>Status: {isClosed ? 'Closed' : 'Open'}</span>
            </div>
            {isClosed && dayEndData?.closed_by_user?.full_name && (
              <span className="text-[11px] font-semibold text-slate-500">
                Closed by {dayEndData.closed_by_user.full_name}
              </span>
            )}
            {summary?.frozen && (
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1">
                Frozen snapshot
              </span>
            )}
            {isClosed && closeReadiness?.nextRequiredDate && (
              <button
                onClick={() => setSelectedDate(closeReadiness.nextRequiredDate)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                Next open day {closeReadiness.nextRequiredDate}
              </button>
            )}

            {/* Main Action Button */}
            {isClosed ? (
              <button
                onClick={handleReopenDay}
                disabled={saving}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-all shadow-none flex items-center space-x-2"
              >
                <Unlock className="w-4 h-4" />
                <span>Re-Open Day End</span>
              </button>
            ) : (
              <button
                onClick={handleCloseDay}
                disabled={saving || closeBlocked}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-none flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Lock className="w-4 h-4" />
                <span>{saving ? 'Closing...' : closeBlocked ? 'Close Previous Day First' : 'Start Day End Closing'}</span>
              </button>
            )}
          </div>
        </div>

        {closeBlocked && (
          <div className="bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-rose-800">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold">Close older days first</p>
                <p className="text-xs mt-0.5">{closeReadiness.error}</p>
                <p className="text-[11px] mt-1 text-rose-700">
                  This screen shows the selected date. Closing is only allowed on the oldest open day.
                </p>
              </div>
            </div>
            {closeReadiness.previousOpenDate && (
              <button
                onClick={() => setSelectedDate(closeReadiness.previousOpenDate)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Open {closeReadiness.previousOpenDate}
              </button>
            )}
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* ROW 1: 6 METRIC CARDS (H2O ENJOY WATER) */}
        {/* ---------------------------------------------------- */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          
          {/* Card 1: Total Sales */}
          <div className="bg-white p-4 border border-slate-200/80 shadow-xs flex items-center space-x-3.5">
            <div className="w-11 h-11 bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">Total Sales</p>
              <h3 className="text-base font-black text-slate-900 mt-0.5 truncate">
                Rs. {formatCurrency(summary?.totalSales)}
              </h3>
              <p className="text-[11px] text-slate-400 font-medium">Invoices: {summary?.invoicesCount || transactions?.sales?.length || 0}</p>
            </div>
          </div>

          {/* Card 2: Bottles / Products Manufactured Today */}
          <div className="bg-white p-4 border border-cyan-200/90 shadow-xs flex items-center space-x-3.5 bg-gradient-to-br from-cyan-50/40 to-white">
            <div className="w-11 h-11 bg-cyan-600 text-white flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-cyan-800">Manufactured Today</p>
              <h3 className="text-base font-black text-slate-900 mt-0.5 truncate">
                {formatQty(productionSummary?.totalUnitsProduced || 0)} Units
              </h3>
              <p className="text-[11px] text-cyan-700 font-semibold truncate">
                {productionSummary?.totalBatches || 0} batches · {productionSummary?.totalProductsManufactured || 0} products
              </p>
            </div>
          </div>

          {/* Card 3: Total Receipts */}
          <div className="bg-white p-4 border border-slate-200/80 shadow-xs flex items-center space-x-3.5">
            <div className="w-11 h-11 bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">Cash + Bank In</p>
              <h3 className="text-base font-black text-slate-900 mt-0.5 truncate">
                Rs. {formatCurrency(summary?.totalReceipts)}
              </h3>
              <p className="text-[11px] text-slate-400 font-medium">Ledger lines: {summary?.receiptsCount || 0}</p>
            </div>
          </div>

          {/* Card 4: Raw Material Purchases */}
          <div className="bg-white p-4 border border-slate-200/80 shadow-xs flex items-center space-x-3.5">
            <div className="w-11 h-11 bg-amber-500 text-white flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">RM Purchases</p>
              <h3 className="text-base font-black text-slate-900 mt-0.5 truncate">
                Rs. {formatCurrency(summary?.totalPurchases)}
              </h3>
              <p className="text-[11px] text-slate-400 font-medium">Bills: {summary?.billsCount || transactions?.purchases?.length || 0}</p>
            </div>
          </div>

          {/* Card 5: Total Payments */}
          <div className="bg-white p-4 border border-slate-200/80 shadow-xs flex items-center space-x-3.5">
            <div className="w-11 h-11 bg-purple-600 text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">Cash + Bank Out</p>
              <h3 className="text-base font-black text-slate-900 mt-0.5 truncate">
                Rs. {formatCurrency(summary?.totalPayments)}
              </h3>
              <p className="text-[11px] text-slate-400 font-medium">Ledger lines: {summary?.paymentsCount || 0}</p>
            </div>
          </div>

          {/* Card 6: Closing Balance */}
          <div className="bg-white p-4 border border-slate-200/80 shadow-xs flex items-center space-x-3.5">
            <div className="w-11 h-11 bg-teal-600 text-white flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">Closing Cash</p>
              <h3 className="text-base font-black text-slate-900 mt-0.5 truncate">
                Rs. {formatCurrency(effectiveExpectedCash)}
              </h3>
              <p className="text-[11px] text-slate-400 font-medium truncate">
                Cash Report ledger
              </p>
            </div>
          </div>

        </div>

        {/* ---------------------------------------------------- */}
        {/* ROW 2: PROFIT SUMMARY & CASH SUMMARY CARDS */}
        {/* ---------------------------------------------------- */}
        <div className={`grid grid-cols-1 gap-6 ${showProfitSummary ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>

          {showProfitSummary && (
            <div className="lg:col-span-2 bg-white p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <div className="flex items-center space-x-2 border-b border-slate-100 pb-3 mb-4">
                <BarChart3 className="w-5 h-5 text-blue-600" />
                <h2 className="text-base font-bold text-slate-900">Profit Summary</h2>
              </div>

              <div className="space-y-4 sm:space-y-6">
                <div className="overflow-x-auto">
                <div className={`grid min-w-[440px] ${summary?.reportTotalDiscount ? 'grid-cols-7' : 'grid-cols-5'} items-center text-center gap-2 bg-slate-50/80 p-3.5 border border-slate-200/50`}>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Sales Revenue</p>
                    <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(summary?.reportTotalSales ?? summary?.totalSales)}</p>
                  </div>
                  <div className="text-slate-400 font-bold text-lg">-</div>
                  <div>
                    <p className="text-xs font-semibold text-amber-600">Cost of Goods</p>
                    <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(summary?.netCOGS ?? summary?.totalCOGS)}</p>
                  </div>
                  {summary?.reportTotalDiscount > 0 ? (
                    <>
                      <div className="text-slate-400 font-bold text-lg">-</div>
                      <div>
                        <p className="text-xs font-semibold text-orange-600">Discount</p>
                        <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(summary?.reportTotalDiscount)}</p>
                      </div>
                    </>
                  ) : null}
                  <div className="text-slate-400 font-bold text-lg">=</div>
                  <div>
                    <p className="text-xs font-semibold text-emerald-600">Gross Profit</p>
                    <p className={`text-base font-black mt-1 ${n(summary?.grossProfit) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>Rs. {formatCurrency(summary?.grossProfit)}</p>
                  </div>
                </div>
                </div>

                <div className="overflow-x-auto">
                <div className={`grid min-w-[440px] ${summary?.employeeExpenses > 0 ? 'grid-cols-7' : 'grid-cols-5'} items-center text-center gap-2 bg-slate-50/80 p-3.5 border border-slate-200/50`}>
                  <div>
                    <p className="text-xs font-semibold text-emerald-600">Gross Profit</p>
                    <p className={`text-sm font-black mt-1 ${n(summary?.grossProfit) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>Rs. {formatCurrency(summary?.grossProfit)}</p>
                  </div>
                  {summary?.employeeExpenses > 0 ? (
                    <>
                      <div className="text-slate-400 font-bold text-lg">-</div>
                      <div>
                        <p className="text-xs font-semibold text-amber-700">Salary / Emp Exp</p>
                        <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(summary?.employeeExpenses)}</p>
                      </div>
                    </>
                  ) : null}
                  <div className="text-slate-400 font-bold text-lg">-</div>
                  <div>
                    <p className="text-xs font-semibold text-rose-600">Other Expenses</p>
                    <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(summary?.otherExpenses ?? summary?.totalExpenses)}</p>
                  </div>
                  <div className="text-slate-400 font-bold text-lg">=</div>
                  <div>
                    <p className="text-xs font-semibold text-emerald-600">Net Profit</p>
                    <p className={`text-base font-black mt-1 ${n(summary?.netProfit) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>Rs. {formatCurrency(summary?.netProfit)}</p>
                    <p className="text-[10px] font-bold text-slate-500 mt-0.5">Profit Margin: {summary?.profitMargin || 0}%</p>
                  </div>
                </div>
                </div>
              </div>
            </div>
          )}

          {/* Cash Summary Card */}
          <div className={`bg-white  p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between ${showProfitSummary ? '' : 'lg:col-span-1'}`}>
            <div className="flex items-center space-x-2 border-b border-slate-100 pb-3 mb-4">
              <Wallet className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">Cash Summary</h2>
            </div>

            <div className="space-y-3.5">
              <div className="flex justify-between items-center text-xs py-1 border-b border-slate-100">
                <span className="font-semibold text-slate-600">Opening Cash (Cash Report ledger)</span>
                <span className="font-bold text-slate-900">Rs. {formatCurrency(effectiveOpeningCash)}</span>
              </div>
              <div className="flex justify-between items-center text-xs py-1 border-b border-slate-100">
                <span className="font-semibold text-slate-600">Cash In (Cash Report / Ledger)</span>
                <span className="font-bold text-emerald-600">Rs. {formatCurrency(summary?.totalCashInflow)}</span>
              </div>
              <div className="flex justify-between items-center text-xs py-1 border-b border-slate-100">
                <span className="font-semibold text-slate-600">Cash Out (Cash Report / Ledger)</span>
                <span className="font-bold text-rose-600">Rs. {formatCurrency(summary?.totalCashOutflow)}</span>
              </div>
              <div className="flex justify-between items-center text-xs py-2 bg-blue-50/80 px-3 border border-blue-200/60 mt-2">
                <span className="font-extrabold text-blue-900">Expected Cash In Hand</span>
                <span className="font-black text-sm text-blue-700">Rs. {formatCurrency(effectiveExpectedCash)}</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Sales and purchases are invoice totals. Cash in/out is only from the cash ledger, same as Cash Report. Credit bills are not treated as cash.
              </p>
              {effectiveVariance !== null && (
                <div className={`flex justify-between items-center text-xs py-2 px-3  border ${
                  Math.abs(effectiveVariance || 0) > 0.01
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-emerald-50 border-emerald-200'
                }`}>
                  <span className="font-extrabold">Variance</span>
                  <span className="font-black text-sm">Rs. {formatCurrency(effectiveVariance)}</span>
                </div>
              )}
            </div>
          </div>

        </div>

        {/* ---------------------------------------------------- */}
        {/* ROW 2.5: H2O DAILY MANUFACTURING & RAW MATERIAL USAGE */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white p-5 border border-cyan-200/90 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Factory className="w-5 h-5 text-cyan-600" />
                Daily Production &amp; Raw Material Consumption
                <span className="text-xs font-semibold text-cyan-700 bg-cyan-50 border border-cyan-200 px-2 py-0.5">
                  {formatDate(selectedDate)}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Filled water bottles manufactured today and exact raw materials deducted from stock
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="bg-cyan-50 border border-cyan-200 px-3 py-1.5 font-bold text-cyan-900">
                Products Filled: <span className="text-cyan-700 font-black">{productionSummary?.totalProductsManufactured || 0}</span>
              </div>
              <div className="bg-blue-50 border border-blue-200 px-3 py-1.5 font-bold text-blue-900">
                Total Units Filled: <span className="text-blue-700 font-black">{formatQty(productionSummary?.totalUnitsProduced || 0)}</span>
              </div>
              <div className="bg-indigo-50 border border-indigo-200 px-3 py-1.5 font-bold text-indigo-900">
                Batches: <span className="text-indigo-700 font-black">{productionSummary?.totalBatches || 0}</span>
              </div>
              <div className="bg-amber-50 border border-amber-200 px-3 py-1.5 font-bold text-amber-900">
                RM Cost Used: <span className="text-amber-700 font-black">Rs. {formatCurrency(productionSummary?.totalProductionCost || 0)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Table 1: Manufactured Products (Filled Bottles) */}
            <div className="border border-slate-200/80 bg-slate-50/40">
              <div className="px-4 py-2.5 bg-cyan-50/80 border-b border-cyan-200/70 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-900 flex items-center gap-1.5">
                  <Droplets className="w-4 h-4 text-cyan-600" />
                  Products Manufactured Today (Filled Bottles)
                </h3>
                <span className="text-[11px] font-bold text-cyan-800">
                  {formatQty(productionSummary?.totalUnitsProduced || 0)} total units
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-white text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-2 text-center">Batches</th>
                      <th className="py-2.5 px-2 text-right">Qty Filled</th>
                      <th className="py-2.5 px-2 text-right">RM Cost</th>
                      <th className="py-2.5 px-3 text-right">Closing Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 bg-white">
                    {(productionSummary?.productsManufactured || []).map((prod) => (
                      <tr key={prod.pro_id} className="hover:bg-cyan-50/30">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{prod.pro_title}</div>
                          {prod.materialsUsed?.length > 0 && (
                            <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                              Used:{' '}
                              {prod.materialsUsed
                                .map((m) => `${m.name} (${formatQty(m.qtyUsed)} ${m.unit})`)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center font-semibold text-slate-700">{prod.batchesCount}</td>
                        <td className="py-2.5 px-2 text-right font-black text-cyan-700 whitespace-nowrap">
                          {formatQty(prod.totalQty)} <span className="text-[10px] font-semibold text-slate-500">{prod.pro_unit}</span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-bold text-slate-800 whitespace-nowrap">
                          Rs. {formatCurrency(prod.totalCost)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                          {formatQty(prod.currentStock)} <span className="text-[10px] font-semibold text-slate-400">{prod.pro_unit}</span>
                        </td>
                      </tr>
                    ))}
                    {(!productionSummary?.productsManufactured || productionSummary.productsManufactured.length === 0) && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                          No bottles or finished products manufactured on {formatDate(selectedDate)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {productionSummary?.productsManufactured?.length > 0 && (
                    <tfoot>
                      <tr className="bg-cyan-50/60 border-t-2 border-cyan-200 font-black text-slate-900">
                        <td className="py-2 px-3">Total ({productionSummary.totalProductsManufactured} products)</td>
                        <td className="py-2 px-2 text-center">{productionSummary.totalBatches}</td>
                        <td className="py-2 px-2 text-right text-cyan-800">{formatQty(productionSummary.totalUnitsProduced)}</td>
                        <td className="py-2 px-2 text-right">Rs. {formatCurrency(productionSummary.totalProductionCost)}</td>
                        <td className="py-2 px-3 text-right">—</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Table 2: Raw Materials Used Today */}
            <div className="border border-slate-200/80 bg-slate-50/40">
              <div className="px-4 py-2.5 bg-amber-50/80 border-b border-amber-200/70 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <FlaskConical className="w-4 h-4 text-amber-600" />
                  Raw Materials Used Today
                </h3>
                <span className="text-[11px] font-bold text-amber-800">
                  {productionSummary?.totalRawMaterialKindsUsed || 0} materials consumed
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-white text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-3">Raw Material</th>
                      <th className="py-2.5 px-2 text-right">Qty Used</th>
                      <th className="py-2.5 px-2 text-right">Unit Cost</th>
                      <th className="py-2.5 px-2 text-right">Total Cost</th>
                      <th className="py-2.5 px-3 text-right">Remaining Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 bg-white">
                    {(productionSummary?.rawMaterialsUsed || []).map((rm) => (
                      <tr key={rm.raw_material_id} className="hover:bg-amber-50/30">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{rm.name}</div>
                          {rm.usedInProducts?.length > 0 && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              For: {rm.usedInProducts.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-black text-amber-700 whitespace-nowrap">
                          {formatQty(rm.totalQtyUsed)} <span className="text-[10px] font-semibold text-slate-500">{rm.unit}</span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold text-slate-600 whitespace-nowrap">
                          Rs. {formatCurrency(rm.unitCost)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-bold text-slate-900 whitespace-nowrap">
                          Rs. {formatCurrency(rm.totalCost)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className={`font-bold ${rm.isLowStock ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {formatQty(rm.currentStock)} {rm.unit}
                          </span>
                          {rm.isLowStock && (
                            <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200">
                              Low
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {(!productionSummary?.rawMaterialsUsed || productionSummary.rawMaterialsUsed.length === 0) && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                          No raw materials consumed in production on {formatDate(selectedDate)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {productionSummary?.rawMaterialsUsed?.length > 0 && (
                    <tfoot>
                      <tr className="bg-amber-50/60 border-t-2 border-amber-200 font-black text-slate-900">
                        <td className="py-2 px-3">Total ({productionSummary.totalRawMaterialKindsUsed} raw materials)</td>
                        <td className="py-2 px-2 text-right">—</td>
                        <td className="py-2 px-2 text-right">—</td>
                        <td className="py-2 px-2 text-right text-amber-900">Rs. {formatCurrency(productionSummary.totalProductionCost)}</td>
                        <td className="py-2 px-3 text-right">—</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </div>

          {/* Batch-by-Batch Production Log */}
          {productionSummary?.batches?.length > 0 && (
            <div className="border border-slate-200/80">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Production Batches Log ({productionSummary.batches.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-white text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2 px-3">Batch #</th>
                      <th className="py-2 px-2">Time</th>
                      <th className="py-2 px-2">Product Manufactured</th>
                      <th className="py-2 px-2 text-right">Qty Filled</th>
                      <th className="py-2 px-2">Raw Materials Consumed</th>
                      <th className="py-2 px-2 text-right">Batch Cost</th>
                      <th className="py-2 px-3">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {productionSummary.batches.map((b) => (
                      <tr key={b.production_id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">{b.batch_no}</td>
                        <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{formatTimePK(b.production_date)}</td>
                        <td className="py-2 px-2 font-bold text-slate-900">{b.pro_title}</td>
                        <td className="py-2 px-2 text-right font-black text-cyan-700 whitespace-nowrap">
                          {formatQty(b.quantity_produced)} {b.pro_unit}
                        </td>
                        <td className="py-2 px-2 text-[11px] text-slate-600">
                          {b.consumptions?.length > 0
                            ? b.consumptions.map((c) => `${c.name}: ${formatQty(c.qty_used)} ${c.unit}`).join(', ')
                            : '—'}
                          {b.notes ? <div className="text-[10px] text-slate-400 italic mt-0.5">Note: {b.notes}</div> : null}
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-slate-800 whitespace-nowrap">
                          Rs. {formatCurrency(b.total_raw_material_cost)}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{b.created_by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* ---------------------------------------------------- */}
        {/* ROW 3: CHECKLIST & STOCK SUMMARY vs BANK SUMMARY & ACTION */}
        {/* ---------------------------------------------------- */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left 2 Cols: Checklist & Stock Summary */}
          <div className="lg:col-span-2 space-y-6">

            {/* Day End Closing Checklist Card */}
            <div className="bg-white p-5 border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-emerald-600" />
                  Day End Closing Checklist
                </h2>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={markAllChecklistCompleted}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" /> Mark All Completed
                  </button>
                  <button
                    onClick={() => fetchDayEndData(selectedDate)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-3 w-10">#</th>
                      <th className="py-2.5 px-3">Task Description</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {checklist.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => toggleChecklist(item.id)}
                        className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-400">{item.id}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">{item.title}</td>
                        <td className="py-2.5 px-3 text-right">
                          <span className={`inline-flex items-center px-2.5 py-0.5  text-[11px] font-bold border ${
                            item.status === 'Completed'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Stock Summary Card */}
            <div className="bg-white p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-5 h-5 text-indigo-600" />
                  Inventory &amp; Stock Summary <span className="text-xs font-semibold text-slate-400">(Finished Bottles + Raw Materials)</span>
                </h2>
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  {(stockSummary?.lowStockProductsCount || 0) > 0 && (
                    <span className="px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200">
                      Low Bottle Stock: {stockSummary.lowStockProductsCount}
                    </span>
                  )}
                  {(stockSummary?.lowStockRawMaterialsCount || 0) > 0 && (
                    <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200">
                      Low Raw Materials: {stockSummary.lowStockRawMaterialsCount}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-center">
                <div className="bg-slate-50 p-3 border border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-500">Finished Bottles Stock</p>
                  <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(stockSummary?.closingStockValue)}</p>
                </div>
                <div className="bg-amber-50/70 p-3 border border-amber-200/60">
                  <p className="text-[11px] font-semibold text-amber-900">Raw Materials Stock</p>
                  <p className="text-sm font-black text-amber-800 mt-1">Rs. {formatCurrency(stockSummary?.rawMaterialStockValue)}</p>
                </div>
                <div className="bg-slate-50 p-3 border border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-500">Inward (RM Purchases)</p>
                  <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(stockSummary?.inwardValue)}</p>
                </div>
                <div className="bg-slate-50 p-3 border border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-500">Outward (Sales COGS)</p>
                  <p className="text-sm font-black text-slate-900 mt-1">Rs. {formatCurrency(stockSummary?.outwardValue)}</p>
                </div>
                <div className="bg-indigo-50/80 p-3 border border-indigo-200/60 col-span-2 sm:col-span-1">
                  <p className="text-[11px] font-semibold text-indigo-900">Total Inventory Value</p>
                  <p className="text-sm font-black text-indigo-700 mt-1">Rs. {formatCurrency(stockSummary?.totalInventoryValue ?? stockSummary?.closingStockValue)}</p>
                </div>
              </div>

              <div className="bg-blue-50/70 border border-blue-200/60 p-3 text-xs text-blue-800 flex items-center gap-2">
                <Info className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Note: {stockSummary?.method || 'Finished bottles (qty × cost) + Raw materials (qty × cost)'}.</span>
              </div>
            </div>

          </div>

          {/* Right 1 Col: Bank Summary & Day End Action */}
          <div className="space-y-6">

            {/* Bank Summary & Multi-Bank Accounts Card */}
            <div className="bg-white p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-indigo-600" />
                  Bank Summary
                </h2>
                <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 border border-indigo-200">
                  Total: Rs. {formatCurrency(summary?.totalBankAccountsBalance)}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="font-semibold text-slate-600">
                    Opening Bank
                    {summary?.openingCashFromDate ? ` (last close ${summary.openingCashFromDate})` : ''}
                  </span>
                  <span className="font-bold text-slate-900">Rs. {formatCurrency(summary?.openingBank)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="font-semibold text-slate-600">Bank In (Bank Report / Ledger)</span>
                  <span className="font-bold text-emerald-700">Rs. {formatCurrency(summary?.totalBankInflow)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="font-semibold text-slate-600">Bank Out (Bank Report / Ledger)</span>
                  <span className="font-bold text-rose-700">Rs. {formatCurrency(summary?.totalBankOutflow)}</span>
                </div>
                <div className="flex justify-between py-2 bg-indigo-50/80 px-3 border border-indigo-200/60 mt-2">
                  <span className="font-extrabold text-indigo-900">Expected Closing Bank</span>
                  <span className="font-black text-sm text-indigo-700">Rs. {formatCurrency(summary?.savedClosingBank ?? summary?.expectedClosingBank)}</span>
                </div>
              </div>

              {/* Itemized Bank Accounts List */}
              <div className="pt-2">
                <p className="text-[11px] font-bold uppercase text-slate-400 tracking-wider mb-2">Live book balances (not this day&apos;s close)</p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {accountBalances?.bankAccounts?.map(acc => (
                    <div key={acc.cus_id} className="flex justify-between items-center text-xs py-1.5 px-3 bg-slate-50 hover:bg-indigo-50/50 transition-colors border border-slate-100">
                      <span className="font-medium text-slate-800">{acc.cus_name}</span>
                      <span className="font-bold text-indigo-700">Rs. {formatCurrency(acc.balance)}</span>
                    </div>
                  ))}
                  {(!accountBalances?.bankAccounts || accountBalances.bankAccounts.length === 0) && (
                    <p className="text-xs text-slate-400 text-center py-2">No bank accounts found</p>
                  )}
                </div>
                {accountBalances?.bankAccounts?.length > 0 && (
                  <div className="flex justify-between items-center text-xs py-2.5 px-3 mt-2 bg-indigo-50/90 border border-indigo-200/70">
                    <span className="font-extrabold text-indigo-900 uppercase tracking-wide">Total of banks</span>
                    <span className="font-black text-sm text-indigo-800">
                      Rs. {formatCurrency(bankAccountsLiveTotal)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Day End Closing Action Card */}
            <div className="bg-white p-5 border border-slate-200/80 shadow-xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Lock className="w-5 h-5 text-slate-700" />
                  Day End Closing Action
                </h2>
              </div>

              <div className="bg-amber-50/80 border border-amber-200/70 p-3 text-xs text-amber-800 flex items-start gap-2">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>Please ensure all the above tasks are completed before closing the day.</span>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">Opening Cash</label>
                <input
                  type="number"
                  value={openingCash}
                  readOnly
                  disabled
                  className="w-full p-2.5 text-sm font-bold bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-900 disabled:bg-slate-100"
                />
                <p className="text-[11px] text-slate-500">
                  Same opening as Cash Report (ledger balance before this business day). Physical count goes in closing cash below.
                </p>
              </div>

              {/* Physical Cash Input & Calculator */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">Closing Cash (Cash Report ledger)</label>
                <input
                  type="number"
                  value={closingCash}
                  readOnly
                  disabled
                  className="w-full p-2.5 text-sm font-bold bg-slate-50 border border-slate-300 text-slate-900 disabled:bg-slate-100"
                />
                <p className="text-[11px] text-slate-500">
                  Saved on close as ledger expected cash — same closing balance as Cash Report for this date. Variance is always zero.
                </p>
              </div>

              {/* Remarks */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Remarks (Optional):</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isClosed}
                  rows={2}
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:outline-none text-slate-900 disabled:bg-slate-100"
                  placeholder="Enter any remarks..."
                />
              </div>

              {/* Close Day Button */}
              {isClosed ? (
                <button
                  onClick={handleReopenDay}
                  disabled={saving}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm transition-all shadow-none active:scale-98 flex items-center justify-center space-x-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Re-Open Day</span>
                </button>
              ) : (
                <button
                  onClick={handleCloseDay}
                  disabled={saving || closeBlocked}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-none active:scale-98 flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Lock className="w-4 h-4" />
                  <span>{saving ? 'Closing Day...' : closeBlocked ? 'Close Previous Day First' : 'Close Day'}</span>
                </button>
              )}

            </div>

          </div>

        </div>

        {/* ---------------------------------------------------- */}
        {/* ROW 4: OVERVIEW, CHART & TOP SELLING ITEMS */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white p-5 border border-slate-200/80 shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-blue-600" />
              Day End Closing Overview
            </h2>
          </div>

          {/* Mini KPI Chips */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center space-x-2 bg-blue-50 text-blue-900 px-3.5 py-2 border border-blue-200/60">
              <ShoppingCart className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-semibold">Total Sales:</span>
              <span className="text-xs font-black">Rs. {formatCurrency(summary?.totalSales)}</span>
            </div>
            <div className="flex items-center space-x-2 bg-amber-50 text-amber-900 px-3.5 py-2 border border-amber-200/60">
              <ShoppingBag className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-semibold">Total Purchases:</span>
              <span className="text-xs font-black">Rs. {formatCurrency(summary?.totalPurchases)}</span>
            </div>
            {showProfitSummary && (
              <>
                <div className="flex items-center space-x-2 bg-emerald-50 text-emerald-900 px-3.5 py-2 border border-emerald-200/60">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-semibold">Gross Profit:</span>
                  <span className="text-xs font-black">Rs. {formatCurrency(summary?.grossProfit)}</span>
                </div>
                <div className="flex items-center space-x-2 bg-teal-50 text-teal-900 px-3.5 py-2 border border-teal-200/60">
                  <DollarSign className="w-4 h-4 text-teal-600" />
                  <span className="text-xs font-semibold">Net Profit:</span>
                  <span className="text-xs font-black">Rs. {formatCurrency(summary?.netProfit)}</span>
                </div>
                <div className="flex items-center space-x-2 bg-purple-50 text-purple-900 px-3.5 py-2 border border-purple-200/60">
                  <PieChart className="w-4 h-4 text-purple-600" />
                  <span className="text-xs font-semibold">Profit Margin:</span>
                  <span className="text-xs font-black">{summary?.profitMargin || 0}%</span>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Sales vs Purchases (Last 7 Days) SVG Line Chart */}
            <div className="lg:col-span-2 bg-slate-50/80 p-4 border border-slate-200/60 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Sales vs Purchases (Last 7 Days)
                </h3>
                <div className="flex items-center space-x-4 text-xs font-bold">
                  <span className="flex items-center text-blue-600">
                    <span className="w-3 h-3 bg-blue-600 mr-1.5 inline-block" /> Sales
                  </span>
                  <span className="flex items-center text-amber-500">
                    <span className="w-3 h-3 bg-amber-500 mr-1.5 inline-block" /> Purchases
                  </span>
                </div>
              </div>

              {/* Chart SVG */}
              <div className="h-56 w-full relative">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 500 180" preserveAspectRatio="none">
                  {/* Grid Lines */}
                  <line x1="0" y1="30" x2="500" y2="30" stroke="#e2e8f0" strokeDasharray="3 3" />
                  <line x1="0" y1="75" x2="500" y2="75" stroke="#e2e8f0" strokeDasharray="3 3" />
                  <line x1="0" y1="120" x2="500" y2="120" stroke="#e2e8f0" strokeDasharray="3 3" />
                  <line x1="0" y1="160" x2="500" y2="160" stroke="#cbd5e1" strokeWidth="1" />

                  {/* Chart Points & Lines */}
                  {last7DaysTrend.length > 0 && (() => {
                    const pointsSales = last7DaysTrend.map((t, idx) => {
                      const x = (idx / (last7DaysTrend.length - 1)) * 500;
                      const y = 160 - (t.sales / maxTrendVal) * 140;
                      return `${x},${y}`;
                    }).join(' ');

                    const pointsPurchases = last7DaysTrend.map((t, idx) => {
                      const x = (idx / (last7DaysTrend.length - 1)) * 500;
                      const y = 160 - (t.purchases / maxTrendVal) * 140;
                      return `${x},${y}`;
                    }).join(' ');

                    return (
                      <>
                        {/* Sales Line */}
                        <polyline
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth="3"
                          strokeLinecap="round"
                          points={pointsSales}
                        />

                        {/* Purchases Line */}
                        <polyline
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="3"
                          strokeLinecap="round"
                          points={pointsPurchases}
                        />

                        {/* Data Dots */}
                        {last7DaysTrend.map((t, idx) => {
                          const x = (idx / (last7DaysTrend.length - 1)) * 500;
                          const ySales = 160 - (t.sales / maxTrendVal) * 140;
                          const yPur = 160 - (t.purchases / maxTrendVal) * 140;
                          return (
                            <g key={idx}>
                              <circle cx={x} cy={ySales} r="4" fill="#2563eb" className="hover:r-6 transition-all" />
                              <circle cx={x} cy={yPur} r="4" fill="#f59e0b" className="hover:r-6 transition-all" />
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>

              {/* X-Axis Labels */}
              <div className="flex justify-between text-[11px] font-bold text-slate-500 px-1 pt-1">
                {last7DaysTrend.map((t, idx) => (
                  <span key={idx}>{t.label}</span>
                ))}
              </div>
            </div>

            {/* Top Selling Items */}
            <div className="bg-slate-50/80 p-4 border border-slate-200/60 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200/80 pb-2">
                Top Selling Items
              </h3>

              <div className="space-y-2">
                {topSellingItems.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-center text-xs py-1.5 px-3 bg-white border border-slate-200/60 shadow-2xs">
                    <span className="font-semibold text-slate-800">
                      {idx + 1}. {item.name}
                    </span>
                    <span className="font-black text-slate-900">
                      Rs. {formatCurrency(item.amount)}
                    </span>
                  </div>
                ))}
                {topSellingItems.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-6">No sales recorded for this date</p>
                )}
              </div>
            </div>

          </div>

        </div>

        {/* ---------------------------------------------------- */}
        {/* ROW 5: COMPLETE DAILY TRANSACTION DETAILS */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white p-5 border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-slate-700" />
                Complete Daily Transaction Details
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Detailed breakdown of all sales invoices, raw material purchases, expenses, and returns on {formatDate(selectedDate)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 no-print">
              {[
                { key: 'all', label: 'All Details' },
                { key: 'sales', label: `Sales (${transactions?.sales?.length || 0})` },
                { key: 'purchases', label: `Purchases (${transactions?.purchases?.length || 0})` },
                { key: 'expenses', label: `Expenses (${transactions?.expenses?.length || 0})` },
                { key: 'returns', label: `Returns (${(transactions?.saleReturns?.length || 0) + (transactions?.purchaseReturns?.length || 0)})` },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setDetailTab(t.key)}
                  className={`px-3 py-1.5 text-xs font-bold border transition-colors ${
                    detailTab === t.key
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* 1. Sales Invoices Detail */}
          {(detailTab === 'all' || detailTab === 'sales') && (
            <div className="border border-slate-200/80">
              <div className="px-4 py-2 bg-blue-50/70 border-b border-blue-200/60 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
                  Sales Invoices ({transactions?.sales?.length || 0})
                </h3>
                <span className="text-xs font-black text-blue-800">
                  Total: Rs. {formatCurrency(summary?.totalSales)} (Cash: {formatCurrency(summary?.cashSales)} · Bank: {formatCurrency(summary?.bankSales)} · Credit: {formatCurrency(summary?.creditSales)})
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2 px-3">Invoice #</th>
                      <th className="py-2 px-2">Time</th>
                      <th className="py-2 px-2">Customer</th>
                      <th className="py-2 px-2">Bottles / Items Sold</th>
                      <th className="py-2 px-2 text-right">Cash</th>
                      <th className="py-2 px-2 text-right">Bank</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(transactions?.sales || []).map((s) => (
                      <tr key={s.sale_id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">#{s.bill_number || s.sale_id}</td>
                        <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{formatTimePK(s.created_at)}</td>
                        <td className="py-2 px-2 font-semibold text-slate-900">{s.customer?.cus_name || 'Walk-in Customer'}</td>
                        <td className="py-2 px-2 text-[11px] text-slate-600">
                          {(s.sale_details || []).map((d) => `${d.product?.pro_title || 'Item'} × ${formatQty(d.qnty)}`).join(', ') || '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-emerald-700 font-semibold whitespace-nowrap">Rs. {formatCurrency(s.cash_payment)}</td>
                        <td className="py-2 px-2 text-right text-indigo-700 font-semibold whitespace-nowrap">Rs. {formatCurrency(s.bank_payment)}</td>
                        <td className="py-2 px-3 text-right font-black text-slate-900 whitespace-nowrap">Rs. {formatCurrency(s.total_amount)}</td>
                      </tr>
                    ))}
                    {(!transactions?.sales || transactions.sales.length === 0) && (
                      <tr>
                        <td colSpan={7} className="py-4 text-center text-xs text-slate-400">No sales invoices on this date</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2. Raw Material Purchases Detail */}
          {(detailTab === 'all' || detailTab === 'purchases') && (
            <div className="border border-slate-200/80">
              <div className="px-4 py-2 bg-amber-50/70 border-b border-amber-200/60 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  Raw Material Purchases ({transactions?.purchases?.length || 0})
                </h3>
                <span className="text-xs font-black text-amber-900">
                  Total: Rs. {formatCurrency(summary?.totalPurchases)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2 px-3">Bill #</th>
                      <th className="py-2 px-2">Time</th>
                      <th className="py-2 px-2">Supplier</th>
                      <th className="py-2 px-2">Raw Materials Purchased</th>
                      <th className="py-2 px-2 text-right">Paid</th>
                      <th className="py-2 px-3 text-right">Net Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(transactions?.purchases || []).map((p) => (
                      <tr key={p.pur_id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">#{p.invoice_number || p.pur_id}</td>
                        <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{formatTimePK(p.created_at)}</td>
                        <td className="py-2 px-2 font-semibold text-slate-900">{p.customer?.cus_name || 'Supplier'}</td>
                        <td className="py-2 px-2 text-[11px] text-slate-600">
                          {(p.purchase_details || [])
                            .map((d) => {
                              const name = d.raw_material?.name || d.product?.pro_title || 'Item';
                              const unit = d.raw_material?.unit || d.product?.pro_unit || '';
                              return `${name} × ${formatQty(d.qnty)}${unit ? ` ${unit}` : ''}`;
                            })
                            .join(', ') || '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-emerald-700 font-semibold whitespace-nowrap">Rs. {formatCurrency(p.payment)}</td>
                        <td className="py-2 px-3 text-right font-black text-slate-900 whitespace-nowrap">Rs. {formatCurrency(p.net_total || p.total_amount)}</td>
                      </tr>
                    ))}
                    {(!transactions?.purchases || transactions.purchases.length === 0) && (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-xs text-slate-400">No raw material purchases on this date</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Expenses & HR Salaries Detail */}
          {(detailTab === 'all' || detailTab === 'expenses') && (
            <div className="border border-slate-200/80">
              <div className="px-4 py-2 bg-rose-50/70 border-b border-rose-200/60 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-900">
                  Expenses &amp; Salaries ({transactions?.expenses?.length || 0})
                </h3>
                <span className="text-xs font-black text-rose-800">
                  Total: Rs. {formatCurrency(summary?.totalExpenses)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                      <th className="py-2 px-3">Title / Category</th>
                      <th className="py-2 px-2">Details</th>
                      <th className="py-2 px-2">Type</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(transactions?.expenses || []).map((e, idx) => (
                      <tr key={e.exp_id || `hr-${idx}`} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-bold text-slate-800">{e.expense_title?.title || e.exp_title || 'Expense'}</td>
                        <td className="py-2 px-2 text-slate-600">{e.exp_detail || e.description || '—'}</td>
                        <td className="py-2 px-2">
                          <span className={`px-2 py-0.5 text-[10px] font-bold border ${e.is_employee_expense ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                            {e.is_employee_expense ? 'HR / Salary' : 'Operating'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-black text-rose-700 whitespace-nowrap">Rs. {formatCurrency(e.exp_amount)}</td>
                      </tr>
                    ))}
                    {(!transactions?.expenses || transactions.expenses.length === 0) && (
                      <tr>
                        <td colSpan={4} className="py-4 text-center text-xs text-slate-400">No expenses recorded on this date</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. Sale Returns & Purchase Returns */}
          {(detailTab === 'all' || detailTab === 'returns') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200/80">
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Sale Returns ({transactions?.saleReturns?.length || 0})
                  </h3>
                  <span className="text-xs font-black text-slate-800">Rs. {formatCurrency(summary?.totalSaleReturns)}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-white text-slate-500 font-bold border-b border-slate-200">
                        <th className="py-2 px-3">Return #</th>
                        <th className="py-2 px-2">Customer</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(transactions?.saleReturns || []).map((r) => (
                        <tr key={r.return_id}>
                          <td className="py-2 px-3 font-bold">SR-{r.return_id}</td>
                          <td className="py-2 px-2">{r.customer?.cus_name || 'Customer'}</td>
                          <td className="py-2 px-3 text-right font-bold text-rose-700">Rs. {formatCurrency(r.total_amount)}</td>
                        </tr>
                      ))}
                      {(!transactions?.saleReturns || transactions.saleReturns.length === 0) && (
                        <tr><td colSpan={3} className="py-3 text-center text-slate-400">No sale returns</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border border-slate-200/80">
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Purchase Returns ({transactions?.purchaseReturns?.length || 0})
                  </h3>
                  <span className="text-xs font-black text-slate-800">Rs. {formatCurrency(summary?.totalPurchaseReturns)}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-white text-slate-500 font-bold border-b border-slate-200">
                        <th className="py-2 px-3">Return #</th>
                        <th className="py-2 px-2">Date</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(transactions?.purchaseReturns || []).map((r) => (
                        <tr key={r.id || r.return_id}>
                          <td className="py-2 px-3 font-bold">PR-{r.id || r.return_id}</td>
                          <td className="py-2 px-2">{formatTimePK(r.created_at)}</td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-700">Rs. {formatCurrency(r.total_return_amount)}</td>
                        </tr>
                      ))}
                      {(!transactions?.purchaseReturns || transactions.purchaseReturns.length === 0) && (
                        <tr><td colSpan={3} className="py-3 text-center text-slate-400">No purchase returns</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ---------------------------------------------------- */}
        {/* PHYSICAL CASH DENOMINATION MODAL */}
        {/* ---------------------------------------------------- */}
        {showDenominations && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="bg-white max-w-lg w-full p-6 space-y-5 shadow-none border border-slate-200">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-blue-600" />
                  Physical Cash Denomination Counter
                </h3>
                <button
                  onClick={() => setShowDenominations(false)}
                  className="text-slate-400 hover:text-slate-600 font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {[5000, 1000, 500, 100, 50, 20, 10].map((denom) => (
                  <div key={denom} className="flex items-center justify-between bg-slate-50 p-2.5 border border-slate-200">
                    <span className="font-bold text-slate-700 w-16">Rs. {denom}:</span>
                    <input
                      type="number"
                      min="0"
                      value={denominations[denom] || ''}
                      onChange={(e) => setDenominations({ ...denominations, [denom]: parseInt(e.target.value) || 0 })}
                      className="w-20 p-1.5 text-right font-bold border border-slate-300 text-slate-900"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between bg-slate-50 p-2.5 border border-slate-200">
                  <span className="font-bold text-slate-700 w-16">Coins:</span>
                  <input
                    type="number"
                    min="0"
                    value={denominations.coins || ''}
                    onChange={(e) => setDenominations({ ...denominations, coins: parseFloat(e.target.value) || 0 })}
                    className="w-20 p-1.5 text-right font-bold border border-slate-300 text-slate-900"
                  />
                </div>
              </div>

              <div className="bg-blue-50 p-3 border border-blue-200 text-center">
                <p className="text-xs font-semibold text-blue-900">Total Calculated Physical Cash</p>
                <h4 className="text-xl font-black text-blue-700 mt-1">
                  Rs. {formatCurrency(totalDenominationAmount)}
                </h4>
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  onClick={() => setShowDenominations(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  onClick={applyDenominations}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-none"
                >
                  Apply Total to Closing Cash
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
      <BiometricAuthDialog
        open={authDialogOpen}
        onSuccess={handleAuthSuccess}
        onClose={handleAuthCancel}
      />
    </DashboardLayout>
  );
}
