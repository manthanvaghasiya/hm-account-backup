/**
 * Helper to build and share transaction query messages directly to WhatsApp or Device Share
 * Purpose: Allows the user to ask "Aa seni entry che?" (What is this entry for?) with full details.
 */

export function formatTransactionQueryMessage(transaction, accounts = []) {
  if (!transaction) return '';

  const isIncome = transaction.expenseType === 'INCOME' ||
    transaction.type === 'CREDIT' ||
    (!transaction.type && !transaction.expenseType && Number(transaction.amount) > 0);
  const isTransfer = transaction.isTransfer || transaction.category === 'INTERNAL_TRANSFER';

  const d = new Date(transaction.date);
  const formattedDate = !isNaN(d.getTime())
    ? d.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata'
      })
    : 'Unknown Date';

  const timeVal = transaction.createdAt || transaction.date;
  const timeDate = timeVal ? new Date(timeVal) : null;
  const formattedTime = timeDate && !isNaN(timeDate.getTime())
    ? timeDate.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata'
      })
    : null;

  // Resolve payment source name
  let sourceDisplay = transaction.paymentSource || transaction.transactionMode || 'CASH';
  if (typeof sourceDisplay === 'string' && sourceDisplay.startsWith('{') && sourceDisplay.includes('"payments"')) {
    try {
      const parsed = JSON.parse(sourceDisplay);
      if (parsed.payments && Array.isArray(parsed.payments)) {
        sourceDisplay = parsed.payments.map(p => {
          const acc = accounts.find(a => a.id === p.accountId);
          return `${acc ? acc.name : p.mode} (₹${Number(p.amount || 0).toLocaleString('en-IN')})`;
        }).join(', ');
      }
    } catch (e) {}
  } else if (sourceDisplay === 'UGHRANI') {
    sourceDisplay = 'MARKET PLACE';
  }

  const categoryName = isTransfer
    ? 'Internal Transfer'
    : isIncome
      ? 'Income'
      : transaction.expenseType === 'CAR_EXPENSE'
        ? 'Car Expense'
        : transaction.expenseType === 'OFFICE_EXPENSE'
          ? 'Office Expense'
          : transaction.expenseType === 'ADVANCE'
            ? 'Staff Advance'
            : (transaction.category || 'Expense');

  const absAmount = Number(transaction.amount || 0).toLocaleString('en-IN');

  const lines = [
    '🚗 *HARIRAM MOTORS - ENTRY QUERY* 📋',
    '━━━━━━━━━━━━━━━━━━━━',
    `💰 *Amount:* ${isIncome ? '+' : '-'}₹${absAmount} (${categoryName})`,
    `📝 *Description:* ${transaction.description || 'No description'}`,
    `📅 *Date:* ${formattedDate}${formattedTime ? ` • ${formattedTime}` : ''}`,
    `💳 *Payment Source:* ${sourceDisplay}`,
  ];

  if (transaction.vehicle) {
    const reg = transaction.vehicle.registration ? ` (${transaction.vehicle.registration.toUpperCase()})` : '';
    lines.push(`🚘 *Vehicle:* ${transaction.vehicle.make} ${transaction.vehicle.model}${reg}`);
  }

  if (transaction.customerName || transaction.recipient) {
    lines.push(`👤 *Party / Recipient:* ${transaction.customerName || transaction.recipient}`);
  }

  if (transaction.submittedBy?.name) {
    lines.push(`✍️ *Entered By:* ${transaction.submittedBy.name}`);
  }

  if (transaction.status) {
    lines.push(`⚡ *Status:* ${transaction.status}`);
  }

  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push('❓ *Query:* Aa entry seni kareli che te vigat aapo.');
  lines.push('(Please clarify what this entry is for.)');

  return lines.join('\n');
}

export function openWhatsAppQuery(transaction, accounts = []) {
  const text = formatTransactionQueryMessage(transaction, accounts);
  if (!text) return;
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;

  try {
    const win = window.open(whatsappUrl, '_blank');
    if (!win || win.closed || typeof win.closed === 'undefined') {
      window.location.href = whatsappUrl;
    }
  } catch (e) {
    window.location.href = whatsappUrl;
  }
}

export async function shareTransactionNative(transaction, accounts = [], onCopiedFallback) {
  const text = formatTransactionQueryMessage(transaction, accounts);
  if (!text) return;

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: 'Hariram Motors Entry Query',
        text: text
      });
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
    }
  }

  // Fallback to clipboard
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      if (onCopiedFallback) onCopiedFallback();
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Centralized 1-Tap RC/KYC/PDF document share helper:
 * 1) Tries Web Share API with the actual File (best UX on Android/iOS).
 * 2) Falls back to Web Share API with absolute URL + text.
 * 3) Falls back to opening WhatsApp share intent (`wa.me`) or copying link.
 */
