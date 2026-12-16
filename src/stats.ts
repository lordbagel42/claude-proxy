/**
 * SQL for the stats store: one metadata row per proxied request (never
 * prompt or completion text) and the aggregates behind the public page.
 * The page is public, so results never break usage down by proxy key.
 *
 * Durable Objects bill (and the Free plan caps) every row a query visits, so
 * the page never aggregates in SQL. Completed days are folded once into
 * 6-hour rollups (`foldStats`), and each page computation reads every row it
 * needs exactly once, adding them up in JavaScript (`collectStats`).
 */

export const SCHEMA = `CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  key TEXT NOT NULL,
  path TEXT NOT NULL,
  model TEXT,
  client TEXT,
  stream INTEGER NOT NULL,
  status INTEGER NOT NULL,
  error_type TEXT,
  stop_reason TEXT,
  ms INTEGER NOT NULL,
  ttft_ms INTEGER,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0,
  cache_write INTEGER NOT NULL DEFAULT 0,
  web_searches INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL,  -- pay-as-you-go API price equivalent; NULL if unknown
  max_tokens INTEGER,
  thinking TEXT,
  thinking_budget INTEGER,
  effort TEXT,
  tools_offered INTEGER NOT NULL DEFAULT 0,
  tool_calls INTEGER NOT NULL DEFAULT 0,
  tool_names TEXT NOT NULL DEFAULT '[]',
  messages INTEGER NOT NULL DEFAULT 0,
  request_bytes INTEGER NOT NULL DEFAULT 0,
  rl_status TEXT,
  rl_overage TEXT,
  rl_5h REAL,
  rl_7d REAL,
  rl_5h_reset INTEGER,
  rl_7d_reset INTEGER
);
CREATE INDEX IF NOT EXISTS requests_ts ON requests (ts);
-- Folded requests: sums per 6-hour period and combination of labels.
CREATE TABLE IF NOT EXISTS rollup (
  period INTEGER NOT NULL,
  model TEXT NOT NULL,
  client TEXT NOT NULL,
  stop_reason TEXT NOT NULL,
  thinking TEXT NOT NULL,
  effort TEXT NOT NULL,
  error TEXT NOT NULL,  -- '' for successful requests
  requests INTEGER NOT NULL,
  errors INTEGER NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_read INTEGER NOT NULL,
  cache_write INTEGER NOT NULL,
  tool_calls INTEGER NOT NULL,
  web_searches INTEGER NOT NULL,
  cost REAL NOT NULL,
  priced INTEGER NOT NULL,
  unpriced INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  ttft INTEGER NOT NULL,
  ttft_samples INTEGER NOT NULL,
  messages INTEGER NOT NULL,
  request_bytes INTEGER NOT NULL,
  max_ms INTEGER NOT NULL,
  PRIMARY KEY (period, model, client, stop_reason, thinking, effort, error)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rollup_tools (
  period INTEGER NOT NULL,
  name TEXT NOT NULL,
  calls INTEGER NOT NULL,
  requests INTEGER NOT NULL,
  PRIMARY KEY (period, name)
) WITHOUT ROWID;
-- Exact median TTFT per model for each folded 6-hour period and day.
CREATE TABLE IF NOT EXISTS rollup_p50 (
  size INTEGER NOT NULL,
  bucket INTEGER NOT NULL,
  model TEXT NOT NULL,
  p50 INTEGER NOT NULL,
  PRIMARY KEY (size, bucket, model)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;`;

/** Column name -> value for one `requests` row. */
export type StatsRow = Record<string, string | number | null>;

