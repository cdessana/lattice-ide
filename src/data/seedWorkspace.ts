import type { LatticeGraph } from '../types/lattice';

export const SEED_FILES: Record<string, string> = {
  'src/checkout-ui/cart.js': `/**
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
 * NOTE: Currently emits floating-point \`totalAmount\` (e.g. 19.99)
 * after a quick UI refactor — drifting from Orders Ledger's \`amountCents\`.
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
`,
  'src/orders-ledger/ledger.js': `/**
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
      \`Contract drift on submitOrder: expected integer "amountCents", received float "totalAmount" (\${payload.totalAmount})\`,
      { expected: 'amountCents: integer', received: \`totalAmount: \${typeof payload.totalAmount}\` }
    );
  }
  if (!Number.isInteger(payload.amountCents) || payload.amountCents <= 0) {
    throw new ContractDriftError(
      \`Invalid amountCents: expected positive integer, received \${String(payload.amountCents)}\`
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
`,
  'src/ledger-store/repository.js': `/**
 * Ledger Store — Immutable Append-Only Repository
 * Component: ledger-store (Data)
 */

export function createLedgerStore(initialEntries = []) {
  const entries = new Map();
  for (const item of initialEntries) {
    entries.set(item.orderId, Object.freeze({ ...item }));
  }

  return {
    append(entry) {
      if (entries.has(entry.orderId)) {
        return entries.get(entry.orderId);
      }
      const frozen = Object.freeze({ ...entry });
      entries.set(entry.orderId, frozen);
      return frozen;
    },

    findById(orderId) {
      return entries.get(orderId) ?? null;
    },

    list() {
      return Array.from(entries.values());
    },

    totalPostedCents() {
      return Array.from(entries.values()).reduce(
        (sum, entry) => sum + entry.amountCents,
        0
      );
    },
  };
}
`,
  'src/payments-worker/reconcile.js': `/**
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
`,
  'tests/contracts.test.js': `import test from 'node:test';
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
`,
};

export const GATE_PATCHES: Record<string, Record<string, string>> = {
  'opt-canonical-cents': {
    'src/checkout-ui/cart.js': `/**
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
 * Emits canonical integer \`amountCents\` matching Orders Ledger invariant.
 */
export function buildOrderPayload({ orderId, customerId, items, currency = 'USD' }) {
  const amountCents = calculateCartTotal(items);

  return {
    orderId,
    customerId,
    currency,
    amountCents,
    itemCount: items.reduce((acc, item) => acc + (item.quantity ?? 1), 0),
    createdAt: new Date().toISOString(),
  };
}
`,
  },
  'opt-boundary-adapter': {
    'src/orders-ledger/ledger.js': `/**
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

export function normalizeOrderPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return payload;
  }
  if (!('amountCents' in payload) && typeof payload.totalAmount === 'number') {
    return {
      ...payload,
      amountCents: Math.round(payload.totalAmount * 100),
    };
  }
  return payload;
}

export function validateOrderPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new ContractDriftError('Order payload must be a JSON object');
  }
  if (!payload.orderId || typeof payload.orderId !== 'string') {
    throw new ContractDriftError('Missing required string field: orderId');
  }
  if (!Number.isInteger(payload.amountCents) || payload.amountCents <= 0) {
    throw new ContractDriftError(
      \`Invalid amountCents: expected positive integer, received \${String(payload.amountCents)}\`
    );
  }
  return true;
}

export function recordOrder(rawPayload, store) {
  const payload = normalizeOrderPayload(rawPayload);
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
`,
  },
};

