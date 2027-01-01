import { createHash, createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { Env } from "./config";

/**
 * Finds the visitor's network address without trusting anything they can type.
 *
 * - On Vercel, the platform overwrites these headers, so they are reliable.
 * - Elsewhere, each proxy adds the address it saw to the END of X-Forwarded-For.
 *   Counting back from the end by the number of proxies you run reaches the
 *   last entry a visitor could not have written.
 * - With no known proxy, everyone shares one allowance. Strict, but not bypassable.
 */
export function visitorAddress(headers: Headers, env: Env): string {
  if (env.VERCEL) {
    const ip = headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip") ?? "";
    return normalise(ip.split(",")[0]);
  }
  const hops = Number(env.TRUSTED_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1) return "shared";
  const chain = (headers.get("x-forwarded-for") ?? "").split(",");
  return normalise(chain[chain.length - hops] ?? "");
}

function normalise(value: string): string {
  const ip = value.trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped && isIP(mapped[1])) return mapped[1];
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return "shared";
  // One home or phone usually holds a whole /64, so the last half can be changed freely.
  const [head, tail] = ip.split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/**
 * A keyed hash that changes every day. The stored value cannot be turned back
 * into an address without the secret, and cannot be matched from one day to the next.
 */
export function visitorKey(address: string, day: string, env: Env): string {
  const secret =
    env.USAGE_HASH_SECRET?.trim() ||
    createHash("sha256").update(`validprompt-usage:${env.DATABASE_URL ?? "local"}`).digest("hex");
  return `v:${createHmac("sha256", secret).update(`${day}|${address}`).digest("hex").slice(0, 40)}`;
}
