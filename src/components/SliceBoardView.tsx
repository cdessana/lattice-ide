import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Code2,
  Sparkles,
  X,
} from 'lucide-react';
import type { EphemeralSlice } from '../types/lattice';

interface SliceBoardViewProps {
  slice: EphemeralSlice;
  onTogglePin: (sliceId: string) => void;
  onCloseSlice: (sliceId: string) => void;
  onJumpToCode: (file: string, componentId: string) => void;
  onFocusOnCanvas: (componentId: string) => void;
}

export function SliceBoardView({
  slice,
  onTogglePin,
  onCloseSlice,
  onJumpToCode,
  onFocusOnCanvas,
}: SliceBoardViewProps) {
  return (
    <div className="slice-board">
      <div className="slice-header">
        <div>
          <div className="slice-eyebrow">
            <Sparkles size={12} />
            <span>Question-Driven Ephemeral Slice</span>
            {slice.pinned && <span className="status-chip verified">Pinned Tour</span>}
          </div>
          <h2 className="slice-title">{slice.query}</h2>
          <p className="slice-summary">{slice.answerSummary}</p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            className={`icon-btn ${slice.pinned ? 'primary' : ''}`}
            onClick={() => onTogglePin(slice.id)}
          >
            <Bookmark size={13} />
            <span>{slice.pinned ? 'Pinned as Tour' : 'Pin Living Tour'}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onCloseSlice(slice.id)}
          >
            <X size={13} />
            <span>Close Slice</span>
          </button>
        </div>
      </div>

      <div className="slice-flow-track">
        {slice.nodes.map((node, index) => {
          const outEdge = slice.edges.find((e) => e.sourceId === node.componentId);
          return (
            <div key={node.componentId} className="slice-step-group">
              <div className={`slice-card ${node.status === 'drift' ? 'is-drift' : ''}`}>
                <div className="node-header">
                  <span className={`kind-badge ${node.kind}`}>{node.kind}</span>
                  <span className={`status-chip ${node.status}`}>
                    {node.status === 'drift' ? (
                      <>
                        <AlertTriangle size={10} />
                        <span>Drift</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={10} />
                        <span>Verified</span>
                      </>
                    )}
                  </span>
                </div>

                <h3 className="node-title">{node.title}</h3>
                <p className="node-summary">{node.roleSummary}</p>

                <div className="slice-citation">
                  <code>
                    {node.file}:{node.line} · {node.symbol}()
                  </code>
                </div>

                <div className="mc-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="icon-btn primary"
                    style={{ height: 28, fontSize: 11.5 }}
                    onClick={() => onJumpToCode(node.file, node.componentId)}
                  >
                    <Code2 size={12} />
                    <span>Open Citation</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 28, fontSize: 11.5 }}
                    onClick={() => onFocusOnCanvas(node.componentId)}
                  >
                    <span>Focus Main Board</span>
                  </button>
                </div>
              </div>

              {index < slice.nodes.length - 1 && (
                <div className="slice-connector">
                  <div
                    className={`slice-edge-pill ${
                      outEdge?.status === 'drift' ? 'drift' : 'verified'
                    }`}
                  >
                    <strong>{outEdge?.contractName ?? 'flows to'}</strong>
                    <ArrowRight size={12} />
                  </div>
                  {outEdge && <span className="slice-edge-note">{outEdge.explanation}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
