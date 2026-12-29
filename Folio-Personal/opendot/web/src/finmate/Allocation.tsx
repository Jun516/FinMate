import { useState } from 'react';
import { Pie, PieChart, ResponsiveContainer } from 'recharts';
import { Btn, Empty, price, short, useMate } from './client';

export type WealthHolding = {
  symbol: string;
  name: string;
  sector: string;
  currency: string;
  value: number; // Market value already converted to the account's base currency.
  qty?: number;
};

type Targets = Record<string, number>;
type Draft = Record<string, string>;
type Props = {
  rows: WealthHolding[];
  base: string;
  targets: Targets | null;
  onSave: (targets: Targets | null) => void;
};
const dimensions = { symbol: '标的', sector: '行业', currency: '币种' };
type Dimension = keyof typeof dimensions;
const palette = [
  '#0b7664',
  '#e99151',
  '#5e83c3',
  '#38ad92',
  '#9277bd',
  '#d8ad45',
  '#c76472',
  '#518da0',
];
const cash = 'CASH';
const full = 10_000; // One basis point is the smallest editable unit.

// Distribute rounding remainders so copying today's weights always gives 100.00%.
function copyWeights(rows: WealthHolding[], total: number): Draft {
  const parts = rows.map(({ symbol, value }) => {
    const exact = (value / total) * full;
    return { symbol, bp: Math.floor(exact), remainder: exact % 1 };
  });
  const left = full - parts.reduce((sum, p) => sum + p.bp, 0);
  return Object.fromEntries(
    parts
      .sort((a, b) => b.remainder - a.remainder)
      .map((p, index) => [
        p.symbol,
        String((p.bp + Number(index < left)) / 100),
      ]),
  );
}

