export type ComponentKind = 'UI' | 'Service' | 'Data' | 'Worker';

export type Altitude = 1 | 2 | 3;

export type ThemeMode = 'light' | 'dark';

export type WorkspaceMode = 'daemon' | 'virtual';

export type SidebarTab = 'agents' | 'inspector' | 'gates';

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
