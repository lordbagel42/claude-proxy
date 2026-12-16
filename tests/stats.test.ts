import { describe, expect, it } from "vitest";
import { collectStats, foldStats, SCHEMA } from "../src/stats";

// node:sqlite has no types under this repo's worker-only tsconfig; pull it in
// through a variable specifier so the typechecker leaves it alone.
const specifier: string = "node:sqlite";
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...args: unknown[]): unknown;
    all(...args: unknown[]): Record<string, unknown>[];
  };
}
const { DatabaseSync } = (await import(/* @vite-ignore */ specifier)) as {
  DatabaseSync: new (path: string) => SqliteDb;
};

function seeded(now: number) {
  const db: SqliteDb = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const ins = db.prepare(
    `INSERT INTO requests (ts, key, path, model, client, stream, status, ms, ttft_ms,
       input_tokens, output_tokens, cache_read, cache_write, cost_usd)
     VALUES (?, 'k', '/v1/messages', ?, 'test', 1, 200, 50, ?, 10, 5, 100, 0, ?)`,
  );
  const hour = 3_600_000;
  const at = (h: number) => now - h * hour;
  ins.run(at(0.1), "a", 100, 0.1);
  ins.run(at(0.2), "a", 300, 0.1);
  ins.run(at(0.3), "a", 200, 0.1);
  ins.run(at(2), "a", 900, 0.1);
  ins.run(at(3), "a", 10, 0.1);
  ins.run(at(3.1), "a", 30, 0.1);
  ins.run(at(0.4), "a", null, 0.1);
  ins.run(at(0.5), "b", 50, 0.2);
  ins.run(at(2.5), "b", null, 0.2);
  const exec = (sql: string, ...bindings: unknown[]) =>
    db.prepare(sql).all(...bindings);
  return exec;
}

// Mid-hour, so the seeded rows land in fixed hourly buckets.
const NOW = Date.UTC(2026, 11, 16, 15, 30);

describe("collectStats modelSeries", () => {
  it("returns per-model buckets with a true median TTFT", () => {
    const out = collectStats(seeded(NOW), "24h", 0, NOW) as unknown as {
      modelSeries: Record<string, unknown>[];
      bucketMs: number;
      totals: Record<string, unknown>;
    };
    expect(out.bucketMs).toBe(3_600_000);
    expect(
      out.modelSeries.filter((r) => r.name === "a").map((r) => r.p50_ttft_ms),
    ).toEqual(expect.arrayContaining([900, 30]));
    const aMedian = out.modelSeries.find(
      (r) => r.name === "a" && r.p50_ttft_ms === 200,
    );
    expect(aMedian).toMatchObject({ requests: 4, tokens: 460 });
    const bQuiet = out.modelSeries.find(
      (r) => r.name === "b" && r.p50_ttft_ms === null,
    );
    expect(bQuiet).toMatchObject({ requests: 1 });
    expect(out.totals.ttft_samples).toBe(7);
  });

  it("uses 15-minute buckets and 0.5 days for the 12h range", () => {
    const out = collectStats(seeded(NOW), "12h", 0, NOW) as unknown as {
      range: string;
      days: number;
      bucketMs: number;
    };
    expect(out).toMatchObject({ range: "12h", days: 0.5, bucketMs: 900_000 });
  });
});

describe("collectStats with folded days", () => {
  it("matches the raw aggregates for every range", () => {
    const db: SqliteDb = new DatabaseSync(":memory:");
    db.exec(SCHEMA);
    const ins = db.prepare(
      `INSERT INTO requests (ts, key, path, model, client, stream, status,
         error_type, ms, ttft_ms, input_tokens, output_tokens, cost_usd,
         tool_calls, tool_names)
       VALUES (?, 'k', '/v1/messages', ?, 'test', 1, ?, ?, ?, ?, 10, 5, ?, ?, ?)`,
    );
    const day = 86_400_000;
    const now = Date.UTC(2026, 11, 16, 15, 37);
    // Rows every 97 minutes for 40 days, so buckets straddle the fold and
    // range edges; a mix of models, errors, unknown TTFTs, prices and tools.
    for (let i = 0; i < 600; i++) {
      const tools = ["Read", "Bash", "Read"].slice(0, i % 4);
      ins.run(
        now - i * 97 * 60_000,
        i % 3 ? "a" : "b",
        i % 11 ? 200 : 429,
        i % 22 ? null : "rate_limit_error",
        100 + i,
        i % 5 ? (i * 37) % 1000 : null,
        i % 7 ? 0.01 : null,
        tools.length,
        JSON.stringify(tools),
      );
    }
    const exec = (sql: string, ...bindings: unknown[]) =>
      db.prepare(sql).all(...bindings);
    const ranges = ["12h", "24h", "7d", "30d", "90d"];
    const raw = ranges.map((r) => collectStats(exec, r, 0, now));
    const folded = Math.floor(now / day) * day;
    foldStats(exec, 0, folded - 9 * day);
    foldStats(exec, folded - 9 * day, folded);
    const sorted = (s: ReturnType<typeof collectStats>) =>
      JSON.parse(
        JSON.stringify(s, (_, v) =>
          typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v,
        ),
      );
    ranges.forEach((r, i) => {
      expect(sorted(collectStats(exec, r, folded, now))).toEqual(
        sorted(raw[i] as ReturnType<typeof collectStats>),
      );
    });
  });
});
