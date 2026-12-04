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
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Cog,
  Cpu,
  Database,
  LayoutGrid,
  Monitor,
  Play,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AgentTask,
  Altitude,
  ComponentKind,
  ComponentNodeData,
  ContractEdgeData,
  LatticeGraph,
  SelectionTarget,
  StickyNoteData,
  TestRunResult,
} from '../types/lattice';

interface ComponentRFData extends Record<string, unknown> {
  component: ComponentNodeData;
  agents: AgentTask[];
  onOpenAltitude: (alt: Altitude, componentId: string) => void;
}

interface StickyRFData extends Record<string, unknown> {
  sticky: StickyNoteData;
  onChangeText: (id: string, text: string) => void;
  onChangeTone: (id: string, tone: StickyNoteData['tone']) => void;
  onDelete: (id: string) => void;
}

interface ContractRFData extends Record<string, unknown> {
  contract: ContractEdgeData;
  isSelected: boolean;
  onSelectContract: (id: string) => void;
}

type ComponentRFNode = Node<ComponentRFData, 'component'>;
type StickyRFNode = Node<StickyRFData, 'sticky'>;
type CanvasNode = ComponentRFNode | StickyRFNode;
type ContractRFEdge = Edge<ContractRFData, 'contract'>;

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
  const { component, agents, onOpenAltitude } = data;
  const activeAgents = agents.filter(
    (a) => a.targetNodeId === component.id && a.status !== 'completed'
  );
  const violatedCount = component.invariants.filter((i) => i.status === 'violated').length;

  return (
    <div
      className={`lattice-node ${selected ? 'selected' : ''} ${
        component.status === 'drift' ? 'is-drift' : ''
      }`}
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

      <div className="node-footer">
        <span>
          {component.files.length} {component.files.length === 1 ? 'file' : 'files'} ·{' '}
          {violatedCount > 0
            ? `${violatedCount} violated`
            : `${component.invariants.length} invariants`}
        </span>
        <div className="node-footer-actions">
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
  const { sticky, onChangeText, onChangeTone, onDelete } = data;
  const tones: Array<{ key: StickyNoteData['tone']; swatch: string }> = [
    { key: 'butter', swatch: '#f3d977' },
    { key: 'sage', swatch: '#a8cca8' },
    { key: 'terracotta', swatch: '#e7b19b' },
  ];

  return (
    <div className={`sticky-node ${sticky.tone} ${selected ? 'selected' : ''}`}>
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

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        className={`contract-edge-path ${status} ${isSelected ? 'selected' : ''}`}
      />
      {contract && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className={`contract-edge-pill nodrag nopan ${status} ${
              isSelected ? 'selected' : ''
            }`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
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
  onAddSticky: () => void;
  onConnectContract: (source: string, target: string) => void;
  onTidyLayout: () => void;
  onVerifyRepo: () => void;
  onOpenAltitude: (alt: Altitude, componentId: string) => void;
  onOpenGatesTab: () => void;
  lastTestRun: TestRunResult | null;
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
  onAddSticky,
  onConnectContract,
  onTidyLayout,
  onVerifyRepo,
  onOpenAltitude,
  onOpenGatesTab,
  lastTestRun,
  isVerifying,
  focusNodeRequest,
}: SpatialCanvasProps) {
  const reactFlow = useReactFlow();
  const [sketchOpen, setSketchOpen] = useState(false);
  const [sketchName, setSketchName] = useState('');
  const [sketchKind, setSketchKind] = useState<ComponentKind>('Service');

  const nodes: CanvasNode[] = useMemo(() => {
    const componentNodes: ComponentRFNode[] = graph.components.map((comp) => ({
      id: comp.id,
      type: 'component',
      position: comp.position,
      selected: selection?.type === 'component' && selection.id === comp.id,
      data: {
        component: comp,
        agents: graph.agents,
        onOpenAltitude,
      },
    }));

    const stickyNodes: StickyRFNode[] = graph.stickies.map((sticky) => ({
      id: sticky.id,
      type: 'sticky',
      position: sticky.position,
      selected: selection?.type === 'sticky' && selection.id === sticky.id,
      data: {
        sticky,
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
    onOpenAltitude,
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
          onSelectContract: (id: string) => onSelect({ type: 'contract', id }),
        },
      })),
    [graph.contracts, selection, onSelect]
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
              {driftCount} contract drift · {pendingGates} Decision Gate pending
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
        onPaneClick={() => onSelect(null)}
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
      </ReactFlow>

      <div className="canvas-dock-anchor">
        {sketchOpen && (
          <form className="sketch-popover" onSubmit={handleCreateComponent}>
            <div className="sketch-popover-title">
              <span>Sketch Component</span>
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
            id="dock-sketch-btn"
            type="button"
            className={`dock-btn ${sketchOpen ? 'accent' : ''}`}
            onClick={() => setSketchOpen((v) => !v)}
          >
            <Box size={14} />
            <span>Sketch Component</span>
          </button>

          <button
            id="dock-sticky-btn"
            type="button"
            className="dock-btn"
            onClick={onAddSticky}
          >
            <StickyNote size={14} />
            <span>Sticky Note</span>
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
