/**
 * Client-side WhatsApp capture, phone validation, and bill dispatch.
 * - Primary: WhatsApp API Gateway (Green-API / UltraMsg) via /api/whatsapp/send when enabled in Settings
 * - Fallback: Local WhatsApp Desktop (html2canvas -> clipboard -> whatsapp:// protocol) when disabled
 */

const PLACEHOLDER_PHONE = /^(x+|n\/?a|none|null|0+|\-+)$/i;

let cachedGatewayConfig = null;
let cachedGatewayAt = 0;
const GATEWAY_CACHE_TTL_MS = 20000;

export function invalidateWhatsAppGatewayCache() {
  cachedGatewayConfig = null;
  cachedGatewayAt = 0;
}

export async function getWhatsAppGatewayConfig({ force = false } = {}) {
  const now = Date.now();
  if (!force && cachedGatewayConfig && now - cachedGatewayAt < GATEWAY_CACHE_TTL_MS) {
    return cachedGatewayConfig;
  }
  try {
    const res = await fetch('/api/whatsapp/settings', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data?.settings) {
      cachedGatewayConfig = {
        is_enabled: Boolean(data.settings.is_enabled),
        auto_send_on_sale: data.settings.auto_send_on_sale !== false,
        api_provider: data.settings.api_provider || 'green-api',
        custom_caption: data.settings.custom_caption || '',
        connected: Boolean(data.connection?.connected),
        connection: data.connection || null,
      };
      cachedGatewayAt = now;
      return cachedGatewayConfig;
    }
  } catch {
    // Graceful fallback to desktop mode if settings endpoint unreachable
  }
  return {
    is_enabled: false,
    auto_send_on_sale: false,
    api_provider: 'green-api',
    custom_caption: '',
    connected: false,
    connection: null,
  };
}

export function isUsablePhoneValue(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw || PLACEHOLDER_PHONE.test(raw)) return false;
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10;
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

/** Employee salary receipt — uses emp_phone from employee register. */
export function resolveEmployeeWhatsAppPhone(employee) {
  return resolveCustomerWhatsAppPhone({
    cus_phone_no: employee?.emp_phone,
    cus_phone_no2: employee?.phone,
  });
}

/**
 * Pick first valid mobile in order:
 * explicit custom candidates -> customer primary -> customer secondary -> lookup in customersList by ID.
 */
export function resolveCustomerWhatsAppPhone(customer, extraCandidates = [], customersList = []) {
  const explicit = Array.isArray(extraCandidates) ? extraCandidates : [extraCandidates];
  const candidates = [
    ...explicit,
    customer?.cus_phone_no,
    customer?.phone_primary,
    customer?.sup_phone_no,
    customer?.cus_phone_no2,
    customer?.phone_secondary,
  ];

  for (const value of candidates) {
    if (!isUsablePhoneValue(value)) continue;
    const formatted = formatWhatsAppPhone(value);
    if (formatted) return formatted;
  }

  const cusId = customer?.cus_id ?? customer?.id;
  if (cusId && Array.isArray(customersList) && customersList.length > 0) {
    const found = customersList.find((c) => Number(c.cus_id ?? c.id) === Number(cusId));
    if (found) {
      for (const value of [found.cus_phone_no, found.cus_phone_no2]) {
        if (!isUsablePhoneValue(value)) continue;
        const formatted = formatWhatsAppPhone(value);
        if (formatted) return formatted;
      }
    }
  }

  return null;
}

/** Prompt user manually when customer phone is missing or invalid. */
export function promptForWhatsAppPhone(customer) {
  const current = formatCustomerPhoneDisplay(customer);
  const manual = window.prompt(
    'Customer phone is missing or invalid.\nEnter WhatsApp number (e.g. 0302-2133218):',
    current !== 'N/A' ? current : ''
  );
  if (!manual || !manual.trim()) {
    return { cancelled: true, phone: null };
  }
  const formatted = formatWhatsAppPhone(manual);
  if (!formatted) {
    return { cancelled: false, invalid: true, phone: null };
  }
  return { cancelled: false, invalid: false, phone: formatted };
}

/** Display on invoices — skips placeholders like "X". */
export function formatCustomerPhoneDisplay(customer) {
  const candidates = [customer?.cus_phone_no, customer?.cus_phone_no2, customer?.sup_phone_no];
  for (const value of candidates) {
    if (isUsablePhoneValue(value)) return String(value).trim();
  }
  return 'N/A';
}

