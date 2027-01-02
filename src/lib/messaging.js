import prisma from '@/lib/prisma';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

const DRY_RUN_DEDUPE_WINDOW_MS = 60 * 1000;

export function cleanTenDigitMobile(phone) {
  const digits = (phone || '').toString().replace(/[^\d]/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return null;
}

export function getWhatsAppCloudToken() {
  return String(process.env.WHATSAPP_CLOUD_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
}

export function getWhatsAppGraphVersion() {
  const raw = String(process.env.WHATSAPP_GRAPH_VERSION || 'v27.0').trim();
  return /^v\d+\.\d+$/.test(raw) ? raw : 'v27.0';
}

const WHATSAPP_TEMPLATE_ENV_MAP = {
  BOOKING_TOKEN: 'WHATSAPP_TEMPLATE_BOOKING_TOKEN',
  PURCHASE: 'WHATSAPP_TEMPLATE_PURCHASE',
  SALE: 'WHATSAPP_TEMPLATE_SALE',
  ESIGN_LINK: 'WHATSAPP_TEMPLATE_ESIGN_LINK',
  DUE_REMINDER: 'WHATSAPP_TEMPLATE_DUE_REMINDER',
};

/**
 * Uploads a PDF buffer to Meta WhatsApp Cloud Media API (v27.0 default)
 * and sends an approved Utility template message with the signed PDF as DOCUMENT header.
 * Zero hardcoded account IDs or phone numbers — reads strictly from env.
 */
export async function sendMetaWhatsAppDocumentTemplate({
  mobile,
  pdfBuffer,
  fileName = 'Hariram-Agreement.pdf',
  templateName,
  bodyParams = [],
  lang = 'EN',
}) {
  const mobile10 = cleanTenDigitMobile(mobile);
  const metaToken = getWhatsAppCloudToken();
  const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!mobile10) return { success: false, error: 'Valid 10-digit mobile number is required.' };
  if (!metaToken || !metaPhoneId) {
    return { success: false, isDryRun: true, error: 'WhatsApp Cloud credentials not configured.' };
  }
  if (!pdfBuffer || pdfBuffer.length === 0) {
    return { success: false, error: 'PDF buffer is empty.' };
  }
  if (!templateName) {
    return { success: false, error: 'Approved WhatsApp document template name is required.' };
  }

  const graphVersion = getWhatsAppGraphVersion();
  const languageCode = normalizeNotifyLang(lang) === 'GU' ? 'gu' : 'en';

  // Step 1: Upload PDF via Meta Media API
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([pdfBuffer], { type: 'application/pdf' }), fileName);

  const upRes = await fetchWithTimeout(
    `https://graph.facebook.com/${graphVersion}/${metaPhoneId}/media`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${metaToken}` },
      body: form,
    },
    20_000
  );
  const upData = await upRes.json().catch(() => ({}));
  if (!upRes.ok || !upData?.id) {
    return {
      success: false,
      error: upData?.error?.message || `Meta media upload failed (${upRes.status})`,
    };
  }

  // Step 2: Send template with DOCUMENT header + body params
  // If Meta returns #132001 (translation not found) for 'en', automatically retry once with 'en_US'.
  const components = [
    {
      type: 'header',
      parameters: [
        {
          type: 'document',
          document: { id: upData.id, filename: fileName },
        },
      ],
    },
  ];
  if (Array.isArray(bodyParams) && bodyParams.length > 0) {
    components.push({
      type: 'body',
      parameters: bodyParams.map((text) => ({ type: 'text', text: String(text) })),
    });
  }

  const langCandidates = languageCode === 'gu' ? ['gu', 'en', 'en_US'] : ['en', 'en_US'];
  let msgRes = null;
  let msgData = {};
  let usedLanguageCode = langCandidates[0];
  for (const code of langCandidates) {
    usedLanguageCode = code;
    msgRes = await fetchWithTimeout(
      `https://graph.facebook.com/${graphVersion}/${metaPhoneId}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${metaToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: `91${mobile10}`,
          type: 'template',
          template: {
            name: templateName,
            language: { code },
            components,
          },
        }),
      },
      15_000
    );
    msgData = await msgRes.json().catch(() => ({}));
    if (msgRes.ok) break;
    const errCode = Number(msgData?.error?.code || 0);
    const errText = String(msgData?.error?.message || '').toLowerCase();
    const isTranslationMiss =
      errCode === 132001 || errText.includes('does not exist in the translation');
    if (!isTranslationMiss) break;
  }

  if (!msgRes?.ok) {
    return {
      success: false,
      error: msgData?.error?.message || `Meta document template send failed (${msgRes?.status || 'ERR'})`,
    };
  }

  return {
    success: true,
    provider: 'META_CLOUD',
    mediaId: upData.id,
    languageCode: usedLanguageCode,
    providerMsgId: msgData?.messages?.[0]?.id || null,
  };
}

