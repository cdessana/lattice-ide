# Lattice IDE

An AI-first **spatial IDE prototype** combining a 3-altitude semantic zoom workflow, live agent mission control, typed cross-service contract verification, and a dual-mode workspace architecture.

**Live Demo:** https://cdessana.github.io/lattice-ide/

## Key Features

### 1. Three-Altitude Semantic Zoom (`1` / `2` / `3`)
- **Altitude 1 — Spatial Canvas**: Excalidraw-inspired architecture board powered by `@xyflow/react` with draggable component cards (`UI`, `Service`, `Data`, `Worker`), live pulsing agent presence chips, editable sticky notes, and interactive typed contract edges with animated drift warnings. Includes a floating bottom dock (`Sketch Component`, `Sticky Note`, `Verify Repo`, `Tidy`).
- **Altitude 2 — Intent & Contracts**: Natural-language intent specifications and editable invariants per component, incoming/outgoing typed contract summaries, and a one-click **Sync Agent** action.
- **Altitude 3 — Raw Code & Live Diffs**: File switcher with modified indicators, editable code view (`Cmd/Ctrl+S`), unified diff viewer (`diff`), and a `node --test` TAP console.

### 2. Agent Mission Control
- **Agents**: Intent-level step progress, blast radius tags, live logs, pause/resume, and one-click focus on canvas.
- **Inspector**: Contextual editor for component nodes and typed contracts with **Sync Agent** and **Wire Contract** actions.
- **Decision Gates**: Pre-seeded with a cross-service drift conflict (`Checkout UI` float `totalAmount` vs. `Orders Ledger` integer `amountCents`). Approving a resolution rewrites the affected files, clears the conflict edge, updates diffs, and runs verification tests.

### 3. Dual-Mode Architecture
- **Local Daemon Mode (`server/index.mjs`)**: Express + WebSocket daemon watching `demo-workspace/` with `chokidar`, persisting `.lattice/graph.json`, and running real `node --test --test-reporter=tap` subprocesses.
- **Virtual Workspace Mode (GitHub Pages)**: Automatic in-browser fallback when hosted statically, evaluating live virtual workspace code and emitting authentic TAP v13 test output with zero backend setup.

### 4. Studio Paper & Obsidian Ink Themes
Warm archival light mode (**Studio Paper**) and warm charcoal dark mode (**Obsidian Ink**) built in Vanilla CSS.

## Local Development

```bash
# Install dependencies
npm install

# Run frontend + local Express/WebSocket daemon together
npm run dev:full

# Or run static frontend only (uses Virtual Workspace fallback)
npm run dev

# Run demo-workspace tests directly with Node
npm run test:demo

# Build production bundle
npm run build
```