export async function captureElementToCanvas(sourceEl) {
  if (!sourceEl) return null;

  const html2canvas = (await import('html2canvas')).default;
  const w = Math.max(sourceEl.scrollWidth || 0, sourceEl.offsetWidth || 0, 800);
  const h = Math.max(sourceEl.scrollHeight || 0, sourceEl.offsetHeight || 0, 200);

  const clone = sourceEl.cloneNode(true);
  clone.removeAttribute('id');

  // Strip UI-only buttons/controls marked .no-print
  clone.querySelectorAll('.no-print').forEach((el) => el.remove());

  Object.assign(clone.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '2147483647',
    width: `${w}px`,
    minHeight: `${h}px`,
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    padding: '24px',
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    overflow: 'visible',
  });

  document.body.appendChild(clone);

  try {
    // Wait for web fonts (300ms cap) + 2 animation frames for crisp RTL/English layout
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 300)),
      ]);
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 60));

    return await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: w,
      height: Math.max(clone.scrollHeight, h),
      onclone: (doc) => {
        // Prevent Tailwind Preflight img { display: block } from breaking html2canvas font baseline metrics
        const styleEl = doc.createElement('style');
        styleEl.textContent = 'img[width="1"][height="1"] { display: inline !important; }';
        doc.head.appendChild(styleEl);

        doc.querySelectorAll('.no-print').forEach((el) => el.remove());
        doc.querySelectorAll('.invoice-store-phone').forEach((el) => {
          el.style.visibility = 'visible';
          el.style.display = 'block';
          el.style.color = '#1e293b';
          el.style.fontSize = '16px';
          el.style.fontWeight = '700';
          el.style.lineHeight = '1.4';
          el.style.marginBottom = '12px';
        });
      },
    });
  } finally {
    if (clone.parentNode) clone.parentNode.removeChild(clone);
  }
}

export async function copyCanvasToClipboard(canvas) {
  if (!canvas || !navigator.clipboard?.write) {
    throw new Error('Clipboard is not supported in this browser');
  }

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png');
  });

  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export async function copyBlobToClipboard(blob, mimeType) {
  if (!blob || !navigator.clipboard?.write) {
    throw new Error('Clipboard is not supported in this browser');
  }
  await navigator.clipboard.write([new ClipboardItem({ [mimeType]: blob })]);
}

export function openWhatsAppDesktop(phone, text = '') {
  const formatted = /^\d{12,15}$/.test(String(phone || ''))
    ? String(phone)
    : formatWhatsAppPhone(phone);
  if (!formatted) return false;

  const textQuery = text?.trim() ? `&text=${encodeURIComponent(text.trim())}` : '';
  const href = `whatsapp://send?phone=${formatted}${textQuery}`;

  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return true;
}

/**
 * Build standardized bill summary metadata for /api/whatsapp/send caption generation.
 */
