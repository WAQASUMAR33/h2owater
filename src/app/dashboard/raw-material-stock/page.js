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
  InputAdornment,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Tooltip,
  Stack,
  Grid,
  Tabs,
  Tab,
} from '@mui/material';
import {
  Warehouse as StockIcon,
  Search as SearchIcon,
  Refresh as RefreshIcon,
  Tune as AdjustIcon,
  ShoppingBag as PurchaseIcon,
  Factory as ProductionIcon,
  WarningAmber as WarningIcon,
  Close as CloseIcon,
  History as HistoryIcon,
  Inventory2 as InventoryIcon,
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

const MOVEMENT_COLORS = {
  PURCHASE: 'success',
  PURCHASE_EDIT: 'info',
  PURCHASE_DELETE: 'warning',
  PURCHASE_RETURN: 'warning',
  PRODUCTION: 'error',
  PRODUCTION_REVERSAL: 'info',
  ADJUSTMENT: 'secondary',
  OPENING: 'primary',
};

export default function RawMaterialStockPage() {
  const router = useRouter();
  const [tab, setTab] = useState(0);
  const [summary, setSummary] = useState({
    totalMaterials: 0,
    totalStockValue: 0,
    lowStockCount: 0,
    outOrNegativeCount: 0,
  });
  const [materials, setMaterials] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('ALL');
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');
  const [movementMaterialFilter, setMovementMaterialFilter] = useState('ALL');

  const [adjustDialog, setAdjustDialog] = useState({
    open: false,
    material: null,
    adjustment_type: 'ADD',
    quantity: '',
    notes: '',
  });
  const [adjusting, setAdjusting] = useState(false);
  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

  const showSnack = (message, severity = 'success') => setSnack({ open: true, message, severity });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (movementTypeFilter !== 'ALL') params.set('movement_type', movementTypeFilter);
      if (movementMaterialFilter !== 'ALL') params.set('raw_material_id', movementMaterialFilter);
      const res = await fetch(`/api/raw-materials/stock?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load raw material stock');
      setSummary(data.summary || { totalMaterials: 0, totalStockValue: 0, lowStockCount: 0, outOrNegativeCount: 0 });
      setMaterials(Array.isArray(data.materials) ? data.materials : []);
      setMovements(Array.isArray(data.movements) ? data.movements : []);
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [movementTypeFilter, movementMaterialFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      const qty = parseFloat(m.stock_quantity || 0);
      const min = parseFloat(m.low_stock_quantity || 0);
      if (stockFilter === 'LOW' && !(qty > 0 && qty <= min)) return false;
      if (stockFilter === 'OUT' && !(qty <= 0)) return false;
      if (stockFilter === 'IN_STOCK' && !(qty > min)) return false;
      if (!q) return true;
      return (
        String(m.name || '').toLowerCase().includes(q) ||
        String(m.code || '').toLowerCase().includes(q) ||
        String(m.category || '').toLowerCase().includes(q)
      );
    });
  }, [materials, search, stockFilter]);

  const openAdjust = (material) => {
    setAdjustDialog({
      open: true,
      material,
      adjustment_type: 'ADD',
      quantity: '',
      notes: '',
    });
  };

  const handleAdjustSubmit = async (e) => {
    e?.preventDefault();
    if (!adjustDialog.material) return;
    const qty = parseFloat(adjustDialog.quantity);
    if (!Number.isFinite(qty) || (adjustDialog.adjustment_type !== 'SET' && qty <= 0)) {
      showSnack('Enter a valid quantity', 'error');
      return;
    }
    setAdjusting(true);
    try {
      const res = await fetch('/api/raw-materials/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_material_id: adjustDialog.material.raw_material_id,
          adjustment_type: adjustDialog.adjustment_type,
          quantity: qty,
          notes: adjustDialog.notes || 'Manual stock adjustment',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to adjust stock');
      showSnack('Raw material stock updated');
      setAdjustDialog({ open: false, material: null, adjustment_type: 'ADD', quantity: '', notes: '' });
      fetchData();
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setAdjusting(false);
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
                bgcolor: '#0277BD',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <StockIcon />
            </Box>
            <Box>
              <Typography variant="h5" fontWeight={800} color="#0F172A">
                Raw Material Stock
              </Typography>
              <Typography variant="body2" color="#64748B">
                Monitor live raw material inventory, adjustments, purchases, and production deductions
              </Typography>
            </Box>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap" sx={{ width: { xs: '100%', md: 'auto' } }}>
            <Button
              variant="outlined"
              startIcon={<InventoryIcon />}
              onClick={() => router.push('/dashboard/raw-materials')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, width: { xs: '100%', sm: 'auto' } }}
            >
              Manage Raw Materials
            </Button>
            <Button
              variant="outlined"
              color="success"
              startIcon={<PurchaseIcon />}
              onClick={() => router.push('/dashboard/purchases?view=create')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, width: { xs: '100%', sm: 'auto' } }}
            >
              Purchase Raw Material
            </Button>
            <Button
              variant="contained"
              startIcon={<ProductionIcon />}
              onClick={() => router.push('/dashboard/production')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, bgcolor: '#1565C0', width: { xs: '100%', sm: 'auto' } }}
            >
              New Production
            </Button>
          </Stack>
        </Box>

        {/* KPI Cards */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2, mb: 2.5 }}>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #1565C0', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Total Raw Materials
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#0F172A" mt={0.5}>
              {summary.totalMaterials}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #1B7A43', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Stock Valuation
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#1B7A43" mt={0.5}>
              Rs. {fmtMoney(summary.totalStockValue)}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #B45309', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Low Stock
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#B45309" mt={0.5}>
              {summary.lowStockCount}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #C62828', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Out / Negative Stock
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#C62828" mt={0.5}>
              {summary.outOrNegativeCount}
            </Typography>
          </Paper>
        </Box>

        {/* Tabs */}
        <Paper elevation={0} sx={{ border: '1px solid #DCE2EA', borderRadius: 0, mb: 2 }}>
          <Tabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            variant="scrollable"
            scrollButtons="auto"
            sx={{ borderBottom: '1px solid #DCE2EA', px: 1 }}
          >
            <Tab icon={<StockIcon fontSize="small" />} iconPosition="start" label="Live Stock Levels" sx={{ fontWeight: 700, textTransform: 'none' }} />
            <Tab icon={<HistoryIcon fontSize="small" />} iconPosition="start" label={`Stock Movement History (${movements.length})`} sx={{ fontWeight: 700, textTransform: 'none' }} />
          </Tabs>

          {tab === 0 && (
            <Box sx={{ p: 2 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center" mb={2}>
                <TextField
                  size="small"
                  placeholder="Search raw materials..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  sx={{ flex: 1, minWidth: 220 }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" color="action" />
                      </InputAdornment>
                    ),
                  }}
                />
                <FormControl size="small" sx={{ minWidth: 180 }}>
                  <InputLabel>Stock Status</InputLabel>
                  <Select
                    label="Stock Status"
                    value={stockFilter}
                    onChange={(e) => setStockFilter(e.target.value)}
                  >
                    <MenuItem value="ALL">All Items</MenuItem>
                    <MenuItem value="IN_STOCK">Healthy Stock</MenuItem>
                    <MenuItem value="LOW">Low Stock</MenuItem>
                    <MenuItem value="OUT">Out / Negative Stock</MenuItem>
                  </Select>
                </FormControl>
                <Tooltip title="Refresh">
                  <IconButton onClick={fetchData} disabled={loading}>
                    <RefreshIcon />
                  </IconButton>
                </Tooltip>
              </Stack>

              {loading ? (
                <Box sx={{ p: 5, textAlign: 'center' }}><CircularProgress size={30} /></Box>
              ) : (
                <TableContainer sx={{ border: '1px solid #DCE2EA', overflowX: 'auto' }}>
                  <Table size="small" sx={{ minWidth: 740 }}>
                    <TableHead>
                      <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                        <TableCell sx={{ fontWeight: 800 }}>ID</TableCell>
                        <TableCell sx={{ fontWeight: 800 }}>Raw Material</TableCell>
                        <TableCell sx={{ fontWeight: 800 }}>Description</TableCell>
                        <TableCell sx={{ fontWeight: 800 }} align="right">Available Stock</TableCell>
                        <TableCell sx={{ fontWeight: 800 }} align="right">Unit Cost</TableCell>
                        <TableCell sx={{ fontWeight: 800 }} align="right">Stock Value</TableCell>
                        <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                        <TableCell sx={{ fontWeight: 800 }} align="center">Adjust</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredMaterials.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} align="center" sx={{ py: 4, color: '#64748B' }}>
                            No raw materials match the filter.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredMaterials.map((m) => {
                          const qty = parseFloat(m.stock_quantity || 0);
                          const min = parseFloat(m.low_stock_quantity || 0);
                          const cost = parseFloat(m.cost_price || 0);
                          const val = qty * cost;
                          const isOut = qty <= 0;
                          const isLow = !isOut && qty <= min;

                          return (
                            <TableRow key={m.raw_material_id} hover sx={{ bgcolor: qty < 0 ? '#FEF2F2' : undefined }}>
                              <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#475569' }}>#{m.raw_material_id}</TableCell>
                              <TableCell>
                                <Typography variant="body2" fontWeight={700}>{m.name}</Typography>
                              </TableCell>
                              <TableCell sx={{ color: '#475569' }}>{m.description || '—'}</TableCell>
                              <TableCell align="right">
                                <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                                  {(isOut || isLow) && <WarningIcon fontSize="small" sx={{ color: isOut ? '#C62828' : '#B45309' }} />}
                                  <Typography fontWeight={800} sx={{ color: isOut ? '#C62828' : isLow ? '#B45309' : '#1B7A43' }}>
                                    {fmtNum(qty)} {m.unit}
                                  </Typography>
                                </Stack>
                              </TableCell>
                              <TableCell align="right">Rs. {fmtMoney(cost)}</TableCell>
                              <TableCell align="right" sx={{ fontWeight: 700 }}>Rs. {fmtMoney(val)}</TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={qty < 0 ? 'NEGATIVE' : qty === 0 ? 'OUT OF STOCK' : isLow ? 'LOW STOCK' : 'IN STOCK'}
                                  color={isOut ? 'error' : isLow ? 'warning' : 'success'}
                                  sx={{ borderRadius: 0, fontWeight: 700, fontSize: 11 }}
                                />
                              </TableCell>
                              <TableCell align="center">
                                <Button
                                  size="small"
                                  variant="outlined"
                                  startIcon={<AdjustIcon fontSize="small" />}
                                  onClick={() => openAdjust(m)}
                                  sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700 }}
                                >
                                  Adjust
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          )}

          {tab === 1 && (
            <Box sx={{ p: 2 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center" mb={2}>
                <FormControl size="small" sx={{ minWidth: 220 }}>
                  <InputLabel>Raw Material</InputLabel>
                  <Select
                    label="Raw Material"
                    value={movementMaterialFilter}
                    onChange={(e) => setMovementMaterialFilter(e.target.value)}
                  >
                    <MenuItem value="ALL">All Raw Materials</MenuItem>
                    {materials.map((m) => (
                      <MenuItem key={m.raw_material_id} value={String(m.raw_material_id)}>
                        {m.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl size="small" sx={{ minWidth: 200 }}>
                  <InputLabel>Movement Type</InputLabel>
                  <Select
                    label="Movement Type"
                    value={movementTypeFilter}
                    onChange={(e) => setMovementTypeFilter(e.target.value)}
                  >
                    <MenuItem value="ALL">All Types</MenuItem>
                    <MenuItem value="PURCHASE">Purchase (+)</MenuItem>
                    <MenuItem value="PRODUCTION">Production Deduction (-)</MenuItem>
                    <MenuItem value="PRODUCTION_REVERSAL">Production Reversal (+)</MenuItem>
                    <MenuItem value="PURCHASE_RETURN">Purchase Return (-)</MenuItem>
                    <MenuItem value="ADJUSTMENT">Manual Adjustment</MenuItem>
                    <MenuItem value="OPENING">Opening Stock</MenuItem>
                  </Select>
                </FormControl>
                <Tooltip title="Refresh">
                  <IconButton onClick={fetchData} disabled={loading}>
                    <RefreshIcon />
                  </IconButton>
                </Tooltip>
              </Stack>

              <TableContainer sx={{ border: '1px solid #DCE2EA', overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 700 }}>
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                      <TableCell sx={{ fontWeight: 800 }}>Date & Time</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Raw Material</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Type</TableCell>
                      <TableCell sx={{ fontWeight: 800 }} align="right">Change</TableCell>
                      <TableCell sx={{ fontWeight: 800 }} align="right">Before</TableCell>
                      <TableCell sx={{ fontWeight: 800 }} align="right">After</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Notes</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {movements.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} align="center" sx={{ py: 4, color: '#64748B' }}>
                          No stock movements recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      movements.map((mv) => {
                        const ch = parseFloat(mv.quantity_change || 0);
                        return (
                          <TableRow key={mv.movement_id} hover>
                            <TableCell sx={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                              {fmtDateTime(mv.created_at)}
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>
                              {mv.raw_material?.name || `#${mv.raw_material_id}`}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={mv.movement_type}
                                color={MOVEMENT_COLORS[mv.movement_type] || 'default'}
                                sx={{ borderRadius: 0, fontWeight: 700, fontSize: 11 }}
                              />
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 800, color: ch >= 0 ? '#1B7A43' : '#C62828' }}>
                              {ch >= 0 ? '+' : ''}{fmtNum(ch)} {mv.raw_material?.unit || ''}
                            </TableCell>
                            <TableCell align="right">{fmtNum(mv.previous_stock)}</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>{fmtNum(mv.new_stock)}</TableCell>
                            <TableCell sx={{ color: '#475569', fontSize: 12 }}>{mv.notes || '—'}</TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </Paper>

        {/* Manual Adjustment Dialog */}
        <Dialog
          open={adjustDialog.open}
          onClose={() => !adjusting && setAdjustDialog((d) => ({ ...d, open: false }))}
          maxWidth="xs"
          fullWidth
        >
          <form onSubmit={handleAdjustSubmit}>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#F8FAFC', borderBottom: '1px solid #DCE2EA' }}>
              <Typography variant="h6" fontWeight={800}>Adjust Stock</Typography>
              <IconButton size="small" onClick={() => !adjusting && setAdjustDialog((d) => ({ ...d, open: false }))}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </DialogTitle>
            <DialogContent sx={{ pt: 2 }}>
              {adjustDialog.material && (
                <Alert severity="info" sx={{ mb: 2, borderRadius: 0 }}>
                  <strong>{adjustDialog.material.name}</strong> — Current Stock:{' '}
                  <strong>{fmtNum(adjustDialog.material.stock_quantity)} {adjustDialog.material.unit}</strong>
                </Alert>
              )}
              <Stack spacing={2}>
                <FormControl fullWidth size="small">
                  <InputLabel>Adjustment Type</InputLabel>
                  <Select
                    label="Adjustment Type"
                    value={adjustDialog.adjustment_type}
                    onChange={(e) => setAdjustDialog((d) => ({ ...d, adjustment_type: e.target.value }))}
                  >
                    <MenuItem value="ADD">Add Stock (+)</MenuItem>
                    <MenuItem value="SUBTRACT">Subtract / Damage (-)</MenuItem>
                    <MenuItem value="SET">Set Exact Stock (=)</MenuItem>
                  </Select>
                </FormControl>
                <TextField
                  label={`Quantity (${adjustDialog.material?.unit || 'unit'})`}
                  type="number"
                  size="small"
                  required
                  fullWidth
                  inputProps={{ step: '0.0001' }}
                  value={adjustDialog.quantity}
                  onChange={(e) => setAdjustDialog((d) => ({ ...d, quantity: e.target.value }))}
                />
                <TextField
                  label="Reason / Notes"
                  size="small"
                  fullWidth
                  multiline
                  rows={2}
                  value={adjustDialog.notes}
                  onChange={(e) => setAdjustDialog((d) => ({ ...d, notes: e.target.value }))}
                  placeholder="e.g. Physical count correction, damaged preforms"
                />
              </Stack>
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #DCE2EA' }}>
              <Button onClick={() => setAdjustDialog((d) => ({ ...d, open: false }))} disabled={adjusting} sx={{ borderRadius: 0 }}>
                Cancel
              </Button>
              <Button type="submit" variant="contained" disabled={adjusting} sx={{ borderRadius: 0, bgcolor: '#1565C0', fontWeight: 700 }}>
                {adjusting ? 'Saving...' : 'Apply Adjustment'}
              </Button>
            </DialogActions>
          </form>
        </Dialog>

        <Snackbar
          open={snack.open}
          autoHideDuration={4000}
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
