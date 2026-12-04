export type ComponentKind = 'UI' | 'Service' | 'Data' | 'Worker';

export type Altitude = 1 | 2 | 3;

export type ThemeMode = 'light' | 'dark';

export type WorkspaceMode = 'daemon' | 'virtual';

export type SidebarTab = 'chat' | 'agents' | 'inspector' | 'gates';

export type CanvasTool = 'select' | 'draw' | 'arrow' | 'eraser';

export type CanvasLens = 'all' | 'drift' | 'blast';

export interface Invariant {
  id: string;
  text: string;
  status: 'verified' | 'violated' | 'draft';
}

export interface ComponentNodeData {
  id: string;
  title: string;
  kind: ComponentKind;
  summary: string;
  position: { x: number; y: number };
  files: string[];
  intent: string;
  invariants: Invariant[];
  status: 'healthy' | 'drift' | 'syncing';
}

export interface ContractEdgeData {
  id: string;
  source: string;
  target: string;
  name: string;
  protocol: string;
  status: 'verified' | 'drift' | 'draft';
  schema: string;
  driftDetail?: string;
}

export interface StickyNoteData {
  id: string;
  text: string;
  position: { x: number; y: number };
  tone: 'butter' | 'sage' | 'terracotta';
}

export interface AgentStep {
  id: string;
  label: string;
  status: 'done' | 'active' | 'pending';
}

export interface AgentTask {
  id: string;
  name: string;
  role: string;
  status: 'active' | 'paused' | 'waiting_gate' | 'completed';
  targetNodeId: string;
  accent: string;
  blastRadius: string[];
  steps: AgentStep[];
  logs: string[];
}

export interface GateOption {
  id: string;
  label: string;
  description: string;
  impactedFiles: string[];
}

export interface DecisionGate {
  id: string;
  title: string;
  severity: 'high' | 'medium';
  status: 'pending' | 'approved' | 'dismissed';
  resolvedOptionId?: string;
  resolvedAt?: string;
  contractId: string;
  sourceNodeId: string;
  targetNodeId: string;
  summary: string;
  conflictLeft: {
    component: string;
    file: string;
    snippet: string;
  };
  conflictRight: {
    component: string;
    file: string;
    snippet: string;
  };
  recommendedOptionId: string;
  options: GateOption[];
}

export interface LatticeGraph {
  version: string;
  workspaceName: string;
  components: ComponentNodeData[];
  contracts: ContractEdgeData[];
  stickies: StickyNoteData[];
  agents: AgentTask[];
  decisionGates: DecisionGate[];
}

export interface ContractTraceEvent {
  id: string;
  contractId: string;
  sequence: number;
  durationMs: number;
  payload: Record<string, unknown>;
  expectedSchema?: string;
  status: 'ok' | 'error';
  errorMessage?: string;
}

export interface InkStroke {
  id: string;
  tool: 'draw' | 'arrow';
  points: Array<[number, number, number]>;
}

export interface GhostComponentProposal {
  tempId: string;
  title: string;
  kind: ComponentKind;
  position: { x: number; y: number };
  bounds: { x: number; y: number; width: number; height: number };
}

export interface GhostContractProposal {
  tempId: string;
  sourceId: string;
  sourceLabel: string;
  targetId: string;
  targetLabel: string;
  name: string;
}

export interface SketchMaterializationPlan {
  components: GhostComponentProposal[];
  contracts: GhostContractProposal[];
  strokeIds: string[];
}

export interface EphemeralSliceNode {
  componentId: string;
  title: string;
  kind: ComponentKind;
  file: string;
  line: number;
  symbol: string;
  roleSummary: string;
  status: ComponentNodeData['status'];
}

export interface EphemeralSliceEdge {
  id: string;
  sourceId: string;
  targetId: string;
  contractId?: string;
  contractName: string;
  explanation: string;
  status: ContractEdgeData['status'];
}

export interface EphemeralSlice {
  id: string;
  query: string;
  createdAt: string;
  pinned: boolean;
  answerSummary: string;
  nodes: EphemeralSliceNode[];
  edges: EphemeralSliceEdge[];
}

export interface TestCaseResult {
  index: number;
  name: string;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface TestRunResult {
  ok: boolean;
  passed: number;
  failed: number;
  total: number;
  durationMs: number;
  tapOutput: string;
  cases: TestCaseResult[];
  traces?: ContractTraceEvent[];
  ranAt: string;
  runner: 'node --test' | 'virtual-tap-runner';
}

export interface WorkspaceSnapshot {
  mode: WorkspaceMode;
  graph: LatticeGraph;
  files: Record<string, string>;
  baselineFiles: Record<string, string>;
  lastTestRun: TestRunResult | null;
}

export type SelectionTarget =
  | { type: 'component'; id: string }
  | { type: 'contract'; id: string }
  | { type: 'sticky'; id: string }
  | null;

export interface DraftSpecProposal {
  id: string;
  mode: 'new_component' | 'refine_component';
  targetComponentId?: string;
  title: string;
  kind: ComponentKind;
  summary: string;
  intent: string;
  invariants: string[];
  contract?: {
    sourceId: string;
    targetId?: string;
    name: string;
    protocol: string;
    schema: string;
  };
  status: 'draft' | 'applied';
}

export interface ChatAction {
  label: string;
  type:
    | 'focus_node'
    | 'open_altitude'
    | 'approve_gate'
    | 'spawn_slice'
    | 'verify_repo'
    | 'sync_agent'
    | 'open_gates';
  payload?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  contextLabel?: string;
  actions?: ChatAction[];
  draftSpec?: DraftSpecProposal;
}