export const DEFAULT_SIGNED_TEMPLATES = Object.freeze({
  PURCHASE: 'purchase_signed_document_v2',
  SALE: 'sell_signed_document_v2',
});

export const LEGACY_SIGNED_TEMPLATES = Object.freeze({
  PURCHASE: 'signed_document',
  SALE: 'sell_signed_document',
});

/**
 * Returns ordered, deduplicated WhatsApp template name candidates for signed agreements:
 * 1) explicit override / env var, 2) professional v2 default, 3) legacy fallback.
 * Uses env-only config with zero hardcoded IDs or phone numbers.
 */
export function resolveSignedDocumentTemplateCandidates(eventType, explicitName = null) {
  const key = String(eventType || '').toUpperCase() === 'SALE' ? 'SALE' : 'PURCHASE';
  const envKey = WHATSAPP_TEMPLATE_ENV_MAP[key];
  const fromEnv = envKey ? String(process.env[envKey] || '').trim() : '';
  const legacySingleEnv = key === 'PURCHASE' ? String(process.env.WHATSAPP_TEMPLATE_NAME || '').trim() : '';
  const list = [explicitName, fromEnv, DEFAULT_SIGNED_TEMPLATES[key], legacySingleEnv, LEGACY_SIGNED_TEMPLATES[key]]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  return [...new Set(list)];
}

/**
 * Returns the exact 2-parameter body array expected by Meta's approved signed-document templates:
 * `purchase_signed_document_v2`, `sell_signed_document_v2`, `signed_document`, `sell_signed_document`.
 * ({{1}} = Customer/Seller Name, {{2}} = Vehicle Label)
 */
export function buildSignedDocumentTemplateParams({ signerName, vehicleLabel }) {
  const safeName = String(signerName || 'Customer').trim().replace(/[\r\n\t]+/g, ' ').slice(0, 80) || 'Customer';
  const safeVehicle = String(vehicleLabel || 'Vehicle').trim().replace(/[\r\n\t]+/g, ' ').slice(0, 120) || 'Vehicle';
  return [safeName, safeVehicle];
}

export const SIGNED_DOC_HEADER_TEMPLATES = new Set([
  'purchase_signed_document_v2',
  'sell_signed_document_v2',
  'signed_document',
  'sell_signed_document',
]);

/**
 * Resolves a WhatsApp template ONLY for text-only sends (`sendDealNotification`).
 * Never returns a DOCUMENT-header signed-PDF template (which requires a PDF header
 * + 2 body vars and fails with Meta #132000 on text-only 4-param calls).
 */
export function resolveTextWhatsAppTemplateName(eventType, explicitName = null) {
  const candidate = resolveWhatsAppTemplateName(eventType, explicitName);
  if (!candidate) return null;
  if (SIGNED_DOC_HEADER_TEMPLATES.has(candidate.toLowerCase())) {
    return null;
  }
  return candidate;
}

export function resolveWhatsAppTemplateName(eventType, explicitName = null) {
  if (explicitName) return String(explicitName).trim();
  const upper = String(eventType || '').toUpperCase();
  const envKey = WHATSAPP_TEMPLATE_ENV_MAP[upper];
  const fromEnv = envKey ? String(process.env[envKey] || '').trim() : '';
  if (fromEnv) return fromEnv;
  if (upper === 'PURCHASE') {
    const legacySingleEnv = String(process.env.WHATSAPP_TEMPLATE_NAME || '').trim();
    if (legacySingleEnv) return legacySingleEnv;
  }
  return null;
}

export function normalizeNotifyLang(lang) {
  return String(lang || '').toUpperCase() === 'GU' ? 'GU' : 'EN';
}

export function getAutoNotifyLang() {
  return normalizeNotifyLang(process.env.AUTO_NOTIFY_LANG || 'EN');
}

