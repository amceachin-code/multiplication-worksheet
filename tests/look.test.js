// The Math Hound look on the worksheet pages (worksheet.css): every text pair meets
// its contrast floor in every house, the pages are light only, each page names its
// house, and the colors live only in the token block. Reads the files as text, so it
// needs nothing installed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const css = read("worksheet.css");

/** The custom properties set in one rule, as a map of name to value. */
function propsIn(selector) {
  const start = css.indexOf(selector + " {");
  assert.ok(start >= 0, `no rule for ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const base = propsIn(":root");
const houses = {
  mul: propsIn('[data-house="mul"]'),
  div: propsIn('[data-house="div"]'),
  cbn: propsIn('[data-house="cbn"]'),
};

/** A token's hex value, following var() references within the root block. */
function hex(tokens, name) {
  let v = tokens[name] ?? base[name];
  while (v && v.startsWith("var(")) v = tokens[v.slice(4, -1)] ?? base[v.slice(4, -1)];
  assert.match(v ?? "", /^#[0-9a-f]{6}$/i, `${name} is not a hex color`);
  return v;
}

/** WCAG 2 relative luminance and contrast ratio. */
function luminance(h) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("the contrast helper matches known WCAG values", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(1), "21.0");
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

// [foreground, background, floor]. Body and secondary text need 7 to 1 (the floor
// hearthandwit.com holds), links, errors, and button words 4.5, and an edge 3.
const pairs = [
  ["--text", "--wall", 7], ["--muted", "--wall", 7], ["--text", "--surface", 7], ["--muted", "--surface", 7],
  ["--on-roof", "--roof", 4.5], ["--blue", "--wall", 4.5], ["--blue", "--surface", 4.5],
  ["--error", "--wall", 4.5], ["--error", "--field", 4.5], ["--pencil-ink", "--pencil", 7],
  ["--text", "--sky-top", 3], ["--text", "--grass", 3],
];

for (const [house, tokens] of Object.entries(houses)) {
  test(`every text pair meets its floor in the ${house} house`, () => {
    for (const [fg, bg, floor] of pairs) {
      const ratio = contrast(hex(tokens, fg), hex(tokens, bg));
      assert.ok(ratio >= floor, `${fg} on ${bg}: ${ratio.toFixed(2)} to 1, needs ${floor}`);
    }
  });
}

test("the pages are light only, like the app", () => {
  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.equal(base["color-scheme"], undefined, "color-scheme is a property, not a token");
  assert.match(css, /color-scheme:\s*light/);
});

test("each worksheet page names its house, and the privacy page uses the default", () => {
  assert.match(read("index.html"), /<body data-house="mul">/);
  assert.match(read("division/index.html"), /<body data-house="div">/);
  assert.match(read("color-by-number/index.html"), /<body data-house="cbn">/);
  assert.match(read("privacy/index.html"), /<body>/);
});

test("raw colors live only in the token blocks, and print removes the screen edges", () => {
  // Everything after the house rules is components; they use tokens, with one
  // exception: the sheet's translucent lip, which no token needs to share.
  const after = css.slice(css.indexOf('[data-house="cbn"]'));
  const body = after.slice(after.indexOf("}") + 1);
  const raw = body.match(/#[0-9a-f]{3,6}\b/gi) ?? [];
  assert.deepEqual(raw.filter((c) => c.toLowerCase() !== "#fff"), [], "raw hex outside the tokens");
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /\.paper\s*{\s*outline:\s*0;/);
  assert.match(print, /box-shadow:\s*none/);
});
