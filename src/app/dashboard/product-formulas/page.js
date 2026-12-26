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
  Autocomplete,
  Tooltip,
  Stack,
  Grid,
  Divider,
} from '@mui/material';
import {
  Science as FormulaIcon,
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Search as SearchIcon,
  Refresh as RefreshIcon,
  Factory as ProductionIcon,
  Inventory2 as RawMaterialIcon,
  Close as CloseIcon,
  CheckCircle as CheckIcon,
  WarningAmber as WarningIcon,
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

export default function ProductFormulasPage() {
  const router = useRouter();
  const [products, setProducts] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [formulaRows, setFormulaRows] = useState([]);
  const [saving, setSaving] = useState(false);

  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });
  const showSnack = (message, severity = 'success') => setSnack({ open: true, message, severity });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [fRes, rmRes] = await Promise.all([
        fetch('/api/product-formulas'),
        fetch('/api/raw-materials?status=ACTIVE'),
      ]);
      const [fData, rmData] = await Promise.all([fRes.json(), rmRes.json()]);
      if (!fRes.ok) throw new Error(fData?.error || 'Failed to load formulas');
      if (!rmRes.ok) throw new Error(rmData?.error || 'Failed to load raw materials');
      setProducts(Array.isArray(fData) ? fData : []);
      setRawMaterials(Array.isArray(rmData) ? rmData : []);
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.pro_title || '').toLowerCase().includes(q) ||
        String(p.category?.cat_name || '').toLowerCase().includes(q) ||
        String(p.sub_category?.sub_cat_name || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const stats = useMemo(() => {
    const configured = products.filter((p) => (p.formula_items?.length || 0) > 0).length;
    return {
      totalProducts: products.length,
      configured,
      unconfigured: products.length - configured,
      totalRawMaterials: rawMaterials.length,
    };
  }, [products, rawMaterials]);

  const openEditor = (product) => {
    setSelectedProduct(product);
    const existing = (product.formula_items || []).map((fi) => ({
      key: `${fi.formula_item_id || Date.now()}-${Math.random()}`,
      raw_material_id: fi.raw_material_id,
      quantity_per_unit: String(fi.quantity_per_unit ?? ''),
      unit: fi.unit || fi.raw_material?.unit || 'pcs',
      notes: fi.notes || '',
    }));
    setFormulaRows(
      existing.length > 0
        ? existing
        : [{ key: `new-${Date.now()}`, raw_material_id: null, quantity_per_unit: '1', unit: 'pcs', notes: '' }]
    );
    setEditorOpen(true);
  };

  const addFormulaRow = () => {
    setFormulaRows((prev) => [
      ...prev,
      { key: `new-${Date.now()}-${Math.random()}`, raw_material_id: null, quantity_per_unit: '1', unit: 'pcs', notes: '' },
    ]);
  };

  const removeFormulaRow = (key) => {
    setFormulaRows((prev) => prev.filter((r) => r.key !== key));
  };

  const updateRow = (key, patch) => {
    setFormulaRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const rmById = useMemo(() => {
    const map = new Map();
    rawMaterials.forEach((rm) => map.set(rm.raw_material_id, rm));
    return map;
  }, [rawMaterials]);

  const editorEstimatedUnitCost = useMemo(() => {
    return formulaRows.reduce((sum, r) => {
      const rm = rmById.get(r.raw_material_id);
      const qty = parseFloat(r.quantity_per_unit || 0);
      const cost = parseFloat(rm?.cost_price || 0);
      if (!Number.isFinite(qty) || !Number.isFinite(cost)) return sum;
      return sum + qty * cost;
    }, 0);
  }, [formulaRows, rmById]);

  const handleSaveFormula = async () => {
    if (!selectedProduct) return;
    const validRows = formulaRows.filter((r) => r.raw_material_id);
    for (let i = 0; i < validRows.length; i++) {
      const q = parseFloat(validRows[i].quantity_per_unit);
      if (!Number.isFinite(q) || q <= 0) {
        showSnack(`Row ${i + 1}: Quantity per unit must be greater than zero`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch('/api/product-formulas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pro_id: selectedProduct.pro_id,
          items: validRows.map((r) => ({
            raw_material_id: r.raw_material_id,
            quantity_per_unit: parseFloat(r.quantity_per_unit),
            unit: r.unit,
            notes: r.notes,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to save formula');
      showSnack(`Formula saved for "${selectedProduct.pro_title}"`);
      setEditorOpen(false);
      fetchData();
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setSaving(false);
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
                bgcolor: '#283593',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <FormulaIcon />
            </Box>
            <Box>
              <Typography variant="h5" fontWeight={800} color="#0F172A">
                Product Formula (BOM)
              </Typography>
              <Typography variant="body2" color="#64748B">
                Define how much of each raw material is consumed to manufacture 1 unit of each final product
              </Typography>
            </Box>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap" sx={{ width: { xs: '100%', md: 'auto' } }}>
            <Button
              variant="outlined"
              startIcon={<RawMaterialIcon />}
              onClick={() => router.push('/dashboard/raw-materials')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, width: { xs: '100%', sm: 'auto' } }}
            >
              Raw Materials
            </Button>
            <Button
              variant="contained"
              startIcon={<ProductionIcon />}
              onClick={() => router.push('/dashboard/production')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, bgcolor: '#1B7A43', width: { xs: '100%', sm: 'auto' } }}
            >
              Go to Production
            </Button>
          </Stack>
        </Box>

        {/* KPI Cards */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2, mb: 2.5 }}>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #1565C0', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Total Final Products
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#0F172A" mt={0.5}>
              {stats.totalProducts}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #1B7A43', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Formulas Configured
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#1B7A43" mt={0.5}>
              {stats.configured}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #B45309', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Without Formula
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#B45309" mt={0.5}>
              {stats.unconfigured}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #283593', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Active Raw Materials
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#283593" mt={0.5}>
              {stats.totalRawMaterials}
            </Typography>
          </Paper>
        </Box>

        {/* Search Bar */}
        <Paper elevation={0} sx={{ p: 2, mb: 2, border: '1px solid #DCE2EA', borderRadius: 0 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField
              size="small"
              placeholder="Search final product by name or category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ flex: 1 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
              }}
            />
            <Tooltip title="Refresh">
              <IconButton onClick={fetchData} disabled={loading}>
                <RefreshIcon />
              </IconButton>
            </Tooltip>
          </Stack>
        </Paper>

        {/* Products Formula Table */}
        <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #DCE2EA', borderRadius: 0, overflowX: 'auto' }}>
          {loading ? (
            <Box sx={{ p: 6, textAlign: 'center' }}><CircularProgress size={32} /></Box>
          ) : (
            <Table size="small" sx={{ minWidth: 740 }}>
              <TableHead>
                <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                  <TableCell sx={{ fontWeight: 800 }}>#</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Final Product</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Unit</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Raw Materials Consumed (per 1 unit)</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="right">Est. Material Cost / Unit</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="center">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 5, color: '#64748B' }}>
                      No final products found. Add final products first in <strong>Products → Product List</strong>.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProducts.map((p, idx) => {
                    const items = p.formula_items || [];
                    const hasFormula = items.length > 0;
                    return (
                      <TableRow key={p.pro_id} hover>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700} color="#0F172A">
                            {p.pro_title}
                          </Typography>
                          {p.category?.cat_name && (
                            <Typography variant="caption" color="#64748B">
                              {p.category.cat_name}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>{p.pro_unit || 'pcs'}</TableCell>
                        <TableCell>
                          {hasFormula ? (
                            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                              {items.map((fi) => (
                                <Chip
                                  key={fi.formula_item_id}
                                  size="small"
                                  variant="outlined"
                                  label={`${fi.raw_material?.name || 'RM'}: ${fmtNum(fi.quantity_per_unit)} ${fi.unit || fi.raw_material?.unit || ''}`}
                                  sx={{ borderRadius: 0, fontSize: 11, bgcolor: '#F8FAFC' }}
                                />
                              ))}
                            </Stack>
                          ) : (
                            <Typography variant="caption" color="#94A3B8" fontStyle="italic">
                              Not configured yet
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          Rs. {fmtMoney(p.estimated_unit_cost)}
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            icon={hasFormula ? <CheckIcon fontSize="small" /> : <WarningIcon fontSize="small" />}
                            label={hasFormula ? `${items.length} Material(s)` : 'No Formula'}
                            color={hasFormula ? 'success' : 'warning'}
                            sx={{ borderRadius: 0, fontWeight: 700, fontSize: 11 }}
                          />
                        </TableCell>
                        <TableCell align="center">
                          <Button
                            size="small"
                            variant={hasFormula ? 'outlined' : 'contained'}
                            startIcon={<EditIcon fontSize="small" />}
                            onClick={() => openEditor(p)}
                            sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700 }}
                          >
                            {hasFormula ? 'Edit Formula' : 'Set Formula'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          )}
        </TableContainer>

        {/* Formula Editor Dialog */}
        <Dialog open={editorOpen} onClose={() => !saving && setEditorOpen(false)} maxWidth="md" fullWidth>
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#F8FAFC', borderBottom: '1px solid #DCE2EA' }}>
            <Box>
              <Typography variant="h6" fontWeight={800}>
                Configure Formula: {selectedProduct?.pro_title}
              </Typography>
              <Typography variant="caption" color="#64748B">
                Specify the raw materials consumed to produce <strong>1 {selectedProduct?.pro_unit || 'unit'}</strong> of this final product
              </Typography>
            </Box>
            <IconButton size="small" onClick={() => !saving && setEditorOpen(false)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </DialogTitle>
          <DialogContent sx={{ pt: 2.5 }}>
            {rawMaterials.length === 0 ? (
              <Alert severity="warning" sx={{ borderRadius: 0 }}>
                No active raw materials found. Please add raw materials first on the Raw Materials page.
              </Alert>
            ) : (
              <>
                <TableContainer sx={{ border: '1px solid #DCE2EA', mb: 2, overflowX: 'auto' }}>
                  <Table size="small" sx={{ minWidth: 560 }}>
                    <TableHead>
                      <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                        <TableCell sx={{ fontWeight: 800, width: '40%' }}>Raw Material</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '18%' }}>Qty / 1 Unit</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '12%' }}>Unit</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '18%' }} align="right">Est. Cost / Unit</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '12%' }} align="center">Remove</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {formulaRows.map((row) => {
                        const selectedRm = rmById.get(row.raw_material_id) || null;
                        const qty = parseFloat(row.quantity_per_unit || 0);
                        const lineCost = (Number.isFinite(qty) ? qty : 0) * parseFloat(selectedRm?.cost_price || 0);
                        return (
                          <TableRow key={row.key}>
                            <TableCell>
                              <Autocomplete
                                size="small"
                                options={rawMaterials}
                                value={selectedRm}
                                getOptionLabel={(opt) => `${opt.name} (${opt.unit}) — Stock: ${fmtNum(opt.stock_quantity)}`}
                                isOptionEqualToValue={(a, b) => a.raw_material_id === b.raw_material_id}
                                onChange={(_, newVal) => {
                                  updateRow(row.key, {
                                    raw_material_id: newVal ? newVal.raw_material_id : null,
                                    unit: newVal ? newVal.unit : 'pcs',
                                  });
                                }}
                                renderInput={(params) => (
                                  <TextField {...params} placeholder="Select raw material..." />
                                )}
                              />
                            </TableCell>
                            <TableCell>
                              <TextField
                                size="small"
                                type="number"
                                fullWidth
                                inputProps={{ step: '0.0001', min: 0 }}
                                value={row.quantity_per_unit}
                                onChange={(e) => updateRow(row.key, { quantity_per_unit: e.target.value })}
                              />
                            </TableCell>
                            <TableCell>
                              <Chip label={selectedRm?.unit || row.unit || 'pcs'} size="small" variant="outlined" sx={{ borderRadius: 0 }} />
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                              Rs. {fmtMoney(lineCost)}
                            </TableCell>
                            <TableCell align="center">
                              <IconButton size="small" color="error" onClick={() => removeFormulaRow(row.key)}>
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>

                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                  <Button
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={addFormulaRow}
                    sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700 }}
                  >
                    Add Raw Material Row
                  </Button>
                  <Paper elevation={0} sx={{ px: 2, py: 1, bgcolor: '#EDF7F1', border: '1px solid #1B7A43', borderRadius: 0 }}>
                    <Typography variant="body2" fontWeight={800} color="#135A31">
                      Estimated Raw Material Cost per 1 {selectedProduct?.pro_unit || 'unit'}: Rs. {fmtMoney(editorEstimatedUnitCost)}
                    </Typography>
                  </Paper>
                </Box>
              </>
            )}
          </DialogContent>
          <Divider />
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setEditorOpen(false)} disabled={saving} sx={{ borderRadius: 0 }}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleSaveFormula}
              disabled={saving || rawMaterials.length === 0}
              sx={{ borderRadius: 0, bgcolor: '#1565C0', fontWeight: 700 }}
            >
              {saving ? 'Saving...' : 'Save Formula'}
            </Button>
          </DialogActions>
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
