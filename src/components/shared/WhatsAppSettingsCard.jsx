'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {
  WhatsApp as WhatsAppIcon,
  Refresh as RefreshIcon,
  Save as SaveIcon,
  Send as SendIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
  CheckCircle as CheckCircleIcon,
  WarningAmber as WarningAmberIcon,
  PowerOff as PowerOffIcon,
} from '@mui/icons-material';
import { invalidateWhatsAppGatewayCache } from '@/lib/whatsapp-local';

export default function WhatsAppSettingsCard({ onNotify }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [showToken, setShowToken] = useState(false);

  const [form, setForm] = useState({
    is_enabled: false,
    auto_send_on_sale: true,
    api_provider: 'green-api',
    api_url: 'https://api.green-api.com',
    instance_id: '',
    api_token: '',
    has_token: false,
    custom_caption: '',
  });

  const [connection, setConnection] = useState({
    connected: false,
    message: 'Disabled (Desktop Fallback)',
    provider: 'green-api',
  });

  const [testPhone, setTestPhone] = useState('');
  const [statusBanner, setStatusBanner] = useState(null);

  const notify = (message, severity = 'info') => {
    setStatusBanner({ message, severity });
    if (typeof onNotify === 'function') onNotify(message, severity);
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/whatsapp/settings', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to load WhatsApp settings');
      }
      const s = data.settings || {};
      setForm({
        is_enabled: Boolean(s.is_enabled),
        auto_send_on_sale: s.auto_send_on_sale !== false,
        api_provider: s.api_provider || 'green-api',
        api_url: s.api_url || 'https://api.green-api.com',
        instance_id: s.instance_id || '',
        api_token: s.api_token || '',
        has_token: Boolean(s.has_token),
        custom_caption: s.custom_caption || '',
      });
      setConnection(
        data.connection || {
          connected: false,
          message: s.is_enabled ? 'Not Authorized / Credentials Configured' : 'Disabled (Desktop Fallback)',
          provider: s.api_provider || 'green-api',
        }
      );
    } catch (err) {
      notify(err?.message || 'Could not load WhatsApp settings', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleRefreshStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/whatsapp/test', { cache: 'no-store' });
      const data = await res.json();
      setConnection({
        connected: Boolean(data?.connected),
        message: data?.message || (data?.connected ? 'Connected (Authorized)' : 'Not Authorized'),
        provider: data?.provider || form.api_provider,
      });
      notify(
        data?.connected
          ? `Gateway connected: ${data.message}`
          : `Gateway status: ${data?.message || 'Not authorized'}`,
        data?.connected ? 'success' : 'warning'
      );
    } catch (err) {
      notify(err?.message || 'Failed to check connection status', 'error');
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (form.is_enabled && !form.instance_id.trim()) {
      notify('Instance ID is required when WhatsApp API Gateway is enabled.', 'error');
      return;
    }

    setSaving(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/whatsapp/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_enabled: form.is_enabled,
          auto_send_on_sale: form.auto_send_on_sale,
          api_provider: form.api_provider,
          api_url: form.api_url.trim() || 'https://api.green-api.com',
          instance_id: form.instance_id.trim(),
          api_token: form.api_token.trim(),
          custom_caption: form.custom_caption,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to save WhatsApp settings');
      }

      invalidateWhatsAppGatewayCache();

      if (data.settings) {
        setForm({
          is_enabled: Boolean(data.settings.is_enabled),
          auto_send_on_sale: data.settings.auto_send_on_sale !== false,
          api_provider: data.settings.api_provider || 'green-api',
          api_url: data.settings.api_url || 'https://api.green-api.com',
          instance_id: data.settings.instance_id || '',
          api_token: data.settings.api_token || '',
          has_token: Boolean(data.settings.has_token),
          custom_caption: data.settings.custom_caption || '',
        });
      }
      if (data.connection) {
        setConnection(data.connection);
      }

      notify(
        data.connection?.connected
          ? 'WhatsApp settings saved — Gateway Connected!'
          : `WhatsApp settings saved (${data.connection?.message || 'Saved'}).`,
        data.connection?.connected || !form.is_enabled ? 'success' : 'warning'
      );
    } catch (err) {
      notify(err?.message || 'Error saving WhatsApp settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!testPhone.trim()) {
      notify('Enter a recipient phone number to send a test message.', 'error');
      return;
    }
    setSendingTest(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/whatsapp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testPhone.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to send test message');
      }
      notify(data.message || `Test message sent to ${data.phone}!`, 'success');
    } catch (err) {
      notify(err?.message || 'Failed to send test message', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const renderConnectionBadge = () => {
    if (!form.is_enabled) {
      return (
        <Chip
          icon={<PowerOffIcon sx={{ fontSize: 16 }} />}
          label="Disabled (Desktop Fallback)"
          size="small"
          sx={{
            borderRadius: 0,
            fontWeight: 700,
            bgcolor: '#f1f5f9',
            color: '#475569',
            border: '1px solid #cbd5e1',
          }}
        />
      );
    }
    if (connection.connected) {
      return (
        <Chip
          icon={<CheckCircleIcon sx={{ fontSize: 16, color: '#15803d !important' }} />}
          label={connection.message || 'Connected (Authorized)'}
          size="small"
          sx={{
            borderRadius: 0,
            fontWeight: 700,
            bgcolor: '#dcfce7',
            color: '#15803d',
            border: '1px solid #86efac',
          }}
        />
      );
    }
    return (
      <Chip
        icon={<WarningAmberIcon sx={{ fontSize: 16, color: '#b45309 !important' }} />}
        label={connection.message || 'Not Authorized / Credentials Configured'}
        size="small"
        sx={{
          borderRadius: 0,
          fontWeight: 700,
          bgcolor: '#fef3c7',
          color: '#b45309',
          border: '1px solid #fcd34d',
        }}
      />
    );
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
        <CircularProgress size={24} />
        <Typography variant="body2" color="text.secondary">
          Loading WhatsApp Gateway settings...
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Card
        variant="outlined"
        sx={{
          borderRadius: 0,
          borderColor: '#cbd5e1',
          bgcolor: '#ffffff',
        }}
      >
        {/* Card Header */}
        <Box
          sx={{
            px: 3,
            py: 2,
            bgcolor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                bgcolor: '#15803d',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <WhatsAppIcon />
            </Box>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                WhatsApp Automation Gateway
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b' }}>
                Configure Green-API (primary) or UltraMsg to dispatch invoice images and alerts automatically.
              </Typography>
            </Box>
          </Box>

          <Stack direction="row" spacing={1} alignItems="center">
            {renderConnectionBadge()}
            <Button
              size="small"
              variant="outlined"
              startIcon={checking ? <CircularProgress size={14} /> : <RefreshIcon />}
              onClick={handleRefreshStatus}
              disabled={checking || saving}
              sx={{ borderRadius: 0, fontWeight: 700, textTransform: 'none' }}
            >
              Refresh Status
            </Button>
          </Stack>
        </Box>

        <Box component="form" onSubmit={handleSave} sx={{ p: 3 }}>
          {statusBanner && (
            <Alert
              severity={statusBanner.severity}
              onClose={() => setStatusBanner(null)}
              sx={{ mb: 2.5, borderRadius: 0 }}
            >
              {statusBanner.message}
            </Alert>
          )}

          {/* Toggles Row */}
          <Box
            sx={{
              p: 2,
              mb: 3,
              bgcolor: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 3,
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <FormControlLabel
              control={
                <Switch
                  checked={form.is_enabled}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_enabled: e.target.checked }))}
                  color="success"
                />
              }
              label={
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                    Enable WhatsApp API Gateway
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                    When disabled, Send WhatsApp buttons fall back to local WhatsApp Desktop (clipboard + link).
                  </Typography>
                </Box>
              }
            />

            <FormControlLabel
              control={
                <Switch
                  checked={form.auto_send_on_sale}
                  disabled={!form.is_enabled}
                  onChange={(e) => setForm((prev) => ({ ...prev, auto_send_on_sale: e.target.checked }))}
                  color="primary"
                />
              }
              label={
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700, color: form.is_enabled ? '#0f172a' : '#94a3b8' }}>
                    Auto-send Bill on Sale Save
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                    Automatically dispatch invoice image to customer WhatsApp after saving a sale.
                  </Typography>
                </Box>
              }
            />
          </Box>

          {/* Provider & Credentials Grid */}
          <Grid container spacing={2.5}>
            <Grid item xs={12} md={6}>
              <FormControl fullWidth size="small">
                <InputLabel>Gateway Provider</InputLabel>
                <Select
                  label="Gateway Provider"
                  value={form.api_provider}
                  onChange={(e) => {
                    const nextProvider = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      api_provider: nextProvider,
                      api_url:
                        nextProvider === 'ultramsg'
                          ? 'https://api.ultramsg.com'
                          : prev.api_url === 'https://api.ultramsg.com' || !prev.api_url
                            ? 'https://api.green-api.com'
                            : prev.api_url,
                    }));
                  }}
                  sx={{ borderRadius: 0 }}
                >
                  <MenuItem value="green-api">Green-API (Recommended Primary)</MenuItem>
                  <MenuItem value="ultramsg">UltraMsg (Fallback Provider)</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                label="API URL / Host"
                value={form.api_url}
                onChange={(e) => setForm((prev) => ({ ...prev, api_url: e.target.value }))}
                placeholder="https://api.green-api.com"
                helperText={
                  form.api_provider === 'green-api'
                    ? 'From Green-API console (e.g. https://api.green-api.com or https://7103.api.greenapi.com)'
                    : 'UltraMsg host (default: https://api.ultramsg.com)'
                }
                InputProps={{ sx: { borderRadius: 0 } }}
              />
            </Grid>

            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                required={form.is_enabled}
                label={form.api_provider === 'green-api' ? 'idInstance / Instance ID' : 'Instance ID'}
                value={form.instance_id}
                onChange={(e) => setForm((prev) => ({ ...prev, instance_id: e.target.value }))}
                placeholder={form.api_provider === 'green-api' ? 'e.g. 1101823456' : 'e.g. instance12345'}
                helperText="Required when gateway is enabled"
                InputProps={{ sx: { borderRadius: 0 } }}
              />
            </Grid>

            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                type={showToken ? 'text' : 'password'}
                label={form.api_provider === 'green-api' ? 'apiTokenInstance / API Token' : 'API Token'}
                value={form.api_token}
                onChange={(e) => setForm((prev) => ({ ...prev, api_token: e.target.value }))}
                placeholder={form.has_token ? 'Leave masked to keep existing token' : 'Enter API token'}
                helperText={
                  form.has_token
                    ? 'Token is stored securely. Leave masked or blank to keep current token.'
                    : 'Paste your provider API token'
                }
                InputProps={{
                  sx: { borderRadius: 0 },
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={() => setShowToken((prev) => !prev)}
                        edge="end"
                        aria-label="Toggle token visibility"
                      >
                        {showToken ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                fullWidth
                multiline
                minRows={3}
                size="small"
                label="Default Message Caption"
                value={form.custom_caption}
                onChange={(e) => setForm((prev) => ({ ...prev, custom_caption: e.target.value }))}
                placeholder="Assalam-o-Alaikum, thank you for shopping at H2O Enjoy Water. Here is your bill."
                helperText="Prepended automatically to invoice summary fields (Invoice #, Customer, Current Bill, Payment, Balances)."
                InputProps={{ sx: { borderRadius: 0 } }}
              />
            </Grid>
          </Grid>

          <Box sx={{ mt: 2.5, display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              type="submit"
              variant="contained"
              disabled={saving}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
              sx={{
                borderRadius: 0,
                fontWeight: 700,
                bgcolor: '#15803d',
                color: '#ffffff',
                px: 3,
                '&:hover': { bgcolor: '#166534' },
              }}
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          </Box>
        </Box>

        <Divider />

        {/* Send Test Message Section */}
        <Box sx={{ p: 3, bgcolor: '#f8fafc' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a', mb: 0.5 }}>
            Send Test Message
          </Typography>
          <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mb: 2 }}>
            Save your credentials above, then send a test text notification to verify live gateway delivery and Pakistani phone normalization (+92).
          </Typography>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
            <TextField
              size="small"
              label="Test Phone Number"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="0302-2133218"
              sx={{ minWidth: { sm: 280 }, bgcolor: '#ffffff' }}
              InputProps={{ sx: { borderRadius: 0 } }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSendTest();
                }
              }}
            />
            <Button
              variant="contained"
              color="primary"
              disabled={sendingTest || !form.is_enabled}
              onClick={handleSendTest}
              startIcon={sendingTest ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
              sx={{ borderRadius: 0, fontWeight: 700, height: 40, px: 2.5, textTransform: 'none' }}
            >
              {sendingTest ? 'Sending...' : 'Send Test Message'}
            </Button>
          </Stack>
        </Box>
      </Card>
    </Box>
  );
}
