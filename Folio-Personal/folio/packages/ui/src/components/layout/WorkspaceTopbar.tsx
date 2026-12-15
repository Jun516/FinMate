import React from 'react';
import { Moon, RefreshCw } from 'lucide-react';
import { useTheme } from './ThemeProvider';
import { useAtom, useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { activeSymbolAtom, activeViewAtom, navSectionAtom } from '../../atoms';
import type { WorkspaceView } from '@finagent/core';

const TABS: Array<{ labelKey: string; view: WorkspaceView }> = [
  { labelKey: 'kLines', view: 'chart' },
  { labelKey: 'statements', view: 'financials' },
  { labelKey: 'news', view: 'news' },
  { labelKey: 'reports', view: 'overview' },
];

/** Stitch's persistent center-column header: asset tabs stay available while
 * the existing Folio navigation controls the actual page surface below. */
export const WorkspaceTopbar: React.FC = () => {
  const { t } = useTranslation();
  const activeSymbol = useAtomValue(activeSymbolAtom);
  const [navSection, navigate] = useAtom(navSectionAtom);
  const theme = useTheme();
  const [activeView, setActiveView] = useAtom(activeViewAtom);
  const showAssetTabs = navSection !== 'today' && navSection !== 'alerts' && navSection !== 'events' && navSection !== 'profile' && navSection !== 'settings';

  const selectTab = (view: WorkspaceView) => {
    navigate('watchlist');
    setActiveView(view);
  };

  return (
    <header className="folio-workspace-topbar flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-6">
      <div className="flex min-w-0 items-center gap-7">
        <div className="folio-workspace-topbar-title shrink-0">FinMate Research</div>
        {showAssetTabs && (
          <nav aria-label={t('navigation.workspaceTabs')} className="folio-workspace-topbar-tabs flex h-full items-center gap-5">
            {TABS.map((tab) => (
              <button
                key={tab.labelKey}
                type="button"
                aria-pressed={activeSymbol != null && navSection === 'watchlist' && activeView === tab.view}
                onClick={() => selectTab(tab.view)}
                className={`folio-workspace-topbar-tab ${activeSymbol != null && navSection === 'watchlist' && activeView === tab.view ? 'folio-workspace-topbar-tab--active' : ''}`}
              >
                {t(`navigation.${tab.labelKey}`)}
              </button>
            ))}
          </nav>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 text-foreground/48">
        <button aria-label="返回投研助手" title="返回投研助手" onClick={() => navigate('personal')}>投研助手</button>
        <button aria-label="切换明暗主题" onClick={() => theme.setMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}><Moon className="h-3.5 w-3.5" aria-hidden="true" /></button>
        <span className="folio-workspace-status"><span />{t('navigation.agentPanel')}</span>
      </div>
    </header>
  );
};
