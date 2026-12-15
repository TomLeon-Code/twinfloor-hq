// Twinfloor demo app. Pitch path: data health -> twin + bottleneck -> results. Backup: upload, AI mapping check.
// No build step, no libraries.
//
// Public showcase version: it runs in replay mode by default (saved real outputs in data/), because the
// backend services and the 3D twin viewer live in the team's private repository.
// URL options: ?live=1 (try the local services)  ?api=http://127.0.0.1:8300  ?mw=http://127.0.0.1:8340
//              ?viewer=http://127.0.0.1:8310/

const params = new URLSearchParams(location.search);
const CFG = {
  api: (params.get("api") || "http://127.0.0.1:8300").replace(/\/$/, ""),
  mw: (params.get("mw") || "http://127.0.0.1:8340").replace(/\/$/, ""),
  viewer: params.get("viewer") || "http://127.0.0.1:8310/",
  forceReplay: params.get("live") !== "1",
};
const SAMPLES = ["Storage_Location", "Product", "Customer_Order", "Picking_Wave"].map(n => `data/replay/mapping/footwear_de__${n}.json`);
const THRESHOLD = 0.8;
const PITCH = ["health", "twin", "results"];            // numbered 1 to 3 in the header
const SCREENS = [...PITCH, "upload", "mapping"];         // the last two are backup

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = new Intl.NumberFormat("en-US");
const nf1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const state = {
  live: { mw: false, api: false },
  files: [],          // {name, columns, proposal, fileId, origin: "sample"|"upload", problem}
  current: 0,         // file shown on the mapping screen
  answers: {},        // file name -> answers object in the format of profiles.build_profile()
  results: null,
  schemaFields: null,
};

// ------------------------------------------------------------------ helpers

async function getJSON(url, opts = {}, ms = 2500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    const body = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error(`${r.status} ${r.statusText}`); e.status = r.status; e.body = body; throw e; }
    return body;
  } finally { clearTimeout(t); }
}

// Same idea as profiles.fingerprint() in the middleware: column order, case and outer spaces do not matter.
const fingerprint = cols => cols.map(c => String(c).trim().toLowerCase()).sort().join("\u0001");

function isLive() { return !CFG.forceReplay && state.live.mw; }

function setMode() {
  const el = $("#mode");
  const live = isLive();
  el.className = `mode ${live ? "live" : "replay"}`;
  el.textContent = live ? "Live" : "Replay: saved outputs from 12 Dec";
  el.title = `Middleware ${state.live.mw ? "up" : "down"} (${CFG.mw}) · Ingest API ${state.live.api ? "up" : "down"} (${CFG.api})`
    + (CFG.forceReplay ? " · replay mode (add ?live=1 to try local services)" : "");
}

// ------------------------------------------------------------------ navigation

async function go(name) {
  $$("main > section").forEach(s => s.classList.toggle("active", s.id === `screen-${name}`));
  const at = PITCH.indexOf(name);
  $$("#steps button").forEach(b => {
    if (b.dataset.step === name) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    const i = PITCH.indexOf(b.dataset.step);
    b.classList.toggle("done", i >= 0 && i < at);
  });
  if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
  $("main").scrollTop = 0;
  if (name === "mapping") { if (!state.files.length) await loadSamples(); renderMapping(); }
  if (name === "health") renderHealth();
  if (name === "twin") { renderTwin(); renderBottleneck(); }
  if (name === "results") renderResults();
}

// ------------------------------------------------------------------ backup: upload

function renderFiles() {
  $("#files").innerHTML = state.files.map(f => {
    const st = f.problem ? `<span class="pill err">${esc(f.problem)}</span>`
      : `<span class="pill ai">${f.origin === "sample" ? "Sample, saved AI proposal" : isLive() ? "Mapped by the AI" : "Saved AI proposal found"}</span>`;
    return `<div class="file"><b>${esc(f.name)}</b><div class="cols">${f.rows ? nf.format(f.rows) + " rows · " : ""}${esc(f.columns.join(", "))}</div><div class="st">${st}</div></div>`;
  }).join("");
  const ok = state.files.filter(f => f.proposal).length;
  $("#to-mapping").disabled = ok === 0;
  $("#s0-note").textContent = state.files.length ? `${ok} of ${state.files.length} files ready for the mapping check` : "";
}

