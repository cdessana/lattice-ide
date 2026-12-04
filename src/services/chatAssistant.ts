import type {
  ChatAction,
  ComponentKind,
  ComponentNodeData,
  DraftSpecProposal,
  LatticeGraph,
  SelectionTarget,
  TestRunResult,
} from '../types/lattice';

export const QUICK_PROMPTS = [
  'Draft spec: Fraud Guard service blocking orders > $5,000',
  'Draft spec: Idempotent Refund Webhook worker',
  'Why is submitOrder failing?',
  'Explain how money flows & spawn a slice',
];

export interface PromptExecutionResult {
  reply: string;
  actions: ChatAction[];
  draftSpec?: DraftSpecProposal;
  mutation?:
    | { type: 'add_component'; title: string; kind: ComponentKind; connectFrom?: string; connectTo?: string }
    | { type: 'add_invariant'; componentId: string; text: string }
    | { type: 'approve_gate'; gateId: string; optionId: string }
    | { type: 'verify_repo' }
    | { type: 'spawn_slice'; query: string }
    | { type: 'sync_agent'; componentId: string };
}

function inferKindFromPrompt(lower: string): ComponentKind {
  if (lower.includes('ui') || lower.includes('modal') || lower.includes('page') || lower.includes('frontend') || lower.includes('checkout')) {
    return 'UI';
  }
  if (lower.includes('db') || lower.includes('store') || lower.includes('cache') || lower.includes('database') || lower.includes('repo')) {
    return 'Data';
  }
  if (lower.includes('worker') || lower.includes('queue') || lower.includes('cron') || lower.includes('job') || lower.includes('webhook') || lower.includes('async')) {
    return 'Worker';
  }
  return 'Service';
}