export function isWhatsAppLiveConfigured() {
  return Boolean(
    process.env.WHATSAPP_WEBHOOK_URL ||
      (getWhatsAppCloudToken() && process.env.WHATSAPP_PHONE_NUMBER_ID)
  );
}

export function isSmsLiveConfigured() {
  return Boolean(process.env.SMS_WEBHOOK_URL || process.env.MSG91_AUTH_KEY);
}

/**
 * Selects the default automated notification channel.
 * Respects AUTO_NOTIFY_CHANNEL ('WHATSAPP' | 'SMS'), otherwise prefers WhatsApp
 * when configured (or in dry-run) and falls back to SMS if only SMS is live.
 */
export function getPreferredAutoChannel() {
  const forced = String(process.env.AUTO_NOTIFY_CHANNEL || '').trim().toUpperCase();
  if (forced === 'SMS' || forced === 'WHATSAPP') return forced;
  if (isWhatsAppLiveConfigured()) return 'WHATSAPP';
  if (isSmsLiveConfigured()) return 'SMS';
  return 'WHATSAPP';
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
  if (normalizeNotifyLang(lang) === 'GU') {
    const priceGu = priceAmt ? `નક્કી કરેલ કિંમત: ₹${priceAmt}. ` : '';
    return `નમસ્તે ${customerName || 'ગ્રાહક'}, હરિરામ મોટર્સ (${vehicleLabel}) માટે તમારું ₹${tokAmt} નું બુકિંગ ટોકન કન્ફર્મ થયેલ છે. ${priceGu}હરિરામ મોટર્સ, સુરત પર વિશ્વાસ મુકવા બદલ આભાર!`;
  }
  const priceText = priceAmt ? `Agreed Price: Rs.${priceAmt}. ` : '';
  return `Namaste ${customerName || 'Customer'}, Hariram Motors confirms your Booking Token of Rs.${tokAmt} for ${vehicleLabel}. ${priceText}Thank you for choosing Hariram Motors, Surat.`;
}

export function buildPurchaseMessage({
  sellerName,
  vehicleLabel,
  purchasePrice,
  paidAmount = null,
  pendingBalance = 0,
  lang = 'EN',
}) {
  const totalNum = Number(purchasePrice || 0);
  const pendingNum = Math.max(0, Number(pendingBalance || 0));
  const resolvedPaid =
    paidAmount !== null && paidAmount !== undefined
      ? Math.max(0, Number(paidAmount || 0))
      : Math.max(0, totalNum - pendingNum);
  const amt = totalNum.toLocaleString('en-IN');
  const paidStr = resolvedPaid.toLocaleString('en-IN');
  const pendingStr = pendingNum.toLocaleString('en-IN');

  if (normalizeNotifyLang(lang) === 'GU') {
    const balanceGu =
      pendingNum > 0
        ? `ચૂકવેલ એડવાન્સ: ₹${paidStr}, બાકી ચૂકવણી: ₹${pendingStr}. `
        : `પૂરું પેમેન્ટ ચૂકવેલ છે (₹${paidStr}). `;
    return `નમસ્તે ${sellerName || 'ગ્રાહક'}, હરિરામ મોટર્સ દ્વારા તમારી ગાડી ${vehicleLabel} ની ₹${amt} માં ખરીદીની નોંધ થઈ ગઈ છે. ${balanceGu}હરિરામ મોટર્સ, સુરત સાથે વ્યવહાર કરવા બદલ આભાર!`;
  }
  const balanceEn =
    pendingNum > 0
      ? `Advance Paid: Rs.${paidStr}, Pending Payable: Rs.${pendingStr}. `
      : `Full payment paid (Rs.${paidStr}). `;
  return `Namaste ${sellerName || 'Customer'}, Hariram Motors has recorded purchase of ${vehicleLabel} for Rs.${amt}. ${balanceEn}Thank you for dealing with Hariram Motors, Surat.`;
}

