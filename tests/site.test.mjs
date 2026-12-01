// Structural checks: every product in the registry has a page, a kit with a parts list,
// a manual and a download, and every local link on every page resolves to a file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseCsv } from "../site/assets/js/kit.js";

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../site");
const { products } = JSON.parse(readFileSync(path.join(PUB, "data/products.json"), "utf-8"));

test("registry entries are complete", () => {
  const ids = new Set();
  for (const p of products) {
    for (const key of ["id", "name", "subject", "stage", "summary", "url", "visual"]) assert.ok(p[key], `${p.id || "?"} is missing ${key}`);
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`);
    ids.add(p.id);
    assert.match(p.url, /^\/products\/[a-z0-9-]+\/$/);
  }
});

for (const p of products) {
  test(`${p.id}: page, kit and download exist`, () => {
    const dir = path.join(PUB, "products", p.id);
    for (const f of ["index.html", "kit/README.md", "kit/BOM.csv", "kit/manifest.json"]) assert.ok(existsSync(path.join(dir, f)), `${p.id}/${f} missing`);
    assert.ok(existsSync(path.join(PUB, "downloads", `${p.id}-kit.zip`)), `${p.id}-kit.zip missing`);
    const bom = parseCsv(readFileSync(path.join(dir, "kit/BOM.csv"), "utf-8"));
    assert.ok(bom.length > 3);
    for (const row of bom) {
      for (const k of ["variant", "ref", "part", "qty", "source"]) assert.ok(row[k], `${p.id} BOM row ${row.ref} missing ${k}`);
      if (row.unit_usd_low) assert.ok(+row.unit_usd_low <= +row.unit_usd_high, `${p.id} ${row.ref} price range reversed`);
    }
  });
}

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const full = path.join(dir, f);
    // kit/ folders hold device software (e.g. a dashboard template the device serves), not site pages
    if (statSync(full).isDirectory()) return f === "kit" ? [] : htmlFiles(full);
    return f.endsWith(".html") ? [full] : [];
  });
}

test("local links and assets resolve", () => {
  const missing = [];
  for (const file of htmlFiles(PUB)) {
    const html = readFileSync(file, "utf-8");
    for (const [, url] of html.matchAll(/(?:href|src)="([^"#]+)/g)) {
      if (/^(https?:|mailto:|data:)/.test(url)) continue;
      const clean = decodeURI(url.split("?")[0]);
      let target = clean.startsWith("/") ? path.join(PUB, clean) : path.join(path.dirname(file), clean);
      if (clean.endsWith("/")) target = path.join(target, "index.html");
      if (!existsSync(target)) missing.push(`${path.relative(PUB, file)} -> ${url}`);
    }
  }
  assert.deepEqual(missing, []);
});
