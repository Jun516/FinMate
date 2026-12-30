import { useState } from 'react';
import {
  Btn,
  Empty,
  I,
  Tabs,
  Title,
  company,
  useMate,
  useRead,
} from './client';

type Event = {
  symbol: string;
  date: string;
  kind: 'earnings' | 'exDividend';
  detail: string;
};
type Schedule = {
  today: string;
  end: string;
  timezone: string;
  demo: boolean;
  issues: string[];
  held: string[];
  watch: string[];
  events: Event[];
};
const labels = { earnings: '财报日', exDividend: '除息日' };
const md = (date: string) => date.slice(5).replace('-', '/');

export function EventCalendar() {
  const { refresh, open } = useMate();
  const [demo, setDemo] = useState(false);
  const { data, error } = useRead('eventCalendar', { demo }, true, 900000);
  return (
    <div className="limit sectionGap">
      <section className="block pad fmCalendar">
        <Title
          extra={
            <div className="row">
              {!demo && data?.demo ? (
                <Btn on={() => open('settings', { tab: 1 })}>管理数据源</Btn>
              ) : (
                <Btn on={() => setDemo(!demo)}>
                  {demo ? '读取数据源' : '查看演示'}
                </Btn>
              )}
              <Btn icon="RefreshCw" title="刷新日历" on={refresh} />
            </div>
          }
        >
          <I name="CalendarClock" />
          财报与分红日历
        </Title>
        {data ? (
          <Agenda key={data.today + data.demo} schedule={data} />
        ) : (
          <Empty>{error || '正在核对自选股与模拟持仓的事件…'}</Empty>
        )}
      </section>
    </div>
  );
}

function Agenda({ schedule }: { schedule: Schedule }) {
  const { go, zen } = useMate();
  const { events, today, end, watch, held, timezone, issues, demo } = schedule;
  const [filter, setFilter] = useState(0);
  const [selected, setSelected] = useState('');
  const visible = events.filter(
    (e) => !filter || e.kind === (filter === 1 ? 'earnings' : 'exDividend'),
  );
  const active = visible.some((e) => e.date === selected) ? selected : '';
  const agenda = active ? visible.filter((e) => e.date === active) : visible;
  const first = Date.parse(today);
  const padding = (new Date(first).getUTCDay() + 6) % 7;

  return (
    <>
      <div className="sp fmCalendarBar">
        <small className="muted">
          <strong className={demo ? 'fmCalDemo' : 'pine'}>
            {demo ? '演示日期 · 非真实公告' : 'Folio 日历'}
          </strong>
          {' · '}
          {today} 至 {md(end)} · {timezone} · 自选与模拟持仓
        </small>
        <Tabs
          options={['全部', '财报日', '除息日']}
          value={filter}
          on={(i) => {
            setSelected('');
            setFilter(i);
          }}
        />
      </div>
      {issues.length > 0 && <p className="s13 muted">{issues.join(' · ')}</p>}
      <div className="fmCalLayout">
        <div>
          <div
            className="fmCalDays"
            role="group"
            aria-label="未来四周，选择日期筛选事件"
          >
            {[...'一二三四五六日'].map((day) => (
              <small key={day}>{day}</small>
            ))}
            {Array.from({ length: 28 }, (_, i) => {
              const date = new Date(first + i * 86400000)
                .toISOString()
                .slice(0, 10);
              const items = visible.filter((e) => e.date === date);
              const kinds = [...new Set(items.map((e) => e.kind))];
              return (
                <button
                  key={date}
                  type="button"
                  style={i === 0 ? { gridColumnStart: padding + 1 } : undefined}
                  disabled={!items.length}
                  aria-label={
                    date +
                    ' ' +
                    items.length +
                    ' 项 ' +
                    kinds.map((k) => labels[k]).join('、')
                  }
                  aria-current={i === 0 ? 'date' : undefined}
                  aria-pressed={date === active}
                  onClick={() => setSelected(date === active ? '' : date)}
                >
                  {date.endsWith('-01')
                    ? Number(date.slice(5, 7)) + '月'
                    : date.slice(-2)}
                  <span>
                    {kinds.map((k) => (
                      <i key={k} className={k} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="fmCalLegend">
            <i className="earnings" /> 财报日 <i className="exDividend" />{' '}
            除息日
          </div>
        </div>
        <div>
          <div className="sp">
            <b aria-live="polite">
              {active ? md(active) : '未来四周'} · {agenda.length} 项
            </b>
            {active && <Btn on={() => setSelected('')}>清除日期</Btn>}
          </div>
          <div className="fmCalList">
            {agenda.map((e) => (
              <button
                key={[e.date, e.symbol, e.kind].join('/')}
                type="button"
                onClick={() => go('research', e.symbol)}
              >
                <time dateTime={e.date}>
                  {e.date === today ? '今天' : md(e.date)}
                </time>
                <span className={'fmCalKind ' + e.kind}>{labels[e.kind]}</span>
                <span>
                  <b>{company(e.symbol)}</b>
                  <small className="muted">
                    {' '}
                    {e.symbol}
                    {!zen && held.includes(e.symbol) && ' · 模拟持仓'}
                  </small>
                </span>
                <span className="muted fmCalDetail">
                  {zen ? '••••' : e.detail}
                </span>
                <I name="ChevronRight" />
              </button>
            ))}
            {!agenda.length && (
              <Empty>
                {watch.length || held.length
                  ? '此范围内暂无符合条件的事件'
                  : '添加自选股或模拟持仓后，事件会显示在这里。'}
                <Btn on={() => go('market')}>管理自选</Btn>
              </Empty>
            )}
          </div>
          <small className="muted">
            按所选时区确定今天。已披露日期沿用交易所当地日历，以公司公告为准。
          </small>
        </div>
      </div>
    </>
  );
}
