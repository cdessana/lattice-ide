/**
 * Checkout UI — Cart & Order Submission Builder
 * Component: checkout-ui (UI)
 */

export function calculateCartTotal(items) {
  return items.reduce((sum, item) => {
    const qty = item.quantity ?? 1;
    return sum + Math.round(item.unitPriceCents * qty);
  }, 0);
}

/**
 * Builds the submitOrder payload dispatched to Orders Ledger.
 * NOTE: Currently emits floating-point `totalAmount` (e.g. 19.99)
 * after a quick UI refactor — drifting from Orders Ledger's `amountCents`.
 */
export function buildOrderPayload({ orderId, customerId, items, currency = 'USD' }) {
  const totalCents = calculateCartTotal(items);
  const totalAmount = Number((totalCents / 100).toFixed(2));

  return {
    orderId,
    customerId,
    currency,
    totalAmount,
    itemCount: items.reduce((acc, item) => acc + (item.quantity ?? 1), 0),
    createdAt: new Date().toISOString(),
  };
}
