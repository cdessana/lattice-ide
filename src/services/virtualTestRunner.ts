import type { ContractTraceEvent, TestCaseResult, TestRunResult } from '../types/lattice';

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

interface LoadedWorkspaceModules {
  cartMod: {
    buildOrderPayload?: (args: {
      orderId: string;
      customerId: string;
      items: Array<{ sku: string; unitPriceCents: number; quantity?: number }>;
      currency?: string;
    }) => Record<string, unknown>;
  };
  ledgerMod: {
    recordOrder?: (payload: Record<string, unknown>, store: unknown) => Record<string, unknown>;
  };
  repoMod: {
    createLedgerStore?: (initial?: Array<Record<string, unknown>>) => {
      append: (entry: Record<string, unknown>) => Record<string, unknown>;
      list: () => Array<Record<string, unknown>>;
      totalPostedCents: () => number;
    };
  };
  workerMod: {
    reconcilePendingOrders?: (
      store: unknown,
      batch: Array<{ orderId: string }>
    ) => { matchedCount: number; settledCents: number; balanced: boolean };
  };
}

function loadModules(files: Record<string, string>): LoadedWorkspaceModules {
  return {
    cartMod: evaluateModule(files['src/checkout-ui/cart.js'] ?? '', [
      'calculateCartTotal',
      'buildOrderPayload',
    ]),
    ledgerMod: evaluateModule(files['src/orders-ledger/ledger.js'] ?? '', [
      'ContractDriftError',
      'normalizeOrderPayload',
      'validateOrderPayload',
      'recordOrder',
    ]),
    repoMod: evaluateModule(files['src/ledger-store/repository.js'] ?? '', [
      'createLedgerStore',
    ]),
    workerMod: evaluateModule(files['src/payments-worker/reconcile.js'] ?? '', [
      'reconcilePendingOrders',
    ]),
  };
}

/**
 * Executes a live end-to-end order submission pipeline from Checkout UI ->
 * Orders Ledger -> Ledger Store -> Payments Worker and returns structured
 * ContractTraceEvent[] to animate along the spatial canvas edges.
 */
