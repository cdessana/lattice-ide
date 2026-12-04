import {
  Code2,
  FileText,
  Layers,
  Moon,
  RotateCcw,
  Search,
  Sun,
} from 'lucide-react';
import type { Altitude, ThemeMode, WorkspaceMode } from '../types/lattice';

interface TopBarProps {
  workspaceName: string;
  altitude: Altitude;
  onAltitudeChange: (alt: Altitude) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  mode: WorkspaceMode;
  onResetDemo: () => void;
  onOpenAskSlice: () => void;
  isBusy: boolean;
}

export function TopBar({
  workspaceName,
  altitude,
  onAltitudeChange,
  theme,
  onToggleTheme,
  mode,
  onResetDemo,
  onOpenAskSlice,
  isBusy,
}: TopBarProps) {
  return (
    <header className="lattice-topbar">
      <div className="topbar-left">
        <div className="brand-mark">
          <div className="brand-glyph" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 32 32" fill="none">
              <path
                d="M7 10L16 5L25 10V22L16 27L7 22V10Z"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <path
                d="M7 10L16 15L25 10M16 15V27"
                stroke="#C4532A"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="brand-title">Lattice IDE</h1>
        </div>
        <span className="brand-workspace" title="Active workspace">
          {workspaceName}
        </span>

        <button
          id="ask-repo-btn"
          type="button"
          className="icon-btn"
          onClick={onOpenAskSlice}
          title="Ask a question to spawn a grounded ephemeral architecture slice (Cmd/Ctrl+K)"
        >
          <Search size={13} />
          <span>Ask Repo</span>
          <span className="altitude-kbd">⌘K</span>
        </button>
      </div>

      <nav className="altitude-switcher" aria-label="Semantic zoom altitude">
        <button
          id="altitude-btn-1"
          type="button"
          className={`altitude-btn ${altitude === 1 ? 'active' : ''}`}
          onClick={() => onAltitudeChange(1)}
        >
          <Layers size={14} />
          <span>Spatial Canvas</span>
          <span className="altitude-kbd">1</span>
        </button>
        <button
          id="altitude-btn-2"
          type="button"
          className={`altitude-btn ${altitude === 2 ? 'active' : ''}`}
          onClick={() => onAltitudeChange(2)}
        >
          <FileText size={14} />
          <span>Intent &amp; Contracts</span>
          <span className="altitude-kbd">2</span>
        </button>
        <button
          id="altitude-btn-3"
          type="button"
          className={`altitude-btn ${altitude === 3 ? 'active' : ''}`}
          onClick={() => onAltitudeChange(3)}
        >
          <Code2 size={14} />
          <span>Code &amp; Diffs</span>
          <span className="altitude-kbd">3</span>
        </button>
      </nav>

      <div className="topbar-right">
        <div
          className="mode-pill"
          title={
            mode === 'daemon'
              ? 'Connected to local Express + WebSocket daemon watching demo-workspace/'
              : 'Running in zero-backend Virtual Workspace mode (interactive in browser)'
          }
        >
          <span className={`mode-dot ${mode}`} />
          <span>{mode === 'daemon' ? 'Local Daemon · :4310' : 'Virtual Workspace'}</span>
        </div>

        <button
          id="reset-demo-btn"
          type="button"
          className="icon-btn"
          onClick={onResetDemo}
          disabled={isBusy}
          title="Reset workspace back to the initial drift scenario"
        >
          <RotateCcw size={13} />
          <span>Reset</span>
        </button>

        <button
          id="theme-toggle-btn"
          type="button"
          className="icon-btn square"
          onClick={onToggleTheme}
          title={
            theme === 'light'
              ? 'Switch to Obsidian Ink (Dark)'
              : 'Switch to Studio Paper (Light)'
          }
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
