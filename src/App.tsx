import { useCallback, useEffect, useRef, useState } from 'react';
import { CodeDiffView } from './components/CodeDiffView';
import { IntentView } from './components/IntentView';
import { MissionControl } from './components/MissionControl';
import { SpatialCanvas } from './components/SpatialCanvas';
import { TopBar } from './components/TopBar';
import { createSeedGraph, SEED_FILES } from './data/seedWorkspace';
import { WorkspaceClient } from './services/workspaceClient';
import type {
  Altitude,
  ComponentKind,
  ComponentNodeData,
  ContractEdgeData,
  LatticeGraph,
  SelectionTarget,
  SidebarTab,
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
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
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
      } else if (event.type === 'graph:updated' && event.graph) {
        setGraph(event.graph);
      } else if (event.type === 'file:updated' && event.path && typeof event.content === 'string') {
        const updatedPath = event.path;
        const updatedContent = event.content;
        setFiles((prev) => ({ ...prev, [updatedPath]: updatedContent }));
      } else if (event.type === 'tests:completed' && event.result) {
        setLastTestRun(event.result);
        if (event.graph) setGraph(event.graph);
      }
    });

    client.connect().then((snapshot) => {
      setMode(snapshot.mode);
      setGraph(snapshot.graph);
      setFiles(snapshot.files);
      setBaselineFiles(snapshot.baselineFiles);
      setLastTestRun(snapshot.lastTestRun);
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
        showToast(
          result.ok
            ? `Verified: ${result.passed}/${result.total} tests passing`
            : `Verification failed: ${result.failed} contract drift test failing`
        );
      } finally {
        setIsVerifying(false);
      }
    },
    [files, graph, showToast]
  );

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
      setSidebarTab('gates');
      setSelection({ type: 'component', id: 'checkout-ui' });
      setActiveComponentId('checkout-ui');
      setActiveFile('src/checkout-ui/cart.js');
      showToast('Demo workspace reset to initial contract drift scenario');
    } finally {
      setIsBusy(false);
    }
  }, [showToast]);

  // Global keyboard shortcuts: 1/2/3 for altitudes, Cmd/Ctrl+S for saving code
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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

      if (e.key === '1') setAltitude(1);
      else if (e.key === '2') setAltitude(2);
      else if (e.key === '3') setAltitude(3);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFile, altitude, handleSaveFile]);

  return (
    <div className="lattice-app">
      <TopBar
        workspaceName={graph.workspaceName}
        altitude={altitude}
        onAltitudeChange={setAltitude}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        mode={mode}
        onResetDemo={handleResetDemo}
        isBusy={isBusy}
      />

      <main className="lattice-main">
        <div className="lattice-stage">
          {altitude === 1 && (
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
              onAddSticky={handleAddSticky}
              onConnectContract={(source, target) => handleCreateContract(source, target)}
              onTidyLayout={handleTidyLayout}
              onVerifyRepo={() => handleVerifyRepo()}
              onOpenAltitude={(alt, compId) => handleOpenAltitude(alt, compId)}
              onOpenGatesTab={() => setSidebarTab('gates')}
              lastTestRun={lastTestRun}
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

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
