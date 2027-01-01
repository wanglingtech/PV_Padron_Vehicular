import { createHash } from 'node:crypto';

function setting(name: string, fallback: number, max: number) {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 && n <= max ? n : fallback;
}

export const loginIpLimit = setting('LOGIN_IP_LIMIT', 20, 200);
export function createCooldown(
  limit = setting('LOGIN_FAILURE_LIMIT', 3, 10),
  seconds = setting('LOGIN_COOLDOWN_SECONDS', 30, 900),
  now = Date.now
) {
  const entries = new Map<string, { count: number; expires: number; blocked: boolean }>();
  const read = (key: string) => {
    const item = entries.get(key);
    if (item && item.expires > now()) return item;
    entries.delete(key);
  };
  return {
    key(ip: string, email: string) {
      return createHash('sha256').update(`${ip}:${email.trim().toLowerCase()}`).digest('hex');
    },
    remaining(key: string) {
      const entry = read(key);
      return entry?.blocked ? Math.ceil((entry.expires - now()) / 1000) : 0;
    },
    fail(key: string) {
      const previous = read(key);
      if (previous?.blocked) return;
      const count = (previous?.count ?? 0) + 1;
      const blocked = count >= limit;
      if (!previous && entries.size >= 10000) entries.delete(entries.keys().next().value!);
      entries.set(key, { count, blocked, expires: now() + (blocked ? seconds : 300) * 1000 });
    },
    clear(key: string) { entries.delete(key); },
  };
}
