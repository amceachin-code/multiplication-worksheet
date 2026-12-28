// Every page's Content Security Policy: only this site's own files load, and no
// request can carry anything away. Reads the files as text, so it needs nothing installed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'";

test("every page has the policy, ahead of everything it governs", () => {
  const pages = fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".html") && !/^(\.|node_modules)/.test(f));
  assert.ok(pages.length >= 4, "found the pages");
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const at = html.indexOf(`<meta http-equiv="Content-Security-Policy" content="${POLICY}">`);
    assert.ok(at > 0, page + " has the policy");
    assert.ok(at < html.search(/<link|<style>|<script/), page + ": before the first link, style or script");
    assert.doesNotMatch(html, /<(?:script|link rel="stylesheet"|img)[^>]*(?:src|href)="(?:https?:)?\/\//, page + " loads nothing from another site");
  }
});
