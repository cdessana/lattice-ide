# Lattice IDE — Product & Technical Specification (v1.0)

**Status:** Approved (v1.0)  
**Scope:** TypeScript / JavaScript Repositories (100–5,000 files)  
**Positioning:** AI-First Spatial Control Plane over any Git Repository

---

## 1. Executive Summary & Design Philosophy

Traditional IDEs (VS Code, IntelliJ) were designed around the **text cursor** and the **hierarchical file tree**—both optimized for humans typing syntax line by line. In an AI-first engineering workflow, developers spend far less time typing implementation code and far more time:

1. Shaping **system topology and component boundaries**,
2. Defining **typed contracts and behavioral invariants**,
3. Understanding **what multiple concurrent AI agents are doing** and their blast radius,
4. Deep-diving into unfamiliar parts of large codebases to verify behavior or fix the hard last 10%.

**Lattice IDE** is a **Spatial Control Plane** that sits cleanly on top of any existing Git repository. It does **not** aim to replace every extension in VS Code; instead, it pairs harmoniously with existing editors/CLIs while owning architecture visualization, sketch-to-code authoring, cross-service contract verification, and agent supervision—with a native Monaco code escape hatch built in whenever you need to drop directly into source.

### Core Architectural Principles

1. **The Golden Boundary Rule:** The spatial canvas operates strictly at the **component, contract, and invariant altitude**—never statement-level control flow (`if`/`for`/variables). Humans own the boxes, arrows, constraints, and decision gates; AI agents own the code inside each box.
2. **AST/LSP for Facts, AI for Meaning:** Never let an LLM hallucinate imports, callers, or file structure. Deterministic tools (TypeScript Compiler API, `git`, schema validators, test runners) establish ground truth; LLMs cluster, summarize, synthesize code, and interpret freehand sketches over verified facts.
3. **Contracts Are Executable, Not Decorative:** Every cross-component edge links to a machine-enforceable schema (TypeScript type / Zod schema) and automated tests so drift is caught deterministically.
4. **Dual-Mode Architecture:** Every core UX workflow runs natively against a local Git repository via the Lattice Daemon (`server/`) *and* degrades cleanly to a zero-backend **Virtual Workspace** for static demos (GitHub Pages).

---

## 2. Scope, Target Scale & Non-Goals

### In Scope (v1.0)
- **Language & Scale:** TypeScript and JavaScript repositories ranging from small prototypes (~10 files) up to medium-to-large production monorepos (**100–5,000 files**).
- **3-Altitude Semantic Zoom:** Spatial Canvas (`1`), Intent & Contracts (`2`), Monaco Code/Diff Escape Hatch (`3`).
- **Brownfield Sync:** AST-based repository scanner (`lattice scan`) and live `chokidar` / `git` reconciliation so `.lattice/graph.json` never goes stale.
- **Scale Controls:** Hierarchical domain sub-boards + task-scoped Blast-Radius Lenses.
- **Freehand Excalidraw-Style Sketching:** Direct ink layer on Altitude 1 with **Materialize Sketch** (ghost preview → live components, contracts, or scoped agent instructions).
- **Question-Driven Ephemeral Boards:** *"Ask → Spawn a Slice"* for AI-assisted deep diving across large repositories, pinnable as Living Tours.
- **Live Runtime Traces & Interactive UI Previews:** Animated payload packets across contract edges during verification, mid-edge drift inspection, and live mini-previews inside `UI` component cards.
- **Pluggable Agent Mission Control & Decision Gates:** Real verify-and-repair coding loop with strict blast-radius enforcement and mandatory human Decision Gates on cross-boundary changes.

### Out of Scope for v1.0 (Deferred to v1.1+)
- Polyglot AST/LSP indexing for Python, Go, Rust, or Java (architecture will keep the scanner interface language-pluggable, but v1.0 ships TS/JS first).
- Full IDE plugin/extension marketplace or integrated debugger (DAP).
- Altitude 2.5 AI semantic file folding & `git blame` "Why does this exist?" panels (planned for v1.1).
- Speculative multi-branch `git worktree` agent tournaments (planned for v1.1).
- Multi-user real-time CRDT collaboration on the canvas.