async function loadSamples() {
  const proposals = await Promise.all(SAMPLES.map(u => getJSON(u)));
  state.files = proposals.map(p => ({ name: p.file.split("/").pop(), columns: p.columns, rows: p.rows, proposal: p, origin: "sample" }));
  state.current = 0;
  renderFiles();
}

// Header row of a CSV, read in the browser (replay mode only). The live middleware reader is smarter
// (encoding, title rows); here we only need the header to find the saved proposal.
async function readCsvHeader(file) {
  const text = await file.slice(0, 65536).text();
  const line = text.replace(/^﻿/, "").split(/\r?\n/).find(l => l.trim()) || "";
  const delim = [";", ",", "\t", "|"].map(d => [d, line.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  return line.split(delim).map(c => c.trim().replace(/^"(.*)"$/, "$1"));
}

async function handleUpload(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  const replayProposals = isLive() ? [] : await Promise.all(SAMPLES.map(u => getJSON(u)));
  const out = [];
  for (const file of files) {
    if (isLive()) {
      try {
        const fd = new FormData(); fd.append("file", file); fd.append("customer", "footwear-de");
        const r = await getJSON(`${CFG.mw}/mw/upload`, { method: "POST", body: fd }, 120000);
        out.push({ name: file.name, columns: r.columns, rows: r.rows, fileId: r.file_id, origin: "upload",
          proposal: { file: r.file, rows: r.rows, columns: r.columns, call: r.call, mapping: r.mapping, checks: r.checks },
          reviewItems: r.review_items, profileFound: r.profile_found });
      } catch (e) {
        out.push({ name: file.name, columns: [], origin: "upload", problem: `Middleware error: ${e.message}` });
      }
      continue;
    }
    if (!/\.(csv|txt)$/i.test(file.name)) { out.push({ name: file.name, columns: [], origin: "upload", problem: "Excel needs the live middleware" }); continue; }
    const columns = await readCsvHeader(file);
    const match = replayProposals.find(p => fingerprint(p.columns) === fingerprint(columns));
    out.push(match ? { name: file.name, columns, rows: match.rows, proposal: match, origin: "upload" }
      : { name: file.name, columns, origin: "upload", problem: "No saved proposal for this header (needs the live middleware)" });
  }
  state.files = out;
  state.current = Math.max(0, out.findIndex(f => f.proposal));
  renderFiles();
}

// ------------------------------------------------------------------ backup: mapping check

function rowsOf(p) {
  const checks = new Map((p.checks?.columns || []).map(c => [c.column, c]));
  return p.mapping.columns.map(c => {
    const chk = checks.get(c.column) || {};
    const conf = chk.confidence ?? c.confidence;
    return { ...c, chk, conf, ask: chk.needs_human ?? (conf < THRESHOLD), problems: chk.problems || [] };
  });
}

function answersFor(name) { return (state.answers[name] ||= { columns: {}, bin_code_pattern: null, defaults: {} }); }

function openCount(f) {
  const a = answersFor(f.name);
  const cols = rowsOf(f.proposal).filter(r => r.ask && !["accept", "skip", "change"].includes(a.columns[r.column]?.action)).length;
  const bin = f.proposal.checks?.bin_code_pattern?.needs_human && !["accept", "skip"].includes(a.bin_code_pattern?.action) ? 1 : 0;
  const req = (f.proposal.checks?.required_unmapped || []).filter(k => !(a.defaults[k] ?? "").trim()).length;
  return cols + bin + req;
}

function confBar(v) {
  const pct = Math.round((v ?? 0) * 100);
  const col = v >= THRESHOLD ? "var(--green)" : v >= 0.5 ? "var(--amber)" : "var(--red)";
  return `<div class="conf"><div class="bar"><i style="width:${pct}%;background:${col}"></i></div>${(v ?? 0).toFixed(2)}</div>`;
}

function fieldOptions(selected) {
  const opts = Object.entries(state.schemaFields || {}).map(([e, fs]) =>
    `<optgroup label="${esc(e)}">${fs.map(f => `<option value="${esc(e)}.${esc(f)}"${selected === `${e}.${f}` ? " selected" : ""}>${esc(e)}.${esc(f)}</option>`).join("")}</optgroup>`).join("");
  return `<option value="">Change to…</option>${opts}`;
}

function actionCell(f, r) {
  const a = answersFor(f.name).columns[r.column] || {};
  const pressed = act => a.action === act ? "true" : "false";
  const cur = a.action === "change" ? a.targets?.[0] : "";
  return `<div class="acts" data-col="${esc(r.column)}">
    <button data-act="accept" aria-pressed="${pressed("accept")}">Accept</button>
    <button data-act="skip" aria-pressed="${pressed("skip")}">Don't import</button>
    <button data-act="later" aria-pressed="${pressed("later")}">Later</button>
    <select data-act="change" aria-label="Change the target field of ${esc(r.column)}">${fieldOptions(cur)}</select>
  </div>`;
}

function statusPill(f, r) {
  const a = answersFor(f.name).columns[r.column]?.action;
  if (!r.ask) return `<span class="pill ai">AI decided</span>`;
  if (a === "accept" || a === "change") return `<span class="pill human">Confirmed</span>`;
  if (a === "skip") return `<span class="pill skip">Not imported</span>`;
  return `<span class="pill ask">Needs a person</span>`;
}

function renderMapping() {
  const files = state.files.filter(f => f.proposal);
  if (!files.length) { $("#mapping").innerHTML = `<p class="muted">Upload files or use the samples first.</p>`; return; }
  if (!files.includes(state.files[state.current])) state.current = state.files.indexOf(files[0]);
  const f = state.files[state.current];
  $("#tabs").innerHTML = files.map(x => {
    const n = openCount(x);
    return `<button role="tab" data-i="${state.files.indexOf(x)}" aria-selected="${x === f}">${esc(x.name)}${n ? `<span class="cnt">${n}</span>` : ""}</button>`;
  }).join("");

  const p = f.proposal, rows = rowsOf(p), a = answersFor(f.name);
  const bin = p.checks?.bin_code_pattern, req = p.checks?.required_unmapped || [];
  const binAct = a.bin_code_pattern?.action;
  $("#mapping").innerHTML = `
    <p class="summary">${esc(p.mapping.summary)}${p.rows ? ` <span class="muted">(${nf.format(p.rows)} rows)</span>` : ""}</p>
    <div class="card scroll"><table>
      <thead><tr><th>Column</th><th>AI proposes</th><th>Confidence</th><th>Why</th><th>Status</th><th>Decision</th></tr></thead>
      <tbody>${rows.map(r => {
        const t = r.targets.length ? r.targets.map(x => `${x.entity}.${x.field}`).join(", ") : "do not import";
        const trial = r.chk.trial ? `<div class="muted">checked on ${nf.format(r.chk.trial.tried)} rows, ${nf.format(r.chk.trial.failed)} failed</div>` : "";
        const probs = r.problems.map(x => `<div class="pill err" style="margin-top:4px">${esc(x)}</div>`).join("");
        return `<tr class="${r.ask ? "ask" : ""}"><td><b>${esc(r.column)}</b></td>
          <td><code>${esc(t)}</code><div class="muted">converter: ${esc(r.converter)}${r.unit ? ` (${esc(r.unit)})` : ""}</div>${trial}</td>
          <td>${confBar(r.conf)}</td><td class="reason">${esc(r.reason)}${probs}</td>
          <td>${statusPill(f, r)}</td><td>${r.ask ? actionCell(f, r) : ""}</td></tr>`;
      }).join("")}</tbody>
    </table></div>
    <div class="extra">
      ${bin ? `<div class="card"><h3>Bin code pattern for <code>${esc(bin.column)}</code> ${bin.needs_human ? (binAct === "accept" ? `<span class="pill human">Confirmed</span>` : binAct === "skip" ? `<span class="pill skip">Not used</span>` : `<span class="pill ask">Needs a person</span>`) : `<span class="pill ai">AI decided</span>`}</h3>
        <code>${esc(bin.regex)}</code>
        <p class="muted" style="margin:6px 0">${bin.tried ? `matches ${nf.format(bin.matched)} of ${nf.format(bin.tried)} codes · ` : ""}confidence ${(bin.confidence ?? 0).toFixed(2)}</p>
        <p class="reason" style="margin:0 0 8px">${esc(bin.explanation)}</p>
        ${bin.needs_human ? `<div class="acts" data-bin="1"><button data-act="accept" aria-pressed="${binAct === "accept"}">Accept</button><button data-act="skip" aria-pressed="${binAct === "skip"}">Don't use</button><button data-act="later" aria-pressed="${binAct === "later"}">Later</button></div>` : ""}
      </div>` : ""}
      ${req.length ? `<div class="card"><h3>Required, but no column has it</h3><p class="muted" style="margin:0 0 8px">A person types the value. It is never made up.</p>
        ${req.map(k => `<label class="muted" for="def-${esc(k)}">${esc(k)}</label><input type="text" id="def-${esc(k)}" data-def="${esc(k)}" value="${esc(a.defaults[k] || "")}" placeholder="for example: Sherbrooke DC">`).join("")}</div>` : ""}
      ${p.mapping.questions?.length ? `<div class="card"><h3>Questions for the customer</h3><ul>${p.mapping.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ul></div>` : ""}
    </div>`;
  updateOpenCount();
}

function updateOpenCount() {
  const total = state.files.filter(f => f.proposal).reduce((s, f) => s + openCount(f), 0);
  $("#open-count").textContent = total ? `${total} open ${total === 1 ? "item" : "items"} across all files` : "All items decided";
}

function buildAnswers(f) {
  const a = answersFor(f.name), who = $("#who").value.trim();
  const out = { confirmed_by: who, columns: {}, defaults: {} };
  for (const [col, v] of Object.entries(a.columns)) {
    if (!v?.action) continue;
    if (v.action === "change") {
      const orig = f.proposal.mapping.columns.find(c => c.column === col);
      out.columns[col] = { action: "change", targets: v.targets, converter: orig?.converter && orig.converter !== "none" ? orig.converter : "code" };
    } else out.columns[col] = { action: v.action };
  }
  if (a.bin_code_pattern?.action) out.bin_code_pattern = { action: a.bin_code_pattern.action };
  for (const [k, v] of Object.entries(a.defaults)) if ((v ?? "").trim()) out.defaults[k] = v.trim();
  return out;
}

async function saveAnswers() {
  const files = state.files.filter(f => f.proposal);
  const who = $("#who").value.trim();
  const box = $("#answers-out");
  if (!who) { box.innerHTML = `<p class="pill err" style="margin-top:12px">Type the name of the person who decides.</p>`; $("#who").focus(); return; }
  const all = files.map(f => [f, buildAnswers(f)]);
  if (!isLive()) {
    box.innerHTML = `<p class="muted" style="margin-top:14px">Replay mode: nothing was sent. Live, each block goes to <code>POST /mw/files/{file_id}/answers</code> and is saved as a mapping profile, so the next export with the same header needs no AI call and no questions.</p>
      <pre>${esc(JSON.stringify(Object.fromEntries(all.map(([f, a]) => [f.name, a])), null, 2))}</pre>`;
    return;
  }
  const res = [];
  for (const [f, ans] of all) {
    try {
      const r = await getJSON(`${CFG.mw}/mw/files/${encodeURIComponent(f.fileId)}/answers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ans) }, 30000);
      res.push(`<li><b>${esc(f.name)}</b>: profile saved, ${r.complete ? "complete" : `${(r.open_items || []).length} items still open`}</li>`);
    } catch (e) {
      const errs = e.body?.errors || [e.message];
      res.push(`<li><b>${esc(f.name)}</b>: <span style="color:var(--red)">${errs.map(esc).join("; ")}</span></li>`);
    }
  }
  box.innerHTML = `<ul style="margin-top:14px">${res.join("")}</ul>`;
}

// ------------------------------------------------------------------ 1 data health

// data/stage.json: hand-written additions and corrections to the exported files.
const getStage = async () => state.stage ||= await getJSON("data/stage.json");

function renderHero(x, f) {
  $("#hero").innerHTML = `
    <div class="pair">
      <div class="wrong"><div class="lbl">${esc(x.wrong_label)} says size</div><div class="num">${esc(x.wrong)}</div><div class="where">${esc(x.wrong_where)}</div></div>
      <div class="neq" aria-label="is not">≠</div>
      <div class="right"><div class="lbl">${esc(x.right_label)} says size</div><div class="num">${esc(x.right)}</div><div class="where">${esc(x.right_where)}</div></div>
    </div>
    <p class="same">${esc(x.same)}. Only the decimal point is missing.</p>
    <div class="total"><b>${esc(f.count)}</b><p>${esc(x.consequence)}</p></div>
    <div class="meta">${fixLine(f)} Found by ${esc(f.found_by)} · ${esc(f.source)}, ${esc(x.source)}</div>`;
}

// The export says what was done ("handled"); live findings may only carry a suggestion.
const fixLine = f => f.handled ? `<b>What we did:</b> ${esc(f.handled)}` : f.suggestion ? `<b>Suggested:</b> ${esc(f.suggestion)}` : "";

async function renderHealth() {
  let findings, note = "";
  const [saved, stage] = await Promise.all([getJSON("data/findings.json"), getStage()]);
  const isHero = f => f.title === stage.hero.replaces;
  renderHero(stage.hero, saved.findings.find(isHero) || {});
  try {
    if (!isLive()) throw new Error("replay");
    const r = await getJSON(`${CFG.mw}/mw/findings`);
    findings = r.findings || r;
    note = "Live from the middleware.";
  } catch {
    findings = saved.findings.filter(f => !isHero(f)) // shown as the big example above
      .map(f => ({ ...f, ...stage.corrections.findings[f.title] }));
    note = isLive() ? "Middleware findings not available, showing the saved run from 12 Dec." : "Saved run from 12 Dec.";
  }
  $("#findings").innerHTML = findings.map(x => `
    <div class="finding ${esc(x.severity || "info")}">
      <h3>${esc(x.title || x.what)}</h3><div class="count">${esc(x.count)}</div>
      <p>${esc(x.what)}${x.examples?.length ? ` Examples: ${x.examples.map(e => `<code>${esc(e)}</code>`).join(", ")}` : ""}</p>
      ${fixLine(x) ? `<p>${fixLine(x)}</p>` : ""}
      <div class="meta">${x.found_by ? `Found by ${esc(x.found_by)}` : ""}${x.source ? ` · ${esc(x.source)}` : ""}</div>
    </div>`).join("");
  $("#s2-note").textContent = note;

  const box = $("#health");
  if (!state.live.api || CFG.forceReplay) {
    const h = await getJSON("data/data_health.json"), n = h.counts, broken = Object.keys(h.broken_references).length;
    box.innerHTML = `<b>After loading: ${h.ready_for_pick_routes ? "ready for pick routes" : "not ready for pick routes"}</b> <span class="muted">saved run from 12 Dec</span>
      <p class="muted" style="margin:6px 0 0">${nf.format(n.locations)} bins, ${nf.format(n.items)} products, ${nf.format(n.order_lines)} order lines and ${nf.format(n.tasks)} picks loaded. Broken references: ${broken || "none"}. Still missing in the customer's files: stock quantities, product sizes and weights.</p>`;
    return;
  }
  try {
    const h = await getJSON(`${CFG.api}/v1/data-health`);
    const rows = Object.entries(h || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd style="margin:0">${typeof v === "object" ? `<code>${esc(JSON.stringify(v)).slice(0, 400)}</code>` : esc(v)}</dd>`).join("");
    box.innerHTML = `<b>Ingest API health check</b> <span class="muted">live, GET /v1/data-health</span><dl style="margin-top:10px">${rows}</dl>`;
  } catch (e) {
    box.innerHTML = `<b>Ingest API health check</b><p class="muted">Could not read /v1/data-health: ${esc(e.message)}</p>`;
  }
}

// ------------------------------------------------------------------ 2 twin + bottleneck

let twinShown = false;
async function renderTwin() {
  if (twinShown) return;
  const wrap = $("#twinwrap");
  let up = false;
  if (!CFG.forceReplay || params.has("viewer")) try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 2000);
    await fetch(new URL("scene.json", CFG.viewer), { mode: "no-cors", signal: ctrl.signal }); clearTimeout(t);
    up = true;
  } catch { up = false; }
  if (up) {
    wrap.innerHTML = `<iframe src="${esc(CFG.viewer)}" title="3D twin of the warehouse" allow="fullscreen"></iframe>`;
    $("#twin-src").textContent = `Twin viewer at ${CFG.viewer}`;
    twinShown = true;
  } else {
    wrap.innerHTML = `<img src="data/twin-preview.png" alt="Screenshot of the interactive 3D twin of the footwear warehouse" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#e7eaee">
      <div style="position:absolute;left:12px;bottom:12px;padding:6px 10px;background:rgba(15,18,21,.85);border-radius:4px;font-size:12px;color:#abb3bf">
      Screenshot: the interactive 3D twin was built by a teammate and is not part of this public version.</div>`;
    $("#twin-src").textContent = "";
  }
}

const getResults = async () => state.results ||= await getJSON("data/results.json");

async function renderBottleneck() {
  const [R, stage] = await Promise.all([getResults(), getStage()]);
  const B = stage.bottleneck, X = R.bottleneck, F = X.fix;
  const max = Math.max(...B.sections.map(s => s.share_of_pairs_pct));
  const aisles = [...new Set(B.sections.map(s => s.aisle))];
  const cell = (aisle, section) => {
    const s = B.sections.find(x => x.aisle === aisle && x.section === section);
    if (!s) return `<div class="c"></div>`;
    const hot = s.aisle === B.hot.aisle && s.section === B.hot.section;
    const a = (0.08 + 0.85 * s.share_of_pairs_pct / max).toFixed(2);
    return `<div class="c${hot ? " max" : ""}" style="background:rgba(205,66,70,${a})" title="${nf.format(s.pairs)} pairs, ${s.share_of_waiting_pct}% of all waiting">${nf1.format(s.share_of_pairs_pct)}%</div>`;
  };
  const h = B.hot;
  $("#hot").innerHTML = `
    <h2>${esc(B.day_label)}: one aisle holds everyone up</h2>
    <p>The dock side of aisle ${esc(h.aisle)} holds <b>${Math.round(X.share_of_pairs_pct.value)}%</b> of the day's pairs and causes <b>${Math.round(h.share_of_waiting_pct)}%</b> of the waiting. ${nf.format(h.top_model_pairs)} of its ${nf.format(h.pairs)} pairs are one shoe model.</p>
    <h3>Share of picked pairs per aisle section</h3>
    <div class="floor"><span></span><span class="h">far side</span><span class="h">dock side</span>
      ${aisles.map(a => `<span class="a">${esc(a)}</span>${cell(a, 0)}${cell(a, 1)}`).join("")}</div>
    <h3>What if we move ${F.products_moved} products?</h3>
    <p>${esc(F.what)}.</p>
    <div class="ba"><span class="t">Waiting time, all ${B.pickers} pickers together</span><span class="w">−${nf1.format(-F.waiting_change_pct)}%</span><span class="o">${nf.format(F.waiting_minutes_before)} → ${nf.format(F.waiting_minutes_after)} min, simulated</span></div>
    <div class="ba"><span class="t">Time until the last pair is back</span><span class="w">−${nf1.format(-F.hours_change_pct)}%</span><span class="o">${nf1.format(F.hours_4_pickers_before)} → ${nf1.format(F.hours_4_pickers_after)} h, simulated</span></div>
    <span class="pill kind what-if">What-if</span>
    <p class="muted" style="font-size:12px">${esc(B.caveat)}</p>
    <div class="src">${esc(X.source)}. Aisle sections: PR #37.</div>`;
}

// ------------------------------------------------------------------ 3 results

async function renderResults() {
  const [R, stage] = await Promise.all([getResults(), getStage()]);
  const kind = k => `<span class="pill kind ${esc(k)}">${k === "measured" ? "Measured" : "What-if"}</span>`;
  const rt = R.routing, mp = R.multipicker, sl = R.slotting;
  const TEAM = 4; // same team size as the bottleneck screen
  const best = mp.walk.find(w => w.pickers === TEAM), ch = sl.chosen;
  $("#headline").innerHTML = `
    <div class="v">−${nf1.format(rt.saved_pct_vs_wms_order)}%</div>
    <div>${kind(rt.kind)}<div class="k">walking, on ${nf.format(rt.waves)} real pick tours. Same orders, same shelves, only a better stop order.</div>
      <div class="k2">Compared with the order on the warehouse's own pick lists. Against the usual S-shape rule it is −${nf1.format(rt.saved_pct_vs_s_shape)}%.</div>
      <div class="src">${esc(rt.source)}</div></div>`;
  $("#big").innerHTML = `
    <div class="card">${kind(sl.kind)}<div class="v">−${nf1.format(-ch.walk_change_pct)}%</div><div class="k">walking when products get better places and no aisle section gets too busy. Tested on July to October, months the new layout was not built on. Cost: ${nf.format(ch.products_moved)} of ${nf.format(sl.products_total)} products move.</div><div class="src">${esc(sl.source)}</div></div>
    <div class="card">${kind(mp.kind)}<div class="v">−${nf1.format(best.saved_pct)}%</div><div class="k">total walking with ${best.pickers} pickers on ${esc(mp.day)}, when the day's stops are shared out again between them.</div><div class="src">${esc(mp.source)}</div></div>`;

  const maxKm = Math.max(...mp.walk.map(w => w.even_km));
  $("#chart-walk").innerHTML = `<h3>Total walking on ${esc(mp.day)} when the stops are shared out again</h3>
    <p class="muted" style="margin:0">Full bar = one real wave per picker. Blue = after sharing the stops out again.</p>
    <div class="bars">${mp.walk.map(w => `<div class="b"><span>${w.pickers} picker${w.pickers > 1 ? "s" : ""}</span>
      <div class="track"><div class="fill" style="width:${(w.vrp_km / maxKm) * 100}%"></div></div>
      <span class="lab">${w.saved_pct ? `−${nf1.format(w.saved_pct)}%` : "no change"}</span></div>`).join("")}</div>
    <div class="src">${esc(mp.source)}. ${kind(mp.kind)}</div>`;

  const maxH = Math.max(...mp.hours.map(h => h.hours));
  $("#chart-hours").innerHTML = `<h3>Time until the last pair is back, and how much of it is waiting</h3>
    <p class="muted" style="margin:0">One picker alone = 100%. More pickers finish sooner, but they block each other in the narrow aisles (red = waiting share). 100 picks per hour assumed.</p>
    <div class="bars">${mp.hours.map(h => `<div class="b"><span>${h.pickers} picker${h.pickers > 1 ? "s" : ""}</span>
      <div class="track"><div class="fill" style="width:${(h.hours / maxH) * 100}%"><div class="wait" style="width:${h.waiting_pct}%"></div></div></div>
      <span class="lab">${Math.round((h.hours / maxH) * 100)}% · ${h.waiting_pct}% waiting</span></div>`).join("")}</div>
    <div class="src">${esc(mp.source)}. ${kind(mp.kind)}</div>`;

  const c = stage.credit;
  $("#assume").innerHTML = `<b>Assumptions and data</b><ul>${R.assumptions.map(a => {
    const fix = Object.entries(stage.corrections.assumptions).find(([start]) => a.startsWith(start));
    return `<li>${esc(fix ? fix[1] : a)}</li>`;
  }).join("")}</ul>
    <p class="muted" style="margin:8px 0 0">Data: ${esc(c.text)} (<a href="${esc(c.source_url)}" target="_blank" rel="noopener">source</a>), licence <a href="${esc(c.licence_url)}" target="_blank" rel="noopener">${esc(c.licence)}</a>. ${esc(c.changes)}</p>
    <p class="muted" style="margin:8px 0 0">${esc(R.snapshot)}</p>`;
}

// ------------------------------------------------------------------ events

$$("#steps button").forEach(b => b.addEventListener("click", () => go(b.dataset.step)));
$("#to-mapping").addEventListener("click", () => go("mapping"));
$("#ask-ai").addEventListener("click", () => go("mapping"));
$("#to-health").addEventListener("click", () => go("health"));
$("#to-twin").addEventListener("click", () => go("twin"));
$("#to-results").addEventListener("click", () => go("results"));
$("#use-samples").addEventListener("click", loadSamples);
$("#file-input").addEventListener("change", e => handleUpload(e.target.files));
const drop = $("#drop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => handleUpload(e.dataTransfer.files));

$("#tabs").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) { state.current = +b.dataset.i; renderMapping(); } });
$("#mapping").addEventListener("click", e => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const f = state.files[state.current], a = answersFor(f.name), box = b.closest(".acts");
  if (box.dataset.bin) a.bin_code_pattern = a.bin_code_pattern?.action === b.dataset.act ? null : { action: b.dataset.act };
  else { const col = box.dataset.col; a.columns[col] = a.columns[col]?.action === b.dataset.act ? undefined : { action: b.dataset.act }; }
  renderMapping();
});
$("#mapping").addEventListener("change", e => {
  const s = e.target.closest("select[data-act='change']"); if (!s) return;
  const f = state.files[state.current], col = s.closest(".acts").dataset.col;
  answersFor(f.name).columns[col] = s.value ? { action: "change", targets: [s.value] } : undefined;
  renderMapping();
});
$("#mapping").addEventListener("input", e => {
  const i = e.target.closest("input[data-def]"); if (!i) return;
  answersFor(state.files[state.current].name).defaults[i.dataset.def] = i.value;
  updateOpenCount();
  const tab = $(`#tabs button[aria-selected="true"]`);
  if (tab) { const n = openCount(state.files[state.current]); const c = tab.querySelector(".cnt"); if (c) c.textContent = n || ""; }
});
$("#save-answers").addEventListener("click", saveAnswers);

// ------------------------------------------------------------------ start

(async () => {
  state.schemaFields = await getJSON("data/schema_fields.json").catch(() => ({}));
  const [mw, api] = CFG.forceReplay ? [{ status: "rejected" }, { status: "rejected" }]
    : await Promise.allSettled([getJSON(`${CFG.mw}/mw/health`, {}, 1500), getJSON(`${CFG.api}/v1/schema`, {}, 1500)]);
  state.live.mw = mw.status === "fulfilled";
  state.live.api = api.status === "fulfilled";
  if (state.live.api && !CFG.forceReplay) state.schemaFields = Object.fromEntries(Object.entries(api.value).map(([e, d]) =>
    [e, Object.keys(d.properties || {}).filter(k => k !== "provenance")]));
  setMode();
  const name = location.hash.slice(1);
  go(SCREENS.includes(name) ? name : PITCH[0]);
})();
