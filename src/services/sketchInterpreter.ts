import type {
  ComponentKind,
  ComponentNodeData,
  GhostComponentProposal,
  GhostContractProposal,
  InkStroke,
  SketchMaterializationPlan,
} from '../types/lattice';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

function getStrokeBounds(points: Array<[number, number, number]>): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  return {
    x: minX,
    y: minY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
}

function pathLength(points: Array<[number, number, number]>): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    total += Math.hypot(dx, dy);
  }
  return total;
}

function dist(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function inferKindFromX(x: number): ComponentKind {
  if (x < 260) return 'UI';
  if (x < 650) return 'Service';
  return x % 2 === 0 ? 'Data' : 'Worker';
}

const DEFAULT_NAMES: Record<ComponentKind, string[]> = {
  UI: ['Checkout Modal', 'Order Status UI', 'Admin Console'],
  Service: ['Fraud Guard', 'Pricing Engine', 'Tax Service'],
  Data: ['Audit Store', 'Event Log DB', 'Ledger Cache'],
  Worker: ['Webhook Worker', 'Receipt Mailer', 'Retry Queue'],
};

function distanceToRect(px: number, py: number, rect: Rect): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.width));
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.height));
  return Math.hypot(dx, dy);
}

export function interpretFreehandSketch(
  strokes: InkStroke[],
  existingComponents: ComponentNodeData[]
): SketchMaterializationPlan {
  const proposedComponents: GhostComponentProposal[] = [];
  const arrowCandidates: InkStroke[] = [];
  const usedStrokeIds: string[] = [];

  const kindCounters: Record<ComponentKind, number> = {
    UI: 0,
    Service: 0,
    Data: 0,
    Worker: 0,
  };

  for (const stroke of strokes) {
    if (stroke.points.length < 3) continue;
    const bounds = getStrokeBounds(stroke.points);
    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    const startEndDist = dist([first[0], first[1]], [last[0], last[1]]);
    const totalLen = pathLength(stroke.points);
    const diag = Math.hypot(bounds.width, bounds.height);

    // Explicit arrow tool OR elongated open stroke => candidate contract edge
    const isClosedShape =
      stroke.tool === 'draw' &&
      bounds.width >= 48 &&
      bounds.height >= 36 &&
      (startEndDist < Math.max(85, diag * 0.52) || totalLen > diag * 1.9);

    if (stroke.tool === 'arrow' || !isClosedShape) {
      if (totalLen >= 45) {
        arrowCandidates.push(stroke);
        usedStrokeIds.push(stroke.id);
      }
      continue;
    }

    const kind = inferKindFromX(Math.round(bounds.cx));
    const names = DEFAULT_NAMES[kind];
    const idx = kindCounters[kind];
    kindCounters[kind] += 1;

    const existingTitles = new Set(existingComponents.map((c) => c.title.toLowerCase()));
    let title = names[idx % names.length];
    if (existingTitles.has(title.toLowerCase())) {
      title = `${title} ${idx + 2}`;
    }

    proposedComponents.push({
      tempId: `ghost-comp-${proposedComponents.length + 1}`,
      title,
      kind,
      position: { x: Math.round(bounds.x), y: Math.round(bounds.y) },
      bounds: {
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.max(240, Math.round(bounds.width)),
        height: Math.max(132, Math.round(bounds.height)),
      },
    });
    usedStrokeIds.push(stroke.id);
  }

  // Build unified lookup boxes for existing + proposed components
  const targets: Array<{ id: string; label: string; rect: Rect }> = [
    ...existingComponents.map((c) => ({
      id: c.id,
      label: c.title,
      rect: {
        x: c.position.x,
        y: c.position.y,
        width: 268,
        height: 152,
        cx: c.position.x + 134,
        cy: c.position.y + 76,
      },
    })),
    ...proposedComponents.map((g) => ({
      id: g.tempId,
      label: g.title,
      rect: {
        x: g.bounds.x,
        y: g.bounds.y,
        width: g.bounds.width,
        height: g.bounds.height,
        cx: g.bounds.x + g.bounds.width / 2,
        cy: g.bounds.y + g.bounds.height / 2,
      },
    })),
  ];

  const findNearestTarget = (px: number, py: number, excludeId?: string) => {
    let best: { id: string; label: string; d: number } | null = null;
    for (const item of targets) {
      if (item.id === excludeId) continue;
      const d = distanceToRect(px, py, item.rect);
      if (d <= 150 && (!best || d < best.d)) {
        best = { id: item.id, label: item.label, d };
      }
    }
    return best;
  };

  const proposedContracts: GhostContractProposal[] = [];
  const seenPairs = new Set<string>();

  for (const arrow of arrowCandidates) {
    const start = arrow.points[0];
    const end = arrow.points[arrow.points.length - 1];
    const source = findNearestTarget(start[0], start[1]);
    if (!source) continue;
    const target = findNearestTarget(end[0], end[1], source.id);
    if (!target) continue;

    const pairKey = `${source.id}->${target.id}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const verb = target.label.toLowerCase().includes('store') || target.label.toLowerCase().includes('db')
      ? 'writeRecord'
      : target.label.toLowerCase().includes('worker') || target.label.toLowerCase().includes('queue')
        ? 'enqueueJob'
        : `call${target.label.replace(/[^a-zA-Z0-9]/g, '')}`;

    proposedContracts.push({
      tempId: `ghost-edge-${proposedContracts.length + 1}`,
      sourceId: source.id,
      sourceLabel: source.label,
      targetId: target.id,
      targetLabel: target.label,
      name: verb,
    });
  }

  return {
    components: proposedComponents,
    contracts: proposedContracts,
    strokeIds: usedStrokeIds,
  };
}
