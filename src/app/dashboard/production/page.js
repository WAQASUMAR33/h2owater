'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import DashboardLayout from '../components/dashboard-layout';
import {
  Box,
  Typography,
  Button,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Chip,
  Alert,
  Snackbar,
  CircularProgress,
  Autocomplete,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Tooltip,
  Stack,
  Grid,
} from '@mui/material';
import {
  Factory as ProductionIcon,
  Science as FormulaIcon,
  Warehouse as StockIcon,
  Refresh as RefreshIcon,
  Delete as DeleteIcon,
  Visibility as ViewIcon,
  WarningAmber as WarningIcon,
  CheckCircle as CheckIcon,
  Close as CloseIcon,
  PlayArrow as ProduceIcon,
} from '@mui/icons-material';

function fmtNum(val, maxDec = 4) {
  const n = parseFloat(val ?? 0);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: maxDec });
}

function fmtMoney(val) {
  const n = parseFloat(val ?? 0);
  if (!Number.isFinite(n)) return '0.00';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function ProductionPage() {
  const router = useRouter();
  const [products, setProducts] = useState([]);
  const [stores, setStores] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);

  // Production form state
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [storeId, setStoreId] = useState('');
  const [quantityProduced, setQuantityProduced] = useState('1');
  const [productionDate, setProductionDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // View / Delete dialogs
  const [viewBatch, setViewBatch] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });
  const showSnack = (message, severity = 'success') => setSnack({ open: true, message, severity });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes, bRes] = await Promise.all([
        fetch('/api/product-formulas'),
        fetch('/api/stores'),
        fetch('/api/production?limit=150'),
      ]);
      const [pData, sData, bData] = await Promise.all([pRes.json(), sRes.json(), bRes.json()]);
      const prodList = Array.isArray(pData) ? pData : [];
      const storeList = sData?.success && Array.isArray(sData.data)
        ? sData.data
        : Array.isArray(sData)
          ? sData
          : [];
      setProducts(prodList);
      setStores(storeList);
      setBatches(Array.isArray(bData) ? bData : []);

      setStoreId((prev) => prev || (storeList[0]?.storeid ? String(storeList[0].storeid) : ''));
      setSelectedProduct((prev) => {
        if (!prev) return null;
        return prodList.find((p) => p.pro_id === prev.pro_id) || null;
      });
    } catch (err) {
      showSnack(err.message || 'Failed to load production data', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Live preview of raw materials that will be consumed
  const consumptionPreview = useMemo(() => {
    if (!selectedProduct) return { rows: [], totalCost: 0, shortages: [] };
    const qty = parseFloat(quantityProduced || 0);
    const validQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const formulaItems = selectedProduct.formula_items || [];
    let totalCost = 0;
    const shortages = [];

    const rows = formulaItems.map((fi) => {
      const rm = fi.raw_material;
      const perUnit = parseFloat(fi.quantity_per_unit || 0);
      const required = Number((perUnit * validQty).toFixed(4));
      const available = parseFloat(rm?.stock_quantity || 0);
      const after = Number((available - required).toFixed(4));
      const unitCost = parseFloat(rm?.cost_price || 0);
      const lineCost = Number((required * unitCost).toFixed(2));
      totalCost += lineCost;
      const isShort = after < 0;
      if (isShort) {
        shortages.push({
          name: rm?.name || 'Raw Material',
          unit: fi.unit || rm?.unit || '',
          required,
          available,
          deficit: Math.abs(after),
        });
      }
      return {
        formula_item_id: fi.formula_item_id,
        name: rm?.name || 'Raw Material',
        unit: fi.unit || rm?.unit || '',
        perUnit,
        required,
        available,
        after,
        unitCost,
        lineCost,
        isShort,
      };
    });

    return { rows, totalCost: Number(totalCost.toFixed(2)), shortages };
  }, [selectedProduct, quantityProduced]);

  const handleProduce = async (e) => {
    e?.preventDefault();
    if (!selectedProduct) {
      showSnack('Please select a final product', 'error');
      return;
    }
    if (!storeId) {
      showSnack('Please select a destination store', 'error');
      return;
    }
    const qty = parseFloat(quantityProduced);
    if (!Number.isFinite(qty) || qty <= 0) {
      showSnack('Quantity produced must be greater than zero', 'error');
      return;
    }
    if (!selectedProduct.formula_items || selectedProduct.formula_items.length === 0) {
      showSnack('This product has no raw material formula. Please configure its formula first.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/production', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pro_id: selectedProduct.pro_id,
          store_id: parseInt(storeId, 10),
          quantity_produced: qty,
          production_date: productionDate,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to record production');

      const warnCount = data?.shortages?.length || 0;
      if (warnCount > 0) {
        showSnack(
          `Production ${data.batch?.batch_no} recorded with ${warnCount} raw material stock warning(s).`,
          'warning'
        );
      } else {
        showSnack(`Production ${data.batch?.batch_no} recorded! Final stock added & raw materials deducted.`);
      }
      setQuantityProduced('1');
      setNotes('');
      fetchAll();
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBatch = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/production?id=${deleteTarget.production_id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to reverse production batch');
      showSnack(`Batch ${deleteTarget.batch_no} reversed & deleted`);
      setDeleteTarget(null);
      fetchAll();
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardLayout>
      <Box sx={{ p: { xs: 1.5, md: 2.5 }, maxWidth: 1440, mx: 'auto' }}>
        {/* Header */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
            mb: 2.5,
            pb: 2,
            borderBottom: '1px solid #DCE2EA',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Box
              sx={{
                width: 42,
                height: 42,
                bgcolor: '#1B7A43',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ProductionIcon />
            </Box>
            <Box>
              <Typography variant="h5" fontWeight={800} color="#0F172A">
                Production / Manufacture Final Product
              </Typography>
              <Typography variant="body2" color="#64748B">
                Manufacture finished water products — adds to final product stock & automatically deducts raw materials per formula
              </Typography>
            </Box>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap" sx={{ width: { xs: '100%', md: 'auto' } }}>
            <Button
              variant="outlined"
              startIcon={<FormulaIcon />}
              onClick={() => router.push('/dashboard/product-formulas')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, width: { xs: '100%', sm: 'auto' } }}
            >
              Product Formulas
            </Button>
            <Button
              variant="outlined"
              startIcon={<StockIcon />}
              onClick={() => router.push('/dashboard/raw-material-stock')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, width: { xs: '100%', sm: 'auto' } }}
            >
              Raw Material Stock
            </Button>
          </Stack>
        </Box>

        {/* Make Final Product Card */}
        <Paper elevation={0} sx={{ p: 2.5, mb: 3, border: '1px solid #DCE2EA', borderTop: '3px solid #1B7A43', borderRadius: 0 }}>
          <Typography variant="subtitle1" fontWeight={800} color="#0F172A" mb={2}>
            New Production Entry
          </Typography>
          <form onSubmit={handleProduce}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  md: 'minmax(0, 2.8fr) minmax(0, 1.1fr) minmax(0, 1.2fr) minmax(0, 0.9fr)',
                },
                gap: 2,
                alignItems: 'center',
              }}
            >
              <Box sx={{ gridColumn: { xs: '1 / -1', sm: '1 / -1', md: 'auto' }, minWidth: 0 }}>
                <Autocomplete
                  fullWidth
                  size="small"
                  options={products}
                  value={selectedProduct}
                  getOptionLabel={(opt) => `${opt.pro_title} (${opt.pro_unit || 'liter'})`}
                  isOptionEqualToValue={(a, b) => a.pro_id === b.pro_id}
                  onChange={(_, val) => setSelectedProduct(val)}
                  renderOption={(props, opt) => {
                    const { key, ...rest } = props;
                    const count = opt.formula_items?.length || 0;
                    return (
                      <li key={opt.pro_id ?? key} {...rest}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 1 }}>
                          <Typography variant="body2" fontWeight={600}>{opt.pro_title}</Typography>
                          <Chip
                            size="small"
                            label={count > 0 ? `${count} RM` : 'No Formula'}
                            color={count > 0 ? 'success' : 'warning'}
                            sx={{ borderRadius: 0, height: 20, fontSize: 10 }}
                          />
                        </Box>
                      </li>
                    );
                  }}
                  renderInput={(params) => (
                    <TextField {...params} fullWidth label="Final Product *" placeholder="Select final product..." />
                  )}
                />
              </Box>

              <TextField
                label={`Qty Produced (${selectedProduct?.pro_unit || 'liter'}) *`}
                type="number"
                size="small"
                fullWidth
                required
                inputProps={{ step: '0.01', min: 0.01 }}
                value={quantityProduced}
                onChange={(e) => setQuantityProduced(e.target.value)}
              />

              <TextField
                label="Production Date"
                type="date"
                size="small"
                fullWidth
                InputLabelProps={{ shrink: true }}
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
              />

              <Button
                type="submit"
                variant="contained"
                fullWidth
                startIcon={<ProduceIcon />}
                disabled={submitting || !selectedProduct || (selectedProduct.formula_items?.length || 0) === 0}
                sx={{
                  borderRadius: 0,
                  bgcolor: '#1B7A43',
                  fontWeight: 800,
                  height: 40,
                  textTransform: 'none',
                  gridColumn: { xs: '1 / -1', sm: '1 / -1', md: 'auto' },
                }}
              >
                {submitting ? 'Saving...' : 'Produce'}
              </Button>

              <TextField
                label="Batch Notes (optional)"
                size="small"
                fullWidth
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shift, operator, or batch remarks..."
                sx={{ gridColumn: '1 / -1' }}
              />
            </Box>
          </form>

          {/* Live Raw Material Consumption Preview */}
          {selectedProduct && (
            <Box sx={{ mt: 2.5 }}>
              {consumptionPreview.rows.length === 0 ? (
                <Alert
                  severity="warning"
                  sx={{ borderRadius: 0 }}
                  action={
                    <Button
                      color="inherit"
                      size="small"
                      variant="outlined"
                      onClick={() => router.push('/dashboard/product-formulas')}
                      sx={{ borderRadius: 0, fontWeight: 700 }}
                    >
                      Configure Formula
                    </Button>
                  }
                >
                  <strong>{selectedProduct.pro_title}</strong> does not have a raw material formula yet. Configure its formula first so raw materials can be deducted automatically.
                </Alert>
              ) : (
                <>
                  {consumptionPreview.shortages.length > 0 && (
                    <Alert severity="warning" icon={<WarningIcon />} sx={{ mb: 1.5, borderRadius: 0 }}>
                      <strong>Low Raw Material Stock Warning:</strong>{' '}
                      {consumptionPreview.shortages
                        .map((s) => `${s.name} (need ${fmtNum(s.required)} ${s.unit}, have ${fmtNum(s.available)} ${s.unit})`)
                        .join(' • ')}{' '}
                      — Production is allowed, and stock will go negative.
                    </Alert>
                  )}

                  <TableContainer sx={{ border: '1px solid #DCE2EA', overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 640 }}>
                      <TableHead>
                        <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                          <TableCell sx={{ fontWeight: 800 }}>Raw Material to Deduct</TableCell>
                          <TableCell sx={{ fontWeight: 800 }} align="right">Per 1 Unit</TableCell>
                          <TableCell sx={{ fontWeight: 800 }} align="right">Total Required</TableCell>
                          <TableCell sx={{ fontWeight: 800 }} align="right">Available Stock</TableCell>
                          <TableCell sx={{ fontWeight: 800 }} align="right">Stock After</TableCell>
                          <TableCell sx={{ fontWeight: 800 }} align="right">Est. Cost</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {consumptionPreview.rows.map((r) => (
                          <TableRow key={r.formula_item_id} sx={{ bgcolor: r.isShort ? '#FEF2F2' : undefined }}>
                            <TableCell sx={{ fontWeight: 700 }}>{r.name}</TableCell>
                            <TableCell align="right">{fmtNum(r.perUnit)} {r.unit}</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 800, color: '#C62828' }}>
                              -{fmtNum(r.required)} {r.unit}
                            </TableCell>
                            <TableCell align="right">{fmtNum(r.available)} {r.unit}</TableCell>
                            <TableCell
                              align="right"
                              sx={{ fontWeight: 800, color: r.isShort ? '#C62828' : '#1B7A43' }}
                            >
                              {fmtNum(r.after)} {r.unit}
                            </TableCell>
                            <TableCell align="right">Rs. {fmtMoney(r.lineCost)}</TableCell>
                          </TableRow>
                        ))}
                        <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                          <TableCell colSpan={5} align="right" sx={{ fontWeight: 800 }}>
                            Total Raw Material Cost for Batch:
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 900, color: '#0F172A' }}>
                            Rs. {fmtMoney(consumptionPreview.totalCost)}
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </TableContainer>
                </>
              )}
            </Box>
          )}
        </Paper>

        {/* Production History */}
        <Paper elevation={0} sx={{ border: '1px solid #DCE2EA', borderRadius: 0 }}>
          <Box sx={{ px: 2, py: 1.5, bgcolor: '#F8FAFC', borderBottom: '1px solid #DCE2EA', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="subtitle1" fontWeight={800} color="#0F172A">
              Production History ({batches.length})
            </Typography>
            <Tooltip title="Refresh">
              <IconButton size="small" onClick={fetchAll} disabled={loading}>
                <RefreshIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>

          {loading ? (
            <Box sx={{ p: 5, textAlign: 'center' }}><CircularProgress size={30} /></Box>
          ) : (
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small" sx={{ minWidth: 780 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                    <TableCell sx={{ fontWeight: 800 }}>Batch No</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Date</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Final Product</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Qty Produced</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Total RM Cost</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Cost / Unit</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="center">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {batches.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 5, color: '#64748B' }}>
                        No production batches recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    batches.map((b) => (
                      <TableRow key={b.production_id} hover>
                        <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#1565C0' }}>
                          {b.batch_no}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                          {fmtDateTime(b.production_date)}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>
                          {b.product?.pro_title || `#${b.pro_id}`}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#1B7A43' }}>
                          +{fmtNum(b.quantity_produced)} {b.product?.pro_unit || ''}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          Rs. {fmtMoney(b.total_raw_material_cost)}
                        </TableCell>
                        <TableCell align="right">Rs. {fmtMoney(b.unit_production_cost)}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            icon={b.had_low_stock_warning ? <WarningIcon fontSize="small" /> : <CheckIcon fontSize="small" />}
                            label={b.had_low_stock_warning ? 'Low RM Warning' : 'Completed'}
                            color={b.had_low_stock_warning ? 'warning' : 'success'}
                            sx={{ borderRadius: 0, fontWeight: 700, fontSize: 11 }}
                          />
                        </TableCell>
                        <TableCell align="center">
                          <Tooltip title="View Consumed Raw Materials">
                            <IconButton size="small" color="primary" onClick={() => setViewBatch(b)}>
                              <ViewIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Reverse & Delete Batch">
                            <IconButton size="small" color="error" onClick={() => setDeleteTarget(b)}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>

        {/* View Consumption Breakdown Dialog */}
        <Dialog open={Boolean(viewBatch)} onClose={() => setViewBatch(null)} maxWidth="md" fullWidth>
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#F8FAFC', borderBottom: '1px solid #DCE2EA' }}>
            <Box>
              <Typography variant="h6" fontWeight={800}>Batch {viewBatch?.batch_no}</Typography>
              <Typography variant="caption" color="#64748B">
                Produced {fmtNum(viewBatch?.quantity_produced)} {viewBatch?.product?.pro_unit} of {viewBatch?.product?.pro_title}
              </Typography>
            </Box>
            <IconButton size="small" onClick={() => setViewBatch(null)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </DialogTitle>
          <DialogContent sx={{ pt: 2 }}>
            {viewBatch?.notes && (
              <Alert severity="info" sx={{ mb: 2, borderRadius: 0 }}>
                <strong>Notes:</strong> {viewBatch.notes}
              </Alert>
            )}
            <TableContainer sx={{ border: '1px solid #DCE2EA', overflowX: 'auto' }}>
              <Table size="small" sx={{ minWidth: 560 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                    <TableCell sx={{ fontWeight: 800 }}>Raw Material</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Per Unit</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Deducted</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Stock Before</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Stock After</TableCell>
                    <TableCell sx={{ fontWeight: 800 }} align="right">Cost</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(viewBatch?.consumptions || []).map((c) => (
                    <TableRow key={c.consumption_id}>
                      <TableCell sx={{ fontWeight: 700 }}>{c.raw_material?.name || `#${c.raw_material_id}`}</TableCell>
                      <TableCell align="right">{fmtNum(c.quantity_per_unit)} {c.unit}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: '#C62828' }}>
                        -{fmtNum(c.total_quantity_consumed)} {c.unit}
                      </TableCell>
                      <TableCell align="right">{fmtNum(c.stock_before)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{fmtNum(c.stock_after)}</TableCell>
                      <TableCell align="right">Rs. {fmtMoney(c.total_cost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setViewBatch(null)} sx={{ borderRadius: 0 }}>Close</Button>
          </DialogActions>
        </Dialog>

        {/* Reverse & Delete Confirm Dialog */}
        <Dialog open={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} maxWidth="xs" fullWidth>
          <DialogTitle fontWeight={800}>Reverse & Delete Production Batch?</DialogTitle>
          <DialogContent>
            <Typography variant="body2">
              This will delete batch <strong>{deleteTarget?.batch_no}</strong>, deduct{' '}
              <strong>{fmtNum(deleteTarget?.quantity_produced)}</strong> from{' '}
              <strong>{deleteTarget?.product?.pro_title}</strong> stock, and restore all consumed raw materials back to stock.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDeleteTarget(null)} disabled={deleting} sx={{ borderRadius: 0 }}>Cancel</Button>
            <Button color="error" variant="contained" onClick={handleDeleteBatch} disabled={deleting} sx={{ borderRadius: 0 }}>
              {deleting ? 'Reversing...' : 'Reverse & Delete'}
            </Button>
          </DialogActions>
        </Dialog>

        <Snackbar
          open={snack.open}
          autoHideDuration={4500}
          onClose={() => setSnack((s) => ({ ...s, open: false }))}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        >
          <Alert severity={snack.severity} variant="filled" onClose={() => setSnack((s) => ({ ...s, open: false }))}>
            {snack.message}
          </Alert>
        </Snackbar>
      </Box>
    </DashboardLayout>
  );
}
