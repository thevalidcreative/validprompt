import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DatabaseUsage } from "@/lib/server/usage";

// Needs a disposable PostgreSQL. CI always provides one.
const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.CI) throw new Error("TEST_DATABASE_URL is required in CI");

describe.skipIf(!url)("usage counter in PostgreSQL", () => {
  const db = new PrismaClient({ datasourceUrl: url || "postgresql://unused" });
  const usage = new DatabaseUsage(db);
  beforeEach(() => db.usage.deleteMany({ where: { ip: { startsWith: "test:" } } }));
  afterAll(() => db.$disconnect());

  it("counts up to the limit and no further", async () => {
    expect(await usage.take("test:a", "2027-01-01", 2)).toBe(1);
    expect(await usage.take("test:a", "2027-01-01", 2)).toBe(2);
    expect(await usage.take("test:a", "2027-01-01", 2)).toBeNull();
    expect(await usage.take("test:a", "2027-01-02", 2)).toBe(1);
    expect(await usage.take("test:b", "2027-01-01", 0)).toBeNull();
  });
  it("holds the limit when 40 requests arrive together", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => usage.take("test:c", "2027-01-01", 10)));
    expect(results.filter((r) => r !== null)).toHaveLength(10);
  });
  it("gives back one, never below zero", async () => {
    await usage.take("test:d", "2027-01-01", 1);
    await usage.giveBack("test:d", "2027-01-01");
    await usage.giveBack("test:d", "2027-01-01");
    expect(await usage.take("test:d", "2027-01-01", 1)).toBe(1);
  });
});
