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
    const rel = new URL(url).pathname.replace(/^\/(?:advising-ublock\/|other-repo\/)?/, '');
    const p = Promise.resolve(fs.readFileSync(path.join(root, rel)));
    p.abort = () => {};
    return p;
  }
}

async function openPage(opts = {}) {
  const dom = await JSDOM.fromFile(path.join(root, 'index.html'), {
    url: opts.url || 'https://someone.github.io/advising-ublock/',
    runScripts: 'dangerously',
    resources: new LocalLoader(),
    pretendToBeVisual: true,
    // Never let a test reach the real counter: give the page stand-ins.
    beforeParse(window) {
      if (opts.fetch) window.fetch = opts.fetch;
      if (opts.proxyUrl) {
        // config.js runs after this, so set the proxy address once the scripts have loaded.
        window.document.addEventListener('DOMContentLoaded', () => {
          window.ADVISING_UBLOCK_CONFIG.visitorCountUrl = opts.proxyUrl;
        });
      }
      if (opts.img) {
        // jsdom doesn't load images: record the address and fire load/error ourselves.
        Object.defineProperty(window.HTMLImageElement.prototype, 'src', {
          configurable: true,
          get() {
            return this.getAttribute('src');
          },
          set(value) {
            this.setAttribute('src', value);
            opts.img.requests.push(value);
            setTimeout(() => this.dispatchEvent(new window.Event(opts.img.result)), 0);
          },
        });
      }
    },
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
  assert.match(doc.querySelector('.site-footer').textContent, /not affiliated with North South University/i);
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
  assert.match(doc.querySelector('.site-footer').textContent, /not affiliated with North South University/i);
});

// ---------- view counter ----------

const LIVE = 'https://rafee-m.github.io/advising-ublock/';
const BADGE = 'https://visitor-badge.laobi.icu/badge?page_id=Rafee-M.advising-ublock';
const PROXY = 'https://counter.example.workers.dev';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const shieldsBadge = (n) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="20" role="img" aria-label="visitors: ' + n + '">' +
  '<title>visitors: ' + n + '</title><g>' +
  '<text x="30" y="15" fill-opacity=".3">visitors</text><text x="30" y="14">visitors</text>' +
  '<text x="70" y="15" fill-opacity=".3">' + n + '</text><text x="70" y="14">' + n + '</text></g></svg>';

function stubFetch(body, ok = true) {
  const calls = [];
  const fn = (url, init) => {
    calls.push({ url, init });
    return ok
      ? Promise.resolve({ ok: true, text: () => Promise.resolve(body) })
      : Promise.reject(new TypeError('blocked'));
  };
  fn.calls = calls;
  return fn;
}

const fakeImages = (result) => ({ requests: [], result });

test('view counter (default): shows the badge image, never fetches it', async () => {
  const img = fakeImages('load');
  const f = stubFetch('');
  const w = await openPage({ url: LIVE, fetch: f, img });
  await wait(50);
  const box = w.document.getElementById('views');
  const el = box.querySelector('img.views-badge');
  assert.deepEqual(img.requests, [BADGE]);
  assert.equal(f.calls.length, 0);
  assert.equal(el.getAttribute('src'), BADGE);
  assert.equal(box.hidden, false);
  assert.ok(!box.classList.contains('is-pending'));
  assert.ok(box.classList.contains('is-blinking'));
});

test('view counter (default): hides itself if the image fails to load', async () => {
  const img = fakeImages('error');
  const w = await openPage({ url: LIVE, img });
  await wait(50);
  assert.equal(img.requests.length, 1);
  assert.equal(w.document.getElementById('views').hidden, true);
});

test('view counter (proxy): requests the proxy once and shows the parsed count', async () => {
  const f = stubFetch(shieldsBadge(1234));
  const img = fakeImages('load');
  const w = await openPage({ url: LIVE, fetch: f, proxyUrl: PROXY, img });
  await wait(50);
  const box = w.document.getElementById('views');
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, PROXY);
  assert.equal(f.calls[0].init.cache, 'no-store');
  assert.equal(img.requests.length, 0);
  assert.equal(box.hidden, false);
  assert.ok(!box.classList.contains('is-pending'));
  assert.ok(box.classList.contains('is-blinking'));
  assert.equal(w.document.getElementById('views-count').textContent, '1,234');
  assert.equal(box.getAttribute('aria-label'), '1,234 page views');
});

test('view counter (proxy): reads the count from aria-label when the badge has no number text', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" aria-label="visitors: 57"><title>visitors: 57</title><path d="M0 0"/></svg>';
  const w = await openPage({ url: LIVE, fetch: stubFetch(svg), proxyUrl: PROXY });
  await wait(50);
  assert.equal(w.document.getElementById('views-count').textContent, '57');
});

test('view counter (proxy): stays hidden when the request fails or the badge has no number', async () => {
  for (const f of [stubFetch('', false), stubFetch('<svg xmlns="http://www.w3.org/2000/svg"><text>oops</text></svg>')]) {
    const w = await openPage({ url: LIVE, fetch: f, proxyUrl: PROXY });
    await wait(50);
    assert.equal(w.document.getElementById('views').hidden, true);
    assert.equal(w.document.getElementById('views-count').textContent, '');
  }
});

test('view counter: does nothing on forks, previews and local files', async () => {
  for (const url of ['https://someone.github.io/advising-ublock/', 'https://rafee-m.github.io/other-repo/', 'http://localhost:8000/']) {
    for (const proxyUrl of [undefined, PROXY]) {
      const f = stubFetch(shieldsBadge(1));
      const img = fakeImages('load');
      const w = await openPage({ url, fetch: f, img, proxyUrl });
      await wait(50);
      assert.equal(f.calls.length, 0, url);
      assert.equal(img.requests.length, 0, url);
      assert.equal(w.document.getElementById('views').hidden, true, url);
    }
  }
});

test('FAQ page does not count as a view', async () => {
  const f = stubFetch(shieldsBadge(1));
  const dom = await JSDOM.fromFile(path.join(root, 'faq.html'), {
    url: LIVE + 'faq.html',
    runScripts: 'dangerously',
    resources: new LocalLoader(),
    pretendToBeVisual: true,
    beforeParse(window) {
      window.fetch = f;
    },
  });
  await new Promise((resolve) => dom.window.addEventListener('load', resolve));
  await wait(50);
  assert.equal(f.calls.length, 0);
});

test('every page has unique element ids', () => {
  for (const file of ['index.html', 'faq.html']) {
    const dom = new JSDOM(fs.readFileSync(path.join(root, file), 'utf8'));
    const ids = Array.from(dom.window.document.querySelectorAll('[id]'), (n) => n.id);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(dupes, [], file + ' repeats ids: ' + dupes.join(', '));
  }
});
