// Run with: npm test   (needs jsdom: npm install)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const P = require('../assets/js/parser.js');

const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-advising.htm'), 'utf8');
const { DOMParser } = new JSDOM('').window;
const parsed = P.parseHtml(html, DOMParser);

test('splitJsArgs handles quotes, escapes and spacing', () => {
  assert.deepEqual(P.splitJsArgs("'A', '','3.0' , 12, \"x\\'y\""), ['A', '', '3.0', '12', "x'y"]);
  assert.deepEqual(P.callArgs("foo(); addNewCourses('A)B', 'c')", 'addNewCourses'), ['A)B', 'c']);
});

test('reads semester, sections and drops exact duplicate rows', () => {
  assert.equal(parsed.semester, 'Spring 2099');
  assert.equal(parsed.sections.length, 9);
  assert.equal(parsed.duplicateRows, 1);
  assert.equal(parsed.courses.length, 6);
});

test('reads faculty, time, seats and status for each section', () => {
  const act = parsed.sections.find((s) => s.id === 'clistACT2011');
  assert.deepEqual(
    { code: act.code, section: act.section, faculty: act.faculty, time: act.time, taken: act.seatsTaken, total: act.seatsTotal, status: act.status },
    { code: 'ACT201', section: '1', faculty: 'AWKM', time: '01:00 PM - 02:30 PM MW', taken: 0, total: 40, status: 'open' }
  );
  const full = parsed.sections.find((s) => s.id === 'clistACT2012');
  assert.equal(full.status, 'full');
  assert.equal(full.faculty, '', 'TBA faculty is shown as unknown');
  assert.equal(full.time, '', 'TBA time is shown as unknown');
  assert.equal(parsed.sections.find((s) => s.id === 'clistENG1031').title, "Women's Writing");
});

test('course status and section order', () => {
  const byCode = Object.fromEntries(parsed.courses.map((c) => [c.code, c]));
  assert.equal(byCode.CSE273.status, 'advised');
  assert.equal(byCode.MAT120.status, 'prereq');
  assert.equal(byCode.PHY107L.status, 'done');
  assert.equal(byCode.CSE273.title, 'Introduction to Theory of Computation');
  assert.deepEqual(byCode.MAT120.sections.map((s) => s.section), ['1', '2', '10']);
});

test('never reads the student name block', () => {
  assert.ok(!JSON.stringify(parsed).includes('Test Student'));
});

test('row filters hide every section that is not kept, in the expected format', () => {
  const keep = new Set(['clistMAT1201', 'clistMAT1202']);
  const out = P.buildFilters(parsed.sections, keep, { semester: 'Spring 2099', date: '2099-01-01', keptCodes: ['MAT120'] });
  const rules = out.text.split('\n').filter((l) => l && !l.startsWith('!'));
  assert.equal(out.keptCount, 2);
  assert.equal(out.hiddenCount, 7);
  assert.equal(rules.length, 7);
  assert.ok(rules.includes('advising.northsouth.edu##tr#clistPHY107L1'));
  assert.ok(rules.includes('advising.northsouth.edu##tr#clistMAT12010'));
  assert.ok(!rules.includes('advising.northsouth.edu##tr#clistMAT1201'));
  assert.ok(rules.every((r) => /^advising\.northsouth\.edu##tr#clist[A-Za-z0-9]+$/.test(r)));
  assert.match(out.text, /^! Title: NSU advising course filter \(Spring 2099\)\n/);
});

test('compact filter is one rule that keeps the chosen rows', () => {
  const keep = new Set(['clistMAT1201', 'clistCSE2732']);
  const out = P.buildFilters(parsed.sections, keep, { format: 'compact' });
  const rules = out.text.split('\n').filter((l) => l && !l.startsWith('!'));
  assert.deepEqual(rules, ['advising.northsouth.edu##tr[id^="clist"]:not(#clistCSE2732):not(#clistMAT1201)']);
});

test('compact rule matches exactly the hidden rows in a real DOM', () => {
  const keep = new Set(['clistMAT1201', 'clistCSE2732']);
  const rule = P.buildFilters(parsed.sections, keep, { format: 'compact' }).text.trim().split('\n').pop();
  const selector = rule.split('##')[1];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const hiddenIds = new Set(Array.from(doc.querySelectorAll(selector)).map((r) => r.id));
  assert.ok(!hiddenIds.has('clistMAT1201'));
  assert.ok(!hiddenIds.has('clistCSE2732'));
  assert.equal(hiddenIds.size, 7);
});

test('subscribe link only accepts http(s) list addresses', () => {
  assert.equal(
    P.subscribeLink('https://example.com/a list.txt', 'NSU advising'),
    'abp:subscribe?location=https%3A%2F%2Fexample.com%2Fa%2520list.txt&title=NSU%20advising'
  );
  assert.equal(P.subscribeLink('data:text/plain,abc', 'x'), null);
  assert.equal(P.subscribeLink('not a url', 'x'), null);
});

test('comment lines cannot inject rules', () => {
  const out = P.buildFilters(parsed.sections, new Set(['clistMAT1201']), {
    semester: 'Spring\nexample.com##body',
    keptCodes: ['MAT120'],
  });
  assert.ok(!out.text.split('\n').includes('example.com##body'));
});
