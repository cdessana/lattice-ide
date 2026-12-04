/**
 * Orders Ledger — Canonical Financial Entry Service
 * Component: orders-ledger (Service)
 */

export class ContractDriftError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'ContractDriftError';
    this.details = details;
  }
}

export function validateOrderPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new ContractDriftError('Order payload must be a JSON object');
  }
  if (!payload.orderId || typeof payload.orderId !== 'string') {
    throw new ContractDriftError('Missing required string field: orderId');
  }
  if ('totalAmount' in payload && !('amountCents' in payload)) {
    throw new ContractDriftError(
      `Contract drift on submitOrder: expected integer "amountCents", received float "totalAmount" (${payload.totalAmount})`,
      { expected: 'amountCents: integer', received: `totalAmount: ${typeof payload.totalAmount}` }
    );
  }
  if (!Number.isInteger(payload.amountCents) || payload.amountCents <= 0) {
    throw new ContractDriftError(
      `Invalid amountCents: expected positive integer, received ${String(payload.amountCents)}`
    );
  }
  return true;
}

export function recordOrder(payload, store) {
  validateOrderPayload(payload);

  const entry = {
    orderId: payload.orderId,
    customerId: payload.customerId,
    currency: payload.currency ?? 'USD',
    amountCents: payload.amountCents,
    status: 'POSTED',
    recordedAt: new Date().toISOString(),
  };

  return store.append(entry);
}
