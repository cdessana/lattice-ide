import '@xyflow/react/dist/style.css';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Box,
  Check,
  CheckCircle2,
  Cog,
  Cpu,
  Database,
  Eraser,
  Eye,
  LayoutGrid,
  Monitor,
  MousePointer2,
  PenTool,
  Play,
  Plus,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { getStroke } from 'perfect-freehand';
import { useEffect, useMemo, useRef, useState } from 'react';
import { interpretFreehandSketch } from '../services/sketchInterpreter';
import type {
  AgentTask,
  Altitude,
  CanvasLens,
  CanvasTool,
  ComponentKind,
  ComponentNodeData,
  ContractEdgeData,
  ContractTraceEvent,
  InkStroke,
  LatticeGraph,
  SelectionTarget,
  SketchMaterializationPlan,
  StickyNoteData,
  TestRunResult,
} from '../types/lattice';

interface ComponentRFData extends Record<string, unknown> {
  component: ComponentNodeData;
  agents: AgentTask[];
  dimmed: boolean;
  onOpenAltitude: (alt: Altitude, componentId: string) => void;
  onSubmitLiveCheckout: (
    items: Array<{ sku: string; unitPriceCents: number; quantity: number }>
  ) => void;
}

interface StickyRFData extends Record<string, unknown> {
  sticky: StickyNoteData;
  dimmed: boolean;
  onChangeText: (id: string, text: string) => void;
  onChangeTone: (id: string, tone: StickyNoteData['tone']) => void;
  onDelete: (id: string) => void;
}

interface ContractRFData extends Record<string, unknown> {
  contract: ContractEdgeData;
  isSelected: boolean;
  dimmed: boolean;
  traceEvent?: ContractTraceEvent;
  tracePulseNonce: number;
  inspectingTraceId: string | null;
  onToggleInspectTrace: (contractId: string | null) => void;
  onSelectContract: (id: string) => void;
}

type ComponentRFNode = Node<ComponentRFData, 'component'>;
type StickyRFNode = Node<StickyRFData, 'sticky'>;
type CanvasNode = ComponentRFNode | StickyRFNode;
type ContractRFEdge = Edge<ContractRFData, 'contract'>;

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return '';
  const d = stroke.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...stroke[0], 'Q'] as Array<string | number>
  );
  d.push('Z');
  return d.join(' ');
}

function KindIcon({ kind }: { kind: ComponentKind }) {
  switch (kind) {
    case 'UI':
      return <Monitor size={11} />;
    case 'Service':
      return <Cpu size={11} />;
    case 'Data':
      return <Database size={11} />;
    case 'Worker':
      return <Cog size={11} />;
  }
}

