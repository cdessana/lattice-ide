import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ComponentNodeData,
  ContractEdgeData,
  Invariant,
  LatticeGraph,
} from '../types/lattice';

interface IntentViewProps {
  graph: LatticeGraph;
  activeComponentId: string;
  onSelectComponent: (id: string) => void;
  onSelectContract: (id: string) => void;
  onUpdateComponent: (id: string, patch: Partial<ComponentNodeData>) => void;
  onPromptDraftSpec: (prompt: string, componentId: string) => void;
  onSyncAgent: (componentId: string) => void;
  onOpenCodeFile: (filePath: string) => void;
}

export function IntentView({
  graph,
  activeComponentId,
  onSelectComponent,
  onSelectContract,
  onUpdateComponent,
  onPromptDraftSpec,
  onSyncAgent,
  onOpenCodeFile,
}: IntentViewProps) {
  const [newInvariantText, setNewInvariantText] = useState('');
  const [specPrompt, setSpecPrompt] = useState('');

  const component =
    graph.components.find((c) => c.id === activeComponentId) ?? graph.components[0];

  if (!component) {
    return null;
  }

  const relatedContracts: Array<{
    direction: 'out' | 'in';
    contract: ContractEdgeData;
    peerName: string;
  }> = graph.contracts
    .filter((c) => c.source === component.id || c.target === component.id)
    .map((contract) => {
      const direction = contract.source === component.id ? 'out' : 'in';
      const peerId = direction === 'out' ? contract.target : contract.source;
      const peer = graph.components.find((c) => c.id === peerId);
      return {
        direction,
        contract,
        peerName: peer?.title ?? peerId,
      };
    });

  const handleInvariantTextChange = (invId: string, text: string) => {
    const next = component.invariants.map((inv) =>
      inv.id === invId ? { ...inv, text } : inv
    );
    onUpdateComponent(component.id, { invariants: next });
  };

  const handleCycleInvariantStatus = (invId: string) => {
    const order: Invariant['status'][] = ['verified', 'draft', 'violated'];
    const next = component.invariants.map((inv) => {
      if (inv.id !== invId) return inv;
      const idx = order.indexOf(inv.status);
      return { ...inv, status: order[(idx + 1) % order.length] };
    });
    onUpdateComponent(component.id, { invariants: next });
  };

  const handleRemoveInvariant = (invId: string) => {
    const next = component.invariants.filter((inv) => inv.id !== invId);
    onUpdateComponent(component.id, { invariants: next });
  };

  const handleAddInvariant = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newInvariantText.trim();
    if (!trimmed) return;
    const next: Invariant[] = [
      ...component.invariants,
      {
        id: `inv-${Date.now().toString(36)}`,
        text: trimmed,
        status: 'draft',
      },
    ];
    onUpdateComponent(component.id, { invariants: next });
    setNewInvariantText('');
  };

  const handleDraftSpecSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = specPrompt.trim();
    if (!trimmed) return;
    onPromptDraftSpec(trimmed, component.id);
    setSpecPrompt('');
  };

  return (
    <div className="intent-view">
      <aside className="intent-nav" aria-label="Components">
        <div className="nav-section-label">Architecture Components</div>
        {graph.components.map((comp) => (
          <button
            key={comp.id}
            type="button"
            className={`intent-nav-item ${comp.id === component.id ? 'active' : ''}`}
            onClick={() => onSelectComponent(comp.id)}
          >
            <div className="intent-nav-row">
              <span className="intent-nav-title">{comp.title}</span>
              <span className={`kind-badge ${comp.kind}`}>{comp.kind}</span>
            </div>
            <div className="intent-nav-row">
              <span className="mc-subtitle">
                {comp.invariants.length} invariants · {comp.files.length}{' '}
                {comp.files.length === 1 ? 'file' : 'files'}
              </span>
              <span className={`status-chip ${comp.status}`}>
                {comp.status === 'drift'
                  ? 'Drift'
                  : comp.status === 'syncing'
                    ? 'Syncing'
                    : 'OK'}
              </span>
            </div>
          </button>
        ))}
      </aside>

      <section className="intent-editor-pane">
        <div className="intent-sheet">
          <div className="intent-header">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={`kind-badge ${component.kind}`}>{component.kind}</span>
                <span className={`status-chip ${component.status}`}>
                  {component.status === 'drift' ? (
                    <>
                      <AlertTriangle size={11} />
                      <span>Contract Drift</span>
                    </>
                  ) : component.status === 'syncing' ? (
                    <span>Syncing with Agent…</span>
                  ) : (
                    <>
                      <CheckCircle2 size={11} />
                      <span>Invariants Verified</span>
                    </>
                  )}
                </span>
              </div>
              <h2 className="intent-title">{component.title}</h2>
              <div className="mc-subtitle">{component.summary}</div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              {component.files[0] && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onOpenCodeFile(component.files[0])}
                >
                  <Code2 size={13} />
                  <span>Open Code</span>
                </button>
              )}
              <button
                id="intent-sync-agent-btn"
                type="button"
                className="icon-btn primary"
                onClick={() => onSyncAgent(component.id)}
                disabled={component.status === 'syncing'}
              >
                <Sparkles size={13} />
                <span>{component.status === 'syncing' ? 'Syncing…' : 'Sync Agent'}</span>
              </button>
            </div>
          </div>

          <form className="spec-prompt-bar" onSubmit={handleDraftSpecSubmit}>
            <div className="spec-prompt-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <Wand2 size={13} color="var(--accent)" />
                <span>Spec-Driven Prompt</span>
              </span>
              <span className="mc-subtitle">
                Prompt AI to generate or refine intent &amp; invariants before touching code
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="altitude2-spec-prompt"
                type="text"
                className="field-input"
                value={specPrompt}
                onChange={(e) => setSpecPrompt(e.target.value)}
                placeholder={`e.g. "Add multi-currency ISO validation and idempotency keys to ${component.title}"…`}
              />
              <button
                type="submit"
                className="icon-btn primary"
                disabled={!specPrompt.trim()}
              >
                <Sparkles size={13} />
                <span>Generate Spec</span>
              </button>
            </div>
          </form>

          <div className="intent-card">
            <div className="section-heading">
              <h3>Natural-Language Intent Specification</h3>
              <span className="mc-subtitle">Editable · Syncs to code &amp; tests</span>
            </div>
            <textarea
              id="intent-spec-textarea"
              className="intent-textarea"
              value={component.intent}
              onChange={(e) => onUpdateComponent(component.id, { intent: e.target.value })}
              placeholder="Describe what this component guarantees in plain language..."
            />
          </div>

          <div className="intent-card">
            <div className="section-heading">
              <h3>System Invariants</h3>
              <span className="mc-subtitle">
                {component.invariants.filter((i) => i.status === 'verified').length}/
                {component.invariants.length} verified
              </span>
            </div>

            <div className="invariant-list">
              {component.invariants.map((inv) => (
                <div key={inv.id} className={`invariant-row ${inv.status}`}>
                  <button
                    type="button"
                    className={`status-chip ${inv.status}`}
                    style={{ border: 'none', cursor: 'pointer', flexShrink: 0 }}
                    title="Click to cycle invariant status"
                    onClick={() => handleCycleInvariantStatus(inv.id)}
                  >
                    {inv.status === 'verified' ? (
                      <CheckCircle2 size={11} />
                    ) : inv.status === 'violated' ? (
                      <AlertTriangle size={11} />
                    ) : null}
                    <span>{inv.status}</span>
                  </button>
                  <input
                    type="text"
                    className="invariant-input"
                    value={inv.text}
                    onChange={(e) => handleInvariantTextChange(inv.id, e.target.value)}
                  />
                  <button
                    type="button"
                    className="sticky-delete"
                    onClick={() => handleRemoveInvariant(inv.id)}
                    title="Remove invariant"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddInvariant}
              style={{ display: 'flex', gap: 8, marginTop: 4 }}
            >
              <input
                id="new-invariant-input"
                type="text"
                className="field-input"
                value={newInvariantText}
                onChange={(e) => setNewInvariantText(e.target.value)}
                placeholder="Add a new invariant (e.g. Reject negative quantities before ledger write)..."
              />
              <button type="submit" className="icon-btn">
                <Plus size={13} />
                <span>Add</span>
              </button>
            </form>
          </div>

          <div className="intent-card">
            <div className="section-heading">
              <h3>Typed Contracts</h3>
              <span className="mc-subtitle">Click a contract to inspect or wire</span>
            </div>

            {relatedContracts.length === 0 ? (
              <div className="mc-subtitle">
                No contracts wired yet. Connect handles on the Spatial Canvas or use the Inspector.
              </div>
            ) : (
              <div className="contract-mini-grid">
                {relatedContracts.map(({ direction, contract, peerName }) => (
                  <div
                    key={contract.id}
                    className={`contract-mini-card ${contract.status}`}
                    onClick={() => onSelectContract(contract.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        onSelectContract(contract.id);
                      }
                    }}
                  >
                    <div className="intent-nav-row">
                      <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>
                        {contract.name}
                      </strong>
                      <span className={`status-chip ${contract.status}`}>{contract.status}</span>
                    </div>
                    <div
                      className="mc-subtitle"
                      style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                    >
                      <span>{direction === 'out' ? component.title : peerName}</span>
                      <ArrowRight size={11} />
                      <span>{direction === 'out' ? peerName : component.title}</span>
                      <span>· {contract.protocol}</span>
                    </div>
                    <div className="code-chip">{contract.schema}</div>
                    {contract.driftDetail && (
                      <div style={{ fontSize: 11.5, color: 'var(--status-drift)', fontWeight: 500 }}>
                        {contract.driftDetail}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