export function createSeedGraph(): LatticeGraph {
  return {
    version: '1.0.0',
    workspaceName: 'acme-commerce-demo',
    components: [
      {
        id: 'checkout-ui',
        title: 'Checkout UI',
        kind: 'UI',
        summary: 'Interactive cart calculator and order submission client.',
        position: { x: 60, y: 120 },
        files: ['src/checkout-ui/cart.js'],
        intent:
          'Compute cart totals deterministically in minor currency units and dispatch an order submission payload to Orders Ledger with zero client-side rounding loss.',
        invariants: [
          {
            id: 'inv-cart-1',
            text: 'Line item subtotals are accumulated in integer cents before submission.',
            status: 'verified',
          },
          {
            id: 'inv-cart-2',
            text: 'submitOrder payload emits integer amountCents matching Orders Ledger contract.',
            status: 'violated',
          },
        ],
        status: 'drift',
      },
      {
        id: 'orders-ledger',
        title: 'Orders Ledger',
        kind: 'Service',
        summary: 'Canonical double-entry order validation and ledger posting service.',
        position: { x: 430, y: 105 },
        files: ['src/orders-ledger/ledger.js', 'tests/contracts.test.js'],
        intent:
          'Validate all inbound order payloads strictly against integer minor-unit monetary invariants and persist immutable POSTED entries into Ledger Store.',
        invariants: [
          {
            id: 'inv-ledger-1',
            text: 'Reject any payload containing floating-point currency amounts.',
            status: 'verified',
          },
          {
            id: 'inv-ledger-2',
            text: 'Every accepted order records an integer amountCents > 0.',
            status: 'verified',
          },
        ],
        status: 'drift',
      },
      {
        id: 'ledger-store',
        title: 'Ledger Store',
        kind: 'Data',
        summary: 'Immutable append-only order repository with idempotency keys.',
        position: { x: 810, y: 30 },
        files: ['src/ledger-store/repository.js'],
        intent:
          'Guarantee append-only immutability and idempotent writes keyed by orderId so duplicate retries never double-charge a customer.',
        invariants: [
          {
            id: 'inv-store-1',
            text: 'Duplicate orderId appends return the original frozen entry.',
            status: 'verified',
          },
          {
            id: 'inv-store-2',
            text: 'Stored entries are deeply frozen and cannot be mutated in place.',
            status: 'verified',
          },
        ],
        status: 'healthy',
      },
      {
        id: 'payments-worker',
        title: 'Payments Worker',
        kind: 'Worker',
        summary: 'Async settlement batch reconciler verifying ledger parity.',
        position: { x: 810, y: 275 },
        files: ['src/payments-worker/reconcile.js'],
        intent:
          'Reconcile posted ledger entries against PSP settlement batches using exact integer arithmetic and flag any cent-level imbalance.',
        invariants: [
          {
            id: 'inv-worker-1',
            text: 'Reconciliation sum(settledCents) must equal Ledger Store totalPostedCents.',
            status: 'verified',
          },
        ],
        status: 'healthy',
      },
    ],
    contracts: [
      {
        id: 'edge-submit-order',
        source: 'checkout-ui',
        target: 'orders-ledger',
        name: 'submitOrder',
        protocol: 'REST · POST /orders',
        status: 'drift',
        schema: '{ orderId: string, customerId: string, currency: "USD", amountCents: integer }',
        driftDetail:
          'Checkout UI emits float `totalAmount` (19.99), while Orders Ledger strictly enforces integer `amountCents` (1999).',
      },
      {
        id: 'edge-append-entry',
        source: 'orders-ledger',
        target: 'ledger-store',
        name: 'appendEntry',
        protocol: 'Repository · Sync',
        status: 'verified',
        schema: '{ orderId: string, amountCents: integer, status: "POSTED" }',
      },
      {
        id: 'edge-reconcile-batch',
        source: 'orders-ledger',
        target: 'payments-worker',
        name: 'reconcileBatch',
        protocol: 'Queue · Async',
        status: 'verified',
        schema: '{ orderId: string, amountCents: integer }[]',
      },
    ],
    stickies: [
      {
        id: 'sticky-1',
        text: 'Q4 Audit Note: All monetary fields across UI → Ledger → Worker must stay in integer cents to prevent IEEE-754 drift.',
        position: { x: 65, y: 375 },
        tone: 'butter',
      },
      {
        id: 'sticky-2',
        text: 'Try approving the pending Decision Gate in Mission Control → to auto-patch cart.js, clear the drift edge, and pass node --test.',
        position: { x: 430, y: 375 },
        tone: 'sage',
      },
    ],
    agents: [
      {
        id: 'agent-sentinel',
        name: 'Contract Sentinel',
        role: 'Cross-Service Schema Guard',
        status: 'waiting_gate',
        targetNodeId: 'checkout-ui',
        accent: '#D1492B',
        blastRadius: ['checkout-ui', 'orders-ledger', 'src/checkout-ui/cart.js'],
        steps: [
          { id: 's1', label: 'Scan submitOrder producer & consumer AST', status: 'done' },
          { id: 's2', label: 'Detect float totalAmount vs integer amountCents drift', status: 'done' },
          { id: 's3', label: 'Await human Decision Gate approval', status: 'active' },
          { id: 's4', label: 'Rewrite cart.js & run node --test suite', status: 'pending' },
        ],
        logs: [
          '[18:10:04] Indexed 4 components and 3 typed contracts from .lattice/graph.json',
          '[18:10:06] Found schema violation on edge submitOrder (checkout-ui → orders-ledger)',
          '[18:10:07] Repro confirmed in tests/contracts.test.js: ContractDriftError (expected integer amountCents)',
          '[18:10:08] Raised Decision Gate #1 with minimal patch proposal',
        ],
      },
      {
        id: 'agent-verifier',
        name: 'Ledger Verifier',
        role: 'Invariant & Test Runner',
        status: 'active',
        targetNodeId: 'orders-ledger',
        accent: '#2F6F56',
        blastRadius: ['orders-ledger', 'ledger-store', 'tests/contracts.test.js'],
        steps: [
          { id: 'v1', label: 'Verify append-only idempotency invariant', status: 'done' },
          { id: 'v2', label: 'Verify integer cents guard in validateOrderPayload', status: 'done' },
          { id: 'v3', label: 'Watch workspace for contract patch', status: 'active' },
        ],
        logs: [
          '[18:10:02] Verified Ledger Store idempotency invariant (1/1 passed)',
          '[18:10:03] Verified Orders Ledger strict integer guard (1/1 passed)',
          '[18:10:09] Standing by on live file stream for checkout-ui patch',
        ],
      },
      {
        id: 'agent-architect',
        name: 'Settlement Planner',
        role: 'Worker Reconciliation Agent',
        status: 'paused',
        targetNodeId: 'payments-worker',
        accent: '#2E5E8C',
        blastRadius: ['payments-worker', 'src/payments-worker/reconcile.js'],
        steps: [
          { id: 'p1', label: 'Audit reconcilePendingOrders integer parity', status: 'done' },
          { id: 'p2', label: 'Draft multi-currency settlement extension', status: 'pending' },
        ],
        logs: [
          '[18:09:41] Confirmed zero rounding drift across sample settlement batches',
          '[18:09:48] Paused by workspace policy until submitOrder drift is resolved',
        ],
      },
    ],
    decisionGates: [
      {
        id: 'gate-money-drift',
        title: 'Cross-Service Money Representation Drift',
        severity: 'high',
        status: 'pending',
        contractId: 'edge-submit-order',
        sourceNodeId: 'checkout-ui',
        targetNodeId: 'orders-ledger',
        summary:
          'Checkout UI was refactored to emit floating-point totalAmount (e.g. 19.99), violating Orders Ledger strict integer amountCents (e.g. 1999) invariant.',
        conflictLeft: {
          component: 'Checkout UI',
          file: 'src/checkout-ui/cart.js',
          snippet: 'totalAmount: Number((totalCents / 100).toFixed(2)) // float 19.99',
        },
        conflictRight: {
          component: 'Orders Ledger',
          file: 'src/orders-ledger/ledger.js',
          snippet: 'Number.isInteger(payload.amountCents) // int 1999',
        },
        recommendedOptionId: 'opt-canonical-cents',
        options: [
          {
            id: 'opt-canonical-cents',
            label: 'Standardize on integer amountCents in Checkout UI (Recommended)',
            description:
              'Rewrite buildOrderPayload in src/checkout-ui/cart.js to emit amountCents: totalCents directly, eliminating float conversion at the source.',
            impactedFiles: ['src/checkout-ui/cart.js'],
          },
          {
            id: 'opt-boundary-adapter',
            label: 'Add float-to-cents normalization adapter in Orders Ledger',
            description:
              'Accept legacy float totalAmount in src/orders-ledger/ledger.js and coerce Math.round(totalAmount * 100) into amountCents.',
            impactedFiles: ['src/orders-ledger/ledger.js'],
          },
        ],
      },
    ],
  };
}
