import { useMemo, useRef, useState, useLayoutEffect } from 'react';
import {
  Btn,
  Tabs,
  I,
  Empty,
  pct,
  price,
  date,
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
function aggregate(values: Data[], period: number) {
  const out: Data[] = [];
  for (const b of values) {
    const id =
      period === 2
        ? new Date(b.t).toISOString().slice(0, 7)
        : period === 1
          ? Math.floor((b.t / 86400000 + 3) / 7)
          : b.t;
    const a = out.at(-1);
    if (a && a.id === id) {
      a.t = b.t;
      a.h = Math.max(a.h, b.h);
      a.l = Math.min(a.l, b.l);
      a.c = b.c;
      a.v += b.v;
    } else out.push({ ...b, id });
  }
  let fast = out[0]?.c,
    slow = fast,
    signal = 0;
  out.forEach((b, i) => {
    fast += ((b.c - fast) * 2) / 13;
    slow += ((b.c - slow) * 2) / 27;
    b.dif = fast - slow;
    signal += (b.dif - signal) * 0.2;
    b.dea = signal;
    b.macd = 2 * (b.dif - signal);
    b.ma = [5, 10, 20].map((p) =>
      i < p - 1
        ? null
        : out.slice(i + 1 - p, i + 1).reduce((z, x) => z + x.c, 0) / p,
    );
  });
  return out;
}
export function Candles({
  values,
  mini = false,
  fills = [],
}: {
  values: Data[];
  mini?: boolean;
  fills?: Data[];
}) {
  const [period, span] = useState(0),
    [ma, show] = useState([true, true, true]),
    [macd, ind] = useState(0);
  const [zoom, size] = useState(1),
    [hover, cursor] = useState(-1),
    [w, width] = useState(680);
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = host.current!;
    const obs = new ResizeObserver(() =>
      width(Math.max(node.clientWidth, 240)),
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, []);
  const data = useMemo(() => aggregate(values, period), [values, period]);
  const end = w - 56,
    bars = data.slice(-Math.max(12, Math.floor(end / [18, 12, 8, 5][zoom]))),
    n = bars.length;
  const b = bars[hover] || bars[n - 1],
    h = mini ? 181 : 363,
    base = mini ? h - 26 : h - 117,
    step = end / n,
    x = (i: number) => (i + 0.5) * step;
  const prices = bars.flatMap((b) => [
      b.h,
      b.l,
      ...b.ma.filter((v: number, i: number) => v && ma[i]),
    ]),
    min = Math.min(...prices),
    max = Math.max(...prices);
  const pad = (max - min) * 0.07 || 1,
    upper = max + pad,
    lower = min - pad,
    y = (v: number) => 8 + ((upper - v) / (upper - lower)) * (base - 8);
  const vMax =
    Math.max(
      ...bars.map((b) =>
        macd
          ? Math.max(Math.abs(b.dif), Math.abs(b.dea), Math.abs(b.macd))
          : b.v,
      ),
    ) || 1;
  const vol = (v: number) =>
    h - 25 - (macd ? 0.5 + v / vMax / 2 : v / vMax) * 60;
  const stroke = (v: Data) => (v.c >= v.o ? '#07977a' : '#dc614d');
  const line = (
    pick: (r: Data) => number,
    scale: (v: number) => number,
    color: string,
  ) => (
    <polyline
      key={color}
      points={bars
        .map((r, i) => (pick(r) == null ? '' : x(i) + ',' + scale(pick(r))))
        .join(' ')}
      stroke={color}
      strokeWidth={1.45}
      fill="none"
    />
  );
  const shades = ['#db802e', '#6976ca', '#23809b'];
  return (
    <div ref={host} className="fmCandles">
      {!mini && (
        <div className="row ktools">
          <Tabs
            options={['日 K', '周 K', '月 K']}
            value={period}
            on={(v) => {
              span(v);
              cursor(-1);
            }}
          />
          <Tabs options={['成交量', 'MACD']} value={macd} on={ind} />
          <div className="row g12">
            {ma.map((v, i) => (
              <button
                key={i}
                className={'maKey ' + (v ? '' : 'off')}
                onClick={() => show(ma.map((m, j) => (j === i ? !m : m)))}
              >
                <i style={{ background: shades[i] }} />
                MA{[5, 10, 20][i]}
              </button>
            ))}
          </div>
          <div className="fl push">
            <Btn
              icon="ZoomOut"
              kind="icon"
              title="缩小"
              on={() => size(Math.min(3, zoom + 1))}
            />
            <Btn
              icon="ZoomIn"
              kind="icon"
              title="放大"
              on={() => size(Math.max(0, zoom - 1))}
            />
          </div>
        </div>
      )}
      {b ? (
        <>
          <div className="ohlc num">
            <b>{date(b.t)}</b>
            {['o', 'h', 'l', 'c'].map((k, i) => (
              <span key={k}>
                {'开高低收'[i]}{' '}
                <b style={{ color: stroke(b) }}>{price(b[k])}</b>
              </span>
            ))}
            {!mini &&
              ma.map(
                (v, i) =>
                  v && (
                    <span key={i} style={{ color: shades[i] }}>
                      MA{[5, 10, 20][i]} {price(b.ma[i])}
                    </span>
                  ),
              )}
          </div>
          <svg
            className="kSvg"
            width="100%"
            height={h}
            viewBox={`0 0 ${w} ${h}`}
            aria-label="行情 K 线，方向键选择日期"
            tabIndex={0}
            onKeyDown={(e) => {
              if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
                cursor(
                  Math.min(
                    n - 1,
                    Math.max(
                      0,
                      (hover < 0 ? n - 1 : hover) +
                        (e.key === 'ArrowRight' ? 1 : -1),
                    ),
                  ),
                );
              }
            }}
            onPointerMove={(e) =>
              cursor(
                Math.min(
                  n - 1,
                  Math.max(
                    0,
                    Math.floor(
                      (e.clientX -
                        e.currentTarget.getBoundingClientRect().left) /
                        step,
                    ),
                  ),
                ),
              )
            }
            onPointerLeave={() => cursor(-1)}
          >
            {Array.from({ length: 6 }, (_, i) => {
              const v = lower + ((upper - lower) * i) / 5;
              return (
                <g key={i}>
                  <path
                    d={`M0 ${y(v)}H${end}`}
                    stroke="#dee7e0"
                    strokeDasharray="3 4"
                  />
                  <text x={w - 1} y={y(v) + 4} textAnchor="end">
                    {price(v)}
                  </text>
                </g>
              );
            })}
            {bars.map((r, i) => {
              const show =
                  i === n - 1 ||
                  (i % Math.ceil(n / Math.max(2, Math.floor(end / 96))) === 0 &&
                    i < n - 1 - (n * 58) / end),
                volume = macd ? r.macd : r.v;
              const tx = new Set(
                fills
                  .filter(
                    (f) =>
                      !period &&
                      date(f.filledAt, true).slice(0, 10) ===
                        date(r.t, true).slice(0, 10),
                  )
                  .map((f) => f.side),
              );
              return (
                <g key={r.t} fill={stroke(r)}>
                  {show && (
                    <>
                      <path
                        d={`M${x(i)} 8V${h - 24}`}
                        stroke="#e6ebe5"
                        strokeDasharray="3 4"
                      />
                      <text
                        x={x(i)}
                        y={h - 5}
                        textAnchor={
                          i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'
                        }
                      >
                        {period === 2
                          ? new Date(r.t).toISOString().slice(0, 7)
                          : date(r.t)}
                      </text>
                    </>
                  )}
                  <path d={`M${x(i)} ${y(r.h)}V${y(r.l)}`} stroke={stroke(r)} />
                  <rect
                    x={x(i) - step * 0.33}
                    y={y(Math.max(r.o, r.c))}
                    width={step * 0.66}
                    height={Math.max(1, Math.abs(y(r.o) - y(r.c)))}
                  />
                  {tx.size > 0 && (
                    <text x={x(i)} y={y(r.l) + 12} textAnchor="middle">
                      {tx.size > 1 ? '↕' : tx.has('buy') ? 'B' : 'S'}
                    </text>
                  )}
                  {!mini && (
                    <rect
                      x={x(i) - step * 0.33}
                      y={Math.min(vol(0), vol(volume))}
                      width={step * 0.66}
                      height={Math.abs(vol(0) - vol(volume))}
                      fill={
                        macd ? (volume > 0 ? '#07977a' : '#dc614d') : stroke(r)
                      }
                      opacity={0.65}
                    />
                  )}
                </g>
              );
            })}
            {shades.map((c, i) => ma[i] && line((r) => r.ma[i], y, c))}
            {!mini && (
              <text x={0} y={base + 22}>
                {macd
                  ? `MACD (12,26,9)　DIF ${price(b.dif)}　DEA ${price(b.dea)}　柱 ${price(b.macd)}`
                  : `成交量　${price(b.v, 0)} 股`}
              </text>
            )}
            {!!macd && line((r) => r.dif, vol, '#e9953c')}
            {!!macd && line((r) => r.dea, vol, '#6774ca')}
            {bars[hover] && (
              <path
                d={`M${x(hover)} 8V${h - 25} M0 ${y(b.c)}H${end}`}
                stroke="#49655c"
                strokeDasharray="5 4"
              />
            )}
            <rect
              x={end}
              y={y(b.c) - 9}
              width="56"
              height="18"
              fill={stroke(b)}
              rx={3}
            />
            <text className="kBadge" x={w - 3} y={y(b.c) + 4} textAnchor="end">
              {price(b.c)}
            </text>
          </svg>
        </>
      ) : (
        <Empty>暂无有效 K 线</Empty>
      )}
    </div>
  );
}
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
              ? price((total * delta) / 100) + ' ' + base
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
