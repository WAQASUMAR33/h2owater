'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';

/**
 * Shared Ctrl + L hook for Sales, Orders, and Quotations.
 * Toggles visibility of the last rate charged to the selected customer for each product,
 * fetching batch history from GET /api/sales/last-rate.
 */
export function useLastCustomerRates({
  customerId,
  productIds = [],
  excludeSaleId = null,
  enabled = true,
  onToggle,
}) {
  const [showLastRate, setShowLastRate] = useState(false);
  const [ratesByProduct, setRatesByProduct] = useState({});
  const [loadingLastRates, setLoadingLastRates] = useState(false);

  const lastCusIdRef = useRef(null);
  const onToggleRef = useRef(onToggle);
  onToggleRef.current = onToggle;

  const normalizedCusId = useMemo(() => {
    const n = parseInt(String(customerId ?? ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [customerId]);

  const uniqueProductIdsKey = useMemo(() => {
    const set = new Set();
    for (const raw of productIds || []) {
      const n = parseInt(String(raw ?? ''), 10);
      if (Number.isFinite(n) && n > 0) set.add(n);
    }
    return Array.from(set).sort((a, b) => a - b).join(',');
  }, [productIds]);

  // Clear cached rates whenever customer changes
  useEffect(() => {
    if (lastCusIdRef.current !== normalizedCusId) {
      lastCusIdRef.current = normalizedCusId;
      setRatesByProduct({});
    }
  }, [normalizedCusId]);

  // Global Ctrl + L shortcut listener
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault();
        setShowLastRate((prev) => {
          const next = !prev;
          if (typeof onToggleRef.current === 'function') {
            onToggleRef.current(next, normalizedCusId);
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, normalizedCusId]);

  // Batch fetch missing product rates when visible and customer + products are present
  useEffect(() => {
    if (!enabled || !showLastRate || !normalizedCusId || !uniqueProductIdsKey) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoadingLastRates(true);
      try {
        const params = new URLSearchParams({
          cus_id: String(normalizedCusId),
          pro_ids: uniqueProductIdsKey,
        });
        if (excludeSaleId) {
          params.set('exclude_sale_id', String(excludeSaleId));
        }
        const res = await fetch(`/api/sales/last-rate?${params.toString()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && data?.success) {
          setRatesByProduct((prev) => ({
            ...prev,
            ...(data.rates || {}),
          }));
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          console.error('Last customer rate lookup failed:', err);
        }
      } finally {
        if (!cancelled) setLoadingLastRates(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [enabled, showLastRate, normalizedCusId, uniqueProductIdsKey, excludeSaleId]);

  const toggleLastRate = useCallback(() => {
    setShowLastRate((prev) => {
      const next = !prev;
      if (typeof onToggleRef.current === 'function') {
        onToggleRef.current(next, normalizedCusId);
      }
      return next;
    });
  }, [normalizedCusId]);

  const getLastRate = useCallback(
    (proId) => {
      const n = parseInt(String(proId ?? ''), 10);
      if (!Number.isFinite(n) || n <= 0) return null;
      return ratesByProduct[n] || ratesByProduct[String(n)] || null;
    },
    [ratesByProduct]
  );

  return {
    showLastRate,
    setShowLastRate,
    toggleLastRate,
    lastRates: ratesByProduct,
    loadingLastRates,
    hasCustomer: Boolean(normalizedCusId),
    getLastRate,
  };
}

export function formatLastRateTooltip(entry) {
  if (!entry) return 'No previous rate found for this customer and product';
  const dateStr = entry.date
    ? new Date(entry.date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';
  const billPart = entry.bill_label ? ` (${entry.bill_label})` : '';
  const datePart = dateStr ? ` on ${dateStr}` : '';
  return `Last charged Rs. ${Number(entry.unit_rate || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}${datePart}${billPart} — Click to apply`;
}