export function extractBillWhatsAppMeta(bill = {}, overrides = {}) {
  if (!bill && !overrides) return {};
  const b = bill || {};
  const billType = String(b.bill_type || '').toUpperCase();
  const prefix =
    billType === 'BILL'
      ? 'B'
      : billType === 'QUOTATION'
        ? 'Q'
        : billType === 'SALE_RETURN' || b.is_return
          ? 'SR'
          : ['ORDER', 'ORDER_TRASH'].includes(billType)
            ? 'O'
            : b.pur_id
              ? 'P'
              : '';
  const rawNo = b.bill_number ?? b.sale_id ?? b.pur_id ?? b.return_id ?? b.id ?? '';
  const billNo =
    overrides.bill_no ||
    (rawNo ? (prefix ? `${prefix}-${rawNo}` : `#${rawNo}`) : undefined);

  const subtotal = Number(b.total_amount ?? b.net_total ?? b.total_return_amount ?? 0) || 0;
  const discount = Number(b.discount ?? 0) || 0;
  const shipping = Number(b.shipping_amount ?? b.transport_amount ?? b.delivery_charges ?? 0) || 0;
  const labour = Number(b.labour_charges ?? b.labour ?? 0) || 0;
  const currentBill =
    overrides.current_bill !== undefined
      ? overrides.current_bill
      : b.is_return || billType === 'SALE_RETURN'
        ? subtotal - labour - shipping - discount
        : subtotal - discount + shipping + labour;

  const payment =
    overrides.payment !== undefined
      ? overrides.payment
      : Number(b.payment ?? b.cash_payment ?? 0) + (b.payment == null ? Number(b.bank_payment ?? 0) : 0);

  const prevBal =
    overrides.previous_balance !== undefined
      ? overrides.previous_balance
      : b.previous_balance ?? b.previous_customer_balance ?? undefined;

  const billBalance =
    overrides.bill_balance !== undefined
      ? overrides.bill_balance
      : currentBill - payment;

  const totalBalance =
    overrides.total_balance !== undefined
      ? overrides.total_balance
      : prevBal !== undefined && prevBal !== null && prevBal !== ''
        ? Number(prevBal) + billBalance
        : b.customer?.cus_balance ?? undefined;

  return {
    bill_no: billNo,
    customer_name:
      overrides.customer_name ||
      b.customer?.cus_name ||
      b.supplier?.cus_name ||
      b.supplier?.sup_name ||
      b.cus_name ||
      undefined,
    current_bill: Number.isFinite(Number(currentBill)) ? Number(currentBill) : undefined,
    payment: Number.isFinite(Number(payment)) ? Number(payment) : undefined,
    bill_balance: Number.isFinite(Number(billBalance)) ? Number(billBalance) : undefined,
    previous_balance:
      prevBal !== undefined && prevBal !== null && prevBal !== '' && Number.isFinite(Number(prevBal))
        ? Number(prevBal)
        : undefined,
    total_balance:
      totalBalance !== undefined && totalBalance !== null && totalBalance !== '' && Number.isFinite(Number(totalBalance))
        ? Number(totalBalance)
        : undefined,
  };
}

export function buildDesktopBillCaption(billMeta = {}, defaultCaption = '') {
  const lines = [];
  if (defaultCaption) lines.push(String(defaultCaption).trim());
  const fmt = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? `Rs. ${n.toLocaleString('en-PK', { maximumFractionDigits: 2 })}` : null;
  };
  if (billMeta?.bill_no) lines.push(`Invoice #: ${billMeta.bill_no}`);
  if (billMeta?.customer_name) lines.push(`Customer: ${billMeta.customer_name}`);
  if (billMeta?.current_bill !== undefined && billMeta?.current_bill !== null) {
    const s = fmt(billMeta.current_bill);
    if (s) lines.push(`Current Bill: ${s}`);
  }
  if (billMeta?.payment !== undefined && billMeta?.payment !== null) {
    const s = fmt(billMeta.payment);
    if (s) lines.push(`Payment: ${s}`);
  }
  if (billMeta?.bill_balance !== undefined && billMeta?.bill_balance !== null) {
    const s = fmt(billMeta.bill_balance);
    if (s) lines.push(`Bill Balance: ${s}`);
  }
  if (billMeta?.previous_balance !== undefined && billMeta?.previous_balance !== null) {
    const s = fmt(billMeta.previous_balance);
    if (s) lines.push(`Previous Balance: ${s}`);
  }
  if (billMeta?.total_balance !== undefined && billMeta?.total_balance !== null) {
    const s = fmt(billMeta.total_balance);
    if (s) lines.push(`Total Balance: ${s}`);
  }
  return lines.join('\n').trim();
}

export function whatsAppSuccessMessage(resultOrOpened) {
  if (resultOrOpened && typeof resultOrOpened === 'object') {
    if (resultOrOpened.mode === 'api') {
      return resultOrOpened.message || `Bill sent via WhatsApp API (${resultOrOpened.provider || 'gateway'})!`;
    }
    return resultOrOpened.opened
      ? 'Copied to clipboard! WhatsApp Desktop opened — press Ctrl+V & Enter.'
      : 'Copied to clipboard! Open WhatsApp to paste and send.';
  }
  if (resultOrOpened) {
    return 'Copied to clipboard! WhatsApp opened.';
  }
  return 'Copied to clipboard! Open WhatsApp to send.';
}

