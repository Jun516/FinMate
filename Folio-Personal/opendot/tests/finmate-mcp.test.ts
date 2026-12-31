import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { afterEach, expect, test, vi } from 'vitest';
import { readServer, ReadError } from '../src/finmate/mcp-client.js';
import type { Preset } from '../src/finmate/mcp-presets.js';

// Avoid loading the operator's environment. All sessions use the SDK's
// in-memory transport, including when simulating a changed tool catalog.
vi.mock('../src/finmate/mcp-presets.js', () => ({
  hasCredential: () => false,
}));
const preset: Preset = {
  key: 'demo',
  label: 'unit',
  transport: 'demo',
  oauth: false,
};
const request = { tool: 'quote', args: { symbols: ['AAPL.US'] } };
const tool = (name: string, annotations: Tool['annotations'] = {}): Tool => ({
  name,
  annotations,
  inputSchema: {
    type: 'object',
    properties: { symbols: {}, _jq: {}, account: {} },
    required: ['symbols'],
  },
});
const order = tool('submit_order', { readOnlyHint: true });

afterEach(() => {
  vi.restoreAllMocks();
});

test('discovery applies the name, annotation and field restrictions on every page', async () => {
  const list = vi
    .spyOn(Client.prototype, 'listTools')
    .mockResolvedValueOnce({
      tools: [order, tool('valuation', { readOnlyHint: false })],
      nextCursor: 'more',
    })
    .mockResolvedValueOnce({
      tools: [
        tool('quote'),
        tool('get_news', { destructiveHint: true }),
        {
          name: 'get_quote',
          inputSchema: {
            type: 'object',
            properties: { account: {} },
            required: ['account'],
          },
        },
      ],
    });
  const result = await readServer(preset);
  expect(list).toHaveBeenCalledTimes(2);
  expect(result.blocked).toBe(4);
  expect(result.tools).toEqual([
    { name: 'quote', fields: ['symbols', '_jq'], required: ['symbols'] },
  ]);
});

test('dispatch rechecks the current catalog and never routes a write tool', async () => {
  const call = vi.spyOn(Client.prototype, 'callTool');
  vi.spyOn(Client.prototype, 'listTools')
    .mockResolvedValueOnce({ tools: [tool('quote')] })
    .mockResolvedValue({
      tools: [order, tool('quote', { destructiveHint: true })],
    });
  expect((await readServer(preset)).tools).toHaveLength(1);
  for (const name of ['quote', order.name, 'cancel_order', 'transfer']) {
    await expect(
      readServer(preset, undefined, { ...request, tool: name }),
    ).rejects.toThrow(ReadError);
  }
  expect(call).not.toHaveBeenCalled();
});

test.each([
  { args: {} },
  { args: { ...request.args, account: 'other' } },
  { args: { ...request.args, _jq: '.' } },
  { args: { symbols: { nested: 'AAPL.US' } } },
])(
  'invalid arguments are rejected before calling the SDK ($args)',
  async ({ args }) => {
    const call = vi.spyOn(Client.prototype, 'callTool');
    await expect(
      readServer(preset, undefined, { ...request, args }),
    ).rejects.toThrow(ReadError);
    expect(call).not.toHaveBeenCalled();
  },
);

test('a declared _jq filter reaches the read-only demo tool unchanged', async () => {
  const call = vi.spyOn(Client.prototype, 'callTool');
  const jq = 'map({symbol,last_done})';
  const { result } = await readServer(preset, undefined, { ...request, jq });
  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0][0]).toEqual({
    name: 'quote',
    arguments: { symbols: ['AAPL.US'], _jq: jq },
  });
  expect(result).toEqual([{ symbol: 'AAPL.US', last_done: 213.45 }]);
});