---

## 3. Core Interaction Model — 3-Altitude Semantic Zoom

Users switch altitudes via the top bar, keyboard shortcuts (`1`, `2`, `3`), or contextual jump buttons on any node, edge, or agent card.

### Altitude 1 — Spatial Architecture Board
- **Canvas Engine:** `@xyflow/react` layered with a viewport-synced freehand SVG ink canvas (`perfect-freehand`).
- **Node Types:**
  - **Component Cards (`UI` | `Service` | `Data` | `Worker`):** Display role badge, health/drift status, file & invariant counts, pulsing live agent presence chips, and quick jumps to Altitude 2/3.
  - **Domain Group Cards (for 15+ node repos):** Collapse a cluster of related modules (e.g., `Billing`, `Auth`, `Checkout`) into one summary card showing aggregate health and external boundary contracts. Double-clicking enters the domain's sub-board with breadcrumb navigation (`repo / Billing`).
  - **Editable Sticky Notes:** Freeform archival notes (butter, sage, terracotta tones) for human rationale, audit reminders, or agent instructions when lassoed.
- **Typed Contract Edges:** Render contract name, protocol, and live verification state (`verified`, `draft`, or animated dashed `drift` with warning beacon).
- **Canvas Lenses (HUD Controls):**
  - `All` — Current board/domain view.
  - `Drift & Gates` — Isolates failing/drifting contracts and affected components.
  - `Blast Radius` — Highlights only nodes/edges touched by the selected agent, PR, or Decision Gate.
- **Floating Bottom Dock:** `Select (V)`, `Draw (D)`, `Arrow (A)`, `Lasso (L)`, `Eraser (E)`, `Materialize (M)`, `Sticky Note`, `Verify Repo`, and `Tidy`.

