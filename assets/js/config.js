/*
 * Where the project lives. This is the only place the repository owner is
 * written down. When the site is served from GitHub Pages
 * (<owner>.github.io/<repo>/) the owner and repo are read from the address
 * instead, so moving the repository needs no code change.
 */
window.ADVISING_UBLOCK_CONFIG = {
  fallbackRepo: 'Rafee-M/advising-ublock',
  // Same page_id as the README badge, so the site and the badge share one count.
  // Loaded once per visit on the real site only (see views.js).
  visitorBadgeUrl: 'https://visitor-badge.laobi.icu/badge?page_id=Rafee-M.advising-ublock',
  // Optional. The badge service doesn't allow other sites to read its answer, so by
  // default the badge image itself is shown. To show just the number next to the eye
  // instead, deploy worker/counter-proxy.mjs and put its address here.
  visitorCountUrl: '',
};
