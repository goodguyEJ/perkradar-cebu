const STALE_AFTER_MS = 48 * 60 * 60 * 1000;

export function validateFeed(payload) {
  if (typeof payload !== "object" || payload === null) return null;
  if (payload.schema_version !== 1 || !Array.isArray(payload.issuers) || !Array.isArray(payload.deals)) return null;
  const deals = payload.deals
    .filter((deal) => deal && deal.id && deal.merchant && Array.isArray(deal.issuers))
    .map((deal) => ({
      ...deal,
      mechanics: Array.isArray(deal.mechanics) ? deal.mechanics : [],
      branches: Array.isArray(deal.branches) ? deal.branches : [],
    }));
  return { ...payload, deals };
}

function isStale(payload, now) {
  const updated = Date.parse(payload.updated_at);
  return Number.isFinite(updated) && now - updated > STALE_AFTER_MS;
}

export async function loadFeed({ fetchFn, store, now }) {
  let payload = null;
  try {
    const response = await fetchFn("./deals.json", { cache: "no-store" });
    if (response.ok) payload = validateFeed(await response.json());
  } catch {
    payload = null;
  }
  if (payload) {
    store.setFeed(payload);
    return { payload, source: "network", stale: isStale(payload, now) };
  }
  const stored = validateFeed(store.getFeed());
  if (stored) return { payload: stored, source: "stored", stale: isStale(stored, now) };
  return { payload: null, source: "none", stale: false };
}

function relativeTime(then, now) {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hr ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

export function feedStatus({ loading, payload, source, stale }, now) {
  if (loading) return "Updating…";
  if (!payload) return "Couldn't load deals.";
  const updated = new Date(payload.updated_at);
  const known = !Number.isNaN(updated.getTime());
  const date = known ? updated.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "an earlier visit";
  if (source === "stored") return `Offline: showing deals from ${date}${stale ? ". They may be out of date." : ""}`;
  if (stale) return `Deals may be out of date. Last updated ${date}.`;
  return known ? `Updated ${relativeTime(updated, now)}` : "Updated";
}
