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
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Search as SearchIcon,
  Refresh as RefreshIcon,
  Inventory2 as InventoryIcon,
  WarningAmber as WarningIcon,
  ShoppingBag as PurchaseIcon,
  Warehouse as StockIcon,
  Close as CloseIcon,
} from '@mui/icons-material';

const DEFAULT_UNITS = ['pcs', 'kg', 'g', 'liter', 'ml', 'roll', 'pack', 'box', 'bag', 'dozen'];

const EMPTY_FORM = {
  raw_material_id: null,
  name: '',
  stock_quantity: '0',
  description: '',
  unit: 'pcs',
  cost_price: '0',
};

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

export default function RawMaterialsPage() {
  const router = useRouter();
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });
  const showSnack = (message, severity = 'success') => setSnack({ open: true, message, severity });

  const fetchMaterials = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/raw-materials');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load raw materials');
      setMaterials(Array.isArray(data) ? data : []);
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) => (
      String(m.raw_material_id || '').includes(q) ||
      String(m.name || '').toLowerCase().includes(q) ||
      String(m.description || '').toLowerCase().includes(q) ||
      String(m.unit || '').toLowerCase().includes(q)
    ));
  }, [materials, search]);

  const stats = useMemo(() => {
    let out = 0;
    let value = 0;
    materials.forEach((m) => {
      const qty = parseFloat(m.stock_quantity || 0);
      const cost = parseFloat(m.cost_price || 0);
      if (qty > 0) value += qty * cost;
      if (qty <= 0) out += 1;
    });
    return { total: materials.length, out, value };
  }, [materials]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (item) => {
    setForm({
      raw_material_id: item.raw_material_id,
      name: item.name || '',
      stock_quantity: String(item.stock_quantity ?? 0),
      description: item.description || '',
      unit: item.unit || 'pcs',
      cost_price: String(item.cost_price ?? 0),
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!form.name.trim()) {
      showSnack('Raw material name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(form.raw_material_id);
      const res = await fetch('/api/raw-materials', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_material_id: form.raw_material_id,
          name: form.name.trim(),
          stock_quantity: parseFloat(form.stock_quantity || 0),
          description: form.description.trim(),
          unit: form.unit || 'pcs',
          cost_price: parseFloat(form.cost_price || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to save raw material');
      showSnack(isEdit ? 'Raw material updated successfully' : 'Raw material added successfully');
      setDialogOpen(false);
      fetchMaterials();
    } catch (err) {
      showSnack(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/raw-materials?id=${deleteTarget.raw_material_id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to delete raw material');
      showSnack('Raw material deleted');
      setDeleteTarget(null);
      fetchMaterials();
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
                bgcolor: '#1565C0',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <InventoryIcon />
            </Box>
            <Box>
              <Typography variant="h5" fontWeight={800} color="#0F172A" sx={{ fontSize: { xs: '1.2rem', md: '1.5rem' } }}>
                Raw Material Products
              </Typography>
              <Typography variant="body2" color="#64748B">
                Manage raw materials used in H2O Enjoy Water production
              </Typography>
            </Box>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap" sx={{ width: { xs: '100%', md: 'auto' } }}>
            <Button
              variant="outlined"
              startIcon={<StockIcon />}
              onClick={() => router.push('/dashboard/raw-material-stock')}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, width: { xs: '100%', sm: 'auto' } }}
            >
              Raw Material Stock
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
              startIcon={<AddIcon />}
              onClick={openCreate}
              sx={{ borderRadius: 0, textTransform: 'none', fontWeight: 700, bgcolor: '#1565C0', width: { xs: '100%', sm: 'auto' } }}
            >
              Add Raw Material
            </Button>
          </Stack>
        </Box>

        {/* KPI Cards */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
            gap: 2,
            mb: 2.5,
          }}
        >
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #1565C0', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Total Raw Materials
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#0F172A" mt={0.5}>
              {stats.total}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #1B7A43', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Total Stock Value
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#1B7A43" mt={0.5}>
              Rs. {fmtMoney(stats.value)}
            </Typography>
          </Paper>
          <Paper elevation={0} sx={{ p: 2, border: '1px solid #DCE2EA', borderTop: '3px solid #C62828', borderRadius: 0 }}>
            <Typography variant="caption" fontWeight={700} color="#64748B" textTransform="uppercase">
              Out / Negative Stock
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#C62828" mt={0.5}>
              {stats.out}
            </Typography>
          </Paper>
        </Box>

        {/* Search */}
        <Paper elevation={0} sx={{ p: 2, mb: 2, border: '1px solid #DCE2EA', borderRadius: 0 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField
              size="small"
              placeholder="Search by ID, name, description, unit..."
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
              <IconButton onClick={fetchMaterials} disabled={loading}>
                <RefreshIcon />
              </IconButton>
            </Tooltip>
          </Stack>
        </Paper>

        {/* Table */}
        <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #DCE2EA', borderRadius: 0, overflowX: 'auto' }}>
          {loading ? (
            <Box sx={{ p: 6, textAlign: 'center' }}>
              <CircularProgress size={32} />
            </Box>
          ) : (
            <Table size="small" sx={{ minWidth: 680 }}>
              <TableHead>
                <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                  <TableCell sx={{ fontWeight: 800, width: 80 }}>ID</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Name</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Description</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Unit</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="right">Cost Price</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="right">Stock</TableCell>
                  <TableCell sx={{ fontWeight: 800 }} align="center">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 5, color: '#64748B' }}>
                      No raw materials found. Click <strong>Add Raw Material</strong> to create one.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((item) => {
                    const qty = parseFloat(item.stock_quantity || 0);
                    const isOut = qty <= 0;

                    return (
                      <TableRow key={item.raw_material_id} hover>
                        <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#475569' }}>
                          #{item.raw_material_id}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700} color="#0F172A">
                            {item.name}
                          </Typography>
                        </TableCell>
                        <TableCell sx={{ color: '#475569' }}>
                          {item.description || '—'}
                        </TableCell>
                        <TableCell>
                          <Chip label={item.unit || 'pcs'} size="small" variant="outlined" sx={{ borderRadius: 0 }} />
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>
                          Rs. {fmtMoney(item.cost_price)}
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                            {isOut && <WarningIcon fontSize="small" sx={{ color: '#C62828' }} />}
                            <Typography
                              variant="body2"
                              fontWeight={800}
                              sx={{ color: isOut ? '#C62828' : '#1B7A43' }}
                            >
                              {fmtNum(qty)} {item.unit}
                            </Typography>
                          </Stack>
                        </TableCell>
                        <TableCell align="center">
                          <Tooltip title="Edit">
                            <IconButton size="small" color="primary" onClick={() => openEdit(item)}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete">
                            <IconButton size="small" color="error" onClick={() => setDeleteTarget(item)}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          )}
        </TableContainer>

        {/* Create / Edit Dialog */}
        <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="sm" fullWidth>
          <form onSubmit={handleSave}>
            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#F8FAFC', borderBottom: '1px solid #DCE2EA' }}>
              <Typography variant="h6" fontWeight={800}>
                {form.raw_material_id ? `Edit Raw Material (#${form.raw_material_id})` : 'Add New Raw Material'}
              </Typography>
              <IconButton size="small" onClick={() => !saving && setDialogOpen(false)}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </DialogTitle>
            <DialogContent sx={{ pt: 2.5 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                  gap: 2,
                  mt: 0.5,
                }}
              >
                {form.raw_material_id && (
                  <TextField
                    label="ID"
                    size="small"
                    fullWidth
                    value={`#${form.raw_material_id}`}
                    InputProps={{ readOnly: true }}
                    sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, '& .MuiInputBase-root': { bgcolor: '#F8FAFC' } }}
                  />
                )}
                <TextField
                  label="Name"
                  fullWidth
                  size="small"
                  required
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. 19L Bottle Preform, Blue Cap, Label"
                  sx={{ gridColumn: form.raw_material_id ? 'auto' : '1 / -1' }}
                />
                <TextField
                  label="Stock"
                  type="number"
                  fullWidth
                  size="small"
                  inputProps={{ step: '0.0001' }}
                  value={form.stock_quantity}
                  onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                />
                <FormControl fullWidth size="small" required>
                  <InputLabel>Unit</InputLabel>
                  <Select
                    label="Unit"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  >
                    {DEFAULT_UNITS.map((u) => (
                      <MenuItem key={u} value={u}>{u}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label="Cost Price (Rs.)"
                  type="number"
                  fullWidth
                  size="small"
                  inputProps={{ step: '0.01', min: 0 }}
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                  sx={{ gridColumn: '1 / -1' }}
                />
                <TextField
                  label="Description"
                  fullWidth
                  size="small"
                  multiline
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional details or notes"
                  sx={{ gridColumn: '1 / -1' }}
                />
              </Box>
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #DCE2EA' }}>
              <Button onClick={() => setDialogOpen(false)} disabled={saving} sx={{ borderRadius: 0 }}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={saving}
                sx={{ borderRadius: 0, bgcolor: '#1565C0', fontWeight: 700 }}
              >
                {saving ? 'Saving...' : form.raw_material_id ? 'Update Raw Material' : 'Save Raw Material'}
              </Button>
            </DialogActions>
          </form>
        </Dialog>

        {/* Delete Confirm Dialog */}
        <Dialog open={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} maxWidth="xs" fullWidth>
          <DialogTitle fontWeight={800}>Delete Raw Material?</DialogTitle>
          <DialogContent>
            <Typography variant="body2">
              Are you sure you want to delete <strong>{deleteTarget?.name}</strong>?
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDeleteTarget(null)} disabled={deleting} sx={{ borderRadius: 0 }}>
              Cancel
            </Button>
            <Button color="error" variant="contained" onClick={handleDelete} disabled={deleting} sx={{ borderRadius: 0 }}>
              {deleting ? 'Deleting...' : 'Delete'}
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
