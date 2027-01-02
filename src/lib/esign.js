import crypto from 'crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getSignatureCoordinates } from '@/lib/pdfAgreement';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

const A4_HEIGHT = 841.89;

/**
 * Converts bottom-left PDF signature coordinates when a provider explicitly expects top-left origin.
 * Standard PDF / Leegality v3.0 uses BOTTOM_LEFT; override via LEEGALITY_COORD_ORIGIN or SIGNZY_COORD_ORIGIN=TOP_LEFT.
 */
export function getProviderCoordinates(box, provider = 'LEEGALITY') {
  const envKey = provider === 'SIGNZY' ? 'SIGNZY_COORD_ORIGIN' : 'LEEGALITY_COORD_ORIGIN';
  const origin = String(process.env[envKey] || 'BOTTOM_LEFT').trim().toUpperCase();
  if (origin === 'TOP_LEFT') {
    const convertedY = Math.max(0, Math.round((A4_HEIGHT - box.y - box.height) * 100) / 100);
    return {
      page: box.page,
      x: box.x,
      y: convertedY,
      width: box.width,
      height: box.height,
    };
  }
  return {
    page: box.page,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  };
}

function getHmacSecret() {
  return (
    process.env.ESIGN_WEBHOOK_SECRET ||
    process.env.JWT_SECRET_KEY ||
    'super-secret-key-for-development-mode-only'
  );
}

const getLeegalityAuthToken = () =>
  String(process.env.LEEGALITY_AUTH_TOKEN || process.env.LEEGALITY_API_KEY || '').trim();

const getLeegalityWorkflowId = () =>
  String(process.env.LEEGALITY_WORKFLOW_ID || process.env.LEEGALITY_PROFILE_ID || '').trim();

/**
 * Determines which e-Sign provider is active based on environment credentials.
 */
export function getConfiguredEsignProvider() {
  const forced = (process.env.ESIGN_PROVIDER || '').toUpperCase();
  const leegalityToken = getLeegalityAuthToken();
  if (forced === 'LEEGALITY' && leegalityToken) return 'LEEGALITY';
  if (forced === 'SIGNZY' && process.env.SIGNZY_API_KEY) return 'SIGNZY';
  if (leegalityToken && !forced) return 'LEEGALITY';
  if (process.env.SIGNZY_API_KEY && !forced) return 'SIGNZY';
  if (forced === 'MOCK') return 'MOCK';
  return null;
}

export function generateMockSigningToken(agreementId) {
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(`mock-esign:${agreementId}`)
    .digest('hex');
}

