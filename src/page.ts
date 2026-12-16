/** Public usage dashboard. Renders client-side from /stats.json. */
export const STATS_PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claude Usage</title>
<meta name="description" content="Live usage for claude.raygen.dev: tokens, tools, models, latency and subscription limits.">
<style>
:root {
  color-scheme: light;
  --bg: #f5f4f1; --surface: #fcfcfb; --border: #e4e3df; --grid: #ebeae6;
  --text: #0b0b0b; --text-2: #52514e; --text-3: #6f6e69;
  --s1: #2a78d6; --s2: #eb6834; --s3: #1baf7a; --s4: #eda100;
  --s5: #8b5cf6; --s6: #0e9bb5; --s7: #d64570; --s8: #7a8c1f;
  --good: #0ca30c; --warn: #fab219; --crit: #d03b3b;
  --track: #ebeae6;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --bg: #121211; --surface: #1a1a19; --border: #2d2d2b; --grid: #262624;
    --text: #f0efec; --text-2: #c3c2b7; --text-3: #9a998f;
    --s1: #3987e5; --s2: #d95926; --s3: #199e70; --s4: #c98500;
    --s5: #a78bfa; --s6: #22b8cf; --s7: #f06595; --s8: #a3b81e;
    --track: #2d2d2b;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #121211; --surface: #1a1a19; --border: #2d2d2b; --grid: #262624;
  --text: #f0efec; --text-2: #c3c2b7; --text-3: #9a998f;
  --s1: #3987e5; --s2: #d95926; --s3: #199e70; --s4: #c98500;
  --s5: #a78bfa; --s6: #22b8cf; --s7: #f06595; --s8: #a3b81e;
  --track: #2d2d2b;
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--bg); color: var(--text);
  font: 14px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-variant-numeric: tabular-nums;
}
main { max-width: 1180px; margin: 0 auto; padding: 24px 16px 48px; }
header { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: end; justify-content: space-between; margin-bottom: 20px; }
h1 { font-size: 22px; margin: 0; letter-spacing: -0.01em; }
h2 { font-size: 13px; font-weight: 600; margin: 0 0 12px; color: var(--text-2); text-transform: uppercase; letter-spacing: 0.04em; }
.sub { color: var(--text-3); font-size: 13px; margin-top: 2px; }
.tabs { display: flex; gap: 2px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 3px; }
.tabs button { border: 0; background: none; color: var(--text-2); font: inherit; font-size: 13px; padding: 5px 10px; border-radius: 6px; cursor: pointer; }
.tabs button[aria-pressed="true"] { background: var(--text); color: var(--surface); }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 16px; min-width: 0; }
.grid { display: grid; gap: 12px; margin-bottom: 12px; }
.tiles { grid-template-columns: repeat(6, minmax(0, 1fr)); }
@media (max-width: 1000px) { .tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (max-width: 720px) { .tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 520px) { .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tile .value { font-size: 20px; } }
.tile .value, .tile .note { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tile .label { color: var(--text-2); font-size: 12px; }
.tile .value { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; margin-top: 2px; }
.tile .note { color: var(--text-3); font-size: 12px; }
.two { grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }
.breakdown { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.breakdown .tall { grid-row: span 2; }
@media (max-width: 1000px) { .breakdown { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .breakdown { grid-template-columns: minmax(0, 1fr); } .breakdown .tall { grid-row: auto; } }
.meter { margin-bottom: 14px; }
.meter:last-child { margin-bottom: 0; }
.meter .row { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
.meter .bar { height: 8px; background: var(--track); border-radius: 4px; margin: 6px 0 4px; overflow: hidden; }
.meter .fill { height: 100%; border-radius: 4px; }
.meter .note { color: var(--text-3); font-size: 12px; }
.badge { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--text-2); }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--text-2); margin-bottom: 8px; }
.legend button { display: inline-flex; align-items: center; gap: 6px; border: 0; background: none; color: inherit; font: inherit; padding: 2px 0; cursor: pointer; }
.legend button[aria-pressed="false"] { opacity: 0.4; text-decoration: line-through; }
.sw { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.chart { position: relative; }
.chart { min-height: 220px; }
.chart svg { display: block; overflow: visible; }
.chart .hit:hover { fill: var(--text); fill-opacity: 0.06; }
.chart text { fill: var(--text-3); font-size: 11px; }
.tip { position: absolute; pointer-events: none; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 12px; box-shadow: 0 4px 16px rgb(0 0 0 / 0.12); white-space: nowrap; z-index: 2; display: none; }
.tip b { display: block; margin-bottom: 4px; color: var(--text); }
.tip div { display: flex; align-items: center; gap: 6px; color: var(--text-2); }
.tip div span:last-child { margin-left: auto; padding-left: 12px; color: var(--text); }
.chart-head { display: flex; justify-content: space-between; align-items: start; gap: 8px; }
.more { margin-top: 8px; }
.link { background: none; border: 0; color: var(--text-2); font: inherit; font-size: 12px; cursor: pointer; text-decoration: underline; padding: 0; }
.list { list-style: none; margin: 0; padding: 0; }
.list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 6px 0; border-top: 1px solid var(--grid); font-size: 13px; }
.list li:first-child { border-top: 0; }
.list .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.list .val { color: var(--text-2); text-align: right; }
.list .bar { grid-column: 1 / -1; height: 4px; background: var(--track); border-radius: 2px; overflow: hidden; }
.list .bar i { display: block; height: 100%; background: var(--s1); border-radius: 2px; }
.list li.more-row { display: block; }
.list .meta { grid-column: 1 / -1; color: var(--text-3); font-size: 12px; }
.empty { color: var(--text-3); font-size: 13px; }
.table-wrap { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
th, td { text-align: left; padding: 7px 10px 7px 0; border-top: 1px solid var(--grid); white-space: nowrap; }
th { color: var(--text-3); font-weight: 500; border-top: 0; }
td.num, th.num { text-align: right; }
.err { color: var(--crit); }
footer { color: var(--text-3); font-size: 12px; margin-top: 20px; }
.trends { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (max-width: 760px) { .trends { grid-template-columns: minmax(0, 1fr); } }
.trend select {
  font: inherit; font-size: 13px; color: var(--text); background: var(--bg);
  border: 1px solid var(--border); border-radius: 8px; padding: 5px 8px;
  max-width: 100%;
}
.trend-total { font-size: 20px; font-weight: 600; letter-spacing: -0.01em; margin: 2px 0 4px; }
.trend-note { color: var(--text-3); font-size: 12px; margin-top: 6px; }
.chart .line-hit:hover { stroke: var(--text); stroke-opacity: 0.25; }
</style>
</head>
<body>
<main>
  <header>
    <div>
      <h1>Claude Usage</h1>
      <div class="sub" id="updated">Loading…</div>
    </div>
    <div class="tabs" role="group" aria-label="Time range" id="tabs"></div>
  </header>

  <section class="grid tiles" id="tiles"></section>

  <section class="grid two">
    <div class="card">
      <h2>Subscription limits</h2>
      <div id="limits"></div>
    </div>
    <div class="card">
      <div class="chart-head"><h2>Requests</h2></div>
      <div class="chart" id="requests-chart"></div>
    </div>
  </section>

  <section class="grid trends" id="trends"></section>

  <section class="grid">
    <div class="card">
      <div class="chart-head"><h2>Tokens</h2><button class="link" id="table-toggle">Show table</button></div>
      <div class="legend" id="token-legend"></div>
      <div class="chart" id="tokens-chart"></div>
      <div class="table-wrap" id="tokens-table" hidden></div>
    </div>
  </section>

  <section class="grid">
    <div class="card">
      <div class="chart-head"><h2>API cost equivalent</h2></div>
      <div class="chart" id="cost-chart"></div>
    </div>
  </section>

  <section class="grid breakdown">
    <div class="card tall"><h2>Tools called</h2><ul class="list" id="tools"></ul></div>
    <div class="card"><h2>Models</h2><ul class="list" id="models"></ul></div>
    <div class="card"><h2>Clients</h2><ul class="list" id="clients"></ul></div>
    <div class="card"><h2>Stop reasons</h2><ul class="list" id="stopReasons"></ul></div>
    <div class="card"><h2>Errors</h2><ul class="list" id="errorTypes"></ul></div>
    <div class="card"><h2>Thinking</h2><ul class="list" id="thinking"></ul></div>
    <div class="card"><h2>Effort</h2><ul class="list" id="effort"></ul></div>
  </section>

  <section class="grid">
    <div class="card">
      <h2>Recent requests</h2>
      <div id="recent"></div>
    </div>
  </section>

  <footer>Metadata only: no prompts or completions are stored. Data from <a href="/stats.json" style="color:inherit">/stats.json</a>; totals refresh every few minutes, recent requests every minute.</footer>
</main>
<script>
(() => {
  const RANGES = ["12h", "24h", "7d", "30d", "90d", "365d"];
  const MODEL_COLORS = ["var(--s1)", "var(--s5)", "var(--s3)", "var(--s2)", "var(--s6)", "var(--s7)", "var(--s4)", "var(--s8)"];
  const SERIES = [
    { key: "input_tokens", name: "Input", color: "var(--s1)" },
    { key: "output_tokens", name: "Output", color: "var(--s2)" },
    { key: "cache_read", name: "Cache read", color: "var(--s3)" },
    { key: "cache_write", name: "Cache write", color: "var(--s4)" },
  ];
  const LIST_LIMIT = 6, TOOLS_LIMIT = 12, RECENT_LIMIT = 15;
  let range = "30d";
  try { range = localStorage.getItem("range") || range; } catch {}
  if (!RANGES.includes(range)) range = "30d";
  // UI state that must survive the once-a-minute refresh.
  const expanded = new Set();
  const hidden = new Set();
  let data = null, rows = [];
  // Trend panels (Amp-style lines), one pick (model or "all") per panel.
  const trendPick = {};
  let modelSeries = [];

  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "style") node.style.cssText = v;
      else if (k === "class") node.className = v;
      else node.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) node.append(kid instanceof Node ? kid : String(kid));
    return node;
  };
  const svg = (tag, attrs = {}) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const n = (v) => Number(v) || 0;
  const compactFmt = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const compact = (v) => compactFmt.format(n(v));
  const usd = (v) => {
    v = n(v);
    const digits = v > 0 && v < 1 ? 4 : 2;
    return "$" + v.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  const usdAxis = (v) => v === 0 ? "$0" : v >= 1 ? "$" + compact(v) : "$" + Number(v.toPrecision(2));
  const full = (v) => new Intl.NumberFormat("en").format(Math.round(n(v)));
  const ms = (v) => v == null ? "–" : n(v) >= 1000 ? (n(v) / 1000).toFixed(1) + "s" : Math.round(n(v)) + "ms";
  const pct = (v) => (n(v) * 100).toFixed(n(v) > 0 && n(v) < 0.01 ? 1 : 0) + "%";
  const ratio = (a, b) => n(b) ? n(a) / n(b) : 0;
  const ago = (ts) => {
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return Math.max(0, s) + "s ago";
    if (s < 3600) return Math.round(s / 60) + "m ago";
    if (s < 86400) return Math.round(s / 3600) + "h ago";
    return Math.round(s / 86400) + "d ago";
  };
  const until = (epochSec) => {
    const s = Math.round(epochSec - Date.now() / 1000);
    if (s <= 0) return "now";
    const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    if (h >= 24) return Math.floor(h / 24) + "d " + (h % 24) + "h";
    return h ? h + "h " + m + "m" : m + "m";
  };
  const when = (ts, bucketMs) => {
    const d = new Date(ts);
    return bucketMs < 86400000
      ? d.toLocaleTimeString([], { hour: "numeric" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const toggle = (label, isOpen, onClick) => {
    const b = el("button", { type: "button", class: "link", "aria-expanded": String(isOpen) }, label);
    b.onclick = onClick;
    return b;
  };

  function tabs() {
    const box = $("tabs");
    box.replaceChildren(...RANGES.map((r) => {
      const b = el("button", { type: "button", "aria-pressed": String(r === range) }, r);
      b.onclick = () => { range = r; try { localStorage.setItem("range", r); } catch {} tabs(); load(); };
      return b;
    }));
  }

  function tiles(t, days) {
    t = t || {};
    const req = n(t.requests);
    const prompt = n(t.input_tokens) + n(t.cache_read) + n(t.cache_write);
    const totalTokens = prompt + n(t.output_tokens);
    const items = [
      ["API cost equivalent", usd(t.cost_usd), n(t.unpriced) ? n(t.unpriced) + " requests unpriced" : "at pay-as-you-go prices"],
      ["Requests", compact(req), full(req) + " in " + days],
      ["Input tokens", compact(t.input_tokens), "uncached prompt"],
      ["Total tokens", compact(totalTokens), "input + output + cache"],
      ["Output tokens", compact(t.output_tokens), full(t.output_tokens)],
      ["Cache read", compact(t.cache_read), prompt ? pct(ratio(t.cache_read, prompt)) + " of prompt tokens" : ""],
      ["Cache write", compact(t.cache_write), full(t.cache_write)],
      ["Tool calls", compact(t.tool_calls), req ? ratio(t.tool_calls, req).toFixed(1) + " per request" : ""],
      ["Errors", compact(t.errors), req ? pct(ratio(t.errors, req)) + " of requests" : ""],
      ["Avg latency", ms(t.avg_ms), "max " + ms(t.max_ms)],
      ["Avg first token", ms(t.avg_ttft_ms), "streamed requests"],
      ["Avg conversation", req ? Math.round(ratio(t.messages, req)) + " msgs" : "–", compact(t.request_bytes) + "B sent in total"],
    ];
    $("tiles").replaceChildren(...items.map(([l, v, note]) =>
      el("div", { class: "card tile" }, el("div", { class: "label" }, l), el("div", { class: "value", title: v }, v), el("div", { class: "note", title: note }, note))));
  }

  function limits(rl) {
    const box = $("limits");
    if (!rl) { box.replaceChildren(el("p", { class: "empty" }, "No rate-limit data yet.")); return; }
    const meter = (label, util, reset) => {
      const u = Math.max(0, Math.min(1, n(util)));
      const color = u >= 0.9 ? "var(--crit)" : u >= 0.7 ? "var(--warn)" : "var(--good)";
      const state = u >= 0.9 ? "Critical" : u >= 0.7 ? "High" : "OK";
      return el("div", { class: "meter" },
        el("div", { class: "row" }, el("span", {}, label), el("strong", {}, util == null ? "–" : pct(u))),
        el("div", { class: "bar", role: "meter", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(u * 100)), "aria-label": label },
          el("div", { class: "fill", style: "width:" + (u * 100) + "%;background:" + color })),
        el("div", { class: "note" }, state + (reset ? " · resets in " + until(reset) : "")));
    };
    box.replaceChildren(
      meter("5-hour window", rl.rl_5h, rl.rl_5h_reset),
      meter("7-day window", rl.rl_7d, rl.rl_7d_reset),
      el("div", { class: "note", style: "color:var(--text-3);font-size:12px" },
        "Status: " + (rl.rl_status || "–") + " · extra usage: " + (rl.rl_overage || "–") + " · as of " + ago(rl.ts)),
    );
  }

  function fillBuckets(rows, since, now, bucketMs) {
    const map = new Map(rows.map((r) => [n(r.bucket), r]));
    const out = [];
    for (let b = Math.floor(since / bucketMs) * bucketMs; b <= now; b += bucketMs) out.push(map.get(b) || { bucket: b });
    return out;
  }

  // Smallest 1/2/2.5/5 x 10^k step that is at least raw.
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    return [1, 2, 2.5, 5, 10].find((m) => m * p >= raw * 0.999999) * p;
  }

  // Drawn at the container's real pixel size so text is never stretched.
  function barChart(box, rows, series, bucketMs, money) {
    const axis = money ? usdAxis : compact, value = money ? usd : full;
    const W = Math.max(240, Math.floor(box.clientWidth || 600)), H = 220, R = 4, T = 10, B = 24;
    const totals = rows.map((r) => series.reduce((s, x) => s + n(r[x.key]), 0));
    const max = Math.max(0, ...totals);
    let step = niceStep(max / 5);
    if (!money) step = Math.max(1, step);
    const ticks = Math.max(1, Math.ceil(max / step - 1e-9));
    const top = step * ticks;
    const labels = Array.from({ length: ticks + 1 }, (_, i) => axis(step * i));
    const L = Math.max(...labels.map((s) => s.length)) * 6.5 + 12;
    const root = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
    const y = (v) => T + (H - T - B) * (1 - v / top);
    labels.forEach((text, i) => {
      const yy = Math.round(y(step * i)) + 0.5;
      root.append(svg("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: "var(--grid)", "stroke-width": 1 }));
      const t = svg("text", { x: L - 8, y: yy + 4, "text-anchor": "end" }); t.textContent = text; root.append(t);
    });
    const slot = (W - L - R) / Math.max(1, rows.length);
    const bw = Math.max(1, Math.min(28, slot * 0.75));
    const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((W - L - R) / 72))));
    const tip = el("div", { class: "tip" });
    rows.forEach((r, i) => {
      const x = L + slot * i + (slot - bw) / 2;
      let acc = 0;
      const segs = series.filter((s) => n(r[s.key]) > 0);
      segs.forEach((s, j) => {
        const v = n(r[s.key]);
        const y1 = y(acc + v), y0 = y(acc);
        // 1px surface gap between stacked segments; keep tiny values visible.
        const h = Math.max(1, y0 - y1 - (j > 0 ? 1 : 0));
        const top1 = y0 - h - (j > 0 ? 1 : 0);
        if (j === segs.length - 1) {
          const rr = Math.min(3, bw / 2, h);
          root.append(svg("path", { fill: s.color, d: "M" + x + "," + (top1 + h) + "V" + (top1 + rr) + "Q" + x + "," + top1 + " " + (x + rr) + "," + top1 + "H" + (x + bw - rr) + "Q" + (x + bw) + "," + top1 + " " + (x + bw) + "," + (top1 + rr) + "V" + (top1 + h) + "Z" }));
        } else {
          root.append(svg("rect", { x, y: top1, width: bw, height: h, fill: s.color }));
        }
        acc += v;
      });
      if (i % labelEvery === 0) {
        const t = svg("text", { x: L + slot * i + slot / 2, y: H - 6, "text-anchor": "middle" });
        t.textContent = when(n(r.bucket), bucketMs); root.append(t);
      }
      const hit = svg("rect", { class: "hit", x: L + slot * i, y: T, width: slot, height: H - T - B, fill: "transparent" });
      hit.addEventListener("mouseenter", () => {
        const head = new Date(n(r.bucket)).toLocaleString([], bucketMs < 86400000 ? { month: "short", day: "numeric", hour: "numeric" } : { weekday: "short", month: "short", day: "numeric" });
        const lines = series.map((s) => el("div", {}, el("span", { class: "sw", style: "background:" + s.color }), el("span", {}, s.name), el("span", {}, value(r[s.key]))));
        if (series.length > 1) lines.push(el("div", {}, el("span", {}, "Total"), el("span", {}, value(totals[i]))));
        tip.replaceChildren(el("b", {}, head), ...lines);
        tip.style.display = "block";
      });
      hit.addEventListener("mousemove", (e) => {
        const b = box.getBoundingClientRect();
        const left = e.clientX - b.left + 12;
        tip.style.left = Math.max(0, Math.min(left, b.width - tip.offsetWidth)) + "px";
        tip.style.top = Math.max(0, e.clientY - b.top - tip.offsetHeight - 8) + "px";
      });
      hit.addEventListener("mouseleave", () => { tip.style.display = "none"; });
      root.append(hit);
    });
    root.setAttribute("aria-label", series.map((s) => s.name).join(", ") + " per " + (bucketMs < 86400000 ? "hour" : "day"));
    box.replaceChildren(root, tip);
  }

  function tokenTable(rows, bucketMs) {
    const head = el("tr", {}, el("th", {}, "Period"), ...SERIES.map((s) => el("th", { class: "num" }, s.name)), el("th", { class: "num" }, "Requests"));
    const body = rows.filter((r) => n(r.requests)).reverse().map((r) =>
      el("tr", {}, el("td", {}, when(n(r.bucket), bucketMs)), ...SERIES.map((s) => el("td", { class: "num" }, full(r[s.key]))), el("td", { class: "num" }, full(r.requests))));
    $("tokens-table").replaceChildren(el("table", {}, el("thead", {}, head), el("tbody", {}, ...body)));
  }

  function legend() {
    $("token-legend").replaceChildren(...SERIES.map((s) => {
      const b = el("button", { type: "button", "aria-pressed": String(!hidden.has(s.key)), title: "Show or hide " + s.name },
        el("span", { class: "sw", style: "background:" + s.color }), s.name);
      b.onclick = () => {
        if (hidden.has(s.key)) hidden.delete(s.key);
        else if (hidden.size < SERIES.length - 1) hidden.add(s.key);
        legend();
        charts();
      };
      return b;
    }));
  }

  function list(id, items, valueKey, fmt, meta, limit = LIST_LIMIT) {
    const box = $(id);
    if (!items || !items.length) { box.replaceChildren(el("li", { class: "empty" }, "Nothing yet.")); return; }
    const open = expanded.has(id);
    const shown = open ? items : items.slice(0, limit);
    const max = Math.max(1, ...items.map((r) => n(r[valueKey])));
    const lis = shown.map((r) => el("li", {},
      el("span", { class: "name", title: String(r.name) }, String(r.name)),
      el("span", { class: "val" }, fmt(r)),
      el("span", { class: "bar" }, el("i", { style: "width:" + (n(r[valueKey]) / max * 100) + "%" })),
      meta ? el("span", { class: "meta" }, meta(r)) : null));
    if (items.length > limit) {
      lis.push(el("li", { class: "more-row" }, toggle(open ? "Show fewer" : "Show all " + items.length, open, () => {
        if (open) expanded.delete(id); else expanded.add(id);
        lists();
      })));
    }
    box.replaceChildren(...lis);
  }
  const reqMeta = (r) => usd(r.cost_usd) + " · " + compact(r.input_tokens) + " in · " + compact(r.output_tokens) + " out · " + compact(r.cache_read) + " cached · " + ms(r.avg_ms) + " avg" + (n(r.errors) ? " · " + r.errors + " errors" : "");

  function lists() {
    const d = data || {};
    list("tools", d.tools, "calls", (r) => full(r.calls) + " calls", (r) => "in " + full(r.requests) + " requests", TOOLS_LIMIT);
    for (const id of ["models", "clients", "stopReasons", "thinking", "effort"]) list(id, d[id], "requests", (r) => full(r.requests), reqMeta);
    list("errorTypes", d.errorTypes, "requests", (r) => full(r.requests));
  }

  function recent(all) {
    all = all || [];
    const open = expanded.has("recent");
    const rows = open ? all : all.slice(0, RECENT_LIMIT);
    const cols = ["When", "Model", "Client", "Status", "Stop", "Input", "Output", "Cache r/w", "Cost", "Tools", "Thinking", "Latency", "TTFT"];
    const head = el("tr", {}, ...cols.map((c, i) => el("th", { class: i >= 5 && i !== 9 && i !== 10 ? "num" : "" }, c)));
    const body = rows.map((r) => {
      let tools = [];
      try { tools = JSON.parse(r.tool_names || "[]"); } catch {}
      const uniq = [...new Set(tools)];
      const toolText = tools.length ? tools.length + " (" + uniq.slice(0, 2).join(", ") + (uniq.length > 2 ? ", …" : "") + ")" : "–";
      return el("tr", {},
        el("td", { title: new Date(n(r.ts)).toLocaleString() }, ago(n(r.ts))),
        el("td", {}, r.model || "–"),
        el("td", {}, r.client || "–"),
        el("td", { class: n(r.status) >= 400 ? "err" : "" }, String(r.status) + (r.error_type ? " " + r.error_type : "")),
        el("td", {}, r.stop_reason || "–"),
        el("td", { class: "num" }, full(r.input_tokens)),
        el("td", { class: "num" }, full(r.output_tokens)),
        el("td", { class: "num" }, compact(r.cache_read) + " / " + compact(r.cache_write)),
        el("td", { class: "num" }, r.cost_usd == null ? "–" : usd(r.cost_usd)),
        el("td", { title: uniq.join(", ") }, toolText),
        el("td", {}, (r.thinking || "–") + (r.effort ? " · " + r.effort : "")),
        el("td", { class: "num" }, ms(r.ms)),
        el("td", { class: "num" }, ms(r.ttft_ms)));
    });
    if (!body.length) { $("recent").replaceChildren(el("p", { class: "empty" }, "No requests yet.")); return; }
    const kids = [el("div", { class: "table-wrap" }, el("table", {}, el("thead", {}, head), el("tbody", {}, ...body)))];
    if (all.length > RECENT_LIMIT) {
      kids.push(el("div", { class: "more" }, toggle(open ? "Show fewer" : "Show all " + all.length, open, () => {
        if (open) expanded.delete("recent"); else expanded.add("recent");
        recent(all);
      })));
    }
    $("recent").replaceChildren(...kids);
  }


  const TRENDS = [
    { id: "spend", title: "Spend by Model", key: "cost_usd", fmt: usd, axis: usdAxis, all: true },
    { id: "requests", title: "Requests by Model", key: "requests", fmt: full, axis: compact, all: true },
    { id: "ttft", title: "P50 TTFT by Model", key: "p50_ttft_ms", fmt: ms, axis: ms, all: false },
    { id: "tokens", title: "All Tokens", key: "tokens", fmt: full, axis: compact, all: true },
  ];

  function trendCards() {
    $("trends").replaceChildren(...TRENDS.map((t) => {
      const card = el("div", { class: "card trend" },
        el("div", { class: "chart-head" },
          el("select", { id: "trend-" + t.id, "aria-label": t.title })),
        el("div", { class: "trend-total", id: "trend-total-" + t.id }),
        el("div", { class: "chart", id: "trend-chart-" + t.id }),
        el("div", { class: "trend-note", id: "trend-note-" + t.id }));
      const sel = card.querySelector("select");
      sel.onchange = () => { trendPick[t.id] = sel.value; trends(); };
      return card;
    }));
  }

  function trendModels() {
    const totals = new Map();
    for (const r of modelSeries) totals.set(r.name, (totals.get(r.name) || 0) + n(r.cost_usd) + n(r.requests));
    return [...totals.keys()].sort();
  }

  function trendPoints(t, pick) {
    const byBucket = new Map();
    for (const r of modelSeries) {
      if (pick !== "all" && r.name !== pick) continue;
      const b = n(r.bucket);
      const cur = byBucket.get(b);
      if (t.key === "p50_ttft_ms") {
        // "all" is never offered for TTFT, so a pick is a single model here.
        byBucket.set(b, r.p50_ttft_ms == null ? null : n(r.p50_ttft_ms));
      } else {
        byBucket.set(b, (cur || 0) + n(r[t.key]));
      }
    }
    return rows.map((r) => {
      const b = n(r.bucket);
      return byBucket.has(b) ? byBucket.get(b) : (t.key === "p50_ttft_ms" ? null : 0);
    });
  }

  // Amp-style line panel: thin line(s), 0 baseline, total up top, hover tip.
  // Missing TTFT buckets (null) break the line instead of dipping to zero.
  function lineChart(box, points, bucketMs, t, color) {
    const W = Math.max(240, Math.floor(box.clientWidth || 600)), H = 220, R = 8, T = 10, B = 24;
    const vals = points.filter((v) => v != null);
    const max = Math.max(0, ...vals);
    let step = niceStep(max / 5);
    if (t.key !== "cost_usd") step = Math.max(1, step);
    const ticks = Math.max(1, Math.ceil(max / step - 1e-9));
    const top = step * ticks > 0 ? step * ticks : step;
    const labels = Array.from({ length: ticks + 1 }, (_, i) => t.axis(step * i));
    const L = Math.max(...labels.map((x) => x.length)) * 6.5 + 12;
    const root = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
    const y = (v) => T + (H - T - B) * (1 - v / top);
    const x = (i) => rows.length <= 1 ? L + (W - L - R) / 2 : L + (W - L - R) * (i / (rows.length - 1));
    labels.forEach((text, i) => {
      const yy = Math.round(y(step * i)) + 0.5;
      root.append(svg("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: "var(--grid)", "stroke-width": 1 }));
      const tx = svg("text", { x: L - 8, y: yy + 4, "text-anchor": "end" }); tx.textContent = text; root.append(tx);
    });
    const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((W - L - R) / 72))));
    let lastLabelX = -Infinity;
    rows.forEach((r, i) => {
      const isLast = i === rows.length - 1;
      if (i % labelEvery !== 0 && !isLast) return;
      // Don't crowd the right edge: "Just now" replaces a nearby tick.
      if (!isLast && (W - R) - x(i) < 56) return;
      if (isLast && x(i) - lastLabelX < 56) {
        const prev = root.querySelector(".x-last");
        if (prev) prev.remove();
      }
      const tx = svg("text", { class: "x-last", x: x(i), y: H - 6, "text-anchor": isLast ? "end" : "middle" });
      tx.textContent = isLast && rows.length > 1 ? "Just now" : when(n(r.bucket), bucketMs);
      if (!isLast) lastLabelX = x(i);
      root.append(tx);
    });
    // Build path segments, breaking at nulls.
    let d = "", run = false;
    points.forEach((v, i) => {
      if (v == null || !(v >= 0)) { run = false; return; }
      d += (run ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1);
      run = true;
    });
    if (d) root.append(svg("path", { d, fill: "none", stroke: color, "stroke-width": 1.75, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    const tip = el("div", { class: "tip" });
    points.forEach((v, i) => {
      if (v == null) return;
      const c = svg("circle", { cx: x(i), cy: y(v), r: 3, fill: color, opacity: "0" });
      root.append(c);
      const slot = rows.length > 1 ? (W - L - R) / (rows.length - 1) : W - L - R;
      const hit = svg("rect", { class: "hit line-hit", x: Math.max(L, x(i) - slot / 2), y: T, width: slot, height: H - T - B, fill: "transparent" });
      hit.addEventListener("mouseenter", () => {
        c.setAttribute("opacity", "1");
        const head = new Date(n(rows[i].bucket)).toLocaleString([], bucketMs < 86400000 ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { weekday: "short", month: "short", day: "numeric" });
        tip.replaceChildren(el("b", {}, head), el("div", {}, el("span", { class: "sw", style: "background:" + color }), el("span", {}, t.title), el("span", {}, t.fmt(v))));
        tip.style.display = "block";
      });
      hit.addEventListener("mousemove", (e) => {
        const b = box.getBoundingClientRect();
        tip.style.left = Math.max(0, Math.min(e.clientX - b.left + 12, b.width - tip.offsetWidth)) + "px";
        tip.style.top = Math.max(0, e.clientY - b.top - tip.offsetHeight - 8) + "px";
      });
      hit.addEventListener("mouseleave", () => { c.setAttribute("opacity", "0"); tip.style.display = "none"; });
      root.append(hit);
    });
    return [root, tip];
  }

  function trends() {
    if (!data) return;
    const b = data.bucketMs;
    const models = trendModels();
    const colorOf = (name) => MODEL_COLORS[Math.max(0, models.indexOf(name)) % MODEL_COLORS.length];
    for (const t of TRENDS) {
      const sel = $("trend-" + t.id);
      if (!sel) continue;
      const options = [...(t.all ? [{ value: "all", label: t.title.replace(" by Model", "") + " (all models)" }] : []),
        ...models.map((m) => ({ value: m, label: m }))];
      const wanted = trendPick[t.id] && options.some((o) => o.value === trendPick[t.id]) ? trendPick[t.id] : (t.all ? "all" : models[0]);
      trendPick[t.id] = wanted;
      sel.replaceChildren(...options.map((o) => {
        const opt = document.createElement("option");
        opt.value = o.value; opt.textContent = o.label; opt.selected = o.value === wanted;
        return opt;
      }));
      const box = $("trend-chart-" + t.id);
      const totalEl = $("trend-total-" + t.id);
      const noteEl = $("trend-note-" + t.id);
      if (!models.length) {
        box.replaceChildren(el("p", { class: "empty" }, "No data in this range yet."));
        totalEl.textContent = "";
        noteEl.textContent = "";
        continue;
      }
      const points = trendPoints(t, wanted);
      const vals = points.filter((v) => v != null);
      totalEl.textContent = t.key === "p50_ttft_ms"
        ? (vals.length ? ms(vals[vals.length - 1]) : "–")
        : t.fmt(vals.reduce((a, c) => a + c, 0));
      const color = wanted === "all" ? "var(--s1)" : colorOf(wanted);
      box.replaceChildren(...lineChart(box, points, b, t, color));
      noteEl.textContent = t.key === "p50_ttft_ms"
        ? "Median first-token time per " + (b < 86400000 ? "bucket" : "day") + "; gaps have no streamed requests."
        : wanted === "all" ? "All models combined." : "";
    }
  }

  function charts() {
    if (!data) return;
    trends();
    const b = data.bucketMs;
    barChart($("tokens-chart"), rows, SERIES.filter((s) => !hidden.has(s.key)), b);
    barChart($("cost-chart"), rows, [{ key: "cost_usd", name: "API cost", color: "var(--s1)" }], b, true);
    barChart($("requests-chart"), rows, [{ key: "requests", name: "Requests", color: "var(--s1)" }], b);
  }

  $("table-toggle").onclick = () => {
    const t = $("tokens-table"); t.hidden = !t.hidden;
    $("table-toggle").textContent = t.hidden ? "Show table" : "Hide table";
  };

  let lastWidth = 0, frame = 0;
  new ResizeObserver(() => {
    const w = document.querySelector("main").clientWidth;
    if (w === lastWidth) return;
    lastWidth = w;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(charts);
  }).observe(document.querySelector("main"));

  async function load() {
    const want = range;
    try {
      const res = await fetch("/stats.json?range=" + encodeURIComponent(want));
      if (!res.ok) throw new Error("HTTP " + res.status);
      const d = await res.json();
      if (want !== range) return; // a newer range was picked meanwhile
      const days = want === "12h" ? "12 hours" : want === "24h" ? "24 hours" : want.replace("d", " days");
      data = d;
      rows = fillBuckets(d.series || [], d.since, d.now, d.bucketMs);
      modelSeries = d.modelSeries || [];
      tiles(d.totals, days);
      limits(d.rateLimit);
      charts();
      tokenTable(rows, d.bucketMs);
      lists();
      recent(d.recent);
      $("updated").textContent = "Last " + days + " · updated " + new Date().toLocaleTimeString();
    } catch (e) {
      $("updated").textContent = "Could not load stats (" + e.message + ")";
    }
  }

  tabs();
  legend();
  trendCards();
  load();
  // Hidden tabs skip the poll and catch up when shown again.
  setInterval(() => { if (!document.hidden) load(); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
})();
</script>
</body>
</html>`;
