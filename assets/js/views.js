/*
 * Page-view counter. Requests the visitor badge once per page load (which is
 * what increments it), reads the number out of the SVG it returns and shows it
 * next to a blinking eye. It uses the same page_id as the README badge, so the
 * two stay in sync.
 *
 * It only runs on the real site. Local previews, tests and forks of the repo
 * are skipped so they can't change the number. If the request fails or the
 * browser won't let the page read the answer, the counter stays hidden.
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

  function init() {
    const box = document.getElementById('views');
    const num = document.getElementById('views-count');
    if (!box || !num || !countsHere() || typeof window.fetch !== 'function') return;

    box.hidden = false;
    box.classList.add('is-pending');

    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;

    window
      .fetch(cfg.visitorBadgeUrl, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: ctrl ? ctrl.signal : undefined,
      })
      .then((res) => {
        if (!res.ok) throw new Error('badge request failed');
        return res.text();
      })
      .then((svg) => {
        const count = parseCount(svg);
        if (count === null) throw new Error('no count in badge');
        num.textContent = count.toLocaleString('en-US');
        box.setAttribute('aria-label', num.textContent + ' page views');
        box.title = 'Page views';
        box.classList.remove('is-pending');
        box.classList.add('is-blinking');
      })
      .catch(() => {
        box.hidden = true;
      })
      .then(() => timer && clearTimeout(timer));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
