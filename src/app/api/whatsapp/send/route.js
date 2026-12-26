import { NextResponse } from 'next/server';
import {
  getWhatsAppSettings,
  getActiveBrandingForBranch,
  sendWhatsAppImageMessage,
  sendWhatsAppTextMessage,
  buildBillCaption,
  formatWhatsAppPhone,
  resolveBranchIdFromRequest,
} from '@/lib/whatsapp-service';

export async function POST(request) {
  try {
    const branchId = resolveBranchIdFromRequest(request);
    const body = await request.json();

    const phone = body?.phone;
    const formattedPhone = formatWhatsAppPhone(phone);
    if (!formattedPhone) {
      return NextResponse.json(
        { success: false, error: 'Invalid or missing phone number. Use format 03XX-XXXXXXX.' },
        { status: 400 }
      );
    }

    const image = body?.image ? String(body.image).trim() : '';
    const explicitCaption = body?.caption ? String(body.caption).trim() : '';

    const [settings, branding] = await Promise.all([
      getWhatsAppSettings(branchId),
      getActiveBrandingForBranch(branchId),
    ]);

    if (!settings.is_enabled) {
      return NextResponse.json(
        { success: false, error: 'WhatsApp API Gateway is disabled in Settings.' },
        { status: 400 }
      );
    }

    const finalCaption = explicitCaption || buildBillCaption(body, settings.custom_caption, branding);

    if (!image) {
      if (!finalCaption) {
        return NextResponse.json(
          { success: false, error: 'Either a bill image or message caption is required.' },
          { status: 400 }
        );
      }
      const textResult = await sendWhatsAppTextMessage({
        to: formattedPhone,
        text: finalCaption,
        branchId,
      });
      return NextResponse.json({
        ...textResult,
        message: `WhatsApp message sent to ${textResult.phone} via ${textResult.provider}.`,
      });
    }

    const result = await sendWhatsAppImageMessage({
      to: formattedPhone,
      image,
      caption: finalCaption,
      fileName: body?.fileName || (body?.bill_no ? `bill-${String(body.bill_no).replace(/[^a-zA-Z0-9_-]/g, '')}.png` : 'bill-receipt.png'),
      branchId,
    });

    return NextResponse.json({
      ...result,
      message: `Bill sent via WhatsApp (${result.provider}) to ${result.phone}.`,
    });
  } catch (err) {
    console.error('POST /api/whatsapp/send error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to send WhatsApp message' },
      { status: 500 }
    );
  }
}
