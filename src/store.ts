import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import {
  cacheMs,
  collectLive,
  collectStats,
  type Exec,
  foldStats,
  insertSql,
  pruneStats,
  RETENTION_MS,
  rangeDays,
  SCHEMA,
  type StatsRow,
} from "./stats";

const DAY = 86_400_000;
/** Requests finish this long before a day is folded, so none arrive late. */
const FOLD_GRACE_MS = 3_600_000;
/**
 * Rows the page's queries may read per UTC day before cached results are
 * served regardless of age. The Free plan allows 5M across the account and
 * turns every Durable Object request into an error once it is exceeded.
 */
export const READ_BUDGET = 1_000_000;

/** Bump when the shape of cached aggregates changes. */
const CACHE_VERSION = 1;

type Cached = { at: number; value: unknown };

/** Single SQLite-backed Durable Object holding per-request stats rows. */
export class StatsStore extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(SCHEMA);
  }

  private memo = new Map<string, Cached>();
  private live?: Cached;

  /** Exactly one insert per request; nothing is read. */
  record(row: StatsRow): void {
    const [sql, values] = insertSql(row);
    this.ctx.storage.sql.exec(sql, ...values);
  }

  /** Runs a query and charges the rows it read to today's budget. */
  private exec: Exec = (sql, ...bindings) => {
    const cursor = this.ctx.storage.sql.exec(sql, ...bindings);
    const rows = cursor.toArray();
    this.spent += cursor.rowsRead;
    return rows;
  };
  private spent = 0;

  private meta<T>(key: string): T | undefined {
    const row = this.ctx.storage.sql
      .exec("SELECT value FROM meta WHERE key = ?", key)
      .toArray()[0];
    return row ? (JSON.parse(String(row.value)) as T) : undefined;
  }

  private setMeta(key: string, value: unknown): void {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
      key,
      JSON.stringify(value),
    );
  }

  /**
   * Aggregates come from a cache that outlives the object's memory: fresh
   * for `cacheMs(days)`, and kept past that once the day's read budget is
   * spent. The recent-requests list is cheap and refreshes every minute.
   */
  stats(range: string | undefined) {
    const now = Date.now();
    const [name, days] = rangeDays(range);
    const budget = this.meta<{ day: number; rows: number }>("budget");
    const spent = budget?.day === Math.floor(now / DAY) ? budget.rows : 0;
    const affordable = spent < READ_BUDGET;
    if (!this.live || (now - this.live.at >= 60_000 && affordable)) {
      const value = this.charged(now, () => collectLive(this.exec, now));
      this.live = { at: now, value };
    }
    const key = `cache:v${CACHE_VERSION}:${name}`;
    let hit = this.memo.get(key) ?? this.meta<Cached>(key);
    if (!hit || (now - hit.at >= cacheMs(days) && affordable)) {
      hit = {
        at: now,
        value: this.charged(now, () => this.compute(name, now)),
      };
      this.memo.set(key, hit);
      this.setMeta(key, hit);
    }
    this.memo.set(key, hit);
    return { ...(hit.value as object), ...(this.live.value as object) };
  }

  /** Runs `work` and adds the rows it read to today's persisted total. */
  private charged<T>(now: number, work: () => T): T {
    this.spent = 0;
    const value = work();
    const day = Math.floor(now / DAY);
    const budget = this.meta<{ day: number; rows: number }>("budget");
    const rows = (budget?.day === day ? budget.rows : 0) + this.spent;
    this.setMeta("budget", { day, rows });
    return value;
  }

  /** Folds completed days into the rollups, then aggregates the range. */
  private compute(range: string, now: number) {
    const target = Math.floor((now - FOLD_GRACE_MS) / DAY) * DAY;
    const folded = this.meta<number>("folded") ?? 0;
    if (target > folded) {
      this.ctx.storage.transactionSync(() => {
        foldStats(this.exec, folded, target);
        pruneStats(this.exec, now - RETENTION_MS);
        this.setMeta("folded", target);
      });
    }
    return collectStats(this.exec, range, Math.max(target, folded), now);
  }
}
