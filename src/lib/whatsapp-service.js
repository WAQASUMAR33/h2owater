import { centralPrisma } from '@/lib/prisma';
import { DEFAULT_BRANDING, normalizeBranding } from '@/lib/branding';

const PLACEHOLDER_PHONE = /^(x+|n\/?a|none|null|0+|\-+)$/i;

const DEFAULT_API_URL = 'https://api.green-api.com';
const DEFAULT_PROVIDER = 'green-api';
const DEFAULT_CAPTION = 'Assalam-o-Alaikum, thank you for choosing H2O Enjoy Water. Here is your invoice/receipt.';

let tableEnsured = false;

export function isUsablePhoneValue(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw || PLACEHOLDER_PHONE.test(raw)) return false;
  return raw.replace(/\D/g, '').length >= 10;
}

export function formatWhatsAppPhone(phone) {
  if (!phone) return null;
  if (!isUsablePhoneValue(phone)) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  else if (digits.length === 10) digits = `92${digits}`;
  else if (digits.length === 11 && digits.startsWith('3')) digits = `92${digits}`;
  if (digits.length < 12) return null;
  return digits;
}

export function resolveBranchIdFromRequest(request) {
  try {
    const headerVal = request?.headers?.get?.('x-branch-id');
    const parsed = parseInt(headerVal || '1', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  } catch {
    return 1;
  }
}

export function maskApiToken(token) {
  const raw = String(token || '').trim();
  if (!raw) return '';
  if (raw.length <= 7) return '••••••••';
  return `${raw.slice(0, 4)}••••••••${raw.slice(-3)}`;
}

function cleanBaseUrl(url) {
  const raw = String(url || DEFAULT_API_URL).trim();
  if (!raw) return DEFAULT_API_URL;
  return raw.replace(/\/+$/, '');
}

function normalizeProvider(provider) {
  const p = String(provider || DEFAULT_PROVIDER).trim().toLowerCase();
  return p === 'ultramsg' ? 'ultramsg' : 'green-api';
}

export async function ensureWhatsAppSettingsTable() {
  if (tableEnsured) return;
  await centralPrisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS whatsapp_settings (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NOT NULL DEFAULT 1,
      api_provider VARCHAR(32) NOT NULL DEFAULT 'green-api',
      api_url VARCHAR(255) NOT NULL DEFAULT 'https://api.green-api.com',
      instance_id VARCHAR(128) NULL,
      api_token VARCHAR(255) NULL,
      is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      auto_send_on_sale BOOLEAN NOT NULL DEFAULT TRUE,
      custom_caption TEXT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_wa_branch (branch_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  tableEnsured = true;
}

export async function getActiveBrandingForBranch(branchId = 1) {
  try {
    const rows = await centralPrisma.$queryRawUnsafe(
      'SELECT * FROM business_branding WHERE branch_id = ? LIMIT 1',
      branchId
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return normalizeBranding(rows[0]);
    }
  } catch {
    // Fallback to default branding
  }
  return normalizeBranding(DEFAULT_BRANDING);
}

/**
 * Returns effective WhatsApp gateway settings (DB row merged with .env fallbacks).
 * Note: contains raw `api_token` — NEVER return directly to the browser.
 */
export async function getWhatsAppSettings(branchId = 1) {
  const bid = Number.isFinite(Number(branchId)) && Number(branchId) > 0 ? Number(branchId) : 1;
  await ensureWhatsAppSettingsTable();

  const rows = await centralPrisma.$queryRawUnsafe(
    'SELECT * FROM whatsapp_settings WHERE branch_id = ? LIMIT 1',
    bid
  );
  const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

  const envProvider = process.env.WHATSAPP_PROVIDER || DEFAULT_PROVIDER;
  const envUrl = process.env.WHATSAPP_API_URL || DEFAULT_API_URL;
  const envInstance = process.env.WHATSAPP_INSTANCE_ID || '';
  const envToken = process.env.WHATSAPP_API_TOKEN || '';

  const api_provider = normalizeProvider(row?.api_provider || envProvider);
  const api_url = cleanBaseUrl(row?.api_url || envUrl);
  const instance_id = String(row?.instance_id || envInstance || '').trim();
  const api_token = String(row?.api_token || envToken || '').trim();
  const is_enabled = row ? Boolean(row.is_enabled) : false;
  const auto_send_on_sale = row ? Boolean(row.auto_send_on_sale) : true;
  const custom_caption =
    row?.custom_caption != null && String(row.custom_caption).trim() !== ''
      ? String(row.custom_caption)
      : DEFAULT_CAPTION;

  return {
    id: row?.id ?? null,
    branch_id: bid,
    api_provider,
    api_url,
    instance_id,
    api_token,
    is_enabled,
    auto_send_on_sale,
    custom_caption,
    updated_at: row?.updated_at ?? null,
  };
}

/**
 * Safe public representation of WhatsApp settings with masked API token.
 */
export function toPublicWhatsAppSettings(settings) {
  const token = String(settings?.api_token || '').trim();
  return {
    branch_id: settings?.branch_id ?? 1,
    is_enabled: Boolean(settings?.is_enabled),
    api_provider: normalizeProvider(settings?.api_provider),
    api_url: cleanBaseUrl(settings?.api_url),
    instance_id: String(settings?.instance_id || '').trim(),
    api_token: token ? maskApiToken(token) : '',
    has_token: Boolean(token),
    auto_send_on_sale: settings?.auto_send_on_sale !== false,
    custom_caption: settings?.custom_caption ?? DEFAULT_CAPTION,
    updated_at: settings?.updated_at ?? null,
  };
}

export async function saveWhatsAppSettings(payload = {}, branchId = 1) {
  const bid = Number.isFinite(Number(branchId)) && Number(branchId) > 0 ? Number(branchId) : 1;
  await ensureWhatsAppSettingsTable();

  // Fetch existing raw DB row so masked/empty tokens never overwrite stored credentials
  const existingRows = await centralPrisma.$queryRawUnsafe(
    'SELECT * FROM whatsapp_settings WHERE branch_id = ? LIMIT 1',
    bid
  );
  const existing = Array.isArray(existingRows) && existingRows.length > 0 ? existingRows[0] : null;

  const api_provider = normalizeProvider(payload.api_provider || existing?.api_provider || DEFAULT_PROVIDER);
  const api_url = cleanBaseUrl(payload.api_url || existing?.api_url || DEFAULT_API_URL);
  const instance_id =
    payload.instance_id !== undefined
      ? String(payload.instance_id || '').trim() || null
      : existing?.instance_id ?? null;

  const incomingToken = String(payload.api_token ?? '').trim();
  const isMaskedPlaceholder = !incomingToken || incomingToken.includes('••••');
  const api_token = isMaskedPlaceholder
    ? (existing?.api_token ?? null)
    : incomingToken;

  const is_enabled = payload.is_enabled !== undefined ? (payload.is_enabled ? 1 : 0) : (existing?.is_enabled ? 1 : 0);
  const auto_send_on_sale =
    payload.auto_send_on_sale !== undefined
      ? (payload.auto_send_on_sale ? 1 : 0)
      : (existing ? (existing.auto_send_on_sale ? 1 : 0) : 1);
  const custom_caption =
    payload.custom_caption !== undefined
      ? (String(payload.custom_caption).trim() || null)
      : (existing?.custom_caption ?? null);

  await centralPrisma.$executeRawUnsafe(
    `INSERT INTO whatsapp_settings (
      branch_id, api_provider, api_url, instance_id, api_token,
      is_enabled, auto_send_on_sale, custom_caption
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      api_provider = VALUES(api_provider),
      api_url = VALUES(api_url),
      instance_id = VALUES(instance_id),
      api_token = VALUES(api_token),
      is_enabled = VALUES(is_enabled),
      auto_send_on_sale = VALUES(auto_send_on_sale),
      custom_caption = VALUES(custom_caption)`,
    bid,
    api_provider,
    api_url,
    instance_id,
    api_token,
    is_enabled,
    auto_send_on_sale,
    custom_caption
  );

  return getWhatsAppSettings(bid);
}

/**
 * Check live WhatsApp gateway authorization/connection state.
 */
export async function checkWhatsAppConnection(branchId = 1, overrideSettings = null) {
  const settings = overrideSettings || (await getWhatsAppSettings(branchId));
  const provider = normalizeProvider(settings.api_provider);

  if (!settings.is_enabled) {
    return {
      connected: false,
      state: 'disabled',
      message: 'Disabled (Desktop Fallback)',
      provider,
    };
  }

  if (!settings.instance_id || !settings.api_token) {
    return {
      connected: false,
      state: 'unconfigured',
      message: 'Missing Instance ID or API Token',
      provider,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      if (provider === 'ultramsg') {
        const url = `https://api.ultramsg.com/${encodeURIComponent(settings.instance_id)}/instance/status?token=${encodeURIComponent(settings.api_token)}`;
        const res = await fetch(url, { method: 'GET', signal: controller.signal, cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        const accountStatus = String(data?.status?.account_status || data?.accountStatus || '').toLowerCase();
        const connected = res.ok && accountStatus === 'authenticated';
        return {
          connected,
          state: accountStatus || (res.ok ? 'unknown' : 'error'),
          message: connected
            ? 'Connected (Authenticated)'
            : data?.error || `Not Authorized (${accountStatus || `HTTP ${res.status}`})`,
          provider,
        };
      }

      // Default: Green-API
      const cleanUrl = cleanBaseUrl(settings.api_url);
      const url = `${cleanUrl}/waInstance${encodeURIComponent(settings.instance_id)}/getStateInstance/${encodeURIComponent(settings.api_token)}`;
      const res = await fetch(url, { method: 'GET', signal: controller.signal, cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      const stateInstance = String(data?.stateInstance || '').toLowerCase();
      const connected = res.ok && stateInstance === 'authorized';
      return {
        connected,
        state: stateInstance || (res.ok ? 'unknown' : 'error'),
        message: connected
          ? 'Connected (Authorized)'
          : data?.message || data?.error || `Not Authorized (${stateInstance || `HTTP ${res.status}`})`,
        provider,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'Gateway request timed out' : (err?.message || 'Connection failed');
    return {
      connected: false,
      state: 'error',
      message: msg,
      provider,
    };
  }
}

/**
 * Send plain text WhatsApp message through configured provider.
 */
export async function sendWhatsAppTextMessage({ to, text, branchId = 1 }) {
  const formattedPhone = formatWhatsAppPhone(to);
  if (!formattedPhone) {
    throw new Error('Invalid phone number. Expected Pakistani mobile format (e.g. 0302-2133218 or 923022133218).');
  }
  const messageText = String(text || '').trim();
  if (!messageText) {
    throw new Error('Message text is required.');
  }

  const settings = await getWhatsAppSettings(branchId);
  if (!settings.is_enabled) {
    throw new Error('WhatsApp API Gateway is currently disabled in Settings.');
  }
  if (!settings.instance_id || !settings.api_token) {
    throw new Error('WhatsApp Instance ID and API Token are required.');
  }

  const provider = normalizeProvider(settings.api_provider);

  if (provider === 'ultramsg') {
    const url = `https://api.ultramsg.com/${encodeURIComponent(settings.instance_id)}/messages/chat`;
    const body = new URLSearchParams({
      token: settings.api_token,
      to: formattedPhone,
      body: messageText,
    });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.error) {
      throw new Error(data?.error || data?.message || `UltraMsg error (HTTP ${res.status})`);
    }
    return {
      success: true,
      messageId: data?.id || data?.sent || null,
      phone: formattedPhone,
      provider: 'ultramsg',
    };
  }

  // Green-API
  const cleanApiUrl = cleanBaseUrl(settings.api_url);
  const url = `${cleanApiUrl}/waInstance${encodeURIComponent(settings.instance_id)}/sendMessage/${encodeURIComponent(settings.api_token)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chatId: `${formattedPhone}@c.us`,
      message: messageText,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(data?.error || data?.message || `Green-API error (HTTP ${res.status})`);
  }
  return {
    success: true,
    messageId: data?.idMessage || null,
    phone: formattedPhone,
    provider: 'green-api',
  };
}

/**
 * Send WhatsApp image (URL or Base64 data URL) with optional caption.
 */
export async function sendWhatsAppImageMessage({ to, image, caption = '', fileName = 'bill-receipt.png', branchId = 1 }) {
  const formattedPhone = formatWhatsAppPhone(to);
  if (!formattedPhone) {
    throw new Error('Invalid phone number. Expected Pakistani mobile format (e.g. 0302-2133218 or 923022133218).');
  }
  const rawImage = String(image || '').trim();
  if (!rawImage) {
    throw new Error('Bill image is required.');
  }

  const settings = await getWhatsAppSettings(branchId);
  if (!settings.is_enabled) {
    throw new Error('WhatsApp API Gateway is currently disabled in Settings.');
  }
  if (!settings.instance_id || !settings.api_token) {
    throw new Error('WhatsApp Instance ID and API Token are required.');
  }

  const provider = normalizeProvider(settings.api_provider);
  const safeCaption = String(caption || '').trim();

  if (provider === 'ultramsg') {
    const url = `https://api.ultramsg.com/${encodeURIComponent(settings.instance_id)}/messages/image`;
    const body = new URLSearchParams({
      token: settings.api_token,
      to: formattedPhone,
      image: rawImage,
      caption: safeCaption,
    });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.error) {
      throw new Error(data?.error || data?.message || `UltraMsg image send error (HTTP ${res.status})`);
    }
    return {
      success: true,
      messageId: data?.id || data?.sent || null,
      phone: formattedPhone,
      provider: 'ultramsg',
    };
  }

  // Green-API
  const cleanApiUrl = cleanBaseUrl(settings.api_url);
  const chatId = `${formattedPhone}@c.us`;

  if (/^https?:\/\//i.test(rawImage)) {
    const url = `${cleanApiUrl}/waInstance${encodeURIComponent(settings.instance_id)}/sendFileByUrl/${encodeURIComponent(settings.api_token)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chatId,
        urlFile: rawImage,
        fileName: fileName || 'bill-receipt.png',
        caption: safeCaption,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.error) {
      throw new Error(data?.error || data?.message || `Green-API sendFileByUrl error (HTTP ${res.status})`);
    }
    return {
      success: true,
      messageId: data?.idMessage || null,
      phone: formattedPhone,
      provider: 'green-api',
    };
  }

  // Base64 Data URL → Buffer → Blob → multipart FormData upload
  const match = rawImage.match(/^data:([A-Za-z0-9\-+\/]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image format. Expected an HTTP(S) URL or a Base64 data URL (data:image/png;base64,...).');
  }

  const contentType = match[1];
  const base64Payload = match[2];
  const buffer = Buffer.from(base64Payload, 'base64');
  const ext = contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : 'png';
  const uploadName = fileName && /\.(png|jpe?g|webp)$/i.test(fileName) ? fileName : `bill-receipt.${ext}`;
  const blob = new Blob([buffer], { type: contentType });

  const formData = new FormData();
  formData.append('chatId', chatId);
  formData.append('file', blob, uploadName);
  if (safeCaption) {
    formData.append('caption', safeCaption);
  }

  const uploadUrl = `${cleanApiUrl}/waInstance${encodeURIComponent(settings.instance_id)}/sendFileByUpload/${encodeURIComponent(settings.api_token)}`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(data?.error || data?.message || `Green-API upload error (HTTP ${res.status})`);
  }

  return {
    success: true,
    messageId: data?.idMessage || null,
    phone: formattedPhone,
    provider: 'green-api',
  };
}

function fmtMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return `Rs. ${num.toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/**
 * Build a clean invoice summary caption when caller does not supply a custom caption.
 */
export function buildBillCaption(payload = {}, defaultCaption = '', branding = null) {
  const lines = [];
  const headerText = String(defaultCaption || '').trim();
  if (headerText) {
    lines.push(headerText);
  } else if (branding?.title) {
    lines.push(`*${branding.title}*`);
  }

  const summary = [];
  if (payload.bill_no) summary.push(`*Invoice #:* ${payload.bill_no}`);
  if (payload.customer_name) summary.push(`*Customer:* ${payload.customer_name}`);
  if (payload.current_bill !== undefined && payload.current_bill !== null && payload.current_bill !== '') {
    const v = fmtMoney(payload.current_bill);
    if (v) summary.push(`*Current Bill:* ${v}`);
  }
  if (payload.payment !== undefined && payload.payment !== null && payload.payment !== '') {
    const v = fmtMoney(payload.payment);
    if (v) summary.push(`*Payment:* ${v}`);
  }
  if (payload.bill_balance !== undefined && payload.bill_balance !== null && payload.bill_balance !== '') {
    const v = fmtMoney(payload.bill_balance);
    if (v) summary.push(`*Bill Balance:* ${v}`);
  }
  if (payload.previous_balance !== undefined && payload.previous_balance !== null && payload.previous_balance !== '') {
    const v = fmtMoney(payload.previous_balance);
    if (v) summary.push(`*Previous Balance:* ${v}`);
  }
  if (payload.total_balance !== undefined && payload.total_balance !== null && payload.total_balance !== '') {
    const v = fmtMoney(payload.total_balance);
    if (v) summary.push(`*Total Balance:* ${v}`);
  }

  if (summary.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push(...summary);
  }

  const phones = [branding?.phone_1, branding?.phone_2].filter(Boolean).join(' | ');
  if (branding?.title || phones) {
    const footer = [branding?.title, phones].filter(Boolean).join(' — ');
    if (footer && !headerText.includes(branding?.title || '___')) {
      lines.push('', footer);
    }
  }

  return lines.join('\n').trim();
}
