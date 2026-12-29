import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  ColorType,
  createChart,
  LineSeries,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { RotateCcw } from 'lucide-react';
import { pct, price } from './client';
import type { Balance } from './wealth';

type Props = {
  portfolio: Balance[];
  comparison: Balance[];
  label: string;
  benchmark: string;
  dark: boolean;
};
const stamp = (t: number) => new Date(t).toISOString().slice(0, 10);
const points = (series: Balance[]) =>
  series.map(({ t, c }) => ({
    time: (t / 1000) as UTCTimestamp,
    value: c,
  }));
const equal = (a: Balance[], b: Balance[]) =>
  a.length === b.length &&
  a.every(({ t, c }, i) => t === b[i].t && c === b[i].c);

// State polling returns new arrays even when a book hasn't moved. Keep the
// current crosshair and viewport until the underlying observations change.
export const ReturnsChart = memo(
  function ReturnsChart({
    portfolio,
    comparison,
    label,
    benchmark,
    dark,
  }: Props) {
    const host = useRef<HTMLDivElement>(null);
    const api = useRef<IChartApi | null>(null);
    const [hover, setHover] = useState<number>();
    const point = portfolio.find((x) => x.t === hover) ?? portfolio.at(-1)!;
    const peer = comparison.find((x) => x.t === point.t);
    const green = dark ? '#62d9b6' : '#08795e';
    const orange = dark ? '#ffb067' : '#d8792c';
    useLayoutEffect(() => {
      const chart = createChart(host.current!, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: 'transparent' },
          textColor: dark ? '#afc7be' : '#64766f',
          attributionLogo: true,
        },
        localization: { locale: 'zh-CN', dateFormat: 'yyyy-MM-dd' },
        grid: {
          vertLines: { visible: false },
          horzLines: { color: dark ? '#2a443e' : '#e6ebe6' },
        },
        timeScale: {
          borderVisible: false,
          minBarSpacing: 0.3,
          fixLeftEdge: true,
          fixRightEdge: true,
        },
        rightPriceScale: {
          borderVisible: false,
          scaleMargins: { top: 0.13, bottom: 0.15 },
        },
        handleScroll: { vertTouchDrag: false },
      });
      api.current = chart;
      const options = {
        lastValueVisible: false,
        priceLineVisible: false,
        priceFormat: {
          type: 'custom' as const,
          minMove: 0.01,
          formatter: (v: number) => price(v) + '%',
        },
      };
      if (comparison.length) {
        chart
          .addSeries(LineSeries, { ...options, color: orange, lineWidth: 2 })
          .setData(points(comparison));
      }
      const main = chart.addSeries(LineSeries, {
        ...options,
        color: green,
        lineWidth: 2,
      });
      main.setData(points(portfolio));
      main.createPriceLine({
        price: 0,
        axisLabelVisible: false,
        color: dark ? '#728f88' : '#9caea8',
        lineWidth: 1,
      });
      chart.timeScale().fitContent();
      setHover(undefined);
      chart.subscribeCrosshairMove((e) =>
        setHover(typeof e.time === 'number' ? e.time * 1000 : undefined),
      );
      return () => {
        api.current = null;
        chart.remove();
      };
    }, [portfolio, comparison, dark, green, orange]);

    return (
      <>
        <div className="wmLegend">
          <time>{stamp(point.t)}</time>
          <span>
            <i style={{ background: green }} />
            {label} <b>{pct(point.c)}</b>
          </span>
          {comparison.length > 0 && (
            <span>
              <i style={{ background: orange }} />
              {benchmark} <b>{pct(peer?.c)}</b>
            </span>
          )}
          <button
            type="button"
            className="icon push"
            title="重置缩放"
            aria-label="重置缩放"
            onClick={() => api.current?.timeScale().fitContent()}
          >
            <RotateCcw size={15} />
          </button>
        </div>
        <div
          className="fm-plot-canvas wmGraph"
          ref={host}
          role="img"
          aria-label={label + '区间变动百分比曲线'}
        />
        <div className="wmFoot">
          <span>
            {stamp(portfolio[0].t)} 至 {stamp(portfolio.at(-1)!.t)} ·{' '}
            {portfolio.length} 个快照
          </span>
          <a
            href="https://www.tradingview.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            TradingView Lightweight Charts™ © 2025–2026 TradingView, Inc.
          </a>
        </div>
      </>
    );
  },
  (a, b) =>
    a.dark === b.dark &&
    a.label === b.label &&
    a.benchmark === b.benchmark &&
    equal(a.portfolio, b.portfolio) &&
    equal(a.comparison, b.comparison),
);
