(function () {
  'use strict';

  var C = window.TWCal;
  var STORE = 'tw2027-cal-v1';
  var WEEK = C.WEEK;
  var TODAY = C.todayN();
  // 在 Claude 網頁預覽中執行時，無法下載檔案；分享連結改指向公開網址
  var EMBED = !!window.TW_EMBED;
  var PUBLIC_URL = window.TW_PUBLIC_URL || '';

  /* ================= 狀態 ================= */
  function defaults() {
    return {
      quota: 7, usedExtra: 0, leave: [], overrides: {},
      schedule: C.normalizeSchedule(),
      opt: { budget: 7, mode: 'spread', excludeMonths: [], mustDates: [] },
      calMode: 'leave', showSingles: false, tab: 'calendar', shareName: ''
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return null;
      var s = JSON.parse(raw);
      var d = defaults();
      for (var k in d) if (s[k] !== undefined) d[k] = s[k];
      d.schedule = C.normalizeSchedule(d.schedule);
      d.opt = Object.assign(defaults().opt, d.opt || {});
      if (d.calMode !== 'shift') d.calMode = 'leave'; // 舊版的「查看詳情」已併入
      return d;
    } catch (e) { return null; }
  }
  var saveListeners = [];
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* 私密模式等情況忽略 */ }
    saveListeners.forEach(function (fn) { try { fn(); } catch (e) { /* 忽略 */ } });
  }
  var DATA_KEYS = ['quota', 'usedExtra', 'leave', 'overrides', 'schedule', 'opt', 'shareName'];

  var state = load() || defaults();
  var model;
  function rebuild() {
    model = new C.Model(state.schedule, state.overrides, state.leave);
    state.leave = Array.from(model.leave).sort();
  }
  rebuild();

  /* ================= 小工具 ================= */
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function mdy(n) { return (n > C.Y1 || n < C.Y0 ? (new Date(n * 864e5).getUTCFullYear() + '/') : '') + C.md(n); }
  function mdwy(n) { return mdy(n) + '（' + WEEK[C.dow(n)] + '）'; }
  function range(a, b) { return a === b ? mdwy(a) : mdwy(a) + ' – ' + mdwy(b); }
  function shortRange(a, b) { return a === b ? mdy(a) : mdy(a) + '–' + mdy(b); }
  function dayList(ns) { return ns.map(function (n) { return C.md(n); }).join('、'); }
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function commit() { rebuild(); save(); renderAll(); }

  /* 頁面內的確認視窗（取代瀏覽器的 confirm()） */
  function ask(msg, okLabel, cb) {
    var d = $('askDialog');
    $('askMsg').textContent = msg;
    $('askOk').textContent = okLabel || '確定';
    d.returnValue = '';
    d.onclose = function () { if (d.returnValue === 'ok') cb(); };
    if (d.showModal) d.showModal(); else if (window.confirm(msg)) cb();
  }

  function addLeave(ns) {
    var set = new Set(state.leave);
    var added = 0;
    ns.forEach(function (n) {
      if (model.isWork(n) && C.inYear(n)) { set.add(C.toISO(n)); added++; }
    });
    state.leave = Array.from(set);
    commit();
    return added;
  }
  function toggleLeave(n) {
    var iso = C.toISO(n);
    var i = state.leave.indexOf(iso);
    if (i >= 0) state.leave.splice(i, 1);
    else if (model.isWork(n)) state.leave.push(iso);
    else return false;
    commit();
    return true;
  }
  function vacationBlocks() {
    return model.blocks(true).filter(function (b) { return b.leaveDays.length > 0; });
  }
  function scheduleLabel(s) {
    if (s.mode === 'standard') return '週休二日（政府行事曆）';
    if (s.mode === 'weekly') return '每週休' + s.restDays.slice().sort().map(function (d) { return '週' + WEEK[d]; }).join('、');
    var preset = { WWWWRR: '做四休二', WWRR: '做二休二', WWWRRR: '做三休三', WWWWWRR: '做五休二', WWWWWWR: '做六休一' }[s.cycle];
    return '輪班 ' + (preset || s.cycle);
  }

  /* ================= 分頁 ================= */
  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tabs [role=tab]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.hidden = p.id !== 'tab-' + tab;
    });
    if (typeof renderSelBar === 'function' && model) renderSelBar();
    save();
  }
  document.querySelectorAll('.tabs [role=tab]').forEach(function (b) {
    b.addEventListener('click', function () { setTab(b.dataset.tab); window.scrollTo({ top: 0 }); });
  });
  document.addEventListener('click', function (e) {
    var g = e.target.closest('[data-goto]');
    if (g) { setTab(g.dataset.goto); window.scrollTo({ top: 0 }); }
  });

  /* ================= 頁首倒數 ================= */
  var PERIODS = C.officialHolidayPeriods();
  function renderHeader() {
    var el = $('heroCount');
    if (TODAY > C.Y1) { el.innerHTML = '2027 年已經結束了'; return; }
    var cur = PERIODS.filter(function (p) { return p.start <= TODAY && p.end >= TODAY; })[0];
    var nextAny = PERIODS.filter(function (p) { return p.start > TODAY; })[0];
    var nextLong = PERIODS.filter(function (p) { return p.start > TODAY && p.isLong; })[0];
    var html = '';
    if (cur) {
      html = '正在放 <b>' + esc(cur.title) + '</b><small>第 ' + (TODAY - cur.start + 1) + ' 天，共 ' + cur.length + ' 天</small>';
    } else if (nextAny) {
      html = '距離「' + esc(nextAny.title) + '」還有 <b>' + (nextAny.start - TODAY) + '</b> 天';
      if (nextLong && nextLong !== nextAny) {
        html += '<small>下個連假：' + esc(nextLong.title) + '（' + C.md(nextLong.start) + ' 起 ' + nextLong.length + ' 天）還有 ' + (nextLong.start - TODAY) + ' 天</small>';
      } else {
        html += '<small>' + C.md(nextAny.start) + ' 起連休 ' + nextAny.length + ' 天</small>';
      }
    }
    el.innerHTML = html;
  }

  /* ================= 總覽 ================= */
  function renderOverview() {
    var official = C.stats(new C.Model({ mode: 'standard' }));
    var mine = C.stats(model);
    var longCount = PERIODS.filter(function (p) { return p.isLong; }).length;
    var personal = state.schedule.mode !== 'standard' || Object.keys(state.overrides).length || state.leave.length;
    var html =
      chip('2027 放假', official.off, '天', true) +
      chip('上班', official.work, '天') +
      chip('3 天以上連假', longCount, '個');
    if (personal) {
      html += '<span class="chip-sep" aria-hidden="true"></span>' +
        chip('你的休假', mine.off, '天（含特休 ' + mine.leave + ' 天）', true) +
        chip('你的上班', mine.work, '天');
    }
    $('statRow').innerHTML = html;

    var max = Math.max.apply(null, mine.months.map(function (m) { return m.work; }));
    var min = Math.min.apply(null, mine.months.map(function (m) { return m.work; }));
    $('monthBars').innerHTML = mine.months.map(function (m) {
      var h = max ? Math.round(m.work / max * 80) : 0;
      return '<div class="mbar' + (m.work === min ? ' low' : '') + '" title="' + m.month + ' 月：上班 ' + m.work + ' 天、休 ' + m.off + ' 天">' +
        '<span class="v">' + m.work + '</span><span class="bar" style="height:' + h + 'px"></span><span>' + m.month + '</span></div>';
    }).join('');

    // 連假清單
    $('showSingles').checked = !!state.showSingles;
    var list = PERIODS.filter(function (p) { return state.showSingles || p.isLong; });
    $('holidayList').innerHTML = list.map(function (p) {
      var cnt;
      if (p.end < TODAY) cnt = '已過';
      else if (p.start <= TODAY) cnt = '<b>放假中</b>';
      else cnt = '還有 <b>' + (p.start - TODAY) + '</b> 天';
      return '<li class="hitem' + (p.isLong ? '' : ' single') + (p.end < TODAY ? ' past' : '') + '">' +
        '<div class="hlen"><b>' + p.length + '</b><small>天</small></div>' +
        '<div><div class="htitle">' + esc(p.title) + (p.compensatory ? '<span class="tag">含補假</span>' : '') + '</div>' +
        '<div class="hdates">' + range(p.start, p.end) + '</div>' +
        (p.notes.length ? '<div class="hnote">' + p.notes.map(esc).join('；') + '</div>' : '') +
        '</div>' +
        '<div class="hcount">' + cnt + '<br><button class="btn ghost sm" data-jump="' + C.month(p.start) + '">看月曆</button></div></li>';
    }).join('');

    // 差一點就連起來
    var near = C.nearMisses(state.schedule, state.overrides, 2);
    $('nearList').innerHTML = near.length ? near.map(function (c) {
      var done = c.days.every(function (n) { return model.isLeave(n); });
      return '<li><div><div class="what">請 ' + c.cost + ' 天 → 連休 ' + c.length + ' 天' +
        (c.holidays.length ? '<span class="tag leave">' + esc(c.holidays.join('・')) + '</span>' : '') + '</div>' +
        '<div class="detail">請 ' + dayList(c.days) + '，休 ' + shortRange(c.start, c.end) + '</div></div>' +
        (done ? '<span class="tag leave">已排</span>' :
          '<button class="btn sm" data-add="' + c.days.join(',') + '">加入月曆</button>') + '</li>';
    }).join('') : '<li>依你目前的排班，沒有請 1～2 天就能接成連假的機會。</li>';
  }
  function chip(label, n, unit, hl) {
    return '<span class="ychip' + (hl ? ' hl' : '') + '">' + esc(label) + ' <b>' + n + '</b> ' + esc(unit) + '</span>';
  }
  function stat(n, label, hl) {
    return '<div class="stat' + (hl ? ' hl' : '') + '"><div class="num">' + n + '</div><div class="lbl">' + esc(label) + '</div></div>';
  }
  $('toHolidays').addEventListener('click', function () { $('holidays').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $('showSingles').addEventListener('change', function (e) { state.showSingles = e.target.checked; save(); renderOverview(); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-add]');
    if (a) {
      var ns = a.dataset.add.split(',').map(Number);
      var k = addLeave(ns);
      toast(k ? '已加入 ' + k + ' 天特休到月曆' : '這些日子已經是休假');
      return;
    }
    var j = e.target.closest('[data-jump]');
    if (j) {
      setTab('calendar');
      var m = $('m' + j.dataset.jump);
      if (m) m.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  /* ================= 月曆 ================= */
  function dayClass(n) {
    var cls = ['day'];
    var entries = C.govEntries(n);
    var why = model.reason[n];
    if (model.isLeave(n)) cls.push('leave');
    else if (model.isRest(n)) {
      if (why === 'gov') cls.push(entries.some(function (e) { return e.type === 'compensatory'; }) ? 'comp' : 'holiday');
      else if (why === 'weekend') cls.push('weekend');
      else if (why === 'custom-rest') cls.push('crest');
      else cls.push('srest');
    } else {
      cls.push('work');
      if (why === 'makeup') cls.push('makeup');
      if (why === 'custom-work') cls.push('cwork');
    }
    if (entries.some(function (e) { return e.type === 'observance'; })) cls.push('obs');
    if (n === TODAY) cls.push('today');
    return cls;
  }
  function dayLabel(n) {
    if (model.isLeave(n)) return '特休';
    var e = C.govEntries(n).filter(function (x) { return x.type !== 'observance'; })[0];
    if (e && model.isRest(n) && model.reason[n] === 'gov') return e.short;
    if (model.reason[n] === 'custom-rest') return '休';
    if (model.reason[n] === 'custom-work') return '班';
    if (model.reason[n] === 'makeup') return '補班';
    return '';
  }
  function describe(n) {
    var parts = [C.YEAR + '年' + C.md(n) + ' 星期' + WEEK[C.dow(n)]];
    C.govEntries(n).forEach(function (e) { parts.push(e.name); });
    if (model.isLeave(n)) parts.push('特休');
    else parts.push(model.isRest(n) ? '休息' : '上班');
    return parts.join('，');
  }

  function renderCalendar() {
    var wrap = $('months');
    wrap.className = 'months mode-' + state.calMode + (state.calMode === 'leave' ? ' pick-multi' : '');
    var inStreak = new Set();
    vacationBlocks().forEach(function (b) { for (var k = b.start; k <= b.end; k++) inStreak.add(k); });
    var html = '';
    for (var m = 1; m <= 12; m++) {
      var first = C.toN(C.YEAR + '-' + String(m).padStart(2, '0') + '-01');
      var last = m === 12 ? C.Y1 : C.toN(C.YEAR + '-' + String(m + 1).padStart(2, '0') + '-01') - 1;
      var work = 0, off = 0;
      for (var k = first; k <= last; k++) { if (model.isWork(k)) work++; else off++; }
      html += '<div class="month" id="m' + m + '"><h3>' + m + ' 月<small>上班 ' + work + '・休 ' + off + '</small></h3><div class="dgrid">';
      for (var w = 0; w < 7; w++) html += '<div class="wh">' + WEEK[w] + '</div>';
      for (var e = 0; e < C.dow(first); e++) html += '<span class="day empty" aria-hidden="true"></span>';
      for (var n = first; n <= last; n++) {
        var cls = dayClass(n);
        if (inStreak.has(n)) cls.push('instreak');
        if (inSel(n)) cls.push('sel');
        if (sel && (n === sel.a && sel.b === null)) cls.push('sel-anchor');
        var lbl = dayLabel(n);
        html += '<button type="button" class="' + cls.join(' ') + '" data-n="' + n + '" aria-label="' + esc(describe(n)) + '">' +
          C.dom(n) + (lbl ? '<span class="lbl">' + esc(lbl) + '</span>' : '') + '</button>';
      }
      html += '</div></div>';
    }
    wrap.innerHTML = html;

    document.querySelectorAll('[data-calmode]').forEach(function (b) {
      b.setAttribute('aria-checked', String(b.dataset.calmode === state.calMode));
    });

    var legend = [
      ['var(--holiday-bg)', '國定假日'], ['var(--comp-bg)', '補假'], ['var(--weekend-bg)', '週末／排休'],
      ['var(--leave)', '我的特休'], ['var(--makeup-bg)', '補班（2027 無）']
    ];
    if (Object.keys(state.overrides).length || state.calMode === 'shift') legend.push(['var(--custom-bg)', '自訂休息']);
    $('legend').innerHTML = legend.map(function (l) {
      return '<span><i style="background:' + l[0] + '"></i>' + l[1] + '</span>';
    }).join('');
  }

  /* ---------- 多日選取 ---------- */
  var sel = null;          // { a: 起點, b: 終點（null 表示只點了起點） }
  var drag = null;         // 滑鼠拖曳中的起點
  function multiOn() { return state.calMode === 'leave'; }
  function selRange() {
    if (!sel) return null;
    var b = sel.b === null ? sel.a : sel.b;
    return { start: Math.min(sel.a, b), end: Math.max(sel.a, b) };
  }
  function inSel(n) { var r = selRange(); return !!r && n >= r.start && n <= r.end; }
  function paintSel() {
    document.querySelectorAll('#months .day[data-n]').forEach(function (el) {
      var n = +el.dataset.n;
      el.classList.toggle('sel', inSel(n));
      el.classList.toggle('sel-anchor', !!sel && sel.b === null && n === sel.a);
    });
    renderSelBar();
  }
  function clearSel() { sel = null; paintSel(); }

  function dayInfoHtml(n) {
    var entries = C.govEntries(n).filter(function (e) { return !e.context; });
    var why = model.reason[n];
    var title = mdwy(n) + (entries.length ? '・' + entries.map(function (e) { return e.name; }).join('、') : '');
    var lines = [];
    entries.forEach(function (e) { if (e.note) lines.push(esc(e.note)); else if (e.type === 'observance') lines.push('紀念日，一般上班族不放假'); });
    var btns = '';
    if (model.isLeave(n)) {
      var s = model.streakAt(n);
      lines.push('你排的特休，在 ' + shortRange(s.start, s.end) + ' 連休 <b>' + s.length + '</b> 天之中');
      btns += '<button type="button" class="btn sm" data-sel="toggle">取消這天請假</button>';
    } else if (model.isRest(n)) {
      var s2 = model.streakAt(n);
      var kind = why === 'weekend' ? '週末' : why === 'schedule' ? '依你的排班休息' : why === 'custom-rest' ? '你自訂的休息日' : '放假';
      lines.push(kind + (s2.length > 1 ? '，在 ' + shortRange(s2.start, s2.end) + ' 連休 <b>' + s2.length + '</b> 天之中' : ''));
    } else {
      var t = model.streakAt(n, new Set([n]));
      lines.push((why === 'custom-work' ? '你自訂的上班日' : '上班日') + '。這天請假可以連休 <b>' + t.length + '</b> 天（' + shortRange(t.start, t.end) + '）');
      btns += '<button type="button" class="btn primary sm" data-sel="toggle">請這天假</button>';
    }
    btns += '<button type="button" class="btn sm" data-sel="extend">選取多天</button>' +
      '<button type="button" class="btn ghost sm" data-sel="detail">詳細</button>' +
      '<button type="button" class="icon-btn sm" data-sel="cancel" aria-label="取消選取">✕</button>';
    return '<div class="sel-text"><b>' + esc(title) + '</b><span class="sel-gain">' + lines.join('<br>') + '</span></div><div class="sel-actions">' + btns + '</div>';
  }

  function renderSelBar() {
    var bar = $('selBar');
    var r = selRange();
    var show = multiOn() && !!r && state.tab === 'calendar';
    bar.hidden = !show;
    document.body.classList.toggle('has-selbar', show);
    if (!show) return;
    if (sel.b === null) {
      if (sel.extending) {
        bar.innerHTML = '<div class="sel-text"><b>起點 ' + mdwy(sel.a) + '</b><span>再點結束的日期（可以跨月）</span></div>' +
          '<div class="sel-actions"><button type="button" class="btn ghost sm" data-sel="cancel">取消</button></div>';
        return;
      }
      bar.innerHTML = dayInfoHtml(sel.a);
      return;
    }
    var work = [], leave = [];
    for (var n = r.start; n <= r.end; n++) {
      if (model.isLeave(n)) leave.push(n);
      else if (model.isWork(n)) work.push(n);
    }
    var total = r.end - r.start + 1;
    var info = '<b>' + shortRange(r.start, r.end) + '</b>' +
      '<span>共 ' + total + ' 天，要請假的工作日 ' + work.length + ' 天' + (leave.length ? '、已請假 ' + leave.length + ' 天' : '') + '</span>';
    var btns = '';
    if (work.length) {
      var s = model.streakAt(work[0], new Set(work));
      var remain = state.quota - state.usedExtra - state.leave.length - work.length;
      info += '<span class="sel-gain">請 ' + work.length + ' 天 → 連休 <b>' + s.length + '</b> 天（' + shortRange(s.start, s.end) + '）・CP 值 ' + (s.length / work.length).toFixed(2) +
        (remain < 0 ? '<em class="over">，會超過特休 ' + (-remain) + ' 天</em>' : '') + '</span>';
      btns += '<button type="button" class="btn primary sm" data-sel="apply">請這 ' + work.length + ' 天假</button>';
    } else if (!leave.length) {
      info += '<span>這段日子本來就放假，不用請假。</span>';
    }
    if (leave.length) btns += '<button type="button" class="btn sm" data-sel="remove">取消這段的 ' + leave.length + ' 天請假</button>';
    btns += '<button type="button" class="btn ghost sm" data-sel="cancel">重選</button>';
    bar.innerHTML = '<div class="sel-text">' + info + '</div><div class="sel-actions">' + btns + '</div>';
  }
  $('selBar').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sel]');
    if (!b) return;
    var r = selRange();
    var act = b.dataset.sel;
    if (act === 'cancel' || !r) { clearSel(); return; }
    if (act === 'extend') { sel.extending = true; paintSel(); toast('請點結束的日期'); return; }
    if (act === 'detail') { openDay(sel.a); return; }
    if (act === 'toggle') {
      var n0 = sel.a, wasLeave = model.isLeave(n0);
      toggleLeave(n0);
      if (wasLeave) toast(C.md(n0) + ' 取消請假');
      else { var st0 = model.streakAt(n0); toast(C.md(n0) + ' 請假 → 連休 ' + st0.length + ' 天（' + shortRange(st0.start, st0.end) + '）'); }
      paintSel();
      return;
    }
    var days = [];
    for (var n = r.start; n <= r.end; n++) days.push(n);
    if (act === 'apply') {
      var set = new Set(state.leave), k = 0;
      days.forEach(function (n) { if (model.isWork(n) && C.inYear(n)) { set.add(C.toISO(n)); k++; } });
      state.leave = Array.from(set);
      sel = null; commit();
      var st = model.streakAt(r.start) || model.streakAt(r.end);
      toast('已請 ' + k + ' 天假' + (st ? '，連休 ' + st.length + ' 天（' + shortRange(st.start, st.end) + '）' : ''));
    } else if (act === 'remove') {
      var rm = new Set(days.map(C.toISO)), before = state.leave.length;
      state.leave = state.leave.filter(function (d) { return !rm.has(d); });
      sel = null; commit();
      toast('已取消 ' + (before - state.leave.length) + ' 天請假');
    }
  });

  function pickDay(n) {
    if (!C.inYear(n)) { openDay(n); return; }
    if (sel && sel.b === null && sel.extending) sel = { a: sel.a, b: n };
    else if (sel && sel.b === null && sel.a === n) sel = null;   // 再點同一天：取消選取
    else sel = { a: n, b: null };
    paintSel();
  }
  var lastPointer = '';
  document.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType; }, true);

  // 滑鼠：按住拖曳選取多日；或點起點、再點終點（Shift＋點擊也可以延伸）
  $('months').addEventListener('pointerdown', function (e) {
    if (!multiOn() || e.pointerType !== 'mouse' || e.button !== 0) return;
    var b = e.target.closest('.day[data-n]');
    if (!b) return;
    e.preventDefault();
    var n = +b.dataset.n;
    if (!C.inYear(n)) return;
    if (sel && ((sel.b === null && sel.extending) || e.shiftKey)) { sel = { a: sel.a, b: n }; paintSel(); return; }
    if (sel && sel.b === null && sel.a === n) { sel = null; paintSel(); return; }
    drag = n;
    sel = { a: n, b: null };
    paintSel();
  });
  $('months').addEventListener('pointerover', function (e) {
    if (drag === null) return;
    var b = e.target.closest('.day[data-n]');
    if (!b) return;
    var n = +b.dataset.n;
    if (n !== drag || sel.b !== null) { sel = { a: drag, b: n }; paintSel(); }
  });
  document.addEventListener('pointerup', function () { drag = null; });

  $('months').addEventListener('click', function (e) {
    var b = e.target.closest('.day[data-n]');
    if (!b) return;
    var n = +b.dataset.n;
    if (multiOn()) {
      // 滑鼠已由 pointer 事件處理；這裡處理觸控與鍵盤
      if (e.pointerType === 'mouse' || (e.detail > 0 && lastPointer === 'mouse')) return;
      pickDay(n);
      return;
    }
    if (state.calMode === 'shift') {
      cycleOverride(n);
      focusDay(n);
    } else openDay(n);
  });
  function focusDay(n) {
    var el = document.querySelector('.day[data-n="' + n + '"]');
    if (el) el.focus({ preventScroll: true });
  }
  function cycleOverride(n) {
    var iso = C.toISO(n);
    if (state.overrides[iso]) { delete state.overrides[iso]; toast(C.md(n) + ' 恢復原本排班'); }
    else if (model.isRest(n)) { state.overrides[iso] = 'work'; toast(C.md(n) + ' 改成上班'); }
    else { state.overrides[iso] = 'rest'; toast(C.md(n) + ' 改成休息'); }
    commit();
  }
  document.querySelectorAll('[data-calmode]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.calMode = b.dataset.calmode;
      sel = null; renderSelBar();
      save();
      renderCalendar();
      renderSim();
    });
  });

  /* 拼假模擬器狀態列 */
  function renderSim() {
    var blocks = vacationBlocks();
    var all = model.blocks(true).filter(function (b) { return b.start >= C.Y0 - 3; });
    var longest = all.reduce(function (a, b) { return !a || b.length > a.length ? b : a; }, null);
    var remain = state.quota - state.usedExtra - state.leave.length;
    var html = '<div class="sim-top">' +
      '<span class="kpi">已排特休 <b>' + state.leave.length + '</b> 天</span>' +
      '<span class="kpi">特休剩 <b>' + remain + '</b> 天</span>' +
      (longest ? '<span class="kpi">最長連休 <b>' + longest.length + '</b> 天（' + shortRange(longest.start, longest.end) + '）</span>' : '') +
      '<span class="kpi">排了 <b>' + blocks.length + '</b> 次假</span>' +
      (state.leave.length ? '<button class="btn sm" id="clearLeave">清除所有請假</button>' : '') +
      '</div>';

    if (state.calMode === 'shift') {
      html += '<p class="hint" style="margin:0">點日期可以在「上班 → 休息 → 恢復原樣」之間切換，適合輪班、排班或公司另外公告的調整。</p>';
    } else {
      html += '<p class="hint" style="margin:0">點日期可以看放假原因、一鍵請假；要一次請好幾天，點「選取多天」再點結束日，電腦也可以按住滑鼠拖曳。</p>';
      var sg = C.suggestions(model).slice(0, 5);
      html += sg.length ? '<div><div class="hint" style="margin:0 0 6px">再多請一點就能連起來：</div><div class="sugg">' + sg.map(function (s) {
        return '<button class="btn sm" data-add="' + s.days.join(',') + '">再請 ' + s.cost + ' 天（' + dayList(s.days) +
          '）→ 連休 <b>' + s.length + '</b> 天</button>';
      }).join('') + '</div></div>' : '<p class="hint" style="margin:0">目前沒有請 1～2 天就能接成 4 天以上連假的日子。</p>';
    }
    $('simBar').innerHTML = html;
    var cl = $('clearLeave');
    if (cl) cl.addEventListener('click', function () {
      ask('確定要清除月曆上全部 ' + state.leave.length + ' 天特休嗎？', '清除', function () { state.leave = []; commit(); toast('已清除'); });
    });
  }

  /* 日期詳情 */
  var dlg = $('dayDialog');
  function openDay(n) {
    $('dayTitle').textContent = C.YEAR + '/' + C.md(n) + '（' + WEEK[C.dow(n)] + '）';
    var rows = [];
    var entries = C.govEntries(n);
    entries.forEach(function (e) {
      var color = e.type === 'compensatory' ? 'var(--comp)' : e.type === 'observance' ? 'var(--obs)' : 'var(--holiday)';
      var kind = { holiday: '國定假日', compensatory: '補假', makeup: '補行上班', observance: '紀念日（不放假）' }[e.type];
      rows.push(row(color, '<b>' + esc(e.name) + '</b>・' + kind + (e.note ? '<div class="hint" style="margin:0">' + esc(e.note) + '</div>' : '')));
    });
    var why = model.reason[n];
    if (model.isLeave(n)) rows.push(row('var(--leave)', '<b>你排的特休</b>'));
    else if (model.isRest(n)) {
      if (why === 'weekend') rows.push(row('var(--weekend)', '週末，休息'));
      else if (why === 'schedule') rows.push(row('var(--weekend)', '依你的排班（' + esc(scheduleLabel(state.schedule)) + '）休息'));
      else if (why === 'custom-rest') rows.push(row('var(--custom)', '你自訂為休息日'));
      else if (why === 'gov' && !entries.length) rows.push(row('var(--holiday)', '放假'));
    } else {
      if (why === 'custom-work') rows.push(row('var(--custom)', '你自訂為上班日'));
      else if (why === 'makeup') rows.push(row('var(--makeup)', '補行上班'));
      else rows.push(row('var(--muted)', '上班日'));
    }

    if (model.isOff(n)) {
      var s = model.streakAt(n);
      if (s.length > 1) rows.push(row('var(--accent)', '這天在 <b>' + shortRange(s.start, s.end) + '</b> 連休 <b>' + s.length + '</b> 天之中'));
    } else {
      var t = model.streakAt(n, new Set([n]));
      rows.push(row('var(--accent)', '如果這天請假，可以連休 <b>' + t.length + '</b> 天（' + shortRange(t.start, t.end) + '）'));
    }
    var actions = '<div class="dactions">';
    if (model.isLeave(n)) actions += '<button type="button" class="btn" data-act="leave">取消請假</button>';
    else if (model.isWork(n)) actions += '<button type="button" class="btn primary" data-act="leave">這天請假</button>';
    if (state.overrides[C.toISO(n)]) actions += '<button type="button" class="btn" data-act="shift">恢復原本排班</button>';
    else actions += '<button type="button" class="btn" data-act="shift">' + (model.isRest(n) ? '改成上班日' : '改成休息日') + '</button>';
    actions += '</div>';
    $('dayBody').innerHTML = rows.join('') + actions;
    $('dayBody').querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.act === 'leave') toggleLeave(n); else cycleOverride(n);
        openDay(n);
      });
    });
    if (!dlg.open) {
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    }
  }
  function row(color, html) {
    return '<div class="drow"><span class="dot" style="background:' + color + '"></span><div>' + html + '</div></div>';
  }
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });

  /* ================= 請假配置器 ================= */
  var exclEl = $('exclMonths');
  exclEl.innerHTML = Array.from({ length: 12 }, function (_, i) {
    return '<button type="button" class="chip-toggle" data-m="' + (i + 1) + '" aria-pressed="false">' + (i + 1) + '月</button>';
  }).join('');
  exclEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-m]');
    if (!b) return;
    var m = +b.dataset.m;
    var arr = state.opt.excludeMonths;
    var i = arr.indexOf(m);
    if (i >= 0) arr.splice(i, 1); else arr.push(m);
    save(); renderPlanner();
  });
  $('optBudget').addEventListener('input', function (e) {
    state.opt.budget = clampInt(e.target.value, 0, 60);
    save(); renderPlanner(true);
  });
  document.querySelectorAll('[data-step]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.opt.budget = clampInt(state.opt.budget + (+b.dataset.step), 0, 60);
      save(); renderPlanner();
    });
  });
  document.querySelectorAll('input[name=optMode]').forEach(function (r) {
    r.addEventListener('change', function () { state.opt.mode = r.value; save(); renderPlanner(); });
  });
  $('mustAdd').addEventListener('click', function () {
    var v = $('mustInput').value;
    if (!v) { toast('請先選一個日期'); return; }
    var n = C.toN(v);
    if (!C.inYear(n)) { toast('請選 2027 年的日期'); return; }
    if (state.opt.mustDates.indexOf(v) < 0) state.opt.mustDates.push(v);
    state.opt.mustDates.sort();
    $('mustInput').value = '';
    save(); renderPlanner();
  });
  $('mustList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-rm]');
    if (!b) return;
    state.opt.mustDates = state.opt.mustDates.filter(function (d) { return d !== b.dataset.rm; });
    save(); renderPlanner();
  });
  function clampInt(v, a, b) { v = parseInt(v, 10); if (isNaN(v)) v = 0; return Math.max(a, Math.min(b, v)); }

  var lastOpt = null;
  function renderPlanner(fromInput) {
    if (!fromInput) $('optBudget').value = state.opt.budget;
    document.querySelectorAll('input[name=optMode]').forEach(function (r) { r.checked = r.value === state.opt.mode; });
    exclEl.querySelectorAll('[data-m]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.opt.excludeMonths.indexOf(+b.dataset.m) >= 0));
    });
    $('mustList').innerHTML = state.opt.mustDates.map(function (d) {
      var n = C.toN(d);
      var restNote = model.isRest(n) ? '（本來就放假）' : '';
      return '<span class="chip">' + mdwy(n) + restNote + '<button type="button" data-rm="' + d + '" aria-label="移除 ' + C.md(n) + '">✕</button></span>';
    }).join('');

    var r = lastOpt = C.optimize(state.schedule, state.overrides, state.opt);
    var out = '';
    if (r.over) {
      out += '<p class="notice warn">指定要休的日期有 ' + r.forcedCost + ' 天要請假，已超過 ' + r.budget + ' 天特休。</p>';
    }
    var mustNote = r.must.length ? '<p class="hint">已包含你指定要休的 ' + r.must.length + ' 天：' + dayList(r.must.map(C.toN)) + '</p>' : '';
    if (r.mode === 'spread') {
      $('optTitle').textContent = '建議方案：分散成小連假';
      if (!r.plan.length) out += '<p>在目前的條件下找不到划算的請法，試試增加特休天數或少避開幾個月份。</p>' + mustNote;
      else {
        out += '<div class="plan-summary"><p>用 <b>' + r.used + '</b> 天特休，換到 <b>' + r.plan.length + '</b> 次連假、共 <b>' + r.restTotal + '</b> 天假期' +
          (r.used < r.budget ? '（還剩 ' + (r.budget - r.used) + ' 天可以自由運用）' : '') + '</p>' +
          '<button class="btn primary" data-apply="plan">套用到月曆</button></div>' + mustNote;
        out += '<ul class="plan-list">' + r.plan.map(function (c) { return planItem(c); }).join('') + '</ul>';
      }
    } else {
      $('optTitle').textContent = '建議方案：集中排一次長假';
      if (!r.alternatives.length) out += '<p>在目前的條件下找不到可以排長假的時段。</p>' + mustNote;
      else {
        out += '<p class="plan-summary">最長可以連休 <b>' + r.alternatives[0].length + '</b> 天。以下是幾個不同時段的選擇：</p>' + mustNote;
        out += '<ul class="plan-list">' + r.alternatives.map(function (c, i) {
          return planItem(c, i, '<button class="btn sm" data-apply="alt" data-i="' + i + '">套用這個</button>');
        }).join('') + '</ul>';
      }
    }
    $('optResult').innerHTML = out;

    var top = r.ranked.slice(0, 15);
    $('rankTable').innerHTML = top.length ?
      '<thead><tr><th>#</th><th>連休期間</th><th>連休</th><th>請假</th><th>CP 值</th><th>請哪幾天</th><th></th></tr></thead><tbody>' +
      top.map(function (c, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + shortRange(c.start, c.end) + (c.holidays.length ? ' <span class="tag leave">' + esc(c.holidays.join('・')) + '</span>' : '') +
          '</td><td>' + c.length + ' 天</td><td>' + c.cost + ' 天</td><td class="cp">' + c.cp.toFixed(2) +
          '</td><td class="days">' + dayList(c.days) + '</td><td><button class="btn sm" data-add="' + c.days.join(',') + '">加入</button></td></tr>';
      }).join('') + '</tbody>' : '<tbody><tr><td>沒有符合條件的選項。</td></tr></tbody>';
  }
  function planItem(c, i, extra) {
    return '<li class="plan"><div class="big"><b>' + c.length + ' 天</b><small>請 ' + c.cost + ' 天</small></div>' +
      '<div><div class="t">' + range(c.start, c.end) + (c.holidays.length ? ' <span class="tag leave">' + esc(c.holidays.join('・')) + '</span>' : '') + '</div>' +
      '<div class="d">請假：' + dayList(c.days) + '・CP 值 ' + c.cp.toFixed(2) + '</div>' + (extra || '') + '</div></li>';
  }
  $('optResult').addEventListener('click', function (e) {
    var b = e.target.closest('[data-apply]');
    if (!b || !lastOpt) return;
    var days = lastOpt.must.map(C.toN);
    if (b.dataset.apply === 'plan') lastOpt.plan.forEach(function (c) { days = days.concat(c.days); });
    else days = days.concat(lastOpt.alternatives[+b.dataset.i].days);
    if (state.leave.length) ask('要用這個方案取代月曆上原本排的 ' + state.leave.length + ' 天特休嗎？', '取代', function () { applyDays(days); });
    else applyDays(days);
  });
  function applyDays(days) {
    state.leave = days.map(C.toISO);
    commit();
    toast('已套用 ' + state.leave.length + ' 天特休，到月曆看看吧');
    setTab('calendar');
    state.calMode = 'leave'; save(); renderCalendar(); renderSim();
    var first = Math.min.apply(null, days);
    var m = $('m' + C.month(first));
    if (m) m.scrollIntoView({ block: 'start' });
  }

  /* ================= 特休餘額 ================= */
  $('quota').addEventListener('input', function (e) { state.quota = clampInt(e.target.value, 0, 60); save(); renderBalance(true); renderSim(); });
  $('usedExtra').addEventListener('input', function (e) { state.usedExtra = clampInt(e.target.value, 0, 60); save(); renderBalance(true); renderSim(); });
  function renderBalance(fromInput) {
    if (!fromInput) { $('quota').value = state.quota; $('usedExtra').value = state.usedExtra; }
    var q = state.quota, u = state.usedExtra, p = state.leave.length;
    var remain = q - u - p;
    var tot = Math.max(q, u + p) || 1;
    var html = '<div class="bal"><div class="bal-bar" role="img" aria-label="特休使用狀況">' +
      '<i class="u" style="width:' + (u / tot * 100) + '%"></i><i class="p" style="width:' + (p / tot * 100) + '%"></i></div>' +
      '<div class="bal-nums"><span>已用 <b>' + u + '</b></span><span>月曆上已排 <b>' + p + '</b></span><span>剩下 <b>' + remain + '</b> 天</span></div>';
    var daysLeft = C.Y1 - Math.max(TODAY, C.Y0 - 1);
    if (remain < 0) html += '<p class="notice warn">排的假比特休多了 ' + (-remain) + ' 天，記得調整或確認公司是否能預支。</p>';
    else if (remain === 0) html += '<p class="notice ok">特休全部排好了！</p>';
    else html += '<p class="notice">還有 <b>' + remain + '</b> 天特休沒排' + (TODAY <= C.Y1 ? '，距離 2027 年底還有 ' + daysLeft + ' 天' : '') +
      '。特休沒休完，依法可以遞延到下一年度或折算工資，請跟公司確認。</p>';
    var vb = vacationBlocks();
    if (vb.length) {
      html += '<h3 class="mini-title">我排的休假</h3><ul class="plan-list">' + vb.map(function (b) {
        return '<li class="plan"><div class="big"><b>' + b.length + ' 天</b><small>請 ' + b.leaveDays.length + ' 天</small></div><div>' +
          '<div class="t">' + range(b.start, b.end) + '</div><div class="d">請假：' + dayList(b.leaveDays) + '</div>' +
          '<button class="btn ghost sm" data-unleave="' + b.leaveDays.join(',') + '">移除這次請假</button></div></li>';
      }).join('') + '</ul>';
    }
    html += '</div>';
    $('balance').innerHTML = html;
  }
  $('balance').addEventListener('click', function (e) {
    var b = e.target.closest('[data-unleave]');
    if (!b) return;
    var rm = new Set(b.dataset.unleave.split(',').map(function (n) { return C.toISO(+n); }));
    state.leave = state.leave.filter(function (d) { return !rm.has(d); });
    commit();
    toast('已移除');
  });

  /* ================= 工作天計算 ================= */
  (function initWd() {
    var s = C.inYear(TODAY) ? C.toISO(TODAY) : '2027-01-04';
    $('wdStart').value = s;
  })();
  ['wdA', 'wdB', 'wdStart', 'wdN', 'wdUseLeave'].forEach(function (id) {
    $(id).addEventListener('input', renderWorkdays);
    $(id).addEventListener('change', renderWorkdays);
  });
  function renderWorkdays() {
    var m = $('wdUseLeave').checked ? model : new C.Model(state.schedule, state.overrides, []);
    var a = $('wdA').value, b = $('wdB').value;
    if (a && b) {
      var na = C.toN(a), nb = C.toN(b);
      if (na > nb) { var t = na; na = nb; nb = t; }
      var w = C.workdaysBetween(m, na, nb);
      $('wdBetween').innerHTML = range(na, nb) + '<br>共 ' + (nb - na + 1) + ' 天，其中工作天 <b>' + w + '</b> 天';
    } else $('wdBetween').textContent = '';
    var s = $('wdStart').value, n = clampInt($('wdN').value, 1, 250);
    if (s) {
      var res = C.addWorkdays(m, C.toN(s), n);
      var warn = res > C.Y1 + 21 ? '<br><small class="hint">超出 2027 年範圍，之後的日子只以週休二日估算，未計入 2028 年假日。</small>' : '';
      $('wdAfter').innerHTML = mdwy(C.toN(s)) + ' 起算（不含當天），第 ' + n + ' 個工作天是<br><b>' + (res > C.Y1 ? new Date(res * 864e5).getUTCFullYear() + '/' : '') + C.md(res) + '（' + WEEK[C.dow(res)] + '）</b>' + warn;
    }
  }

  /* ================= ICS 匯出 ================= */
  $('icsBtn').addEventListener('click', function () {
    if (EMBED) { $('icsEmbedNote').hidden = false; return; }
    var inclLeave = $('icsLeave').checked;
    var ranges = inclLeave ? vacationBlocks().map(function (b) {
      return C.toRanges(b.leaveDays).map(function (r) {
        return { start: r.start, end: r.end, desc: '連休 ' + shortRange(b.start, b.end) + '，共 ' + b.length + ' 天' };
      });
    }).reduce(function (a, b) { return a.concat(b); }, []) : [];
    if (!$('icsHolidays').checked && !ranges.length) { toast('沒有可以匯出的內容'); return; }
    var ics = C.buildICS({ holidays: $('icsHolidays').checked, observances: $('icsObs').checked, leaveRanges: ranges });
    download(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'taiwan-2027-calendar.ics');
    toast('已下載 .ics 檔');
  });
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* ================= 分享連結 ================= */
  function encodePlan() {
    var o = { v: 1, l: state.leave.map(function (d) { return C.toN(d) - C.Y0; }) };
    if (state.schedule.mode !== 'standard') o.s = state.schedule;
    if (Object.keys(state.overrides).length) o.o = state.overrides;
    var json = JSON.stringify(o);
    return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodePlan(str) {
    try {
      var b = str.replace(/-/g, '+').replace(/_/g, '/');
      var o = JSON.parse(atob(b));
      if (!o || o.v !== 1 || !Array.isArray(o.l)) return null;
      var leave = o.l.filter(function (x) { return Number.isInteger(x) && x >= 0 && x <= 365; })
        .map(function (x) { return C.toISO(C.Y0 + x); });
      var ov = {};
      if (o.o && typeof o.o === 'object') Object.keys(o.o).forEach(function (k) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (o.o[k] === 'rest' || o.o[k] === 'work')) ov[k] = o.o[k];
      });
      return { leave: leave, schedule: o.s ? C.normalizeSchedule(o.s) : null, overrides: ov };
    } catch (e) { return null; }
  }
  function shareUrl() {
    return (PUBLIC_URL || location.href.split('#')[0]) + '#plan=' + encodePlan();
  }
  function renderShareLink() { $('shareLink').value = shareUrl(); }
  $('copyLink').addEventListener('click', function () {
    var v = shareUrl();
    (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject())
      .then(function () { toast('已複製分享連結'); })
      .catch(function () { $('shareLink').select(); toast('請長按或按 Ctrl+C 複製'); });
  });

  function handleIncoming() {
    var m = location.hash.match(/plan=([A-Za-z0-9_-]+)/);
    if (!m) return;
    var p = decodePlan(m[1]);
    if (!p) return;
    var tmp = new C.Model(p.schedule || state.schedule, p.overrides, p.leave);
    var blocks = tmp.blocks(true).filter(function (b) { return b.leaveDays.length; });
    var longest = blocks.reduce(function (a, b) { return Math.max(a, b.length); }, 0);
    var el = $('shareBanner');
    el.hidden = false;
    el.innerHTML = '<div class="grow">有人分享了 2027 休假計畫給你：請 <b>' + tmp.leave.size + '</b> 天特休，排了 ' + blocks.length + ' 次假' +
      (longest ? '，最長連休 <b>' + longest + '</b> 天' : '') + '。' +
      (blocks.length ? '<div class="hint" style="margin:4px 0 0">' + blocks.map(function (b) { return shortRange(b.start, b.end) + '（' + b.length + ' 天）'; }).join('、') + '</div>' : '') +
      '</div><button class="btn primary" id="shApply">用這份取代我的</button><button class="btn" id="shMerge">合併到我的月曆</button><button class="btn ghost" id="shIgnore">忽略</button>';
    function clear() { el.hidden = true; history.replaceState(null, '', location.href.split('#')[0]); }
    $('shApply').onclick = function () {
      state.leave = p.leave;
      if (p.schedule) state.schedule = p.schedule;
      state.overrides = p.overrides;
      clear(); commit(); setTab('calendar'); toast('已套用分享的計畫');
    };
    $('shMerge').onclick = function () {
      state.leave = Array.from(new Set(state.leave.concat(p.leave)));
      clear(); commit(); setTab('calendar'); toast('已合併，深綠色是特休');
    };
    $('shIgnore').onclick = clear;
  }

  /* ================= 分享圖片 ================= */
  $('shareName').value = state.shareName || '';
  $('shareName').addEventListener('input', function (e) { state.shareName = e.target.value; save(); });
  var lastBlob = null;
  $('imgBtn').addEventListener('click', function () {
    drawShare($('shareCanvas'));
    try { $('shareImg').src = $('shareCanvas').toDataURL('image/png'); $('shareImg').hidden = false; $('shareCanvas').hidden = true; } catch (e) { /* 忽略 */ }
    $('imgTip').hidden = false;
    if (EMBED) return;
    $('shareCanvas').toBlob(function (b) {
      lastBlob = b;
      $('imgDownload').hidden = false;
      var file = b && new File([b], 'my-2027-holidays.png', { type: 'image/png' });
      $('imgShare').hidden = !(file && navigator.canShare && navigator.canShare({ files: [file] }));
    }, 'image/png');
  });
  $('imgDownload').addEventListener('click', function () { if (lastBlob) download(lastBlob, 'my-2027-holidays.png'); });
  $('imgShare').addEventListener('click', function () {
    if (!lastBlob) return;
    var file = new File([lastBlob], 'my-2027-holidays.png', { type: 'image/png' });
    navigator.share({ files: [file], title: '我的 2027 休假計畫' }).catch(function () {});
  });

  function drawShare(cv) {
    var x = cv.getContext('2d');
    var W = cv.width, H = cv.height;
    var F = '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
    var P = { bg: '#faf3ea', card: '#ffffff', ink: '#1f1a14', mute: '#7a6f62', acc: '#c2410c', hol: '#fbd0d0', comp: '#ffd9b5', wk: '#efe4d6', leave: '#0f766e', work: '#ffffff', line: '#e6dccd' };
    x.fillStyle = P.bg; x.fillRect(0, 0, W, H);
    x.fillStyle = P.acc; x.fillRect(0, 0, W, 16);

    var name = (state.shareName || '').trim();
    x.fillStyle = P.mute; x.font = '600 34px ' + F;
    x.fillText(name ? name + ' 的' : '我的', 72, 104);
    x.fillStyle = P.ink; x.font = '800 76px ' + F;
    x.fillText('2027 休假計畫', 72, 190);

    var st = C.stats(model);
    var vb = vacationBlocks();
    var longest = model.blocks(true).filter(function (b) { return C.inYear(b.start) || C.inYear(b.end); })
      .reduce(function (a, b) { return Math.max(a, b.length); }, 0);
    var kpis = [[state.leave.length, '請特休'], [st.off, '全年休假'], [longest, '最長連休']];
    kpis.forEach(function (k, i) {
      var cx = 72 + i * 322;
      roundRect(x, cx, 236, 294, 150, 24, P.card);
      x.fillStyle = i === 2 ? P.leave : P.acc; x.font = '800 72px ' + F;
      x.fillText(String(k[0]), cx + 28, 320);
      x.fillStyle = P.mute; x.font = '500 30px ' + F;
      x.fillText(k[1] + '（天）', cx + 28, 362);
    });

    var items = vb.length ? vb.map(function (b) {
      return { t: shortRange(b.start, b.end), s: '連休 ' + b.length + ' 天', sub: '請 ' + b.leaveDays.length + ' 天' };
    }) : PERIODS.filter(function (p) { return p.isLong; }).map(function (p) {
      return { t: shortRange(p.start, p.end), s: p.title, sub: p.length + ' 天' };
    });
    x.fillStyle = P.ink; x.font = '700 36px ' + F;
    x.fillText(vb.length ? '我的連假' : '2027 連假', 72, 448);
    var shown = items.slice(0, 5);
    shown.forEach(function (it, i) {
      var y = 474 + i * 74;
      roundRect(x, 72, y, W - 144, 62, 16, P.card);
      x.fillStyle = P.ink; x.font = '700 32px ' + F; x.fillText(it.t, 100, y + 42);
      x.fillStyle = P.leave; x.font = '700 30px ' + F;
      var sw = x.measureText(it.s).width;
      x.fillText(it.s, W - 100 - sw - 130, y + 42);
      x.fillStyle = P.mute; x.font = '500 28px ' + F;
      x.fillText(it.sub, W - 100 - 110, y + 42);
    });
    if (items.length > 5) { x.fillStyle = P.mute; x.font = '500 26px ' + F; x.fillText('…還有 ' + (items.length - 5) + ' 次', 72, 474 + 5 * 74 + 22); }

    // 全年迷你月曆（填滿清單下方的空間）
    var listEnd = 474 + Math.max(1, shown.length) * 74 + (items.length > 5 ? 40 : 0);
    var ly = H - 40;
    var top = listEnd + 30;
    var rowH = (ly - 50 - top) / 3;
    var cw = (W - 144 - 3 * 28) / 4;
    var gap = 4;
    var cell = (cw - 6 * gap) / 7;
    var cellH = Math.min(cell, (rowH - 42) / 6 - gap);
    for (var m = 1; m <= 12; m++) {
      var col = (m - 1) % 4, rw = Math.floor((m - 1) / 4);
      var ox = 72 + col * (cw + 28), oy = top + rw * rowH;
      x.fillStyle = P.mute; x.font = '600 24px ' + F; x.fillText(m + '月', ox, oy + 22);
      var first = C.toN(C.YEAR + '-' + String(m).padStart(2, '0') + '-01');
      var off = C.dow(first);
      for (var n = first; n <= C.Y1 && C.month(n) === m; n++) {
        var idx = off + (n - first);
        var cx2 = ox + (idx % 7) * (cell + gap);
        var cy2 = oy + 36 + Math.floor(idx / 7) * (cellH + gap);
        var c = P.work;
        if (model.isLeave(n)) c = P.leave;
        else if (model.isRest(n)) c = model.reason[n] === 'gov' ? (C.govEntries(n).some(function (e) { return e.type === 'compensatory'; }) ? P.comp : P.hol) : P.wk;
        roundRect(x, cx2, cy2, cell, cellH, 4, c);
      }
    }
    // 圖例
    [[P.hol, '國定假日'], [P.comp, '補假'], [P.wk, '週末'], [P.leave, '特休']].forEach(function (l, i) {
      var lx = 72 + i * 190;
      x.fillStyle = l[0]; x.fillRect(lx, ly - 22, 26, 26);
      x.strokeStyle = P.line; x.strokeRect(lx, ly - 22, 26, 26);
      x.fillStyle = P.mute; x.font = '500 24px ' + F; x.fillText(l[1], lx + 36, ly);
    });
    x.fillStyle = P.mute; x.font = '500 22px ' + F;
    var foot = '2027 台灣行事曆';
    x.fillText(foot, W - 72 - x.measureText(foot).width, ly);
  }
  function roundRect(x, l, t, w, h, r, fill) {
    x.beginPath();
    x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r);
    x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
    x.fillStyle = fill; x.fill();
  }

  /* ================= 排班設定 ================= */
  var rdEl = $('restDays');
  rdEl.innerHTML = [1, 2, 3, 4, 5, 6, 0].map(function (d) {
    return '<button type="button" class="chip-toggle" data-d="' + d + '" aria-pressed="false">週' + WEEK[d] + '</button>';
  }).join('');
  rdEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-d]');
    if (!b) return;
    var d = +b.dataset.d, arr = state.schedule.restDays.slice();
    var i = arr.indexOf(d);
    if (i >= 0) arr.splice(i, 1); else arr.push(d);
    state.schedule.restDays = arr;
    commit();
  });
  document.querySelectorAll('input[name=schMode]').forEach(function (r) {
    r.addEventListener('change', function () { state.schedule.mode = r.value; commit(); });
  });
  $('cyclePreset').addEventListener('change', function (e) {
    if (e.target.value === 'custom') { $('cycleCustom').hidden = false; $('cycleCustom').focus(); return; }
    state.schedule.cycle = e.target.value; commit();
  });
  $('cycleCustom').addEventListener('input', function (e) {
    var v = e.target.value.toUpperCase().replace(/[^WR]/g, '');
    if (v.length >= 2 && v.indexOf('W') >= 0) { state.schedule.cycle = v; rebuild(); save(); renderAll(true); }
  });
  $('cycleStart').addEventListener('change', function (e) { if (e.target.value) { state.schedule.cycleStart = e.target.value; commit(); } });
  $('followHolidays').addEventListener('change', function (e) { state.schedule.followHolidays = e.target.checked; commit(); });
  $('clearOverrides').addEventListener('click', function () {
    var k = Object.keys(state.overrides).length;
    if (!k) { toast('目前沒有排班調整'); return; }
    ask('要清除 ' + k + ' 筆排班調整嗎？', '清除', function () { state.overrides = {}; commit(); toast('已清除'); });
  });
  $('resetAll').addEventListener('click', function () {
    ask('要清除所有設定和請假計畫，回到預設狀態嗎？', '全部重設', function () {
      var tab = state.tab;
      state = defaults(); state.tab = tab;
      commit(); toast('已重設');
    });
  });

  function renderSettings(keepCustom) {
    var s = state.schedule;
    document.querySelectorAll('input[name=schMode]').forEach(function (r) { r.checked = r.value === s.mode; });
    $('weeklyBox').hidden = s.mode !== 'weekly';
    $('cycleBox').hidden = s.mode !== 'cycle';
    $('followBox').hidden = s.mode === 'standard';
    $('followHolidays').checked = s.followHolidays;
    rdEl.querySelectorAll('[data-d]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(s.restDays.indexOf(+b.dataset.d) >= 0));
    });
    var presets = Array.from($('cyclePreset').options).map(function (o) { return o.value; });
    if (!keepCustom) {
      if (presets.indexOf(s.cycle) >= 0) { $('cyclePreset').value = s.cycle; $('cycleCustom').hidden = true; }
      else { $('cyclePreset').value = 'custom'; $('cycleCustom').hidden = false; $('cycleCustom').value = s.cycle; }
    }
    $('cycleStart').value = s.cycleStart;
    var cs = C.toN(s.cycleStart);
    var pv = '';
    for (var i = 0; i < 14; i++) {
      var r = s.cycle.charAt(i % s.cycle.length) === 'R';
      pv += '<span class="' + (r ? 'r' : '') + '" title="' + C.md(cs + i) + '">' + (r ? '休' : '班') + '</span>';
    }
    $('cyclePreview').innerHTML = '<span style="width:auto;padding:0 6px">' + C.md(cs) + ' 起</span>' + pv;

    var banner = $('scheduleBanner');
    var ovc = Object.keys(state.overrides).length;
    if (s.mode !== 'standard' || ovc) {
      banner.hidden = false;
      banner.innerHTML = '<span class="grow">目前依你的排班計算：<b>' + esc(scheduleLabel(s)) + '</b>' +
        (s.mode !== 'standard' ? (s.followHolidays ? '，國定假日放假' : '，國定假日照常上班') : '') +
        (ovc ? '，另有 ' + ovc + ' 天自訂調整' : '') + '。</span><button class="btn sm" data-goto="settings">修改</button>';
    } else banner.hidden = true;
  }

  /* ================= 外觀（白天／夜晚／自動） ================= */
  var THEME_KEY = 'tw2027-theme';
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function currentTheme() {
    try { var t = localStorage.getItem(THEME_KEY); if (t === 'light' || t === 'dark') return t; } catch (e) { /* 忽略 */ }
    return 'auto';
  }
  function applyTheme(t) {
    var root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t);
    else if (!EMBED) root.removeAttribute('data-theme');
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.setAttribute('aria-checked', String(b.dataset.themeSet === t));
    });
    var dark = t === 'dark' || (t === 'auto' && (root.getAttribute('data-theme') === 'dark' || (!root.hasAttribute('data-theme') && darkMQ && darkMQ.matches)));
    if (themeMeta) themeMeta.setAttribute('content', dark ? '#201c17' : '#c2410c');
  }
  var embedTheme = EMBED ? document.documentElement.getAttribute('data-theme') : null;
  document.querySelectorAll('[data-theme-set]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = b.dataset.themeSet;
      try { if (t === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); } catch (e) { /* 忽略 */ }
      if (t === 'auto' && EMBED) {
        if (embedTheme) document.documentElement.setAttribute('data-theme', embedTheme);
        else document.documentElement.removeAttribute('data-theme');
      }
      applyTheme(t);
      toast({ light: '已切換為白天模式', dark: '已切換為夜晚模式', auto: '外觀跟隨系統設定' }[t]);
    });
  });
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', function () { applyTheme(currentTheme()); });
  applyTheme(currentTheme());

  /* ================= 全部重繪 ================= */
  function renderAll(keepCustom) {
    renderHeader();
    renderOverview();
    renderCalendar();
    renderSim();
    renderSelBar();
    renderPlanner();
    renderBalance();
    renderWorkdays();
    renderSettings(keepCustom);
    renderShareLink();
  }

  document.querySelectorAll('.public-link').forEach(function (a) { a.href = PUBLIC_URL || location.href.split('#')[0]; });
  if (EMBED && PUBLIC_URL) {
    $('embedFoot').hidden = false;
  }

  /* 提供給 extras.js（雲端存檔、許願）使用的介面 */
  window.TWApp = {
    EMBED: EMBED, PUBLIC_URL: PUBLIC_URL,
    getData: function () {
      var d = {};
      DATA_KEYS.forEach(function (k) { d[k] = JSON.parse(JSON.stringify(state[k])); });
      return d;
    },
    setData: function (d) {
      var base = defaults();
      DATA_KEYS.forEach(function (k) { state[k] = d && d[k] !== undefined ? d[k] : base[k]; });
      state.schedule = C.normalizeSchedule(state.schedule);
      state.opt = Object.assign(base.opt, state.opt || {});
      commit();
    },
    hasPersonalData: function () {
      return state.leave.length > 0 || Object.keys(state.overrides).length > 0 || state.schedule.mode !== 'standard';
    },
    summary: function (d) {
      d = d || state;
      return '特休 ' + (d.leave || []).length + ' 天' + (d.schedule && d.schedule.mode !== 'standard' ? '、' + scheduleLabel(C.normalizeSchedule(d.schedule)) : '');
    },
    onSave: function (fn) { saveListeners.push(fn); },
    ask: ask, toast: toast, setTab: setTab
  };

  renderAll();
  setTab(state.tab && $('tab-' + state.tab) ? state.tab : 'calendar');
  handleIncoming();
  window.addEventListener('hashchange', handleIncoming);
})();
