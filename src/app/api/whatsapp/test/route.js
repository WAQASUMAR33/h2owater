import { NextResponse } from 'next/server';
import {
  checkWhatsAppConnection,
  sendWhatsAppTextMessage,
  getActiveBrandingForBranch,
  formatWhatsAppPhone,
  resolveBranchIdFromRequest,
} from '@/lib/whatsapp-service';

export async function GET(request) {
  try {
    const branchId = resolveBranchIdFromRequest(request);
    const connection = await checkWhatsAppConnection(branchId);
    return NextResponse.json({
      success: true,
      ...connection,
    });
  } catch (err) {
    console.error('GET /api/whatsapp/test error:', err);
    return NextResponse.json(
      { success: false, connected: false, message: err?.message || 'Failed to check connection' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const branchId = resolveBranchIdFromRequest(request);
    const body = await request.json();
    const formattedPhone = formatWhatsAppPhone(body?.phone);

    if (!formattedPhone) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid phone number (e.g. 0302-2133218).' },
        { status: 400 }
      );
    }

    const branding = await getActiveBrandingForBranch(branchId);
    const companyName = branding?.title || 'H2O Enjoy Water';
    const phones = [branding?.phone_1, branding?.phone_2].filter(Boolean).join(' / ');
    const timestamp = new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' });

    const testMessage = [
      `✅ *${companyName}* — WhatsApp Gateway Test`,
      'Your WhatsApp API integration is configured and working properly.',
      phones ? `Contact: ${phones}` : null,
      `Time: ${timestamp}`,
    ].filter(Boolean).join('\n');

    const result = await sendWhatsAppTextMessage({
      to: formattedPhone,
      text: testMessage,
      branchId,
    });

    return NextResponse.json({
      ...result,
      message: `Test message sent successfully to ${result.phone} via ${result.provider}.`,
    });
  } catch (err) {
    console.error('POST /api/whatsapp/test error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to send test message' },
      { status: 500 }
    );
  }
}
