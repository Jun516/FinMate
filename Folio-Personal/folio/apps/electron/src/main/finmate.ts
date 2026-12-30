import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, dialog, shell } from 'electron';
import type { AgentKernelHost } from './kernelHost.ts';

// Per-launch capability, never sent to a renderer or inherited by tool processes.
const key = process.env.FINMATE_SESSION || '';
delete process.env.FINMATE_SESSION;
export const unified = /^[a-f0-9]{64}$/.test(key);
const sign = (s: string) => createHmac('sha256', key).update(s).digest('hex');
const equal = (s: string, b: string) =>
  /^[a-f0-9]{64}$/.test(s) && timingSafeEqual(Buffer.from(s), Buffer.from(b));

export async function serveFinMate(host: AgentKernelHost, profile: string) {
  host.finmateActive = true;
  const origin = 'http://127.0.0.1:' + Number(process.env.FOLIO_INBOX_PORT);
  const file = join(profile, 'finmate-owner.json');
  let granting = false;
  const seen = new Map<string, number>();
  async function dispatch(request: {
    owner: string;
    op: string;
    args: Record<string, unknown>;
  }) {
    const { owner, op, args } = request;
    if (!owner || typeof owner !== 'string') throw Error('身份无效');
    const bound = existsSync(file)
      ? JSON.parse(readFileSync(file, 'utf8')).id
      : null;
    if (bound && bound !== owner) throw Error('此研究资料已绑定其他账号');
    if (op === 'status') return { bound: bound === owner };
    if (op === 'grant' && !bound && !granting) {
      granting = true;
      try {
        const result = await dialog.showMessageBox({
          type: 'question',
          title: 'FinMate · 首次关联',
          buttons: ['取消', '关联我的资料'],
          defaultId: 0,
          cancelId: 0,
          message:
            '允许本机 FinMate 账号「' +
            String(args.name) +
            '」使用此电脑的 Folio 研究资料？',
          detail:
            '仅在你刚刚登录并主动选择关联时确认。此账号将能访问持仓、报告和跟踪计划。消息通知需单独开启。',
        });
        if (result.response !== 1) throw Error('已取消关联');
        writeFileSync(file, JSON.stringify({ id: owner }), {
          flag: 'wx',
          mode: 0o600,
        });
        return { bound: true };
      } finally {
        granting = false;
      }
    }
    if (!bound) throw Error('尚未关联本机资料');
    const symbol = String(args.symbol || '').toUpperCase();
    if (symbol && !/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(symbol))
      throw Error('证券代码格式有误');
    switch (op) {
      case 'grant':
        return { bound: true };
      case 'personal': {
        if (
          ![
            'snapshot',
            'create',
            'update',
            'status',
            'check',
            'manual',
            'checkAll',
            'digest',
            'defer',
            'read',
            'decide',
            'feedback',
            'remember',
            'forget',
            'research',
            'preferences',
            'cancelResearch',
            'resumeResearch',
            'resolveEvidence',
          ].includes(String(args.type))
        )
          throw Error('不支持此操作');
        const snap = await host.personal.command(args);
        const { bridge: _bridge, ...data } = snap;
        return data;
      }
      case 'researchSkills': {
        // Reuse SkillHub's enabled flags and capability requirements. Never
        // forward a skill body, credential, or executable definition to the UI.
        const loaded = await host.listSkills();
        return host.listSkillReadiness()
          .filter(s => ['longbridge-technical', 'longbridge-fundamentals'].includes(s.skillId))
          .map(s => ({
            id: s.skillId,
            enabled: loaded.find(skill => skill.id === s.skillId)?.enabled !== false,
            capabilities: s.required.filter(id => !s.missing.includes(id)),
          }));
      }
      case 'valuation':
        return host.getCalcIndex(symbol);
      case 'events':
        return host.finmateEvents(args.symbols, args.start, args.end);
      case 'debateRole':
        return host.finmateDebateRole(args.prompt);
      case 'statement':
        return host.finmateStatement(symbol);
      case 'quote':
        return host.getQuote(symbol);
      case 'bars':
        return host.getKline({
          symbol,
          period: args.period === '5m' ? '5m' : args.period === '1w' ? '1w' : '1d',
          limit: Math.min(1000, Math.max(50, Number(args.limit) || 360)),
        });
      case 'portfolio':
        return host.getPortfolio();
      case 'manual':
        return host.listManualPortfolios();
      case 'importParse':
        return host.importParse(args);
      case 'importConfirm':
        return host.importConfirm(args);
      case 'risk':
        return host.portfolioRiskAnalyze();
      case 'news':
        return host.getNews(symbol);
      case 'reports':
        return host.researchListReports({ symbol });
      case 'theses':
        return host.thesisList(symbol || undefined);
      case 'research':
        return host.researchStart({ symbol });
      case 'runs':
        return host.researchListRuns();
      case 'brief':
        return host.automationBuildBrief();
      case 'sessions':
        return host.hydrate();
      case 'createSession':
        return host.createSession(args.title);
      case 'send':
        return host.startRun(args);
      case 'modelRuns':
        return host.listRuns(args.sessionId);
      case 'messages':
        return host.getMessages(args.sessionId);
      case 'connections':
        return host.listConnections();
      case 'configure':
        return host.setProviderConfig(args);
      case 'connect':
        return host.connectProvider(args);
      case 'disconnect':
        return host.disconnectProvider(args);
      case 'models':
        return host.listModels();
      case 'selectModel':
        return host.setModel(args);
      case 'llm':
        return host.getLlmState();
      case 'credential':
        await host.setCredential(args);
        return { ok: true };
      case 'providers':
        return host.getProviders();
      default:
        throw Error('未知服务');
    }
  }
  const server = createServer(async (req, res) => {
    if (
      req.method !== 'POST' ||
      req.url !== '/' ||
      req.headers.origin ||
      req.headers.cookie ||
      !req.headers['x-finmate']
    ) {
      res.writeHead(403).end();
      return;
    }
    let raw = '';
    try {
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 512000) throw Error('too large');
      }
      if (!equal(String(req.headers['x-finmate']), sign('call:' + raw)))
        throw Error('auth');
      const q = JSON.parse(raw),
        now = Date.now();
      for (const [id, stamp] of seen) if (now - stamp > 60000) seen.delete(id);
      if (
        !Number.isFinite(q.ts) ||
        Math.abs(q.ts - now) > 30000 ||
        seen.has(q.id)
      )
        throw Error('expired');
      seen.set(q.id, now);
      let body: string;
      try {
        body = JSON.stringify({ data: (await dispatch(q)) ?? null });
      } catch (err) {
        const message = err instanceof Error ? err.message : '操作失败';
        body = JSON.stringify({
          error:
            /^[\u4e00-\u9fff]/.test(message) &&
            !/(token|bearer|https?:|key)/i.test(message)
              ? message.slice(0, 160)
              : 'Folio 服务不可用，请检查数据源、模型设置和请求参数',
        });
      }
      res
        .writeHead(200, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          'x-finmate': sign(q.id + ':' + body),
        })
        .end(body);
    } catch {
      res.writeHead(403).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('无法绑定投研服务');
  let opened = false,
    attempts = 0;
  const attach = async () => {
    if (opened) return;
    const data = JSON.stringify({
      port: address.port,
      nonce: randomUUID(),
      ts: Date.now(),
    });
    try {
      const r = await fetch(origin + '/api/finmate/engine', {
        method: 'POST',
        body: data,
        headers: {
          'content-type': 'application/json',
          'x-finmate': sign('engine:' + data),
        },
        signal: AbortSignal.timeout(3500),
        redirect: 'error',
      });
      if (!r.ok || !equal(await r.text(), sign('ready:' + data))) throw Error();
      opened = true;
      await shell.openExternal(origin + '/finmate');
    } catch {
      if (++attempts % 15 === 0)
        console.warn('FinMate 等待本机网页服务，请确认端口未被占用。');
      if (!opened) setTimeout(attach, 1500);
    }
  };
  app.once('before-quit', () => server.close());
  void attach();
}
