import { toDecimal } from './math';

export async function checkSufficientBalance(tx, accountId, requiredAmount, excludeTransactionId = null) {
  if (!accountId) return true;

  // 1. Fetch and row-lock the account to prevent concurrent double-spend race conditions
  let account;
  try {
    const lockedRows = await tx.$queryRaw`
      SELECT id, name, type, "openingBalance" 
      FROM "Account" 
      WHERE id = ${accountId} 
      FOR UPDATE
    `;
    account = lockedRows && lockedRows[0];
  } catch {
    account = await tx.account.findUnique({ where: { id: accountId } });
  }
  
  // 2. We only strictly enforce this for physical money accounts (CASH and BANK)
  if (!account || (account.type !== 'CASH' && account.type !== 'BANK')) {
    return true;
  }

  const amountToDeduct = toDecimal(requiredAmount || 0);
  if (amountToDeduct.isNegative()) {
    throw new Error('Invalid transaction amount: Amount cannot be negative.');
  }
  if (amountToDeduct.isZero()) {
    return true;
  }

  // 3. Build the query to calculate the current balance
  const whereClause = { accountId: accountId };
  if (excludeTransactionId) {
    whereClause.id = { not: excludeTransactionId };
  }

  const aggregates = await tx.transaction.groupBy({
    by: ['type'],
    where: whereClause,
    _sum: { amount: true }
  });

  let totalCredit = toDecimal(0);
  let totalDebit = toDecimal(0);
  
  aggregates.forEach(agg => {
    if (agg.type === 'CREDIT') totalCredit = totalCredit.plus(toDecimal(agg._sum.amount || 0));
    if (agg.type === 'DEBIT') totalDebit = totalDebit.plus(toDecimal(agg._sum.amount || 0));
  });

  // Opening balance counts exactly once. Only the exact 'Opening Balance'
  // transaction created with the account represents account.openingBalance;
  // a later capital injection is separate capital (already in aggregates).
  const openingTxCount = await tx.transaction.count({
    where: {
      accountId: accountId,
      category: 'CAPITAL_INJECTION',
      description: 'Opening Balance',
      ...(excludeTransactionId ? { id: { not: excludeTransactionId } } : {})
    }
  });

  let opening = toDecimal(0);
  if (openingTxCount === 0 && account.openingBalance) {
    opening = toDecimal(account.openingBalance);
  }

  const currentBalance = opening.plus(totalCredit).minus(totalDebit);

  // 4. Validate if there's enough money (with 0.01 tolerance for minor float rounding)
  if (currentBalance.plus(0.01).lessThan(amountToDeduct)) {
    throw new Error(`Insufficient funds in ${account.name}. Available Balance: ₹${currentBalance.toNumber().toLocaleString('en-IN')}`);
  }

  return true;
}
