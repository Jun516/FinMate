import { useEffect, useRef, useState } from 'react';
import { Download, LoaderCircle, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Btn,
  Dialog,
  call,
  company,
  date,
  short,
  useMate,
  useRead,
} from './client';
import {
  analysisSource,
  buildDebate,
  stanceLabels,
  type DebateReport,
  type ResearchFacts,
} from './debate';
import { ThesisFields, defaultTerms, type ThesisTerms } from './ThesisFields';
import { exportReport } from './exportReport';

type Server = {
  id: string;
  name: string;
  enabled: boolean;
  status: string;
  tools: { name: string }[];
};
type Request = { server?: Pick<Server, 'id' | 'name'>; demo?: boolean };

async function readReport(
  symbol: string,
  serverId?: string,
): Promise<DebateReport> {
  const facts: ResearchFacts = await call('reportFacts', {
    symbol,
    ...(serverId ? { serverId } : {}),
  });
  if (facts.symbol && facts.symbol !== symbol) throw Error('标的不匹配');
  const hasData =
    (facts.quote?.price ?? 0) > 0 ||
    facts.bars?.some((b) => b.c > 0) ||
    facts.statement?.some(
      (s) => Number.isFinite(s.revenue) || Number.isFinite(s.margin),
    ) ||
    Number.isFinite(facts.pe) ||
    Number.isFinite(facts.pb);
  if (hasData)
    return buildDebate(symbol, {
      ...facts,
      symbol,
      bars: facts.bars ?? [],
      statement: facts.statement ?? [],
      sources: facts.sources ?? [],
      issues: facts.issues ?? [],
    });
  // Keep a failed lookup out of the demo's list of supporting sources.
  const demo = buildDebate(symbol);
  return { ...demo, issues: [...(facts.issues ?? []), ...demo.issues] };
}

function SaveJudgment({ report }: { report: DebateReport }) {
  const { run, busy, go } = useMate();
  const [terms, edit] = useState<ThesisTerms>({
    ...defaultTerms,
    direction: report.judge?.stance === 'down' ? 'down' : 'up',
  });
  const [saved, mark] = useState(false);
  const [notes, change] = useState({
    up: report.bull.join('\n'),
    down: report.bear.join('\n'),
  });
  const hypothesis = notes[terms.direction];
  if (saved)
    return (
      <div className="debateIndicator sp wrap">
        <b>
          已记录{report.demo ? '演示' : ''}判断 · {report.symbol}
        </b>
        <Btn icon="ArrowUpRight" on={() => go('research', report.symbol)}>
          查看判断复盘
        </Btn>
      </div>
    );
  return (
    <details className="debateSave">
      <summary>记录多空假设 · 纳入{report.demo ? '演示' : ''}复盘</summary>
      <form
        className="stack g12"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await run('recordDebate', {
            ...terms,
            symbol: report.symbol,
            hypothesis,
            demo: report.demo,
            model: !!report.judge,
            ...(report.demo ? { initial: report.evidence.quote?.price } : {}),
          });
          if (result) mark(true);
        }}
      >
        <ThesisFields terms={terms} onChange={edit} />
        <textarea
          aria-label="待验证判断"
          value={hypothesis}
          rows={3}
          maxLength={3000}
          required
          onChange={(event) =>
            change({ ...notes, [terms.direction]: event.target.value })
          }
        />
        <p>
          {report.demo
            ? '按本次模拟报价记入演示推演，和真实判断分开统计。'
            : '以 Folio 默认行情源的首个有效报价为基准，后续按采样报价验证。'}
          仅记录你的判断，不执行交易。
        </p>
        <button
          type="submit"
          disabled={busy || !hypothesis.trim()}
          className="action"
        >
          保存{terms.direction === 'up' ? '看多' : '看空'}判断
        </button>
      </form>
    </details>
  );
}