export function buildSaleMessage({ customerName, vehicleLabel, salePrice, pendingBalance, lang = 'EN' }) {
  const amt = Number(salePrice || 0).toLocaleString('en-IN');
  const pendingNum = Number(pendingBalance || 0);
  if (normalizeNotifyLang(lang) === 'GU') {
    const pendingGu =
      pendingNum > 0
        ? `બાકી રકમ / લોન: ₹${pendingNum.toLocaleString('en-IN')}. `
        : 'પૂરું પેમેન્ટ જમા થયેલ છે. ';
    return `અભિનંદન ${customerName || 'ગ્રાહક'}! હરિરામ મોટર્સમાંથી ${vehicleLabel} (₹${amt}) ની તમારી ખરીદી કન્ફર્મ થયેલ છે. ${pendingGu}શુભ મુસાફરી!`;
  }
  const pendingText =
    pendingNum > 0
      ? `Pending/Loan: Rs.${pendingNum.toLocaleString('en-IN')}. `
      : 'Full payment settled. ';
  return `Congratulations ${customerName || 'Customer'}! Your purchase of ${vehicleLabel} (Rs.${amt}) from Hariram Motors is confirmed. ${pendingText}Happy Driving!`;
}

export function buildEsignLinkMessage({ signerName, vehicleLabel, agreementType, signingUrl, lang = 'EN' }) {
  if (normalizeNotifyLang(lang) === 'GU') {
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
    const res = await fetchWithTimeout(webhookUrl, {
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
    }, 10_000);
    if (!res.ok) {
      throw new Error(`SMS webhook failed with status ${res.status}`);
    }
    const data = await res.json().catch(() => ({}));
    return { provider: 'WEBHOOK', providerMsgId: data.id || data.messageId || null };
  }

  if (msg91Key && (templateId || process.env.MSG91_DEFAULT_TEMPLATE_ID)) {
    const res = await fetchWithTimeout('https://control.msg91.com/api/v5/flow/', {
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
    }, 10_000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.type === 'error') {
      throw new Error(data.message || `MSG91 failed (${res.status})`);
    }
    return { provider: 'MSG91', providerMsgId: data.request_id || null };
  }

  return { provider: 'MOCK', providerMsgId: `mock-sms-${Date.now()}` };
}

export function buildMetaWhatsAppTemplatePayload({
  mobile10,
  message,
  templateName,
  templateParams,
  lang = 'EN',
}) {
  const languageCode = normalizeNotifyLang(lang) === 'GU' ? 'gu' : 'en';
  if (templateName) {
    return {
      messaging_product: 'whatsapp',
      to: `91${mobile10}`,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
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
    };
  }
  return {
    messaging_product: 'whatsapp',
    to: `91${mobile10}`,
    type: 'text',
    text: { body: message },
  };
}

