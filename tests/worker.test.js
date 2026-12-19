// The optional counter proxy: checked with a stand-in for the badge service.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BADGE = 'https://visitor-badge.laobi.icu/badge?page_id=Rafee-M.advising-ublock';
const SITE = 'https://rafee-m.github.io';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><text>42</text></svg>';

async function load() {
  const mod = await import(pathToFileURL(path.join(__dirname, '..', 'worker', 'counter-proxy.mjs')));
  return mod.default;
}

function withUpstream(run) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(SVG, { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });
  };
  return run(calls).finally(() => {
    globalThis.fetch = real;
  });
}

test('worker: asks the badge service once and adds the CORS header for the site', async () => {
  const worker = await load();
  await withUpstream(async (calls) => {
    const res = await worker.fetch(new Request('https://counter.example/', { headers: { Origin: SITE } }));
    assert.equal(res.status, 200);
    assert.equal(await res.text(), SVG);
    assert.deepEqual(calls, [BADGE]);
    assert.equal(res.headers.get('access-control-allow-origin'), SITE);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
  });
});

test('worker: refuses other origins and direct visits without counting', async () => {
  const worker = await load();
  await withUpstream(async (calls) => {
    const other = await worker.fetch(new Request('https://counter.example/', { headers: { Origin: 'https://evil.example' } }));
    const direct = await worker.fetch(new Request('https://counter.example/'));
    assert.equal(other.status, 403);
    assert.equal(direct.status, 403);
    assert.equal(other.headers.get('access-control-allow-origin'), null);
    assert.equal(calls.length, 0);
  });
});

test('worker: only answers GET', async () => {
  const worker = await load();
  await withUpstream(async (calls) => {
    const res = await worker.fetch(new Request('https://counter.example/', { method: 'POST', headers: { Origin: SITE } }));
    assert.equal(res.status, 405);
    assert.equal(calls.length, 0);
  });
});
