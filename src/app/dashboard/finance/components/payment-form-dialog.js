'use client';

import { memo, useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box,
  Typography,
  Button,
  TextField,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  InputAdornment,
  Stack,
  Alert,
  FormControl,
  Select,
  MenuItem,
  Divider,
  Chip,
} from '@mui/material';
import { buildFinancePaymentDescription, fmtAmt, numberToUrduWords } from '../payment-form-utils';

const EMPTY_FORM = {
  cash_account: '',
  cash_amount: '',
  discount: '',
  bank_account: '',
  bank_amount: '',
  description: '',
};

function PaymentFormDialog({
  open,
  onClose,
  mode = 'RECEIVE',
  customer,
  currentBalance = 0,
  cashAccounts = [],
  bankAccounts = [],
  defaultCashAccountId = '',
  onSubmit,
  loading = false,
  ledgerSerial = 1,
  initialValues = null,
  editPaymentId = null,
  authOpen = false,
}) {
  const isReceive = mode === 'RECEIVE';
  const isEditing = Boolean(editPaymentId);
  const [form, setForm] = useState(EMPTY_FORM);
  const [descriptionTouched, setDescriptionTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDescriptionTouched(Boolean(initialValues?.description));
    if (initialValues) {
      setForm({
        ...EMPTY_FORM,
        cash_account: initialValues.cash_account || defaultCashAccountId || '',
        cash_amount: initialValues.cash_amount ?? '',
        bank_account: initialValues.bank_account ?? '',
        bank_amount: initialValues.bank_amount ?? '',
        discount: initialValues.discount ?? '',
        description: initialValues.description ?? '',
      });
      return;
    }
    setForm({
      ...EMPTY_FORM,
      cash_account: defaultCashAccountId || '',
      description: buildFinancePaymentDescription(
        mode,
        customer?.cus_name || '',
        '',
        '',
        '',
        bankAccounts,
        ''
      ),
    });
  }, [open, mode, customer?.cus_id, customer?.cus_name, defaultCashAccountId, initialValues, editPaymentId]);

  const activeCashAccount = useMemo(() => {
    const targetId = form.cash_account || defaultCashAccountId;
    if (targetId) {
      const match = cashAccounts.find((c) => String(c.cus_id) === String(targetId));
      if (match) return match;
    }
    return cashAccounts[0] || null;
  }, [cashAccounts, form.cash_account, defaultCashAccountId]);

  const totalPreview = useMemo(
    () =>
      (parseFloat(form.cash_amount || 0) || 0) +
      (parseFloat(form.bank_amount || 0) || 0) +
      (parseFloat(form.discount || 0) || 0),
    [form.cash_amount, form.bank_amount, form.discount]
  );

  // Universal formula: closing_balance = opening_balance - debit_amount + credit_amount
  // Credit Amount Form (RECEIVE): new_balance = current_balance + totalPreview
  // Debit Amount Form  (PAY):     new_balance = current_balance - totalPreview
  const balanceAfter = useMemo(
    () => Number((isReceive ? currentBalance + totalPreview : currentBalance - totalPreview).toFixed(2)),
    [isReceive, currentBalance, totalPreview]
  );

  const urduWords = useMemo(() => numberToUrduWords(totalPreview), [totalPreview]);

  useEffect(() => {
    if (!open || descriptionTouched) return;
    const timer = setTimeout(() => {
      setForm((prev) => ({
        ...prev,
        description: buildFinancePaymentDescription(
          mode,
          customer?.cus_name || '',
          prev.cash_amount,
          prev.bank_amount,
          prev.bank_account,
          bankAccounts,
          prev.discount
        ),
      }));
    }, 200);
    return () => clearTimeout(timer);
  }, [
    open,
    descriptionTouched,
    mode,
    customer?.cus_name,
    form.cash_amount,
    form.bank_amount,
    form.bank_account,
    form.discount,
    bankAccounts,
  ]);

  const setField = useCallback((field, value) => {
    setForm((prev) => {
      if (field === 'bank_account' && !value) {
        return { ...prev, bank_account: '', bank_amount: '' };
      }
      return { ...prev, [field]: value };
    });
  }, []);

  const handleDescriptionChange = useCallback((value) => {
    setDescriptionTouched(true);
    setField('description', value);
  }, [setField]);

  const theme = isReceive
    ? {
        headerBg: '#15803d',
        accountBg: '#f0fdf4',
        accountBorder: '#bbf7d0',
        label: '#166534',
        name: '#14532d',
        balance: '#15803d',
        wordsBg: '#f0fdf4',
        wordsBorder: '#bbf7d0',
        wordsColor: '#15803d',
        btnBg: '#15803d',
        btnHover: '#166534',
        title: isEditing ? 'Edit Credit Amount Form' : 'Credit Amount Form',
        confirm: isEditing ? 'Update Credit' : 'Confirm Credit',
        afterLabel: 'After Credit Amount',
        afterHint: 'Credit Amount Form credits the selected account (new balance = current balance + total amount).',
      }
    : {
        headerBg: '#dc2626',
        accountBg: '#fef2f2',
        accountBorder: '#fecaca',
        label: '#991b1b',
        name: '#7f1d1d',
        balance: '#dc2626',
        wordsBg: '#fef2f2',
        wordsBorder: '#fecaca',
        wordsColor: '#dc2626',
        btnBg: '#dc2626',
        btnHover: '#b91c1c',
        title: isEditing ? 'Edit Debit Amount Form' : 'Debit Amount Form',
        confirm: isEditing ? 'Update Debit' : 'Confirm Debit',
        afterLabel: 'After Debit Amount',
        afterHint: 'Debit Amount Form debits the selected account (new balance = current balance - total amount).',
      };

  const handleDialogClose = () => {
    if (loading) return;
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={handleDialogClose}
      maxWidth="sm"
      fullWidth
      disableEnforceFocus={authOpen}
      disableAutoFocus={authOpen}
      hideBackdrop={false}
      sx={{
        '& .MuiDialog-container': {
          justifyContent: 'center',
          alignItems: 'center',
        },
      }}
      PaperProps={{
        sx: {
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 0,
          maxWidth: 620,
          m: { xs: 1, md: 2 },
          ...(authOpen
            ? {
                position: 'absolute',
                left: { xs: 12, md: 'calc(50% - 8px)' },
                top: '50%',
                transform: { xs: 'none', md: 'translate(-100%, -50%)' },
                m: 0,
              }
            : {}),
        },
      }}
    >
      {loading && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            bgcolor: 'rgba(255,255,255,0.82)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            px: 3,
          }}
        >
          <CircularProgress size={44} />
          <Typography sx={{ fontWeight: 700, color: '#0f172a' }}>Processing transaction…</Typography>
          <Typography variant="body2" color="text.secondary" textAlign="center">
            Please wait while we post the ledger entries and generate your receipt
          </Typography>
        </Box>
      )}
      <DialogTitle
        component="div"
        sx={{
          bgcolor: theme.headerBg,
          color: '#ffffff !important',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 3,
          py: 2,
        }}
      >
        <Typography variant="h6" sx={{ fontWeight: 800, color: '#ffffff !important' }}>
          {theme.title}
        </Typography>
        <Typography
          variant="subtitle2"
          sx={{
            fontWeight: 700,
            bgcolor: 'rgba(255,255,255,0.2)',
            color: '#ffffff !important',
            px: 1.5,
            py: 0.5,
            borderRadius: 0,
            fontFamily: 'monospace',
          }}
        >
          {isEditing ? `PAY-${editPaymentId}` : `Serial #${ledgerSerial}`}
        </Typography>
      </DialogTitle>

      <DialogContent sx={{ p: 3 }}>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {/* Selected Account & Current Balance Card */}
          <Box sx={{ p: 2, bgcolor: theme.accountBg, borderRadius: 0, border: `1px solid ${theme.accountBorder}` }}>
            <Grid container spacing={2} alignItems="center">
              <Grid item xs={12} sm={7}>
                <Typography variant="caption" sx={{ color: theme.label, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Selected Account
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 800, color: theme.name, lineHeight: 1.25 }}>
                  {customer?.cus_name || 'Individual Account'}
                </Typography>
              </Grid>
              <Grid item xs={12} sm={5} sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                <Typography variant="caption" sx={{ color: theme.label, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Current Balance
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: theme.balance, fontVariantNumeric: 'tabular-nums' }}>
                  PKR {fmtAmt(currentBalance)}
                </Typography>
              </Grid>
            </Grid>
          </Box>

          {/* Live After Balance Preview */}
          {totalPreview > 0 && (
            <Alert severity={isReceive ? 'success' : 'warning'} sx={{ py: 0.75, borderRadius: 0 }}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                  {theme.afterLabel}:{' '}
                  <Box component="span" sx={{ color: theme.balance, fontWeight: 900, fontFamily: 'monospace' }}>
                    PKR {fmtAmt(balanceAfter)}
                  </Box>
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#334155' }}>
                  Total Entered: PKR {fmtAmt(totalPreview)}
                </Typography>
              </Box>
              <Typography component="span" variant="caption" display="block" color="text.secondary" sx={{ mt: 0.25 }}>
                {theme.afterHint}
              </Typography>
            </Alert>
          )}

          <Divider sx={{ my: 0.5 }} />

          {/* Cash Amount + Active Cash Account Live Balance Pill */}
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 0.75 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155' }}>
                Cash Amount
              </Typography>
              {activeCashAccount && (
                <Chip
                  size="small"
                  label={`${activeCashAccount.cus_name} · Bal: PKR ${fmtAmt(activeCashAccount.cus_balance || 0)}`}
                  sx={{
                    borderRadius: 0,
                    fontWeight: 700,
                    fontSize: '0.75rem',
                    bgcolor: '#ecfdf5',
                    color: '#065f46',
                    border: '1px solid #a7f3d0',
                    height: 24,
                  }}
                />
              )}
            </Box>
            <TextField
              fullWidth
              type="number"
              value={form.cash_amount}
              onChange={(e) => setField('cash_amount', e.target.value)}
              placeholder="0.00"
              inputProps={{ min: 0, step: 'any' }}
              InputProps={{
                sx: { borderRadius: 0 },
                startAdornment: <InputAdornment position="start">PKR</InputAdornment>,
              }}
            />
          </Box>

          {/* Bank Account Dropdown (with Live Balance Pills) + Amount in Words */}
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 2, alignItems: 'stretch' }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
                Bank Account
              </Typography>
              <FormControl fullWidth>
                <Select
                  value={form.bank_account}
                  onChange={(e) => setField('bank_account', e.target.value)}
                  displayEmpty
                  sx={{ bgcolor: '#f8fafc', borderRadius: 0 }}
                  renderValue={(selected) => {
                    if (!selected) {
                      return <Typography variant="body2" sx={{ color: '#64748b' }}>Select Bank Account</Typography>;
                    }
                    const acc = bankAccounts.find((b) => String(b.cus_id) === String(selected));
                    if (!acc) return selected;
                    return (
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, width: '100%' }}>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {acc.cus_name}
                        </Typography>
                        <Box
                          component="span"
                          sx={{
                            px: 0.75,
                            py: 0.15,
                            bgcolor: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          PKR {fmtAmt(acc.cus_balance || 0)}
                        </Box>
                      </Box>
                    );
                  }}
                >
                  <MenuItem value="">
                    <Typography variant="body2" sx={{ color: '#64748b' }}>Select Bank Account</Typography>
                  </MenuItem>
                  {bankAccounts.map((account) => (
                    <MenuItem key={account.cus_id} value={account.cus_id}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 1.5 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#0f172a' }}>
                          {account.cus_name}
                        </Typography>
                        <Chip
                          size="small"
                          label={`PKR ${fmtAmt(account.cus_balance || 0)}`}
                          sx={{
                            borderRadius: 0,
                            height: 22,
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            bgcolor: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                          }}
                        />
                      </Box>
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>

            <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
                Amount in Words
              </Typography>
              {totalPreview > 0 ? (
                <Box
                  sx={{
                    p: 1.5,
                    bgcolor: theme.wordsBg,
                    borderRadius: 0,
                    border: `1px solid ${theme.wordsBorder}`,
                    flex: 1,
                    minHeight: 56,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography variant="body1" sx={{ fontWeight: 800, color: theme.wordsColor, fontSize: '0.95rem', textAlign: 'center' }}>
                    {urduWords}
                  </Typography>
                </Box>
              ) : (
                <Box
                  sx={{
                    p: 1.5,
                    bgcolor: '#f8fafc',
                    borderRadius: 0,
                    border: '1px dashed #cbd5e1',
                    flex: 1,
                    minHeight: 56,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                    Enter amount to see words
                  </Typography>
                </Box>
              )}
            </Box>
          </Box>

          {/* Bank Amount & Discount */}
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
                Bank Amount
              </Typography>
              <TextField
                fullWidth
                type="number"
                value={form.bank_amount}
                onChange={(e) => setField('bank_amount', e.target.value)}
                disabled={!form.bank_account}
                placeholder="0.00"
                inputProps={{ min: 0, step: 'any' }}
                InputProps={{
                  sx: { borderRadius: 0 },
                  startAdornment: <InputAdornment position="start">PKR</InputAdornment>,
                }}
              />
            </Box>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
                Discount (Optional)
              </Typography>
              <TextField
                fullWidth
                placeholder="0.00"
                type="number"
                value={form.discount}
                onChange={(e) => setField('discount', e.target.value)}
                inputProps={{ min: 0, step: 'any' }}
                InputProps={{
                  sx: { borderRadius: 0 },
                  startAdornment: <InputAdornment position="start">PKR</InputAdornment>,
                }}
              />
            </Box>
          </Box>

          <Divider sx={{ borderStyle: 'dotted', my: 0.5 }} />

          {/* Description */}
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
              Description
            </Typography>
            <TextField
              fullWidth
              multiline
              rows={3}
              value={form.description}
              onChange={(e) => handleDescriptionChange(e.target.value)}
              placeholder="Auto-filled from amounts; you can edit."
              sx={{ bgcolor: '#f8fafc', '& .MuiOutlinedInput-root': { borderRadius: 0 } }}
            />
          </Box>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ p: 2.5, borderTop: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
        <Button onClick={onClose} disabled={loading} sx={{ color: '#64748b', borderRadius: 0 }}>
          Cancel
        </Button>
        <Button
          onClick={() =>
            onSubmit({
              ...form,
              cash_account: form.cash_account || activeCashAccount?.cus_id || defaultCashAccountId || '',
            })
          }
          variant="contained"
          disabled={loading || totalPreview <= 0}
          startIcon={loading ? <CircularProgress size={20} color="inherit" /> : null}
          sx={{
            bgcolor: theme.btnBg,
            color: '#ffffff',
            borderRadius: 0,
            '&:hover': { bgcolor: theme.btnHover },
            px: 4,
            fontWeight: 700,
          }}
        >
          {loading ? 'Processing...' : theme.confirm}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default memo(PaymentFormDialog);
