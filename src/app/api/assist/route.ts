import { handleAssist } from "@/lib/server/assist";
import { readLimits, readProvider } from "@/lib/server/config";
import { getUsageStore, usageKind } from "@/lib/server/usage";

export const maxDuration = 60;

export function POST(req: Request) {
  const env = process.env;
  return handleAssist(req, {
    env,
    provider: usageKind(env) ? readProvider(env) : null,
    usage: () => getUsageStore(env),
    limits: readLimits(env),
  });
}
