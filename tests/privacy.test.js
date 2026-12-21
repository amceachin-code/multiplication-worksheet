// Tests that hold the site to what privacy/index.html promises: the pages load
// nothing from other sites, the scripts make no network calls and set no
// cookies, and the storage keys the privacy page lists are the ones the pages
// use. These read the files as text, so a change that breaks a promise fails
// here before it ships. Run with: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const WORKSHEET_PAGES = ["index.html", "division/index.html", "color-by-number/index.html"];
const PAGES = [...WORKSHEET_PAGES, "privacy/index.html"];
// Every Color by Number picture is a script too.
const PICTURES = fs.readdirSync(path.join(root, "color-by-number", "pictures")).filter((f) => f.endsWith(".js"))
  .map((f) => "color-by-number/pictures/" + f);
const SCRIPTS = ["worksheet-core.js", "worksheet-ui.js", "color-by-number/color-by-number.js", ...PICTURES];

/** Inline <script> blocks of a page, so page code is checked like the shared scripts. */
const inlineScripts = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

test("pages load nothing from another site", () => {
  for (const file of PAGES) {
    const html = read(file);
    // Anything the browser fetches as it builds the page: stylesheets,
    // preconnects, icons, scripts, images, frames, and media.
    const tags = html.match(/<(link|script|img|iframe|source|video|audio|embed|object)\b[^>]*>/gi) || [];
    for (const tag of tags) {
      assert.doesNotMatch(tag, /\b(href|src|srcset|data)\s*=\s*["']?\s*(https?:)?\/\//i, `${file}: ${tag}`);
    }
    // Inline styles can fetch too.
    for (const css of html.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []) {
      assert.doesNotMatch(css, /url\(\s*["']?\s*(https?:)?\/\/|@import/i, `${file}: inline style`);
    }
  }
});

test("the stylesheet fetches only this site's own font files, and they exist", () => {
  const css = read("worksheet.css");
  assert.doesNotMatch(css, /@import/i);
  const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 4, "two weights of each of two fonts");
  for (const url of urls) {
    assert.match(url, /^fonts\/[\w-]+\.woff2$/, url);
    assert.ok(fs.existsSync(path.join(root, url)), `${url} is missing`);
  }
  // The SIL Open Font License must ship with the fonts.
  for (const license of ["fonts/OFL-Andika.txt", "fonts/OFL-AtkinsonHyperlegible.txt"]) {
    assert.match(read(license), /SIL OPEN FONT LICENSE Version 1\.1/i, license);
  }
});

test("no script makes a network call or touches cookies", () => {
  const sources = [
    ...SCRIPTS.map((file) => [file, read(file)]),
    ...PAGES.flatMap((file) => inlineScripts(read(file)).map((js) => [file + " (inline script)", js]))
  ];
  const banned = /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|navigator\.serviceWorker|document\.cookie|cookieStore)\b|new\s+Image\s*\(|\bimport\s*\(/;
  for (const [name, js] of sources) assert.doesNotMatch(js, banned, name);
});

test("the privacy page lists exactly the storage keys the pages use", () => {
  const used = WORKSHEET_PAGES.map((file) => {
    const m = /storeKey:\s*"([^"]+)"/.exec(read(file));
    assert.ok(m, `${file} has a storeKey`);
    return m[1];
  });
  const privacy = read("privacy/index.html");
  const listed = [...privacy.matchAll(/<code>([\w-]+:v\d+)<\/code>/g)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), used.sort());
  // Storage happens in one place, the shared UI script's save and restore.
  const storageUses = (read("worksheet-ui.js").match(/localStorage/g) || []).length;
  assert.equal(storageUses, 2, "one write and one read");
  for (const file of [...PAGES, ...SCRIPTS.filter((f) => f !== "worksheet-ui.js")]) {
    for (const js of file.endsWith(".js") ? [read(file)] : inlineScripts(read(file))) {
      assert.doesNotMatch(js, /localStorage|sessionStorage|indexedDB/, file);
    }
  }
});

test("every worksheet page links to the privacy page", () => {
  assert.match(read("index.html"), /<a href="privacy\/">Privacy and data<\/a>/);
  assert.match(read("division/index.html"), /<a href="\.\.\/privacy\/">Privacy and data<\/a>/);
  assert.match(read("color-by-number/index.html"), /<a href="\.\.\/privacy\/">Privacy and data<\/a>/);
});

test("no page, script, or note names the old host: the worksheets moved to worksheets.hearthandwit.com in November 2026", () => {
  // The old address still works, by GitHub's redirect, but nothing a visitor loads may send them back to it.
  // (The README may name it as history, and still points at the personal site's own tools page.)
  for (const file of [...PAGES, ...SCRIPTS, "CNAME"]) {
    assert.doesNotMatch(read(file), /andrew-mceachin\.com/, file);
  }
  assert.equal(read("CNAME").trim(), "worksheets.hearthandwit.com", "the custom domain GitHub Pages serves from");
  for (const file of PAGES) {
    assert.match(read(file), /<meta property="og:url" content="https:\/\/worksheets\.hearthandwit\.com\//, file + ": its own address in the link preview");
  }
});

// The no-AI line (owner, 2026-12-18). It is true because the scripts make no network call at all (the test above
// bans every way to make one), so nothing can reach an AI service; this pins the words and the date that moved with them.
test("the privacy page says the tools have no AI features and send nothing to any AI service, dated December 18, 2026", () => {
  const html = read("privacy/index.html");
  assert.match(html, /<li>The worksheet tools have no AI features and send nothing to any AI service\. There is no chatbot and no AI chat\.<\/li>/);
  assert.match(html, /<p class="meta">Last updated December 18, 2026\.<\/p>/);
  assert.equal(html.split("Last updated ").length - 1, 1, "one Last updated line");
});

test("the privacy page sends readers to Math Hound, not the old web game", () => {
  // The old web game lives at timestables.hearthandwit.com. Its privacy page is
  // also Math Hound's (the App Store's privacy link), so only that page may be
  // linked there; the app itself is named Math Hound and linked on hearthandwit.com.
  const html = read("privacy/index.html");
  assert.match(html, /<a href="https:\/\/hearthandwit\.com\/math-hound\/">Math Hound<\/a> app has a <a href="https:\/\/timestables\.hearthandwit\.com\/privacy\/">page of its own<\/a>/);
  const oldSite = [...html.matchAll(/href="(https:\/\/timestables\.hearthandwit\.com\/[^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(oldSite)], ["https://timestables.hearthandwit.com/privacy/"]);
  assert.doesNotMatch(html, /Times Tables Games/);
});
