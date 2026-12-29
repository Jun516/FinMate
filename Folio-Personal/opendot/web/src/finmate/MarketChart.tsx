import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { asTime, Btn, price, Tabs, useMate, type Data } from './client';

const ranges = ['1D', '1W', '1M', '1Y'];
const averages = [5, 10, 20];
const noFills: Data[] = [];
const day = 86400;
type Bar = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

function bucket(time: number, period: number) {
  if (period === 2) return new Date(time * 1000).toISOString().slice(0, 7);
  return period === 1
    ? Math.floor((time / day + 3) / 7)
    : Math.floor(time / day);
}

// Compute indicators on the full series so changing the visible range never resets the MA/EMA.
function indicators(values: Data[], period: number, intraday: boolean) {
  const rows: Bar[] = [];
  for (const b of values) {
    const time = Math.floor(asTime(b.t) / 1000) as UTCTimestamp;
    const prev = rows.at(-1);
    if (
      prev &&
      !intraday &&
      period &&
      bucket(prev.time, period) === bucket(time, period)
    ) {
      prev.time = time;
      prev.high = Math.max(prev.high, b.h);
      prev.low = Math.min(prev.low, b.l);
      prev.close = b.c;
      prev.volume += b.v;
    } else {
      rows.push({
        time,
        open: b.o,
        high: b.h,
        low: b.l,
        close: b.c,
        volume: b.v,
      });
    }
  }
  let fast = rows[0]?.close,
    slow = fast,
    signal = 0;
  return rows.map((b, i) => {
    fast += ((b.close - fast) * 2) / 13;
    slow += ((b.close - slow) * 2) / 27;
    const dif = fast - slow;
    signal += (dif - signal) * 0.2;
    const ma = averages.map((n) =>
      i + 1 < n
        ? undefined
        : rows
            .slice(i + 1 - n, i + 1)
            .reduce((sum, point) => sum + point.close, 0) / n,
    );
    return {
      ...b,
      value: b.close,
      ma,
      dif,
      dea: signal,
      macd: (dif - signal) * 2,
    };
  });
}

function startIndex(rows: Bar[], range: number, intraday: boolean) {
  if (intraday) return 0;
  const last = rows[rows.length - 1].time;
  if (range === 0) return rows.length - 1;
  const from = new Date(last * 1000);
  if (range === 1) from.setUTCDate(from.getUTCDate() - 7);
  else {
    const date = from.getUTCDate();
    from.setUTCMonth(from.getUTCMonth() - (range === 2 ? 1 : 12), 1);
    const end = new Date(
      Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0),
    );
    from.setUTCDate(Math.min(date, end.getUTCDate()));
  }
  return rows.findIndex((b) => b.time > from.getTime() / 1000);
}

function tradeMarkers(
  rows: Bar[],
  fills: Data[],
  period: number,
  up: string,
  down: string,
) {
  const stamps = new Map(rows.map((r) => [bucket(r.time, period), r.time]));
  const markers: SeriesMarker<UTCTimestamp>[] = [];
  for (const order of fills) {
    const time = stamps.get(bucket(asTime(order.filledAt) / 1000, period));
    if (!time) continue;
    const buy = order.side === 'buy';
    markers.push({
      time,
      position: buy ? 'belowBar' : 'aboveBar',
      color: buy ? up : down,
      shape: buy ? 'arrowUp' : 'arrowDown',
      text: buy ? 'B' : 'S',
    });
  }
  return markers.sort((a, b) => a.time - b.time);
}

function zoom(chart: IChartApi | null, factor: number) {
  const scale = chart?.timeScale();
  const visible = scale?.getVisibleLogicalRange();
  if (!visible || !scale) return;
  const center = (visible.to + visible.from) / 2;
  const span = Math.max(1, ((visible.to - visible.from) * factor) / 2);
  scale.setVisibleLogicalRange({ from: center - span, to: center + span });
}