function ReportBody({ report }: { report: DebateReport }) {
  const { open } = useMate();
  return (
    <>
      <section className="debateSummary">
        <div className="sp wrap g8">
          <div className="row wrap">
            <b>{report.name}</b>
            <span className="badge">{analysisSource(report)}</span>
            <span className={report.demo ? 'badge warm' : 'badge'}>
              {report.demo ? '演示数据' : '数据快照'}
            </span>
          </div>
          <span className="muted s12">
            生成于 {date(report.generatedAt, true)}
          </span>
        </div>
        <p>
          {report.judge
            ? '风控裁决 · ' +
              stanceLabels[report.judge.stance] +
              '　' +
              report.judge.summary
            : report.summary}
        </p>
      </section>

      <div className="debateSides">
        {(['bull', 'bear'] as const).map((side) => {
          const bull = side === 'bull';
          const Icon = bull ? TrendingUp : TrendingDown;
          return (
            <section key={side} className={bull ? 'debateBull' : 'debateBear'}>
              <h3 className="row">
                <Icon size={19} aria-hidden />
                {bull ? '多方论据' : '空方论据'}
              </h3>
              <ul>
                {report[side].map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section>
        <h3>多空交锋</h3>
        <ol>
          {report.challenge.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ol>
      </section>

      {report.judge && (
        <section className="debateJudge">
          <h3>风控裁决 · {stanceLabels[report.judge.stance]}</h3>
          <p>{report.summary}</p>
          <p>
            <strong>关键风险　</strong>
            {report.judge.risk}
          </p>
          <p>
            <strong>下一步核查　</strong>
            {report.judge.check}
          </p>
        </section>
      )}
      <SaveJudgment report={report} />

      <section>
        <h3>财务与估值</h3>
        {report.facts.length ? (
          <dl className="debateFacts">
            {report.facts.map(({ label, value, detail }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="num">{value}</dd>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>暂无可核对的财务或估值数据。</p>
        )}
      </section>

      {report.indicators.length > 0 && (
        <section>
          <h3>后续跟踪</h3>
          <p className="s13">
            {report.demo && '示例阈值仅供演示，请按实际数据调整。'}
            打开草稿并确认后，跟踪计划才会生效。
          </p>
          {report.indicators.map(({ label, reason, draft }, i) => (
            <div className="debateIndicator sp wrap" key={i}>
              <div>
                <b>{label}</b>
                <p>{reason}</p>
              </div>
              <Btn
                kind="subbtn"
                icon="Radar"
                on={() =>
                  open('rule', {
                    symbol: report.symbol,
                    metric: draft.metric,
                    draft,
                  })
                }
              >
                跟踪指标
              </Btn>
            </div>
          ))}
        </section>
      )}

      <section className="debateFoot">
        <h3>数据来源与风险提示</h3>
        <p>{report.sources.join(' · ') || '快照未附数据来源，请另行核对。'}</p>
        {report.issues.length > 0 && (
          <ul>
            {report.issues.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        )}
        <p>
          {report.demo && '本报告使用模拟数据，不能用于判断实际行情。'}
          {report.judge
            ? '多空论据和风控裁决由模型生成，可能有误。指标草稿采用本地规则。'
            : '多空论据由本地规则生成。'}
          行情与财报时点可能不同。请核对原始披露，报告仅供研究参考。
        </p>
      </section>
    </>
  );
}

function Research({ symbol }: { symbol: string }) {
  const { notice, state, open } = useMate();
  const list = useRead('mcpList');
  const servers: Server[] = list.data?.servers ?? [];
  const eligible = servers.filter(
    (s) =>
      s.enabled &&
      s.status === 'connected' &&
      s.tools?.some(
        (tool) => tool.name === 'quote' || tool.name === 'get_quote',
      ),
  );
  const [choice, setChoice] = useState('');
  const server = eligible.find((s) => s.id === choice);
  // Changing the selection never contacts a server. Only an explicit request
  // captures a choice, so a late response cannot replace a newer report.
  const [request, generate] = useState<Request>({});
  const [reply, setReply] = useState<{
    request: Request;
    report: DebateReport;
  }>();
  const local = reply?.request === request ? reply.report : undefined;
  const [model, setModel] = useState<DebateReport>();
  const [showModel, selectModel] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const report =
    showModel && model && model.evidence === local?.evidence ? model : local;
  const activeRun = useRef(0);
  const allowed = state.snap.modelAvailable && state.snap.preferences.modelTeam;
  const roles = ['看多研究员', '看空研究员', '风控裁决'];
  useEffect(
    () => () => {
      activeRun.current++;
    },
    [],
  );
  function stop() {
    activeRun.current++;
    setStep(0);
    selectModel(false);
    setError('');
  }
  async function start() {
    if (!local || step || !allowed) return;
    if (model?.evidence === local.evidence) {
      selectModel(true);
      return;
    }
    const current = ++activeRun.current;
    setError('');
    let args: Record<string, unknown> = local.evidence;
    try {
      for (let i = 1; i <= 3; i++) {
        setStep(i);
        const result = await call('modelDebate', args);
        if (current !== activeRun.current) return;
        if (i < 3) {
          if (!result.token) throw Error('本轮模型未完成。');
          args = { token: result.token };
        } else {
          if (!result.judge) throw Error('未收到有效裁决。');
          setModel({
            ...local,
            generatedAt: Date.now(),
            bull: result.bull.arguments,
            bear: result.bear.arguments,
            challenge: [
              '多方 · ' + result.bull.challenge,
              '空方 · ' + result.bear.challenge,
            ],
            judge: result.judge,
          });
          selectModel(true);
        }
      }
    } catch (e) {
      if (current === activeRun.current) setError((e as Error).message);
    } finally {
      if (current === activeRun.current) setStep(0);
    }
  }
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      let next: DebateReport;
      try {
        next = request.demo
          ? buildDebate(symbol)
          : await readReport(symbol, request.server?.id);
      } catch {
        const demo = buildDebate(symbol);
        next = {
          ...demo,
          issues: ['本次数据读取失败，请稍后重试。', ...demo.issues],
        };
      }
      if (active) setReply({ request, report: next });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [symbol, request]);
  const origin = request.server ? 'MCP · ' + request.server.name : '默认数据源';
  return (
    <div className="debatePanel" aria-label="多空辩论">
      <div>
        <div className="debateTools">
          <label>
            报价来源
            <select
              value={server?.id ?? ''}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">默认数据源</option>
              {eligible.map((s) => (
                <option key={s.id} value={s.id}>
                  MCP · {s.name}
                </option>
              ))}
            </select>
          </label>
          <Btn
            kind="action"
            icon="RefreshCw"
            disabled={!!step || (!report && request.server?.id === server?.id)}
            on={() => {
              stop();
              generate({ server });
            }}
          >
            {report && !report.demo && request.server?.id === server?.id
              ? '重新生成'
              : '生成研报'}
          </Btn>
          <Btn
            on={() => {
              stop();
              generate({ demo: true });
            }}
            disabled={!!step || (!!request.demo && !report?.judge)}
          >
            本地演示
          </Btn>
          <Btn
            kind="linebtn"
            disabled={!report || !!step}
            on={() => {
              if (!report) return;
              try {
                exportReport(report);
              } catch {
                notice('研报下载失败，请重试。');
              }
            }}
          >
            <Download size={16} aria-hidden /> 下载 HTML
          </Btn>
        </div>
        <p className="s13">
          {list.error
            ? '无法读取 MCP 服务列表，仍可使用默认来源。'
            : list.data && !eligible.length
              ? '暂无已连接的 MCP 报价工具，可使用默认来源或本地演示。'
              : '选择 MCP 并点击生成时，仅向该服务发送标的代码 ' +
                symbol +
                '。'}
        </p>
      </div>

      <div role="status" aria-live="polite">
        {!report ? (
          <div className="debateBusy row">
            <LoaderCircle size={18} aria-hidden />
            {request.demo
              ? '正在生成本地演示…'
              : '正在读取' + origin + '，可随时切换到本地演示。'}
          </div>
        ) : report.demo ? (
          <div className="debateWarning">
            {!request.demo && origin + '未能提供可用数据，已切换至本地演示。'}
            以下内容和下载文件均使用模拟数据。
          </div>
        ) : (
          <span className="muted s13">
            已请求{origin}，实际数据来源与缺失项见报告末尾。
          </span>
        )}
      </div>
      {local && (
        <section className="debateMode stack g8" aria-label="辩论模式">
          <div className="row wrap g8">
            <b>辩论模式</b>
            <Btn
              kind={report?.judge || step ? 'linebtn sm' : 'action sm'}
              on={stop}
            >
              {step ? '停止后续轮次' : '本地规则'}
            </Btn>
            <Btn
              kind={report?.judge || step ? 'action sm' : 'linebtn sm'}
              icon="Sparkles"
              disabled={!allowed || !!step || !!report?.judge}
              on={start}
            >
              {model?.evidence === local.evidence ? '模型辩论' : '启动模型辩论'}
            </Btn>
            {!allowed && (
              <Btn
                on={() =>
                  open('settings', { tab: state.snap.modelAvailable ? 0 : 2 })
                }
              >
                配置模型与授权
              </Btn>
            )}
          </div>
          {step ? (
            <div className="debateBusy row" role="status">
              <LoaderCircle size={16} aria-hidden /> {step} / 3　
              {roles[step - 1]}分析中 · 当前仍显示本地规则
            </div>
          ) : (
            <p className="s13">
              {!state.snap.modelAvailable
                ? '当前为本地运行模式。使用 npm run start:pi 启动并配置模型，可启用三轮辩论。'
                : !allowed
                  ? '请先在投资偏好中允许多角色复核。'
                  : model?.evidence === local.evidence
                    ? '看多研究员 → 看空研究员 → 风控裁决 · 切换结果不会重复扣费。'
                    : '将本页' +
                      (local.demo ? '演示' : '公开') +
                      '指标依次交给看多研究员、看空研究员与风控裁决，调用三轮模型，可能产生费用。'}
            </p>
          )}
          {error && (
            <div className="debateWarning" role="alert">
              {error} 当前仍显示本地规则。
            </div>
          )}
        </section>
      )}
      {report && (
        <ReportBody
          key={report.generatedAt + '-' + !!report.judge}
          report={report}
        />
      )}
    </div>
  );
}

export function DebatePanel({ symbol }: { symbol: string }) {
  const { zen } = useMate();
  if (zen) {
    return (
      <Dialog title="深度研报">
        <p>Zen 隐私模式已隐藏研报并停用下载。请关闭 Zen 后重新打开研报。</p>
      </Dialog>
    );
  }
  const name = company(symbol);
  return (
    <Dialog
      title={
        '深度研报 · ' +
        name +
        (name === short(symbol) ? '' : ' ' + short(symbol))
      }
    >
      <Research key={symbol} symbol={symbol} />
    </Dialog>
  );
}
