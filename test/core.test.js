// 執行：node --test test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/core.js');
const N = (iso) => C.toN(iso);

test('2027 官方放假 121 天、上班 244 天', () => {
  const s = C.stats(new C.Model({ mode: 'standard' }));
  assert.strictEqual(s.off, 121);
  assert.strictEqual(s.work, 244);
});

test('3 天以上連假共 9 個，春節 2/4–2/10 共 7 天', () => {
  const long = C.officialHolidayPeriods().filter((p) => p.isLong);
  assert.strictEqual(long.length, 9);
  const cny = long.find((p) => p.title === '春節連假');
  assert.strictEqual(C.toISO(cny.start), '2027-02-04');
  assert.strictEqual(cny.length, 7);
  const ny = long[long.length - 1];
  assert.strictEqual(C.toISO(ny.end), '2028-01-02');
});

test('請假配置器：分散模式不超過額度，且第一名是春節請 2 休 11', () => {
  const r = C.optimize({ mode: 'standard' }, {}, { budget: 7, mode: 'spread' });
  assert.ok(r.used <= 7);
  assert.strictEqual(r.ranked[0].cost, 2);
  assert.strictEqual(r.ranked[0].length, 11);
});

test('請假配置器：避開月份與指定日期', () => {
  const r = C.optimize({ mode: 'standard' }, {}, { budget: 5, mode: 'spread', excludeMonths: [2], mustDates: ['2027-07-14'] });
  r.plan.forEach((p) => p.days.forEach((d) => assert.notStrictEqual(C.month(d), 2)));
  assert.deepStrictEqual(r.must, ['2027-07-14']);
  assert.ok(r.used <= 5);
});

test('集中模式最長方案', () => {
  const r = C.optimize({ mode: 'standard' }, {}, { budget: 7, mode: 'long' });
  assert.strictEqual(r.alternatives[0].length, 18);
});

test('工作天計算', () => {
  const m = new C.Model({ mode: 'standard' });
  assert.strictEqual(C.workdaysBetween(m, N('2027-02-01'), N('2027-02-28')), 15);
  assert.strictEqual(C.toISO(C.addWorkdays(m, N('2027-02-03'), 1)), '2027-02-11');
});

test('輪班：做四休二，國定假日可選擇不放', () => {
  const s = { mode: 'cycle', cycle: 'WWWWRR', cycleStart: '2027-01-01', followHolidays: false };
  const m = new C.Model(s);
  assert.strictEqual(m.isRest(N('2027-01-01')), false);
  assert.strictEqual(m.isRest(N('2027-01-05')), true);
  const m2 = new C.Model(Object.assign({}, s, { followHolidays: true }));
  assert.strictEqual(m2.isRest(N('2027-01-01')), true);
});

test('ICS 格式', () => {
  const ics = C.buildICS({ holidays: true, leaveRanges: [{ start: N('2027-02-11'), end: N('2027-02-12') }] });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270211\r\nDTEND;VALUE=DATE:20270213/);
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 24 + 1);
});
