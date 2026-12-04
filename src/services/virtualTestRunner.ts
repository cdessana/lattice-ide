import type { TestCaseResult, TestRunResult } from '../types/lattice';

function evaluateModule<T extends Record<string, unknown>>(
  source: string,
  exportedNames: string[]
): T {
  const transformed = source
    .replace(/\bexport\s+default\s+/g, 'const __default = ')
    .replace(/\bexport\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/g, '');

  const returnObj = exportedNames
    .map((name) => `${name}: typeof ${name} !== 'undefined' ? ${name} : undefined`)
    .join(', ');

  const factory = new Function(`"use strict";\n${transformed}\nreturn { ${returnObj} };`);
  return factory() as T;
}

function assertEqual(actual: unknown, expected: unknown, label?: string) {
  if (actual !== expected) {
    throw new Error(
      `${label ? `${label}: ` : ''}Expected values to be strictly equal: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`
    );
  }
}

export function runVirtualWorkspaceTests(files: Record<string, string>): TestRunResult {
  const suiteStart = performance.now();
  const cases: TestCaseResult[] = [];
  const tapLines: string[] = ['TAP version 13'];

  const runCase = (index: number, name: string, fn: () => void) => {
    const start = performance.now();
    tapLines.push(`# Subtest: ${name}`);
    try {
      fn();
      const durationMs = Number(Math.max(0.2, performance.now() - start).toFixed(2));
      cases.push({ index, name, ok: true, durationMs });
      tapLines.push(`ok ${index} - ${name}`);
      tapLines.push('  ---');
      tapLines.push(`  duration_ms: ${durationMs}`);
      tapLines.push("  type: 'test'");
      tapLines.push('  ...');
    } catch (err) {
      const durationMs = Number(Math.max(0.4, performance.now() - start).toFixed(2));
      const errorObj = err instanceof Error ? err : new Error(String(err));
      cases.push({
        index,
        name,
        ok: false,
        durationMs,
        error: errorObj.message,
      });
      tapLines.push(`not ok ${index} - ${name}`);
      tapLines.push('  ---');
      tapLines.push(`  duration_ms: ${durationMs}`);
      tapLines.push("  type: 'test'");
      tapLines.push("  failureType: 'testCodeFailure'");
      tapLines.push(`  error: '${errorObj.message.replace(/'/g, "\\'")}'`);
      tapLines.push("  code: 'ERR_TEST_FAILURE'");
      tapLines.push(`  name: '${errorObj.name}'`);
      tapLines.push('  ...');
    }
  };

  let cartMod: {
    buildOrderPayload?: (args: {
      orderId: string;
      customerId: string;
      items: Array<{ sku: string; unitPriceCents: number; quantity?: number }>;
      currency?: string;
    }) => Record<string, unknown>;
  } = {};

  let ledgerMod: {
    recordOrder?: (payload: Record<string, unknown>, store: unknown) => Record<string, unknown>;
  } = {};

  let repoMod: {
    createLedgerStore?: (initial?: Array<Record<string, unknown>>) => {
      append: (entry: Record<string, unknown>) => Record<string, unknown>;
      list: () => Array<Record<string, unknown>>;
      totalPostedCents: () => number;
    };
  } = {};

  let workerMod: {
    reconcilePendingOrders?: (
      store: unknown,
      batch: Array<{ orderId: string }>
    ) => { matchedCount: number; settledCents: number; balanced: boolean };
  } = {};

  let loadError: Error | null = null;
  try {
    cartMod = evaluateModule(files['src/checkout-ui/cart.js'] ?? '', [
      'calculateCartTotal',
      'buildOrderPayload',
    ]);
    ledgerMod = evaluateModule(files['src/orders-ledger/ledger.js'] ?? '', [
      'ContractDriftError',
      'normalizeOrderPayload',
      'validateOrderPayload',
      'recordOrder',
    ]);
    repoMod = evaluateModule(files['src/ledger-store/repository.js'] ?? '', [
      'createLedgerStore',
    ]);
    workerMod = evaluateModule(files['src/payments-worker/reconcile.js'] ?? '', [
      'reconcilePendingOrders',
    ]);
  } catch (err) {
    loadError = err instanceof Error ? err : new Error(String(err));
  }

  runCase(1, 'Ledger Store: enforces append-only idempotency per orderId', () => {
    if (loadError) throw loadError;
    if (!repoMod.createLedgerStore) throw new Error('Missing export createLedgerStore');
    const store = repoMod.createLedgerStore();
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
    assertEqual(duplicate.amountCents, 2450, 'idempotent amountCents');
    assertEqual(first.orderId, duplicate.orderId, 'orderId');
    assertEqual(store.list().length, 1, 'store length');
  });

  runCase(2, 'Orders Ledger: accepts canonical integer amountCents payload', () => {
    if (loadError) throw loadError;
    if (!repoMod.createLedgerStore || !ledgerMod.recordOrder) {
      throw new Error('Missing exports from repository or ledger');
    }
    const store = repoMod.createLedgerStore();
    const entry = ledgerMod.recordOrder(
      {
        orderId: 'ord_1002',
        customerId: 'cus_02',
        currency: 'USD',
        amountCents: 4999,
      },
      store
    );
    assertEqual(entry.amountCents, 4999, 'amountCents');
    assertEqual(entry.status, 'POSTED', 'status');
  });

  runCase(3, 'Contract submitOrder: Checkout UI payload conforms to Orders Ledger schema', () => {
    if (loadError) throw loadError;
    if (!repoMod.createLedgerStore || !cartMod.buildOrderPayload || !ledgerMod.recordOrder) {
      throw new Error('Missing exports from cart, ledger, or repository');
    }
    const store = repoMod.createLedgerStore();
    const payload = cartMod.buildOrderPayload({
      orderId: 'ord_1003',
      customerId: 'cus_03',
      items: [
        { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
        { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
      ],
    });
    const entry = ledgerMod.recordOrder(payload, store);
    assertEqual(entry.amountCents, 1999, 'amountCents');
    assertEqual(store.totalPostedCents(), 1999, 'totalPostedCents');
  });

  runCase(4, 'Payments Worker: reconciles posted orders without rounding drift', () => {
    if (loadError) throw loadError;
    if (!repoMod.createLedgerStore || !workerMod.reconcilePendingOrders) {
      throw new Error('Missing exports from repository or payments-worker');
    }
    const store = repoMod.createLedgerStore([
      { orderId: 'ord_2001', amountCents: 1999, currency: 'USD', status: 'POSTED' },
      { orderId: 'ord_2002', amountCents: 3001, currency: 'USD', status: 'POSTED' },
    ]);
    const report = workerMod.reconcilePendingOrders(store, [
      { orderId: 'ord_2001' },
      { orderId: 'ord_2002' },
    ]);
    assertEqual(report.matchedCount, 2, 'matchedCount');
    assertEqual(report.settledCents, 5000, 'settledCents');
    assertEqual(report.balanced, true, 'balanced');
  });

  const passed = cases.filter((c) => c.ok).length;
  const failed = cases.filter((c) => !c.ok).length;
  const durationMs = Number(Math.max(4.5, performance.now() - suiteStart).toFixed(2));

  tapLines.push(`1..${cases.length}`);
  tapLines.push(`# tests ${cases.length}`);
  tapLines.push('# suites 0');
  tapLines.push(`# pass ${passed}`);
  tapLines.push(`# fail ${failed}`);
  tapLines.push('# cancelled 0');
  tapLines.push('# skipped 0');
  tapLines.push('# todo 0');
  tapLines.push(`# duration_ms ${durationMs}`);

  return {
    ok: failed === 0,
    passed,
    failed,
    total: cases.length,
    durationMs,
    tapOutput: tapLines.join('\n'),
    cases,
    ranAt: new Date().toISOString(),
    runner: 'virtual-tap-runner',
  };
}
