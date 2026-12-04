import { createTwoFilesPatch } from 'diff';
import {
  CheckCircle2,
  Columns2,
  FileCode2,
  Play,
  RotateCcw,
  Save,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { TestRunResult } from '../types/lattice';

interface CodeDiffViewProps {
  files: Record<string, string>;
  baselineFiles: Record<string, string>;
  activeFile: string;
  onSelectFile: (filePath: string) => void;
  onChangeFile: (filePath: string, content: string) => void;
  onSaveFile: (filePath: string) => void;
  onResetFile: (filePath: string) => void;
  dirtyFiles: Set<string>;
  lastTestRun: TestRunResult | null;
  onRunTests: () => void;
  isVerifying: boolean;
}

export function CodeDiffView({
  files,
  baselineFiles,
  activeFile,
  onSelectFile,
  onChangeFile,
  onSaveFile,
  onResetFile,
  dirtyFiles,
  lastTestRun,
  onRunTests,
  isVerifying,
}: CodeDiffViewProps) {
  const [showDiff, setShowDiff] = useState(true);

  const filePaths = useMemo(() => Object.keys(files).sort(), [files]);
  const currentPath = files[activeFile] !== undefined ? activeFile : filePaths[0] ?? '';
  const currentContent = files[currentPath] ?? '';
  const baselineContent = baselineFiles[currentPath] ?? '';

  const lineNumbers = useMemo(() => {
    const count = Math.max(1, currentContent.split('\n').length);
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [currentContent]);

  const diffLines = useMemo(() => {
    if (currentContent === baselineContent) return [];
    const patch = createTwoFilesPatch(
      `a/${currentPath}`,
      `b/${currentPath}`,
      baselineContent,
      currentContent,
      'baseline',
      'working tree',
      { context: 3 }
    );
    return patch.split('\n').slice(2);
  }, [baselineContent, currentContent, currentPath]);

  const diffStats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const line of diffLines) {
      if (line.startsWith('+') && !line.startsWith('+++')) added += 1;
      if (line.startsWith('-') && !line.startsWith('---')) removed += 1;
    }
    return { added, removed };
  }, [diffLines]);

  const isModifiedFromBaseline = currentContent !== baselineContent;
  const isDirty = dirtyFiles.has(currentPath);

  return (
    <div className="code-view">
      <div className="code-upper">
        <aside className="file-sidebar" aria-label="Workspace files">
          <div className="nav-section-label">Workspace Files</div>
          {filePaths.map((path) => {
            const changed = files[path] !== (baselineFiles[path] ?? '');
            return (
              <button
                key={path}
                type="button"
                className={`file-btn ${path === currentPath ? 'active' : ''}`}
                onClick={() => onSelectFile(path)}
                title={path}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <FileCode2 size={13} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {path.replace(/^src\//, '')}
                  </span>
                </span>
                {changed && (
                  <span
                    className="file-modified-dot"
                    title="Modified compared to baseline"
                  />
                )}
              </button>
            );
          })}
        </aside>

        <section className="code-workbench">
          <div className="code-toolbar">
            <div className="code-filepath">
              <span>{currentPath}</span>
              {isModifiedFromBaseline && (
                <span className="status-chip syncing">
                  +{diffStats.added} / -{diffStats.removed}
                </span>
              )}
              {isDirty && <span className="mc-subtitle">(unsaved)</span>}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowDiff((v) => !v)}
              >
                <Columns2 size={13} />
                <span>{showDiff ? 'Hide Diff' : 'Show Diff'}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => onResetFile(currentPath)}
                disabled={!isModifiedFromBaseline}
                title="Revert file to baseline"
              >
                <RotateCcw size={13} />
                <span>Revert</span>
              </button>
              <button
                id="code-save-btn"
                type="button"
                className="icon-btn primary"
                onClick={() => onSaveFile(currentPath)}
              >
                <Save size={13} />
                <span>Save &amp; Verify</span>
              </button>
            </div>
          </div>

          <div className={`code-split ${showDiff ? '' : 'single'}`}>
            <div className="editor-pane">
              <div className="pane-subbar">
                <span>Editable Source</span>
                <span>{lineNumbers.length} lines · ESM</span>
              </div>
              <div className="editor-scroll">
                <div className="line-gutter" aria-hidden="true">
                  {lineNumbers.map((num) => (
                    <div key={num}>{num}</div>
                  ))}
                </div>
                <textarea
                  id="code-editor-textarea"
                  className="code-textarea"
                  spellCheck={false}
                  value={currentContent}
                  onChange={(e) => onChangeFile(currentPath, e.target.value)}
                />
              </div>
            </div>

            {showDiff && (
              <div className="diff-pane">
                <div className="pane-subbar">
                  <span>Unified Diff (vs. baseline)</span>
                  <span>
                    {isModifiedFromBaseline
                      ? `+${diffStats.added} −${diffStats.removed}`
                      : 'Clean'}
                  </span>
                </div>
                <div className="diff-scroll">
                  {diffLines.length === 0 ? (
                    <div className="diff-empty">
                      No edits yet for <code>{currentPath}</code>. Edit the file or approve a
                      Decision Gate to inspect live unified diffs here.
                    </div>
                  ) : (
                    diffLines.map((line, idx) => {
                      let cls = 'diff-line';
                      if (line.startsWith('@@')) cls += ' hunk';
                      else if (line.startsWith('+') && !line.startsWith('+++')) cls += ' add';
                      else if (line.startsWith('-') && !line.startsWith('---')) cls += ' del';
                      return (
                        <div key={idx} className={cls}>
                          {line || ' '}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="tap-console" aria-label="Test verification console">
        <div className="tap-header">
          <div className="tap-summary">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Terminal size={13} />
              <strong>node --test --test-reporter=tap</strong>
            </span>
            {lastTestRun && (
              <>
                <span
                  className={lastTestRun.ok ? 'tap-ok' : 'tap-fail'}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  {lastTestRun.ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {lastTestRun.passed}/{lastTestRun.total} passed
                  {lastTestRun.failed > 0 ? ` · ${lastTestRun.failed} failed` : ''}
                </span>
                <span className="tap-meta">
                  ({lastTestRun.durationMs}ms · {lastTestRun.runner})
                </span>
              </>
            )}
          </div>
          <button
            id="tap-run-tests-btn"
            type="button"
            className="icon-btn"
            style={{
              height: 26,
              background: 'rgba(255,255,255,0.08)',
              borderColor: 'rgba(255,255,255,0.16)',
              color: '#f2ece2',
            }}
            onClick={onRunTests}
            disabled={isVerifying}
          >
            <Play size={11} />
            <span>{isVerifying ? 'Running…' : 'Run Tests'}</span>
          </button>
        </div>

        <pre className="tap-pre">
          {lastTestRun
            ? lastTestRun.tapOutput.split('\n').map((line, i) => {
                let cls = '';
                if (line.startsWith('ok ')) cls = 'tap-ok';
                else if (line.startsWith('not ok ') || line.includes('error:')) cls = 'tap-fail';
                else if (line.startsWith('#') || line.startsWith('TAP ')) cls = 'tap-meta';
                return (
                  <div key={i} className={cls}>
                    {line}
                  </div>
                );
              })
            : 'Click "Run Tests" to execute the contract test suite.'}
        </pre>
      </section>
    </div>
  );
}
