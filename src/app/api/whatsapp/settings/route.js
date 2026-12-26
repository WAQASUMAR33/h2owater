import { NextResponse } from 'next/server';
import {
  getWhatsAppSettings,
  saveWhatsAppSettings,
  toPublicWhatsAppSettings,
  checkWhatsAppConnection,
  resolveBranchIdFromRequest,
} from '@/lib/whatsapp-service';

export async function GET(request) {
  try {
    const branchId = resolveBranchIdFromRequest(request);
    const settings = await getWhatsAppSettings(branchId);
    const connection = await checkWhatsAppConnection(branchId, settings);

    return NextResponse.json({
      success: true,
      settings: toPublicWhatsAppSettings(settings),
      connection,
    });
  } catch (err) {
    console.error('GET /api/whatsapp/settings error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load WhatsApp settings' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const branchId = resolveBranchIdFromRequest(request);
    const body = await request.json();

    if (body?.is_enabled) {
      const instanceId = String(body?.instance_id || '').trim();
      if (!instanceId) {
        return NextResponse.json(
          { success: false, error: 'Instance ID is required when WhatsApp API Gateway is enabled.' },
          { status: 400 }
        );
      }
    }

    const saved = await saveWhatsAppSettings(body, branchId);
    const connection = await checkWhatsAppConnection(branchId, saved);

    return NextResponse.json({
      success: true,
      message: 'WhatsApp settings saved successfully.',
      settings: toPublicWhatsAppSettings(saved),
      connection,
    });
  } catch (err) {
    console.error('POST /api/whatsapp/settings error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save WhatsApp settings' },
      { status: 500 }
    );
  }
}