export function verifyMockSigningToken(agreementId, token) {
  if (!agreementId || !token) return false;
  const expected = generateMockSigningToken(agreementId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(token), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Resolves dealer-side signing mode: 'AUTO_STAMP' (default) or 'DUAL_PARTY'.
 * Priority: explicit per-agreement override > DEALER_SIGN_MODE > legacy ESIGN_DUAL_PARTY > 'AUTO_STAMP'.
 */
export function getDealerSignMode(overrideMode = null) {
  const override = String(overrideMode || '').trim().toUpperCase();
  if (override === 'DUAL_PARTY' || override === 'AUTO_STAMP') return override;
  const envMode = String(process.env.DEALER_SIGN_MODE || '').trim().toUpperCase();
  if (envMode === 'DUAL_PARTY' || envMode === 'AUTO_STAMP') return envMode;
  if (String(process.env.ESIGN_DUAL_PARTY || '').toLowerCase() === 'true') return 'DUAL_PARTY';
  return 'AUTO_STAMP';
}

function deepFindValue(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return null;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      return obj[key];
    }
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const found = deepFindValue(val, keys, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function safeHttpsUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function extractLeegalitySignUrl(data) {
  const d = data?.data || data || {};
  const inv = d.invitations || d.invitees || [];
  for (const item of Array.isArray(inv) ? inv : [inv]) {
    const candidate = safeHttpsUrl(
      item?.invitationUrl ||
        item?.request ||
        item?.signUrl ||
        item?.signURL ||
        item?.signingUrl ||
        item?.url ||
        item?.link
    );
    if (candidate) return candidate;
  }
  return safeHttpsUrl(
    deepFindValue(data, ['invitationUrl', 'signUrl', 'signURL', 'signingUrl', 'request'])
  );
}

/**
 * Checks whether a PDF buffer is genuinely a valid PDF containing a cryptographic
 * digital signature dictionary (`/ByteRange` + `/Type /Sig`).
 */
export function hasValidPdfSignature(pdfBuffer) {
  if (!pdfBuffer || pdfBuffer.length < 100) return false;
  if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') return false;
  const latin = pdfBuffer.toString('latin1');
  return latin.includes('/ByteRange') && /\/Type\s*\/Sig\b/.test(latin);
}

/**
 * Strict completion gate so an unsigned provider draft (`status: "SENT"` with unsigned `data.file`)
 * can NEVER be falsely marked COMPLETED, uploaded as `-SIGNED.pdf`, or WhatsApped to a customer.
 */
export function isAgreementTrulyCompleted({
  provider = 'LEEGALITY',
  providerStatus = null,
  invitationsSummary = null,
  pdfBuffer = null,
}) {
  if (!pdfBuffer || pdfBuffer.length < 100) return false;
  if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') return false;

  const upperStatus = String(providerStatus || '').trim().toUpperCase();
  const upperProvider = String(provider || '').trim().toUpperCase();

  // Never treat non-terminal statuses as complete even if provider returns draft PDF bytes
  const terminalOk = upperStatus === 'COMPLETED' || upperStatus === 'SIGNED';
  if (upperProvider === 'LEEGALITY') {
    if (!terminalOk) return false;
    if (invitationsSummary && invitationsSummary.totalSigners > 0 && !invitationsSummary.allSigned) {
      return false;
    }
    return hasValidPdfSignature(pdfBuffer);
  }

  if (upperProvider === 'SIGNZY') {
    if (upperStatus && !terminalOk) return false;
    return hasValidPdfSignature(pdfBuffer);
  }

  return terminalOk;
}

function summarizeLeegalityInvitations(rawInvitations) {
  const list = Array.isArray(rawInvitations) ? rawInvitations : [];
  const signers = list.filter((i) => !i?.inviteeType || String(i.inviteeType).toUpperCase() === 'SIGNER');
  let signedCount = 0;
  let anyRejected = false;
  let anyExpired = false;
  let activeSignUrl = null;
  let expiryDate = null;
  let usedSignatureType = null;
  let latestSignDate = null;

  for (const inv of signers) {
    const st = inv?.invitationStatus || {};
    if (st.signed === true) {
      signedCount += 1;
      if (inv.usedSignatureType) usedSignatureType = String(inv.usedSignatureType);
      if (st.signDate) latestSignDate = String(st.signDate);
    }
    if (st.rejected === true) anyRejected = true;
    if (st.expired === true) anyExpired = true;
    if (!activeSignUrl) {
      activeSignUrl = safeHttpsUrl(
        inv?.invitationUrl || inv?.request || inv?.signUrl || inv?.signURL || inv?.signingUrl
      );
    }
    if (!expiryDate && st.expiryDate) expiryDate = String(st.expiryDate);
  }

  return {
    totalSigners: signers.length,
    signedCount,
    allSigned: signers.length > 0 && signedCount === signers.length,
    anyRejected,
    anyExpired,
    activeSignUrl,
    expiryDate,
    usedSignatureType,
    latestSignDate,
  };
}

async function recoverLeegalitySignUrl(base, authToken, documentId) {
  if (!authToken || !documentId) return null;
  try {
    const root = base.replace(/\/api\/v\d+\.\d+$/i, '');
    const url = `${root}/api/v3.3/document/details?documentId=${encodeURIComponent(documentId)}&invitations=true`;
    const res = await fetchWithTimeout(
      url,
      { method: 'GET', headers: { 'X-Auth-Token': authToken } },
      12_000
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return extractLeegalitySignUrl(data);
  } catch {
    // Recovery is best-effort
  }
  return null;
}

/**
 * Creates a No-Email In-App Embedded Aadhaar e-Sign session (or optional Virtual Email-OTP fallback).
 * Returns { provider, transactionId, signingUrl, dealerSignMode, signMethod }.
 */
export async function createEmbeddedEsignSession({
  agreement,
  pdfBuffer,
  baseUrl,
  dealerSignMode = null,
  signMethod = 'aadhaar',
  signerEmail = '',
}) {
  const provider = getConfiguredEsignProvider();
  const resolvedDealerSignMode = getDealerSignMode(dealerSignMode);
  const isVirtual = signMethod === 'virtual';
  const cleanEmail = String(signerEmail || '').trim().toLowerCase();
  if (isVirtual && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Virtual e-Sign (Email OTP) requires a valid customer email address.');
  }
  const coords = getSignatureCoordinates(agreement.agreementType);
  const cleanMobile = (agreement.signerMobile || '').replace(/[^\d]/g, '').slice(-10);
  const webhookUrl = `${baseUrl}/api/esign/webhook`;

  if (provider === 'LEEGALITY') {
    const leegalityToken = getLeegalityAuthToken();
    const base = String(process.env.LEEGALITY_BASE_URL || 'https://app1.leegality.com/api/v3.0').replace(/\/+$/, '');
    const endpoint = `${base}/sign/request`;
    const activeProfileId =
      isVirtual && process.env.LEEGALITY_VIRTUAL_PROFILE_ID
        ? process.env.LEEGALITY_VIRTUAL_PROFILE_ID.trim()
        : getLeegalityWorkflowId();

    const isDualParty =
      !isVirtual &&
      resolvedDealerSignMode === 'DUAL_PARTY' &&
      Boolean(process.env.DEALER_SIGNER_MOBILE);
    const dealerMobileClean = (process.env.DEALER_SIGNER_MOBILE || '')
      .replace(/[^\d]/g, '')
      .slice(-10);

    const invitees = [
      {
        name: agreement.signerName,
        phone: cleanMobile,
        ...(isVirtual && cleanEmail ? { email: cleanEmail } : {}),
        notify: false, // Suppress email/SMS — 100% embedded in-app signing
        appearances: [getProviderCoordinates(coords.party, 'LEEGALITY')],
      },
    ];
    if (isDualParty && dealerMobileClean.length === 10) {
      invitees.push({
        name: process.env.DEALER_SIGNER_NAME || 'Hariram Motors (Authorised Signatory)',
        phone: dealerMobileClean,
        notify: false,
        appearances: [getProviderCoordinates(coords.dealer, 'LEEGALITY')],
      });
    }

    const safeVehPart = [agreement.vehicle?.make, agreement.vehicle?.model, agreement.vehicle?.registration]
      .filter(Boolean)
      .join('-')
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const typeLabel = String(agreement.agreementType || 'AGREEMENT').replace(/_/g, '-').toUpperCase();
    const cleanPdfName = safeVehPart
      ? `${safeVehPart}-${typeLabel}.pdf`
      : `${typeLabel}-${String(agreement.id || '').slice(0, 8)}.pdf`;

    const payload = {
      profileId: activeProfileId,
      file: {
        name: cleanPdfName,
        file: pdfBuffer.toString('base64'),
      },
      invitees,
      irn: agreement.id,
      callbackUrl: webhookUrl,
    };

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Token': leegalityToken,
      },
      body: JSON.stringify(payload),
    }, 20_000);

    const data = await res.json().catch(() => ({}));
    const d = data?.data || {};
    const documentId =
      d.documentId || d.documentID || data?.documentId || deepFindValue(data, ['documentId', 'documentID']);
    const firstInvitee = Array.isArray(d.invitees) ? d.invitees[0] : d.invitee;
    let signingUrl =
      safeHttpsUrl(
        firstInvitee?.signUrl ||
          firstInvitee?.signURL ||
          firstInvitee?.signingUrl ||
          firstInvitee?.request ||
          firstInvitee?.url ||
          firstInvitee?.link ||
          d.signUrl ||
          d.signURL ||
          d.signingUrl
      ) || safeHttpsUrl(deepFindValue(data, ['signUrl', 'signURL', 'signingUrl']));

    // Proven live Leegality fix: recover signUrl via v3.3 details if v3.0 returned documentId only
    if (res.ok && documentId && !signingUrl) {
      signingUrl = await recoverLeegalitySignUrl(base, leegalityToken, documentId);
    }

    if (!res.ok || !signingUrl) {
      throw new Error(
        data?.messages?.[0]?.message ||
          data?.message ||
          'Leegality failed to create embedded e-Sign session.'
      );
    }

    return {
      provider: 'LEEGALITY',
      transactionId: documentId || `lg-${agreement.id}`,
      signingUrl,
      dealerSignMode: resolvedDealerSignMode,
      signMethod: isVirtual ? 'virtual' : 'aadhaar',
    };
  }

  if (provider === 'SIGNZY') {
    const base = String(process.env.SIGNZY_BASE_URL || 'https://api-preproduction.signzy.app').replace(/\/+$/, '');
    const endpoint = `${base}/api/v3/aadhaar-esign/create`;

    const payload = {
      pdfBase64: pdfBuffer.toString('base64'),
      signerName: agreement.signerName,
      signerMobile: cleanMobile,
      sendEmail: false,
      coordinates: getProviderCoordinates(coords.party, 'SIGNZY'),
      referenceId: agreement.id,
      webhookUrl,
      redirectUrl: `${baseUrl}/inventory?esign_done=${agreement.id}`,
    };

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: process.env.SIGNZY_API_KEY,
      },
      body: JSON.stringify(payload),
    }, 15_000);

    const data = await res.json().catch(() => ({}));
    const result = data?.result || data?.data || data;
    const signingUrl = result?.signingUrl || result?.signUrl || result?.url;
    const transactionId = result?.transactionId || result?.requestId || result?.id;

    if (!res.ok || !signingUrl) {
      throw new Error(
        data?.error?.message ||
          data?.message ||
          'Signzy failed to create embedded e-Sign session.'
      );
    }

    // Note: Signzy dual-party OTP requires matching multi-signer workflow config in the Signzy dashboard.
    return {
      provider: 'SIGNZY',
      transactionId: transactionId || `sz-${agreement.id}`,
      signingUrl,
      dealerSignMode: resolvedDealerSignMode,
    };
  }

  if (!provider) {
    throw new Error(
      'Online Aadhaar e-Sign is not activated yet. Please use 1-Click Print & Offline Wet-Sign to complete and archive this agreement.'
    );
  }

  // Explicitly enabled MOCK / Sandbox In-App Embedded Flow (when ESIGN_PROVIDER=MOCK)
  const token = generateMockSigningToken(agreement.id);
  return {
    provider: 'MOCK',
    transactionId: `mock_${agreement.id}_${Date.now()}`,
    signingUrl: `${baseUrl}/esign/mock/${agreement.id}?token=${encodeURIComponent(token)}`,
    dealerSignMode: resolvedDealerSignMode,
  };
}

