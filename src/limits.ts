const hour = 60 * 60 * 1000;

// Rolling-window limits kept in memory: 5 per IP per hour and 50 per app per 24 hours.
// Returns false, without using a slot, when either limit is reached.
export function createLimits() {
  const hits = new Map<string, number[]>();

  function recent(key: string, windowMs: number, now: number) {
    const times = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (times.length) hits.set(key, times);
    else hits.delete(key);
    return times;
  }

  return (app: string, ip: string, now = Date.now()) => {
    const ipKey = `${app} ${ip}`;
    const ipHits = recent(ipKey, hour, now);
    const appHits = recent(app, 24 * hour, now);
    if (ipHits.length >= 5 || appHits.length >= 50) return false;
    hits.set(ipKey, [...ipHits, now]);
    hits.set(app, [...appHits, now]);
    return true;
  };
}
