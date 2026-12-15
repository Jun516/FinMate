import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { completeOnboardingAtom, disclaimersAcceptedAtom, llmStateAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import {
  loadConnections,
  loadHealthCheck,
  type ConnectionEntry,
  type HealthCheckReport,
} from '../../client/connections';
import { buildWizardSteps, nextStep, prevStep, stepIndex, type WizardStep } from './wizardState';
import { WelcomeStep } from './WelcomeStep';
import { ConnectAiStep } from './ConnectAiStep';
import { ProviderConnectStep } from './ProviderConnectStep';
import { EnvironmentStep } from './EnvironmentStep';
import { Button } from '../primitives/Button';

const STEP_SHORT_KEY: Record<WizardStep, string> = {
  welcome: 'onboarding.welcome.titleShort',
  'connect-ai': 'onboarding.connectAi.titleShort',
  'connect-data': 'onboarding.connectData.titleShort',
  broker: 'onboarding.broker.titleShort',
  environment: 'onboarding.environment.titleShort',
};

/** The first-run onboarding flow (spec §27–30). */
export const OnboardingWizard: React.FC<{ onComplete: () => void }> = ({ onComplete }) => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const [llmState] = useAtom(llmStateAtom);
  const [disclaimersAccepted] = useAtom(disclaimersAcceptedAtom);
  const complete = useSetAtom(completeOnboardingAtom);

  const llmConfigured = llmState.model != null;
  const steps = useMemo(() => buildWizardSteps({ llmConfigured }), [llmConfigured]);

  const [current, setCurrent] = useState<WizardStep>(steps[0]);
  const [entries, setEntries] = useState<ConnectionEntry[]>([]);
  const [report, setReport] = useState<HealthCheckReport | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  // Keep the current step in sync if the sequence shrinks (e.g. AI configured).
  useEffect(() => {
    if (!steps.includes(current)) setCurrent(steps[0]);
  }, [steps, current]);

  const refresh = useCallback(async () => {
    const [conns, health] = await Promise.all([loadConnections(client), loadHealthCheck(client)]);
    setEntries(conns);
    setReport(health);
    setHealthLoading(false);
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const longbridge = entries.find((entry) => entry.providerId === 'longbridge') ?? null;

  const finish = useCallback(() => {
    complete();
    onComplete();
  }, [complete, onComplete]);

  const canContinue =
    current === 'welcome' ? disclaimersAccepted : current === 'connect-ai' ? llmConfigured : true;

  const index = stepIndex(steps, current);
  const isLast = index === steps.length - 1;

  const onContinue = () => {
    if (!canContinue) return;
    if (isLast) {
      finish();
    } else {
      setCurrent(nextStep(steps, current));
    }
  };

  return (
    <div
      className="flex h-full flex-col bg-surface"
      role="dialog"
      aria-label={t('onboarding.setupAria')}
      data-testid="onboarding-wizard"
    >
      <header className="border-b border-border bg-surface-raised px-6 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="truncate text-[15px] font-semibold text-foreground">{client.personal ? 'FinMate' : t('onboarding.setupTitle')}</span>
            <span className="shrink-0 rounded-[5px] border border-border bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground/48">
              {t('onboarding.stepPrefix', { index: index + 1, total: steps.length })}
            </span>
          </div>
          <span className="shrink-0 text-[12px] text-foreground/48">{t(STEP_SHORT_KEY[current])}</span>
        </div>
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-foreground/8" aria-hidden="true">
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${((index + 1) / steps.length) * 100}%` }}
          />
        </div>
      </header>

      <div className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto bg-background px-6 py-5">
        {current === 'welcome' && client.personal && <section className="mb-6 rounded-2xl border border-border bg-surface px-6 py-5">
          <div className="mb-2 text-[11px] font-semibold tracking-widest text-primary">个人投研助手</div>
          <h1 className="text-[24px] font-semibold text-foreground">从一个值得持续验证的判断开始</h1>
          <div className="mt-5 grid gap-4 text-[13px] leading-6 text-foreground/75 sm:grid-cols-3">
            <p><b className="block text-foreground">01　记录判断</b>输入标的与条件，检查草稿后再保存。</p>
            <p><b className="block text-foreground">02　追踪证据</b>按计划检查数据。遇到缺口保留上次快照。</p>
            <p><b className="block text-foreground">03　回来复核</b>对照原始数据和旧判断，记录你的决定。</p>
          </div>
          <p className="mt-4 text-xs leading-5 text-foreground/65">可以先进入工作台，稍后再连接数据源、模型或网页端。新投研功能使用中文，已有工作台沿用下方语言设置。</p>
        </section>}
        {current === 'welcome' && <WelcomeStep />}
        {current === 'connect-ai' && <ConnectAiStep />}
        {current === 'connect-data' && (
          <ProviderConnectStep
            title={t('onboarding.connectData.title')}
            subtitle={t('onboarding.connectData.subtitle')}
            recommended
            entry={longbridge}
            onChanged={() => void refresh()}
          />
        )}
        {current === 'broker' && (
          <ProviderConnectStep
            title={t('onboarding.broker.title')}
            subtitle={t('onboarding.broker.subtitle')}
            entry={longbridge}
            onChanged={() => void refresh()}
          />
        )}
        {current === 'environment' && <EnvironmentStep report={report} loading={healthLoading} />}
      </div>

      <footer className="flex items-center justify-between border-t border-border bg-surface-raised px-6 py-4">
        <Button variant="ghost" size="sm" onClick={finish} data-testid="onboarding-skip">
          {client.personal ? '先进入工作台，稍后配置' : t('onboarding.skip')}
        </Button>
        <div className="flex items-center gap-2">
          {index > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrent(prevStep(steps, current))}
              data-testid="onboarding-back"
            >
              {t('onboarding.back')}
            </Button>
          )}
          <Button
            size="sm"
            onClick={onContinue}
            disabled={!canContinue}
            data-testid={isLast ? 'onboarding-finish' : 'onboarding-continue'}
          >
            {isLast ? t('onboarding.startFolio') : t('onboarding.continue')}
          </Button>
        </div>
      </footer>
    </div>
  );
};
