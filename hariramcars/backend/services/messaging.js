import axios from 'axios';

export function cleanTenDigitMobile(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) return digits;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return digits.slice(2);
  }
  return null;
}

export function buildInsuranceExpiryReminderText({ customerName, carLabel, registrationNumber, expiryDate }) {
  const dateStr = expiryDate
    ? new Date(expiryDate).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      })
    : 'soon';
  const vehicleDesc = carLabel || 'your car';
  const regPart = registrationNumber ? ` (${registrationNumber})` : '';
  return `Namaste ${customerName || 'Customer'}, reminder from Hariram Motors Surat: Car insurance for ${vehicleDesc}${regPart} expires on ${dateStr}. Renew today for Zero-Dep & cashless coverage. Call +91 9898558222.`;
}

export function buildWhatsAppDeepLink(phone, message) {
  const ten = cleanTenDigitMobile(phone);
  if (!ten) return null;
  return `https://wa.me/91${ten}?text=${encodeURIComponent(message)}`;
}

async function dispatchMetaWhatsAppTemplate({ mobile10, templateName, bodyParams }) {
  const token = process.env.WHATSAPP_API_TOKEN || process.env.WHATSAPP_CLOUD_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return null;

  const payload = {
    messaging_product: 'whatsapp',
    to: `91${mobile10}`,
    type: 'template',
    template: {
      name: templateName,
      language: { code: 'en' },
      ...(Array.isArray(bodyParams) && bodyParams.length > 0
        ? {
            components: [
              {
                type: 'body',
                parameters: bodyParams.map((txt) => ({ type: 'text', text: String(txt) })),
              },
            ],
          }
        : {}),
    },
  };

  const res = await axios.post(
    `https://graph.facebook.com/v20.0/${phoneId}/messages`,
    payload,
    {
      timeout: 8000,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    }
  );
  return {
    provider: 'META_CLOUD',
    messageId: res.data?.messages?.[0]?.id || null,
  };
}

async function dispatchMsg91Sms({ mobile10, templateId, message, templateParams }) {
  const authKey = process.env.MSG91_AUTH_KEY;
  if (!authKey || !templateId) return null;

  const res = await axios.post(
    'https://control.msg91.com/api/v5/flow/',
    {
      template_id: templateId,
      short_url: '0',
      recipients: [
        {
          mobiles: `91${mobile10}`,
          ...(templateParams || {}),
          message,
        },
      ],
    },
    {
      timeout: 8000,
      headers: {
        'Content-Type': 'application/json',
        authkey: authKey,
      },
    }
  );
  return {
    provider: 'MSG91',
    messageId: res.data?.request_id || null,
  };
}

/**
 * Pre-wired INSURANCE_EXPIRY_REMINDER dispatcher.
 * Sends via Meta WhatsApp Cloud template or MSG91 DLT SMS; falls back to safe DRY_RUN logger + wa.me link.
 */
export async function sendInsuranceExpiryReminder({ policy, channel = 'WHATSAPP' }) {
  const mobile10 = cleanTenDigitMobile(policy?.customerMobile);
  const carLabel = [policy?.carBrand, policy?.carModel].filter(Boolean).join(' ').trim() || 'your car';
  const expiryStr = policy?.expiryDate
    ? new Date(policy.expiryDate).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      })
    : 'soon';

  const message = buildInsuranceExpiryReminderText({
    customerName: policy?.customerName,
    carLabel,
    registrationNumber: policy?.registrationNumber,
    expiryDate: policy?.expiryDate,
  });

  if (!mobile10) {
    return {
      success: false,
      channel,
      provider: 'NONE',
      error: 'Invalid 10-digit mobile number',
      fallbackUrl: null,
    };
  }

  const fallbackUrl = buildWhatsAppDeepLink(mobile10, message);
  const normalizedChannel = channel === 'SMS' ? 'SMS' : 'WHATSAPP';

  try {
    if (normalizedChannel === 'WHATSAPP') {
      const tpl = process.env.WHATSAPP_TEMPLATE_INSURANCE_REMINDER || 'insurance_expiry_reminder';
      const metaRes = await dispatchMetaWhatsAppTemplate({
        mobile10,
        templateName: tpl,
        bodyParams: [
          policy?.customerName || 'Customer',
          `${carLabel}${policy?.registrationNumber ? ` (${policy.registrationNumber})` : ''}`,
          expiryStr,
        ],
      });
      if (metaRes) {
        return { success: true, channel: 'WHATSAPP', isDryRun: false, fallbackUrl, ...metaRes };
      }
    } else {
      const msg91Res = await dispatchMsg91Sms({
        mobile10,
        templateId: process.env.MSG91_INSURANCE_TEMPLATE_ID,
        message,
        templateParams: {
          var1: policy?.customerName || 'Customer',
          var2: `${carLabel}${policy?.registrationNumber ? ` (${policy.registrationNumber})` : ''}`,
          var3: expiryStr,
        },
      });
      if (msg91Res) {
        return { success: true, channel: 'SMS', isDryRun: false, fallbackUrl, ...msg91Res };
      }
    }

    console.info(
      `[DRY_RUN ${normalizedChannel}] INSURANCE_EXPIRY_REMINDER -> +91${mobile10} | ${message}`
    );
    return {
      success: true,
      channel: normalizedChannel,
      provider: 'DRY_RUN',
      isDryRun: true,
      fallbackUrl,
      message,
    };
  } catch (err) {
    console.error(`Messaging dispatch failed (${normalizedChannel}):`, err.message);
    return {
      success: false,
      channel: normalizedChannel,
      provider: normalizedChannel === 'WHATSAPP' ? 'META_CLOUD' : 'MSG91',
      error: err.message,
      fallbackUrl,
    };
  }
}