async function dispatchWhatsAppApi({ mobile10, message, templateName, templateParams, lang = 'EN' }) {
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  const metaToken = getWhatsAppCloudToken();
  const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const normalizedLang = normalizeNotifyLang(lang);

  if (webhookUrl) {
    const res = await fetchWithTimeout(webhookUrl, {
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
        lang: normalizedLang,
        templateName,
        params: templateParams,
      }),
    }, 10_000);
    if (!res.ok) {
      throw new Error(`WhatsApp webhook failed with status ${res.status}`);
    }
    const data = await res.json().catch(() => ({}));
    return { provider: 'WEBHOOK', providerMsgId: data.id || data.messageId || null };
  }

  if (metaToken && metaPhoneId) {
    const payload = buildMetaWhatsAppTemplatePayload({
      mobile10,
      message,
      templateName,
      templateParams,
      lang: normalizedLang,
    });

    const graphVersion = getWhatsAppGraphVersion();
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${graphVersion}/${metaPhoneId}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${metaToken}`,
        },
        body: JSON.stringify(payload),
      },
      10_000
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

async function findExistingSentLog({ channel, eventType, referenceId, crossChannel = false }) {
  if (!referenceId || !eventType) return null;
  const recentCutoff = new Date(Date.now() - DRY_RUN_DEDUPE_WINDOW_MS);
  return prisma.messageLog.findFirst({
    where: {
      eventType,
      referenceId,
      ...(crossChannel ? {} : { channel }),
      OR: [
        { status: 'SENT' },
        { status: 'QUEUED', createdAt: { gte: recentCutoff } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, channel: true, status: true, provider: true },
  });
}

/**
 * Dispatches an SMS or WhatsApp notification and records an audit entry in MessageLog.
 * Deduplicates automatic calls by (channel, eventType, referenceId) when a SENT log exists
 * (or a QUEUED dry-run log was created within the last 60s). Pass forceResend: true for manual retries.
 * Never throws; returns a manual fallback URL if live gateway credentials are not yet configured.
 */
export async function sendDealNotification({
  channel = 'SMS',
  eventType = 'GENERAL',
  mobile,
  message,
  lang = 'EN',
  templateId = null,
  templateName = null,
  templateParams = null,
  referenceId = null,
  dedupe = true,
  crossChannelDedupe = false,
  forceResend = false,
}) {
  const mobile10 = cleanTenDigitMobile(mobile);
  const normalizedChannel = channel === 'WHATSAPP' ? 'WHATSAPP' : 'SMS';
  const normalizedLang = normalizeNotifyLang(lang);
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
    if (dedupe && !forceResend && referenceId) {
      const existing = await findExistingSentLog({
        channel: normalizedChannel,
        eventType,
        referenceId,
        crossChannel: crossChannelDedupe,
      });
      if (existing) {
        return {
          success: true,
          skippedDuplicate: true,
          existingLogId: existing.id,
          provider: existing.provider || existing.channel,
          channel: existing.channel,
          isMock: existing.status === 'QUEUED',
          isDryRun: existing.status === 'QUEUED',
          fallbackUrl,
        };
      }
    }

    const resolvedTemplateName =
      normalizedChannel === 'WHATSAPP'
        ? resolveTextWhatsAppTemplateName(eventType, templateName)
        : null;

    const result =
      normalizedChannel === 'WHATSAPP'
        ? await dispatchWhatsAppApi({
            mobile10,
            message,
            templateName: resolvedTemplateName,
            templateParams: resolvedTemplateName ? templateParams : null,
            lang: normalizedLang,
          })
        : await dispatchSmsApi({ mobile10, message, templateId, templateParams });

    if (result.provider === 'MOCK') {
      console.info(
        `[MESSAGING DRY_RUN] ${normalizedChannel} ${eventType} (${normalizedLang}) queued for ****${mobile10.slice(-4)} (gateway env not configured)`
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
        payload: { message, lang: normalizedLang },
      },
    });

    return {
      success: true,
      channel: normalizedChannel,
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
          payload: { message, lang: normalizedLang },
          errorMessage: error.message || 'Dispatch failed',
        },
      })
      .catch(() => {});

    return {
      success: false,
      channel: normalizedChannel,
      error: error.message || 'Notification failed.',
      fallbackUrl,
    };
  }
}

/**
 * Automatic deal notification dispatcher:
 * - Uses WhatsApp as the primary channel (configurable via AUTO_NOTIFY_CHANNEL)
 * - Uses AUTO_NOTIFY_LANG (default 'EN', supports 'GU')
 * - Strictly deduplicates across channels by (eventType, referenceId)
 * - Automatically falls back to the secondary live channel if the primary gateway fails
 */
export async function sendAutoDealNotification({
  eventType = 'GENERAL',
  mobile,
  message,
  buildMessage = null,
  lang = null,
  templateId = null,
  templateName = null,
  templateParams = null,
  referenceId = null,
}) {
  const resolvedLang = lang ? normalizeNotifyLang(lang) : getAutoNotifyLang();
  const resolvedMessage = typeof buildMessage === 'function' ? buildMessage(resolvedLang) : message;
  const primary = getPreferredAutoChannel();
  const secondary = primary === 'WHATSAPP' ? 'SMS' : 'WHATSAPP';

  const primaryRes = await sendDealNotification({
    channel: primary,
    eventType,
    mobile,
    message: resolvedMessage,
    lang: resolvedLang,
    templateId: primary === 'SMS' ? templateId : null,
    templateName: primary === 'WHATSAPP' ? templateName : null,
    templateParams,
    referenceId,
    dedupe: true,
    crossChannelDedupe: true,
  });

  if (primaryRes.success || primaryRes.skippedDuplicate) {
    return primaryRes;
  }

  const secondaryLive = secondary === 'WHATSAPP' ? isWhatsAppLiveConfigured() : isSmsLiveConfigured();
  if (!secondaryLive) {
    return primaryRes;
  }

  return sendDealNotification({
    channel: secondary,
    eventType,
    mobile,
    message: resolvedMessage,
    lang: resolvedLang,
    templateId: secondary === 'SMS' ? templateId : null,
    templateName: secondary === 'WHATSAPP' ? templateName : null,
    templateParams,
    referenceId,
    dedupe: true,
    crossChannelDedupe: true,
  });
}
