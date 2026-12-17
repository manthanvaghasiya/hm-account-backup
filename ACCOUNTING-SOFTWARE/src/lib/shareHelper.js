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
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    if (onCopiedFallback) onCopiedFallback();
    return true;
  }

  return false;
}