function parseWeight(raw: string) {
  if (!/^(?:\d{1,3}(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || Number(raw) > 100)
    return null;
  return Math.round(Number(raw) * 100);
}

function grouped(
  rows: WealthHolding[],
  by: Dimension,
  total: number,
  dark: boolean,
) {
  const sums = new Map<string, number>();
  for (const row of rows) {
    const key = groupKey(row, by);
    if (row.value > 0) sums.set(key, (sums.get(key) ?? 0) + row.value);
  }
  return [...sums]
    .sort((a, b) => b[1] - a[1])
    .map(([key, value], i) => ({
      key,
      name: by === 'symbol' ? (key === cash ? '现金' : short(key)) : key,
      weight: (value / total) * 100,
      fill:
        key === cash || key === '现金'
          ? '#91a4a0'
          : dark && i === 0
            ? '#52c8ab'
            : palette[i % palette.length],
    }));
}

function groupKey(row: WealthHolding, by: Dimension) {
  if (row.symbol === cash && by === 'sector') return '现金';
  return row[by]?.trim() || (by === 'currency' ? '未知币种' : '未分类');
}

export function Allocation({ rows, base, targets, onSave }: Props) {
  const { zen, dark } = useMate();
  const [by, setBy] = useState<Dimension>('symbol');
  const [hover, setHover] = useState('');
  const [pinned, pin] = useState('');
  const [draft, edit] = useState<Draft | null>(null);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (
    !Number.isFinite(total) ||
    total <= 0 ||
    rows.some((r) => !Number.isFinite(r.value) || r.value < 0)
  ) {
    return (
      <section className="block pad">
        <h2 className="title">资产配置与再平衡</h2>
        <Empty>请确认各项资产均有有效估值、无负余额且总资产大于零。</Empty>
      </section>
    );
  }

  const current = new Map<string, WealthHolding>();
  for (const row of rows) {
    const prev = current.get(row.symbol);
    current.set(
      row.symbol,
      prev
        ? {
            ...row,
            value: prev.value + row.value,
            qty:
              prev.qty == null || row.qty == null
                ? undefined
                : prev.qty + row.qty,
          }
        : row,
    );
  }
  if (!current.has(cash))
    current.set(cash, {
      symbol: cash,
      name: '现金',
      sector: '现金',
      currency: base,
      value: 0,
    });
  // A closed position may still be part of the user's plan. Keep its target
  // visible instead of silently changing the denominator or dropping it.
  const holdings = [...current.values()];
  for (const [symbol, target] of Object.entries(targets ?? {})) {
    if (!current.has(symbol) && target > 0)
      holdings.push({
        symbol,
        name: '已清仓',
        sector: '',
        currency: '',
        value: 0,
      });
  }
  const groups = grouped(rows, by, total, dark);
  const lookup = new Map(groups.map((g) => [g.key, g]));
  const selected = lookup.get(hover) ?? lookup.get(pinned);
  const focus = selected ?? groups[0];
  const toggle = (key: string) => pin((prev) => (prev === key ? '' : key));

  const table = holdings.map((row) => {
    const key = row.symbol;
    const input = draft
      ? Object.hasOwn(draft, key)
        ? draft[key]
        : ''
      : targets && Object.hasOwn(targets, key)
        ? String(targets[key])
        : '';
    return {
      ...row,
      input,
      target: parseWeight(input),
      weight: (row.value / total) * 100,
    };
  });
  const sum = table.reduce((n, r) => n + (r.target ?? 0), 0);
  const rest = full - sum + (table.find((r) => r.symbol === cash)?.target ?? 0);
  const invalid = table.some((r) => r.target === null);
  const ready = !invalid && sum === full;
  const adjust = (symbol: string, value: string) =>
    edit((prev) => ({ ...prev, [symbol]: value }));
  const save = () => {
    if (!ready) return;
    onSave(
      Object.fromEntries(
        table
          .filter((r) => current.has(r.symbol) || r.target)
          .map((r) => [r.symbol, r.target! / 100]),
      ),
    );
    edit(null);
  };

  return (
    <div className="fmAlloc">
      <div className="fmAllocGrid">
        <section className="block pad">
          <div className="sp wrap g8">
            <h2 className="title">资产配置</h2>
            <div className="tabs" role="group" aria-label="资产分类">
              {(Object.keys(dimensions) as Dimension[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={by === k}
                  className={by === k ? 'sel' : ''}
                  onClick={() => {
                    setBy(k);
                    pin('');
                    setHover('');
                  }}
                >
                  {dimensions[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="fmAllocMix">
            <div className="fmAllocChart" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart accessibilityLayer={false}>
                  <Pie
                    data={groups.map((g) => ({
                      ...g,
                      fillOpacity: !selected || g === selected ? 1 : 0.35,
                    }))}
                    dataKey="weight"
                    nameKey="name"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius="73%"
                    outerRadius="100%"
                    stroke="var(--panel)"
                    strokeWidth={2}
                    isAnimationActive={false}
                    onMouseEnter={(_, i) => setHover(groups[i].key)}
                    onMouseLeave={() => setHover('')}
                    onClick={(_, i) => toggle(groups[i].key)}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="fmAllocCenter">
                <span className="muted s13">{focus.name}</span>
                <b className="num">{price(focus.weight)}%</b>
              </div>
            </div>
            <div className="fmAllocLegend">
              {groups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  className={selected === g ? 'isFocused' : ''}
                  aria-pressed={pinned === g.key}
                  onMouseEnter={() => setHover(g.key)}
                  onMouseLeave={() => setHover('')}
                  onFocus={() => setHover(g.key)}
                  onBlur={() => setHover('')}
                  onClick={() => toggle(g.key)}
                >
                  <i className="bul" style={{ background: g.fill }} />
                  {g.name}
                  <b className="num push">{price(g.weight)}%</b>
                </button>
              ))}
            </div>
          </div>
          <p className="s12 muted">
            按{dimensions[by]}汇总，含现金。点选分类可高亮对应持仓。
          </p>
        </section>

        <section className="block pad fmAllocPlan">
          <div className="sp wrap g8">
            <h2 className="title">持仓与再平衡</h2>
            {draft ? (
              <div className="row wrap">
                <Btn on={() => edit(null)}>取消</Btn>
                <Btn kind="action" icon="Check" on={save} disabled={!ready}>
                  保存目标
                </Btn>
              </div>
            ) : (
              <Btn
                kind="subbtn"
                icon="Target"
                on={() =>
                  edit(
                    targets
                      ? Object.fromEntries(
                          table.map((r) => [r.symbol, r.input]),
                        )
                      : copyWeights(holdings, total),
                  )
                }
              >
                {targets ? '编辑目标' : '设置目标权重'}
              </Btn>
            )}
          </div>
          {draft && (
            <div className="fmAllocTools row wrap">
              <span aria-live="polite" className={ready ? 'pine' : 'neg'}>
                已分配 {price(sum / 100)}%
                {!ready &&
                  !invalid &&
                  (sum > full ? '，超出 ' : '，还差 ') +
                    price(Math.abs(sum - full) / 100) +
                    '%'}
              </span>
              <Btn on={() => edit(copyWeights(holdings, total))}>
                按当前占比
              </Btn>
              <Btn
                on={() => adjust(cash, String(rest / 100))}
                disabled={
                  rest < 0 ||
                  table.some((r) => r.symbol !== cash && r.target === null)
                }
              >
                余量转现金
              </Btn>
              {targets && (
                <Btn
                  on={() => {
                    if (!window.confirm('确认清除这个组合的全部目标权重？'))
                      return;
                    onSave(null);
                    edit(null);
                  }}
                >
                  清除目标
                </Btn>
              )}
            </div>
          )}
          {draft && invalid && (
            <p className="s13 neg" role="alert">
              每项需填 0 至 100，最多两位小数。不配置请填 0。
            </p>
          )}
          {!draft && targets && !ready && (
            <p className="s13 neg">
              请为所有持仓设置目标并确保合计为 100%，再查看调整金额。
            </p>
          )}
          {holdings.length > current.size && (
            <p className="s13 muted">
              已清仓的标的仍保留目标。将其权重设为 0 并保存即可移除。
            </p>
          )}
          <div className="fmAllocScroll">
            <table aria-label="持仓权重与再平衡参考">
              <thead>
                <tr>
                  <th>持仓</th>
                  <th>市值 · {base}</th>
                  <th>当前占比</th>
                  <th>目标权重</th>
                  <th>偏离</th>
                  <th>调整参考 · {base}</th>
                </tr>
              </thead>
              <tbody>
                {table.map((r) => {
                  const g = lookup.get(groupKey(r, by));
                  const isCash = r.symbol === cash;
                  const diff =
                    r.target == null
                      ? null
                      : Math.round(r.weight * 100) - r.target;
                  const change = ready
                    ? Math.round((total * (r.target! / full) - r.value) * 100) /
                      100
                    : null;
                  return (
                    <tr
                      key={r.symbol}
                      className={g && g === selected ? 'isFocused' : ''}
                      onMouseEnter={() => setHover(g?.key ?? '')}
                      onMouseLeave={() => setHover('')}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          onClick={() => g && toggle(g.key)}
                          disabled={!g}
                          aria-pressed={!!g && g.key === pinned}
                        >
                          <i
                            className="bul"
                            style={{ background: g?.fill ?? 'var(--line)' }}
                          />
                          <b>{isCash ? '现金' : short(r.symbol)}</b>
                        </button>
                        {!isCash && r.name !== short(r.symbol) && (
                          <small>{r.name}</small>
                        )}
                      </th>
                      <td data-label={'市值 · ' + base}>
                        {zen ? '••••' : price(r.value)}
                        {!zen &&
                          !isCash &&
                          r.qty != null &&
                          Number.isFinite(r.qty) && (
                            <small>
                              数量{' '}
                              {r.qty.toLocaleString('en-US', {
                                maximumFractionDigits: 8,
                              })}
                            </small>
                          )}
                      </td>
                      <td data-label="当前占比">{price(r.weight)}%</td>
                      <td data-label="目标权重">
                        {draft ? (
                          <label className="fmAllocField">
                            <input
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={r.input}
                              aria-label={
                                (isCash ? '现金' : r.symbol) +
                                '目标权重（百分比）'
                              }
                              aria-invalid={r.target == null}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => adjust(r.symbol, e.target.value)}
                            />
                            %
                          </label>
                        ) : r.target == null ? (
                          '未设置'
                        ) : (
                          price(r.target / 100) + '%'
                        )}
                      </td>
                      <td data-label="偏离">
                        <span
                          className={
                            diff != null && Math.abs(diff) >= 100
                              ? 'fmAllocDrift'
                              : ''
                          }
                        >
                          {diff == null
                            ? '—'
                            : (diff > 0 ? '+' : '') + price(diff / 100)}
                        </span>
                      </td>
                      <td data-label={'调整 · ' + base}>
                        {change == null ? (
                          '—'
                        ) : zen ? (
                          '••••'
                        ) : (
                          <b
                            className={
                              change > 0 ? 'pos' : change < 0 ? 'neg' : ''
                            }
                          >
                            {change > 0 ? '+' : ''}
                            {price(change || 0)}
                          </b>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="s12 muted">
            {targets || draft
              ? '偏离为当前占比减目标权重，绝对值达到 1 个百分点时高亮。正金额表示增配，负金额表示减配。仅供测算，未计交易费用。'
              : '目标权重含现金，合计需为 100%。设置后可查看每项偏离与参考调整金额，不会自动下单。'}
          </p>
        </section>
      </div>
    </div>
  );
}
