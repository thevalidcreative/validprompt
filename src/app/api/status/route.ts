import { readLimits, readProvider } from "@/lib/server/config";
import { usageKind } from "@/lib/server/usage";

export const dynamic = "force-dynamic";

/** Tells the page what is available. Reveals no keys, models or addresses. */
export function GET() {
  const env = process.env;
  const provider = usageKind(env) ? readProvider(env) : null;
  const limits = readLimits(env);
  return Response.json(
    { ai: Boolean(provider) && limits.visitor > 0 && limits.site > 0, sample: provider?.id === "fake", dailyLimit: limits.visitor },
    { headers: { "cache-control": "no-store" } },
  );
}