function ComponentNodeView({ data, selected }: NodeProps<ComponentRFNode>) {
  const { component, agents, dimmed, onOpenAltitude, onSubmitLiveCheckout } = data;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [proQty, setProQty] = useState(1);
  const [keyQty, setKeyQty] = useState(1);

  const activeAgents = agents.filter(
    (a) => a.targetNodeId === component.id && a.status !== 'completed'
  );
  const violatedCount = component.invariants.filter((i) => i.status === 'violated').length;
  const previewTotalCents = proQty * 1299 + keyQty * 700;

  return (
    <div
      className={`lattice-node ${selected ? 'selected' : ''} ${
        component.status === 'drift' ? 'is-drift' : ''
      } ${dimmed ? 'is-dimmed' : ''}`}
    >
      <Handle type="target" position={Position.Left} className="lattice-handle" />
      <Handle type="source" position={Position.Right} className="lattice-handle" />

      {activeAgents.length > 0 && (
        <div className="node-agent-bar">
          {activeAgents.map((agent) => (
            <div key={agent.id} className="agent-presence-chip" title={agent.role}>
              <span
                className={`presence-dot ${agent.status !== 'paused' ? 'pulsing' : ''}`}
                style={{ backgroundColor: agent.accent }}
              />
              <span>{agent.name}</span>
            </div>
          ))}
        </div>
      )}

      <div className="node-header">
        <span className={`kind-badge ${component.kind}`}>
          <KindIcon kind={component.kind} />
          {component.kind}
        </span>

        <span className={`status-chip ${component.status}`}>
          {component.status === 'drift' ? (
            <>
              <AlertTriangle size={10} />
              <span>Drift</span>
            </>
          ) : component.status === 'syncing' ? (
            <span>Syncing…</span>
          ) : (
            <>
              <CheckCircle2 size={10} />
              <span>Verified</span>
            </>
          )}
        </span>
      </div>

      <h3 className="node-title">{component.title}</h3>
      <p className="node-summary">{component.summary}</p>

      {component.kind === 'UI' && previewOpen && (
        <div
          className="ui-live-preview nodrag nopan"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ui-preview-row">
            <span>Lattice Pro ($12.99)</span>
            <div className="qty-stepper">
              <button type="button" onClick={() => setProQty((q) => Math.max(0, q - 1))}>
                −
              </button>
              <span>{proQty}</span>
              <button type="button" onClick={() => setProQty((q) => q + 1)}>
                +
              </button>
            </div>
          </div>
          <div className="ui-preview-row">
            <span>Spatial Key ($7.00)</span>
            <div className="qty-stepper">
              <button type="button" onClick={() => setKeyQty((q) => Math.max(0, q - 1))}>
                −
              </button>
              <span>{keyQty}</span>
              <button type="button" onClick={() => setKeyQty((q) => q + 1)}>
                +
              </button>
            </div>
          </div>
          <div className="ui-preview-footer">
            <strong>${(previewTotalCents / 100).toFixed(2)}</strong>
            <button
              type="button"
              className="node-mini-btn preview-submit"
              disabled={previewTotalCents <= 0}
              onClick={() =>
                onSubmitLiveCheckout([
                  ...(proQty > 0 ? [{ sku: 'LAT-PRO', unitPriceCents: 1299, quantity: proQty }] : []),
                  ...(keyQty > 0 ? [{ sku: 'LAT-KEY', unitPriceCents: 700, quantity: keyQty }] : []),
                ])
              }
            >
              <Send size={10} />
              <span>Submit Order</span>
            </button>
          </div>
        </div>
      )}

      <div className="node-footer">
        <span>
          {component.files.length} {component.files.length === 1 ? 'file' : 'files'} ·{' '}
          {violatedCount > 0
            ? `${violatedCount} violated`
            : `${component.invariants.length} invariants`}
        </span>
        <div className="node-footer-actions">
          {component.kind === 'UI' && (
            <button
              type="button"
              className={`node-mini-btn nodrag ${previewOpen ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setPreviewOpen((v) => !v);
              }}
              title="Toggle live interactive UI preview"
            >
              <Eye size={10} />
            </button>
          )}
          <button
            type="button"
            className="node-mini-btn nodrag"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAltitude(2, component.id);
            }}
          >
            Intent
          </button>
          <button
            type="button"
            className="node-mini-btn nodrag"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAltitude(3, component.id);
            }}
          >
            Code
          </button>
        </div>
      </div>
    </div>
  );
}

function StickyNodeView({ data, selected }: NodeProps<StickyRFNode>) {
  const { sticky, dimmed, onChangeText, onChangeTone, onDelete } = data;
  const tones: Array<{ key: StickyNoteData['tone']; swatch: string }> = [
    { key: 'butter', swatch: '#f3d977' },
    { key: 'sage', swatch: '#a8cca8' },
    { key: 'terracotta', swatch: '#e7b19b' },
  ];

  return (
    <div
      className={`sticky-node ${sticky.tone} ${selected ? 'selected' : ''} ${
        dimmed ? 'is-dimmed' : ''
      }`}
    >
      <div className="sticky-header">
        <span>Note</span>
        <div className="sticky-controls nodrag">
          {tones.map((t) => (
            <button
              key={t.key}
              type="button"
              className="sticky-tone-dot"
              style={{ background: t.swatch }}
              title={`Switch sticky tone to ${t.key}`}
              onClick={(e) => {
                e.stopPropagation();
                onChangeTone(sticky.id, t.key);
              }}
            />
          ))}
          <button
            type="button"
            className="sticky-delete"
            title="Delete sticky note"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(sticky.id);
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
      <textarea
        className="sticky-textarea nodrag"
        value={sticky.text}
        onChange={(e) => onChangeText(sticky.id, e.target.value)}
        placeholder="Jot an architectural note or TODO..."
      />
    </div>
  );
}

function ContractEdgeView({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<ContractRFEdge>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  const contract = data?.contract;
  const status = contract?.status ?? 'draft';
  const isSelected = Boolean(data?.isSelected);
  const dimmed = Boolean(data?.dimmed);
  const traceEvent = data?.traceEvent;
  const tracePulseNonce = data?.tracePulseNonce ?? 0;
  const isInspecting = Boolean(contract && data?.inspectingTraceId === contract.id);

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        className={`contract-edge-path ${status} ${isSelected ? 'selected' : ''} ${
          dimmed ? 'is-dimmed' : ''
        }`}
      />

      {traceEvent && tracePulseNonce > 0 && !dimmed && (
        <g key={`${traceEvent.id}-${tracePulseNonce}`}>
          {traceEvent.status === 'ok' ? (
            <circle r="5.5" className="trace-packet ok">
              <animateMotion
                dur="1.05s"
                begin={`${Math.max(0, (traceEvent.sequence - 1) * 0.35)}s`}
                repeatCount="1"
                fill="remove"
                path={edgePath}
              />
            </circle>
          ) : (
            <circle cx={labelX} cy={labelY - 22} r="6" className="trace-packet error" />
          )}
        </g>
      )}

      {contract && (
        <EdgeLabelRenderer>
          <div
            className={`edge-label-wrap nodrag nopan ${dimmed ? 'is-dimmed' : ''}`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className={`contract-edge-pill ${status} ${isSelected ? 'selected' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  data?.onSelectContract(contract.id);
                }}
                title={
                  contract.driftDetail
                    ? `Contract Drift: ${contract.driftDetail}`
                    : `${contract.name} (${contract.protocol})`
                }
              >
                {status === 'drift' && <AlertTriangle size={11} />}
                <span>{contract.name}</span>
              </button>

              {traceEvent && (
                <button
                  type="button"
                  className={`trace-badge-btn ${traceEvent.status}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    data?.onToggleInspectTrace(isInspecting ? null : contract.id);
                  }}
                  title="Inspect latest runtime payload trace"
                >
                  {traceEvent.status === 'error' ? 'Inspect Drift' : `${traceEvent.durationMs}ms`}
                </button>
              )}
            </div>

            {isInspecting && traceEvent && (
              <div
                className={`trace-popover ${traceEvent.status}`}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="trace-popover-head">
                  <strong>
                    {traceEvent.status === 'error'
                      ? 'Runtime Payload Rejected'
                      : 'Verified Runtime Payload'}
                  </strong>
                  <button
                    type="button"
                    className="sticky-delete"
                    onClick={() => data?.onToggleInspectTrace(null)}
                    aria-label="Close payload trace"
                  >
                    <X size={12} />
                  </button>
                </div>
                {traceEvent.errorMessage && (
                  <div className="trace-error-msg">{traceEvent.errorMessage}</div>
                )}
                <div className="field-label">Observed Payload</div>
                <pre className="trace-json">{JSON.stringify(traceEvent.payload, null, 2)}</pre>
                {traceEvent.expectedSchema && (
                  <>
                    <div className="field-label">Expected Contract</div>
                    <div className="code-chip">{traceEvent.expectedSchema}</div>
                  </>
                )}
              </div>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const NODE_TYPES = {
  component: ComponentNodeView,
  sticky: StickyNodeView,
};

const EDGE_TYPES = {
  contract: ContractEdgeView,
};

interface InkOverlayProps {
  strokes: InkStroke[];
  activeStroke: InkStroke | null;
  ghostPlan: SketchMaterializationPlan | null;
  tool: CanvasTool;
  onDeleteStroke: (id: string) => void;
}

function WorldInkOverlay({
  strokes,
  activeStroke,
  ghostPlan,
  tool,
  onDeleteStroke,
}: InkOverlayProps) {
  const { x, y, zoom } = useViewport();
  const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;

  if (allStrokes.length === 0 && !ghostPlan) return null;

  return (
    <svg className="world-ink-svg" aria-hidden="true">
      <g transform={`translate(${x}, ${y}) scale(${zoom})`}>
        {allStrokes.map((stroke) => {
          const outline = getStroke(stroke.points, {
            size: stroke.tool === 'arrow' ? 4.2 : 5,
            thinning: 0.45,
            smoothing: 0.55,
            streamline: 0.5,
          });
          const pathData = getSvgPathFromStroke(outline);
          const last = stroke.points[stroke.points.length - 1];
          const prev = stroke.points[Math.max(0, stroke.points.length - 4)];
          const angle =
            stroke.tool === 'arrow' && last && prev
              ? (Math.atan2(last[1] - prev[1], last[0] - prev[0]) * 180) / Math.PI
              : 0;

          return (
            <g
              key={stroke.id}
              className={tool === 'eraser' ? 'ink-stroke-erasable' : ''}
              style={{ pointerEvents: tool === 'eraser' ? 'all' : 'none' }}
              onClick={() => {
                if (tool === 'eraser') onDeleteStroke(stroke.id);
              }}
            >
              <path
                d={pathData}
                fill={stroke.tool === 'arrow' ? 'var(--accent)' : 'var(--ink-primary)'}
                fillOpacity={0.78}
              />
              {stroke.tool === 'arrow' && last && (
                <polygon
                  points="-11,-5 2,0 -11,5"
                  fill="var(--accent)"
                  transform={`translate(${last[0]}, ${last[1]}) rotate(${angle})`}
                />
              )}
            </g>
          );
        })}

        {ghostPlan &&
          ghostPlan.components.map((g) => (
            <g key={g.tempId} transform={`translate(${g.bounds.x}, ${g.bounds.y})`}>
              <rect
                width={g.bounds.width}
                height={g.bounds.height}
                rx={14}
                className="ghost-node-rect"
              />
              <text x={14} y={28} className="ghost-node-kind">
                {g.kind} · PROPOSED
              </text>
              <text x={14} y={54} className="ghost-node-title">
                {g.title}
              </text>
            </g>
          ))}
      </g>
    </svg>
  );
}

interface SpatialCanvasProps {
  graph: LatticeGraph;
  selection: SelectionTarget;
  onSelect: (target: SelectionTarget) => void;
  onMoveComponent: (id: string, position: { x: number; y: number }) => void;
  onMoveSticky: (id: string, position: { x: number; y: number }) => void;
  onUpdateStickyText: (id: string, text: string) => void;
  onUpdateStickyTone: (id: string, tone: StickyNoteData['tone']) => void;
  onDeleteSticky: (id: string) => void;
  onAddComponent: (title: string, kind: ComponentKind) => void;
  onMaterializeSketch: (plan: SketchMaterializationPlan) => void;
  onAddSticky: () => void;
  onConnectContract: (source: string, target: string) => void;
  onTidyLayout: () => void;
  onVerifyRepo: () => void;
  onSubmitLiveCheckout: (
    items: Array<{ sku: string; unitPriceCents: number; quantity: number }>
  ) => void;
  onOpenAltitude: (alt: Altitude, componentId: string) => void;
  onOpenGatesTab: () => void;
  lastTestRun: TestRunResult | null;
  liveTraces: ContractTraceEvent[];
  tracePulseNonce: number;
  isVerifying: boolean;
  focusNodeRequest: { nodeId: string; nonce: number } | null;
}

function SpatialCanvasInner({
  graph,
  selection,
  onSelect,
  onMoveComponent,
  onMoveSticky,
  onUpdateStickyText,
  onUpdateStickyTone,
  onDeleteSticky,
  onAddComponent,
  onMaterializeSketch,
  onAddSticky,
  onConnectContract,
  onTidyLayout,
  onVerifyRepo,
  onSubmitLiveCheckout,
  onOpenAltitude,
  onOpenGatesTab,
  lastTestRun,
  liveTraces,
  tracePulseNonce,
  isVerifying,
  focusNodeRequest,
}: SpatialCanvasProps) {
  const reactFlow = useReactFlow();
  const [sketchOpen, setSketchOpen] = useState(false);
  const [sketchName, setSketchName] = useState('');
  const [sketchKind, setSketchKind] = useState<ComponentKind>('Service');

  const [tool, setTool] = useState<CanvasTool>('select');
  const [lens, setLens] = useState<CanvasLens>('all');
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<InkStroke | null>(null);
  const [ghostPlan, setGhostPlan] = useState<SketchMaterializationPlan | null>(null);
  const [inspectingTraceId, setInspectingTraceId] = useState<string | null>(null);
  const isDrawingRef = useRef(false);

  // Determine which component IDs are highlighted under the active lens
  const lensHighlightSet = useMemo(() => {
    if (lens === 'all') return null;
    const set = new Set<string>();
    if (lens === 'drift') {
      for (const edge of graph.contracts) {
        if (edge.status === 'drift') {
          set.add(edge.source);
          set.add(edge.target);
        }
      }
      for (const comp of graph.components) {
        if (comp.status === 'drift') set.add(comp.id);
      }
    } else if (lens === 'blast') {
      const targetAgent =
        graph.agents.find((a) => a.status === 'waiting_gate' || a.status === 'active') ??
        graph.agents[0];
      if (targetAgent) {
        set.add(targetAgent.targetNodeId);
        for (const item of targetAgent.blastRadius) {
          set.add(item);
        }
      }
    }
    return set;
  }, [graph.agents, graph.components, graph.contracts, lens]);

  const traceByContract = useMemo(() => {
    const map = new Map<string, ContractTraceEvent>();
    for (const tr of liveTraces) {
      map.set(tr.contractId, tr);
    }
    return map;
  }, [liveTraces]);

  const nodes: CanvasNode[] = useMemo(() => {
    const componentNodes: ComponentRFNode[] = graph.components.map((comp) => ({
      id: comp.id,
      type: 'component',
      position: comp.position,
      selected: selection?.type === 'component' && selection.id === comp.id,
      data: {
        component: comp,
        agents: graph.agents,
        dimmed: lensHighlightSet ? !lensHighlightSet.has(comp.id) : false,
        onOpenAltitude,
        onSubmitLiveCheckout,
      },
    }));

    const stickyNodes: StickyRFNode[] = graph.stickies.map((sticky) => ({
      id: sticky.id,
      type: 'sticky',
      position: sticky.position,
      selected: selection?.type === 'sticky' && selection.id === sticky.id,
      data: {
        sticky,
        dimmed: lens !== 'all',
        onChangeText: onUpdateStickyText,
        onChangeTone: onUpdateStickyTone,
        onDelete: onDeleteSticky,
      },
    }));

    return [...componentNodes, ...stickyNodes];
  }, [
    graph.components,
    graph.stickies,
    graph.agents,
    selection,
    lens,
    lensHighlightSet,
    onOpenAltitude,
    onSubmitLiveCheckout,
    onUpdateStickyText,
    onUpdateStickyTone,
    onDeleteSticky,
  ]);

  const edges: ContractRFEdge[] = useMemo(
    () =>
      graph.contracts.map((contract) => ({
        id: contract.id,
        source: contract.source,
        target: contract.target,
        type: 'contract',
        data: {
          contract,
          isSelected: selection?.type === 'contract' && selection.id === contract.id,
          dimmed: lensHighlightSet
            ? !(lensHighlightSet.has(contract.source) && lensHighlightSet.has(contract.target))
            : false,
          traceEvent: traceByContract.get(contract.id),
          tracePulseNonce,
          inspectingTraceId,
          onToggleInspectTrace: setInspectingTraceId,
          onSelectContract: (id: string) => onSelect({ type: 'contract', id }),
        },
      })),
    [
      graph.contracts,
      selection,
      lensHighlightSet,
      traceByContract,
      tracePulseNonce,
      inspectingTraceId,
      onSelect,
    ]
  );

  useEffect(() => {
    if (!focusNodeRequest) return;
    const targetComp = graph.components.find((c) => c.id === focusNodeRequest.nodeId);
    if (!targetComp) return;
    reactFlow.setCenter(targetComp.position.x + 134, targetComp.position.y + 72, {
      zoom: 1.08,
      duration: 420,
    });
  }, [focusNodeRequest, graph.components, reactFlow]);

  // Canvas tool keyboard shortcuts (V/D/A/E/Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'v' || key === 'escape') {
        setTool('select');
        setGhostPlan(null);
      } else if (key === 'd') setTool('draw');
      else if (key === 'a') setTool('arrow');
      else if (key === 'e') setTool('eraser');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleNodesChange: OnNodesChange<CanvasNode> = (changes) => {
    for (const change of changes.getByType('position')) {
      if (change.position) {
        const isComp = graph.components.some((c) => c.id === change.id);
        if (isComp) {
          onMoveComponent(change.id, change.position);
        } else {
          onMoveSticky(change.id, change.position);
        }
      }
    }
  };

  const handleConnect = (connection: Connection) => {
    if (connection.source && connection.target && connection.source !== connection.target) {
      onConnectContract(connection.source, connection.target);
    }
  };

  const handleCreateComponent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sketchName.trim() || `New ${sketchKind}`;
    onAddComponent(cleaned, sketchKind);
    setSketchName('');
    setSketchOpen(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'draw' && tool !== 'arrow') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    isDrawingRef.current = true;
    setGhostPlan(null);
    setActiveStroke({
      id: `ink-${Date.now().toString(36)}`,
      tool,
      points: [[pt.x, pt.y, e.pressure || 0.5]],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingRef.current || !activeStroke) return;
    const pt = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    setActiveStroke((prev) =>
      prev ? { ...prev, points: [...prev.points, [pt.x, pt.y, e.pressure || 0.5]] } : null
    );
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current || !activeStroke) return;
    isDrawingRef.current = false;
    if (activeStroke.points.length >= 3) {
      setStrokes((prev) => [...prev, activeStroke]);
    }
    setActiveStroke(null);
  };

  const handlePreviewMaterialize = () => {
    const plan = interpretFreehandSketch(strokes, graph.components);
    setGhostPlan(plan);
    setTool('select');
  };

  const handleAcceptGhostPlan = () => {
    if (!ghostPlan) return;
    onMaterializeSketch(ghostPlan);
    setStrokes((prev) => prev.filter((s) => !ghostPlan.strokeIds.includes(s.id)));
    setGhostPlan(null);
  };

  const driftCount = graph.contracts.filter((c) => c.status === 'drift').length;
  const pendingGates = graph.decisionGates.filter((g) => g.status === 'pending').length;

  return (
    <div className="canvas-wrapper">
      <div className="canvas-hud">
        {driftCount > 0 || pendingGates > 0 ? (
          <button
            type="button"
            className="hud-pill drift"
            onClick={onOpenGatesTab}
            title="Inspect pending Decision Gate"
          >
            <AlertTriangle size={13} />
            <span>
              {driftCount} drift · {pendingGates} Gate pending
            </span>
          </button>
        ) : (
          <div className="hud-pill ok">
            <CheckCircle2 size={13} />
            <span>All contracts verified</span>
          </div>
        )}

        {lastTestRun && (
          <div className="hud-pill">
            <span>
              Tests: {lastTestRun.passed}/{lastTestRun.total} passing
            </span>
          </div>
        )}

        <div className="lens-switcher" role="group" aria-label="Canvas visibility lens">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'drift', label: 'Drift' },
              { id: 'blast', label: 'Blast Radius' },
            ] as Array<{ id: CanvasLens; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`lens-btn ${lens === item.id ? 'active' : ''}`}
              onClick={() => setLens(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={handleNodesChange}
        onConnect={handleConnect}
        onNodeClick={(_event, node) => {
          if (node.type === 'component') {
            onSelect({ type: 'component', id: node.id });
          } else {
            onSelect({ type: 'sticky', id: node.id });
          }
        }}
        onEdgeClick={(_event, edge) => {
          onSelect({ type: 'contract', id: edge.id });
        }}
        onPaneClick={() => {
          onSelect(null);
          setInspectingTraceId(null);
        }}
        panOnDrag={tool === 'select'}
        selectionOnDrag={false}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.45}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.4}
          color="var(--bg-canvas-dot)"
        />
        <Controls position="bottom-left" showInteractive={false} />
        <WorldInkOverlay
          strokes={strokes}
          activeStroke={activeStroke}
          ghostPlan={ghostPlan}
          tool={tool}
          onDeleteStroke={(id) => setStrokes((prev) => prev.filter((s) => s.id !== id))}
        />
      </ReactFlow>

      {(tool === 'draw' || tool === 'arrow') && (
        <div
          className="ink-capture-overlay"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <div className="ink-mode-hint">
            {tool === 'draw'
              ? 'Freehand Box Mode — draw rough component boxes, then click Materialize'
              : 'Arrow Mode — draw a line between two boxes to wire a typed contract'}
          </div>
        </div>
      )}

      <div className="canvas-dock-anchor">
        {ghostPlan && (
          <div className="ghost-confirm-bar">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <strong>
                Materialize Preview: {ghostPlan.components.length} component
                {ghostPlan.components.length === 1 ? '' : 's'}, {ghostPlan.contracts.length}{' '}
                contract{ghostPlan.contracts.length === 1 ? '' : 's'}
              </strong>
              <span className="mc-subtitle">
                {ghostPlan.components.length === 0 && ghostPlan.contracts.length === 0
                  ? 'Try drawing a larger closed box or an arrow between two components.'
                  : ghostPlan.components.map((c) => `${c.title} (${c.kind})`).join(' · ') ||
                    ghostPlan.contracts.map((e) => `${e.sourceLabel} → ${e.targetLabel}`).join(' · ')}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setGhostPlan(null)}
              >
                Discard
              </button>
              <button
                type="button"
                className="icon-btn primary"
                disabled={ghostPlan.components.length === 0 && ghostPlan.contracts.length === 0}
                onClick={handleAcceptGhostPlan}
              >
                <Check size={13} />
                <span>Accept</span>
              </button>
            </div>
          </div>
        )}

        {sketchOpen && (
          <form className="sketch-popover" onSubmit={handleCreateComponent}>
            <div className="sketch-popover-title">
              <span>Quick Component</span>
              <button
                type="button"
                className="sticky-delete"
                onClick={() => setSketchOpen(false)}
                aria-label="Close sketch popover"
              >
                <X size={14} />
              </button>
            </div>
            <div className="sketch-kinds">
              {(['UI', 'Service', 'Data', 'Worker'] as ComponentKind[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={`sketch-kind-btn ${sketchKind === kind ? 'active' : ''}`}
                  onClick={() => setSketchKind(kind)}
                >
                  {kind}
                </button>
              ))}
            </div>
            <input
              id="sketch-component-name"
              type="text"
              className="field-input"
              placeholder="e.g. Fraud Guard, Billing UI..."
              value={sketchName}
              onChange={(e) => setSketchName(e.target.value)}
              autoFocus
            />
            <button id="sketch-component-submit" type="submit" className="icon-btn primary">
              <Plus size={13} />
              <span>Place on Canvas</span>
            </button>
          </form>
        )}

        <div className="floating-dock" role="toolbar" aria-label="Canvas actions">
          <button
            type="button"
            className={`dock-btn icon-only ${tool === 'select' ? 'accent' : ''}`}
            onClick={() => setTool('select')}
            title="Select / Pan (V)"
          >
            <MousePointer2 size={14} />
          </button>
          <button
            id="dock-draw-btn"
            type="button"
            className={`dock-btn icon-only ${tool === 'draw' ? 'accent' : ''}`}
            onClick={() => {
              setSketchOpen(false);
              setTool((t) => (t === 'draw' ? 'select' : 'draw'));
            }}
            title="Freehand Draw Box (D)"
          >
            <PenTool size={14} />
          </button>
          <button
            id="dock-arrow-btn"
            type="button"
            className={`dock-btn icon-only ${tool === 'arrow' ? 'accent' : ''}`}
            onClick={() => {
              setSketchOpen(false);
              setTool((t) => (t === 'arrow' ? 'select' : 'arrow'));
            }}
            title="Freehand Contract Arrow (A)"
          >
            <ArrowUpRight size={14} />
          </button>
          {strokes.length > 0 && (
            <>
              <button
                type="button"
                className={`dock-btn icon-only ${tool === 'eraser' ? 'accent' : ''}`}
                onClick={() => setTool((t) => (t === 'eraser' ? 'select' : 'eraser'))}
                title="Erase Stroke (E)"
              >
                <Eraser size={14} />
              </button>
              <button
                id="dock-materialize-btn"
                type="button"
                className="dock-btn accent"
                onClick={handlePreviewMaterialize}
                title="Convert drawn ink strokes into Lattice components & contracts"
              >
                <Sparkles size={14} />
                <span>Materialize ({strokes.length})</span>
              </button>
            </>
          )}

          <div className="dock-divider" />

          <button
            id="dock-sketch-btn"
            type="button"
            className={`dock-btn ${sketchOpen ? 'accent' : ''}`}
            onClick={() => {
              setTool('select');
              setSketchOpen((v) => !v);
            }}
          >
            <Box size={14} />
            <span>Component</span>
          </button>

          <button
            id="dock-sticky-btn"
            type="button"
            className="dock-btn"
            onClick={() => {
              setTool('select');
              onAddSticky();
            }}
          >
            <StickyNote size={14} />
            <span>Sticky</span>
          </button>

          <div className="dock-divider" />

          <button
            id="dock-verify-btn"
            type="button"
            className="dock-btn accent"
            onClick={onVerifyRepo}
            disabled={isVerifying}
          >
            <Play size={14} />
            <span>{isVerifying ? 'Verifying…' : 'Verify Repo'}</span>
          </button>

          <button
            id="dock-tidy-btn"
            type="button"
            className="dock-btn"
            onClick={() => {
              onTidyLayout();
              window.setTimeout(() => reactFlow.fitView({ padding: 0.22, duration: 360 }), 40);
            }}
          >
            <LayoutGrid size={14} />
            <span>Tidy</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function SpatialCanvas(props: SpatialCanvasProps) {
  return (
    <ReactFlowProvider>
      <SpatialCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