export function MarketChart({
  values,
  intraday,
  mini = false,
  fills = noFills,
  symbol,
  onDemo,
}: {
  values: Data[];
  intraday?: Data[];
  mini?: boolean;
  fills?: Data[];
  symbol?: string;
  onDemo?: () => void;
}) {
  const { dark, zen } = useMate();
  const [range, setRange] = useState(2);
  const [period, setPeriod] = useState(0);
  const [line, setLine] = useState(false);
  const [ma, setMA] = useState([true, true, true]);
  const [macd, setMACD] = useState(0);
  const [hover, setHover] = useState<UTCTimestamp>();
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<IChartApi | null>(null);
  const previous = useRef<{ key: string; visible: LogicalRange | null } | null>(
    null,
  );
  const clock = useMemo(
    () =>
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: symbol?.endsWith('.US')
          ? 'America/New_York'
          : 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
    [symbol],
  );
  const ticks = range === 0 ? intraday : undefined;
  const minutes = !!ticks?.length;
  const rows = useMemo(() => {
    if (!ticks?.length) {
      const daily = indicators(values, period, false);
      return range === 0 ? daily.slice(-1) : daily;
    }
    const date = clock.format(asTime(ticks.at(-1)!.t)).slice(0, 10);
    return indicators(
      ticks.filter((b) => clock.format(asTime(b.t)).startsWith(date)),
      0,
      true,
    );
  }, [clock, ticks, values, period, range]);
  const point = rows.find((b) => b.time === hover) ?? rows.at(-1);
  const colors = useMemo(
    () =>
      dark
        ? ['#ffb060', '#b3afff', '#50bfed']
        : ['#ca711d', '#7274cf', '#227eab'],
    [dark],
  );

  const fit = useCallback(() => {
    if (!rows.length) return;
    const first = startIndex(rows, range, minutes);
    api.current
      ?.timeScale()
      .setVisibleLogicalRange({ from: first - 0.5, to: rows.length - 0.5 });
  }, [minutes, range, rows]);

  useLayoutEffect(() => {
    if (!host.current || !rows.length) return;
    const css = getComputedStyle(host.current);
    const token = (key: string) => css.getPropertyValue('--' + key).trim();
    const up = token('green'),
      down = token('red'),
      border = token('line');
    const chart = createChart(host.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: token('panel') },
        textColor: token('gray'),
        fontSize: 11,
        fontFamily: token('num'),
        panes: { separatorColor: border },
        attributionLogo: true,
      },
      localization: {
        locale: 'zh-CN',
        timeFormatter: (t: Time) =>
          minutes
            ? clock.format(Number(t) * 1000)
            : new Date(Number(t) * 1000).toISOString().slice(0, 10),
      },
      grid: { vertLines: { visible: false }, horzLines: { color: border } },
      rightPriceScale: { visible: !zen, borderVisible: false },
      timeScale: {
        minBarSpacing: 0.2,
        borderColor: border,
        timeVisible: minutes,
        secondsVisible: false,
        tickMarkFormatter: (t: Time) =>
          minutes ? clock.format(Number(t) * 1000).slice(-5) : null,
        lockVisibleTimeRangeOnResize: true,
      },
      crosshair: { horzLine: { labelVisible: !zen } },
      handleScroll: { vertTouchDrag: false },
    });
    api.current = chart;
    const labels = { priceLineVisible: false, lastValueVisible: false };
    const main = line
      ? chart.addSeries(LineSeries, {
          color: up,
          pointMarkersVisible: rows.length === 1,
          lastValueVisible: !zen,
          priceLineVisible: !zen,
        })
      : chart.addSeries(CandlestickSeries, {
          upColor: up,
          downColor: down,
          wickUpColor: up,
          wickDownColor: down,
          borderVisible: false,
          lastValueVisible: !zen,
          priceLineVisible: !zen,
        });
    main.setData(rows);
    if (!minutes && fills.length)
      createSeriesMarkers(main, tradeMarkers(rows, fills, period, up, down));
    averages.forEach((_, index) => {
      if (!ma[index] || mini) return;
      chart
        .addSeries(LineSeries, {
          ...labels,
          lineWidth: 1,
          color: colors[index],
          crosshairMarkerVisible: false,
        })
        .setData(
          rows.flatMap(({ time, ma }) =>
            ma[index] === undefined ? [] : [{ time, value: ma[index] }],
          ),
        );
    });
    if (!mini) {
      chart
        .addSeries(
          HistogramSeries,
          {
            ...labels,
            priceFormat: macd
              ? { type: 'price', precision: 3, minMove: 0.001 }
              : { type: 'volume' },
          },
          1,
        )
        .setData(
          rows.map((r) => ({
            time: r.time,
            value: macd ? r.macd : r.volume,
            color: (macd ? r.macd : r.close - r.open) >= 0 ? up : down,
          })),
        );
      if (macd)
        (['dif', 'dea'] as const).forEach((k, i) => {
          chart
            .addSeries(
              LineSeries,
              { ...labels, color: colors[i], lineWidth: 1 },
              1,
            )
            .setData(rows.map((r) => ({ time: r.time, value: r[k] })));
        });
      chart.panes()[1].setStretchFactor(0.28);
    }
    setHover(undefined);
    chart.subscribeCrosshairMove((e) =>
      setHover(typeof e.time === 'number' ? e.time : undefined),
    );
    // Preserve the zoom window when toggling MA, privacy, theme or refreshing the same interval.
    const key = [range, period, minutes, rows[0].time, rows.length].join(':');
    const saved = previous.current;
    if (saved && saved.key === key && saved.visible)
      chart.timeScale().setVisibleLogicalRange(saved.visible);
    else fit();
    return () => {
      previous.current = {
        key,
        visible: chart.timeScale().getVisibleLogicalRange(),
      };
      api.current = null;
      chart.remove();
    };
  }, [
    clock,
    colors,
    fills,
    fit,
    line,
    ma,
    macd,
    mini,
    minutes,
    period,
    range,
    rows,
    zen,
  ]);

  if (!point) return <p className="muted">暂无交易数据</p>;
  const display = (v?: number) => (zen ? '••••' : price(v));
  const when = minutes
    ? clock.format(point.time * 1000)
    : new Date(point.time * 1000).toISOString().slice(0, 10);
  return (
    <section className={'fm-plot' + (mini ? ' fm-plot-mini' : '')}>
      {!mini && (
        <div className="fm-plot-tools">
          <Tabs
            options={ranges}
            value={range}
            on={(v) => {
              setRange(v);
              setPeriod(0);
            }}
          />
          <select
            aria-label="K 线周期"
            value={period}
            disabled={minutes}
            onChange={(e) => {
              setPeriod(+e.target.value);
              if (+e.target.value) setRange(3);
            }}
          >
            <option value={0}>{minutes ? '分时' : '日 K'}</option>
            <option value={1}>周 K</option>
            <option value={2}>月 K</option>
          </select>
          <Tabs
            options={['K 线', '折线']}
            value={line ? 1 : 0}
            on={(v) => setLine(!!v)}
          />
          <div className="row push">
            <Btn
              kind="icon"
              icon="ZoomOut"
              title="缩小"
              on={() => zoom(api.current, 1.5)}
            />
            <Btn
              kind="icon"
              icon="ZoomIn"
              title="放大"
              on={() => zoom(api.current, 2 / 3)}
            />
            <Btn kind="plain sm" title="还原所选时间区间" on={fit}>
              复位
            </Btn>
          </div>
        </div>
      )}
      {range === 0 && !minutes && (
        <div className="fm-plot-note">
          暂无分时数据，仅展示最近一根日 K。
          {onDemo && (
            <button type="button" onClick={onDemo}>
              查看演示分时
            </button>
          )}
        </div>
      )}
      <div className="fm-plot-readout num">
        <time>{when}</time>
        <span>
          开 <b>{display(point.open)}</b>
        </span>
        <span>
          高 <b>{display(point.high)}</b>
        </span>
        <span>
          低 <b>{display(point.low)}</b>
        </span>
        <span>
          收{' '}
          <b className={point.close >= point.open ? 'pos' : 'neg'}>
            {display(point.close)}
          </b>
        </span>
        <span>
          量 <b>{zen ? '••••' : price(point.volume, 0)}</b>
        </span>
      </div>
      {!mini && (
        <div className="fm-plot-keys">
          {averages.map((n, i) => (
            <button
              type="button"
              key={n}
              aria-pressed={ma[i]}
              title={'切换 MA' + n}
              onClick={() =>
                setMA((on) => on.map((v, k) => (k === i ? !v : v)))
              }
            >
              <i style={{ background: colors[i] }} /> MA{n}{' '}
              {ma[i] && !zen && display(point.ma[i])}
            </button>
          ))}
          <div className="push">
            <Tabs options={['成交量', 'MACD']} value={macd} on={setMACD} />
          </div>
        </div>
      )}
      <div
        className="fm-plot-canvas"
        ref={host}
        aria-label="交互行情图，滚轮缩放，拖动平移，悬停或长按查看行情"
      />
      {macd === 1 && !zen && (
        <div className="fm-plot-readout num">
          <span>
            MACD (12, 26, 9) <b>{price(point.macd, 3)}</b>
          </span>
          <span style={{ color: colors[0] }}>DIF {price(point.dif, 3)}</span>
          <span style={{ color: colors[1] }}>DEA {price(point.dea, 3)}</span>
        </div>
      )}
      <footer>
        {!mini && (
          <span>
            {minutes
              ? symbol?.endsWith('.US')
                ? '美东时间'
                : '北京时间'
              : '滚轮缩放 · 拖动平移 · 长按查看'}
          </span>
        )}
        {onDemo && (range !== 0 || minutes) && (
          <button type="button" onClick={onDemo}>
            切换演示行情
          </button>
        )}
        <a
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          TradingView Lightweight Charts™ © 2025–2026 TradingView, Inc.
        </a>
      </footer>
    </section>
  );
}
