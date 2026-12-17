<div align="center">

# Advising uBlock

**See only the NSU course sections you plan to take.**

[![Tests](https://github.com/UpperPanda1/advising-ublock/actions/workflows/test.yml/badge.svg)](https://github.com/UpperPanda1/advising-ublock/actions/workflows/test.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/UpperPanda1/advising-ublock)](https://github.com/UpperPanda1/advising-ublock/commits/main)
[![Stars](https://img.shields.io/github/stars/UpperPanda1/advising-ublock?style=flat)](https://github.com/UpperPanda1/advising-ublock/stargazers)
![Views](https://visitor-badge.laobi.icu/badge?page_id=UpperPanda1.advising-ublock)

[**Open the site →**](https://upperpanda1.github.io/advising-ublock/)

<img src="docs/screenshot.png" alt="Choosing courses on the Advising uBlock site, shown with sample data" width="800">

</div>

A small static website that turns a saved NSU advising page into a
[uBlock Origin](https://github.com/gorhill/uBlock) filter list. The filter
hides every course section you don't need on `advising.northsouth.edu`, so the
course list shows only what you plan to take.

Everything runs in the browser. The saved page is never uploaded, and the site
has no server, analytics or tracking.

## Using it

1. Sign in to the advising site, open the page with the full course list and
   save it with <kbd>Ctrl</kbd>+<kbd>S</kbd> as **Webpage, Complete**.
2. Open the site and drop the saved `.htm` file on it.
3. Type a course code, title or faculty initials (for example `CSE115` or
   `MOJ`) and pick from the suggestions. Untick any section you want hidden.
4. Copy the filter and paste it into uBlock Origin's Dashboard, **My filters**,
   then **Apply changes**. You can also download a `.txt` and use **Import and
   append** in the same tab.

The generated rules look like this, one per hidden section:

```
advising.northsouth.edu##tr#clistPHY1071
advising.northsouth.edu##tr#clistPHY107L1
```

There's also a compact style that writes one rule hiding every row except the
ones you kept:

```
advising.northsouth.edu##tr[id^="clist"]:not(#clistCSE2732):not(#clistMAT1201)
```

## Subscribe links and why copying comes first

uBlock Origin opens a native "subscribe to this list" dialog when you click an
`abp:subscribe?location=…&title=…` link, but two limits apply
([`subscriber.js`](https://github.com/gorhill/uBlock/blob/master/src/js/scriptlets/subscriber.js)
and the [manifest](https://github.com/gorhill/uBlock/blob/master/platform/chromium/manifest.json)):

- uBlock only listens for these clicks on a few sites, including `github.com`
  and `*.github.io`. GitHub Pages at the default `github.io` address qualifies;
  a custom domain would not.
- `location` must be an `http(s)://` (or `file://`) address. `data:` and
  `blob:` links are ignored, so a list generated in the browser can't be
  subscribed to directly.

So the site's main path is **My filters** (copy, or download and import). For
people who want a subscription, the page builds the `abp:subscribe` button once
they paste the raw link of the list hosted somewhere public, such as a secret
GitHub Gist. uBlock then refreshes it on its own schedule.

## Deploying to GitHub Pages

The site is plain files with relative paths, so it works from any folder.

1. In the repository, open **Settings → Pages**.
2. Under **Build and deployment**, pick **Deploy from a branch**, branch
   `main`, folder `/ (root)`, and save.
3. The site appears at `https://<owner>.github.io/advising-ublock/`.

GitHub Pages on a private repository needs a paid GitHub plan. On a free plan
the repository has to be public.

`.nojekyll` is included so GitHub serves the files as they are.

## Development

```
npm install   # installs jsdom for the tests
npm test
```

- `assets/js/parser.js` reads the course rows and builds filters. It runs in
  the browser and in Node.
- `assets/js/app.js` is the page logic.
- `tests/fixtures/sample-advising.htm` is a small, made-up page in the same
  shape as a real one. Don't commit real saved pages: they contain the
  student's name, ID and CGPA. `.gitignore` blocks `Advising*.htm`.

To preview locally, serve the folder, for example `npx serve .`, and open the
address it prints.

### What the parser reads

Each section on the advising page is a row like:

```html
<tr id="clistACT2011" class="cstat0">
  <td onclick="addNewCourses('ACT201', '', '3.0', '19500', '1', '22', '10', 'AWKM', '40', '0', '0', '', '')">ACT201.1</td>
  <td>0(40)</td>
</tr>
```

The `addNewCourses` arguments give the course code, title, credits, section,
time slot, faculty initials and seats. Time slots come from the page's
`timeArray[...]` script. The row class matches the page's legend: `cstat2`
prerequisite not done, `cstat3` advised, `cstat4` course done, `cstat1`
section full. The parser splits the arguments as text and never runs the
page's scripts.

## License

GPL-3.0. Not affiliated with or endorsed by North South University.
