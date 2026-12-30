export const HUB_PILLS = [
  { label: "All Cebu", hub: null },
  { label: "Ayala Cebu", hub: "Ayala Center Cebu" },
  { label: "Central Bloc", hub: "Ayala Malls Central Bloc" },
  { label: "SM City", hub: "SM City Cebu" },
  { label: "SM Seaside", hub: "SM Seaside City Cebu" },
  { label: "SM J Mall", hub: "SM J Mall" },
  { label: "The Metro", hub: "The Metro Ayala" },
  { label: "Online", hub: "Online / Shopee App" },
];

const DAY_MS = 86_400_000;
const UNKNOWN_DISTANCE_METERS = 5000;
const HIGH_VALUE_BONUS_METERS = 1500;
const ENDING_SOON_BONUS_METERS = 800;

function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

export function daysUntilExpiry(deal, now) {
  const expiry = parseLocalDate(deal.expiry_date);
  if (!expiry) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry - today) / DAY_MS);
}

export function isExpired(deal, now) {
  const days = daysUntilExpiry(deal, now);
  return days !== null && days < 0;
}

export function isEndingSoon(deal, now) {
  const days = daysUntilExpiry(deal, now);
  return deal.expiry_stated !== false && days !== null && days >= 0 && days <= 7;
}

export function dealTerms(deal) {
  return [deal.min_spend, deal.catch_note].filter(Boolean).join(" · ");
}

export function expiryLabel(deal, now) {
  const days = daysUntilExpiry(deal, now);
  if (days !== null && days < 0) return "Expired";
  if (deal.expiry_stated === false || days === null) return "No end date stated";
  if (days === 0) return "Ends today";
  if (days === 1) return "Ends tomorrow";
  if (days <= 14) return `Ends in ${days}d`;
  const date = parseLocalDate(deal.expiry_date);
  return `Until ${date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
}

export function distanceMeters(deal, position) {
  if (!position || deal.is_online) return null;
  if (typeof deal.latitude !== "number" || typeof deal.longitude !== "number") return null;
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(deal.latitude - position.latitude);
  const dLng = toRad(deal.longitude - position.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(position.latitude)) * Math.cos(toRad(deal.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

function matchesSearch(deal, search) {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    deal.merchant,
    deal.headline,
    deal.badge,
    deal.category,
    deal.mall_hub,
    deal.eligible_cards,
    ...(deal.branches ?? []),
  ];
  return haystack.join(" ").toLowerCase().includes(needle);
}

export function filterDeals(deals, { selectedIssuers, showAll, hiddenIds, category, hub, search, now }) {
  const visible = [];
  let hiddenByIssuer = 0;
  for (const deal of deals) {
    if (hiddenIds.has(deal.id) || isExpired(deal, now)) continue;
    if (hub && deal.mall_hub !== hub) continue;
    if (category === "Ending Soon" ? !isEndingSoon(deal, now) : category !== "All" && deal.category !== category) {
      continue;
    }
    if (!matchesSearch(deal, search)) continue;
    if (showAll || deal.issuers.some((issuer) => issuer === "any" || selectedIssuers.has(issuer))) {
      visible.push(deal);
    } else {
      hiddenByIssuer += 1;
    }
  }
  return { visible, hiddenByIssuer };
}

export function sortDeals(deals, position, now) {
  const score = (deal) =>
    (distanceMeters(deal, position) ?? UNKNOWN_DISTANCE_METERS) -
    (deal.is_high_value ? HIGH_VALUE_BONUS_METERS : 0) -
    (isEndingSoon(deal, now) ? ENDING_SOON_BONUS_METERS : 0);
  return deals
    .map((deal) => ({ deal, score: score(deal) }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.deal);
}

export function categoriesOf(deals) {
  return [...new Set(deals.map((deal) => deal.category).filter(Boolean))].sort();
}

export function issuerCounts(deals, hiddenIds, now) {
  const counts = new Map();
  for (const deal of deals) {
    if (hiddenIds.has(deal.id) || isExpired(deal, now)) continue;
    for (const issuer of deal.issuers) counts.set(issuer, (counts.get(issuer) ?? 0) + 1);
  }
  return counts;
}

export function hubPins(deals) {
  const pins = new Map();
  for (const deal of deals) {
    if (deal.is_online || typeof deal.latitude !== "number" || typeof deal.longitude !== "number") continue;
    const pin = pins.get(deal.mall_hub) ?? {
      hub: deal.mall_hub,
      latitude: deal.latitude,
      longitude: deal.longitude,
      count: 0,
    };
    pin.count += 1;
    pins.set(deal.mall_hub, pin);
  }
  return [...pins.values()];
}

export function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