function resolveCaptureElement(elementId, element) {
  if (element) return element;
  if (!elementId) return null;

  const byId = document.getElementById(elementId);
  if (!byId) return null;

  const hidden =
    byId.offsetParent === null
    && (byId.offsetHeight === 0 || getComputedStyle(byId).display === 'none');

  if (!hidden) return byId;

  const nodes = document.querySelectorAll(`#${CSS.escape(elementId)}`);
  for (const node of nodes) {
    const st = getComputedStyle(node);
    if (st.display === 'none' || st.visibility === 'hidden') continue;
    if (node.offsetHeight > 0 && node.textContent?.trim()) return node;
  }

  return byId;
}

/**
 * Unified bill dispatch:
 * - If WhatsApp API Gateway is enabled in Settings: captures PNG Base64 and POSTs /api/whatsapp/send.
 * - Otherwise: copies PNG to clipboard and opens WhatsApp Desktop (whatsapp://send?phone=...).
 */
export async function sendBillViaWhatsApp({
  elementId,
  element,
  canvas: preCapturedCanvas,
  phone,
  caption = '',
  billMeta = null,
  fileName,
  forceDesktop = false,
}) {
  const formattedPhone = /^\d{12,15}$/.test(String(phone || ''))
    ? String(phone)
    : formatWhatsAppPhone(phone);

  if (!formattedPhone) {
    throw new Error('Valid customer phone number is required (e.g. 0302-2133218)');
  }

  let canvas = preCapturedCanvas || null;
  if (!canvas) {
    const sourceEl = resolveCaptureElement(elementId, element);
    if (!sourceEl) throw new Error('Receipt preview element not found');
    canvas = await captureElementToCanvas(sourceEl);
    if (!canvas) throw new Error('Could not capture document preview');
  }

  const gateway = forceDesktop ? { is_enabled: false } : await getWhatsAppGatewayConfig();

  if (gateway?.is_enabled) {
    const dataUrl = canvas.toDataURL('image/png');
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: formattedPhone,
        image: dataUrl,
        caption: caption || undefined,
        fileName: fileName || undefined,
        ...(billMeta || {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || `WhatsApp API failed (HTTP ${res.status})`);
    }
    return {
      mode: 'api',
      sent: true,
      opened: false,
      copied: false,
      phone: data.phone || formattedPhone,
      provider: data.provider || gateway.api_provider,
      messageId: data.messageId || null,
      message: data.message || `Bill sent via WhatsApp (${data.provider || gateway.api_provider}) to ${formattedPhone}`,
    };
  }

  // Fallback: local WhatsApp Desktop clipboard + protocol link
  await copyCanvasToClipboard(canvas);
  const desktopText = caption || buildDesktopBillCaption(billMeta, gateway?.custom_caption || '');
  const opened = openWhatsAppDesktop(formattedPhone, desktopText);
  return {
    mode: 'desktop',
    sent: false,
    opened,
    copied: true,
    phone: formattedPhone,
    message: whatsAppSuccessMessage({ mode: 'desktop', opened }),
  };
}

/**
 * Backwards-compatible helper used across transaction pages.
 * Automatically uses WhatsApp API Gateway when enabled, or falls back to WhatsApp Desktop.
 */
export async function shareViaWhatsAppDesktop({
  elementId,
  element,
  phone,
  text = '',
  caption = '',
  billMeta = null,
  forceDesktop = false,
}) {
  return sendBillViaWhatsApp({
    elementId,
    element,
    phone,
    caption: caption || text || '',
    billMeta,
    forceDesktop,
  });
}

/**
 * Copy/dispatch an existing canvas PNG via WhatsApp API (when enabled) or Desktop fallback.
 */
export async function shareCanvasViaWhatsAppDesktop(canvas, phone, options = {}) {
  return sendBillViaWhatsApp({
    canvas,
    phone,
    caption: options.caption || options.text || '',
    billMeta: options.billMeta || null,
    forceDesktop: Boolean(options.forceDesktop),
  });
}

/** Copy jsPDF document to clipboard and open WhatsApp Desktop. */
export async function sharePdfViaWhatsAppDesktop(pdfDoc, phone) {
  const blob = pdfDoc.output('blob');
  try {
    await copyBlobToClipboard(blob, 'application/pdf');
  } catch {
    throw new Error('Could not copy PDF to clipboard — use Chrome or Edge');
  }
  const opened = openWhatsAppDesktop(phone);
  return { mode: 'desktop', opened, copied: true };
}