export function insertSql(row: StatsRow): [string, (string | number | null)[]] {
  const columns = Object.keys(row);
  for (const column of columns) {
    if (!/^[a-z0-9_]+$/.test(column)) throw new Error(`bad column ${column}`);
  }
  return [
    `INSERT INTO requests (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
    Object.values(row),
  ];
}

/** Rows older than this are pruned; a bit beyond the longest range. */
export const RETENTION_MS = 400 * 86_400_000;

const DAY = 86_400_000;
/** Rollup granularity; divides a day and is the 7d range's bucket size. */
export const PERIOD_MS = 21_600_000;

const RANGES: Record<string, number> = {
  "12h": 0.5,
  "24h": 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
};

export function rangeDays(range: string | undefined): [string, number] {
  const key = range && Object.hasOwn(RANGES, range) ? range : "30d";
  return [key, RANGES[key] ?? 30];
}

/**
 * How long a range's aggregates are reused. Longer ranges cost more rows and
 * change less, so they are reused longer; see the read budget in the store.
 */
export function cacheMs(days: number): number {
  const minutes = days <= 1 ? 5 : days <= 7 ? 10 : days <= 30 ? 15 : 60;
  return minutes * 60_000;
}

const DIMS = [
  "model",
  "client",
  "stop_reason",
  "thinking",
  "effort",
  "error",
] as const;
const SUMS = [
  "requests",
  "errors",
  "input_tokens",
  "output_tokens",
  "cache_read",
  "cache_write",
  "tool_calls",
  "web_searches",
  "cost",
  "priced",
  "unpriced",
  "ms",
  "ttft",
  "ttft_samples",
  "messages",
  "request_bytes",
] as const;

type Tally = Record<(typeof SUMS)[number] | "max_ms", number>;
type Row = Record<string, unknown>;
export type Exec = (sql: string, ...bindings: unknown[]) => Row[];

/** Raw requests shaped like rollup rows (one request each). */
const RAW_FACTS = `SELECT ts, COALESCE(model, '(none)') AS model,
  COALESCE(client, '(none)') AS client,
  COALESCE(stop_reason, '(none)') AS stop_reason,
  COALESCE(thinking, '(none)') AS thinking,
  COALESCE(effort, '(none)') AS effort,
  CASE WHEN status >= 400 OR error_type IS NOT NULL
    THEN COALESCE(error_type, 'HTTP ' || status) ELSE '' END AS error,
  1 AS requests, (status >= 400 OR error_type IS NOT NULL) AS errors,
  input_tokens, output_tokens, cache_read, cache_write, tool_calls,
  web_searches, COALESCE(cost_usd, 0) AS cost, cost_usd IS NOT NULL AS priced,
  (cost_usd IS NULL AND (input_tokens + output_tokens) > 0) AS unpriced,
  ms, COALESCE(ttft_ms, 0) AS ttft, ttft_ms IS NOT NULL AS ttft_samples,
  messages, request_bytes, ms AS max_ms, ttft_ms, tool_names
  FROM requests WHERE ts >= ? AND ts < ?`;

function tally(): Tally {
  const t = { max_ms: 0 } as Tally;
  for (const key of SUMS) t[key] = 0;
  return t;
}

function add(t: Tally, row: Row): Tally {
  for (const key of SUMS) t[key] += Number(row[key]);
  t.max_ms = Math.max(t.max_ms, Number(row.max_ms));
  return t;
}

/** The page's per-group columns, matching what SQL aggregates returned. */
function totals(t: Tally) {
  const has = t.requests > 0;
  const sum = (v: number) => (has ? v : null);
  return {
    requests: t.requests,
    errors: sum(t.errors),
    input_tokens: sum(t.input_tokens),
    output_tokens: sum(t.output_tokens),
    cache_read: sum(t.cache_read),
    cache_write: sum(t.cache_write),
    tool_calls: sum(t.tool_calls),
    web_searches: sum(t.web_searches),
    cost_usd: t.priced ? t.cost : null,
    unpriced: sum(t.unpriced),
    avg_ms: has ? Math.round(t.ms / t.requests) : null,
    avg_ttft_ms: t.ttft_samples ? Math.round(t.ttft / t.ttft_samples) : null,
    ttft_samples: t.ttft_samples,
  };
}

function tallyFor<K>(map: Map<K, Tally>, key: K): Tally {
  const t = map.get(key) ?? tally();
  map.set(key, t);
  return t;
}

/** Tool name -> times called, from a `tool_names` JSON array. */
function toolCounts(json: unknown): Map<string, number> {
  const counts = new Map<string, number>();
  try {
    const names: unknown = JSON.parse(String(json));
    if (Array.isArray(names)) {
      for (const name of names) {
        const key = String(name);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  } catch {
    // Not JSON; count no tools.
  }
  return counts;
}

/** Upper-middle sample, as the page has always shown. */
function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] as number;
}

const floorTo = (ts: number, size: number) => Math.floor(ts / size) * size;

/**
 * Folds raw requests with `from <= ts < to` (both day boundaries) into the
 * rollup tables, once per completed day. Returns the number of requests.
 */
export function foldStats(exec: Exec, from: number, to: number): number {
  const rows = exec(RAW_FACTS, from, to);
  const cube = new Map<string, [Row, Tally]>();
  const tools = new Map<string, [number, string, number, number]>();
  const ttfts = new Map<string, [number, number, string, number[]]>();
  for (const row of rows) {
    const ts = Number(row.ts);
    const period = floorTo(ts, PERIOD_MS);
    const key = JSON.stringify([period, ...DIMS.map((d) => row[d])]);
    const entry = cube.get(key) ?? [{ ...row, period }, tally()];
    cube.set(key, entry);
    add(entry[1], row);
    for (const [name, calls] of toolCounts(row.tool_names)) {
      const toolKey = JSON.stringify([period, name]);
      const t = tools.get(toolKey) ?? [period, name, 0, 0];
      t[2] += calls;
      t[3] += 1;
      tools.set(toolKey, t);
    }
    if (row.ttft_ms === null) continue;
    for (const size of [PERIOD_MS, DAY]) {
      const bucket = floorTo(ts, size);
      const ttftKey = JSON.stringify([size, bucket, row.model]);
      const t = ttfts.get(ttftKey) ?? [size, bucket, String(row.model), []];
      t[3].push(Number(row.ttft_ms));
      ttfts.set(ttftKey, t);
    }
  }
  const columns = ["period", ...DIMS, ...SUMS, "max_ms"];
  const insert = `INSERT INTO rollup (${columns.join(", ")})
    VALUES (${columns.map(() => "?").join(", ")})`;
  for (const [row, t] of cube.values()) {
    exec(
      insert,
      row.period,
      ...DIMS.map((d) => row[d]),
      ...SUMS.map((s) => t[s]),
      t.max_ms,
    );
  }
  for (const t of tools.values()) {
    exec(
      "INSERT INTO rollup_tools (period, name, calls, requests) VALUES (?, ?, ?, ?)",
      ...t,
    );
  }
  for (const [size, bucket, model, values] of ttfts.values()) {
    exec(
      "INSERT INTO rollup_p50 (size, bucket, model, p50) VALUES (?, ?, ?, ?)",
      size,
      bucket,
      model,
      median(values),
    );
  }
  return rows.length;
}

/** Deletes requests and rollups older than `before`. */
export function pruneStats(exec: Exec, before: number): void {
  exec("DELETE FROM requests WHERE ts < ?", before);
  exec("DELETE FROM rollup WHERE period < ?", before);
  exec("DELETE FROM rollup_tools WHERE period < ?", before);
  for (const size of [PERIOD_MS, DAY]) {
    exec("DELETE FROM rollup_p50 WHERE size = ? AND bucket < ?", size, before);
  }
}

/**
 * The page's aggregates for a range. `folded` is the time before which raw
 * requests have been folded into the rollups (0 for none).
 */
export function collectStats(
  exec: Exec,
  range: string | undefined,
  folded = 0,
  now = Date.now(),
) {
  const [name, days] = rangeDays(range);
  const since = now - days * DAY;
  // 15-minute buckets for half a day, hourly for a day, 6-hourly for a
  // week, daily otherwise: enough points to show shape without huge rows.
  const bucketMs =
    days <= 0.5 ? 900_000 : days <= 1 ? 3_600_000 : days <= 7 ? PERIOD_MS : DAY;

  // Raw rows for the partial first bucket and everything not yet folded;
  // rollups for whole buckets in between. Rollups are too coarse for
  // buckets shorter than a period, so those ranges read only raw rows.
  if (bucketMs < PERIOD_MS) folded = 0;
  const cubeFrom = Math.max(
    since,
    Math.min(-floorTo(-since, bucketMs), folded),
  );
  const tailFrom = Math.max(cubeFrom, folded);
  const raw = [
    ...exec(RAW_FACTS, since, cubeFrom),
    ...exec(RAW_FACTS, tailFrom, Number.MAX_SAFE_INTEGER),
  ];
  const cube =
    cubeFrom < folded
      ? exec(
          "SELECT period AS ts, * FROM rollup WHERE period >= ? AND period < ?",
          cubeFrom,
          folded,
        )
      : [];

  const all = tally();
  const series = new Map<number, Tally>();
  const groups = Object.fromEntries(
    DIMS.map((d) => [d, new Map<string, Tally>()]),
  ) as Record<(typeof DIMS)[number], Map<string, Tally>>;
  const perModel = new Map<
    string,
    { bucket: number; name: string; t: Tally; ttfts: number[] }
  >();
  const tools = new Map<string, { calls: number; requests: number }>();
  for (const row of [...raw, ...cube]) {
    const bucket = floorTo(Number(row.ts), bucketMs);
    add(all, row);
    add(tallyFor(series, bucket), row);
    for (const d of DIMS) add(tallyFor(groups[d], String(row[d])), row);
    const key = JSON.stringify([bucket, row.model]);
    let m = perModel.get(key);
    if (!m) {
      m = { bucket, name: String(row.model), t: tally(), ttfts: [] };
      perModel.set(key, m);
    }
    add(m.t, row);
    if (row.ttft_ms !== undefined && row.ttft_ms !== null) {
      m.ttfts.push(Number(row.ttft_ms));
    }
    if (row.tool_names === undefined) continue;
    for (const [tool, calls] of toolCounts(row.tool_names)) {
      const t = tools.get(tool) ?? { calls: 0, requests: 0 };
      t.calls += calls;
      t.requests += 1;
      tools.set(tool, t);
    }
  }

  const p50 = new Map<string, number>();
  if (cubeFrom < folded) {
    for (const r of exec(
      "SELECT period, name, calls, requests FROM rollup_tools WHERE period >= ? AND period < ?",
      cubeFrom,
      folded,
    )) {
      const t = tools.get(String(r.name)) ?? { calls: 0, requests: 0 };
      t.calls += Number(r.calls);
      t.requests += Number(r.requests);
      tools.set(String(r.name), t);
    }
    for (const r of exec(
      "SELECT bucket, model, p50 FROM rollup_p50 WHERE size = ? AND bucket >= ? AND bucket < ?",
      bucketMs,
      cubeFrom,
      folded,
    )) {
      p50.set(JSON.stringify([Number(r.bucket), r.model]), Number(r.p50));
    }
  }

  const byRequests = (
    a: { name: string; requests: number },
    b: { name: string; requests: number },
  ) => b.requests - a.requests || (a.name < b.name ? -1 : 1);
  const breakdown = (d: (typeof DIMS)[number]) =>
    [...groups[d]]
      .map(([n, t]) => ({ name: n, ...totals(t) }))
      .sort(byRequests)
      .slice(0, 25);

  return {
    range: name,
    days,
    since,
    now,
    bucketMs,
    totals: {
      ...totals(all),
      messages: all.requests ? all.messages : null,
      request_bytes: all.requests ? all.request_bytes : null,
      max_ms: all.requests ? all.max_ms : null,
    },
    series: [...series]
      .sort(([a], [b]) => a - b)
      .map(([bucket, t]) => ({ bucket, ...totals(t) })),
    modelSeries: [...perModel.entries()]
      .sort(([, a], [, b]) => a.bucket - b.bucket || (a.name < b.name ? -1 : 1))
      .map(([key, m]) => ({
        bucket: m.bucket,
        name: m.name,
        tokens:
          m.t.input_tokens +
          m.t.output_tokens +
          m.t.cache_read +
          m.t.cache_write,
        cost_usd: m.t.priced ? m.t.cost : null,
        requests: m.t.requests,
        p50_ttft_ms: m.ttfts.length ? median(m.ttfts) : (p50.get(key) ?? null),
      })),
    models: breakdown("model"),
    clients: breakdown("client"),
    stopReasons: breakdown("stop_reason"),
    thinking: breakdown("thinking"),
    effort: breakdown("effort"),
    errorTypes: [...groups.error]
      .filter(([n]) => n !== "")
      .map(([n, t]) => ({ name: n, requests: t.requests }))
      .sort(byRequests)
      .slice(0, 25),
    tools: [...tools]
      .map(([n, t]) => ({ name: n, ...t }))
      .sort((a, b) => b.calls - a.calls || (a.name < b.name ? -1 : 1))
      .slice(0, 50),
  };
}

/**
 * The latest rate-limit reading and most recent requests (cheap). Readings
 * older than the 7-day window are stale, so the search stops there.
 */
export function collectLive(exec: Exec, now = Date.now()) {
  return {
    rateLimit:
      exec(
        `SELECT ts, rl_status, rl_overage, rl_5h, rl_7d, rl_5h_reset,
        rl_7d_reset FROM requests WHERE ts >= ? AND (rl_5h IS NOT NULL OR rl_7d IS NOT NULL)
        ORDER BY ts DESC LIMIT 1`,
        now - 7 * 86_400_000,
      )[0] ?? null,
    recent: exec(`SELECT ts, path, model, client, stream, status, error_type,
      stop_reason, ms, ttft_ms, input_tokens, output_tokens, cache_read,
      cache_write, cost_usd, tool_calls, tool_names, thinking, effort,
      max_tokens
      FROM requests ORDER BY ts DESC LIMIT 50`),
  };
}
