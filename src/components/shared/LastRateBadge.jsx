'use client';

import { Box, Tooltip, Typography } from '@mui/material';
import { formatLastRateTooltip } from '@/app/hooks/useLastCustomerRates';

export function LastRateToggleButton({ active = false, onClick }) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      title="Press Ctrl + L to toggle the customer's last charged rate for each product"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.6,
        px: 1,
        py: 0.35,
        border: '1px solid',
        borderColor: active ? '#7C3AED' : '#CBD5E1',
        bgcolor: active ? '#EDE9FE' : '#F8FAFC',
        color: active ? '#5B21B6' : '#64748B',
        fontSize: '0.72rem',
        fontWeight: 700,
        cursor: 'pointer',
        borderRadius: 0,
        '&:hover': { bgcolor: active ? '#DDD6FE' : '#F1F5F9' },
      }}
    >
      Ctrl + L: Last Rate {active ? 'VISIBLE' : 'HIDDEN'}
    </Box>
  );
}

export function LastRateHintBadge({
  entry,
  loading = false,
  hasCustomer = false,
  formatAmount,
  onApply,
  align = 'right',
}) {
  const fmt = (val) => {
    if (typeof formatAmount === 'function') return formatAmount(val);
    const n = Number(val || 0);
    return n % 1 === 0
      ? n.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  if (!hasCustomer) {
    return (
      <Typography
        sx={{
          fontSize: '0.68rem',
          fontWeight: 600,
          color: '#b45309',
          textAlign: align,
          mt: 0.25,
          lineHeight: 1.15,
          whiteSpace: 'nowrap',
        }}
      >
        Last: Select Customer
      </Typography>
    );
  }

  if (loading && !entry) {
    return (
      <Typography
        sx={{
          fontSize: '0.68rem',
          fontWeight: 600,
          color: '#64748b',
          textAlign: align,
          mt: 0.25,
          lineHeight: 1.15,
          whiteSpace: 'nowrap',
        }}
      >
        Last: ...
      </Typography>
    );
  }

  if (!entry) {
    return (
      <Tooltip title="No previous rate charged to this customer for this product" arrow placement="top">
        <Typography
          sx={{
            fontSize: '0.68rem',
            fontWeight: 600,
            color: '#64748b',
            textAlign: align,
            mt: 0.25,
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
          }}
        >
          Last: N/A
        </Typography>
      </Tooltip>
    );
  }

  const clickable = typeof onApply === 'function';

  return (
    <Tooltip title={formatLastRateTooltip(entry)} arrow placement="top">
      <Typography
        component="div"
        onClick={clickable ? () => onApply(entry.unit_rate) : undefined}
        sx={{
          fontSize: '0.7rem',
          fontWeight: 700,
          color: '#5B21B6',
          bgcolor: '#F5F3FF',
          border: '1px solid #DDD6FE',
          px: 0.5,
          py: 0.1,
          mt: 0.25,
          lineHeight: 1.2,
          textAlign: align,
          whiteSpace: 'nowrap',
          cursor: clickable ? 'pointer' : 'default',
          display: 'inline-block',
          '&:hover': clickable ? { bgcolor: '#EDE9FE', borderColor: '#7C3AED' } : {},
        }}
      >
        Last: {fmt(entry.unit_rate)}
        {entry.bill_label ? ` (${entry.bill_label})` : ''}
      </Typography>
    </Tooltip>
  );
}
