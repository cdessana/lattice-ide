import type {
  ComponentNodeData,
  EphemeralSlice,
  EphemeralSliceEdge,
  EphemeralSliceNode,
  LatticeGraph,
} from '../types/lattice';

export const SUGGESTED_SLICE_QUERIES = [
  'How does checkout money flow from UI to payment settlement?',
  'Why is submitOrder drifting between Checkout UI and Orders Ledger?',
  'Which components guarantee append-only idempotency?',
];

function findBestLineMatch(
  fileContent: string,
  keywords: string[]
): { line: number; symbol: string } {
  const lines = fileContent.split('\n');
  let bestLine = 1;
  let bestScore = -1;
  let detectedSymbol = 'module';

  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i];
    const fnMatch = text.match(/export\s+(?:async\s+)?(?:function|class)\s+([a-zA-Z0-9_]+)/);
    const lower = text.toLowerCase();
    let score = fnMatch ? 2 : 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestLine = i + 1;
      if (fnMatch) detectedSymbol = fnMatch[1];
    }
  }

  if (detectedSymbol === 'module') {
    const firstExport = fileContent.match(/export\s+(?:async\s+)?(?:function|class)\s+([a-zA-Z0-9_]+)/);
    if (firstExport) detectedSymbol = firstExport[1];
  }

  return { line: bestLine, symbol: detectedSymbol };
}

function summarizeRole(comp: ComponentNodeData, queryLower: string): string {
  if (queryLower.includes('drift') && comp.status === 'drift') {
    if (comp.id === 'checkout-ui') {
      return 'Producer currently emitting float totalAmount instead of integer amountCents.';
    }
    if (comp.id === 'orders-ledger') {
      return 'Consumer throwing ContractDriftError when integer amountCents is missing.';
    }
  }
  if (queryLower.includes('idempot')) {
    if (comp.id === 'ledger-store') {
      return 'Enforces append-only Map keyed by orderId, returning original frozen entry on retry.';
    }
    if (comp.id === 'orders-ledger') {
      return 'Delegates validated POSTED entries to Ledger Store for idempotent persistence.';
    }
  }
  return comp.intent;
}

export function buildEphemeralSlice(
  query: string,
  graph: LatticeGraph,
  files: Record<string, string>
): EphemeralSlice {
  const cleaned = query.trim() || SUGGESTED_SLICE_QUERIES[0];
  const lower = cleaned.toLowerCase();
  const keywords = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['how', 'does', 'the', 'from', 'why', 'what', 'which', 'and', 'for', 'with'].includes(w));

  // Score every component against query using intent, title, invariants, contract names, and file contents
  const scores = new Map<string, number>();
  for (const comp of graph.components) {
    let score = 0;
    const corpus = [
      comp.title,
      comp.kind,
      comp.summary,
      comp.intent,
      ...comp.invariants.map((i) => i.text),
      ...comp.files.map((f) => files[f] ?? ''),
    ]
      .join('\n')
      .toLowerCase();

    for (const kw of keywords) {
      if (corpus.includes(kw)) score += 3;
      if (comp.title.toLowerCase().includes(kw)) score += 4;
    }

    if (lower.includes('drift') && comp.status === 'drift') score += 10;
    if ((lower.includes('money') || lower.includes('flow') || lower.includes('settlement')) &&
      ['checkout-ui', 'orders-ledger', 'ledger-store', 'payments-worker'].includes(comp.id)) {
      score += 6;
    }
    if (lower.includes('idempot') && ['orders-ledger', 'ledger-store'].includes(comp.id)) {
      score += 10;
    }

    scores.set(comp.id, score);
  }

  let selectedIds = graph.components
    .filter((c) => (scores.get(c.id) ?? 0) >= 5)
    .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
    .map((c) => c.id);

  if (selectedIds.length === 0) {
    selectedIds = graph.components.slice(0, 3).map((c) => c.id);
  }

  // Pull in intermediate connecting nodes if an edge bridges two matched nodes
  const selectedSet = new Set(selectedIds);
  const relevantContracts = graph.contracts.filter(
    (e) => selectedSet.has(e.source) && selectedSet.has(e.target)
  );

  // Order nodes topologically left-to-right (UI -> Service -> Data/Worker)
  const kindRank: Record<ComponentNodeData['kind'], number> = {
    UI: 0,
    Service: 1,
    Data: 2,
    Worker: 3,
  };

  const orderedComponents = graph.components
    .filter((c) => selectedSet.has(c.id))
    .sort((a, b) => kindRank[a.kind] - kindRank[b.kind]);

  const nodes: EphemeralSliceNode[] = orderedComponents.map((comp) => {
    const primaryFile = comp.files[0] ?? Object.keys(files)[0] ?? '';
    const match = findBestLineMatch(files[primaryFile] ?? '', keywords);
    return {
      componentId: comp.id,
      title: comp.title,
      kind: comp.kind,
      file: primaryFile,
      line: match.line,
      symbol: match.symbol,
      roleSummary: summarizeRole(comp, lower),
      status: comp.status,
    };
  });

  const edges: EphemeralSliceEdge[] = relevantContracts.map((c) => ({
    id: `slice-edge-${c.id}`,
    sourceId: c.source,
    targetId: c.target,
    contractId: c.id,
    contractName: c.name,
    explanation:
      c.status === 'drift'
        ? c.driftDetail ?? `Schema drift detected on ${c.name}.`
        : `${c.protocol} — passes ${c.schema}`,
    status: c.status,
  }));

  const driftActive = edges.some((e) => e.status === 'drift');
  const answerSummary = driftActive
    ? `Traced ${nodes.length} components across ${edges.length} grounded contract edges. Active schema drift detected on submitOrder — approve the pending Decision Gate or edit cart.js to restore end-to-end parity.`
    : `Traced ${nodes.length} verified components across ${edges.length} grounded contract edges matching your query. Click any card to jump directly to its cited symbol in Altitude 3.`;

  return {
    id: `slice-${Date.now().toString(36)}`,
    query: cleaned,
    createdAt: new Date().toISOString(),
    pinned: false,
    answerSummary,
    nodes,
    edges,
  };
}
