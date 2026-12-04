import { createSeedGraph, GATE_PATCHES, SEED_FILES } from '../data/seedWorkspace';
import type {
  LatticeGraph,
  TestRunResult,
  WorkspaceMode,
  WorkspaceSnapshot,
} from '../types/lattice';
import { runVirtualWorkspaceTests } from './virtualTestRunner';

const STORAGE_KEY = 'lattice-ide-virtual-workspace-v1';

interface DaemonEvent {
  type: 'workspace:snapshot' | 'graph:updated' | 'file:updated' | 'tests:completed';
  snapshot?: WorkspaceSnapshot;
  graph?: LatticeGraph;
  path?: string;
  content?: string;
  result?: TestRunResult;
}

function isLocalhostHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function createInitialVirtualSnapshot(): WorkspaceSnapshot {
  const graph = createSeedGraph();
  const files = { ...SEED_FILES };
  const baselineFiles = { ...SEED_FILES };
  const lastTestRun = runVirtualWorkspaceTests(files);
  return {
    mode: 'virtual',
    graph,
    files,
    baselineFiles,
    lastTestRun,
  };
}

function loadVirtualSnapshot(): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceSnapshot;
      if (parsed && parsed.graph && parsed.files && parsed.baselineFiles) {
        return { ...parsed, mode: 'virtual' };
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  return createInitialVirtualSnapshot();
}

function persistVirtualSnapshot(snapshot: WorkspaceSnapshot) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
}

export class WorkspaceClient {
  private mode: WorkspaceMode = 'virtual';
  private ws: WebSocket | null = null;
  private virtualState: WorkspaceSnapshot = createInitialVirtualSnapshot();
  private listeners = new Set<(event: DaemonEvent) => void>();

  onEvent(cb: (event: DaemonEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(event: DaemonEvent) {
    for (const cb of this.listeners) {
      cb(event);
    }
  }

  async connect(): Promise<WorkspaceSnapshot> {
    if (isLocalhostHost()) {
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 700);
        const healthRes = await fetch('/api/health', { signal: controller.signal });
        window.clearTimeout(timeout);

        if (healthRes.ok) {
          const wsRes = await fetch('/api/workspace');
          if (wsRes.ok) {
            const snapshot = (await wsRes.json()) as WorkspaceSnapshot;
            this.mode = 'daemon';
            this.openWebSocket();
            return snapshot;
          }
        }
      } catch {
        // Fallback smoothly to Virtual Workspace
      }
    }

    this.mode = 'virtual';
    this.virtualState = loadVirtualSnapshot();
    return this.virtualState;
  }

  private openWebSocket() {
    if (typeof window === 'undefined') return;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      socket.onmessage = (msg) => {
        try {
          const event = JSON.parse(msg.data as string) as DaemonEvent;
          this.emit(event);
        } catch {
          // ignore
        }
      };
      this.ws = socket;
    } catch {
      // ignore
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  getMode(): WorkspaceMode {
    return this.mode;
  }

  async saveGraph(graph: LatticeGraph): Promise<void> {
    if (this.mode === 'daemon') {
      await fetch('/api/graph', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(graph),
      });
      return;
    }
    this.virtualState = { ...this.virtualState, graph };
    persistVirtualSnapshot(this.virtualState);
  }

