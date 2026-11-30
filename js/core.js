/*
 * 行事曆計算核心：日期工具、排班模型、連假計算、請假配置器、工作天計算、ICS 產生。
 * 不依賴 DOM，可在瀏覽器與 Node（測試）中使用。
 */
(function (root) {
  'use strict';

  var DATA = root.TW2027_DATA ||
    (typeof require !== 'undefined' ? require('./data.js') : null);

  var DAY_MS = 86400000;
  var WEEK = '日一二三四五六';

  /* ---------- 日期工具（以 UTC 日序號運算，避免時區問題） ---------- */
  function toN(iso) {
    var p = iso.split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS);
  }
  function toISO(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }
  function dow(n) { return new Date(n * DAY_MS).getUTCDay(); }
  function month(n) { return new Date(n * DAY_MS).getUTCMonth() + 1; }
  function dom(n) { return new Date(n * DAY_MS).getUTCDate(); }
  function md(n) { return month(n) + '/' + dom(n); }
  function mdw(n) { return md(n) + '（' + WEEK[dow(n)] + '）'; }
  function todayN(now) {
    var d = now || new Date();
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
  }

  var YEAR = DATA.year;
  var Y0 = toN(YEAR + '-01-01');
  var Y1 = toN(YEAR + '-12-31');
  // 計算連假長度時，前後各多看幾天（處理跨年連假）
  var C0 = Y0 - 21;
  var C1 = Y1 + 21;

  var GOV = {}; // iso -> [entries]
  DATA.days.forEach(function (d) { (GOV[d.date] = GOV[d.date] || []).push(d); });

  function govEntries(n) { return GOV[toISO(n)] || []; }
  function govOff(n) {
    return govEntries(n).some(function (e) { return e.type === 'holiday' || e.type === 'compensatory'; });
  }
  function govMakeup(n) {
    return govEntries(n).some(function (e) { return e.type === 'makeup'; });
  }
  function inYear(n) { return n >= Y0 && n <= Y1; }

  /* ---------- 排班設定 ---------- */
  var DEFAULT_SCHEDULE = {
    mode: 'standard',      // standard 週休二日 | weekly 自訂每週休息日 | cycle 輪班循環
    restDays: [0, 6],      // weekly 模式：每週休息的星期（0=日）
    cycle: 'WWWWRR',       // cycle 模式：W=上班 R=休息
    cycleStart: YEAR + '-01-01',
    followHolidays: true   // 是否跟著國定假日／補假放假
  };

  function normalizeSchedule(s) {
    s = s || {};
    var out = {};
    for (var k in DEFAULT_SCHEDULE) out[k] = s[k] !== undefined ? s[k] : DEFAULT_SCHEDULE[k];
    out.cycle = String(out.cycle || 'WWWWRR').toUpperCase().replace(/[^WR]/g, '') || 'WWWWRR';
    if (!Array.isArray(out.restDays)) out.restDays = [0, 6];
    return out;
  }

  /* 官方（週休二日 + 國定假日）是否休息 */
  function officialRest(n) {
    if (govMakeup(n)) return false;
    var w = dow(n);
    return w === 0 || w === 6 || govOff(n);
  }

  /*
   * 建立個人模型。
   * schedule: 排班設定；overrides: {iso: 'rest'|'work'}；leave: iterable of iso
   */
  function Model(schedule, overrides, leave) {
    this.schedule = normalizeSchedule(schedule);
    this.overrides = overrides || {};
    this.leave = new Set(leave || []);
    var s = this.schedule;
    var cs = toN(s.cycleStart || (YEAR + '-01-01'));
    var len = s.cycle.length;
    this.base = {};
    this.reason = {};
    for (var n = C0; n <= C1; n++) {
      var rest, why;
      if (s.mode === 'standard') {
        rest = officialRest(n);
        why = govOff(n) ? 'gov' : (rest ? 'weekend' : (govMakeup(n) ? 'makeup' : ''));
      } else {
        var schedRest;
        if (s.mode === 'weekly') schedRest = s.restDays.indexOf(dow(n)) >= 0;
        else schedRest = s.cycle.charAt((((n - cs) % len) + len) % len) === 'R';
        rest = schedRest;
        why = schedRest ? 'schedule' : '';
        if (s.followHolidays) {
          if (govOff(n)) { rest = true; why = 'gov'; }
          else if (govMakeup(n) && s.mode === 'weekly') { rest = false; why = 'makeup'; }
        }
      }
      var o = this.overrides[toISO(n)];
      if (o === 'rest') { rest = true; why = 'custom-rest'; }
      else if (o === 'work') { rest = false; why = 'custom-work'; }
      this.base[n] = rest;
      this.reason[n] = why;
    }
    // 只保留有效的請假日（必須是工作日、且在年度內）
    var self = this;
    this.leave.forEach(function (iso) {
      var k = toN(iso);
      if (!inYear(k) || self.base[k]) self.leave.delete(iso);
    });
  }
  Model.prototype.isRest = function (n) {
    if (n < C0 || n > C1) return officialRest(n);
    return this.base[n];
  };
  Model.prototype.isLeave = function (n) { return this.leave.has(toISO(n)); };
  Model.prototype.isOff = function (n) { return this.isRest(n) || this.isLeave(n); };
  Model.prototype.isWork = function (n) { return !this.isOff(n); };

  /* 包含 n 的連續休息區間 */
  Model.prototype.streakAt = function (n, extraOff) {
    var self = this;
    function off(k) { return self.isOff(k) || (extraOff && extraOff.has(k)); }
    if (!off(n)) return null;
    var a = n, b = n;
    while (off(a - 1) && a - 1 >= C0) a--;
    while (off(b + 1) && b + 1 <= C1) b++;
    return { start: a, end: b, length: b - a + 1 };
  };

  /* 所有連續休息區間（落在年度內或與年度重疊） */
  Model.prototype.blocks = function (useLeave) {
    var res = [];
    var cur = null;
    for (var n = C0; n <= C1; n++) {
      var off = useLeave === false ? this.isRest(n) : this.isOff(n);
      if (off) {
        if (!cur) cur = { start: n, end: n };
        else cur.end = n;
      } else if (cur) { res.push(cur); cur = null; }
    }
    if (cur) res.push(cur);
    var self = this;
    return res.filter(function (b) { return b.end >= Y0 && b.start <= Y1; }).map(function (b) {
      b.length = b.end - b.start + 1;
      var leaveDays = [];
      for (var k = b.start; k <= b.end; k++) if (self.isLeave(k)) leaveDays.push(k);
      b.leaveDays = leaveDays;
      return b;
    });
  };

  /* ---------- 官方連假清單 ---------- */
  function officialHolidayPeriods() {
    var m = new Model({ mode: 'standard' });
    return m.blocks(false).filter(function (b) {
      for (var k = b.start; k <= b.end; k++) if (inYear(k) && govOff(k)) return true;
      return false;
    }).map(function (b) {
      var names = [], notes = [], comp = false;
      for (var k = b.start; k <= b.end; k++) {
        govEntries(k).forEach(function (e) {
          if (e.type === 'observance') return;
          if (e.type === 'compensatory') { comp = true; if (e.note) notes.push(e.note); }
          var base = e.name.replace(/補假$/, '').replace(/（.*?）/g, '');
          if (e.context) return;
          if (names.indexOf(base) < 0) names.push(base);
        });
      }
      return {
        start: b.start, end: b.end, length: b.length,
        title: titleFor(names, b.length, b.start), names: names,
        compensatory: comp, notes: notes,
        isLong: b.length >= 3
      };
    });
  }
  function titleFor(names, len, start) {
    var t = baseTitle(names);
    if (t === '元旦' && month(start) === 12) t = '跨年';
    return len >= 3 && !/連假$/.test(t) ? t + '連假' : t;
  }
  function baseTitle(names) {
    if (names.indexOf('春節') >= 0) return '春節連假';
    if (names.indexOf('兒童節') >= 0 && names.some(function (n) { return n.indexOf('清明') >= 0 || n.indexOf('掃墓') >= 0; }))
      return '兒童節＋清明節連假';
    if (names.indexOf('行憲紀念日') >= 0) return '行憲紀念日（聖誕）連假';
    if (names.length === 1 && names[0] === '開國紀念日') return '元旦';
    if (/^孔子/.test(names[0])) return '教師節';
    if (names[0] === '臺灣光復暨金門古寧頭大捷紀念日') return '光復節';
    return names.join('＋');
  }

  /* ---------- 請假配置器 ---------- */
  /*
   * opts: { budget, excludeMonths: [1..12], mustDates: [iso], mode: 'spread'|'long' }
   * model: 個人排班模型（只取其排班，忽略原本的請假）
   */
  function optimize(schedule, overrides, opts) {
    opts = opts || {};
    var budget = Math.max(0, Math.floor(opts.budget || 0));
    var excl = new Set((opts.excludeMonths || []).map(Number));
    var baseModel = new Model(schedule, overrides, []);
    var must = (opts.mustDates || []).filter(function (iso) {
      var k = toN(iso);
      return inYear(k) && !baseModel.isRest(k);
    });
    must = Array.from(new Set(must)).sort();
    var forcedCost = must.length;
    var remaining = budget - forcedCost;

    var model = new Model(schedule, overrides, must);
    var blocks = model.blocks(true);
    // 也把年度外的區塊（跨年）納入，以便計算長度
    var cands = [];
    var avail = Math.max(0, remaining);
    for (var i = 0; i < blocks.length; i++) {
      var cost = 0, days = [], ok = true;
      for (var j = i + 1; j < blocks.length; j++) {
        for (var k = blocks[j - 1].end + 1; k < blocks[j].start; k++) {
          if (!inYear(k) || excl.has(month(k))) { ok = false; break; }
          days.push(k); cost++;
        }
        if (!ok || cost > avail) break;
        var len = blocks[j].end - blocks[i].start + 1;
        if (len < 3) continue;
        cands.push({
          start: blocks[i].start, end: blocks[j].end, length: len,
          cost: cost, days: days.slice(), cp: len / cost,
          holidays: holidayNamesIn(blocks[i].start, blocks[j].end)
        });
      }
    }

    // CP 值排行（去除被同成本、更長區間包含的重複項）
    var ranked = cands.slice().sort(function (a, b) {
      return b.cp - a.cp || b.length - a.length || a.start - b.start;
    });

    var picks = [];
    if (opts.mode === 'long') {
      var longList = cands.slice().sort(function (a, b) {
        return b.length - a.length || b.cp - a.cp || a.start - b.start;
      });
      // 取前幾個互不重疊的選項作為「替代方案」
      longList.forEach(function (c) {
        if (picks.length >= 5) return;
        if (picks.some(function (p) { return overlap(p, c, 0); })) return;
        picks.push(c);
      });
      return {
        mode: 'long', must: must, budget: budget, forcedCost: forcedCost,
        alternatives: picks, ranked: ranked, over: remaining < 0
      };
    }

    var left = avail;
    ranked.forEach(function (c) {
      if (c.cost > left) return;
      if (picks.some(function (p) { return overlap(p, c, 1); })) return;
      picks.push(c);
      left -= c.cost;
    });
    picks.sort(function (a, b) { return a.start - b.start; });
    var total = picks.reduce(function (s, p) { return s + p.length; }, 0);
    return {
      mode: 'spread', must: must, budget: budget, forcedCost: forcedCost,
      plan: picks, used: forcedCost + (avail - left), restTotal: total,
      ranked: ranked, over: remaining < 0
    };
  }
  function overlap(a, b, gap) { return !(a.end + gap < b.start || b.end + gap < a.start); }

  function holidayNamesIn(a, b) {
    var names = [];
    for (var k = a; k <= b; k++) govEntries(k).forEach(function (e) {
      if (e.type !== 'holiday' || e.context) return;
      var n = e.short;
      if (/^初/.test(n) || n === '除夕' || n === '小年夜') n = '春節';
      if (names.indexOf(n) < 0) names.push(n);
    });
    return names;
  }

  /* 「差一點就連起來」：請 1~2 天就能把國定假日變成 4 天以上連假 */
  function nearMisses(schedule, overrides, maxCost) {
    var res = optimize(schedule, overrides, { budget: maxCost || 2, mode: 'spread' }).ranked;
    return res.filter(function (c) {
      return c.holidays.length > 0 && c.length >= 4;
    }).sort(function (a, b) { return a.start - b.start || a.cost - b.cost; })
      .filter(function (c, i, arr) {
        // 同起點只保留最划算的
        return !arr.some(function (o, j) {
          return j !== i && o.start <= c.start && o.end >= c.end && o.cost <= c.cost && (o.length > c.length || j < i);
        });
      });
  }

  /* 模擬器建議：再多請 1 或 2 天能讓連休變多長 */
  function suggestions(model, excludeMonths) {
    var excl = new Set((excludeMonths || []).map(Number));
    var out = [];
    for (var n = Y0; n <= Y1; n++) {
      if (!model.isWork(n) || excl.has(month(n))) continue;
      // 單日
      if (model.isOff(n - 1) && model.isOff(n + 1)) {
        var s = model.streakAt(n, new Set([n]));
        var before = Math.max(model.streakAt(n - 1).length, model.streakAt(n + 1).length);
        out.push({ days: [n], start: s.start, end: s.end, length: s.length, gain: s.length - before, cost: 1 });
      }
      // 連續兩天
      var m = n + 1;
      if (m <= Y1 && model.isWork(m) && !excl.has(month(m)) && model.isOff(n - 1) && model.isOff(m + 1)) {
        var s2 = model.streakAt(n, new Set([n, m]));
        var before2 = Math.max(model.streakAt(n - 1).length, model.streakAt(m + 1).length);
        out.push({ days: [n, m], start: s2.start, end: s2.end, length: s2.length, gain: s2.length - before2, cost: 2 });
      }
    }
    return out.filter(function (o) { return o.length >= 4; })
      .sort(function (a, b) { return (b.length / b.cost) - (a.length / a.cost) || b.length - a.length || a.start - b.start; });
  }

  /* ---------- 工作天計算 ---------- */
  function workdaysBetween(model, a, b) {
    if (a > b) { var t = a; a = b; b = t; }
    var c = 0;
    for (var n = a; n <= b; n++) if (model.isWork(n)) c++;
    return c;
  }
  function addWorkdays(model, start, count) {
    var n = start, c = 0;
    var step = count >= 0 ? 1 : -1;
    var target = Math.abs(count);
    var guard = 0;
    while (c < target && guard++ < 2000) {
      n += step;
      if (model.isWork(n)) c++;
    }
    return n;
  }

  /* ---------- 統計 ---------- */
  function stats(model) {
    var months = [];
    for (var m = 1; m <= 12; m++) months.push({ month: m, work: 0, off: 0, leave: 0 });
    var off = 0, work = 0, leave = 0;
    for (var n = Y0; n <= Y1; n++) {
      var mo = months[month(n) - 1];
      if (model.isLeave(n)) { leave++; mo.leave++; }
      if (model.isOff(n)) { off++; mo.off++; } else { work++; mo.work++; }
    }
    return { off: off, work: work, leave: leave, months: months };
  }

  /* ---------- ICS ---------- */
  function icsEscape(s) { return String(s).replace(/[\\;,]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); }
  function icsDate(n) { return toISO(n).replace(/-/g, ''); }
  function fold(line) {
    // RFC 5545：每行最多 75 octets，這裡以字元數保守處理
    var out = [], s = line;
    while (s.length > 60) { out.push(s.slice(0, 60)); s = ' ' + s.slice(60); }
    out.push(s);
    return out.join('\r\n');
  }
  function buildICS(opts) {
    var events = [];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    if (opts.holidays) {
      DATA.days.forEach(function (d) {
        if (d.context) return;
        if (d.type === 'observance' && !opts.observances) return;
        events.push({ uid: 'tw' + d.date + '-' + d.type, start: toN(d.date), end: toN(d.date),
          summary: d.name + (d.type === 'compensatory' ? '（放假）' : ''), desc: d.note || '' });
      });
    }
    (opts.leaveRanges || []).forEach(function (r, i) {
      events.push({ uid: 'leave-' + icsDate(r.start) + '-' + i, start: r.start, end: r.end,
        summary: opts.leaveTitle || '特休', desc: r.desc || '' });
    });
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//tw-calendar-2027//ZH-TW', 'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEscape(opts.calName || '台灣 2027 行事曆'), 'X-WR-TIMEZONE:Asia/Taipei'];
    events.forEach(function (e) {
      lines.push('BEGIN:VEVENT', 'UID:' + e.uid + '@tw-calendar-2027', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + icsDate(e.start), 'DTEND;VALUE=DATE:' + icsDate(e.end + 1),
        fold('SUMMARY:' + icsEscape(e.summary)), 'TRANSP:TRANSPARENT');
      if (e.desc) lines.push(fold('DESCRIPTION:' + icsEscape(e.desc)));
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  /* 把日期集合整理成連續區間 */
  function toRanges(nums) {
    var arr = Array.from(nums).sort(function (a, b) { return a - b; });
    var res = [];
    arr.forEach(function (n) {
      var last = res[res.length - 1];
      if (last && last.end === n - 1) last.end = n;
      else res.push({ start: n, end: n });
    });
    return res;
  }

  var API = {
    DATA: DATA, YEAR: YEAR, Y0: Y0, Y1: Y1, WEEK: WEEK,
    toN: toN, toISO: toISO, dow: dow, month: month, dom: dom, md: md, mdw: mdw, todayN: todayN,
    govEntries: govEntries, govOff: govOff, inYear: inYear, officialRest: officialRest,
    DEFAULT_SCHEDULE: DEFAULT_SCHEDULE, normalizeSchedule: normalizeSchedule,
    Model: Model, officialHolidayPeriods: officialHolidayPeriods,
    optimize: optimize, nearMisses: nearMisses, suggestions: suggestions,
    workdaysBetween: workdaysBetween, addWorkdays: addWorkdays, stats: stats,
    buildICS: buildICS, toRanges: toRanges
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.TWCal = API;
})(typeof self !== 'undefined' ? self : this);
