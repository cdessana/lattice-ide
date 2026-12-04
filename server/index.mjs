import cors from 'cors';
import chokidar from 'chokidar';
import express from 'express';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const WORKSPACE_DIR = path.join(ROOT_DIR, 'demo-workspace');
const GRAPH_PATH = path.join(WORKSPACE_DIR, '.lattice', 'graph.json');
const PORT = Number(process.env.LATTICE_PORT || 4310);

const TRACKED_FILES = [
  'src/checkout-ui/cart.js',
  'src/orders-ledger/ledger.js',
  'src/ledger-store/repository.js',
  'src/payments-worker/reconcile.js',
  'tests/contracts.test.js',
];

const baselineFiles = {};
let initialGraphSnapshot = null;
let lastTestRun = null;

async function readWorkspaceFiles() {
  const result = {};
  const walk = async (dir, prefix = '') => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.lattice' || entry.name === 'package.json') {
        continue;
      }
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else if (entry.name.endsWith('.js') || entry.name.endsWith('.ts') || entry.name.endsWith('.json') || entry.name.endsWith('.md')) {
        result[rel] = await fs.readFile(full, 'utf8');
      }
    }
  };
  await walk(WORKSPACE_DIR);
  return result;
}

async function readGraph() {
  const raw = await fs.readFile(GRAPH_PATH, 'utf8');
  return JSON.parse(raw);
}

async function writeGraph(graph) {
  await fs.mkdir(path.dirname(GRAPH_PATH), { recursive: true });
  await fs.writeFile(GRAPH_PATH, `${JSON.stringify(graph, null, 2)}\n`, 'utf8');
}

function safeResolveWorkspacePath(relPath) {
  const cleaned = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(WORKSPACE_DIR, cleaned);
  if (!resolved.startsWith(WORKSPACE_DIR + path.sep)) {
    throw new Error('Path traversal rejected');
  }
  return resolved;
}

function parseTapOutput(tapText, durationMs, ok) {
  const lines = tapText.split('\n');
  const cases = [];
  let currentCase = null;

  for (const line of lines) {
    const match = line.match(/^(ok|not ok)\s+(\d+)\s+-\s+(.*)$/);
    if (match) {
      currentCase = {
        index: Number(match[2]),
        name: match[3].trim(),
        ok: match[1] === 'ok',
        durationMs: 0,
      };
      cases.push(currentCase);
      continue;
    }
    if (currentCase) {
      const durMatch = line.match(/duration_ms:\s*([\d.]+)/);
      if (durMatch) {
        currentCase.durationMs = Number(Number(durMatch[1]).toFixed(2));
      }
      const errMatch = line.match(/^\s+error:\s*'?(.*?)'?$/);
      if (errMatch && !currentCase.error) {
        currentCase.error = errMatch[1];
      }
    }
  }

  const passed = cases.filter((c) => c.ok).length;
  const failed = cases.filter((c) => !c.ok).length;

  return {
    ok: ok && failed === 0,
    passed,
    failed,
    total: cases.length,
    durationMs: Number(durationMs.toFixed(1)),
    tapOutput: tapText.trim(),
    cases,
    ranAt: new Date().toISOString(),
    runner: 'node --test',
  };
}

function runNodeTests() {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(
      process.execPath,
      ['--test', '--test-reporter=tap', 'tests/contracts.test.js'],
      { cwd: WORKSPACE_DIR }
    );

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      const durationMs = performance.now() - started;
      const combined = stderr ? `${stdout}\n${stderr}` : stdout;
      lastTestRun = parseTapOutput(combined, durationMs, code === 0);
      resolve(lastTestRun);
    });
  });
}

function applyGatePatchToCode(optionId) {
  if (optionId === 'opt-boundary-adapter') {
    const updatedLedger = `/**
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
`;
    return { 'src/orders-ledger/ledger.js': updatedLedger };
  }

  const updatedCart = `/**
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
`;
  return { 'src/checkout-ui/cart.js': updatedCart };
}

async function captureInitialBaseline() {
  const files = await readWorkspaceFiles();
  for (const key of Object.keys(files)) {
    baselineFiles[key] = files[key];
  }
  for (const key of TRACKED_FILES) {
    if (!(key in baselineFiles)) {
      baselineFiles[key] = '';
    }
  }
  initialGraphSnapshot = await readGraph();
}

await captureInitialBaseline();

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(event) {
  const payload = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}

async function buildSnapshot() {
  const [graph, files] = await Promise.all([readGraph(), readWorkspaceFiles()]);
  return {
    mode: 'daemon',
    graph,
    files,
    baselineFiles,
    lastTestRun,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'daemon', workspace: WORKSPACE_DIR, port: PORT });
});

