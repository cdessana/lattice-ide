import { ArrowRight, Search, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { SUGGESTED_SLICE_QUERIES } from '../services/sliceEngine';

interface AskSliceModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitQuery: (query: string) => void;
}

export function AskSliceModal({ open, onClose, onSubmitQuery }: AskSliceModalProps) {
  const [query, setQuery] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    onSubmitQuery(cleaned);
    setQuery('');
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Ask repo to spawn an ephemeral slice"
      onClick={onClose}
    >
      <div className="ask-modal" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={handleSubmit} className="ask-input-row">
          <Search size={16} color="var(--accent)" />
          <input
            id="ask-slice-input"
            type="text"
            className="ask-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask a question to spawn a focused architecture slice…"
            autoFocus
          />
          <button type="submit" className="icon-btn primary" disabled={!query.trim()}>
            <Sparkles size={13} />
            <span>Spawn Slice</span>
          </button>
          <button
            type="button"
            className="icon-btn square"
            onClick={onClose}
            aria-label="Close Ask Repo modal"
          >
            <X size={14} />
          </button>
        </form>

        <div className="ask-suggestions">
          <div className="field-label" style={{ padding: '2px 4px 6px' }}>
            Suggested Repo Deep-Dives
          </div>
          {SUGGESTED_SLICE_QUERIES.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="ask-suggestion-btn"
              onClick={() => {
                onSubmitQuery(suggestion);
                onClose();
              }}
            >
              <span>{suggestion}</span>
              <ArrowRight size={13} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