/**
 * Stamps cryptographic/e-Sign audit verification directly onto the reserved PDF signature boxes.
 */
export async function applyAadhaarVerificationStamp(
  pdfBuffer,
  {
    signerName,
    maskedAadhaar,
    signedAt,
    transactionId,
    provider = 'MOCK',
    agreementType = 'PURCHASE',
  }
) {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const page = pages[0];
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const green = rgb(0.06, 0.45, 0.22);
  const bg = rgb(0.93, 0.99, 0.95);
  const dark = rgb(0.06, 0.09, 0.16);
  const navy = rgb(0.05, 0.29, 0.41);

  const coords = getSignatureCoordinates(agreementType);
  const pBox = coords.party;
  const dBox = coords.dealer;
  const isCompactBox = pBox.width < 160;
  const padX = isCompactBox ? 5 : 8;
  const headSz = isCompactBox ? 5.2 : 7.3;
  const nameSz = isCompactBox ? 6.2 : 8.2;
  const metaSz = isCompactBox ? 5.1 : 7;
  const refSz = isCompactBox ? 4.8 : 6.8;
  const timeStr = new Date(signedAt || Date.now()).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });

  // Party e-Sign Stamp
  page.drawRectangle({
    x: pBox.x + 1.5,
    y: pBox.y + 1.5,
    width: pBox.width - 3,
    height: pBox.height - 3,
    color: bg,
    borderColor: green,
    borderWidth: 1,
  });

  const maxChars = isCompactBox ? 44 : 52;
  const safeName = String(signerName || 'Customer')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
  const safeAadhaar = String(maskedAadhaar || 'XXXX-XXXX-0000')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 20);
  const safeTx = String(transactionId || '')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, isCompactBox ? 26 : 34);

  const signedLine = `Signed: ${safeName}`;
  const maxSignedWidth = pBox.width - padX * 2 - 2;
  let fittedNameSz = nameSz;
  while (fittedNameSz > 4.4 && fontBold.widthOfTextAtSize(signedLine, fittedNameSz) > maxSignedWidth) {
    fittedNameSz -= 0.25;
  }

  page.drawText(
    isCompactBox ? `[VERIFIED] e-SIGN (${provider})` : `[VERIFIED] AADHAAR OTP e-SIGN (${provider})`,
    {
      x: pBox.x + padX,
      y: pBox.y + pBox.height - (isCompactBox ? 11 : 15),
      size: headSz,
      font: fontBold,
      color: green,
    }
  );
  page.drawText(signedLine, {
    x: pBox.x + padX,
    y: pBox.y + pBox.height - (isCompactBox ? 21 : 28),
    size: fittedNameSz,
    font: fontBold,
    color: dark,
  });
  page.drawText(`${safeAadhaar}`, {
    x: pBox.x + padX,
    y: pBox.y + pBox.height - (isCompactBox ? 31 : 41),
    size: metaSz,
    font: fontRegular,
    color: dark,
  });
  page.drawText(`${timeStr} IST`, {
    x: pBox.x + padX,
    y: pBox.y + (isCompactBox ? 13 : 19),
    size: metaSz,
    font: fontRegular,
    color: dark,
  });
  page.drawText(`Ref: ${safeTx}`, {
    x: pBox.x + padX,
    y: pBox.y + (isCompactBox ? 5 : 8),
    size: refSz,
    font: fontRegular,
    color: navy,
  });

  // Dealer Authorised Signatory Auto-Stamp
  page.drawRectangle({
    x: dBox.x + 1.5,
    y: dBox.y + 1.5,
    width: dBox.width - 3,
    height: dBox.height - 3,
    color: rgb(0.95, 0.98, 1),
    borderColor: navy,
    borderWidth: 1,
  });
  page.drawText(isCompactBox ? 'DEALER VERIFIED' : 'DIGITALLY VERIFIED BY DEALER', {
    x: dBox.x + padX,
    y: dBox.y + dBox.height - (isCompactBox ? 11 : 15),
    size: headSz,
    font: fontBold,
    color: navy,
  });
  page.drawText(isCompactBox ? 'HARIRAM MOTORS (Stamp)' : 'HARIRAM MOTORS (Authorised Stamp)', {
    x: dBox.x + padX,
    y: dBox.y + dBox.height - (isCompactBox ? 22 : 29),
    size: nameSz,
    font: fontBold,
    color: dark,
  });
  page.drawText(`${timeStr} IST`, {
    x: dBox.x + padX,
    y: dBox.y + (isCompactBox ? 7 : 10),
    size: metaSz,
    font: fontRegular,
    color: dark,
  });

  const outBytes = await pdfDoc.save();
  return Buffer.from(outBytes);
}