function extractComponentName(prompt: string): string {
  const quoted = prompt.match(/["'`]([^"'`]+)["'`]/);
  if (quoted) return quoted[1].trim();

  const afterSpec = prompt.match(/(?:draft\s+spec|spec\s+for|spec)\s*[:-]\s*(?:an?\s+)?([A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,2})/i);
  if (afterSpec?.[1]) {
    const raw = afterSpec[1]
      .replace(/\b(service|component|worker|ui|store|that|which|blocking|handling)\b.*$/i, '')
      .trim();
    if (raw.length >= 2) {
      return raw
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }
  }

  const patterns = [
    /(?:add|create|build|sketch|new)\s+(?:a|an)?\s*([A-Z][a-zA-Z0-9]+(?:\s+[A-Z][a-zA-Z0-9]+){0,2})/,
    /(?:add|create|build|sketch|new)\s+(?:a|an)?\s*([a-zA-Z0-9\s-]{2,28}?)\s+(?:service|component|worker|ui|store|database|module)\b/i,
  ];
  for (const re of patterns) {
    const match = prompt.match(re);
    if (match?.[1]) {
      const cleaned = match[1].trim();
      if (cleaned.length >= 2) {
        return cleaned
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      }
    }
  }
  return 'Fraud Guard';
}

/**
 * Generates a structured Spec-Driven proposal (Intent + Invariants + Typed Contract)
 * from a natural-language prompt—either refining an existing component or drafting a new one.
 */
export function generateSpecFromPrompt(
  prompt: string,
  graph: LatticeGraph,
  targetComponent?: ComponentNodeData | null
): DraftSpecProposal {
  const cleaned = prompt.trim();
  const lower = cleaned.toLowerCase();

  // Check if user wants to refine the currently targeted component rather than create a new one
  const explicitlyNew =
    /\b(new|add|create|build|fraud|refund|webhook|notifier|tax|pricing|auth|gateway)\b/.test(lower) &&
    (!targetComponent || !lower.includes(targetComponent.title.toLowerCase()));

  if (targetComponent && !explicitlyNew) {
    const generatedInvariants: string[] = [];
    if (lower.includes('limit') || lower.includes('5,000') || lower.includes('5000') || lower.includes('10,000') || lower.includes('max')) {
      generatedInvariants.push(
        `Enforce maximum single-order ceiling specified in prompt: "${cleaned}".`
      );
    }
    if (lower.includes('idempot') || lower.includes('duplicate') || lower.includes('retry')) {
      generatedInvariants.push(
        'Deduplicate retries using an immutable idempotencyKey without side-effect replay.'
      );
    }
    if (lower.includes('currency') || lower.includes('eur') || lower.includes('multi')) {
      generatedInvariants.push(
        'Preserve explicit ISO-4217 currency code alongside integer minor units on every payload.'
      );
    }
    if (generatedInvariants.length === 0) {
      generatedInvariants.push(
        `Satisfy requirement: ${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}.`
      );
    }

    return {
      id: `spec-${Date.now().toString(36)}`,
      mode: 'refine_component',
      targetComponentId: targetComponent.id,
      title: targetComponent.title,
      kind: targetComponent.kind,
      summary: targetComponent.summary,
      intent: `${targetComponent.intent} Additionally, ${cleaned.replace(/^(draft\s+spec\s*:\s*)/i, '')}.`,
      invariants: generatedInvariants,
      status: 'draft',
    };
  }

  // Domain-tailored realistic drafts for common architecture prompts
  if (lower.includes('fraud')) {
    return {
      id: `spec-${Date.now().toString(36)}`,
      mode: 'new_component',
      title: 'Fraud Guard',
      kind: 'Service',
      summary: 'Pre-ledger risk scorer blocking high-value or anomalous orders before posting.',
      intent:
        'Evaluate every inbound checkout submission in integer cents before Orders Ledger records it. Automatically reject orders exceeding 500,000 cents ($5,000) or flagged velocity bursts with a deterministic RiskRejectedError.',
      invariants: [
        'Evaluate risk thresholds strictly in integer amountCents (never floating-point dollars).',
        'Orders with amountCents > 500000 require manual review and cannot reach Orders Ledger.',
        'Return deterministic decision { allowed: boolean, riskScore: number, reason?: string } within 50ms.',
      ],
      contract: {
        sourceId: 'checkout-ui',
        targetId: 'orders-ledger',
        name: 'evaluateOrderRisk',
        protocol: 'REST · POST /risk/check',
        schema: '{ orderId: string, customerId: string, amountCents: integer } -> { allowed: boolean, riskScore: number }',
      },
      status: 'draft',
    };
  }

  if (lower.includes('refund') || lower.includes('webhook')) {
    return {
      id: `spec-${Date.now().toString(36)}`,
      mode: 'new_component',
      title: 'Refund Webhook',
      kind: 'Worker',
      summary: 'Idempotent async processor handling PSP refund webhooks and compensating ledger entries.',
      intent:
        'Ingest signed PSP refund webhook events, verify idempotency by eventId, and emit compensating negative-delta refund records into Orders Ledger without ever mutating original POSTED rows.',
      invariants: [
        'Duplicate webhook eventId deliveries are acknowledged as no-ops.',
        'Refund amountCents must be a positive integer <= original order amountCents.',
        'Original Ledger Store entries remain immutable; refunds append compensating records.',
      ],
      contract: {
        sourceId: 'orders-ledger',
        name: 'processRefundEvent',
        protocol: 'Webhook · Async Queue',
        schema: '{ eventId: string, orderId: string, refundAmountCents: integer, signature: string }',
      },
      status: 'draft',
    };
  }

  const title = extractComponentName(cleaned);
  const kind = inferKindFromPrompt(lower);
  const sourceId = targetComponent?.id ?? graph.components[0]?.id ?? 'checkout-ui';
  const contractName = `invoke${title.replace(/[^a-zA-Z0-9]/g, '') || 'Component'}`;

  return {
    id: `spec-${Date.now().toString(36)}`,
    mode: 'new_component',
    title,
    kind,
    summary: `Spec-driven ${kind} component generated from prompt.`,
    intent: `Fulfill the developer specification: "${cleaned.replace(/^draft\s+spec\s*[:-]\s*/i, '')}". Maintain strict integer monetary units and typed contract compatibility with adjacent services.`,
    invariants: [
      `${title} validates all incoming payloads against its typed contract schema before execution.`,
      'All monetary calculations remain in exact integer minor units (amountCents).',
      'All public exports are covered by deterministic node:test contract assertions.',
    ],
    contract: {
      sourceId,
      name: contractName,
      protocol: kind === 'Worker' ? 'Queue · Async' : kind === 'Data' ? 'Repository · Sync' : 'REST · JSON',
      schema: '{ requestId: string, orderId: string, amountCents: integer }',
    },
    status: 'draft',
  };
}

export function interpretSpatialPrompt(
  prompt: string,
  graph: LatticeGraph,
  selection: SelectionTarget,
  lastTestRun: TestRunResult | null,
  promptMode: 'spec' | 'direct'
): PromptExecutionResult {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  const selectedComp =
    selection?.type === 'component'
      ? graph.components.find((c) => c.id === selection.id) ?? null
      : null;
  const pendingGate = graph.decisionGates.find((g) => g.status === 'pending');

  // Spec-Driven Mode OR explicit "draft spec" / "generate spec" prompt
  if (
    promptMode === 'spec' ||
    /\b(draft|generate|write|create)\s+(a\s+)?spec\b/.test(lower) ||
    lower.startsWith('spec:')
  ) {
    const draftSpec = generateSpecFromPrompt(trimmed, graph, selectedComp);
    return {
      reply:
        draftSpec.mode === 'refine_component'
          ? `Drafted a specification update for **${draftSpec.title}**. Review the proposed intent and invariants below—nothing has modified your code yet. Approve the spec to apply it to Altitude 2 and sync code.`
          : `Drafted a new **${draftSpec.kind}** specification for **${draftSpec.title}** with ${draftSpec.invariants.length} verifiable invariants and a typed contract. Review it below, then approve to materialize it onto the Spatial Canvas and scaffold its module.`,
      actions: [],
      draftSpec,
    };
  }

  // Direct Mode — Add / create a new component immediately
  if (
    /\b(add|create|build|sketch|spawn)\b/.test(lower) &&
    /\b(service|component|worker|ui|store|database|guard|gateway|module|node)\b/.test(lower) &&
    !lower.includes('slice')
  ) {
    const title = extractComponentName(trimmed);
    const kind = inferKindFromPrompt(lower);
    const mentionsBetween = lower.includes('between') || lower.includes('checkout');
    return {
      reply: `Creating **${title}** (${kind}) on the Spatial Canvas, scaffolding its source module, and wiring it into the graph.`,
      actions: [
        { label: 'Run Verify Repo', type: 'verify_repo' },
        { label: 'Open Code View', type: 'open_altitude', payload: '3' },
      ],
      mutation: {
        type: 'add_component',
        title,
        kind,
        connectFrom: mentionsBetween ? 'checkout-ui' : selectedComp?.id,
        connectTo: mentionsBetween ? 'orders-ledger' : undefined,
      },
    };
  }

  // Direct Mode — Add invariant
  if (lower.includes('invariant') || lower.includes('rule') || lower.includes('reject orders')) {
    const targetComp =
      graph.components.find((c) => lower.includes(c.title.toLowerCase())) ??
      selectedComp ??
      graph.components.find((c) => c.id === 'orders-ledger') ??
      graph.components[0];

    const colonIdx = trimmed.indexOf(':');
    const invariantText =
      colonIdx !== -1
        ? trimmed.slice(colonIdx + 1).trim()
        : trimmed
            .replace(/^(add|create)\s+(an?\s+)?(invariant|rule)\s*(to\s+[\w\s]+?)?\s*/i, '')
            .trim() || 'Reject orders exceeding $10,000 without manual review.';

    return {
      reply: `Added invariant to **${targetComp.title}**: "${invariantText}". Click **Sync Agent** to propagate it into \`${targetComp.files[0] ?? targetComp.id}\`.`,
      actions: [
        { label: `Sync ${targetComp.title}`, type: 'sync_agent', payload: targetComp.id },
        { label: 'View Intent (Alt 2)', type: 'open_altitude', payload: `2:${targetComp.id}` },
      ],
      mutation: {
        type: 'add_invariant',
        componentId: targetComp.id,
        text: invariantText,
      },
    };
  }

  // Direct Mode — Fix / approve / resolve drift
  if (
    /\b(fix|resolve|approve|patch|repair)\b/.test(lower) &&
    (lower.includes('drift') ||
      lower.includes('submitorder') ||
      lower.includes('cents') ||
      lower.includes('float') ||
      lower.includes('gate') ||
      lower.includes('test'))
  ) {
    if (pendingGate) {
      const useAdapter = lower.includes('adapter') || lower.includes('ledger');
      const optionId = useAdapter ? 'opt-boundary-adapter' : 'opt-canonical-cents';
      return {
        reply: `Applying the **${useAdapter ? 'Orders Ledger normalization adapter' : 'canonical integer amountCents'}** patch for \`submitOrder\`, clearing the conflict edge, and re-running the test suite now.`,
        actions: [
          { label: 'Inspect Live Diff & TAP', type: 'open_altitude', payload: '3:checkout-ui' },
          { label: 'Focus Checkout UI', type: 'focus_node', payload: 'checkout-ui' },
        ],
        mutation: {
          type: 'approve_gate',
          gateId: pendingGate.id,
          optionId,
        },
      };
    }
    return {
      reply:
        'All Decision Gates are already resolved and contracts are verified. Click **Reset** in the top bar anytime to replay the drift scenario.',
      actions: [{ label: 'Run Verify Repo', type: 'verify_repo' }],
    };
  }

  // Direct Mode — Run tests / verify
  if (
    /\b(run|verify|test|check)\b/.test(lower) &&
    /\b(test|repo|contract|suite|all)\b/.test(lower)
  ) {
    return {
      reply: 'Running the contract verification suite and animating live payload traces across the canvas edges now.',
      actions: [{ label: 'Open TAP Console (Alt 3)', type: 'open_altitude', payload: '3' }],
      mutation: { type: 'verify_repo' },
    };
  }

  // Direct Mode — Spawn slice
  if (/\b(slice|flow|trace|how does|walkthrough|map)\b/.test(lower)) {
    return {
      reply: `Spawning a grounded **Ephemeral Slice** for "${trimmed}" using the workspace's contract graph and symbol citations.`,
      actions: [
        { label: 'Focus Checkout UI', type: 'focus_node', payload: 'checkout-ui' },
        { label: 'Open Code View', type: 'open_altitude', payload: '3' },
      ],
      mutation: { type: 'spawn_slice', query: trimmed },
    };
  }

  // Direct Mode — Why is it failing
  if (
    lower.includes('why') ||
    lower.includes('fail') ||
    lower.includes('drift') ||
    lower.includes('error') ||
    lower.includes('bug')
  ) {
    if (pendingGate) {
      return {
        reply: `\`submitOrder\` is failing because **Checkout UI** (\`src/checkout-ui/cart.js\`) emits floating-point \`totalAmount\` (\`19.99\`), whereas **Orders Ledger** (\`src/orders-ledger/ledger.js\`) enforces integer \`amountCents\` (\`1999\`) and throws \`ContractDriftError\`.`,
        actions: [
          {
            label: 'Approve & Patch Now',
            type: 'approve_gate',
            payload: `${pendingGate.id}:opt-canonical-cents`,
          },
          { label: 'Review Decision Gate', type: 'open_gates' },
          { label: 'Inspect cart.js', type: 'open_altitude', payload: '3:checkout-ui' },
        ],
      };
    }
    return {
      reply: `Latest verification is green (${lastTestRun?.passed ?? 4}/${lastTestRun?.total ?? 4} tests passing) with zero contract drift across ${graph.contracts.length} typed contracts.`,
      actions: [{ label: 'Inspect TAP Output', type: 'open_altitude', payload: '3' }],
    };
  }

  // Direct Mode — Sync selected component
  if (lower.includes('sync') && selectedComp) {
    return {
      reply: `Dispatching an agent to sync **${selectedComp.title}**'s intent specification and ${selectedComp.invariants.length} invariant(s) into \`${selectedComp.files[0] ?? selectedComp.id}\`.`,
      actions: [
        { label: 'Inspect Diff (Alt 3)', type: 'open_altitude', payload: `3:${selectedComp.id}` },
      ],
      mutation: { type: 'sync_agent', componentId: selectedComp.id },
    };
  }

  // General context-aware architecture response
  const driftContracts = graph.contracts.filter((c) => c.status === 'drift');
  const scopeDesc = selectedComp
    ? `Focused on **${selectedComp.title}** (${selectedComp.kind}, \`${selectedComp.files.join(', ')}\`). Current intent: "${selectedComp.intent}"`
    : `Workspace **${graph.workspaceName}** has ${graph.components.length} components and ${graph.contracts.length} typed contracts (${driftContracts.length} drifting).`;

  return {
    reply: `${scopeDesc}\n\nSwitch to **Spec Mode** below to draft a reviewable specification from any prompt before touching code, or ask directly in **Direct Mode** to diagnose drift, trace flows, or verify tests.`,
    actions: [
      ...(selectedComp
        ? [
            {
              label: `Sync ${selectedComp.title}`,
              type: 'sync_agent' as const,
              payload: selectedComp.id,
            },
            {
              label: 'Open Intent (Alt 2)',
              type: 'open_altitude' as const,
              payload: `2:${selectedComp.id}`,
            },
          ]
        : []),
      { label: 'Spawn Repo Slice', type: 'spawn_slice', payload: trimmed },
      ...(pendingGate ? [{ label: 'Review Decision Gate', type: 'open_gates' as const }] : []),
    ],
  };
}