  async saveFile(filePath: string, content: string): Promise<void> {
    if (this.mode === 'daemon') {
      await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, content }),
      });
      return;
    }
    this.virtualState = {
      ...this.virtualState,
      files: {
        ...this.virtualState.files,
        [filePath]: content,
      },
    };
    persistVirtualSnapshot(this.virtualState);
  }

  async verifyRepo(
    currentGraph: LatticeGraph,
    currentFiles: Record<string, string>
  ): Promise<{ result: TestRunResult; graph: LatticeGraph }> {
    if (this.mode === 'daemon') {
      const res = await fetch('/api/verify', { method: 'POST' });
      if (res.ok) {
        return (await res.json()) as { result: TestRunResult; graph: LatticeGraph };
      }
    }

    const result = runVirtualWorkspaceTests(currentFiles);
    const nextGraph: LatticeGraph = structuredClone(currentGraph);
    const submitContract = nextGraph.contracts.find((c) => c.id === 'edge-submit-order');
    if (submitContract) {
      submitContract.status = result.ok ? 'verified' : 'drift';
      if (result.ok) {
        delete submitContract.driftDetail;
      } else {
        submitContract.driftDetail =
          'Contract verification failed — check submitOrder schema alignment in tests/contracts.test.js.';
      }
    }
    for (const comp of nextGraph.components) {
      if (comp.id === 'checkout-ui' || comp.id === 'orders-ledger') {
        comp.status = result.ok ? 'healthy' : 'drift';
        for (const inv of comp.invariants) {
          if (inv.id === 'inv-cart-2') {
            inv.status = result.ok ? 'verified' : 'violated';
          }
        }
      }
    }

    this.virtualState = {
      ...this.virtualState,
      graph: nextGraph,
      files: currentFiles,
      lastTestRun: result,
    };
    persistVirtualSnapshot(this.virtualState);
    return { result, graph: nextGraph };
  }

  async approveGate(
    gateId: string,
    optionId: string,
    currentGraph: LatticeGraph,
    currentFiles: Record<string, string>
  ): Promise<WorkspaceSnapshot> {
    if (this.mode === 'daemon') {
      const res = await fetch(`/api/gates/${encodeURIComponent(gateId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ optionId }),
      });
      if (res.ok) {
        return (await res.json()) as WorkspaceSnapshot;
      }
    }

    const patches = GATE_PATCHES[optionId] ?? GATE_PATCHES['opt-canonical-cents'];
    const nextFiles = { ...currentFiles, ...patches };
    const testResult = runVirtualWorkspaceTests(nextFiles);
    const nextGraph: LatticeGraph = structuredClone(currentGraph);

    const gate = nextGraph.decisionGates.find((g) => g.id === gateId);
    if (gate) {
      gate.status = 'approved';
      gate.resolvedOptionId = optionId;
      gate.resolvedAt = new Date().toISOString();

      const contract = nextGraph.contracts.find((c) => c.id === gate.contractId);
      if (contract) {
        contract.status = testResult.ok ? 'verified' : 'drift';
        if (testResult.ok) {
          delete contract.driftDetail;
        }
      }

      for (const comp of nextGraph.components) {
        if (comp.id === gate.sourceNodeId || comp.id === gate.targetNodeId) {
          comp.status = testResult.ok ? 'healthy' : 'drift';
          for (const inv of comp.invariants) {
            if (inv.status === 'violated' && testResult.ok) {
              inv.status = 'verified';
            }
          }
        }
      }

      const sentinel = nextGraph.agents.find((a) => a.id === 'agent-sentinel');
      if (sentinel) {
        sentinel.status = 'completed';
        sentinel.steps = sentinel.steps.map((s) => ({ ...s, status: 'done' }));
        const stamp = new Date().toTimeString().slice(0, 8);
        sentinel.logs.push(
          `[${stamp}] Approved gate "${gate.title}" (${optionId})`,
          `[${stamp}] Patched ${Object.keys(patches).join(', ')}`,
          `[${stamp}] Verification passed: ${testResult.passed}/${testResult.total} tests green`
        );
      }

      const verifier = nextGraph.agents.find((a) => a.id === 'agent-verifier');
      if (verifier) {
        verifier.steps = verifier.steps.map((s) => ({ ...s, status: 'done' }));
        verifier.status = 'completed';
        const stamp = new Date().toTimeString().slice(0, 8);
        verifier.logs.push(
          `[${stamp}] Contract submitOrder now conforms to integer amountCents invariant`
        );
      }
    }

    this.virtualState = {
      ...this.virtualState,
      graph: nextGraph,
      files: nextFiles,
      lastTestRun: testResult,
    };
    persistVirtualSnapshot(this.virtualState);
    return this.virtualState;
  }

  async resetDemo(): Promise<WorkspaceSnapshot> {
    if (this.mode === 'daemon') {
      const res = await fetch('/api/reset', { method: 'POST' });
      if (res.ok) {
        return (await res.json()) as WorkspaceSnapshot;
      }
    }

    const fresh = createInitialVirtualSnapshot();
    this.virtualState = fresh;
    persistVirtualSnapshot(fresh);
    return fresh;
  }
}
