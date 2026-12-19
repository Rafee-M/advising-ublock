/*
 * Shared by every page: fills in the GitHub link in the footer.
 * On GitHub Pages (<owner>.github.io/<repo>/) the owner and repo come from the
 * address; anywhere else it falls back to config.js.
 */
(function () {
  'use strict';

  function repoUrl() {
    const host = location.hostname;
    if (host.endsWith('.github.io')) {
      const owner = host.slice(0, -'.github.io'.length);
      const repo = location.pathname.split('/').filter(Boolean)[0];
      if (owner && repo) return 'https://github.com/' + owner + '/' + repo;
    }
    const fallback = window.ADVISING_UBLOCK_CONFIG && window.ADVISING_UBLOCK_CONFIG.fallbackRepo;
    return fallback ? 'https://github.com/' + fallback : null;
  }

  function init() {
    const link = document.getElementById('repo-link');
    const wrap = document.getElementById('repo-link-wrap');
    const url = repoUrl();
    if (link && wrap && url) {
      link.href = url;
      wrap.hidden = false;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
