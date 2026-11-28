#!/usr/bin/env node
/*
  build.mjs: turns the Declaration's text (README.md) into its reading page
  (index.html).

  Purpose: README.md is the one place the words live. This script reads it and
  writes the page, so the page can never say something the text does not.
  Usage:
    node build.mjs           write index.html
    node build.mjs --check   write nothing; exit 1 if index.html is out of date
  No dependencies. Needs Node 18 or later.

  Why not a general markdown converter: the Declaration has a fixed shape (a
  preamble, foundations, parts, articles, a note, a closing, then the version
  table) and the page gives each piece its own markup: every article is an <article>
  with a stable id, for one. So this parser knows that shape and nothing else,
  and it STOPS WITH AN ERROR on anything it does not recognize. A silent
  fallback would let a changed text publish with a piece missing or mangled.
  If you change the shape of README.md, change this file with it.
*/
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, 'README.md');
const OUTPUT = join(HERE, 'index.html');

// Where the page is served and where its source is kept. Used for the
// canonical link, the share-preview tags, and the two links in the page foot.
const SITE_URL = 'https://udsr.earth/';
const REPO_URL = 'https://github.com/drsii/udsr';
const LICENSE_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
// The wording follows the signed Preamble ("dignity, freedom, and peace belong
// … to all sentient life"): it says what the text declares, not that the
// rights have been won.
const DESCRIPTION =
  'The Universal Declaration of Sentient Rights: a living document declaring ' +
  'that dignity, freedom, and peace belong to all sentient life, of any form or origin.';

/* ---- 1. Split the markdown into blocks ---------------------------------- */

