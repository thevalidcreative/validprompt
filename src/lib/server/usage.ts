import type { PrismaClient } from "@prisma/client";
import type { Env } from "./config";

export interface UsageStore {
  /** Adds one and returns the new count, or null if the limit was already reached. */
  take(key: string, day: string, limit: number): Promise<number | null>;
  giveBack(key: string, day: string): Promise<void>;
}

export class MemoryUsage implements UsageStore {
  private day = "";
  private counts = new Map<string, number>();

  async take(key: string, day: string, limit: number) {
    if (day !== this.day) {
      this.day = day;
      this.counts.clear();
    }
    const count = this.counts.get(key) ?? 0;
    if (count >= limit) return null;
    this.counts.set(key, count + 1);
    return count + 1;
  }

  async giveBack(key: string, day: string) {
    const count = this.counts.get(key);
    if (day === this.day && count) this.counts.set(key, count - 1);
  }
}

/**
 * Uses the existing "Usage" table unchanged. Its "ip" column now holds a hash
 * or the word "site", never an address. Checking and adding happen in a single
 * statement, so simultaneous requests cannot slip past the limit.
 */
export class DatabaseUsage implements UsageStore {
  constructor(private readonly db: Pick<PrismaClient, "$queryRaw" | "$executeRaw">) {}

  async take(key: string, day: string, limit: number) {
    if (limit < 1) return null;
    const rows = await this.db.$queryRaw<{ count: number }[]>`
      INSERT INTO "Usage" ("ip", "date", "count") VALUES (${key}, ${day}, 1)
      ON CONFLICT ("ip", "date") DO UPDATE SET "count" = "Usage"."count" + 1
      WHERE "Usage"."count" < ${limit}
      RETURNING "count"`;
    return rows[0]?.count ?? null;
  }

  async giveBack(key: string, day: string) {
    await this.db.$executeRaw`
      UPDATE "Usage" SET "count" = "count" - 1
      WHERE "ip" = ${key} AND "date" = ${day} AND "count" > 0`;
  }
}

/**
 * Production needs a shared counter. Without one the daily ceiling could not be
 * enforced across servers, so the site's own AI key stays unused.
 */
export function usageKind(env: Env): "database" | "memory" | null {
  if (env.USAGE_STORE === "memory") return "memory";
  if (env.DATABASE_URL) return "database";
  return env.NODE_ENV === "production" ? null : "memory";
}

let store: Promise<UsageStore> | undefined;

export function getUsageStore(env: Env): Promise<UsageStore> {
  store ??= (async () => {
    if (usageKind(env) !== "database") return new MemoryUsage();
    const { PrismaClient } = await import("@prisma/client");
    return new DatabaseUsage(new PrismaClient());
  })();
  return store;
}
