import { useState } from 'react';
import { ChevronDown, ShieldAlert } from 'lucide-react';
import { Btn, Tabs, date, price, useMate, useRead } from './client';

const states = { pending: '待观察', hit: '命中', invalid: '失效' };
const holds = {
  archived: '已归档',
  expired: '已到期',
  paused: '已暂停',
  superseded: '已修订',
};

type RecordRow = {
  id: string;
  symbol: string;
  planId?: string;
  version?: number;
  inferred?: boolean;
  model: boolean;
  demo: boolean;
  direction: 'up' | 'down';
  hypothesis: string;
  status: keyof typeof states;
  hold?: keyof typeof holds;
  created: number;
  baselineAt?: number;
  latestAt?: number;
  initial?: number;
  latest?: number;
  target: number;
  stop: number;
  targetPrice?: number;
  stopPrice?: number;
  gap?: boolean;
};
type Group = {
  rows: RecordRow[];
  verified: number;
  hits: number;
  streak: number;
  pending: number;
};
type Review = { threshold: number; live: Group; demo: Group };

function ReviewRow({ row: r }: { row: RecordRow }) {
  const { zen, busy, run } = useMate();
  const up = r.direction === 'up';
  const money = (value?: number) =>
    zen
      ? '••••'
      : (value?.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 12,
        }) ?? '—');
  const source = r.planId
    ? '跟踪计划 v' + r.version
    : r.model
      ? '模型辩论'
      : '规则辩论';
  const label = r.hold ? holds[r.hold] : states[r.status];
  return (
    <details className="trRow">
      <summary>
        <strong>
          {r.symbol} · {up ? '看多' : '看空'}
        </strong>
        <span className="muted">
          {date(r.created)} · {source}
          {r.inferred && ' · 默认'}
        </span>
        <span className="num">
          {r.initial
            ? money(r.initial) + ' → ' + money(r.latest)
            : '待获取初始价'}
        </span>
        <span
          className={
            'badge ' +
            (r.status === 'hit' ? '' : r.status === 'invalid' ? 'warm' : 'gray')
          }
        >
          {label}
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <div className="trDetail stack g8">
        <strong>{zen ? '已隐藏判断内容' : r.hypothesis}</strong>
        <div className="row wrap">
          <span>
            目标 {up ? '≥' : '≤'} {money(r.targetPrice)}（{up ? '+' : '−'}
            {r.target}%）
          </span>
          <span>
            止损 {up ? '≤' : '≥'} {money(r.stopPrice)}（{up ? '−' : '+'}
            {r.stop}%）
          </span>
        </div>
        <div className="muted">
          建立于 {date(r.created, true)}
          {r.baselineAt && ' · 初始采样 ' + date(r.baselineAt, true)}
          {r.latestAt && ' · 最后采样 ' + date(r.latestAt, true)}
        </div>
        {r.gap && !r.hold && (
          <div className="orange">
            缺少有效报价，已保留判断，待行情恢复后再验证。
          </div>
        )}
        {r.inferred && (
          <div className="muted">
            未指定判断参数。价格或涨跌幅向下触发时默认看空，其余默认看多。可编辑跟踪计划另存新判断。
          </div>
        )}
        {r.demo && !zen && r.status === 'pending' && (
          <form
            className="row wrap"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const value = Number(new FormData(form).get('price'));
              if (
                await run(
                  'thesisRefresh',
                  { id: r.id, price: value },
                  '演示推演已更新',
                )
              )
                form.reset();
            }}
          >
            <label>
              下一笔演示价{' '}
              <input
                type="number"
                step="any"
                min="0.000001"
                max="1000000000000"
                name="price"
                required
                placeholder="输入假设价格"
              />
            </label>
            <button type="submit" className="linebtn sm" disabled={busy}>
              验证演示判断
            </button>
          </form>
        )}
      </div>
    </details>
  );
}

export function ThesisReview() {
  const { busy, run, open, symbol, zen } = useMate();
  const { data, error } = useRead('thesisReview', {}, true, 60000);
  const review = data as Review | undefined;
  const [tab, setTab] = useState<number>();
  const [limit, more] = useState(5);
  const demo =
    tab === undefined
      ? (review?.demo.rows[0]?.created ?? 0) >
        (review?.live.rows[0]?.created ?? 0)
      : tab === 1;
  const group = demo ? review?.demo : review?.live;
  return (
    <section className="block pad sectionGap trReview" aria-label="判断复盘">
      <div className="row wrap">
        <h2 className="title">判断复盘</h2>
        <Tabs
          options={['行情验证', '演示推演']}
          value={Number(demo)}
          on={(v) => {
            setTab(v);
            more(5);
          }}
        />
        {!demo && (
          <Btn
            kind="plain sm push"
            icon="RefreshCw"
            disabled={busy}
            on={() =>
              run(
                'thesisRefresh',
                {},
                '已检查行情，缺少有效报价的判断将继续等待',
              )
            }
          >
            更新行情验证
          </Btn>
        )}
      </div>
      {error ? (
        <div role="status">{error}</div>
      ) : !review || !group ? (
        <div className="muted">读取判断记录…</div>
      ) : (
        <>
          <div className="trMetrics">
            <div>
              近 90 天命中率
              <b className="num pine">
                {group.verified
                  ? price((100 * group.hits) / group.verified, 1) + '%'
                  : '—'}
              </b>
            </div>
            <div>
              已验证
              <b className="num">
                {group.verified}
                <small>命中 {group.hits}</small>
              </b>
            </div>
            <div>
              待观察<b className="num">{group.pending}</b>
            </div>
            <div>
              连续失效
              <b
                className={
                  'num ' + (group.streak >= review.threshold ? 'neg' : '')
                }
              >
                {group.streak}
                <small>阈值 {review.threshold}</small>
              </b>
            </div>
          </div>
          {group.streak >= review.threshold && (
            <div className="trWarn row" role="status">
              <ShieldAlert size={18} aria-hidden />
              <span>
                {demo && '演示组'}连续 {group.streak}{' '}
                次失效，建议切换观察模式，复核目标与止损阈值。
              </span>
            </div>
          )}
          <div className="muted">
            {demo
              ? '展开待观察记录可输入下一笔演示价推演，演示结果独立统计。'
              : '按 Folio 有效报价采样。首个报价确定初始价，后续首次达到目标或止损即锁定结果。采样间波动不计入。'}
            仅统计近 90 天已验证记录的命中率与连续失效次数。
          </div>
          {group.rows.length ? (
            <div>
              {group.rows.slice(0, limit).map((row) => (
                <ReviewRow row={row} key={row.id} />
              ))}
              {group.rows.length > limit && (
                <Btn on={() => more((n) => n + 10)}>
                  查看更多判断（剩余 {group.rows.length - limit}）
                </Btn>
              )}
            </div>
          ) : (
            <div className="trBlank row wrap">
              <span>
                {demo
                  ? '在演示研报中保存多空假设，即可尝试推演。'
                  : '保存跟踪计划或研报判断后，在这里复盘结果。'}
              </span>
              {!zen && (
                <Btn icon="BookOpen" on={() => open('debate', { symbol })}>
                  打开多空辩论
                </Btn>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