export function runLiveCheckoutTrace(
  files: Record<string, string>,
  items: Array<{ sku: string; unitPriceCents: number; quantity: number }>
): { ok: boolean; traces: ContractTraceEvent[]; summary: string } {
  const traces: ContractTraceEvent[] = [];
  const orderId = `ord_live_${Math.floor(1000 + Math.random() * 9000)}`;

  try {
    const { cartMod, ledgerMod, repoMod, workerMod } = loadModules(files);
    if (
      !cartMod.buildOrderPayload ||
      !ledgerMod.recordOrder ||
      !repoMod.createLedgerStore ||
      !workerMod.reconcilePendingOrders
    ) {
      throw new Error('One or more workspace exports are missing');
    }

    const store = repoMod.createLedgerStore();
    const start1 = performance.now();
    const payload = cartMod.buildOrderPayload({
      orderId,
      customerId: 'cus_preview',
      items,
      currency: 'USD',
    });

    try {
      const entry = ledgerMod.recordOrder(payload, store);
      traces.push({
        id: `tr-${Date.now()}-1`,
        contractId: 'edge-submit-order',
        sequence: 1,
        durationMs: Number(Math.max(1.2, performance.now() - start1).toFixed(2)),
        payload,
        expectedSchema: '{ orderId: string, customerId: string, currency: "USD", amountCents: integer }',
        status: 'ok',
      });

      traces.push({
        id: `tr-${Date.now()}-2`,
        contractId: 'edge-append-entry',
        sequence: 2,
        durationMs: 1.4,
        payload: entry,
        expectedSchema: '{ orderId: string, amountCents: integer, status: "POSTED" }',
        status: 'ok',
      });

      const report = workerMod.reconcilePendingOrders(store, [{ orderId }]);
      traces.push({
        id: `tr-${Date.now()}-3`,
        contractId: 'edge-reconcile-batch',
        sequence: 3,
        durationMs: 1.8,
        payload: {
          orderId,
          settledCents: report.settledCents,
          balanced: report.balanced,
        },
        expectedSchema: '{ orderId: string, amountCents: integer }[]',
        status: report.balanced ? 'ok' : 'error',
        errorMessage: report.balanced ? undefined : 'Settlement ledger imbalance detected',
      });

      return {
        ok: report.balanced,
        traces,
        summary: `Order ${orderId} posted & reconciled (${report.settledCents}¢) across 3 contracts`,
      };
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      traces.push({
        id: `tr-${Date.now()}-1`,
        contractId: 'edge-submit-order',
        sequence: 1,
        durationMs: Number(Math.max(1.5, performance.now() - start1).toFixed(2)),
        payload,
        expectedSchema: '{ orderId: string, customerId: string, currency: "USD", amountCents: integer }',
        status: 'error',
        errorMessage: errorObj.message,
      });
      return {
        ok: false,
        traces,
        summary: `Halted on submitOrder: ${errorObj.message}`,
      };
    }
  } catch (err) {
    const errorObj = err instanceof Error ? err : new Error(String(err));
    return {
      ok: false,
      traces: [
        {
          id: `tr-${Date.now()}-err`,
          contractId: 'edge-submit-order',
          sequence: 1,
          durationMs: 1.0,
          payload: { error: errorObj.message },
          status: 'error',
          errorMessage: errorObj.message,
        },
      ],
      summary: errorObj.message,
    };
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

  let loaded: LoadedWorkspaceModules | null = null;
  let loadError: Error | null = null;
  try {
    loaded = loadModules(files);
  } catch (err) {
    loadError = err instanceof Error ? err : new Error(String(err));
  }

  runCase(1, 'Ledger Store: enforces append-only idempotency per orderId', () => {
    if (loadError || !loaded) throw loadError ?? new Error('Failed to load modules');
    if (!loaded.repoMod.createLedgerStore) throw new Error('Missing export createLedgerStore');
    const store = loaded.repoMod.createLedgerStore();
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
    if (loadError || !loaded) throw loadError ?? new Error('Failed to load modules');
    if (!loaded.repoMod.createLedgerStore || !loaded.ledgerMod.recordOrder) {
      throw new Error('Missing exports from repository or ledger');
    }
    const store = loaded.repoMod.createLedgerStore();
    const entry = loaded.ledgerMod.recordOrder(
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
    if (loadError || !loaded) throw loadError ?? new Error('Failed to load modules');
    if (!loaded.repoMod.createLedgerStore || !loaded.cartMod.buildOrderPayload || !loaded.ledgerMod.recordOrder) {
      throw new Error('Missing exports from cart, ledger, or repository');
    }
    const store = loaded.repoMod.createLedgerStore();
    const payload = loaded.cartMod.buildOrderPayload({
      orderId: 'ord_1003',
      customerId: 'cus_03',
      items: [
        { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
        { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
      ],
    });
    const entry = loaded.ledgerMod.recordOrder(payload, store);
    assertEqual(entry.amountCents, 1999, 'amountCents');
    assertEqual(store.totalPostedCents(), 1999, 'totalPostedCents');
  });

  runCase(4, 'Payments Worker: reconciles posted orders without rounding drift', () => {
    if (loadError || !loaded) throw loadError ?? new Error('Failed to load modules');
    if (!loaded.repoMod.createLedgerStore || !loaded.workerMod.reconcilePendingOrders) {
      throw new Error('Missing exports from repository or payments-worker');
    }
    const store = loaded.repoMod.createLedgerStore([
      { orderId: 'ord_2001', amountCents: 1999, currency: 'USD', status: 'POSTED' },
      { orderId: 'ord_2002', amountCents: 3001, currency: 'USD', status: 'POSTED' },
    ]);
    const report = loaded.workerMod.reconcilePendingOrders(store, [
      { orderId: 'ord_2001' },
      { orderId: 'ord_2002' },
    ]);
    assertEqual(report.matchedCount, 2, 'matchedCount');
    assertEqual(report.settledCents, 5000, 'settledCents');
    assertEqual(report.balanced, true, 'balanced');
  });

  const liveTrace = runLiveCheckoutTrace(files, [
    { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
    { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
  ]);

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
    traces: liveTrace.traces,
    ranAt: new Date().toISOString(),
    runner: 'virtual-tap-runner',
  };
}
