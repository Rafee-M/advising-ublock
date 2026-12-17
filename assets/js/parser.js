/*
 * Parser and filter builder for saved NSU advising pages.
 *
 * Works in the browser (exposed as window.AdvisingParser) and in Node
 * (module.exports) so it can be tested without a browser.
 *
 * Every course section on the advising page is a table row like:
 *   <tr id="clistACT2011" class="cstat0">
 *     <td onclick="addNewCourses('ACT201', '', '3.0', '19500', '1', '22', '10',
 *                               'AWKM', '40', '0', '0', '', '')">ACT201.1</td>
 *     <td ...>0(40)</td> ...
 *   </tr>
 * addNewCourses(courseCode, courseTitle, courseCredit, courseFee, section,
 *               roomID, timeID, faculty, totalSeat, takenSeat, status,
 *               finalExamStart, finalExamEnd)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.AdvisingParser = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DOMAIN = 'advising.northsouth.edu';
  const ROW_ID_PREFIX = 'clist';

  // Row class "cstatN" as coloured by the advising page's own legend.
  const STATUS_BY_CLASS = {
    cstat0: 'open',
    cstat1: 'full',
    cstat2: 'prereq',
    cstat3: 'advised',
    cstat4: 'done',
  };

  /**
   * Split the argument list of a JavaScript call written in an HTML
   * attribute, e.g. "'ACT201', '', '3.0', 10" -> ['ACT201', '', '3.0', '10'].
   * Handles single and double quotes and backslash escapes. Never evaluates.
   */
  function splitJsArgs(src) {
    const args = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
      while (i < n && /[\s,]/.test(src[i])) i++;
      if (i >= n) break;
      const ch = src[i];
      if (ch === "'" || ch === '"') {
        let out = '';
        i++;
        while (i < n && src[i] !== ch) {
          if (src[i] === '\\' && i + 1 < n) {
            out += src[i + 1];
            i += 2;
          } else {
            out += src[i++];
          }
        }
        i++; // closing quote
        args.push(out);
      } else {
        let out = '';
        while (i < n && src[i] !== ',') out += src[i++];
        args.push(out.trim());
      }
    }
    return args;
  }

  /** Arguments of the first call to `fnName(...)` inside `text`, or null. */
  function callArgs(text, fnName) {
    if (!text) return null;
    const start = text.indexOf(fnName + '(');
    if (start === -1) return null;
    let i = start + fnName.length + 1;
    let quote = null;
    let body = '';
    for (; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === '\\') {
          body += c + (text[i + 1] || '');
          i++;
          continue;
        }
        if (c === quote) quote = null;
      } else if (c === "'" || c === '"') {
        quote = c;
      } else if (c === ')') {
        return splitJsArgs(body);
      }
      body += c;
    }
    return null;
  }

  function toInt(value) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : null;
  }

  /** Read `timeArray[n] = '...'` entries and the semester name from page scripts. */
  function readPageScripts(doc) {
    const times = {};
    let semester = '';
    const scripts = doc.querySelectorAll('script');
    const timeRe = /timeArray\[(\d+)\]\s*=\s*(['"])(.*?)\2/g;
    for (const script of scripts) {
      const text = script.textContent || '';
      if (text.indexOf('timeArray') !== -1) {
        let m;
        timeRe.lastIndex = 0;
        while ((m = timeRe.exec(text))) times[m[1]] = m[3].trim();
      }
      if (!semester) {
        const s = /semesterName\s*=\s*(['"])(.*?)\1/.exec(text);
        if (s) semester = s[2].trim();
      }
    }
    return { times, semester };
  }

  /**
   * Parse a Document (from DOMParser or jsdom) of a saved advising page.
   * Returns { semester, sections, courses, duplicateRows }.
   * Personal details on the page (name, ID, CGPA) are never read.
   */
  function parseDocument(doc) {
    const { times, semester } = readPageScripts(doc);
    const rows = doc.querySelectorAll('tr[id^="' + ROW_ID_PREFIX + '"]');
    const sections = [];
    const seen = new Set();
    let duplicateRows = 0;

    for (const row of rows) {
      const id = row.getAttribute('id') || '';
      const rowKey = id.slice(ROW_ID_PREFIX.length);
      if (!rowKey) continue;

      let args = null;
      for (const el of row.querySelectorAll('[onclick]')) {
        args = callArgs(el.getAttribute('onclick'), 'addNewCourses');
        if (args) break;
      }
      let tip = null;
      for (const el of row.querySelectorAll('[onclick]')) {
        tip = callArgs(el.getAttribute('onclick'), 'displayToolTip');
        if (tip) break;
      }

      const firstCell = row.querySelector('td');
      const label = firstCell ? firstCell.textContent.trim() : '';
      const dot = label.lastIndexOf('.');

      let code = args && args[0] ? args[0] : dot > 0 ? label.slice(0, dot) : '';
      let section = args && args[4] ? args[4] : dot > 0 ? label.slice(dot + 1) : '';
      if (!code) continue; // not a course row
      code = code.trim().toUpperCase();
      section = String(section).trim();

      const timeId = args ? args[6] : tip ? tip[3] : '';
      const faculty = ((args && args[7]) || (tip && tip[4]) || '').trim();
      const className = (row.getAttribute('class') || '').split(/\s+/).find((c) => /^cstat\d+$/.test(c)) || '';

      let seatsTotal = args ? toInt(args[8]) : null;
      let seatsTaken = args ? toInt(args[9]) : null;
      if (seatsTotal === null || seatsTaken === null) {
        const seatCell = row.querySelectorAll('td')[1];
        const m = seatCell && /(\d+)\s*\((\d+)\)/.exec(seatCell.textContent);
        if (m) {
          seatsTaken = toInt(m[1]);
          seatsTotal = toInt(m[2]);
        }
      }

      let status = STATUS_BY_CLASS[className] || 'open';
      if (status === 'open' && seatsTotal && seatsTaken !== null && seatsTaken >= seatsTotal) {
        status = 'full';
      }

      // The page sometimes lists the same section twice. Two different
      // sections could also share an id (e.g. "CSE4991" + "1" and
      // "CSE499" + "11"); both are kept, and the filter treats them as one row id.
      const key = id + '|' + code + '|' + section;
      if (seen.has(key)) {
        duplicateRows++;
        continue;
      }
      seen.add(key);
      sections.push({
        id,
        code,
        section,
        title: ((args && args[1]) || (tip && tip[1]) || '').trim(),
        credit: args ? args[2] : '',
        faculty: faculty && faculty.toUpperCase() !== 'TBA' ? faculty : '',
        timeId: timeId || '',
        time: timeId && times[timeId] && times[timeId] !== 'TBA' ? times[timeId] : '',
        seatsTaken,
        seatsTotal,
        status,
      });
    }

    return { semester, sections, courses: groupCourses(sections), duplicateRows };
  }

  function sectionSortKey(s) {
    const n = parseInt(s.section, 10);
    return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
  }

  /** Group sections by course code, keeping the advising page's order. */
  function groupCourses(sections) {
    const byCode = new Map();
    for (const s of sections) {
      let course = byCode.get(s.code);
      if (!course) {
        course = { code: s.code, title: '', credit: s.credit, sections: [], status: s.status };
        byCode.set(s.code, course);
      }
      if (!course.title && s.title) course.title = s.title;
      course.sections.push(s);
    }
    for (const course of byCode.values()) {
      course.sections.sort((a, b) => sectionSortKey(a) - sectionSortKey(b) || a.section.localeCompare(b.section));
      // A course's personal status (done / prereq / advised) is the same on all
      // of its rows; "advised" on any row wins so it stands out.
      const statuses = new Set(course.sections.map((s) => s.status));
      course.status = statuses.has('advised')
        ? 'advised'
        : statuses.has('done')
          ? 'done'
          : statuses.has('prereq')
            ? 'prereq'
            : 'open';
    }
    return Array.from(byCode.values());
  }

  /** Parse raw HTML text. Needs a DOMParser (browser) or pass one in. */
  function parseHtml(html, DOMParserImpl) {
    const Impl = DOMParserImpl || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    if (!Impl) throw new Error('No DOMParser available');
    const doc = new Impl().parseFromString(html, 'text/html');
    return parseDocument(doc);
  }

  /** CSS id selector for a row id; ids on this page are plain letters and digits. */
  function idSelector(id) {
    if (/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) return '#' + id;
    return '[id="' + id.replace(/["\\]/g, '\\$&') + '"]';
  }

  function cleanComment(text) {
    return String(text || '').replace(/[\r\n]+/g, ' ').replace(/[^\w\s.,()+\-/:]/g, '').trim();
  }

  /**
   * Build the uBlock filter list.
   * keepIds: Set of row ids that stay visible. Every other section is hidden.
   * format: 'rows' (one rule per hidden section) or 'compact' (one rule).
   */
  function buildFilters(sections, keepIds, options) {
    const opts = Object.assign({ format: 'rows', semester: '', date: '', keptCodes: [] }, options);
    // Rules work on row ids, so count each id once.
    const uniqueIds = [];
    const seenIds = new Set();
    for (const s of sections) {
      if (!seenIds.has(s.id)) {
        seenIds.add(s.id);
        uniqueIds.push(s.id);
      }
    }
    const hidden = uniqueIds.filter((id) => !keepIds.has(id));
    const kept = uniqueIds.filter((id) => keepIds.has(id));
    const header = [
      '! Title: NSU advising course filter' + (opts.semester ? ' (' + cleanComment(opts.semester) + ')' : ''),
      opts.date ? '! Generated: ' + cleanComment(opts.date) : null,
      opts.keptCodes.length ? '! Keeps: ' + opts.keptCodes.map(cleanComment).join(', ') : null,
    ].filter(Boolean);

    let rules;
    if (opts.format === 'compact') {
      rules = kept.length
        ? [DOMAIN + '##tr[id^="' + ROW_ID_PREFIX + '"]' + kept.map((id) => ':not(' + idSelector(id) + ')').join('')]
        : [];
    } else {
      rules = hidden.map((id) => DOMAIN + '##tr' + idSelector(id));
    }
    return {
      text: header.concat(rules).join('\n') + '\n',
      ruleCount: rules.length,
      hiddenCount: hidden.length,
      keptCount: kept.length,
    };
  }

  /**
   * A one-click subscribe link. uBlock Origin only follows these links on
   * certain sites (github.io pages among them) and only for lists hosted at
   * an http(s) address, so a list made in the browser has to be hosted first.
   */
  function subscribeLink(listUrl, title) {
    let url;
    try {
      url = new URL(listUrl);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return (
      'abp:subscribe?location=' + encodeURIComponent(url.href) + '&title=' + encodeURIComponent(title || 'NSU advising course filter')
    );
  }

  return {
    DOMAIN,
    splitJsArgs,
    callArgs,
    parseDocument,
    parseHtml,
    groupCourses,
    buildFilters,
    subscribeLink,
    idSelector,
  };
});