export async function shareDocumentWithFallback({
  fileUrl,
  fileName = 'document.pdf',
  mimeType = 'application/pdf',
  title = 'Hariram Motors Document',
  text = 'Shared from Hariram Motors',
  recipientMobile = '',
  onCopiedFallback,
}) {
  const absUrl =
    typeof window !== 'undefined' && fileUrl && !fileUrl.startsWith('http')
      ? `${window.location.origin}${fileUrl}`
      : fileUrl;

  if (typeof navigator !== 'undefined' && navigator.share && absUrl) {
    try {
      const res = await fetch(absUrl);
      if (res.ok) {
        const blob = await res.blob();
        const file = new File([blob], fileName, { type: blob.type || mimeType });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title, text, files: [file] });
          return { shared: true, method: 'native-file' };
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') return { shared: false, cancelled: true };
    }

    try {
      await navigator.share({ title, text, url: absUrl });
      return { shared: true, method: 'native-url' };
    } catch (err) {
      if (err?.name === 'AbortError') return { shared: false, cancelled: true };
    }
  }

  const digits = String(recipientMobile || '').replace(/[^\d]/g, '').slice(-10);
  const waBody = absUrl ? `${text}\n${absUrl}` : text;
  const waUrl = digits.length === 10
    ? `https://wa.me/91${digits}?text=${encodeURIComponent(waBody)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(waBody)}`;

  if (typeof window !== 'undefined') {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    return { shared: true, method: 'whatsapp' };
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard && absUrl) {
    await navigator.clipboard.writeText(waBody);
    if (onCopiedFallback) onCopiedFallback();
    return { shared: true, method: 'clipboard' };
  }

  return { shared: false };
}

/**
 * Deletes unsaved temporary uploads under `vehicles/pending/` when a Buy/Sell/Token modal
 * is dismissed before saving, preventing orphaned files in Cloudflare R2.
 */
export function cleanupPendingUploads(docs = []) {
  if (!Array.isArray(docs) || typeof fetch !== 'function') return;
  const pendingKeys = docs
    .map((d) => d?.fileKey)
    .filter((k) => typeof k === 'string' && k.startsWith('vehicles/pending/'));
  pendingKeys.forEach((key) => {
    fetch(`/api/uploads?key=${encodeURIComponent(key)}`, { method: 'DELETE' }).catch(() => {});
  });
}

/**
 * Shares multiple RC/KYC/PDF documents together as a single native File packet on mobile,
 * falling back to WhatsApp + clipboard link bundle on desktop browsers.
 */
export async function shareDocumentPacket({
  items = [],
  title = 'Hariram Motors Documents Packet',
  text = 'Hariram Motors Vehicle Document Packet',
  recipientMobile = '',
  onCopiedFallback,
}) {
  if (!Array.isArray(items) || items.length === 0) {
    return { shared: false };
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const normalized = items.map((item, idx) => ({
    label: item.label || item.fileName || `Document ${idx + 1}`,
    fileName: item.fileName || `document-${idx + 1}.pdf`,
    mimeType: item.mimeType || 'application/pdf',
    absUrl:
      item.fileUrl && !item.fileUrl.startsWith('http')
        ? `${origin}${item.fileUrl}`
        : item.fileUrl || '',
  }));

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      const fetched = await Promise.all(
        normalized.map(async (it) => {
          if (!it.absUrl) return null;
          const res = await fetch(it.absUrl);
          if (!res.ok) return null;
          const blob = await res.blob();
          return new File([blob], it.fileName, { type: blob.type || it.mimeType });
        })
      );
      const files = fetched.filter(Boolean);
      if (files.length > 0 && navigator.canShare({ files })) {
        await navigator.share({ title, text, files });
        return { shared: true, method: 'native-packet', count: files.length };
      }
    } catch (err) {
      if (err?.name === 'AbortError') return { shared: false, cancelled: true };
    }
  }

  const summaryBody = [
    text,
    ...normalized.map((it, i) => `${i + 1}. ${it.label}: ${it.absUrl}`),
  ].join('\n');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(summaryBody).catch(() => {});
    onCopiedFallback?.(normalized.length);
  }

  const digits = String(recipientMobile || '').replace(/[^\d]/g, '').slice(-10);
  const waUrl =
    digits.length === 10
      ? `https://wa.me/91${digits}?text=${encodeURIComponent(summaryBody)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(summaryBody)}`;

  if (typeof window !== 'undefined') {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    return { shared: true, method: 'whatsapp-packet', count: normalized.length };
  }

  return { shared: false };
}
