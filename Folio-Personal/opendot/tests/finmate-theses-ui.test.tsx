import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { ThesisReview } from '../web/src/finmate/ThesisReview';

const { useRead } = vi.hoisted(() => ({ useRead: vi.fn() }));
vi.mock('../web/src/finmate/client', () => ({
  useRead,
  useMate: () => ({}),
  Tabs: () => null,
  Btn: () => null,
  price: (n: number, digits: number) => n.toFixed(digits),
}));

test.each([1, 2, 3, 0])('review warning at a streak of %i', (streak) => {
  const live = { rows: [], streak, hits: 1, verified: 4, pending: 0 };
  useRead.mockReturnValue({ data: { threshold: 2, live, demo: { rows: [] } } });
  const html = renderToStaticMarkup(createElement(ThesisReview));
  expect(html).toContain('25.0%');
  expect(html.includes('建议切换观察模式')).toBe(streak >= 2);
});
