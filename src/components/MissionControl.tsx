import {
  AlertTriangle,
  Bot,
  Cable,
  CheckCircle2,
  Circle,
  Code2,
  Crosshair,
  FileCheck2,
  FileText,
  GitPullRequestDraft,
  Loader2,
  MessageSquareText,
  Pause,
  Play,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { QUICK_PROMPTS } from '../services/chatAssistant';
import type {
  Altitude,
  ChatAction,
  ChatMessage,
  ComponentKind,
  ComponentNodeData,
  ContractEdgeData,
  DraftSpecProposal,
  LatticeGraph,
  SelectionTarget,
  SidebarTab,
} from '../types/lattice';

interface MissionControlProps {
  graph: LatticeGraph;
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  selection: SelectionTarget;
  chatMessages: ChatMessage[];
  onSendPrompt: (prompt: string, mode: 'spec' | 'direct') => void;
  onApplyDraftSpec: (messageId: string, spec: DraftSpecProposal) => void;
  onExecuteChatAction: (action: ChatAction) => void;
  onToggleAgentPause: (agentId: string) => void;
  onFocusNode: (nodeId: string) => void;
  onUpdateComponent: (id: string, patch: Partial<ComponentNodeData>) => void;
  onUpdateContract: (id: string, patch: Partial<ContractEdgeData>) => void;
  onSyncAgent: (componentId: string) => void;
  onWireContract: (contractId: string) => void;
  onCreateContract: (source: string, target: string, name: string) => void;
  onApproveGate: (gateId: string, optionId: string) => void;
  onOpenAltitude: (alt: Altitude, componentId?: string) => void;
  isBusy: boolean;
}

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="chat-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function MissionControl({
  graph,
  activeTab,
  onChangeTab,
  selection,
  chatMessages,
  onSendPrompt,
  onApplyDraftSpec,
  onExecuteChatAction,
  onToggleAgentPause,
  onFocusNode,
  onUpdateComponent,
  onUpdateContract,
  onSyncAgent,
  onWireContract,
  onCreateContract,
  onApproveGate,
  onOpenAltitude,
  isBusy,
}: MissionControlProps) {
  const [selectedGateOptions, setSelectedGateOptions] = useState<Record<string, string>>({});
  const [wireTargetId, setWireTargetId] = useState('');
  const [wireName, setWireName] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [promptMode, setPromptMode] = useState<'spec' | 'direct'>('spec');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, chatMessages.length]);

  const pendingGatesCount = graph.decisionGates.filter((g) => g.status === 'pending').length;
  const activeAgentsCount = graph.agents.filter(
    (a) => a.status === 'active' || a.status === 'waiting_gate'
  ).length;

  const selectedComponent =
    selection?.type === 'component'
      ? graph.components.find((c) => c.id === selection.id) ?? null
      : null;

  const selectedContract =
    selection?.type === 'contract'
      ? graph.contracts.find((c) => c.id === selection.id) ?? null
      : null;

  const selectedSticky =
    selection?.type === 'sticky'
      ? graph.stickies.find((s) => s.id === selection.id) ?? null
      : null;

  const activeContextLabel = selectedComponent
    ? `@${selectedComponent.title}`
    : selectedContract
      ? `@${selectedContract.name}`
      : 'Whole Workspace';

  const handleSubmitPrompt = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = promptInput.trim();
    if (!cleaned) return;
    onSendPrompt(cleaned, promptMode);
    setPromptInput('');
  };

  return (
    <aside className="mission-sidebar" aria-label="Agent Mission Control">
      <div className="mission-tabs four-tabs" role="tablist">
        <button
          id="tab-chat"
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          className={`mission-tab ${activeTab === 'chat' ? 'active' : ''}`}
          onClick={() => onChangeTab('chat')}
        >
          <MessageSquareText size={13} />
          <span>Prompt</span>
        </button>

        <button
          id="tab-agents"
          type="button"
          role="tab"
          aria-selected={activeTab === 'agents'}
          className={`mission-tab ${activeTab === 'agents' ? 'active' : ''}`}
          onClick={() => onChangeTab('agents')}
        >
          <Bot size={13} />
          <span>Agents</span>
          <span className="tab-badge">{activeAgentsCount}</span>
        </button>

        <button
          id="tab-inspector"
          type="button"
          role="tab"
          aria-selected={activeTab === 'inspector'}
          className={`mission-tab ${activeTab === 'inspector' ? 'active' : ''}`}
          onClick={() => onChangeTab('inspector')}
        >
          <SlidersHorizontal size={13} />
          <span>Inspect</span>
        </button>

        <button
          id="tab-gates"
          type="button"
          role="tab"
          aria-selected={activeTab === 'gates'}
          className={`mission-tab ${activeTab === 'gates' ? 'active' : ''}`}
          onClick={() => onChangeTab('gates')}
        >
          <ShieldAlert size={13} />
          <span>Gates</span>
          <span className={`tab-badge ${pendingGatesCount > 0 ? 'alert' : ''}`}>
            {pendingGatesCount}
          </span>
        </button>
      </div>

      {activeTab === 'chat' ? (
        <div className="chat-panel">
          <div className="chat-stream">
            {chatMessages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                <div className="chat-meta">
                  <strong>{msg.role === 'user' ? 'You' : 'Lattice AI'}</strong>
                  {msg.contextLabel && <span className="chat-ctx-pill">{msg.contextLabel}</span>}
                  <span>{msg.timestamp}</span>
                </div>

                <div className="chat-text">
                  {msg.text.split('\n').map((line, i) => (
                    <p key={i} style={{ margin: i === 0 ? 0 : '6px 0 0' }}>
                      {renderFormattedText(line)}
                    </p>
                  ))}
                </div>

                {msg.draftSpec && (
                  <div className={`draft-spec-card ${msg.draftSpec.status}`}>
                    <div className="mc-card-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FileCheck2 size={13} color="var(--accent)" />
                        <strong style={{ fontSize: 12.5 }}>{msg.draftSpec.title}</strong>
                      </div>
                      <span className={`kind-badge ${msg.draftSpec.kind}`}>
                        {msg.draftSpec.kind}
                      </span>
                    </div>

                    <div className="field-label" style={{ marginTop: 2 }}>
                      Proposed Intent
                    </div>
                    <p className="draft-spec-intent">{msg.draftSpec.intent}</p>

                    <div className="field-label">Verifiable Invariants</div>
                    <ul className="draft-spec-list">
                      {msg.draftSpec.invariants.map((inv, idx) => (
                        <li key={idx}>{inv}</li>
                      ))}
                    </ul>

                    {msg.draftSpec.contract && (
                      <>
                        <div className="field-label">Typed Contract</div>
                        <div className="code-chip" style={{ fontSize: 10.5 }}>
                          {msg.draftSpec.contract.name} ({msg.draftSpec.contract.protocol}):{' '}
                          {msg.draftSpec.contract.schema}
                        </div>
                      </>
                    )}

                    <div className="mc-actions" style={{ marginTop: 4 }}>
                      {msg.draftSpec.status === 'draft' ? (
                        <button
                          type="button"
                          className="icon-btn primary"
                          style={{ flex: 1, height: 30 }}
                          onClick={() => onApplyDraftSpec(msg.id, msg.draftSpec!)}
                        >
                          <Sparkles size={12} />
                          <span>
                            {msg.draftSpec.mode === 'new_component'
                              ? 'Approve Spec → Materialize & Sync'
                              : 'Approve Spec Update → Sync'}
                          </span>
                        </button>
                      ) : (
                        <span className="status-chip verified" style={{ padding: '4px 9px' }}>
                          <CheckCircle2 size={11} />
                          <span>Spec Approved &amp; Applied</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {msg.actions && msg.actions.length > 0 && (
                  <div className="chat-actions">
                    {msg.actions.map((action, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="chat-action-chip"
                        onClick={() => onExecuteChatAction(action)}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          <div className="chat-quick-bar">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                className="quick-prompt-chip"
                onClick={() => {
                  const inferredMode = q.toLowerCase().startsWith('draft spec') ? 'spec' : 'direct';
                  onSendPrompt(q, inferredMode);
                }}
              >
                {q}
              </button>
            ))}
          </div>

          <form className="chat-composer" onSubmit={handleSubmitPrompt}>
            <div className="chat-composer-top">
              <span className="chat-ctx-pill" title="Active spatial selection attached to prompt">
                Context: {activeContextLabel}
              </span>
              <div className="prompt-mode-toggle" role="group" aria-label="Prompt mode">
                <button
                  type="button"
                  className={`prompt-mode-btn ${promptMode === 'spec' ? 'active' : ''}`}
                  onClick={() => setPromptMode('spec')}
                  title="Spec-Driven Mode: drafts a reviewable spec before touching code"
                >
                  Spec Mode
                </button>
                <button
                  type="button"
                  className={`prompt-mode-btn ${promptMode === 'direct' ? 'active' : ''}`}
                  onClick={() => setPromptMode('direct')}
                  title="Direct Mode: ask questions, trace flows, or run actions directly"
                >
                  Direct
                </button>
              </div>
            </div>

            <div className="chat-input-wrap">
              <textarea
                id="lattice-prompt-input"
                className="chat-textarea"
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitPrompt();
                  }
                }}
                placeholder={
                  promptMode === 'spec'
                    ? 'Describe a feature or service to draft a spec before generating code…'
                    : 'Ask about this repo, fix drift, add invariants, or spawn a slice…'
                }
              />
              <button
                id="lattice-prompt-send-btn"
                type="submit"
                className="icon-btn primary square"
                disabled={!promptInput.trim() || isBusy}
                aria-label="Send prompt"
              >
                <Send size={14} />
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="mission-body">
          {activeTab === 'agents' && (
            <>
              {graph.agents.map((agent) => {
                const targetComp = graph.components.find((c) => c.id === agent.targetNodeId);
                const doneSteps = agent.steps.filter((s) => s.status === 'done').length;
                return (
                  <div key={agent.id} className="mc-card">
                    <div className="mc-card-top">
                      <div className="agent-identity">
                        <div
                          className="agent-avatar"
                          style={{ backgroundColor: agent.accent }}
                          aria-hidden="true"
                        >
                          {agent.name
                            .split(' ')
                            .map((w) => w[0])
                            .join('')
                            .slice(0, 2)}
                        </div>
                        <div>
                          <h3 className="mc-title">{agent.name}</h3>
                          <div className="mc-subtitle">{agent.role}</div>
                        </div>
                      </div>

                      <span
                        className={`status-chip ${
                          agent.status === 'waiting_gate'
                            ? 'drift'
                            : agent.status === 'completed'
                              ? 'verified'
                              : agent.status === 'paused'
                                ? 'draft'
                                : 'syncing'
                        }`}
                      >
                        {agent.status === 'waiting_gate'
                          ? 'Needs Gate'
                          : agent.status === 'completed'
                            ? 'Verified'
                            : agent.status === 'paused'
                              ? 'Paused'
                              : 'Active'}
                      </span>
                    </div>

                    <div className="field-group">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <span className="field-label">Intent Progress</span>
                        <span className="mc-subtitle">
                          {doneSteps}/{agent.steps.length} steps
                        </span>
                      </div>
                      <div className="step-list">
                        {agent.steps.map((step) => (
                          <div key={step.id} className={`step-row ${step.status}`}>
                            {step.status === 'done' ? (
                              <CheckCircle2 size={13} color="var(--status-ok)" />
                            ) : step.status === 'active' ? (
                              <Loader2 size={13} color="var(--accent)" />
                            ) : (
                              <Circle size={12} />
                            )}
                            <span>{step.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="field-group">
                      <span className="field-label">Blast Radius</span>
                      <div className="blast-chips">
                        {agent.blastRadius.map((item) => (
                          <span key={item} className="blast-chip">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="field-group">
                      <span className="field-label">Live Logs</span>
                      <div className="agent-logs">
                        {agent.logs.slice(-4).map((line, i) => (
                          <div key={i}>{line}</div>
                        ))}
                      </div>
                    </div>

                    <div className="mc-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onToggleAgentPause(agent.id)}
                        disabled={agent.status === 'completed'}
                      >
                        {agent.status === 'paused' ? (
                          <>
                            <Play size={12} />
                            <span>Resume</span>
                          </>
                        ) : (
                          <>
                            <Pause size={12} />
                            <span>Pause</span>
                          </>
                        )}
                      </button>

                      {targetComp && (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onFocusNode(targetComp.id)}
                        >
                          <Crosshair size={12} />
                          <span>Focus {targetComp.title}</span>
                        </button>
                      )}

                      {agent.status === 'waiting_gate' && pendingGatesCount > 0 && (
                        <button
                          type="button"
                          className="icon-btn primary"
                          onClick={() => onChangeTab('gates')}
                        >
                          <ShieldAlert size={12} />
                          <span>Review Gate</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {activeTab === 'inspector' && (
            <>
              {selectedComponent && (
                <div className="mc-card">
                  <div className="mc-card-top">
                    <div>
                      <span className="field-label">Selected Component</span>
                      <h3 className="mc-title" style={{ marginTop: 2 }}>
                        {selectedComponent.title}
                      </h3>
                    </div>
                    <span className={`kind-badge ${selectedComponent.kind}`}>
                      {selectedComponent.kind}
                    </span>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-title">
                      Component Name
                    </label>
                    <input
                      id="insp-title"
                      type="text"
                      className="field-input"
                      value={selectedComponent.title}
                      onChange={(e) =>
                        onUpdateComponent(selectedComponent.id, { title: e.target.value })
                      }
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-kind">
                      Architecture Role
                    </label>
                    <select
                      id="insp-kind"
                      className="field-select"
                      value={selectedComponent.kind}
                      onChange={(e) =>
                        onUpdateComponent(selectedComponent.id, {
                          kind: e.target.value as ComponentKind,
                        })
                      }
                    >
                      <option value="UI">UI</option>
                      <option value="Service">Service</option>
                      <option value="Data">Data</option>
                      <option value="Worker">Worker</option>
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-summary">
                      Summary
                    </label>
                    <textarea
                      id="insp-summary"
                      className="field-textarea"
                      value={selectedComponent.summary}
                      onChange={(e) =>
                        onUpdateComponent(selectedComponent.id, { summary: e.target.value })
                      }
                    />
                  </div>

                  <div className="mc-actions">
                    <button
                      id="inspector-sync-agent-btn"
                      type="button"
                      className="icon-btn primary"
                      onClick={() => onSyncAgent(selectedComponent.id)}
                    >
                      <Sparkles size={13} />
                      <span>Sync Agent</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onOpenAltitude(2, selectedComponent.id)}
                    >
                      <FileText size={12} />
                      <span>Intent</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onOpenAltitude(3, selectedComponent.id)}
                    >
                      <Code2 size={12} />
                      <span>Code</span>
                    </button>
                  </div>

                  <div
                    className="field-group"
                    style={{
                      paddingTop: 10,
                      borderTop: '1px dashed var(--border-subtle)',
                    }}
                  >
                    <span className="field-label">Quick Wire Contract</span>
                    <select
                      className="field-select"
                      value={wireTargetId}
                      onChange={(e) => setWireTargetId(e.target.value)}
                    >
                      <option value="">Select target component…</option>
                      {graph.components
                        .filter((c) => c.id !== selectedComponent.id)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            → {c.title} ({c.kind})
                          </option>
                        ))}
                    </select>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        className="field-input"
                        placeholder="Contract name (e.g. fetchQuota)"
                        value={wireName}
                        onChange={(e) => setWireName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={!wireTargetId}
                        onClick={() => {
                          if (!wireTargetId) return;
                          onCreateContract(
                            selectedComponent.id,
                            wireTargetId,
                            wireName.trim() || 'callContract'
                          );
                          setWireName('');
                          setWireTargetId('');
                        }}
                      >
                        <Cable size={13} />
                        <span>Wire</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {selectedContract && (
                <div className="mc-card">
                  <div className="mc-card-top">
                    <div>
                      <span className="field-label">Typed Contract Edge</span>
                      <h3
                        className="mc-title"
                        style={{ marginTop: 2, fontFamily: 'var(--font-mono)' }}
                      >
                        {selectedContract.name}
                      </h3>
                    </div>
                    <span className={`status-chip ${selectedContract.status}`}>
                      {selectedContract.status}
                    </span>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-contract-name">
                      Contract Name
                    </label>
                    <input
                      id="insp-contract-name"
                      type="text"
                      className="field-input"
                      value={selectedContract.name}
                      onChange={(e) =>
                        onUpdateContract(selectedContract.id, { name: e.target.value })
                      }
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-contract-protocol">
                      Protocol / Transport
                    </label>
                    <input
                      id="insp-contract-protocol"
                      type="text"
                      className="field-input"
                      value={selectedContract.protocol}
                      onChange={(e) =>
                        onUpdateContract(selectedContract.id, { protocol: e.target.value })
                      }
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="insp-contract-schema">
                      Typed Payload Schema
                    </label>
                    <textarea
                      id="insp-contract-schema"
                      className="field-textarea"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
                      value={selectedContract.schema}
                      onChange={(e) =>
                        onUpdateContract(selectedContract.id, { schema: e.target.value })
                      }
                    />
                  </div>

                  {selectedContract.driftDetail && (
                    <div
                      className="conflict-box left"
                      style={{ background: 'var(--status-drift-soft)' }}
                    >
                      <strong style={{ fontSize: 12, color: 'var(--status-drift)' }}>
                        Contract Drift Detected
                      </strong>
                      <span style={{ fontSize: 12 }}>{selectedContract.driftDetail}</span>
                    </div>
                  )}

                  <div className="mc-actions">
                    <button
                      id="inspector-wire-contract-btn"
                      type="button"
                      className="icon-btn primary"
                      onClick={() => onWireContract(selectedContract.id)}
                    >
                      <Cable size={13} />
                      <span>Wire Contract</span>
                    </button>
                    {selectedContract.status === 'drift' && pendingGatesCount > 0 && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onChangeTab('gates')}
                      >
                        <ShieldAlert size={13} />
                        <span>Open Gate</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {selectedSticky && (
                <div className="mc-card">
                  <span className="field-label">Sticky Note</span>
                  <p className="mc-subtitle" style={{ margin: 0 }}>
                    Edit the note directly on the spatial canvas or switch its archival paper tone
                    from the sticky card header.
                  </p>
                </div>
              )}

              {!selectedComponent && !selectedContract && !selectedSticky && (
                <div className="mc-card">
                  <h3 className="mc-title">Workspace Inspector</h3>
                  <p className="mc-subtitle" style={{ margin: 0 }}>
                    Click any component card or typed contract pill on the canvas to inspect its
                    intent, schema, or dispatch an agent action.
                  </p>
                  <div className="blast-chips">
                    {graph.components.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="icon-btn"
                        onClick={() => onFocusNode(c.id)}
                      >
                        <span>{c.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'gates' && (
            <>
              {graph.decisionGates.map((gate) => {
                const chosenOptionId =
                  selectedGateOptions[gate.id] ?? gate.resolvedOptionId ?? gate.recommendedOptionId;
                const isPending = gate.status === 'pending';

                return (
                  <div key={gate.id} className={`mc-card ${isPending ? 'highlight' : ''}`}>
                    <div className="mc-card-top">
                      <div>
                        <span
                          className="field-label"
                          style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}
                        >
                          <GitPullRequestDraft size={11} />
                          Decision Gate
                        </span>
                        <h3 className="mc-title" style={{ marginTop: 3 }}>
                          {gate.title}
                        </h3>
                      </div>
                      <span className={`status-chip ${isPending ? 'drift' : 'verified'}`}>
                        {isPending ? (
                          <>
                            <AlertTriangle size={10} />
                            <span>Pending</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={10} />
                            <span>Approved</span>
                          </>
                        )}
                      </span>
                    </div>

                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                      {gate.summary}
                    </p>

                    <div className="conflict-compare">
                      <div className="conflict-box left">
                        <span className="field-label">
                          {gate.conflictLeft.component} · {gate.conflictLeft.file}
                        </span>
                        <code className="conflict-snippet">{gate.conflictLeft.snippet}</code>
                      </div>
                      <div className="conflict-box right">
                        <span className="field-label">
                          {gate.conflictRight.component} · {gate.conflictRight.file}
                        </span>
                        <code className="conflict-snippet">{gate.conflictRight.snippet}</code>
                      </div>
                    </div>

                    <div className="field-group">
                      <span className="field-label">Resolution Strategy</span>
                      {gate.options.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!isPending}
                          className={`gate-option ${chosenOptionId === opt.id ? 'selected' : ''}`}
                          onClick={() =>
                            setSelectedGateOptions((prev) => ({ ...prev, [gate.id]: opt.id }))
                          }
                        >
                          <span className="gate-option-label">{opt.label}</span>
                          <span className="gate-option-desc">{opt.description}</span>
                          <div className="blast-chips" style={{ marginTop: 2 }}>
                            {opt.impactedFiles.map((f) => (
                              <span key={f} className="blast-chip">
                                {f}
                              </span>
                            ))}
                          </div>
                        </button>
                      ))}
                    </div>

                    {isPending ? (
                      <div className="mc-actions">
                        <button
                          id="approve-decision-gate-btn"
                          type="button"
                          className="icon-btn primary"
                          style={{ flex: 1 }}
                          disabled={isBusy}
                          onClick={() => onApproveGate(gate.id, chosenOptionId)}
                        >
                          <CheckCircle2 size={14} />
                          <span>
                            {isBusy ? 'Patching & Verifying…' : 'Approve, Rewrite & Verify'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onFocusNode(gate.sourceNodeId)}
                          title="Focus conflict on canvas"
                        >
                          <Crosshair size={13} />
                        </button>
                      </div>
                    ) : (
                      <div className="mc-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ flex: 1 }}
                          onClick={() => onOpenAltitude(3, gate.sourceNodeId)}
                        >
                          <Code2 size={13} />
                          <span>Inspect Live Diff &amp; TAP Output</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