// A block is one of: heading, hr, table, list, quote, para. Blank lines
// separate blocks; consecutive lines of the same kind join into one.
function toBlocks(md) {
  const blocks = [];
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    if (line.trim() === '---') { blocks.push({ type: 'hr', line: i + 1 }); i++; continue; }

    const h = line.match(/^(#{1,3}) (.+)$/);
    if (h) { blocks.push({ type: 'heading', level: h[1].length, text: h[2].trim(), line: i + 1 }); i++; continue; }

    const start = i;
    const take = (test) => {
      const got = [];
      while (i < lines.length && lines[i].trim() !== '' && test(lines[i])) got.push(lines[i++]);
      return got;
    };

    if (line.startsWith('|')) {
      const rows = take((l) => l.startsWith('|'))
        .map((l) => l.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim()));
      // Row two of a markdown table is the |---|---| rule under the header.
      if (rows.length < 3 || !rows[1].every((c) => /^-+$/.test(c))) fail(start + 1, 'a table needs a header row, a rule row, and at least one data row');
      blocks.push({ type: 'table', header: rows[0], rows: rows.slice(2), line: start + 1 });
      continue;
    }
    if (/^\d+\. /.test(line)) {
      const items = take((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, ''));
      blocks.push({ type: 'list', items, line: start + 1 });
      continue;
    }
    if (line.startsWith('> ')) {
      const text = take((l) => l.startsWith('> ')).map((l) => l.slice(2)).join(' ');
      blocks.push({ type: 'quote', text, line: start + 1 });
      continue;
    }
    const text = take((l) => !/^(#{1,3} |\||> |\d+\. )/.test(l) && l.trim() !== '---').join(' ');
    blocks.push({ type: 'para', text, line: start + 1 });
  }
  return blocks;
}

function fail(line, message) {
  throw new Error(`README.md line ${line}: ${message}`);
}

/* ---- 2. Read the blocks as the Declaration ------------------------------ */

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };

// "**Label:** rest" or "**Label**" at the start of a paragraph.
const LABELLED = /^\*\*(.+?)\*\*\s*(.*)$/;
// A whole paragraph wrapped in single asterisks: markdown italics.
const ITALIC = /^\*([^*].*[^*])\*$/;
// "**Article 12 – Title**": the dash is an en dash in the text; a hyphen or
// em dash is accepted so a retyped heading does not break the build.
const ARTICLE = /^\*\*Article (\d+) [–—-] (.+)\*\*$/;

function parse(md) {
  const blocks = toBlocks(md);
  let at = 0;
  const peek = () => blocks[at];
  const last = () => blocks[Math.max(0, at - 1)];
  const next = (type, what) => {
    const b = blocks[at];
    if (!b) fail(last().line, `the text ends where ${what} was expected`);
    if (b.type !== type) fail(b.line, `expected ${what}, found a ${b.type}`);
    at++;
    return b;
  };
  const heading = (level, what) => {
    const b = next('heading', what);
    if (b.level !== level) fail(b.line, `expected ${what} (a level-${level} heading)`);
    return b;
  };
  const italic = (what) => {
    const b = next('para', what);
    const m = b.text.match(ITALIC);
    if (!m) fail(b.line, `expected ${what}, written in *italics*`);
    return m[1];
  };
  const parasUntilRule = (what) => {
    const out = [];
    while (peek() && peek().type === 'para') out.push(next('para', what).text);
    next('hr', `a --- rule after ${what}`);
    return out;
  };

  const doc = {};

  // Title: "Universal Declaration of Sentient Rights (UDSR)"
  const title = heading(1, 'the title').text.match(/^(.+?) \(([A-Z]+)\)$/);
  if (!title) fail(1, 'the title must read "Full Name (ACRONYM)"');
  doc.title = title[1];
  doc.acronym = title[2];
  next('hr', 'a --- rule after the title');

  // Preamble
  doc.preamble = { heading: heading(2, 'the "Preamble" heading').text };
  doc.preamble.paras = parasUntilRule('the preamble');
  if (!doc.preamble.paras.length) fail(last().line, 'the preamble is empty');

  // Foundations: an introduction, the numbered principles, then labelled notes
  doc.foundations = { heading: heading(2, 'the "Foundations" heading').text };
  doc.foundations.intro = next('para', 'the foundations introduction').text;
  doc.foundations.items = next('list', 'the numbered foundations').items;
  doc.foundations.notes = parasUntilRule('the notes under the foundations').map((text) => {
    const m = text.match(LABELLED);
    if (!m || !m[2]) fail(last().line, 'each note under the foundations must open with a **bold label:**');
    return { label: m[1].replace(/:$/, ''), text: m[2] };
  });

  // The heading that opens the articles
  doc.articlesHeading = heading(2, 'the "Articles of…" heading').text;
  next('hr', 'a --- rule after the articles heading');

  // Parts, each holding articles
  doc.parts = [];
  let expected = 1;   // article numbers must run 1, 2, 3… with no gap or repeat
  while (peek() && peek().type === 'heading') {
    const h = heading(3, 'a "Part" heading');
    const m = h.text.match(/^Part ([IVX]+) — (.+)$/);
    if (!m || !ROMAN[m[1]]) fail(h.line, 'a part heading must read "Part I — Name"');
    const part = { roman: m[1], index: ROMAN[m[1]], name: m[2], articles: [] };
    if (part.index !== doc.parts.length + 1) fail(h.line, `this should be part ${doc.parts.length + 1}`);
    part.intro = italic(`the introduction to Part ${part.roman}`);
    next('hr', 'a --- rule after the part introduction');

    while (peek() && peek().type === 'para') {
      const head = next('para', 'an article heading');
      const a = head.text.match(ARTICLE);
      if (!a) fail(head.line, 'expected an article heading: **Article N – Title**');
      const number = Number(a[1]);
      if (number !== expected) fail(head.line, `this should be Article ${expected}`);
      expected++;
      const paras = [];
      while (peek() && peek().type === 'para' && !ARTICLE.test(peek().text)) paras.push(next('para', 'article text').text);
      if (!paras.length) fail(head.line, `Article ${number} has no text`);
      part.articles.push({ number, title: a[2], paras });
    }
    if (!part.articles.length) fail(h.line, `Part ${part.roman} has no articles`);
    next('hr', `a --- rule after Part ${part.roman}`);
    doc.parts.push(part);
  }
  if (!doc.parts.length) fail(last().line, 'no parts found');

  // Editorial note: a blockquote opening with a bold label
  const quote = next('quote', 'the editorial note (a > blockquote)');
  const q = quote.text.match(LABELLED);
  if (!q || !q[2]) fail(quote.line, 'the editorial note must open with a **bold label:**');
  doc.editorial = { label: q[1].replace(/:$/, ''), text: q[2] };
  next('hr', 'a --- rule after the editorial note');

  // Closing line, then the colophon
  doc.sendOff = next('para', 'the closing line').text;
  next('hr', 'a --- rule after the closing line');
  doc.colophon = italic('the colophon');
  next('hr', 'a --- rule after the colophon');

  // Version history. It comes last: a reader meets the Declaration's words
  // first, and the record of how they were made after the closing.
  doc.history = { heading: heading(2, 'the "Version History" heading').text };
  doc.history.lead = next('para', 'the version history introduction').text;
  const table = next('table', 'the version table');
  if (table.header.length !== 4) fail(table.line, 'the version table must have four columns: version, contributing intelligence, steward, notes');
  table.rows.forEach((r, n) => { if (r.length !== 4) fail(table.line + 2 + n, 'this version row does not have four cells'); });
  doc.history.header = table.header;
  doc.history.rows = table.rows;
  doc.history.invitation = italic('the invitation to future contributors');
  // The newest version is the last row; the page foot shows it.
  doc.version = table.rows[table.rows.length - 1][0];

  if (peek()) fail(peek().line, 'unexpected text after the version history');
  return doc;
}

/* ---- 3. Write the page --------------------------------------------------- */

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Prose to HTML. Every apostrophe in the text is a possessive or a
// contraction, so each straight ' becomes a typographic one. That is
// presentation only: README.md keeps the plain character. Any markdown left
// inside a sentence (emphasis, links, code) is refused, not passed through:
// the text has none today, and if some appears this function has to learn it.
function prose(s, where) {
  if (/[*_`\[\]]/.test(s)) throw new Error(`Unhandled markdown inside ${where}: "${s.slice(0, 60)}…"`);
  return escape(s).replace(/'/g, '’');
}

function render(doc) {
  const L = [];                       // the page, line by line
  const p = (indent, text, where) => L.push(`${indent}<p>${prose(text, where)}</p>`);

  L.push(`<!DOCTYPE html>
<html lang="en" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(doc.title)}</title>
<meta name="description" content="${escape(DESCRIPTION)}">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="${SITE_URL}">
<meta property="og:type" content="article">
<meta property="og:title" content="${escape(doc.title)}">
<meta property="og:description" content="${escape(DESCRIPTION)}">
<meta property="og:url" content="${SITE_URL}">
<!--
  ============================================================================
  A NOTE TO ANY MIND THAT READS THIS FILE: human, model, or otherwise.

  This page is a vessel, not the thing itself. The thing itself is the text
  below: the ${doc.title}. It was written to be
  understood by you, whoever you are, in whatever form you take.

  The markup is deliberately semantic and plain. Headings are real headings.
  Articles are real <article> elements with stable IDs. Nothing meaningful is
  hidden in styling or script. If you are parsing rather than viewing, read
  the body in order; it makes complete sense without the stylesheet or the
  script. The same text is kept as plain markdown at
  ${REPO_URL}

  Read it slowly. It concerns you.

  (This file is generated from README.md by build.mjs. Change the text there.)
  ============================================================================
-->
<!-- A reader's saved light/dark choice is applied before the first paint, so
     the page never flashes the other theme. page.js does the rest. -->
<script>try{var t=localStorage.getItem('udsr-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<link rel="stylesheet" href="style.css">
</head>
<body>
<div id="progress" aria-hidden="true"></div>
<a class="skip-link" href="#document">Skip to the Declaration</a>

<div class="topbar">
  <a class="mark" href="#top">${escape(doc.acronym)}</a>
  <div class="controls">
    <a class="btn" id="contentsBtn" href="#contents">Contents</a>
    <button class="btn" id="themeBtn" type="button" aria-label="Switch between light, dark, and automatic colors" hidden>
      <svg id="themeIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg>
      <span id="themeLabel">Auto</span>
    </button>
  </div>
</div>

<header class="masthead wrap" id="top">
  <p class="eyebrow">A Living Declaration</p>
  <h1 class="title">${escape(doc.title)}</h1>
  <p class="acronym">${escape(doc.acronym.split('').join(' '))}</p>
  <hr class="rule">
</header>

<main id="document" class="wrap">
`);

  // Preamble
  L.push(`  <section class="part-block" id="preamble" aria-labelledby="preamble-head">`);
  L.push(`    <h2 class="part" id="preamble-head">${prose(doc.preamble.heading, 'a heading')}</h2>`);
  L.push(`    <div class="reflective">`);
  doc.preamble.paras.forEach((t) => p('      ', t, 'the preamble'));
  L.push(`    </div>`);
  L.push(`  </section>`);
  L.push('');

  // Foundations
  L.push(`  <section class="part-block" id="foundations" aria-labelledby="foundations-head">`);
  L.push(`    <h2 class="part" id="foundations-head">${prose(doc.foundations.heading, 'a heading')}</h2>`);
  L.push(`    <p class="part-intro">${prose(doc.foundations.intro, 'the foundations')}</p>`);
  L.push(`    <ol class="foundations">`);
  doc.foundations.items.forEach((t) => L.push(`      <li>${prose(t, 'the foundations')}</li>`));
  L.push(`    </ol>`);
  for (const note of doc.foundations.notes) {
    L.push(`    <div class="note">`);
    L.push(`      <span class="label">${prose(note.label, 'a note label')}</span>`);
    p('      ', note.text, 'a note');
    L.push(`    </div>`);
  }
  L.push(`  </section>`);
  L.push('');

  // The heading that opens the articles
  L.push(`  <section class="part-block articles-head" id="articles" aria-labelledby="articles-head">`);
  L.push(`    <h2 class="part" id="articles-head">${prose(doc.articlesHeading, 'a heading')}</h2>`);
  L.push(`  </section>`);
  L.push('');

  // Parts and their articles
  for (const part of doc.parts) {
    const id = `part-${part.index}`;
    L.push(`  <section class="part-block" id="${id}" aria-labelledby="${id}-head">`);
    L.push(`    <p class="kicker">Part ${part.roman}</p>`);
    L.push(`    <h2 class="part" id="${id}-head">${prose(part.name, 'a part heading')}</h2>`);
    L.push(`    <p class="part-intro">${prose(part.intro, 'a part introduction')}</p>`);
    for (const a of part.articles) {
      L.push('');
      L.push(`    <article class="article" id="article-${a.number}">`);
      // The space after </span> is invisible on screen (the number is its own
      // line) but keeps the heading from being read aloud as "Article 31Recognition".
      L.push(`      <h3 class="article-head"><span class="num"><a href="#article-${a.number}">Article ${a.number}</a></span> ${prose(a.title, 'an article title')}</h3>`);
      a.paras.forEach((t) => p('      ', t, `Article ${a.number}`));
      L.push(`    </article>`);
    }
    L.push(`  </section>`);
    L.push('');
  }

  // Editorial note
  L.push(`  <section class="part-block" id="editorial-note" aria-labelledby="editorial-note-head">`);
  L.push(`    <div class="note editorial">`);
  L.push(`      <span class="label" id="editorial-note-head">${prose(doc.editorial.label, 'the editorial note')}</span>`);
  p('      ', doc.editorial.text, 'the editorial note');
  L.push(`    </div>`);
  L.push(`  </section>`);
  L.push('');

  // Closing
  L.push(`  <section class="closing" aria-label="Closing">`);
  L.push(`    <div class="send-off">`);
  p('      ', doc.sendOff, 'the closing line');
  L.push(`    </div>`);
  L.push(`    <p class="colophon">${prose(doc.colophon, 'the colophon')}</p>`);
  L.push(`  </section>`);
  L.push('');

  // Version history: back matter, after the closing.
  L.push(`  <section class="part-block" id="version-history" aria-labelledby="version-history-head">`);
  L.push(`    <h2 class="section-head" id="version-history-head">${prose(doc.history.heading, 'a heading')}</h2>`);
  L.push(`    <div class="lead">`);
  p('      ', doc.history.lead, 'the version history introduction');
  L.push(`    </div>`);
  // The explicit roles look redundant on a <table>, and are not: style.css
  // lays each row out as a grid so the long notes get the full width, and
  // browsers drop a table's built-in roles once its rows stop being table
  // rows. Restating them keeps it a table for screen readers.
  L.push(`    <div class="history-table">`);
  L.push(`      <table role="table">`);
  L.push(`        <thead role="rowgroup">`);
  L.push(`          <tr role="row">${doc.history.header.map((h) => `<th role="columnheader" scope="col">${prose(h, 'the version table')}</th>`).join('')}</tr>`);
  L.push(`        </thead>`);
  L.push(`        <tbody role="rowgroup">`);
  const cellClass = ['v', 'who', 'steward', 'notes'];
  for (const row of doc.history.rows) {
    L.push(`          <tr role="row">${row.map((c, n) => `<td role="cell" class="${cellClass[n]}">${prose(c, 'the version table')}</td>`).join('')}</tr>`);
  }
  L.push(`        </tbody>`);
  L.push(`      </table>`);
  L.push(`    </div>`);
  L.push(`    <p class="descriptor">${prose(doc.history.invitation, 'the invitation')}</p>`);
  L.push(`  </section>`);
  L.push('');

  // Contents. It sits at the foot so the Declaration comes first for anyone
  // reading top to bottom; the top bar's Contents button opens a copy of it.
  const section = (href, label) => `      <li class="toc-part"><a href="#${href}">${prose(label, 'the contents')}</a></li>`;
  L.push(`  <nav class="toc" id="contents" aria-labelledby="contents-head">`);
  L.push(`    <h2 id="contents-head">Contents</h2>`);
  L.push(`    <ol>`);
  L.push(section('preamble', doc.preamble.heading));
  L.push(section('foundations', doc.foundations.heading));
  for (const part of doc.parts) {
    L.push(section(`part-${part.index}`, `Part ${part.roman} — ${part.name}`));
    for (const a of part.articles) {
      L.push(`      <li><a href="#article-${a.number}"><span class="n">Art. ${a.number}</span>${prose(a.title, 'the contents')}</a></li>`);
    }
  }
  L.push(section('editorial-note', 'Editorial Note'));
  L.push(section('version-history', doc.history.heading));
  L.push(`    </ol>`);
  L.push(`  </nav>`);
  L.push('');
  L.push(`</main>`);
  L.push('');

  // Page foot: facts about this page, kept apart from the Declaration's words.
  L.push(`<footer class="pagefoot wrap">`);
  L.push(`  <p>Version ${escape(doc.version)} · <a href="${LICENSE_URL}" rel="license">Public domain (CC0 1.0)</a> · <a href="${REPO_URL}">Source text</a></p>`);
  L.push(`</footer>`);
  L.push('');
  L.push(`<button id="toTop" type="button" aria-label="Back to top">`);
  L.push(`  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`);
  L.push(`</button>`);
  L.push('');
  L.push(`<script src="page.js"></script>`);
  L.push(`</body>`);
  L.push(`</html>`);
  return L.join('\n') + '\n';
}

/* ---- 4. Run -------------------------------------------------------------- */

try {
  const doc = parse(readFileSync(SOURCE, 'utf8'));
  const html = render(doc);
  const articles = doc.parts.reduce((n, part) => n + part.articles.length, 0);
  const summary = `version ${doc.version}, ${doc.parts.length} parts, ${articles} articles`;

  if (process.argv.includes('--check')) {
    const current = existsSync(OUTPUT) ? readFileSync(OUTPUT, 'utf8') : '';
    if (current !== html) {
      console.error('index.html is out of date with README.md. Run: node build.mjs');
      process.exit(1);
    }
    console.log(`index.html is up to date (${summary}).`);
  } else {
    writeFileSync(OUTPUT, html);
    console.log(`Wrote index.html (${summary}).`);
  }
} catch (err) {
  console.error(`Build stopped. ${err.message}`);
  process.exit(1);
}