### Altitude 2 — Intent & Executable Contracts
- **Natural-Language Intent Spec:** Editable prose describing *what* the component guarantees (not line-by-line implementation).
- **System Invariants:** Structured assertions (`verified` | `violated` | `draft`) mapped to automated test assertions where possible.
- **Executable Contract Panel:** Lists incoming/outgoing contracts with their actual TypeScript/Zod schema source, producer/consumer symbols, and latest validation status.
- **Actions:** `Sync Agent` (synthesizes/updates code inside this component's blast radius to satisfy edited intent/invariants) and `Open Schema`.

### Altitude 3 — Native Code & Diff Escape Hatch
- **Editor:** Lazy-loaded `@monaco-editor/react` with TypeScript/JavaScript syntax highlighting, inline diagnostics, `Cmd/Ctrl+S` save-and-verify, and native side-by-side / inline `DiffEditor` against baseline or `HEAD`.
- **Spatial Call-Trail Strip:** Replaces flat tab clutter when navigating symbols (`cart.js:buildOrderPayload → ledger.js:recordOrder → repository.js:append`), keeping your mental call stack visible.
- **Verification Console:** Real `node --test --test-reporter=tap` + `tsc --noEmit` output with clickable file/line jump links.

---

## 4. Flagship v1.0 Workflows

### 4.1 Freehand Sketch Layer → "Materialize Sketch"

Developers should be able to think spatially with rough strokes before naming files or schemas.

1. **Drawing:** Switch to `Draw (D)`, `Arrow (A)`, or `Lasso (L)` in the floating dock and sketch directly over the live architecture canvas. Strokes are stored in world coordinates so they stay anchored while panning/zooming.
2. **Interpretation (`Materialize Sketch`):**
   - **Closed shapes** (rectangles, rounded boxes, ovals) → proposed `ComponentNodeData` (role inferred from nearby sticky text, label keywords like `"UI"`, `"DB"`, `"Queue"`, or spatial column).
   - **Directional strokes** starting near Component A and ending near Component B → proposed `ContractEdgeData`.
   - **Lasso loops** enclosing existing component(s) + a sticky note or prompt → proposed **Scoped Agent Task** targeting strictly those encircled components.
   - **Dual Engine:** Uses a fast zero-key geometric heuristic interpreter by default (works offline and on GitHub Pages); upgrades to a multimodal LLM interpreter when an API key / daemon LLM provider is configured.
3. **Ghost Preview & Commit:** Proposed additions render as translucent dashed "ghost" nodes/edges with `Accept`, `Edit`, and `Discard` actions. Accepting updates `.lattice/graph.json`, scaffolds initial module + contract schema files, and optionally dispatches an agent to implement the component.

### 4.2 Question-Driven Ephemeral Boards ("Ask → Spawn a Slice")

Solving the large-repository deep-diving problem (100–5,000 files) without drowning the user in a 200-node diagram.

1. **Entry Point:** Press `Cmd/Ctrl+K` from any altitude and ask a natural-language architecture or debugging question (e.g., *"How does checkout money flow from the UI to payment settlement?"* or *"Which services break if I rename `orderId`?"*).
2. **Retrieval & Grounded Tracing Pipeline:**
   - **Step 1 (Candidate Discovery):** Combine local incremental symbol index (`.lattice/index.json` built with TypeScript Compiler API) + `ripgrep` keyword hits + semantic/LLM ranking over cached module summaries.
   - **Step 2 (Deterministic Path Construction):** Trace real AST call/import chains between discovered symbols so every edge on the slice corresponds to an actual import, function call, or HTTP/queue boundary in the codebase.
   - **Step 3 (AI Narrative Synthesis):** Annotate each node with a 1-sentence role in answering the question and label each edge with *why* data flows across it, plus exact `file:startLine-endLine` citations.
3. **Ephemeral Canvas Presentation:**
   - Opens as a closable tab above Altitude 1 (e.g., `Slice: Checkout Money Flow ×`) laid out cleanly left-to-right (max 4–12 focused cards).
   - Clicking any card or edge opens the exact cited line range in Altitude 3 with the Spatial Call-Trail pre-populated.
   - **Pin as Living Tour:** Developers can save high-value slices into `.lattice/tours/<slug>.json` so teammates (or onboarding docs) get an interactive architecture walkthrough that automatically warns if underlying code drifts.

### 4.3 Live Runtime Trace Overlay & Interactive UI Previews

Making system behavior tangible directly on the spatial board.

1. **Contract Trace Capture:**
   - During **Verify Repo** (or live UI preview submissions), the test harness captures structured `ContractTraceEvent` records per contract boundary (`contractId`, `payload`, `status`, `errorMessage`, `durationMs`).
2. **Animated Edge Packets:**
   - Packets animate sequentially along the SVG bezier paths of triggered contracts.
   - **Passing trace:** Packet glides across in emerald and briefly pulses the target component card.
   - **Failing trace (e.g., `ContractDriftError`):** Packet halts at the midpoint of the contract edge with an amber/vermilion indicator and opens a clickable **Payload Inspector Popover** comparing actual runtime JSON (`{ totalAmount: 19.99 }`) against the expected contract schema (`{ amountCents: integer }`).
3. **Interactive Mini-Preview on `UI` Nodes:**
   - `UI` component cards expose a `Live Preview` toggle rendering a lightweight interactive widget wired directly to the component's real exported builder/handler (e.g., a compact cart widget on `Checkout UI`).
   - Triggering an action inside the preview card executes the real pipeline (`Checkout UI → Orders Ledger → Ledger Store → Payments Worker`) and animates the live packet trace across the canvas in real time.

### 4.4 Spec-Driven Prompt Space, Agent Mission Control & Decision Gates

Supervising concurrent agents by intent and exception—anchored by a **Spec-Driven Development (SDD)** prompt loop so developers refine *specifications* with AI before agents touch code.

- **Spec-Driven Loop (`Prompt → Draft Spec → Human Approval → Materialize & Code`):**
  - Instead of prompting an AI to blindly spray code across files, developers write natural-language prompts in **Spec Mode** (inside Mission Control's **Prompt/Chat** tab or inline at the top of **Altitude 2**).
  - The AI generates a structured, reviewable **Draft Specification** containing:
    - Component role & target boundary (`UI` | `Service` | `Data` | `Worker`),
    - Natural-language **Intent**,
    - Verifiable **System Invariants**,
    - Proposed **Typed Contract** schema and upstream/downstream edges.
  - Only when the developer edits/approves the spec does Lattice materialize the component/contracts onto Altitude 1, persist the spec to `.lattice/graph.json`, and dispatch agents to synthesize code & tests in Altitude 3.
- **Prompt / Chat Tab (Dual Mode: `Spec Mode` & `Direct`):** Automatically attaches the active spatial selection (`@Checkout UI`, `@submitOrder`, or `Whole Workspace`) as context—no manual file path pasting. Supports both Spec-Driven drafting and direct workspace actions (spawning slices, diagnosing drift, running tests, or triggering Decision Gates) via inline action chips.
- **Agents Tab:** Shows each active/paused/blocked agent with intent-level step checklists, declared **Blast Radius** (explicit list of allowed components & files), live timestamped logs, Pause/Resume/Cancel controls, and `Focus on Canvas`.
- **Verify-and-Repair Loop (max 3 iterations):**
  1. Agent receives scoped context (target component's intent, invariants, source files, adjacent executable contract schemas, and latest test failures).
  2. Agent proposes edits confined to its declared blast radius.
  3. Daemon executes `tsc --noEmit` + `node --test --test-reporter=tap`.
  4. If green and in-scope → writes changes, broadcasts live diffs, and marks verified.
- **Hard Blast-Radius Gatekeeping:** If resolving an issue requires modifying a shared contract or editing a file owned by another component, the agent **must halt** and raise a **Decision Gate** presenting:
  - The exact conflicting producer/consumer snippets,
  - Two or more resolution strategies with impacted file lists and live diff previews,
  - One-click **Approve, Rewrite & Verify** which applies the chosen patch, clears edge drift, and streams updated test + trace results.

---

## 5. Data Model & `.lattice/` Repository Artifacts

All Lattice metadata is human-readable, git-friendly, and lives under `.lattice/` at the repository root.

```text
<repo-root>/
├── .lattice/
│   ├── graph.json               # Canonical architecture topology, domains, intents, stickies, agents, gates
│   ├── contracts/
│   │   └── submitOrder.schema.ts # Machine-enforceable contract definitions (Zod / TS interfaces)
│   ├── tours/
│   │   └── checkout-flow.json   # Pinned Living Tours saved from ephemeral slices
│   └── index.json               # Git-ignored local cache keyed by git blob SHA (symbols, imports, summaries)
```

### Core Type Extensions (Building on [src/types/lattice.ts](file:///home/antigravity/lattice-ide/src/types/lattice.ts))

```ts
export interface ComponentNodeData {
  id: string;
  title: string;
  kind: 'UI' | 'Service' | 'Data' | 'Worker';
  domainId?: string;                 // Optional parent Domain Group for sub-boards
  summary: string;
  position: { x: number; y: number };
  files: string[];
  entryExports?: string[];           // Discovered by AST scanner
  intent: string;
  invariants: Invariant[];
  status: 'healthy' | 'drift' | 'syncing';
  source: 'scanned' | 'sketched' | 'manual';
}

export interface ContractEdgeData {
  id: string;
  source: string;
  target: string;
  name: string;
  protocol: string;
  status: 'verified' | 'drift' | 'draft';
  schema: string;                    // Inline summary
  schemaFile?: string;               // Path to executable TS/Zod schema file
  driftDetail?: string;
  callSites?: Array<{ file: string; line: number; symbol: string }>;
}

export interface ContractTraceEvent {
  id: string;
  contractId: string;
  sequence: number;
  timestampMs: number;
  durationMs: number;
  payload: Record<string, unknown>;
  status: 'ok' | 'error';
  errorMessage?: string;
}

export interface EphemeralSlice {
  id: string;
  query: string;
  createdAt: string;
  pinned?: boolean;
  nodes: Array<{
    componentId: string;
    symbol?: string;
    file: string;
    lineRange?: [number, number];
    roleSummary: string;
    position: { x: number; y: number };
  }>;
  edges: Array<{
    id: string;
    sourceId: string;
    targetId: string;
    explanation: string;
    contractId?: string;
  }>;
}
```

---

## 6. System Architecture & Dual-Mode Runtime

### 6.1 Local Daemon (`server/`)

| Module | Responsibility |
| :--- | :--- |
| `server/index.mjs` | Express REST API + WebSocket hub (`:4310`) + `chokidar` file watcher. |
| `server/scanner.mjs` | TypeScript Compiler API AST scanner: extracts modules, exports, cross-module import graphs, domain clusters, and reconciles `.lattice/graph.json` without overwriting user positions/intents. |
| `server/indexCache.mjs` | Blob-SHA incremental cache (`.lattice/index.json`) storing symbols, call edges, and cached LLM module summaries. |
| `server/sliceEngine.mjs` | Powers `POST /api/slices/query` ("Ask → Spawn a Slice") by combining deterministic AST path tracing with LLM ranking/explanation. |
| `server/sketchEngine.mjs` | Powers `POST /api/sketch/materialize` using geometric heuristics + optional multimodal LLM. |
| `server/agentRunner.mjs` | Pluggable coding agent loop (LLM API / local CLI / deterministic fallback) enforcing blast radius and raising Decision Gates. |
| `server/verifier.mjs` | Executes `tsc --noEmit` + `node --test --test-reporter=tap` and collects `ContractTraceEvent[]`. |

### 6.2 REST & WebSocket Contract

| Method & Route | Purpose |
| :--- | :--- |
| `GET /api/health` | Daemon readiness, repo root, active AI provider status. |
| `GET /api/workspace` | Full snapshot (`graph`, `files`, `baselineFiles`, `lastTestRun`, `traces`). |
| `POST /api/scan` | Run incremental AST scan and return reconciled graph diff. |
| `PUT /api/graph` | Persist spatial positions, intents, stickies, domains. |
| `PUT /api/files` | Save edited file to disk (path-confined to repo root). |
| `POST /api/sketch/materialize` | Convert freehand stroke payload into ghost materialization plan. |
| `POST /api/slices/query` | Generate a grounded `EphemeralSlice` for a natural-language repo question. |
| `POST /api/verify` | Run typecheck + tests + contract trace instrumentation. |
| `POST /api/agent/sync` | Dispatch scoped coding agent for a component. |
| `POST /api/gates/:id/approve` | Apply selected Decision Gate resolution and re-verify. |
| `WS /ws` | Real-time broadcast: `workspace:snapshot`, `graph:updated`, `file:updated`, `agent:log`, `agent:step`, `tests:completed`, `traces:emitted`. |

### 6.3 Virtual Workspace Parity (GitHub Pages)
When loaded outside `localhost` (or when no local daemon responds), [workspaceClient.ts](file:///home/antigravity/lattice-ide/src/services/workspaceClient.ts) activates **Virtual Workspace Mode**:
- Uses an in-browser workspace seeded from `demo-workspace/` with `localStorage` persistence and one-click `Reset`.
- Supports heuristic freehand **Materialize Sketch**, pre-indexed + live AST-lite **Ephemeral Slice** queries, interactive **UI Preview**, animated **Contract Trace Packets**, Monaco Altitude 3, and real JS test execution via [virtualTestRunner.ts](file:///home/antigravity/lattice-ide/src/services/virtualTestRunner.ts).
- Optionally allows user-supplied API keys stored strictly in `sessionStorage` (BYOK) for live LLM synthesis on the static site.

---

## 7. Scale & Performance Budgets (Up to 5,000 Files)

| Dimension | Target Budget | Mechanism |
| :--- | :--- | :--- |
| **Initial Repo Scan (5k files)** | < 4s cold / < 250ms incremental | Blob-SHA hash caching in `.lattice/index.json`; TS `createSourceFile` AST parse without full emit when updating graph edges. |
| **Canvas Rendering** | 60 fps pan & zoom | Auto-group repos > 15 modules into Domain Cards; render max ~25 nodes per active sub-board; viewport culling in `@xyflow/react`. |
| **Altitude 1 Initial Load** | < 1.2s on GitHub Pages | Dynamic `React.lazy()` code-splitting for Monaco Editor so Altitude 1 never downloads editor bundles until Altitude 3 is opened. |
| **Ephemeral Slice Query** | < 3s deterministic / < 6s with LLM | Deterministic AST pathfinding runs first (< 300ms) and streams the skeleton slice immediately; AI edge/node summaries hydrate progressively. |
| **Token Budget per Agent Task** | Scoped to blast radius only | Never dump full repo into prompt; send only target files, adjacent contract schemas, and failing test excerpt. |

---

## 8. Security, Trust & Guardrails

- **Strict Path Confinement:** All daemon file reads/writes reject path traversal outside the configured workspace root and block writes to `.git/` or `.env*` secrets.
- **Zero Secrets in Repo:** API keys are read exclusively from local environment variables (daemon) or ephemeral `sessionStorage` (optional static BYOK)—never written to `.lattice/graph.json` or committed.
- **Human-in-the-Loop Blast Radius:** Agents cannot silently modify files outside their assigned component or alter shared contracts without an explicit Decision Gate approval.
- **Deterministic Truth Over LLM Claims:** A contract or invariant transitions to `verified` **only** when the real typechecker/test runner exits green—never solely because an agent claims success.

---

## 9. Acceptance Criteria (v1.0)

| Capability | Pass Criterion |
| :--- | :--- |
| **Brownfield Scanner** | Running `npm run scan` on `demo-workspace` and on Lattice IDE's own `src/` generates accurate components, cross-module edges, and preserves manual layout positions on re-scan. |
| **Executable Contracts** | Modifying a field in `submitOrder.schema.ts` triggers deterministic drift detection on the canvas edge without manual status edits. |
| **Sub-Boards & Lenses** | A 30+ node graph collapses cleanly into Domain Cards, supports breadcrumb drill-down, and filters cleanly with `Drift & Gates` and `Blast Radius` lenses. |
| **Freehand Materialize** | Drawing 2 boxes + an arrow + clicking `Materialize` renders a ghost preview and, upon acceptance, creates real nodes, contract edge, and scaffolded files in all 3 altitudes. |
| **Ephemeral Slices** | Asking *"How does checkout money flow to settlement?"* spawns a grounded slice citing exact `file:line` references and opens directly into Altitude 3 with a populated Spatial Call-Trail. |
| **Live Traces & UI Preview** | Clicking `Submit Order` inside the `Checkout UI` card animates a packet that halts mid-edge on drift with a payload diff popover, then flows green end-to-end after Decision Gate approval. |
| **Altitude 3 Monaco** | Code editing uses Monaco with TS/JS syntax highlighting, live side-by-side diff view, `Cmd/Ctrl+S` save + test execution, and remains lazy-loaded. |
| **Real Agent Loop** | With a provider configured, `Sync Agent` synthesizes working code + tests inside blast radius, passes `node --test`, and automatically opens a Decision Gate when a cross-service contract change is needed. |

---

## 10. Open Questions to Finalize Before Implementation

1. **Contract Schema Format:** Should v1.0 standardize executable contracts on **Zod** (works at both runtime & TypeScript compile time) or plain **TypeScript interfaces + lightweight runtime validators** (zero extra runtime dependency in `demo-workspace`)?
2. **Primary AI Provider for `server/agentRunner.mjs`:** Which provider should be implemented first alongside the deterministic fallback (Gemini API, Anthropic API, OpenAI API, or a local CLI adapter)?
3. **Default First Milestone to Build:** After we finalize this spec, should we implement **Freehand Sketching + Live Runtime Traces & UI Preview** first (highest visual impact on the live GitHub Pages demo) or **AST Repo Scanner + Executable Contracts + Monaco** first (core large-repo foundations)?