app.get('/api/workspace', async (_req, res) => {
  try {
    if (!lastTestRun) {
      await runNodeTests();
    }
    res.json(await buildSnapshot());
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/graph', async (req, res) => {
  try {
    await writeGraph(req.body);
    broadcast({ type: 'graph:updated', graph: req.body });
    res.json({ ok: true, graph: req.body });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/files', async (req, res) => {
  try {
    const { path: relPath, content } = req.body;
    const abs = safeResolveWorkspacePath(relPath);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, 'utf8');
    broadcast({ type: 'file:updated', path: relPath, content });
    res.json({ ok: true, path: relPath });
  } catch (err) {
    res.status(400).json({ error: String(err) });
  }
});

app.post('/api/verify', async (_req, res) => {
  try {
    const result = await runNodeTests();
    const graph = await readGraph();
    const submitContract = graph.contracts.find((c) => c.id === 'edge-submit-order');
    if (submitContract) {
      submitContract.status = result.ok ? 'verified' : 'drift';
      if (result.ok) {
        delete submitContract.driftDetail;
      }
    }
    for (const comp of graph.components) {
      if (comp.id === 'checkout-ui' || comp.id === 'orders-ledger') {
        comp.status = result.ok ? 'healthy' : 'drift';
        for (const inv of comp.invariants) {
          if (inv.id === 'inv-cart-2') {
            inv.status = result.ok ? 'verified' : 'violated';
          }
        }
      }
    }
    await writeGraph(graph);
    broadcast({ type: 'tests:completed', result, graph });
    res.json({ result, graph });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/gates/:gateId/approve', async (req, res) => {
  try {
    const { gateId } = req.params;
    const { optionId } = req.body || {};
    const graph = await readGraph();
    const gate = graph.decisionGates.find((g) => g.id === gateId);
    if (!gate) {
      res.status(404).json({ error: 'Decision gate not found' });
      return;
    }

    const chosenOption = optionId || gate.recommendedOptionId;
    const patches = applyGatePatchToCode(chosenOption);

    for (const [relPath, content] of Object.entries(patches)) {
      const abs = safeResolveWorkspacePath(relPath);
      await fs.writeFile(abs, content, 'utf8');
    }

    const testResult = await runNodeTests();

    gate.status = 'approved';
    gate.resolvedOptionId = chosenOption;
    gate.resolvedAt = new Date().toISOString();

    const contract = graph.contracts.find((c) => c.id === gate.contractId);
    if (contract) {
      contract.status = testResult.ok ? 'verified' : 'drift';
      if (testResult.ok) {
        delete contract.driftDetail;
      }
    }

    for (const comp of graph.components) {
      if (comp.id === gate.sourceNodeId || comp.id === gate.targetNodeId) {
        comp.status = testResult.ok ? 'healthy' : 'drift';
        for (const inv of comp.invariants) {
          if (inv.status === 'violated' && testResult.ok) {
            inv.status = 'verified';
          }
        }
      }
    }

    const sentinel = graph.agents.find((a) => a.id === 'agent-sentinel');
    if (sentinel) {
      sentinel.status = 'completed';
      sentinel.steps = sentinel.steps.map((s) => ({ ...s, status: 'done' }));
      const stamp = new Date().toTimeString().slice(0, 8);
      sentinel.logs.push(
        `[${stamp}] Approved gate "${gate.title}" (${chosenOption})`,
        `[${stamp}] Patched ${Object.keys(patches).join(', ')}`,
        `[${stamp}] node --test verified: ${testResult.passed}/${testResult.total} passing`
      );
    }

    await writeGraph(graph);
    const snapshot = await buildSnapshot();
    broadcast({ type: 'workspace:snapshot', snapshot });
    res.json(snapshot);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/reset', async (_req, res) => {
  try {
    for (const [relPath, content] of Object.entries(baselineFiles)) {
      const abs = safeResolveWorkspacePath(relPath);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, content, 'utf8');
    }
    if (initialGraphSnapshot) {
      await writeGraph(initialGraphSnapshot);
    }
    await runNodeTests();
    const snapshot = await buildSnapshot();
    broadcast({ type: 'workspace:snapshot', snapshot });
    res.json(snapshot);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

const watcher = chokidar.watch(WORKSPACE_DIR, {
  ignored: /(^|[/\\])(node_modules|\.git)/,
  ignoreInitial: true,
  awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 },
});

watcher.on('change', async (changedAbs) => {
  try {
    const rel = path.relative(WORKSPACE_DIR, changedAbs).split(path.sep).join('/');
    if (rel === '.lattice/graph.json') {
      const graph = await readGraph();
      broadcast({ type: 'graph:updated', graph });
    } else if (rel.endsWith('.js') || rel.endsWith('.ts') || rel.endsWith('.json')) {
      const content = await fs.readFile(changedAbs, 'utf8');
      broadcast({ type: 'file:updated', path: rel, content });
    }
  } catch {
    // ignore transient write errors
  }
});

wss.on('connection', async (socket) => {
  try {
    const snapshot = await buildSnapshot();
    socket.send(JSON.stringify({ type: 'workspace:snapshot', snapshot }));
  } catch {
    // ignore
  }
});

server.listen(PORT, () => {
  console.log(`[lattice-daemon] listening on http://localhost:${PORT}`);
  console.log(`[lattice-daemon] watching ${WORKSPACE_DIR}`);
});
