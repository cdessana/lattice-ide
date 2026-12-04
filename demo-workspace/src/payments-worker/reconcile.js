/**
 * Payments Worker — Asynchronous Settlement Reconciler
 * Component: payments-worker (Worker)
 */

export function reconcilePendingOrders(store, settlementBatch = []) {
  const posted = store.list();
  const settledIds = new Set(settlementBatch.map((tx) => tx.orderId));

  const matched = [];
  const unmatched = [];

  for (const entry of posted) {
    if (settledIds.has(entry.orderId)) {
      matched.push({
        orderId: entry.orderId,
        amountCents: entry.amountCents,
        reconciled: true,
      });
    } else {
      unmatched.push(entry.orderId);
    }
  }

  const settledCents = matched.reduce((acc, item) => acc + item.amountCents, 0);

  return {
    matchedCount: matched.length,
    unmatchedIds: unmatched,
    settledCents,
    balanced: settledCents === store.totalPostedCents() && unmatched.length === 0,
  };
}
