import { useEffect, useState } from 'react';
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
import { buildDebate, type DebateReport, type ResearchFacts } from './debate';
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

function ReportBody({ report }: { report: DebateReport }) {
  const { open } = useMate();
  return (
    <>
      <section className="debateSummary">
        <div className="sp wrap g8">
          <div className="row wrap">
            <b>{report.name}</b>
            <span className={report.demo ? 'badge warm' : 'badge'}>
              {report.demo ? '演示数据' : '数据快照'}
            </span>
          </div>
          <span className="muted s12">
            生成于 {date(report.generatedAt, true)}
          </span>
        </div>
        <p>{report.summary}</p>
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
          多空论据由本地规则生成，行情与财报时点可能不同。请核对原始披露，报告仅供研究参考。
        </p>
      </section>
    </>
  );
}

function Research({ symbol }: { symbol: string }) {
  const { notice } = useMate();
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
  const report = reply?.request === request ? reply.report : undefined;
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
            disabled={!report && request.server?.id === server?.id}
            on={() => generate({ server })}
          >
            {report && !report.demo && request.server?.id === server?.id
              ? '重新生成'
              : '生成研报'}
          </Btn>
          <Btn on={() => generate({ demo: true })} disabled={!!request.demo}>
            本地演示
          </Btn>
          <Btn
            kind="linebtn"
            disabled={!report}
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
      {report && <ReportBody report={report} />}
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
