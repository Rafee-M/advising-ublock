/*
 * Page-view counter, shown next to an eye that blinks when the count is ready.
 * Both modes use the same page_id as the README badge, so the site and the
 * badge share one count.
 *
 * Default: show the badge image. Loading it is what increments the count. The
 * badge service sends no CORS header, so a page can display its image but can't
 * read the number out of it.
 *
 * With config.visitorCountUrl set (a proxy that adds the header, see
 * worker/counter-proxy.mjs): request that once per load, read the number out of
 * the SVG and show it as text.
 *
 * It only runs on the real site. Local previews, tests and forks of the repo
 * are skipped so they can't change the number. If anything fails the counter
 * stays hidden.
 */
(function () {
  'use strict';

  const cfg = window.ADVISING_UBLOCK_CONFIG || {};

  function countsHere() {
    if (!cfg.visitorBadgeUrl || !cfg.fallbackRepo) return false;
    const host = location.hostname.toLowerCase();
    if (!host.endsWith('.github.io')) return false;
    const owner = host.slice(0, -'.github.io'.length);
    const repo = (location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
    return owner + '/' + repo === cfg.fallbackRepo.toLowerCase();
  }

  function toCount(text) {
    const n = parseInt(String(text).replace(/[,\s.]/g, ''), 10);
    return Number.isFinite(n) ? n : null;
  }

  // The count is the last purely numeric <text> in the badge (shields-style
  // badges repeat each label as a shadow, so "last" is the visible one). If
  // there is none, fall back to "label: 1234" in aria-label or <title>.
  function parseCount(svg) {
    const texts = Array.from(svg.matchAll(/<text\b[^>]*>\s*([^<]*?)\s*<\/text>/g), (m) => m[1]);
    for (let i = texts.length - 1; i >= 0; i--) {
      if (/^\d[\d,.\s]*$/.test(texts[i])) return toCount(texts[i]);
    }
    const label = svg.match(/aria-label="[^"]*?(\d[\d,]*)\s*"/) || svg.match(/<title>[^<]*?(\d[\d,]*)\s*<\/title>/);
    return label ? toCount(label[1]) : null;
  }

  function reveal(box) {
    box.title = 'Page views';
    box.classList.remove('is-pending');
    box.classList.add('is-blinking');
  }

  function showBadgeImage(box) {
    const img = document.createElement('img');
    img.className = 'views-badge';
    img.alt = 'Page views';
    img.height = 20;
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('load', () => reveal(box));
    img.addEventListener('error', () => {
      box.hidden = true;
    });
    box.appendChild(img);
    img.src = cfg.visitorBadgeUrl;
  }

  function showParsedCount(box, num) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;

    window
      .fetch(cfg.visitorCountUrl, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: ctrl ? ctrl.signal : undefined,
      })
      .then((res) => {
        if (!res.ok) throw new Error('count request failed');
        return res.text();
      })
      .then((svg) => {
        const count = parseCount(svg);
        if (count === null) throw new Error('no count in badge');
        num.textContent = count.toLocaleString('en-US');
        box.setAttribute('aria-label', num.textContent + ' page views');
        reveal(box);
      })
      .catch(() => {
        box.hidden = true;
      })
      .then(() => timer && clearTimeout(timer));
  }

  function init() {
    const box = document.getElementById('views');
    const num = document.getElementById('views-count');
    if (!box || !num || !countsHere()) return;

    if (cfg.visitorCountUrl) {
      if (typeof window.fetch !== 'function') return;
      box.hidden = false;
      box.classList.add('is-pending');
      showParsedCount(box, num);
    } else {
      box.hidden = false;
      box.classList.add('is-pending');
      showBadgeImage(box);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
