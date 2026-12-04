import test from 'node:test';
import assert from 'node:assert/strict';

import { buildOrderPayload } from '../src/checkout-ui/cart.js';
import { recordOrder } from '../src/orders-ledger/ledger.js';
import { createLedgerStore } from '../src/ledger-store/repository.js';
import { reconcilePendingOrders } from '../src/payments-worker/reconcile.js';

test('Ledger Store: enforces append-only idempotency per orderId', () => {
  const store = createLedgerStore();
  const first = store.append({
    orderId: 'ord_1001',
    customerId: 'cus_01',
    currency: 'USD',
    amountCents: 2450,
    status: 'POSTED',
  });
  const duplicate = store.append({
    orderId: 'ord_1001',
    customerId: 'cus_01',
    currency: 'USD',
    amountCents: 9999,
    status: 'POSTED',
  });

  assert.equal(duplicate.amountCents, 2450);
  assert.equal(first.orderId, duplicate.orderId);
  assert.equal(store.list().length, 1);
});

test('Orders Ledger: accepts canonical integer amountCents payload', () => {
  const store = createLedgerStore();
  const entry = recordOrder(
    {
      orderId: 'ord_1002',
      customerId: 'cus_02',
      currency: 'USD',
      amountCents: 4999,
    },
    store
  );

  assert.equal(entry.amountCents, 4999);
  assert.equal(entry.status, 'POSTED');
});

test('Contract submitOrder: Checkout UI payload conforms to Orders Ledger schema', () => {
  const store = createLedgerStore();
  const payload = buildOrderPayload({
    orderId: 'ord_1003',
    customerId: 'cus_03',
    items: [
      { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
      { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
    ],
  });

  const entry = recordOrder(payload, store);
  assert.equal(entry.amountCents, 1999);
  assert.equal(store.totalPostedCents(), 1999);
});

test('Payments Worker: reconciles posted orders without rounding drift', () => {
  const store = createLedgerStore([
    { orderId: 'ord_2001', amountCents: 1999, currency: 'USD', status: 'POSTED' },
    { orderId: 'ord_2002', amountCents: 3001, currency: 'USD', status: 'POSTED' },
  ]);

  const report = reconcilePendingOrders(store, [
    { orderId: 'ord_2001' },
    { orderId: 'ord_2002' },
  ]);

  assert.equal(report.matchedCount, 2);
  assert.equal(report.settledCents, 5000);
  assert.equal(report.balanced, true);
});
