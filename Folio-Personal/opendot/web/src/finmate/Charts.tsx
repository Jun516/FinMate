import { useState } from 'react';
import {
  Tabs,
  I,
  Empty,
  pct,
  price,
  useMate,
  short,
  type Data,
} from './client';
const colors = ['#09856b', '#727cc6', '#e88a48', '#2594ac', '#8baf99'];
export function Lines({
  series,
  labels,
  unit = '',
  height = 180,
}: {
  series: { name: string; values: number[] }[];
  labels: string[];
  unit?: string;
  height?: number;
}) {
  const [hit, set] = useState(-1);
  const values = series.flatMap((v) => v.values).filter(Number.isFinite);
  if (!values.length || labels.length < 2)
    return <Empty>还没有足够的历史数据</Empty>;
  const low = Math.min(...values),
    high = Math.max(...values),
    n = labels.length;
  const max = high + (high - low) * 0.07,
    min = low - (high - low) * 0.07;
  const x = (i: number) => 54 + (428 * i) / (n - 1),
    y = (v: number) =>
      max === min ? 78 : 12 + (132 * (max - v)) / (max - min);
  const pos = hit >= 0 && hit < n ? hit : n - 1;
  return (
    <div className="linePlot">
      <div className="topicKeys row">
        {series.map((s, i) => (
          <span key={s.name} className="legend">
            <i style={{ background: colors[i % 5] }} />
            {s.name}{' '}
            <b className="num">
              {price(s.values[pos])}
              {unit}
            </b>
          </span>
        ))}
        {hit >= 0 && <small>{labels[pos]}</small>}
      </div>
      <svg
        viewBox="0 0 500 174"
        width="100%"
        height={height}
        preserveAspectRatio="none"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          set(
            Math.max(
              0,
              Math.min(
                n - 1,
                Math.round(
                  ((((e.clientX - box.left) * 500) / box.width - 54) / 428) *
                    (n - 1),
                ),
              ),
            ),
          );
        }}
        onPointerLeave={() => set(-1)}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path
              d={`M54 ${12 + 33 * i}H482`}
              stroke="#d8e3db"
              strokeDasharray="4 5"
            />
            <text x={49} y={16 + 33 * i} textAnchor="end">
              {Intl.NumberFormat('en-US', {
                notation: 'compact',
                maximumFractionDigits: 1,
              }).format(max - ((max - min) * i) / 4)}
              {unit}
            </text>
          </g>
        ))}
        {labels.map((label, i) =>
          i === n - 1 || (i % Math.ceil(n / 5) === 0 && i < n - 1.5) ? (
            <text key={i} x={x(i)} y={168} textAnchor="middle">
              {label}
            </text>
          ) : null,
        )}
        {series.map((s, i) => (
          <g key={i}>
            <polyline
              points={s.values.map((v, j) => x(j) + ',' + y(v)).join(' ')}
              fill="none"
              stroke={colors[i % 5]}
              strokeLinejoin="round"
              strokeWidth="2.6"
            />
            <circle
              cx={x(pos)}
              cy={y(s.values[pos])}
              r="4"
              fill="white"
              stroke={colors[i % 5]}
              strokeWidth="2"
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
export function CompareChart({ data }: { data: Data[] }) {
  const [range, set] = useState(1);
  const dates = data.map(
    (row) =>
      new Map<string, number>(
        row.bars.map((b: Data) => [
          new Date(b.t).toISOString().slice(0, 10),
          b.c,
        ]),
      ),
  );
  const labels = [...(dates[0]?.keys() || [])]
    .filter((k) => dates.every((d) => d.has(k)))
    .slice(-[22, 64, 127][range]);
  return (
    <section className="block">
      <div className="sp">
        <b>区间涨跌幅</b>
        <Tabs options={['近1月', '近3月', '近6月']} value={range} on={set} />
      </div>
      <Lines
        series={dates.map((m, i) => ({
          name: short(data[i].symbol),
          values: labels.map((t) => (m.get(t)! / m.get(labels[0])! - 1) * 100),
        }))}
        labels={labels.map((k) => k.slice(5))}
        unit="%"
      />
    </section>
  );
}
export { MarketChart as Candles } from './MarketChart';
export function Stress({
  weight,
  total,
  base = 'USD',
  label,
  initial = 10,
  onChange,
}: {
  weight?: number;
  total?: number;
  base?: string;
  label: string;
  initial?: number;
  onChange?: (v: number) => void;
}) {
  const [drop, move] = useState(initial);
  const { zen } = useMate();
  const delta = weight != null ? (-weight * drop) / 100 : undefined;
  return (
    <section className="block riskPanel whatIf">
      <h3 className="title">
        <I name="SlidersHorizontal" />
        持仓影响测算
        <small className="push pine">
          占比 {weight != null ? price(weight) + '%' : '待补'}
        </small>
      </h3>
      <div className="sp sliderText">
        <span className="s14">假设{label}下跌</span>
        <b>{drop}%</b>
      </div>
      <input
        aria-label="假设跌幅"
        type="range"
        min={0}
        max={50}
        step={0.1}
        value={drop}
        onChange={(e) => {
          move(+e.target.value);
          onChange?.(+e.target.value);
        }}
        style={{
          background: `linear-gradient(90deg,#07584c ${2 * drop}%,#d8e4dc ${2 * drop}%)`,
        }}
      />
      <div className="sp ruler">
        <span>0%</span>
        <span>25%</span>
        <span>50%</span>
      </div>
      <div className="riskout">
        <div className="s14 muted">组合净值预计变化</div>
        <div className="row g12">
          <strong>{pct(delta)}</strong>
          <span className="amount num">
            {total != null && delta != null
              ? zen
                ? '••••'
                : price((total * delta) / 100) + ' ' + base
              : ''}
          </span>
        </div>
        <small className="muted">
          {weight != null
            ? '其余资产价格与数量保持不变'
            : '缺少持仓、汇率或总资产，未按零计算'}
        </small>
      </div>
    </section>
  );
}
