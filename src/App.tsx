import { Layers, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AskSliceModal } from './components/AskSliceModal';
import { CodeDiffView } from './components/CodeDiffView';
import { IntentView } from './components/IntentView';
import { MissionControl } from './components/MissionControl';
import { SliceBoardView } from './components/SliceBoardView';
import { SpatialCanvas } from './components/SpatialCanvas';
import { TopBar } from './components/TopBar';
import { createSeedGraph, SEED_FILES } from './data/seedWorkspace';
import { buildEphemeralSlice } from './services/sliceEngine';
import { runLiveCheckoutTrace } from './services/virtualTestRunner';
import { WorkspaceClient } from './services/workspaceClient';
import type {
  Altitude,
  ComponentKind,
  ComponentNodeData,
  ContractEdgeData,
  ContractTraceEvent,
  EphemeralSlice,
  LatticeGraph,
  SelectionTarget,
  SidebarTab,
  SketchMaterializationPlan,
  StickyNoteData,
  TestRunResult,
  ThemeMode,
  WorkspaceMode,
} from './types/lattice';

const THEME_STORAGE_KEY = 'lattice-ide-theme';

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'component'
  );
}

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const clientRef = useRef<WorkspaceClient | null>(null);
  const saveGraphTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);

  const [mode, setMode] = useState<WorkspaceMode>('virtual');
  const [graph, setGraph] = useState<LatticeGraph>(() => createSeedGraph());
  const [files, setFiles] = useState<Record<string, string>>(() => ({ ...SEED_FILES }));
  const [baselineFiles, setBaselineFiles] = useState<Record<string, string>>(() => ({
    ...SEED_FILES,
  }));
  const [lastTestRun, setLastTestRun] = useState<TestRunResult | null>(null);
  const [liveTraces, setLiveTraces] = useState<ContractTraceEvent[]>([]);
  const [tracePulseNonce, setTracePulseNonce] = useState<number>(0);

  const [altitude, setAltitude] = useState<Altitude>(1);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('gates');
  const [selection, setSelection] = useState<SelectionTarget>({
    type: 'component',
    id: 'checkout-ui',
  });
  const [activeComponentId, setActiveComponentId] = useState<string>('checkout-ui');
  const [activeFile, setActiveFile] = useState<string>('src/checkout-ui/cart.js');
  const [dirtyFiles, setDirtyFiles] = useState<Set<string>>(() => new Set());
  const [isVerifying, setIsVerifying] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [focusNodeRequest, setFocusNodeRequest] = useState<{
    nodeId: string;
    nonce: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [askModalOpen, setAskModalOpen] = useState(false);
  const [slices, setSlices] = useState<EphemeralSlice[]>([]);
  const [activeSliceId, setActiveSliceId] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
    }
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const client = new WorkspaceClient();
    clientRef.current = client;

    const unsubscribe = client.onEvent((event) => {
      if (event.type === 'workspace:snapshot' && event.snapshot) {
        setMode(event.snapshot.mode);
        setGraph(event.snapshot.graph);
        setFiles(event.snapshot.files);
        setBaselineFiles(event.snapshot.baselineFiles);
        setLastTestRun(event.snapshot.lastTestRun);
        if (event.snapshot.lastTestRun?.traces) {
          setLiveTraces(event.snapshot.lastTestRun.traces);
        }
      } else if (event.type === 'graph:updated' && event.graph) {
        setGraph(event.graph);
      } else if (event.type === 'file:updated' && event.path && typeof event.content === 'string') {
        const updatedPath = event.path;
        const updatedContent = event.content;
        setFiles((prev) => ({ ...prev, [updatedPath]: updatedContent }));
      } else if (event.type === 'tests:completed' && event.result) {
        setLastTestRun(event.result);
        if (event.result.traces) {
          setLiveTraces(event.result.traces);
          setTracePulseNonce((n) => n + 1);
        }
        if (event.graph) setGraph(event.graph);
      }
    });

    client.connect().then((snapshot) => {
      setMode(snapshot.mode);
      setGraph(snapshot.graph);
      setFiles(snapshot.files);
      setBaselineFiles(snapshot.baselineFiles);
      setLastTestRun(snapshot.lastTestRun);
      if (snapshot.lastTestRun?.traces) {
        setLiveTraces(snapshot.lastTestRun.traces);
      } else {
        const initialTrace = runLiveCheckoutTrace(snapshot.files, [
          { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
          { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
        ]);
        setLiveTraces(initialTrace.traces);
      }
    });

    return () => {
      unsubscribe();
      client.disconnect();
    };
  }, []);

  const persistGraphDebounced = useCallback((nextGraph: LatticeGraph) => {
    if (saveGraphTimer.current) {
      window.clearTimeout(saveGraphTimer.current);
    }
    saveGraphTimer.current = window.setTimeout(() => {
      clientRef.current?.saveGraph(nextGraph);
    }, 180);
  }, []);

  const commitGraph = useCallback(
    (updater: (prev: LatticeGraph) => LatticeGraph) => {
      setGraph((prev) => {
        const next = updater(prev);
        persistGraphDebounced(next);
        return next;
      });
    },
    [persistGraphDebounced]
  );

  const handleSelect = useCallback((target: SelectionTarget) => {
    setSelection(target);
    if (target?.type === 'component') {
      setActiveComponentId(target.id);
      setSidebarTab('inspector');
    } else if (target?.type === 'contract') {
      setSidebarTab('inspector');
    }
  }, []);

  const handleFocusNode = useCallback((nodeId: string) => {
    setActiveSliceId(null);
    setAltitude(1);
    setSelection({ type: 'component', id: nodeId });
    setActiveComponentId(nodeId);
    setFocusNodeRequest({ nodeId, nonce: Date.now() });
  }, []);

  const handleOpenAltitude = useCallback(
    (nextAlt: Altitude, componentId?: string) => {
      if (componentId) {
        setActiveComponentId(componentId);
        setSelection({ type: 'component', id: componentId });
        const comp = graph.components.find((c) => c.id === componentId);
        if (nextAlt === 3 && comp?.files[0]) {
          setActiveFile(comp.files[0]);
        }
      }
      setActiveSliceId(null);
      setAltitude(nextAlt);
    },
    [graph.components]
  );

  const handleMoveComponent = useCallback(
    (id: string, position: { x: number; y: number }) => {
      commitGraph((prev) => ({
        ...prev,
        components: prev.components.map((c) => (c.id === id ? { ...c, position } : c)),
      }));
    },
    [commitGraph]
  );

  const handleMoveSticky = useCallback(
    (id: string, position: { x: number; y: number }) => {
      commitGraph((prev) => ({
        ...prev,
        stickies: prev.stickies.map((s) => (s.id === id ? { ...s, position } : s)),
      }));
    },
    [commitGraph]
  );

  const handleUpdateComponent = useCallback(
    (id: string, patch: Partial<ComponentNodeData>) => {
      commitGraph((prev) => ({
        ...prev,
        components: prev.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [commitGraph]
  );

  const handleUpdateContract = useCallback(
    (id: string, patch: Partial<ContractEdgeData>) => {
      commitGraph((prev) => ({
        ...prev,
        contracts: prev.contracts.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [commitGraph]
  );

  const handleUpdateStickyText = useCallback(
    (id: string, text: string) => {
      commitGraph((prev) => ({
        ...prev,
        stickies: prev.stickies.map((s) => (s.id === id ? { ...s, text } : s)),
      }));
    },
    [commitGraph]
  );

  const handleUpdateStickyTone = useCallback(
    (id: string, tone: StickyNoteData['tone']) => {
      commitGraph((prev) => ({
        ...prev,
        stickies: prev.stickies.map((s) => (s.id === id ? { ...s, tone } : s)),
      }));
    },
    [commitGraph]
  );

  const handleDeleteSticky = useCallback(
    (id: string) => {
      commitGraph((prev) => ({
        ...prev,
        stickies: prev.stickies.filter((s) => s.id !== id),
      }));
      setSelection((prev) => (prev?.type === 'sticky' && prev.id === id ? null : prev));
    },
    [commitGraph]
  );

  const handleAddComponent = useCallback(
    (title: string, kind: ComponentKind) => {
      const slug = slugify(title);
      const id = `${slug}-${Date.now().toString(36).slice(-3)}`;
      const filePath = `src/${slug}/index.js`;
      const xOffset = 140 + (graph.components.length % 3) * 280;
      const yOffset = 180 + Math.floor(graph.components.length / 3) * 190;

      const newComponent: ComponentNodeData = {
        id,
        title,
        kind,
        summary: `Newly sketched ${kind} component.`,
        position: { x: xOffset, y: yOffset },
        files: [filePath],
        intent: `Implement ${title} (${kind}) responsibilities while adhering to typed workspace contracts.`,
        invariants: [
          {
            id: `inv-${Date.now().toString(36)}`,
            text: `${title} validates all incoming contract payloads before side effects.`,
            status: 'draft',
          },
        ],
        status: 'healthy',
      };

      const scaffoldCode = `/**\n * ${title} — Sketched via Lattice IDE\n * Component: ${id} (${kind})\n */\n\nexport function handle${title.replace(/[^a-zA-Z0-9]/g, '') || 'Action'}(payload) {\n  return { ok: true, component: '${id}', payload };\n}\n`;

      commitGraph((prev) => ({
        ...prev,
        components: [...prev.components, newComponent],
      }));
      setFiles((prev) => ({ ...prev, [filePath]: scaffoldCode }));
      setBaselineFiles((prev) => ({ ...prev, [filePath]: '' }));
      clientRef.current?.saveFile(filePath, scaffoldCode);

      setSelection({ type: 'component', id });
      setActiveComponentId(id);
      setActiveFile(filePath);
      setSidebarTab('inspector');
      setFocusNodeRequest({ nodeId: id, nonce: Date.now() });
      showToast(`Sketched ${title} (${kind}) & created ${filePath}`);
    },
    [commitGraph, graph.components.length, showToast]
  );

  const handleMaterializeSketch = useCallback(
    (plan: SketchMaterializationPlan) => {
      const idMap = new Map<string, string>();
      const createdComponents: ComponentNodeData[] = [];
      const createdFiles: Record<string, string> = {};

      for (const ghost of plan.components) {
        const slug = slugify(ghost.title);
        const realId = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
        const filePath = `src/${slug}/index.js`;
        idMap.set(ghost.tempId, realId);

        createdComponents.push({
          id: realId,
          title: ghost.title,
          kind: ghost.kind,
          summary: `Materialized from freehand sketch (${ghost.kind}).`,
          position: ghost.position,
          files: [filePath],
          intent: `Implement ${ghost.title} (${ghost.kind}) materialized from spatial ink sketch.`,
          invariants: [
            {
              id: `inv-${Math.random().toString(36).slice(2, 7)}`,
              text: `${ghost.title} conforms strictly to its wired typed contracts.`,
              status: 'draft',
            },
          ],
          status: 'healthy',
        });

        createdFiles[filePath] = `/**\n * ${ghost.title} — Materialized from Freehand Sketch\n * Component: ${realId} (${ghost.kind})\n */\n\nexport function execute${ghost.title.replace(/[^a-zA-Z0-9]/g, '') || 'Step'}(input) {\n  return { ok: true, component: '${realId}', received: input };\n}\n`;
      }

      const createdContracts: ContractEdgeData[] = plan.contracts.map((edge) => ({
        id: `edge-${Math.random().toString(36).slice(2, 7)}`,
        source: idMap.get(edge.sourceId) ?? edge.sourceId,
        target: idMap.get(edge.targetId) ?? edge.targetId,
        name: edge.name,
        protocol: 'REST · JSON',
        status: 'draft',
        schema: '{ requestId: string, amountCents: integer }',
      }));

      commitGraph((prev) => ({
        ...prev,
        components: [...prev.components, ...createdComponents],
        contracts: [...prev.contracts, ...createdContracts],
        agents: prev.agents.map((a, idx) =>
          idx === 0
            ? {
                ...a,
                logs: [
                  ...a.logs,
                  `[${nowStamp()}] Materialized ${createdComponents.length} component(s) & ${createdContracts.length} contract(s) from freehand sketch`,
                ],
              }
            : a
        ),
      }));

      if (Object.keys(createdFiles).length > 0) {
        setFiles((prev) => ({ ...prev, ...createdFiles }));
        setBaselineFiles((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(createdFiles)) {
            if (!(key in next)) next[key] = '';
          }
          return next;
        });
        for (const [path, code] of Object.entries(createdFiles)) {
          clientRef.current?.saveFile(path, code);
        }
      }

      if (createdComponents[0]) {
        setSelection({ type: 'component', id: createdComponents[0].id });
        setActiveComponentId(createdComponents[0].id);
        setActiveFile(createdComponents[0].files[0]);
      } else if (createdContracts[0]) {
        setSelection({ type: 'contract', id: createdContracts[0].id });
      }
      setSidebarTab('inspector');
      showToast(
        `Materialized ${createdComponents.length} component(s) & ${createdContracts.length} contract(s)`
      );
    },
    [commitGraph, showToast]
  );

  const handleAddSticky = useCallback(() => {
    const id = `sticky-${Date.now().toString(36)}`;
    const tones: StickyNoteData['tone'][] = ['butter', 'sage', 'terracotta'];
    const tone = tones[graph.stickies.length % tones.length];
    const sticky: StickyNoteData = {
      id,
      text: 'New architectural note…',
      position: {
        x: 160 + (graph.stickies.length % 3) * 260,
        y: 410,
      },
      tone,
    };
    commitGraph((prev) => ({
      ...prev,
      stickies: [...prev.stickies, sticky],
    }));
    setSelection({ type: 'sticky', id });
    showToast('Added editable sticky note');
  }, [commitGraph, graph.stickies.length, showToast]);

  const handleCreateContract = useCallback(
    (source: string, target: string, name = 'syncContract') => {
      const id = `edge-${Date.now().toString(36)}`;
      const contract: ContractEdgeData = {
        id,
        source,
        target,
        name,
        protocol: 'REST · JSON',
        status: 'draft',
        schema: '{ requestId: string, amountCents: integer }',
      };
      commitGraph((prev) => ({
        ...prev,
        contracts: [...prev.contracts, contract],
      }));
      setSelection({ type: 'contract', id });
      setSidebarTab('inspector');
      showToast(`Created typed contract "${name}"`);
    },
    [commitGraph, showToast]
  );

  const handleTidyLayout = useCallback(() => {
    const columnOrder: Record<ComponentKind, number> = {
      UI: 0,
      Service: 1,
      Data: 2,
      Worker: 2,
    };

    commitGraph((prev) => {
      const buckets: Record<number, ComponentNodeData[]> = { 0: [], 1: [], 2: [] };
      for (const comp of prev.components) {
        buckets[columnOrder[comp.kind]].push(comp);
      }
      const positionedComponents: ComponentNodeData[] = [];
      for (const col of [0, 1, 2]) {
        const list = buckets[col];
        list.forEach((comp, idx) => {
          positionedComponents.push({
            ...comp,
            position: {
              x: 60 + col * 375,
              y: 45 + idx * 235,
            },
          });
        });
      }

      const positionedStickies = prev.stickies.map((sticky, idx) => ({
        ...sticky,
        position: {
          x: 60 + (idx % 3) * 280,
          y: 530 + Math.floor(idx / 3) * 155,
        },
      }));

      return {
        ...prev,
        components: positionedComponents,
        stickies: positionedStickies,
      };
    });
    showToast('Tidied canvas into architectural columns');
  }, [commitGraph, showToast]);

  const handleVerifyRepo = useCallback(
    async (overrideFiles?: Record<string, string>) => {
      const client = clientRef.current;
      if (!client) return;
      setIsVerifying(true);
      try {
        const filesToCheck = overrideFiles ?? files;
        const { result, graph: updatedGraph } = await client.verifyRepo(graph, filesToCheck);
        setLastTestRun(result);
        setGraph(updatedGraph);

        const traceRun =
          result.traces && result.traces.length > 0
            ? result.traces
            : runLiveCheckoutTrace(filesToCheck, [
                { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
                { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
              ]).traces;
        setLiveTraces(traceRun);
        setTracePulseNonce((n) => n + 1);

        showToast(
          result.ok
            ? `Verified: ${result.passed}/${result.total} tests passing · traces green`
            : `Verification failed: ${result.failed} contract drift test failing`
        );
      } finally {
        setIsVerifying(false);
      }
    },
    [files, graph, showToast]
  );

  const handleSubmitLiveCheckout = useCallback(
    (items: Array<{ sku: string; unitPriceCents: number; quantity: number }>) => {
      const run = runLiveCheckoutTrace(files, items);
      setLiveTraces(run.traces);
      setTracePulseNonce((n) => n + 1);
      showToast(run.summary);
    },
    [files, showToast]
  );

  const handleSpawnSlice = useCallback(
    (query: string) => {
      const slice = buildEphemeralSlice(query, graph, files);
      setSlices((prev) => [...prev, slice]);
      setActiveSliceId(slice.id);
      setAltitude(1);
      showToast(`Spawned grounded slice (${slice.nodes.length} components)`);
    },
    [files, graph, showToast]
  );

  const handleTogglePinSlice = useCallback(
    (sliceId: string) => {
      setSlices((prev) =>
        prev.map((s) => (s.id === sliceId ? { ...s, pinned: !s.pinned } : s))
      );
      showToast('Updated Living Tour pin state');
    },
    [showToast]
  );

  const handleCloseSlice = useCallback((sliceId: string) => {
    setSlices((prev) => prev.filter((s) => s.id !== sliceId));
    setActiveSliceId((curr) => (curr === sliceId ? null : curr));
  }, []);

  const handleToggleAgentPause = useCallback(
    (agentId: string) => {
      commitGraph((prev) => ({
        ...prev,
        agents: prev.agents.map((agent) => {
          if (agent.id !== agentId) return agent;
          const nextStatus = agent.status === 'paused' ? 'active' : 'paused';
          return {
            ...agent,
            status: nextStatus,
            logs: [
              ...agent.logs,
              `[${nowStamp()}] ${nextStatus === 'paused' ? 'Paused' : 'Resumed'} by operator`,
            ],
          };
        }),
      }));
    },
    [commitGraph]
  );

  const handleSyncAgent = useCallback(
    (componentId: string) => {
      const comp = graph.components.find((c) => c.id === componentId);
      if (!comp) return;

      commitGraph((prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === componentId ? { ...c, status: 'syncing' } : c
        ),
        agents: prev.agents.map((a, idx) =>
          a.targetNodeId === componentId || idx === 1
            ? {
                ...a,
                targetNodeId: componentId,
                status: 'active',
                logs: [
                  ...a.logs,
                  `[${nowStamp()}] Syncing intent spec (${comp.invariants.length} invariants) → ${comp.title}`,
                ],
              }
            : a
        ),
      }));

      showToast(`Agent syncing ${comp.title} intent into code…`);

      window.setTimeout(() => {
        const primaryFile = comp.files[0];
        if (primaryFile && files[primaryFile] !== undefined) {
          const currentCode = files[primaryFile];
          const intentComment = `// @lattice-intent: ${comp.intent.replace(/\s+/g, ' ').trim()}`;
          const updatedCode = currentCode.includes('// @lattice-intent:')
            ? currentCode.replace(/\/\/ @lattice-intent:.*$/m, intentComment)
            : `${intentComment}\n${currentCode}`;

          setFiles((prev) => ({ ...prev, [primaryFile]: updatedCode }));
          clientRef.current?.saveFile(primaryFile, updatedCode);
        }

        commitGraph((prev) => ({
          ...prev,
          components: prev.components.map((c) =>
            c.id === componentId
              ? {
                  ...c,
                  status: prev.contracts.some(
                    (edge) =>
                      edge.status === 'drift' &&
                      (edge.source === componentId || edge.target === componentId)
                  )
                    ? 'drift'
                    : 'healthy',
                  invariants: c.invariants.map((inv) =>
                    inv.status === 'draft' ? { ...inv, status: 'verified' } : inv
                  ),
                }
              : c
          ),
          agents: prev.agents.map((a) =>
            a.targetNodeId === componentId
              ? {
                  ...a,
                  logs: [
                    ...a.logs,
                    `[${nowStamp()}] Synced intent annotation into ${comp.files[0] ?? comp.title}`,
                  ],
                }
              : a
          ),
        }));
        showToast(`Synced ${comp.title} — inspect live diff in Altitude 3`);
      }, 650);
    },
    [commitGraph, files, graph.components, showToast]
  );

  const handleWireContract = useCallback(
    (contractId: string) => {
      const contract = graph.contracts.find((c) => c.id === contractId);
      if (!contract) return;

      const linkedPendingGate = graph.decisionGates.find(
        (g) => g.contractId === contractId && g.status === 'pending'
      );
      if (linkedPendingGate) {
        setSidebarTab('gates');
        showToast(`Opened pending Decision Gate for ${contract.name}`);
        return;
      }

      commitGraph((prev) => ({
        ...prev,
        contracts: prev.contracts.map((c) =>
          c.id === contractId ? { ...c, status: 'verified', driftDetail: undefined } : c
        ),
        agents: prev.agents.map((a, idx) =>
          idx === 0
            ? {
                ...a,
                logs: [
                  ...a.logs,
                  `[${nowStamp()}] Wired & verified contract "${contract.name}" (${contract.protocol})`,
                ],
              }
            : a
        ),
      }));
      showToast(`Contract "${contract.name}" wired & verified`);
    },
    [commitGraph, graph.contracts, graph.decisionGates, showToast]
  );

  const handleApproveGate = useCallback(
    async (gateId: string, optionId: string) => {
      const client = clientRef.current;
      if (!client) return;
      setIsBusy(true);
      try {
        const snapshot = await client.approveGate(gateId, optionId, graph, files);
        setGraph(snapshot.graph);
        setFiles(snapshot.files);
        setLastTestRun(snapshot.lastTestRun);
        setDirtyFiles(new Set());

        const postTrace = runLiveCheckoutTrace(snapshot.files, [
          { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
          { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
        ]);
        setLiveTraces(postTrace.traces);
        setTracePulseNonce((n) => n + 1);

        if (optionId === 'opt-boundary-adapter') {
          setActiveFile('src/orders-ledger/ledger.js');
        } else {
          setActiveFile('src/checkout-ui/cart.js');
        }
        showToast(
          snapshot.lastTestRun?.ok
            ? `Gate approved! Patched files & verified ${snapshot.lastTestRun.passed}/${snapshot.lastTestRun.total} tests.`
            : 'Gate approved and files patched.'
        );
      } finally {
        setIsBusy(false);
      }
    },
    [files, graph, showToast]
  );

  const handleChangeFile = useCallback((filePath: string, content: string) => {
    setFiles((prev) => ({ ...prev, [filePath]: content }));
    setDirtyFiles((prev) => {
      const next = new Set(prev);
      next.add(filePath);
      return next;
    });
  }, []);

  const handleSaveFile = useCallback(
    async (filePath: string) => {
      const content = files[filePath];
      if (content === undefined) return;
      await clientRef.current?.saveFile(filePath, content);
      setDirtyFiles((prev) => {
        const next = new Set(prev);
        next.delete(filePath);
        return next;
      });
      await handleVerifyRepo({ ...files, [filePath]: content });
    },
    [files, handleVerifyRepo]
  );

  const handleResetFile = useCallback(
    async (filePath: string) => {
      const base = baselineFiles[filePath] ?? '';
      const nextFiles = { ...files, [filePath]: base };
      setFiles(nextFiles);
      await clientRef.current?.saveFile(filePath, base);
      setDirtyFiles((prev) => {
        const next = new Set(prev);
        next.delete(filePath);
        return next;
      });
      await handleVerifyRepo(nextFiles);
      showToast(`Reverted ${filePath} to baseline`);
    },
    [baselineFiles, files, handleVerifyRepo, showToast]
  );

  const handleResetDemo = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    setIsBusy(true);
    try {
      const snapshot = await client.resetDemo();
      setGraph(snapshot.graph);
      setFiles(snapshot.files);
      setBaselineFiles(snapshot.baselineFiles);
      setLastTestRun(snapshot.lastTestRun);
      setDirtyFiles(new Set());
      setSlices([]);
      setActiveSliceId(null);
      setSidebarTab('gates');
      setSelection({ type: 'component', id: 'checkout-ui' });
      setActiveComponentId('checkout-ui');
      setActiveFile('src/checkout-ui/cart.js');

      const resetTrace = runLiveCheckoutTrace(snapshot.files, [
        { sku: 'LAT-PRO', unitPriceCents: 1299, quantity: 1 },
        { sku: 'LAT-KEY', unitPriceCents: 700, quantity: 1 },
      ]);
      setLiveTraces(resetTrace.traces);
      setTracePulseNonce((n) => n + 1);
      showToast('Demo workspace reset to initial contract drift scenario');
    } finally {
      setIsBusy(false);
    }
  }, [showToast]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (Ask Repo), 1/2/3 (Altitudes), Cmd/Ctrl+S (Save)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAskModalOpen((v) => !v);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (altitude === 3) {
          e.preventDefault();
          handleSaveFile(activeFile);
        }
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '1') {
        setActiveSliceId(null);
        setAltitude(1);
      } else if (e.key === '2') {
        setActiveSliceId(null);
        setAltitude(2);
      } else if (e.key === '3') {
        setActiveSliceId(null);
        setAltitude(3);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFile, altitude, handleSaveFile]);

  const activeSlice = slices.find((s) => s.id === activeSliceId) ?? null;

  return (
    <div className="lattice-app">
      <TopBar
        workspaceName={graph.workspaceName}
        altitude={altitude}
        onAltitudeChange={(alt) => {
          setActiveSliceId(null);
          setAltitude(alt);
        }}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        mode={mode}
        onResetDemo={handleResetDemo}
        onOpenAskSlice={() => setAskModalOpen(true)}
        isBusy={isBusy}
      />

      <main className="lattice-main">
        <div className="lattice-stage">
          {altitude === 1 && slices.length > 0 && (
            <div className="slice-tab-bar" role="tablist" aria-label="Workspace boards">
              <button
                type="button"
                className={`slice-tab ${activeSlice === null ? 'active' : ''}`}
                onClick={() => setActiveSliceId(null)}
              >
                <Layers size={12} />
                <span>Main Architecture</span>
              </button>
              {slices.map((s) => (
                <div
                  key={s.id}
                  className={`slice-tab ${activeSlice?.id === s.id ? 'active' : ''}`}
                  role="tab"
                  aria-selected={activeSlice?.id === s.id}
                  onClick={() => setActiveSliceId(s.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <Sparkles size={11} color="var(--accent)" />
                  <span>
                    {s.pinned ? '★ ' : ''}
                    {s.query.length > 34 ? `${s.query.slice(0, 34)}…` : s.query}
                  </span>
                  <button
                    type="button"
                    className="slice-tab-close"
                    aria-label="Close slice"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseSlice(s.id);
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {altitude === 1 && activeSlice && (
            <SliceBoardView
              slice={activeSlice}
              onTogglePin={handleTogglePinSlice}
              onCloseSlice={handleCloseSlice}
              onJumpToCode={(file, componentId) => {
                setActiveFile(file);
                setActiveComponentId(componentId);
                setSelection({ type: 'component', id: componentId });
                setActiveSliceId(null);
                setAltitude(3);
              }}
              onFocusOnCanvas={handleFocusNode}
            />
          )}

          {altitude === 1 && !activeSlice && (
            <SpatialCanvas
              graph={graph}
              selection={selection}
              onSelect={handleSelect}
              onMoveComponent={handleMoveComponent}
              onMoveSticky={handleMoveSticky}
              onUpdateStickyText={handleUpdateStickyText}
              onUpdateStickyTone={handleUpdateStickyTone}
              onDeleteSticky={handleDeleteSticky}
              onAddComponent={handleAddComponent}
              onMaterializeSketch={handleMaterializeSketch}
              onAddSticky={handleAddSticky}
              onConnectContract={(source, target) => handleCreateContract(source, target)}
              onTidyLayout={handleTidyLayout}
              onVerifyRepo={() => handleVerifyRepo()}
              onSubmitLiveCheckout={handleSubmitLiveCheckout}
              onOpenAltitude={(alt, compId) => handleOpenAltitude(alt, compId)}
              onOpenGatesTab={() => setSidebarTab('gates')}
              lastTestRun={lastTestRun}
              liveTraces={liveTraces}
              tracePulseNonce={tracePulseNonce}
              isVerifying={isVerifying}
              focusNodeRequest={focusNodeRequest}
            />
          )}

          {altitude === 2 && (
            <IntentView
              graph={graph}
              activeComponentId={activeComponentId}
              onSelectComponent={(id) => {
                setActiveComponentId(id);
                setSelection({ type: 'component', id });
              }}
              onSelectContract={(id) => {
                setSelection({ type: 'contract', id });
                setSidebarTab('inspector');
              }}
              onUpdateComponent={handleUpdateComponent}
              onSyncAgent={handleSyncAgent}
              onOpenCodeFile={(filePath) => {
                setActiveFile(filePath);
                setAltitude(3);
              }}
            />
          )}

          {altitude === 3 && (
            <CodeDiffView
              files={files}
              baselineFiles={baselineFiles}
              activeFile={activeFile}
              onSelectFile={setActiveFile}
              onChangeFile={handleChangeFile}
              onSaveFile={handleSaveFile}
              onResetFile={handleResetFile}
              dirtyFiles={dirtyFiles}
              lastTestRun={lastTestRun}
              onRunTests={() => handleVerifyRepo()}
              isVerifying={isVerifying}
            />
          )}
        </div>

        <MissionControl
          graph={graph}
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
          selection={selection}
          onToggleAgentPause={handleToggleAgentPause}
          onFocusNode={handleFocusNode}
          onUpdateComponent={handleUpdateComponent}
          onUpdateContract={handleUpdateContract}
          onSyncAgent={handleSyncAgent}
          onWireContract={handleWireContract}
          onCreateContract={handleCreateContract}
          onApproveGate={handleApproveGate}
          onOpenAltitude={handleOpenAltitude}
          isBusy={isBusy}
        />
      </main>

      <AskSliceModal
        open={askModalOpen}
        onClose={() => setAskModalOpen(false)}
        onSubmitQuery={handleSpawnSlice}
      />

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