/**
 * Fetches both the completed signed PDF bytes and any provider audit-trail PDF/metadata
 * immediately via the provider's Document Details API (before ~15s CDN links expire).
 */
export async function fetchSignedArtifactFromProvider({ provider, transactionId }) {
  if (!provider || !transactionId) return null;

  const downloadHttpsBuffer = async (url, label) => {
    if (!url || typeof url !== 'string' || !url.startsWith('https://')) return null;
    const res = await fetchWithTimeout(url, {}, 12_000);
    if (!res.ok) throw new Error(`${label} download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  };

  const leegalityTokenForFetch = getLeegalityAuthToken();
  if (provider === 'LEEGALITY' && leegalityTokenForFetch) {
    const base = String(process.env.LEEGALITY_BASE_URL || 'https://app1.leegality.com/api/v3.0').replace(/\/+$/, '');
    const detailsUrlOverride = String(process.env.LEEGALITY_DETAILS_URL || '').trim().replace(/\/+$/, '');
    // IMPORTANT: Leegality v3.0 /sign/request/status returns 404 on live accounts!
    // Always use v3.3 /document/details unless an explicit LEEGALITY_DETAILS_URL is set.
    const v33Base = base.includes('/v3.3') ? base : base.replace(/\/v\d+\.\d+$/, '/v3.3');
    const detailsEndpoint = detailsUrlOverride
      ? `${detailsUrlOverride}?documentId=${encodeURIComponent(transactionId)}&file=true&auditTrail=true&invitations=true`
      : `${v33Base}/document/details?documentId=${encodeURIComponent(transactionId)}&file=true&auditTrail=true&invitations=true`;

    const res = await fetchWithTimeout(
      detailsEndpoint,
      {
        method: 'GET',
        headers: { 'X-Auth-Token': leegalityTokenForFetch },
      },
      15_000
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.messages?.[0]?.message || data?.message || `Leegality details API returned ${res.status}`);
    }

    const docObj = data?.data?.document || {};
    const providerStatus = String(docObj.status || data?.data?.status || '').toUpperCase() || null;
    const invitationsSummary = summarizeLeegalityInvitations(
      data?.data?.invitations || data?.data?.invitees || []
    );

    // CRITICAL FIX: Leegality v3.3 returns `data.file` (the UNSIGNED draft PDF!) even while status is `SENT`.
    // Only download signed PDF & audit trail when Leegality confirms COMPLETED/SIGNED and all signers signed.
    const readyToDownload =
      (providerStatus === 'COMPLETED' || providerStatus === 'SIGNED') &&
      (invitationsSummary.totalSigners === 0 || invitationsSummary.allSigned);

    let pdfBuffer = null;
    let auditPdfBuffer = null;
    if (readyToDownload) {
      const rawFile = data?.data?.file || data?.data?.signedFile;
      if (typeof rawFile === 'string' && rawFile.startsWith('https://')) {
        pdfBuffer = await downloadHttpsBuffer(rawFile, 'Leegality signed PDF');
      } else if (typeof rawFile === 'string' && rawFile.length > 100) {
        const cleaned = rawFile.replace(/^data:application\/pdf;base64,/, '');
        const candidate = Buffer.from(cleaned, 'base64');
        if (candidate.subarray(0, 5).toString('ascii') === '%PDF-') {
          pdfBuffer = candidate;
        }
      } else {
        pdfBuffer = await downloadHttpsBuffer(
          data?.data?.fileUrl || data?.data?.signedFileUrl,
          'Leegality signed PDF'
        );
      }

      const rawAudit = data?.data?.auditTrail;
      if (typeof rawAudit === 'string' && rawAudit.startsWith('https://')) {
        auditPdfBuffer = await downloadHttpsBuffer(rawAudit, 'Leegality audit trail').catch(() => null);
      } else if (typeof rawAudit === 'string' && rawAudit.startsWith('JVBERi')) {
        auditPdfBuffer = Buffer.from(rawAudit, 'base64');
      } else if (typeof data?.data?.auditTrailUrl === 'string') {
        auditPdfBuffer = await downloadHttpsBuffer(data.data.auditTrailUrl, 'Leegality audit trail').catch(() => null);
      }
    }

    return {
      providerStatus,
      completedAt: docObj.completionDate || invitationsSummary.latestSignDate || null,
      invitationsSummary,
      pdfBuffer,
      auditPdfBuffer,
      auditMeta: {
        provider: 'LEEGALITY',
        documentId: docObj.id || data?.data?.documentId || transactionId,
        providerStatus,
        completionDate: docObj.completionDate || invitationsSummary.latestSignDate || null,
        usedSignatureType: invitationsSummary.usedSignatureType || null,
        signedCount: invitationsSummary.signedCount,
        totalSigners: invitationsSummary.totalSigners,
        archivedAt: new Date().toISOString(),
      },
    };
  }

  if (provider === 'SIGNZY' && process.env.SIGNZY_API_KEY) {
    const base = String(process.env.SIGNZY_BASE_URL || 'https://api-preproduction.signzy.app').replace(/\/+$/, '');
    const res = await fetchWithTimeout(
      `${base}/api/v3/aadhaar-esign/details?transactionId=${encodeURIComponent(transactionId)}`,
      {
        method: 'GET',
        headers: { Authorization: process.env.SIGNZY_API_KEY },
      },
      12_000
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || `Signzy details API returned ${res.status}`);
    }
    const result = data?.result || data?.data || data;
    let pdfBuffer = null;
    const base64 = result?.signedPdfBase64 || result?.file;
    if (base64 && typeof base64 === 'string') {
      pdfBuffer = Buffer.from(base64.replace(/^data:application\/pdf;base64,/, ''), 'base64');
    } else {
      pdfBuffer = await downloadHttpsBuffer(
        result?.signedPdfUrl || result?.signedUrl || result?.documentUrl,
        'Signzy signed PDF'
      );
    }

    let auditPdfBuffer = null;
    if (typeof result?.auditTrailUrl === 'string') {
      auditPdfBuffer = await downloadHttpsBuffer(result.auditTrailUrl, 'Signzy audit trail').catch(() => null);
    }

    return {
      pdfBuffer,
      auditPdfBuffer,
      auditMeta: {
        provider: 'SIGNZY',
        transactionId: result?.transactionId || transactionId,
        archivedAt: new Date().toISOString(),
      },
    };
  }

  return null;
}

/**
 * Backward-compatible helper returning only the completed signed PDF bytes.
 */
export async function fetchSignedPdfFromProvider({ provider, transactionId }) {
  const artifact = await fetchSignedArtifactFromProvider({ provider, transactionId });
  return artifact?.pdfBuffer || null;
}

/**
 * Verifies inbound webhook authentication for Leegality or Signzy callbacks.
 * Fails closed when neither ESIGN_WEBHOOK_SECRET nor LEEGALITY_PRIVATE_SALT is configured.
 * Supports:
 * - Leegality native `mac` field: HMAC-SHA1(documentId, LEEGALITY_PRIVATE_SALT)
 * - HMAC-SHA256 body signature via `x-esign-signature`, `x-webhook-signature`, or `x-hub-signature-256`
 * - Static shared secret via `x-webhook-secret`, `x-esign-secret`, or `Authorization: Bearer <secret>`
 */
export function verifyEsignWebhookSecret(request, rawBody = '') {
  const configured = process.env.ESIGN_WEBHOOK_SECRET;
  const leegalitySalt = process.env.LEEGALITY_PRIVATE_SALT;
  if (!configured && !leegalitySalt) {
    return false;
  }

  // 1) Leegality Basic/Standard plan native MAC: HMAC-SHA1(documentId, privateSalt)
  if (leegalitySalt && (rawBody || request.headers.get('x-leegality-mac'))) {
    try {
      const parsed = rawBody ? JSON.parse(rawBody) : {};
      const docId =
        parsed?.documentId ||
        parsed?.data?.documentId ||
        parsed?.data?.document?.id ||
        null;
      const incomingMac =
        parsed?.mac ||
        parsed?.data?.mac ||
        request.headers.get('x-leegality-mac') ||
        null;
      if (docId && incomingMac && typeof incomingMac === 'string') {
        const expectedMac = crypto
          .createHmac('sha1', leegalitySalt)
          .update(String(docId), 'utf8')
          .digest('hex')
          .toLowerCase();
        const actualMac = incomingMac.trim().toLowerCase();
        const a = Buffer.from(expectedMac, 'utf8');
        const b = Buffer.from(actualMac, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return true;
        }
      }
    } catch {
      // Ignore non-JSON body here and fall through to header verification
    }
  }

  if (!configured) {
    return false;
  }

  const sigHeader =
    request.headers.get('x-esign-signature') ||
    request.headers.get('x-webhook-signature') ||
    request.headers.get('x-hub-signature-256');

  if (sigHeader && rawBody) {
    const cleanSig = sigHeader.replace(/^sha256=/i, '').trim().toLowerCase();
    const expectedHmac = crypto
      .createHmac('sha256', configured)
      .update(rawBody, 'utf8')
      .digest('hex')
      .toLowerCase();
    const a = Buffer.from(expectedHmac, 'utf8');
    const b = Buffer.from(cleanSig, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  const headerToken =
    request.headers.get('x-webhook-secret') ||
    request.headers.get('x-esign-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (!headerToken) return false;
  const hashA = crypto.createHash('sha256').update(configured, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(headerToken, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}
