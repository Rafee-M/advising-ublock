// End-to-end check of the page in jsdom: load a file, search, pick, build.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, ResourceLoader } = require('jsdom');

const root = path.join(__dirname, '..');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-advising.htm'), 'utf8');

// Serve the site's own files as if it were on GitHub Pages.
class LocalLoader extends ResourceLoader {
  fetch(url) {
    const rel = new URL(url).pathname.replace(/^\/advising-ublock\//, '');
    const p = Promise.resolve(fs.readFileSync(path.join(root, rel)));
    p.abort = () => {};
    return p;
  }
}

async function openPage() {
  const dom = await JSDOM.fromFile(path.join(root, 'index.html'), {
    url: 'https://someone.github.io/advising-ublock/',
    runScripts: 'dangerously',
    resources: new LocalLoader(),
    pretendToBeVisual: true,
  });
  await new Promise((resolve) => dom.window.addEventListener('load', resolve));
  const w = dom.window;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  if (!w.File.prototype.text) {
    w.File.prototype.text = function () {
      return new Promise((resolve) => {
        const reader = new w.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(this);
      });
    };
  }
  return w;
}

async function load(w, text, name) {
  const input = w.document.getElementById('file-input');
  Object.defineProperty(input, 'files', { value: [new w.File([text], name, { type: 'text/html' })], configurable: true });
  input.dispatchEvent(new w.Event('change'));
  await new Promise((resolve) => setTimeout(resolve, 200));
}

function search(w, value) {
  const s = w.document.getElementById('search');
  s.value = value;
  s.dispatchEvent(new w.Event('input'));
  return Array.from(w.document.querySelectorAll('.suggestion .sugg-code')).map((n) => n.textContent);
}

function press(w, key) {
  w.document.getElementById('search').dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true }));
}

test('full flow: load, search, pick sections, build filters', async () => {
  const w = await openPage();
  const $ = (id) => w.document.getElementById(id);

  assert.ok($('step-pick').classList.contains('is-locked'));
  assert.equal($('repo-link').href, 'https://github.com/someone/advising-ublock');

  await load(w, fixture, 'Advising.htm');
  assert.equal($('load-error').hidden, true);
  assert.match($('loaded-summary').textContent, /Spring 2099: 6 courses and 9 sections/);
  assert.ok(!$('step-pick').classList.contains('is-locked'));
  assert.ok($('step-filter').classList.contains('is-locked'));

  assert.deepEqual(search(w, 'mat 1'), ['MAT120']);
  press(w, 'Enter');
  assert.deepEqual(
    Array.from(w.document.querySelectorAll('.course h3')).map((n) => n.textContent),
    ['MAT120']
  );

  // Faculty initials find courses and pre-tick only that teacher's sections.
  assert.deepEqual(search(w, 'rek'), []); // MAT120 is already picked
  assert.deepEqual(search(w, 'rri'), ['PHY107', 'PHY107L']);
  press(w, 'Enter');

  assert.ok(!$('step-filter').classList.contains('is-locked'));
  let rules = $('output').value.split('\n').filter((l) => l && !l.startsWith('!'));
  assert.deepEqual(rules, [
    'advising.northsouth.edu##tr#clistACT2011',
    'advising.northsouth.edu##tr#clistACT2012',
    'advising.northsouth.edu##tr#clistCSE2732',
    'advising.northsouth.edu##tr#clistPHY107L1',
    'advising.northsouth.edu##tr#clistENG1031',
  ]);

  // Untick MAT120 section 10.
  const box = $('chk-clistMAT12010');
  box.checked = false;
  box.dispatchEvent(new w.Event('change'));
  rules = $('output').value.split('\n').filter((l) => l && !l.startsWith('!'));
  assert.ok(rules.includes('advising.northsouth.edu##tr#clistMAT12010'));
  assert.match($('filter-summary').textContent, /Keeps 3 sections and hides the other 6, in 6 rules/);

  // Lab partner shortcut.
  const partner = Array.from(w.document.querySelectorAll('.btn-link')).find((b) => b.textContent.includes('PHY107L'));
  partner.click();
  assert.ok(!$('output').value.includes('clistPHY107L1\n'));

  // Compact format.
  const compact = w.document.querySelector('input[value="compact"]');
  compact.checked = true;
  compact.dispatchEvent(new w.Event('change'));
  rules = $('output').value.split('\n').filter((l) => l && !l.startsWith('!'));
  assert.equal(rules.length, 1);

  // Subscribe link.
  $('list-url').value = 'https://gist.githubusercontent.com/me/1/raw/list.txt';
  $('list-url').dispatchEvent(new w.Event('input'));
  assert.equal($('subscribe-link').hidden, false);
  assert.match($('subscribe-link').getAttribute('href'), /^abp:subscribe\?location=https%3A%2F%2Fgist/);

  // Choices survive a reload of the page.
  const saved = JSON.parse(w.localStorage.getItem('advising-ublock:v1'));
  assert.deepEqual(saved.picked, ['MAT120', 'PHY107', 'PHY107L']);
  assert.equal(saved.format, 'compact');
});

test('a file without a course list shows a clear error', async () => {
  const w = await openPage();
  await load(w, '<html><body><p>Login</p></body></html>', 'Login.htm');
  const error = w.document.getElementById('load-error');
  assert.equal(error.hidden, false);
  assert.match(error.textContent, /No course list was found/);
});

test('main page links to the FAQ page and keeps only a short about line', async () => {
  const w = await openPage();
  const doc = w.document;
  assert.equal(doc.querySelector('a.faq-tab').getAttribute('href'), 'faq.html');
  assert.equal(doc.querySelectorAll('footer details').length, 0);
  assert.match(doc.querySelector('.site-footer').textContent, /independent student project/i);
});

test('FAQ page: questions, back link and footer repo link', async () => {
  const dom = await JSDOM.fromFile(path.join(root, 'faq.html'), {
    url: 'https://someone.github.io/advising-ublock/faq.html',
    runScripts: 'dangerously',
    resources: new LocalLoader(),
    pretendToBeVisual: true,
  });
  await new Promise((resolve) => dom.window.addEventListener('load', resolve));
  const doc = dom.window.document;
  assert.equal(doc.querySelectorAll('.faq-list details').length, 8);
  assert.equal(doc.querySelector('a.back').getAttribute('href'), './');
  assert.equal(doc.getElementById('repo-link').href, 'https://github.com/someone/advising-ublock');
  assert.match(doc.querySelector('.site-footer').textContent, /independent student project/i);
});
