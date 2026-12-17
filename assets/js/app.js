/* UI for the advising filter builder. All data stays in this tab. */
(function () {
  'use strict';

  const P = window.AdvisingParser;
  const STORE_KEY = 'advising-ublock:v1';
  const MAX_FILE_BYTES = 25 * 1024 * 1024;
  const MAX_SUGGESTIONS = 8;
  const STATUS_LABEL = {
    done: 'Done',
    prereq: 'Prereq not done',
    advised: 'Advised',
    full: 'Full',
  };

  const $ = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  };
  const fmt = (n) => n.toLocaleString('en-US');

  const state = {
    data: null, // { semester, sections, courses }
    byCode: new Map(),
    picked: [], // course codes in the order added
    unchecked: new Set(), // section ids hidden inside picked courses
    format: 'rows',
    suggestions: [],
    active: -1,
  };

  /* ---------- storage ---------- */

  function save() {
    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({ picked: state.picked, unchecked: Array.from(state.unchecked), format: state.format })
      );
    } catch {
      /* storage may be blocked; the tool still works */
    }
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!saved) return;
      state.picked = (saved.picked || []).filter((code) => state.byCode.has(code));
      state.unchecked = new Set(saved.unchecked || []);
      if (saved.format === 'compact' || saved.format === 'rows') state.format = saved.format;
    } catch {
      /* ignore broken storage */
    }
  }

  /* ---------- step 1: loading ---------- */

  async function loadFile(file) {
    const error = $('load-error');
    error.hidden = true;
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      showLoadError('That file is over 25 MB, which is bigger than a saved advising page. Pick the .htm file you saved.');
      return;
    }
    if (/\.mht(ml)?$/i.test(file.name)) {
      showLoadError('This is a Single File (.mhtml) save. Save the page again as "Webpage, Complete" and pick the .htm file.');
      return;
    }
    if (!/\.html?$/i.test(file.name) && file.type !== 'text/html') {
      showLoadError('Pick the .htm or .html file you saved, not the "_files" folder or a zip.');
      return;
    }
    let result;
    try {
      const text = await file.text();
      result = P.parseHtml(text);
    } catch {
      showLoadError("This file couldn't be read. Save the advising page again and pick the new file.");
      return;
    }
    if (!result.sections.length) {
      showLoadError(
        'No course list was found in this file. Save the advising page that lists all offered courses while you are signed in, then try again.'
      );
      return;
    }
    setData(result, file.name);
  }

  function showLoadError(message) {
    const error = $('load-error');
    error.textContent = message;
    error.hidden = false;
  }

  function setData(result, fileName) {
    state.data = result;
    state.byCode = new Map(result.courses.map((c) => [c.code, c]));
    restore();

    const sectionCount = new Set(result.sections.map((s) => s.id)).size;
    $('loaded-summary').textContent =
      (result.semester ? result.semester + ': ' : '') +
      fmt(result.courses.length) +
      ' courses and ' +
      fmt(sectionCount) +
      ' sections found in ' +
      fileName +
      '.';
    $('drop').hidden = true;
    $('loaded').hidden = false;
    $('howto').open = false;

    unlock('step-pick', 'pick-locked-hint', 'pick-body');
    document.querySelectorAll('input[name="format"]').forEach((r) => {
      r.checked = r.value === state.format;
    });
    renderPicked();
    $('search').focus();
  }

  function resetLoad() {
    $('drop').hidden = false;
    $('loaded').hidden = true;
    $('file-input').value = '';
    $('file-input').click();
  }

  function unlock(stepId, hintId, bodyId) {
    $(stepId).classList.remove('is-locked');
    $(hintId).hidden = true;
    $(bodyId).hidden = false;
  }

  function lock(stepId, hintId, bodyId) {
    $(stepId).classList.add('is-locked');
    $(hintId).hidden = false;
    $(bodyId).hidden = true;
  }

  /* ---------- step 2: search ---------- */

  const normalize = (q) => q.toUpperCase().replace(/\s+/g, '');

  function findCourses(query) {
    const q = normalize(query);
    const words = query.trim().toLowerCase();
    if (!q) return [];
    const results = [];
    for (const course of state.data.courses) {
      if (state.picked.includes(course.code)) continue;
      let score = -1;
      let faculty = '';
      if (course.code.startsWith(q)) score = 0;
      else if (course.code.includes(q)) score = 1;
      else if (q.length >= 2 && course.sections.some((s) => s.faculty.toUpperCase() === q)) {
        score = 2;
        faculty = course.sections.find((s) => s.faculty.toUpperCase() === q).faculty;
      } else if (words.length >= 3 && course.title.toLowerCase().includes(words)) score = 3;
      if (score >= 0) results.push({ course, score, faculty });
    }
    results.sort((a, b) => a.score - b.score || a.course.code.localeCompare(b.course.code, 'en', { numeric: true }));
    return results.slice(0, MAX_SUGGESTIONS);
  }

  function renderSuggestions() {
    const list = $('suggestions');
    const input = $('search');
    list.textContent = '';
    const query = input.value.trim();

    if (!query) {
      closeSuggestions();
      return;
    }
    state.suggestions = findCourses(query);
    state.active = state.suggestions.length ? 0 : -1;

    if (!state.suggestions.length) {
      const li = el('li', 'suggestion-empty', 'No course matches "' + query + '".');
      li.setAttribute('role', 'presentation');
      list.append(li);
    }

    state.suggestions.forEach((item, i) => {
      const { course, faculty } = item;
      const li = el('li', 'suggestion');
      li.id = 'sugg-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', i === state.active ? 'true' : 'false');

      const main = el('span', 'sugg-main');
      main.append(el('span', 'sugg-code', course.code));
      if (course.title) main.append(el('span', 'sugg-title', course.title));
      li.append(main);

      const metaText = faculty
        ? 'Sections with ' + faculty
        : course.sections.length + (course.sections.length === 1 ? ' section' : ' sections');
      const meta = el('span', 'sugg-meta', metaText);
      if (STATUS_LABEL[course.status]) meta.append(el('span', 'tag tag-' + course.status, STATUS_LABEL[course.status]));
      li.append(meta);

      li.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
      li.addEventListener('click', () => choose(i));
      list.append(li);
    });

    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    updateActive();
  }

  function updateActive() {
    const input = $('search');
    document.querySelectorAll('#suggestions .suggestion').forEach((li, i) => {
      const on = i === state.active;
      li.classList.toggle('is-active', on);
      li.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) li.scrollIntoView({ block: 'nearest' });
    });
    if (state.active >= 0) input.setAttribute('aria-activedescendant', 'sugg-' + state.active);
    else input.removeAttribute('aria-activedescendant');
  }

  function closeSuggestions() {
    const list = $('suggestions');
    list.hidden = true;
    list.textContent = '';
    state.suggestions = [];
    state.active = -1;
    $('search').setAttribute('aria-expanded', 'false');
    $('search').removeAttribute('aria-activedescendant');
  }

  function choose(index) {
    const item = state.suggestions[index];
    if (!item) return;
    addCourse(item.course.code, item.faculty);
    $('search').value = '';
    closeSuggestions();
    $('search').focus();
  }

  function onSearchKey(e) {
    const open = !$('suggestions').hidden;
    if (e.key === 'ArrowDown' && open && state.suggestions.length) {
      e.preventDefault();
      state.active = (state.active + 1) % state.suggestions.length;
      updateActive();
    } else if (e.key === 'ArrowUp' && open && state.suggestions.length) {
      e.preventDefault();
      state.active = (state.active - 1 + state.suggestions.length) % state.suggestions.length;
      updateActive();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && state.active >= 0) choose(state.active);
    } else if (e.key === 'Escape') {
      if (open) closeSuggestions();
      else $('search').value = '';
    }
  }

  /* ---------- step 2: picked courses ---------- */

  function addCourse(code, onlyFaculty) {
    const course = state.byCode.get(code);
    if (!course || state.picked.includes(code)) return;
    state.picked.push(code);
    for (const s of course.sections) {
      if (onlyFaculty && s.faculty !== onlyFaculty) state.unchecked.add(s.id);
      else state.unchecked.delete(s.id);
    }
    renderPicked();
  }

  function removeCourse(code) {
    state.picked = state.picked.filter((c) => c !== code);
    const course = state.byCode.get(code);
    if (course) course.sections.forEach((s) => state.unchecked.delete(s.id));
    renderPicked();
  }

  function setAll(code, on) {
    const course = state.byCode.get(code);
    course.sections.forEach((s) => (on ? state.unchecked.delete(s.id) : state.unchecked.add(s.id)));
    renderPicked();
  }

  /** The matching lab or theory course, e.g. PHY107 <-> PHY107L. */
  function partnerOf(code) {
    const partner = code.endsWith('L') ? code.slice(0, -1) : code + 'L';
    return state.byCode.has(partner) && !state.picked.includes(partner) ? partner : null;
  }

  function renderPicked() {
    const wrap = $('picked');
    const focusedId = document.activeElement && document.activeElement.id;
    wrap.textContent = '';
    $('picked-empty').hidden = state.picked.length > 0;

    for (const code of state.picked) {
      const course = state.byCode.get(code);
      const shown = course.sections.filter((s) => !state.unchecked.has(s.id)).length;
      const card = el('article', 'course');
      card.setAttribute('aria-label', code);

      const head = el('div', 'course-head');
      const titleBox = el('div', 'course-title');
      const h = el('h3', null, code);
      titleBox.append(h);
      if (course.title) titleBox.append(el('span', 'course-name', course.title));
      if (STATUS_LABEL[course.status]) titleBox.append(el('span', 'tag tag-' + course.status, STATUS_LABEL[course.status]));
      head.append(titleBox);

      const tools = el('div', 'course-tools');
      tools.append(el('span', 'course-count', shown + ' of ' + course.sections.length + ' shown'));
      const toggle = el('button', 'btn-quiet', shown === course.sections.length ? 'Untick all' : 'Tick all');
      toggle.type = 'button';
      toggle.addEventListener('click', () => setAll(code, shown !== course.sections.length));
      const remove = el('button', 'btn-quiet btn-remove', 'Remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + code);
      remove.addEventListener('click', () => removeCourse(code));
      tools.append(toggle, remove);
      head.append(tools);
      card.append(head);

      const partner = partnerOf(code);
      if (partner) {
        const add = el('button', 'btn-link', 'Also add ' + partner + (partner.endsWith('L') ? ' (lab)' : ''));
        add.type = 'button';
        add.addEventListener('click', () => addCourse(partner));
        card.append(add);
      }

      const list = el('ul', 'sections');
      for (const s of course.sections) {
        const li = el('li', 'section' + (state.unchecked.has(s.id) ? ' is-off' : ''));
        const label = el('label');
        const box = el('input');
        box.type = 'checkbox';
        box.id = 'chk-' + s.id;
        box.checked = !state.unchecked.has(s.id);
        box.addEventListener('change', () => {
          if (box.checked) state.unchecked.delete(s.id);
          else state.unchecked.add(s.id);
          renderPicked();
        });
        label.append(box);
        label.append(el('span', 'sec-num', 'Section ' + s.section));
        label.append(el('span', 'sec-fac', s.faculty || 'TBA'));
        label.append(el('span', 'sec-time', s.time || 'Time TBA'));
        const seats =
          s.seatsTotal !== null && s.seatsTaken !== null ? s.seatsTaken + '/' + s.seatsTotal + ' seats' : '';
        const seatSpan = el('span', 'sec-seats' + (s.status === 'full' ? ' is-full' : ''), seats);
        label.append(seatSpan);
        li.append(label);
        list.append(li);
      }
      card.append(list);
      wrap.append(card);
    }

    // Keep keyboard focus on the checkbox that was just toggled.
    if (focusedId && focusedId.startsWith('chk-') && $(focusedId)) $(focusedId).focus();

    save();
    renderFilter();
  }

  /* ---------- step 3: filter ---------- */

  function keepIds() {
    const keep = new Set();
    for (const code of state.picked) {
      for (const s of state.byCode.get(code).sections) if (!state.unchecked.has(s.id)) keep.add(s.id);
    }
    return keep;
  }

  function renderFilter() {
    const keep = keepIds();
    if (!keep.size) {
      lock('step-filter', 'filter-locked-hint', 'filter-body');
      $('filter-locked-hint').textContent = state.picked.length
        ? 'Tick at least one section to get your filter.'
        : 'Add at least one course to get your filter.';
      return;
    }
    unlock('step-filter', 'filter-locked-hint', 'filter-body');

    const out = P.buildFilters(state.data.sections, keep, {
      format: state.format,
      semester: state.data.semester,
      date: new Date().toISOString().slice(0, 10),
      keptCodes: state.picked.filter((code) => state.byCode.get(code).sections.some((s) => keep.has(s.id))),
    });
    $('output').value = out.text;
    $('filter-summary').textContent =
      'Keeps ' +
      fmt(out.keptCount) +
      (out.keptCount === 1 ? ' section' : ' sections') +
      ' and hides the other ' +
      fmt(out.hiddenCount) +
      (state.format === 'compact' ? ', in one rule.' : ', in ' + fmt(out.ruleCount) + ' rules.');
    updateSubscribe();
  }

  function toast(message) {
    const t = $('toast');
    t.textContent = message;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.textContent = ''), 2500);
  }

  async function copyFilters() {
    const text = $('output').value;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = $('output');
      area.focus();
      area.select();
      const ok = document.execCommand && document.execCommand('copy');
      if (!ok) {
        toast('Press Ctrl+C to copy the selected filters.');
        return;
      }
    }
    toast('Copied. Paste it into My filters.');
  }

  function downloadFilters() {
    const blob = new Blob([$('output').value], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = 'advising-filter.txt';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Downloaded advising-filter.txt.');
  }

  function updateSubscribe() {
    const input = $('list-url');
    const link = $('subscribe-link');
    const error = $('list-url-error');
    const value = input.value.trim();
    error.hidden = true;
    link.hidden = true;
    if (!value) return;
    const title = 'NSU advising' + (state.data && state.data.semester ? ' (' + state.data.semester + ')' : '');
    const href = P.subscribeLink(value, title);
    if (!href) {
      error.textContent = 'Paste a full link that starts with https://';
      error.hidden = false;
      return;
    }
    link.href = href;
    link.hidden = false;
  }

  /* ---------- repo link ---------- */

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

  /* ---------- wiring ---------- */

  function init() {
    const drop = $('drop');
    const fileInput = $('file-input');
    fileInput.addEventListener('change', () => loadFile(fileInput.files[0]));
    ['dragenter', 'dragover'].forEach((type) =>
      drop.addEventListener(type, (e) => {
        e.preventDefault();
        drop.classList.add('is-over');
      })
    );
    ['dragleave', 'drop'].forEach((type) =>
      drop.addEventListener(type, (e) => {
        e.preventDefault();
        drop.classList.remove('is-over');
      })
    );
    drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));
    $('reload-btn').addEventListener('click', resetLoad);

    const search = $('search');
    search.addEventListener('input', renderSuggestions);
    search.addEventListener('keydown', onSearchKey);
    search.addEventListener('focus', () => search.value.trim() && renderSuggestions());
    search.addEventListener('blur', () => setTimeout(closeSuggestions, 100));

    document.querySelectorAll('input[name="format"]').forEach((radio) =>
      radio.addEventListener('change', () => {
        state.format = radio.value;
        save();
        renderFilter();
      })
    );
    $('copy-btn').addEventListener('click', copyFilters);
    $('download-btn').addEventListener('click', downloadFilters);
    $('list-url').addEventListener('input', updateSubscribe);
    $('subscribe-host-note').hidden = location.hostname.endsWith('.github.io');

    const url = repoUrl();
    if (url) {
      $('repo-link').href = url;
      $('repo-link-wrap').hidden = false;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
