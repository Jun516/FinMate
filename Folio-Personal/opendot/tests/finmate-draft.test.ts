import { describe, expect, it, vi } from 'vitest';
import { parseDraft } from '../src/finmate/agent.js';

vi.mock('../src/finmate/kernel.js', () => ({}));
vi.mock('../src/finmate/store.js', () => ({}));
vi.mock('../src/folio/access.js', () => ({}));
vi.mock('../src/personal-agent/goal-store.js', () => ({}));

describe('FinMate parseDraft', () => {
  it.each<[string, string, string, number | null, number]>([
    ['股价跌破 $123.45', 'price', 'lte', 123.45, 15],
    ['价格突破 100', 'price', 'gte', 100, 15],
    ['价格不低于 $200', 'price', 'gte', 200, 15],
    ['价格不高于 $190', 'price', 'lte', 190, 15],
    ['跌幅超过 2.5％', 'move', 'lte', -2.5, 15],
    ['涨跌波动 -3%', 'move', 'abs', 3, 15],
    ['营收同比低于 0%', 'revenue', 'lte', 0, 1440],
    ['毛利率同比下降 2 个百分点', 'margin', 'lte', -2, 1440],
    ['资本开支同比减少 4%', 'capex', 'lte', -4, 1440],
    ['仓位上限 20%', 'weight', 'gte', 20, 1440],
    ['出现新公告', 'news', 'gte', 1, 1440],
    ['价格达到时提醒', 'price', 'gte', null, 15],
  ])('%s', (text, metric, operator, threshold, intervalMinutes) => {
    expect(parseDraft(text, 'AAPL.US')).toMatchObject({
      symbol: 'AAPL.US',
      metric,
      operator,
      threshold,
      intervalMinutes,
      firstHit: true,
      autoResearch: false,
    });
  });

  it('requires a percentage-point or year-on-year basis for gross margin', () => {
    expect(parseDraft('毛利率低于 60%', 'NVDA.US')).toMatchObject({
      metric: 'margin',
      threshold: null,
      note: expect.stringContaining('百分点'),
    });
  });

  it('leaves overflowing price and percentage thresholds unset', () => {
    const overflow = '9'.repeat(310);
    expect(parseDraft('价格超过 ' + overflow, 'AAPL.US').threshold).toBeNull();
    expect(
      parseDraft('波动 -' + overflow + '%', 'AAPL.US').threshold,
    ).toBeNull();
  });

  it('caps hypothesis text and leaves missing targets unset', () => {
    const draft = parseDraft('跟踪'.repeat(600), 'MSFT.US');
    expect(draft.hypothesis).toHaveLength(1100);
    expect(draft.threshold).toBeNull();
  });
});
