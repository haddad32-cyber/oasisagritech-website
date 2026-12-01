// Renders a product kit on its page: the bill of materials (from kit/BOM.csv)
// and the downloadable file list (from kit/manifest.json, written by tools/build_kits.py).

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== "")) rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const money = (n) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });

// notes: { "<variant name>": "what this version can and cannot do" }, shown in noteEl.
export async function renderBom(base, tableEl, { variantSelect, notes = {}, noteEl } = {}) {
  const res = await fetch(base + "BOM.csv");
  if (!res.ok) throw new Error("BOM.csv not found");
  const items = parseCsv(await res.text());
  const variants = [...new Set(items.map((i) => i.variant))];

  if (variantSelect) {
    variantSelect.replaceChildren(...variants.map((v) => new Option(v, v)));
    variantSelect.addEventListener("change", () => draw(variantSelect.value));
  }

  function draw(variant) {
    if (noteEl) {
      noteEl.hidden = !notes[variant];
      noteEl.innerHTML = notes[variant] || "";
      noteEl.dataset.level = /not for|cannot|try-out/i.test(notes[variant] || "") ? "INFO" : "OK";
    }
    const rows = items.filter((i) => i.variant === variant);
    let low = 0, high = 0, quotes = 0;
    const tbody = rows.map((r) => {
      const qty = Number(r.qty) || 0;
      if (!r.unit_usd_low) quotes++;
      low += qty * (Number(r.unit_usd_low) || 0);
      high += qty * (Number(r.unit_usd_high) || 0);
      const price = r.unit_usd_low ? `${money(+r.unit_usd_low)}–${money(+r.unit_usd_high)}` : "Quote";
      return `<tr><td>${esc(r.ref)}</td><td><strong>${esc(r.part)}</strong><br><span class="muted">${esc(r.spec)}</span></td><td class="num">${esc(r.qty)}</td><td class="num">${price}</td><td>${esc(r.source)}</td></tr>`;
    }).join("");
    tableEl.innerHTML = `<thead><tr><th>Ref</th><th>Part and specification</th><th class="num">Qty</th><th class="num">Unit (USD)</th><th>Where to buy</th></tr></thead>
      <tbody>${tbody}</tbody>
      <tfoot><tr><td></td><td>Estimated parts total${quotes ? `<br><span class="muted small">plus ${quotes} quoted item${quotes > 1 ? "s" : ""}</span>` : ""}</td><td></td><td class="num">${money(low)}–${money(high)}</td><td></td></tr></tfoot>`;
  }
  draw(variants[0]);
  return items;
}

export async function renderFiles(base, listEl) {
  const res = await fetch(base + "manifest.json");
  if (!res.ok) return;
  const manifest = await res.json();
  listEl.innerHTML = manifest.files
    .map((f) => `<li><a href="${base}${encodeURI(f.path)}" download>${esc(f.path)}</a> <span>· ${(f.bytes / 1024).toFixed(1)} KB</span></li>`)
    .join("");
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
