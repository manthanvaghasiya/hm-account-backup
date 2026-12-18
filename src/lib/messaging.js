import prisma from '@/lib/prisma';

export function cleanTenDigitMobile(phone) {
  const digits = (phone || '').toString().replace(/[^\d]/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return null;
}

export function buildWhatsAppShareUrl(phone, message) {
  const ten = cleanTenDigitMobile(phone);
  if (!ten) return null;
  return `https://wa.me/91${ten}?text=${encodeURIComponent(message)}`;
}

export function buildSmsDeepLink(phone, message) {
  const ten = cleanTenDigitMobile(phone);
  if (!ten) return null;
  return `sms:+91${ten}?body=${encodeURIComponent(message)}`;
}

export function buildBookingTokenMessage({ customerName, vehicleLabel, tokenAmount, agreedSalePrice, lang = 'EN' }) {
  const tokAmt = Number(tokenAmount || 0).toLocaleString('en-IN');
  const priceAmt = agreedSalePrice ? Number(agreedSalePrice).toLocaleString('en-IN') : null;
  if (lang === 'GU') {
    const priceGu = priceAmt ? `નક્કી કરેલ કિંમત: ₹${priceAmt}. ` : '';
    return `નમસ્તે ${customerName || 'ગ્રાહક'}, હરિરામ મોટર્સ (${vehicleLabel}) માટે તમારું ₹${tokAmt} નું બુકિંગ ટોકન કન્ફર્મ થયેલ છે. ${priceGu}હરિરામ મોટર્સ, સુરત પર વિશ્વાસ મુકવા બદલ આભાર!`;
  }
  const priceText = priceAmt ? `Agreed Price: Rs.${priceAmt}. ` : '';
  return `Namaste ${customerName || 'Customer'}, Hariram Motors confirms your Booking Token of Rs.${tokAmt} for ${vehicleLabel}. ${priceText}Thank you for choosing Hariram Motors, Surat.`;
}

export function buildPurchaseMessage({ sellerName, vehicleLabel, purchasePrice, lang = 'EN' }) {
  const amt = Number(purchasePrice || 0).toLocaleString('en-IN');
  if (lang === 'GU') {
    return `નમસ્તે ${sellerName || 'ગ્રાહક'}, હરિરામ મોટર્સ દ્વારા તમારી ગાડી ${vehicleLabel} ની ₹${amt} માં ખરીદીની નોંધ થઈ ગઈ છે. હરિરામ મોટર્સ, સુરત સાથે વ્યવહાર કરવા બદલ આભાર!`;
  }
  return `Namaste ${sellerName || 'Customer'}, Hariram Motors has recorded purchase of ${vehicleLabel} for Rs.${amt}. Thank you for dealing with Hariram Motors, Surat.`;
}

export function buildSaleMessage({ customerName, vehicleLabel, salePrice, pendingBalance, lang = 'EN' }) {
  const amt = Number(salePrice || 0).toLocaleString('en-IN');
  const pendingNum = Number(pendingBalance || 0);
  if (lang === 'GU') {
    const pendingGu = pendingNum > 0
      ? `બાકી રકમ / લોન: ₹${pendingNum.toLocaleString('en-IN')}. `
      : 'પૂરું પેમેન્ટ જમા થયેલ છે. ';
    return `અભિનંદન ${customerName || 'ગ્રાહક'}! હરિરામ મોટર્સમાંથી ${vehicleLabel} (₹${amt}) ની તમારી ખરીદી કન્ફર્મ થયેલ છે. ${pendingGu}શુભ મુસાફરી!`;
  }
  const pendingText = pendingNum > 0
    ? `Pending/Loan: Rs.${pendingNum.toLocaleString('en-IN')}. `
    : 'Full payment settled. ';
  return `Congratulations ${customerName || 'Customer'}! Your purchase of ${vehicleLabel} (Rs.${amt}) from Hariram Motors is confirmed. ${pendingText}Happy Driving!`;
}

export function buildEsignLinkMessage({ signerName, vehicleLabel, agreementType, signingUrl, lang = 'EN' }) {
  if (lang === 'GU') {
    const labelGu =
      agreementType === 'PURCHASE'
        ? 'ગાડી ખરીદી કરાર (Purchase Agreement)'
        : agreementType === 'BOOKING_TOKEN'
          ? 'બુકિંગ ટોકન રસીદ (Booking Token)'
          : 'ગાડી વેચાણ કરાર (Sale Agreement)';
    return `નમસ્તે ${signerName || 'ગ્રાહક'}, તમારા હરિરામ મોટર્સના ${labelGu} (${vehicleLabel}) માટે આધાર OTP ઈ-સાઈન પૂર્ણ કરવા આ લિંક પર ક્લિક કરો (ઈમેઈલની જરૂર નથી): ${signingUrl}`;
  }
  const label =
    agreementType === 'PURCHASE'
      ? 'Purchase Agreement'
      : agreementType === 'BOOKING_TOKEN'
        ? 'Booking Token Receipt'
        : 'Sale Agreement';
  return `Namaste ${signerName || 'Customer'}, please complete Aadhaar OTP e-Sign for your Hariram Motors ${label} (${vehicleLabel}) using this link (No email needed): ${signingUrl}`;
}

async function dispatchSmsApi({ mobile10, message, templateId, templateParams }) {
  const webhookUrl = process.env.SMS_WEBHOOK_URL;
  const msg91Key = process.env.MSG91_AUTH_KEY;

  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SMS_WEBHOOK_SECRET
          ? { Authorization: `Bearer ${process.env.SMS_WEBHOOK_SECRET}` }
          : {}),
      },
      body: JSON.stringify({
        mobile: `91${mobile10}`,
        message,
        templateId,
        params: templateParams,
      }),
    });
    if (!res.ok) {
      throw new Error(`SMS webhook failed with status ${res.status}`);
    }
    const data = await res.json().catch(() => ({}));
    return { provider: 'WEBHOOK', providerMsgId: data.id || data.messageId || null };
  }

  if (msg91Key && (templateId || process.env.MSG91_DEFAULT_TEMPLATE_ID)) {
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: msg91Key,
      },
      body: JSON.stringify({
        template_id: templateId || process.env.MSG91_DEFAULT_TEMPLATE_ID,
        short_url: '0',
        recipients: [
          {
            mobiles: `91${mobile10}`,
            ...(templateParams || {}),
            message,
          },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.type === 'error') {
      throw new Error(data.message || `MSG91 failed (${res.status})`);
    }
    return { provider: 'MSG91', providerMsgId: data.request_id || null };
  }

  return { provider: 'MOCK', providerMsgId: `mock-sms-${Date.now()}` };
}

