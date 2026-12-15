import React, { useEffect, useState } from 'react';
import { Allotment } from 'allotment';
import 'allotment/dist/style.css';
import { useAtomValue, useSetAtom } from 'jotai';
import { agentPanelVisibleAtom, navSectionAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { PersonalDesk } from '../personal/PersonalDesk';
import { deskTabAtom, deskFocusAtom } from '../personal/common';
import { readPersisted, writePersisted } from '../../lib/persistedPrefs';
import { ErrorBoundary } from '../primitives/ErrorBoundary';
import { Sidebar } from './Sidebar';
import { FinanceWorkspace } from '../workspace/FinanceWorkspace';
import { AgentPanel } from '../agent/AgentPanel';
import { WorkspaceTopbar } from './WorkspaceTopbar';

const SIZES_KEY = 'allotmentSizes';
const DEFAULT_SIZES = [240, 640, 400];

export const WorkbenchShell: React.FC = () => {
  const agentPanelVisible = useAtomValue(agentPanelVisibleAtom);
  const isDesk = useAtomValue(navSectionAtom) === 'personal';
  const navigate = useSetAtom(navSectionAtom);
  const tab = useSetAtom(deskTabAtom);
  const focus = useSetAtom(deskFocusAtom);
  const client = useFinagentClient();
  useEffect(() => client.personal?.onReveal((destination,id) => {
    focus(id);
    tab(destination);
    navigate('personal');
  }), [client, tab, navigate, focus]);
  const [sizes, setSizes] = useState<number[]>(() => readPersisted<number[]>(SIZES_KEY, DEFAULT_SIZES));
  const [isNarrow, setIsNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 900);

  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Keep persisted sizes sane: always three panes, positive values.
  const normalized = sizes.length === 3 && sizes.every((s) => Number.isFinite(s) && s > 0)
    ? sizes
    : DEFAULT_SIZES;

  const handleDragEnd = (next: number[]): void => {
    // Allotment redistributes the hidden pane's width when Copilot is closed.
    // Keep the user's sidebar preference while preserving the last Copilot
    // width for the next time the third pane is restored.
    if (next.length === 2) {
      setSizes((current) => [next[0] ?? current[0], current[1], current[2]]);
      return;
    }
    setSizes(next);
    writePersisted(SIZES_KEY, next);
  };

  // When the agent panel toggles off and back on, Allotment restores its
  // remembered width automatically; no extra state required.
  const showAgent = agentPanelVisible && !isNarrow && !isDesk;

  return (
    <div className="relative h-full flex-1 overflow-hidden">
      <Allotment
        key={showAgent ? 'workbench-with-agent' : isNarrow ? 'workbench-narrow' : 'workbench-without-agent'}
        className="h-full"
        defaultSizes={showAgent ? normalized : isNarrow ? [56, Math.max(320, normalized[1])] : [normalized[0], Math.max(720, normalized[1] + normalized[2])]}
        onDragEnd={handleDragEnd}
      >
        <Allotment.Pane minSize={isNarrow ? 56 : 200} preferredSize={isNarrow ? 56 : normalized[0]}>
          <Sidebar />
        </Allotment.Pane>
        <Allotment.Pane minSize={isNarrow ? 320 : 500}>
          <ErrorBoundary>
            {isDesk ? <PersonalDesk /> : <div className="flex h-full min-h-0 flex-col">
              <WorkspaceTopbar />
              <div className="min-h-0 flex-1">
                <FinanceWorkspace />
              </div>
            </div>}
          </ErrorBoundary>
        </Allotment.Pane>
        {showAgent && (
          <Allotment.Pane minSize={320} preferredSize={normalized[2]} snap>
            <ErrorBoundary>
              <AgentPanel />
            </ErrorBoundary>
          </Allotment.Pane>
        )}
      </Allotment>
    </div>
  );
};
