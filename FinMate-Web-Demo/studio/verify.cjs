// Offline regression checks against the actual single-file deployment.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const {
  chromium,
} = require('../../Folio-Personal/opendot/web/node_modules/playwright-core');
const site = pathToFileURL(path.resolve(__dirname, '../site/index.html')).href;
let browser;
before(async () => {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      (process.platform === 'win32'
        ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
        : undefined),
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-sync',
      '--disable-extensions',
    ],
  });
});
after(async () => browser?.close());

async function demo(t, hash, date) {
  const page = await browser.newPage({
    locale: 'zh-CN',
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (r) => {
    if (/^(file|data|blob):/.test(r.request().url())) return r.continue();
    errors.push('Network request: ' + r.request().url());
    return r.abort();
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  if (date) await page.clock.install({ time: new Date(date) });
  const go = async (id) => {
    await page.goto(site + '#' + id);
    await page.locator('body[data-view="' + id + '"]').waitFor();
  };
  const click = async (id) => {
    const scope = (await page.locator('dialog[open]').count())
      ? 'dialog[open] '
      : '';
    await page
      .locator(scope + '[data-go="' + id + '"]:visible')
      .first()
      .click();
  };
  const ask = async (text) => {
    const input = page
      .locator('form[data-form] input[name=msg]:visible')
      .first();
    await input.fill(text);
    await input.press('Enter');
  };
  await go(hash);
  return { page, go, click, ask };
}

test('assistant and private chats share one alert and keep completed observations', async (t) => {
  const { page, ask, go, click } = await demo(t, 'today');
  await ask('$aapl 不低于 $215.55 提醒我');
  assert.equal(await page.inputValue('#ruleOp'), '1');
  await click('setAlert:3');
  await go('channels');
  await ask('苹果波动 -0.8% 提醒我');
  await click('ruleDraft:3,2,0.8');
  assert.equal(await page.inputValue('#ruleVal'), '0.8');
  await click('setAlert:3');
  await go('market');
  await click('trade:3');
  await click('rangeK:0');
  await page.locator('.kplot canvas').first().waitFor();
  await click('rangeK:2');
  await page.fill('#orderQty', '24');
  await click('previewK');
  await click('executeK');
  await click('nextDay');
  assert.equal(await page.evaluate(() => equity()), 100050.4);
  await go('plans');
  assert.equal(await page.locator('.alertList [data-go="alert:3"]').count(), 1);
  assert.match(await page.innerText('.alertList'), /已触发/);
  await go('ask');
  await ask('AAPL.US 不高于 210 通知我');
  assert.equal(await page.inputValue('#ruleOp'), '0');
  await click('setAlert:3');
  await go('plans');
  await click('alert:3');
  await click('deleteAlert:3');
  await page.reload();
  await page.locator('.pastAlerts summary').click();
  assert.match(await page.innerText('.pastAlerts'), /215.55/);
  assert.equal(await page.locator('.alertList [data-go="alert:3"]').count(), 0);
});

test('rejects ambiguous or truncated drafts and ignores ordinary English', async (t) => {
  const { page, ask, click } = await demo(t, 'ask');
  assert.deepEqual(
    await page.evaluate(
      () => marketIntent('revenue GROWTH margin xAAPL MSFT2 $100').ids,
    ),
    [],
  );
  assert.deepEqual(
    await page.evaluate(() => marketIntent('VOO 涨跌波动 -3% 提醒我').draft),
    { id: 0, op: 2, p: 3 },
  );
  for (const value of [
    'AAPL 和微软波动 1%',
    'AAPL.HK 低于 120',
    '$XYZ 股价达到 120',
    '苹果突破 -100',
    '苹果突破 10000000',
    'VOO 波动 1.239%',
    '苹果超过 ' + '9'.repeat(310),
  ]) {
    await ask(value + ' 提醒我');
    assert.match(await page.innerText('dialog[open]'), /核对演示条件/);
    assert.equal(await page.locator('#ruleVal').count(), 0);
    await click('close');
  }
  await ask('标普 500 波动 1% 提醒我');
  await click('setAlert:0');
  assert.deepEqual(await page.evaluate(() => Object.keys(book.alerts)), ['0']);
});

test('compares the requested symbols, handles tied targets and restores chat context', async (t) => {
  const { page, ask, go, click } = await demo(t, 'channels');
  await ask('标普 500 与 QQQ 都跌 10% 呢？');
  await page.locator('.chatCard button').last().click();
  assert.match(await page.innerText('.answer .subtitle'), /合计 40%.*4\.00%/);
  await ask('NVDA、AAPL 和 MSFT 都跌 10% 呢？');
  assert.match(await page.innerText('.answer .subtitle'), /44\.8%.*4\.48%/);
  await ask('如果都跌 15% 呢？');
  assert.match(await page.innerText('.answer .subtitle'), /6\.72%/);
  await go('portfolio');
  await click('wEdit');
  await page.getByLabel('AAPL 目标权重').fill('12');
  await click('wCash');
  await click('wSave');
  await go('ask');
  await ask('比较微软、QQQ、苹果的持仓');
  await click('compareWeights:1');
  assert.match(await page.innerText('.answer h2'), /影响相同/);
  await click('share');
  await click('sendCopy:0');
  await page.locator('.chatCard button').last().click();
  assert.match(await page.innerText('.answer .subtitle'), /目标权重.*36%/);
  await go('portfolio');
  await click('wEdit');
  await page.getByLabel('AAPL 目标权重').fill('10');
  await click('wCash');
  await click('wSave');
  await go('ask');
  assert.match(
    await page.innerText('.answer h2'),
    /微软、纳指 100 ETF.*并列最大/,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await click('stdTheme');
  for (const view of [
    'ask',
    'market',
    'plans',
    'channels',
    'today',
    'research',
    'portfolio',
  ]) {
    await go(view);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      view,
    );
  }
});

test('read-only tools, standalone debate and CSV exports work offline', async (t) => {
  const { page, click, go } = await demo(t, 'today');
  const download = async (id) => {
    const event = page.waitForEvent('download');
    await click(id);
    return readFileSync(await (await event).path(), 'utf8');
  };
  await click('stdSources');
  await click('stdAdd:0');
  await click('stdApprove:0');
  await page.evaluate(() => Sources.act('stdRun', '0,submit_order'));
  assert.equal(await page.locator('#mcpFilter').count(), 0);
  await click('stdRun:0,quote');
  await page.fill('#mcpFilter', 'map({symbol,last_done})');
  await click('stdQuery');
  const [quote] = JSON.parse(await page.innerText('.sourceOutput'));
  assert.deepEqual(quote, { symbol: 'NVDA.US', last_done: 142.68 });
  await page.locator('#reportJump button').click();
  await click('dMode:1');
  assert.match(await download('dExport'), /风控裁决/);
  await click('close');
  await go('portfolio');
  await click('wSource:2');
  await click('wExample');
  await click('wParse');
  await click('wConfirm');
  assert.match(
    await download('wExport'),
    /Date,Code,DataSource,Currency,Price,Quantity,Action,Fee,Note/,
  );
  await click('mask');
  assert.equal(await page.locator('[data-go="wExport"]:visible').count(), 0);
});

test('the 90-day review includes the boundary, escapes notes and clears expired streaks', async (t) => {
  const { page, click } = await demo(t, 'research');
  await page.evaluate(() => {
    const state = demoModules.get('research');
    const index = sessionDates.indexOf('2026-03-19'); // 90 days before the sample close
    state.threshold = 2;
    state.rows = [index - 1, index, lastDay].map((sample, i) => ({
      ...state.rows[i],
      status: '失效',
      sample,
      index,
      closed: i + 1,
      note: '<b>按原文显示</b>',
    }));
    render();
  });
  assert.match(await page.innerText('.dbWarning'), /连续失效 2 次/);
  assert.equal(await page.locator('.dbBody p b').count(), 0);
  await click('nextDay');
  assert.equal(await page.locator('.dbWarning').count(), 0);
  assert.match(
    await page.innerText('#demoDebateReview .dbFacts'),
    /已验证\s*1 条/,
  );
});

test('no premature quiet-hour brief; only the latest due edition is released', async (t) => {
  const { page, click } = await demo(t, 'today', '2026-06-17T07:00:00Z');
  await click('calSet');
  await page.selectOption('#calZone', 'UTC');
  await page.fill('[name="morning"]', '06:30');
  await page.fill('[name="close"]', '23:00');
  await page.check('[name="closeOn"]');
  await click('calSave');
  const scheduled = () =>
    page.evaluate(() =>
      chat.rooms[0].messages
        .filter((m) => m.title?.endsWith('定时'))
        .map((m) => m.title),
    );
  assert.deepEqual(await scheduled(), []);
  for (const minute of [16 * 60, 7 * 60 + 30, 29]) {
    await page.clock.fastForward(minute * 60000);
    assert.deepEqual(await scheduled(), []);
  }
  await page.clock.fastForward(60000);
  await page.clock.fastForward(16000);
  const sent = await scheduled();
  assert.equal(sent.length, 1);
  assert.match(sent[0], /每日晨报/);
});
