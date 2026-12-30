import { kernel } from './kernel.js';
import { accountView } from './paper.js';
import { settings } from './store.js';

type Event = {
  symbol: string;
  date: string;
  kind: 'earnings' | 'exDividend';
  detail: string;
};
type Entry = {
  symbol: string;
  date: number;
  localDate?: string;
  activityType?: string;
  content?: string;
};
type CalendarBatch = {
  financial: Entry[] | null;
  dividend: Entry[] | null;
  skipped: number;
};

const day = 86400000;
const dateKey = (dayNumber: number) =>
  new Date(dayNumber * day).toISOString().slice(0, 10);

// A fixed four-week cycle keeps demo dates stable as the local day changes.
// Weekend slots are moved to weekdays. The examples never represent filings.
function examples(symbols: string[], first: number): Event[] {
  const events: Event[] = [];
  for (const symbol of symbols) {
    const seed = [...symbol].reduce(
      (n, c) => (n * 31 + c.charCodeAt(0)) % 28,
      0,
    );
    for (const kind of ['earnings', 'exDividend'] as const) {
      if (
        kind === 'earnings' &&
        ['QQQ.US', 'VOO.US', 'SPY.US'].includes(symbol)
      )
        continue;
      const slot = seed + (kind === 'earnings' ? 0 : 12);
      const weekday = new Date(slot * day).getUTCDay();
      const offset = slot + (weekday === 6 ? 2 : weekday === 0 ? 1 : 0);
      events.push({
        symbol,
        date: dateKey(first + ((offset - (first % 28) + 28) % 28)),
        kind,
        detail: kind === 'earnings' ? '季度业绩披露示例' : '现金分红除息示例',
      });
    }
  }
  return events;
}

export async function eventCalendar(
  owner: string,
  timezone: string,
  demoOnly = false,
) {
  const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone });
  const today = calendar.format(Date.now());
  // Use day indices for civil dates so DST does not change the horizon.
  const first = Date.parse(today) / day;
  const end = dateKey(first + 27);
  const watch: string[] = settings(owner).watch;
  const held = accountView(owner).positions.map((p) => p.symbol);
  const symbols = [...new Set([...watch, ...held])];
  const rows = new Map<string, Event>();
  const issues = new Set<string>();
  let answered = false;
  let skipped = 0;

  // Folio's Longbridge calendar accepts at most ten symbols per query.
  for (let i = 0; !demoOnly && i < symbols.length; i += 10) {
    const batch = symbols.slice(i, i + 10);
    const result = await kernel<CalendarBatch>(owner, 'events', {
      symbols: batch,
      start: today,
      end,
    }).catch(() => null);
    skipped += result?.skipped ?? 0;
    for (const key of ['financial', 'dividend'] as const) {
      const entries = result?.[key];
      const kind = key === 'financial' ? 'earnings' : 'exDividend';
      if (!entries) {
        issues.add(
          kind === 'earnings' ? '部分财报日未能查询' : '部分除息日未能查询',
        );
        continue;
      }
      answered = true;
      for (const item of entries) {
        if (!batch.includes(item.symbol)) continue;
        // Payment and record dates must not be advertised as ex-dates.
        if (
          kind === 'exDividend' &&
          !/^ex[-_ ]?dividend$/i.test(item.activityType ?? '')
        )
          continue;
        // An exchange-local date is already a calendar day, not an instant.
        const date =
          item.localDate ||
          (item.date > 0 ? calendar.format(item.date * 1000) : '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || date > end)
          continue;
        const detail =
          item.content?.replace(/\s+/g, ' ').trim() ||
          (kind === 'earnings' ? '业绩披露' : '现金分红除息');
        rows.set([item.symbol, date, kind].join('/'), {
          symbol: item.symbol,
          date,
          kind,
          detail,
        });
      }
    }
  }

  const demo = demoOnly || (!answered && symbols.length > 0);
  if (demo && !demoOnly) {
    issues.clear();
    issues.add('日历数据源不可用，已切换到演示');
  }
  if (skipped) issues.add(`数据源暂不支持 ${skipped} 个标的`);
  const events = demo ? examples(symbols, first) : [...rows.values()];
  events.sort(
    (a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol),
  );
  return { demo, events, issues: [...issues], today, end, held, watch };
}
