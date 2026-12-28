import React from 'react';
import { ArrowLeft, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  SAMPLE_RESIDENT_ID,
  SAMPLE_SCENARIOS,
  type SampleSandboxData,
  type SampleScenario,
} from '../lib/sampleResidentSandbox';
import type { HostelState, InterfaceThemePrefs } from '../types';
import { ResidentPortal } from './ResidentPortal';

interface SampleResidentPortalViewProps {
  sandbox: SampleSandboxData;
  onUpdateSandboxState: (fn: (draft: HostelState) => void) => boolean;
  onChangeScenario: (scenario: SampleScenario) => void;
  onResetSandbox: () => void;
  onClose: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onPreviewTheme: (theme: InterfaceThemePrefs) => void;
  onRevertThemePreview: () => void;
}

export const SampleResidentPortalView: React.FC<SampleResidentPortalViewProps> = ({
  sandbox,
  onUpdateSandboxState,
  onChangeScenario,
  onResetSandbox,
  onClose,
  notify,
  onPreviewTheme,
  onRevertThemePreview,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--ui-canvas)] overflow-hidden">
      {/* Pinned Sample Preview Banner */}
      <div className="shrink-0 bg-[#173042] text-white border-b border-[var(--ui-secondary)]/50 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ui-secondary)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#173042] shrink-0">
            <ShieldCheck className="w-3 h-3" />
            Sample mode
          </span>
          <span className="text-xs text-white/90 truncate">
            Isolated resident preview — changes never affect real residents or accounting.
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Switch sample resident scenario"
            value={sandbox.scenario}
            onChange={(e) => onChangeScenario(e.target.value as SampleScenario)}
            className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[var(--ui-secondary)]"
          >
            {SAMPLE_SCENARIOS.map((sc) => (
              <option key={sc.id} value={sc.id} className="text-[#173042] bg-white">
                {sc.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onResetSandbox}
            title="Reset sample data"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white text-[#173042] hover:bg-[#F3F5F7] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Admin</span>
          </button>
        </div>
      </div>

      {/* Live ResidentPortal rendered against isolated sandbox state */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <ResidentPortal
          key={`${sandbox.scenario}_${sandbox.state.log[0]?.t || ''}`}
          state={sandbox.state}
          residentId={SAMPLE_RESIDENT_ID}
          updateState={onUpdateSandboxState}
          onSignOut={onClose}
          notify={notify}
          syncState="local"
          sampleMode
          onPreviewTheme={onPreviewTheme}
          onRevertThemePreview={onRevertThemePreview}
        />
      </div>
    </div>
  );
};
