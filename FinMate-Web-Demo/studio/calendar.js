/* Calendar dates follow the demo tape. Scheduling follows the browser's
   real clock in the selected IANA zone, with no external delivery. */
const Schedule = (() => {
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const cfg = demoStore('schedule', {
    watch: [...names],
    zone: localZone,
    morning: '08:30',
    close: '17:00',
    closeOn: false,
    quietFrom: '22:00',
    quietTo: '07:00',
    sent: {},
  });
  // A browser with a different timezone database can still open a saved demo.
  try {
    new Intl.DateTimeFormat('en', { timeZone: cfg.zone });
  } catch {
    cfg.zone = localZone;
  }
  const editions = { morning: '每日晨报', close: '盘后复盘' };
  const kinds = ['全部', '财报日', '除息日'];
  const day = 86400000;
  let filter = 0,
    selected = '';
  const watch = () => names.filter((k) => cfg.watch.includes(k));
  const held = () => names.filter((k) => shares(k) > 0);
  const universe = () => [...new Set([...watch(), ...held()])];
  const ticker = (k) => holdings[k][0];
  const short = (d) => d.slice(5).replace('-', '/');
  const dateOf = (n) => new Date(n * day).toISOString().slice(0, 10);
  const asDate = (utc, zone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(utc);
  const asTime = (now, zone) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    }).format(now);
  const simulatedDay = (zone) => asDate(Date.parse(quote(1).date + 'T20:00:00Z'), zone);
  const slots = () => (cfg.closeOn ? cfg.morning + ' / ' + cfg.close : cfg.morning);
  function toggle(k) {
    if (!names.includes(k)) return;
    cfg.watch = cfg.watch.includes(k) ? watch().filter((i) => i !== k) : [...watch(), k];
    selected = '';
    saveDemo();
  }

  // Fixed four-week cycle in the sample, with weekday slots for each event.
  // A price change or a new watch item never moves another ticker's dates.
  function timeline(zone = cfg.zone) {
    const start = Date.parse(simulatedDay(zone)) / day;
    const anchor = Date.parse('2026-06-18') / day;
    const events = [];
    for (const k of universe()) {
      const offsets = { 1: [1, 19], 3: [5, 25], 4: [13, 22], 0: [null, 7], 5: [null, 14] }[k];
      offsets.forEach((offset, i) => {
        if (offset === null) return;
        const date = dateOf(start + ((((anchor + offset - start) % 28) + 28) % 28));
        events.push({
          k,
          date,
          kind: i + 1,
          detail: i
            ? '每份分红 ' + ['$1.84', '$0.02', '', '$0.26', '$0.88', '$0.63'][k]
            : '季度业绩与管理层指引',
        });
      });
    }
    return { start, events: events.sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k) };
  }
  function html() {
    const { start, events } = timeline();
    const matches = events.filter((e) => !filter || e.kind === filter);
    const active = matches.some((e) => e.date === selected) ? selected : '';
    const shown = matches.filter((e) => !active || e.date === active);
    const firstColumn = ((new Date(start * day).getUTCDay() + 6) % 7) + 1;
    const days = Array.from({ length: 28 }, (_, i) => {
      const date = dateOf(start + i),
        hits = matches.filter((e) => e.date === date);
      const keys = [...new Set(hits.map((e) => e.kind))];
      return `<button data-go="calDate:${date}" type="button" ${i ? '' : 'style="grid-column-start:' + firstColumn + '" aria-current="date"'}
    aria-pressed="${date === active}" aria-label="${date} ${hits.length} 项 ${keys.map((k) => kinds[k]).join('、')}" ${hits.length ? '' : 'disabled'}>
    ${date.endsWith('-01') ? Number(date.slice(5, 7)) + '月' : date.slice(-2)}
    <span>${keys.map((key) => `<i class="calDot k${key}"></i>`).join('')}</span></button>`;
    }).join('');
    const list = shown
      .map(
        ({ date, k, kind }) => `<button type="button" class="calItem" data-go="calDetail:${k},${kind}">
    <time datetime="${date}">${date === dateOf(start) ? '今天' : short(date)}</time>
    ${logo(holdings[k][2])}
    <span class="grow"><b>${holdings[k][1]}</b> <small>${ticker(k)}${!S.hidden && shares(k) ? ' · 模拟持仓' : ''}</small></span>
    <span class="calKind k${kind}">${kinds[kind]}</span>${I('chevron-right')}</button>`,
      )
      .join('');
    return `<section class="limit block pad fmCalendar" id="fmCalendar">
    <div class="sp calTop"><h2 class="title">${I('calendar-days')}财报与分红日历</h2>
    <div class="row">${tag('演示日期', 'warm')}${btn('calWatch', '管理自选', 'plain sm', 'sliders-horizontal')}</div></div>
    <div class="calSub sp"><span>模拟收盘日 ${dateOf(start)} 起四周 · 自选 ${watch().length} 只${S.hidden ? '' : ' · 模拟持仓 ' + held().length + ' 只'}</span>
      ${tabs(kinds, filter, 'calKind:')}</div>
    <div class="calBody">
     <div><div class="calDays" role="group" aria-label="筛选日期">${[...'一二三四五六日'].map((w) => '<small>' + w + '</small>').join('')}${days}</div>
     <div class="calLegend row"><i class="calDot k1"></i>财报日<i class="calDot k2"></i>除息日<span class="push">仅供演示</span></div></div>
     <div><div class="sp calListHead"><b aria-live="polite">${active ? short(active) : '近期事件'} · ${shown.length} 项</b>
       ${active ? btn('calDate', '清除日期', 'plain sm') : tag(esc(cfg.zone), 'gray')}</div>
      <div class="calList">${list || '<div class="calBlank">暂无匹配事件。可调整筛选或添加自选标的。</div>'}</div></div>
    </div>
    <div class="calBriefBar row"><span class="tile">${I('sunrise')}</span><div class="grow">
      <b>定时简报</b><small>${esc(slots())} · ${esc(cfg.zone)} · ${activeChannels('brief').length} 个私聊已订阅</small></div>
      <div class="row">${btn('calPreview:morning', '预览晨报', 'subbtn sm') + btn('calPreview:close', '盘后复盘', 'linebtn sm') + icon('calSet', 'settings', '定时简报设置')}</div>
    </div></section>`;
  }
  function detail(arg) {
    const [k, kind] = arg.split(',').map(Number);
    const event = timeline().events.find((e) => e.k === k && e.kind === kind);
    if (!event) return;
    modal(
      `<span class="row">${logo(holdings[k][2])}${holdings[k][1]} · ${kinds[kind]}</span>`,
      desc('模拟日期', event.date) +
        desc('事件', S.hidden ? '••••' : event.detail) +
        desc(
          '来源',
          [cfg.watch.includes(k) ? '自选' : '', shares(k) && !S.hidden ? '模拟持仓' : '']
            .filter(Boolean)
            .join(' / ') || '演示日历',
        ) +
        '<p>日期与分红金额均为虚构样例，不会自动改变模拟账户余额。</p>' +
        pick('深度研报与多空辩论', 'calDebate:' + k) +
        pick('查看 K 线与模拟交易', 'trade:' + k) +
        pick('跟踪价格变化', 'alert:' + k),
    );
  }
  function watchDialog() {
    modal(
      '管理自选',
      '<p>日历与简报共用这份清单。模拟持仓会自动纳入日历，移出自选不会卖出持仓。</p>' +
        names
          .map(
            (
              k,
            ) => `<button type="button" data-go="calToggle:${k}" aria-pressed="${cfg.watch.includes(k)}" class="choice calSymbol">
    ${logo(holdings[k][2])}<span class="grow">${holdings[k][1]}　${ticker(k)}</span>${cfg.watch.includes(k) ? '已自选' + I('check') : '添加' + I('plus')}</button>`,
          )
          .join('') +
        end('完成', 'close'),
    );
  }

  function brief(mode, full = true, zone = cfg.zone) {
    const tracked = Debates.pending().filter((k) => names.includes(k));
    const list = watch();
    const { events } = timeline(zone);
    const rows = events.filter((e) => full || list.includes(e.k)).slice(0, 5);
    const movers = list.map((k) => ticker(k) + ' ' + change(tapeDelta(k)));
    const plans = Object.values(book.alerts).filter((a) => !a.done).length;
    const fills = book.orders.filter((o) => o.filledOn === quote(1).date);
    const pnl = round2(equity() - 100000);
    const floating = round2(held().reduce((v, k) => v + shares(k) * quote(k).c - book.positions[k].cost, 0));
    // Reconstruct shares at the previous close, then mark today's signed fills
    // from their own execution prices. Deposits do not change this paper book.
    const dayPnl = round2(
      names.reduce((total, k) => {
        const close = quote(k).c,
          previous = prices[k][lastDay + book.day - 1].c;
        let opening = shares(k);
        for (const order of fills) {
          if (order.id !== k) continue;
          const size = order.side ? -order.qty : order.qty;
          opening -= size;
          total += size * (close - order.fill);
        }
        return total + opening * (close - previous);
      }, 0),
    );
    const rising = list.filter((k) => tapeDelta(k) > 0).length;
    const falling = list.filter((k) => tapeDelta(k) < 0).length;
    const intro =
      mode === 'morning'
        ? rows.length
          ? `最近事件 · ${short(rows[0].date)} ${ticker(rows[0].k)} ${kinds[rows[0].kind]}`
          : '近期暂无事件'
        : `自选回顾 · 上涨 ${rising}　下跌 ${falling}　持平 ${list.length - rising - falling}`;
    const account = full
      ? `模拟账户 · 累计盈亏 ${amt(pnl)}\n已实现 ${amt(round2(pnl - floating))} · 浮动 ${amt(floating)}\n` +
        (mode === 'close'
          ? `当日成交 ${fills.length} 笔 · 当日盈亏 ${amt(dayPnl)}\n累计收益率 ${change(pnl / 1000)}`
          : `持仓 ${held().length} 只 · 待成交 ${pending().length} 笔`)
      : '';
    const blocks = [
      `模拟行情 · 美股 ${quote(1).date} 收盘\n日历起点 · ${simulatedDay(zone)} ${zone}`,
      intro,
      mode === 'close' ? account : '',
      '自选涨跌\n' + (movers.join('　') || '尚未添加自选'),
      '近期事件 · 演示日期\n' +
        (rows.map((e) => short(e.date) + '　' + ticker(e.k) + '　' + kinds[e.kind]).join('\n') ||
          '近期暂无事件'),
      `跟踪中 · ${plans} 项行情提醒 · ${tracked.length} 条待验证判断` +
        (full && tracked.length ? '\n' + [...new Set(tracked)].slice(0, 5).map(ticker).join('、') : ''),
      mode === 'morning' ? account : '',
    ];
    return blocks.filter(Boolean).join('\n\n');
  }
  function preview(mode) {
    if (!Object.hasOwn(editions, mode)) return;
    const destinations = activeChannels('brief');
    modal(
      editions[mode] + ' · 本机预览',
      `<div class="calPreview">
    <div class="sp">${tag('模拟内容', 'warm')}<small>${esc(cfg.zone)} · ${esc(cfg[mode])}${mode === 'close' && !cfg.closeOn ? '（未定时）' : ''}</small></div>
    ${S.hidden ? '<p>Zen 模式已隐藏简报内容。关闭后可预览。</p>' : '<pre>' + esc(brief(mode)) + '</pre>'}
    <p>${destinations.length ? '模拟投递至' + destinations.join('、') + '。各私聊仅接收已授权的明细。' : '请先在消息渠道订阅每日简报。'}仅在网页内演示。</p>
    <div class="row">${
      btn('calSet', '定时设置', 'plain sm', 'settings') +
      (destinations.length
        ? btn('calSend:' + mode, '立即模拟投递', 'action sm push', 'send')
        : btn('channels', '管理渠道', 'action sm push'))
    }</div>
   </div>`,
    );
  }

  // The schedule only runs while the demo page is open. Civil-day keys
  // prevent duplicate editions during a daylight-saving fallback.
  function send(mode, automatic = false) {
    if (!Object.hasOwn(editions, mode)) return;
    const published = activeChannels('brief');
    if (!published.length) {
      if (!automatic) go('channels');
      return;
    }
    const now = Date.now();
    const title =
      editions[mode] +
      ' · ' +
      short(asDate(now, cfg.zone)) +
      ' ' +
      asTime(now, cfg.zone) +
      (automatic ? ' 定时' : ' 试发');
    const result = broadcast(
      'brief',
      title,
      (a) => brief(mode, !!a.briefDetails),
      'calPreview:' + mode,
      '查看最新简报',
    );
    saveDemo();
    if (!automatic) {
      if (!room().linked || !room().brief) chat.selected = chat.rooms.findIndex((a) => a.linked && a.brief);
      go('channels');
      toast(result);
      return;
    }
    // Don't reset drafts, charts, or an open dialog when a timer fires.
    $('.notification')?.classList.remove('done');
    if (view === 'channels') {
      if (room().linked && room().brief) {
        room().unread = 0;
        const pane = $('.chatScroll');
        if (pane) {
          const nearEnd = pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 40;
          pane.insertAdjacentHTML('beforeend', messageHTML(room().messages.at(-1)));
          if (nearEnd) pane.scrollTop = pane.scrollHeight;
        }
      }
      if ($('.roomList')) $('.roomList').innerHTML = channelList();
    } else {
      const nav = $('.nav a[href="#channels"]');
      if (nav) {
        if (!nav.querySelector('em')) nav.append(document.createElement('em'));
        nav.querySelector('em').textContent = unread();
      }
    }
    saveDemo();
    toast(result);
  }
  const quiet = (time) =>
    cfg.quietFrom < cfg.quietTo
      ? time >= cfg.quietFrom && time < cfg.quietTo
      : cfg.quietFrom > cfg.quietTo && (time >= cfg.quietFrom || time < cfg.quietTo);
  // Remember only slots actually observed in this tab. Local slot order also
  // prevents a repeated DST hour from replacing a later edition with an older one.
  let pendingBrief,
    lastSlot = '';
  function tick() {
    const now = Date.now(),
      time = asTime(now, cfg.zone),
      date = asDate(now, cfg.zone);
    if (dlg.open && $('#calClock')) $('#calClock').textContent = asTime(now, $('#calZone').value);
    if (!activeChannels('brief').length) {
      pendingBrief = undefined;
      return;
    }
    const slot = date + 'T' + time;
    for (const mode of ['morning', 'close']) {
      if ((mode === 'close' && !cfg.closeOn) || cfg.sent[mode] === date) continue;
      if (time !== cfg[mode] || slot <= lastSlot) continue;
      lastSlot = slot;
      const overnight = cfg.quietFrom > cfg.quietTo && time >= cfg.quietFrom;
      pendingBrief = {
        mode,
        date,
        releaseDate: overnight ? dateOf(Date.parse(date) / day + 1) : date,
      };
    }
    if (!pendingBrief || quiet(time)) return;
    const due = pendingBrief;
    pendingBrief = undefined;
    if (date !== due.releaseDate) return;
    cfg.sent[due.mode] = due.date;
    send(due.mode, true);
  }
  function settings() {
    const zones = [
      ...new Set([
        localZone,
        cfg.zone,
        'Asia/Shanghai',
        'Asia/Hong_Kong',
        'Asia/Tokyo',
        'Asia/Singapore',
        'America/New_York',
        'America/Los_Angeles',
        'Europe/London',
        'UTC',
        ...(Intl.supportedValuesOf?.('timeZone') || []),
      ]),
    ];
    const field = (key, label) =>
      `<label>${label}<input type="time" name="${key}" value="${esc(cfg[key])}" required></label>`;
    modal(
      '定时简报',
      `<form class="calSettings" id="calSettings">
    <div class="sp"><label for="calZone">时区</label><small>当前时刻　<b class="num" id="calClock">${asTime(Date.now(), cfg.zone)}</b></small></div>
    <select id="calZone" name="zone">${zones.map((zone) => `<option value="${esc(zone)}" ${cfg.zone === zone ? 'selected' : ''}>${esc(zone)}${zone === localZone ? ' · 本机' : ''}</option>`).join('')}</select>
    <div class="calTimes">${field('morning', '每日晨报') + field('close', '盘后复盘')}</div>
    <label class="row"><input type="checkbox" name="closeOn" ${cfg.closeOn ? 'checked' : ''}>每天加发盘后复盘</label>
    <div class="calTimes">${field('quietFrom', '静默开始') + field('quietTo', '静默结束')}</div>
    <small>静默结束时仅投递期间已到点的最新一期。修改时间或时区会清除待发简报。起止相同即关闭静默。</small>
    <div class="calSettingPreview"><b>预览今日简报</b><div class="row">
    ${btn('calDraft:morning', '预览晨报', 'subbtn sm', 'sunrise') + btn('calDraft:close', '预览盘后', 'linebtn sm', 'line-chart')}</div>
    <pre id="calDraft" aria-live="polite" hidden></pre></div>
    <small>定时使用所选时区的实际时钟，内容来自模拟交易日。仅在网页打开时模拟投递，关闭后不补发。立即试发不受定时和静默限制。</small>
    <div class="row">${btn('channels', '订阅渠道 · ' + activeChannels('brief').length, 'plain sm', 'messages-square') + btn('calSave', '保存设置', 'action sm push', 'check')}</div>
   </form>`,
    );
    const form = $('#calSettings');
    form.oninput = () => {
      $('#calClock').textContent = asTime(Date.now(), $('#calZone').value);
      $('#calDraft').hidden = true;
      form.elements.close.setCustomValidity('');
    };
  }
  function commit() {
    const form = $('#calSettings'),
      data = new FormData(form);
    const next = Object.fromEntries(data.entries());
    next.closeOn = data.has('closeOn');
    form.elements.close.setCustomValidity(
      next.closeOn && next.close === next.morning ? '请为晨报和盘后复盘选择不同的时间。' : '',
    );
    if (!form.reportValidity()) return;
    if (Object.keys(next).some((key) => next[key] !== cfg[key])) {
      pendingBrief = undefined;
      lastSlot = '';
    }
    Object.assign(cfg, next);
    advance();
    sync('已保存定时简报 · ' + cfg.zone);
    tick();
  }
  function act(cmd, arg) {
    switch (cmd) {
      case 'calHome': {
        const focusCalendar = () =>
          requestAnimationFrame(() => $('#fmCalendar')?.scrollIntoView({ block: 'start' }));
        if (view === 'today') focusCalendar();
        else window.addEventListener('hashchange', focusCalendar, { once: true });
        go('today');
        break;
      }
      case 'calKind':
        filter = Number(arg);
        selected = '';
        sync();
        break;
      case 'calDate':
        selected = !arg || selected === arg ? '' : arg;
        sync();
        break;
      case 'calDetail':
        detail(arg);
        break;
      case 'calWatch':
        watchDialog();
        break;
      case 'calToggle':
        toggle(Number(arg));
        render();
        watchDialog();
        break;
      case 'calDebate':
        Debates.open(Number(arg));
        break;
      case 'calSet':
        settings();
        break;
      case 'calSave':
        commit();
        break;
      case 'calDraft': {
        const out = $('#calDraft');
        out.textContent = S.hidden
          ? 'Zen 模式已隐藏简报。'
          : editions[arg] + ' · 演示预览\n\n' + brief(arg, true, $('#calZone').value);
        out.hidden = false;
        out.scrollTop = 0;
        out.scrollIntoView({ block: 'nearest' });
        break;
      }
      case 'calPreview':
        preview(arg);
        break;
      case 'calSend':
        send(arg);
        break;
      default:
        return false;
    }
    return true;
  }
  function advance() {
    selected = '';
    filter = 0;
    saveDemo();
  }
  function init() {
    setInterval(tick, 15000);
    tick();
  }
  return { html, act, settings, preview, advance, init, watch, toggle, slots, brief };
})();