async function dispatchWhatsAppApi({ mobile10, message, templateName, templateParams }) {
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  const metaToken = process.env.WHATSAPP_CLOUD_TOKEN;
  const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.WHATSAPP_WEBHOOK_SECRET
          ? { Authorization: `Bearer ${process.env.WHATSAPP_WEBHOOK_SECRET}` }
          : {}),
      },
      body: JSON.stringify({
        mobile: `91${mobile10}`,
        message,
        templateName,
        params: templateParams,
      }),
    });
    if (!res.ok) {
      throw new Error(`WhatsApp webhook failed with status ${res.status}`);
    }
    const data = await res.json().catch(() => ({}));
    return { provider: 'WEBHOOK', providerMsgId: data.id || data.messageId || null };
  }

  if (metaToken && metaPhoneId) {
    const payload = templateName
      ? {
          messaging_product: 'whatsapp',
          to: `91${mobile10}`,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'en' },
            ...(Array.isArray(templateParams) && templateParams.length > 0
              ? {
                  components: [
                    {
                      type: 'body',
                      parameters: templateParams.map((text) => ({
                        type: 'text',
                        text: String(text),
                      })),
                    },
                  ],
                }
              : {}),
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: `91${mobile10}`,
          type: 'text',
          text: { body: message },
        };

    const res = await fetch(
      `https://graph.facebook.com/v20.0/${metaPhoneId}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${metaToken}`,
        },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Meta WhatsApp failed (${res.status})`);
    }
    return {
      provider: 'META_CLOUD',
      providerMsgId: data?.messages?.[0]?.id || null,
    };
  }

  return { provider: 'MOCK', providerMsgId: `mock-wa-${Date.now()}` };
}

/**
 * Dispatches an SMS or WhatsApp notification and records an audit entry in MessageLog.
 * Never throws; returns a manual fallback URL if live gateway credentials are not yet configured.
 */
export async function sendDealNotification({
  channel = 'SMS',
  eventType = 'GENERAL',
  mobile,
  message,
  templateId = null,
  templateName = null,
  templateParams = null,
  referenceId = null,
}) {
  const mobile10 = cleanTenDigitMobile(mobile);
  const normalizedChannel = channel === 'WHATSAPP' ? 'WHATSAPP' : 'SMS';
  const fallbackUrl =
    normalizedChannel === 'WHATSAPP'
      ? buildWhatsAppShareUrl(mobile, message)
      : buildSmsDeepLink(mobile, message);

  if (!mobile10) {
    return {
      success: false,
      error: 'Valid 10-digit customer mobile number is required.',
      fallbackUrl: null,
    };
  }

  try {
    const result =
      normalizedChannel === 'WHATSAPP'
        ? await dispatchWhatsAppApi({ mobile10, message, templateName, templateParams })
        : await dispatchSmsApi({ mobile10, message, templateId, templateParams });

    if (result.provider === 'MOCK') {
      console.info(
        `[MESSAGING DRY_RUN] ${normalizedChannel} ${eventType} queued for ****${mobile10.slice(-4)} (gateway env not configured)`
      );
    }

    await prisma.messageLog.create({
      data: {
        channel: normalizedChannel,
        eventType,
        recipientMobile: mobile10,
        referenceId,
        provider: result.provider,
        providerMsgId: result.providerMsgId,
        status: result.provider === 'MOCK' ? 'QUEUED' : 'SENT',
        payload: { message },
      },
    });

    return {
      success: true,
      provider: result.provider,
      providerMsgId: result.providerMsgId,
      isMock: result.provider === 'MOCK',
      isDryRun: result.provider === 'MOCK',
      fallbackUrl,
    };
  } catch (error) {
    console.error('Notification dispatch failed:', error);
    await prisma.messageLog
      .create({
        data: {
          channel: normalizedChannel,
          eventType,
          recipientMobile: mobile10,
          referenceId,
          provider: 'ERROR',
          status: 'FAILED',
          payload: { message },
          errorMessage: error.message || 'Dispatch failed',
        },
      })
      .catch(() => {});

    return {
      success: false,
      error: error.message || 'Notification failed.',
      fallbackUrl,
    };
  }
}
