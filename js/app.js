import {
  categoriesOf,
  daysUntilExpiry,
  dealTerms,
  distanceMeters,
  expiryLabel,
  filterDeals,
  formatDistance,
  HUB_PILLS,
  hubPins,
  isExpired,
  issuerCounts,
  safeUrl,
  sortDeals,
} from "./deals.js";
import { feedStatus, loadFeed, validateFeed } from "./feed.js";
import { createRadarMap } from "./map.js";
import { createStore } from "./store.js";

const DISCLAIMER =
  "Deals are collected automatically from bank and mall pages and can be wrong or out of date. Check the official page before you pay.";
const TABS = ["nearby", "radar", "banks", "saved"];

const $ = (selector) => document.querySelector(selector);

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const store = createStore(browserStorage());

const state = {
  payload: validateFeed(store.getFeed()),
  source: "stored",
  stale: false,
  loading: true,
  position: null,
  locationNote: "",
  tab: "nearby",
  hub: null,
  category: "All",
  search: "",
  radarHub: null,
  draftIssuers: new Set(),
};

let radar = null;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter(Boolean));
  return node;
}

const allDeals = () => state.payload?.deals ?? [];
const issuerName = (id) => state.payload?.issuers.find((issuer) => issuer?.id === id)?.name ?? id;
const issuerNames = (deal) => (deal.issuers ?? []).map(issuerName).join(" · ");
const empty = (text) => el("p", { class: "empty", text });

function filterState(now) {
  return {
    selectedIssuers: store.getIssuers(),
    showAll: store.getShowAll(),
    hiddenIds: store.getHidden(),
    category: state.category,
    hub: state.hub,
    search: state.search,
    now,
  };
}

function pickableIssuers(now) {
  const counts = issuerCounts(allDeals(), store.getHidden(), now);
  return (state.payload?.issuers ?? [])
    .filter((issuer) => issuer?.id && issuer.id !== "any")
    .map((issuer) => ({ id: issuer.id, name: issuer.name ?? issuer.id, count: counts.get(issuer.id) ?? 0 }))
    .filter((issuer) => issuer.id !== "other" || issuer.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function issuerButton(issuer, pressed, onclick, disabled = false) {
  return el(
    "button",
    { class: "issuer", type: "button", "aria-pressed": String(pressed), disabled, onclick },
    el("span", { text: issuer.name }),
    el("span", { class: "count", text: String(issuer.count) }),
  );
}

function chip(label, pressed, onclick) {
  return el("button", { class: "chip", type: "button", "aria-pressed": String(pressed), text: label, onclick });
}

function worksWith(deal) {
  return [issuerNames(deal), deal.eligible_cards].filter(Boolean).join(": ");
}

function dealCard(deal, now, { inSaved = false } = {}) {
  const distance = distanceMeters(deal, state.position);
  const meta = [deal.mall_hub, distance === null ? null : formatDistance(distance), expiryLabel(deal, now)]
    .filter(Boolean)
    .join(" · ");
  const saved = store.isSaved(deal.id);
  const terms = dealTerms(deal);
  return el(
    "article",
    { class: deal.is_high_value ? "card card-hot" : "card" },
    el(
      "button",
      { class: "card-main", type: "button", onclick: () => openDetail(deal) },
      el("span", { class: "badge", text: deal.badge }),
      el(
        "span",
        { class: "card-text" },
        el("span", { class: "merchant", text: deal.merchant }),
        el("span", { class: "headline", text: deal.headline }),
        el("span", { class: "meta", text: meta }),
        el("span", { class: "issuers", text: worksWith(deal) }),
        terms ? el("span", { class: "meta", text: terms }) : null,
      ),
    ),
    el(
      "div",
      { class: "card-actions" },
      saveButton(deal, saved),
      inSaved
        ? null
        : el("button", {
            class: "ghost",
            type: "button",
            text: "Hide",
            onclick: () => {
              store.hide(deal.id);
              render();
            },
          }),
    ),
  );
}

function saveButton(deal, saved) {
  return el("button", {
    class: "ghost",
    type: "button",
    "aria-pressed": String(saved),
    text: saved ? "Saved" : "Save",
    onclick: () => {
      store.toggleSaved(deal);
      render();
    },
  });
}

function renderWelcome() {
  const issuers = pickableIssuers(new Date());
  $("#welcome-issuers").replaceChildren(
    ...issuers.map((issuer) =>
      issuerButton(issuer, state.draftIssuers.has(issuer.id), () => {
        if (!state.draftIssuers.delete(issuer.id)) state.draftIssuers.add(issuer.id);
        renderWelcome();
      }),
    ),
  );
  $("#welcome-continue").disabled = state.draftIssuers.size === 0;
}

function renderNearby() {
  const now = new Date();
  $("#feed-status").textContent = feedStatus(state, now);
  $("#locate-note").textContent = state.locationNote;

  const live = allDeals().filter((deal) => !isExpired(deal, now));
  const categories = ["All", "Ending Soon", ...categoriesOf(live)];
  if (!categories.includes(state.category)) state.category = "All";

  $("#hub-pills").replaceChildren(
    ...HUB_PILLS.map((pill) =>
      chip(pill.label, state.hub === pill.hub, () => {
        state.hub = pill.hub;
        renderNearby();
      }),
    ),
  );
  $("#category-chips").replaceChildren(
    ...categories.map((category) =>
      chip(category, state.category === category, () => {
        state.category = category;
        renderNearby();
      }),
    ),
  );

  const { visible, hiddenByIssuer } = filterDeals(allDeals(), filterState(now));
  const notice = $("#more-banks");
  notice.hidden = hiddenByIssuer === 0;
  notice.textContent = `${hiddenByIssuer} more ${hiddenByIssuer === 1 ? "deal" : "deals"} from banks you haven't picked`;

  const list = $("#nearby-list");
  if (visible.length > 0) {
    list.replaceChildren(...sortDeals(visible, state.position, now).map((deal) => dealCard(deal, now)));
  } else if (!state.payload) {
    list.replaceChildren(
      empty(state.loading ? "Loading deals…" : "Couldn't load deals. Check your connection, then tap Refresh."),
    );
  } else if (live.length === 0) {
    list.replaceChildren(empty("No deals right now. Check back after the next update."));
  } else {
    list.replaceChildren(empty("No deals match these filters."));
  }
}

function renderRadar() {
  const now = new Date();
  const { visible } = filterDeals(allDeals(), { ...filterState(now), category: "All", hub: null, search: "" });
  const pins = hubPins(visible);
  if (!pins.some((pin) => pin.hub === state.radarHub)) state.radarHub = null;

  if (!radar) {
    radar = createRadarMap($("#map"), (hub) => {
      state.radarHub = hub;
      renderRadar();
    });
  }
  if (radar) {
    radar.refreshSize();
    radar.setPins(pins);
    radar.setPosition(state.position);
  } else {
    $("#map").replaceChildren(empty("The map couldn't load. Deals are still listed under Nearby."));
  }

  const offMap = visible.length - pins.reduce((total, pin) => total + pin.count, 0);
  $("#radar-note").textContent =
    offMap > 0
      ? offMap === 1
        ? "1 deal is online or has no fixed place. Find it under Nearby."
        : `${offMap} deals are online or have no fixed place. Find them under Nearby.`
      : "";
  $("#radar-title").textContent = state.radarHub ?? (pins.length > 0 ? "Tap a pin to see its deals" : "No deals to map");
  const atHub = visible.filter((deal) => deal.mall_hub === state.radarHub && !deal.is_online);
  $("#radar-list").replaceChildren(...sortDeals(atHub, state.position, now).map((deal) => dealCard(deal, now)));
}

function renderBanks() {
  const now = new Date();
  const selected = store.getIssuers();
  const showAll = store.getShowAll();
  $("#show-all").checked = showAll;
  $("#bank-list").replaceChildren(
    ...pickableIssuers(now).map((issuer) =>
      issuerButton(
        issuer,
        showAll || selected.has(issuer.id),
        () => {
          if (!selected.delete(issuer.id)) selected.add(issuer.id);
          store.setIssuers(selected);
          renderBanks();
        },
        showAll,
      ),
    ),
  );
  const hiddenCount = store.getHidden().size;
  const restore = $("#restore-hidden");
  restore.textContent = `Restore hidden deals (${hiddenCount})`;
  restore.disabled = hiddenCount === 0;
  $("#banks-updated").textContent = feedStatus(state, now);
}

function renderSaved() {
  const now = new Date();
  const saved = [...store.getSaved()].sort(
    (a, b) => (daysUntilExpiry(a, now) ?? Infinity) - (daysUntilExpiry(b, now) ?? Infinity),
  );
  $("#saved-list").replaceChildren(
    ...(saved.length > 0
      ? saved.map((deal) => dealCard(deal, now, { inSaved: true }))
      : [empty("Nothing saved yet. Tap Save on a deal to keep it here.")]),
  );
}

const renderers = { nearby: renderNearby, radar: renderRadar, banks: renderBanks, saved: renderSaved };

function render() {
  const needsWelcome = Boolean(state.payload) && !store.isOnboarded();
  $("#screen-welcome").hidden = !needsWelcome;
  $("#shell").hidden = needsWelcome;
  if (needsWelcome) {
    renderWelcome();
    return;
  }
  for (const tab of TABS) {
    $(`#screen-${tab}`).hidden = tab !== state.tab;
    const button = $(`.tabs [data-tab="${tab}"]`);
    if (tab === state.tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  renderers[state.tab]();
}

function fact(label, value) {
  return value ? [el("dt", { text: label }), el("dd", { text: value })] : [];
}

function externalLink(text, href) {
  return el("a", { href, target: "_blank", rel: "noopener noreferrer", text });
}

function placeLinks(deal) {
  if (deal.is_online) return [];
  if (typeof deal.latitude === "number" && typeof deal.longitude === "number") {
    const point = `${deal.latitude},${deal.longitude}`;
    return [
      externalLink("Google Maps", `https://www.google.com/maps/search/?api=1&query=${point}`),
      externalLink("Waze", `https://waze.com/ul?ll=${point}&navigate=yes`),
    ];
  }
  const query = encodeURIComponent(`${deal.merchant} Cebu`);
  return [externalLink("Google Maps", `https://www.google.com/maps/search/?api=1&query=${query}`)];
}

function steps(deal) {
  const mechanics = deal.mechanics ?? [];
  return mechanics.length > 0 ? el("ol", { class: "steps" }, ...mechanics.map((step) => el("li", { text: step }))) : null;
}

function openDetail(deal) {
  const now = new Date();
  const dialog = $("#detail");
  const sourceUrl = safeUrl(deal.source_url);
  dialog.replaceChildren(
    el(
      "div",
      { class: "sheet-body" },
      el("button", { class: "close", type: "button", "aria-label": "Close", text: "×", onclick: () => dialog.close() }),
      el("span", { class: "badge", text: deal.badge }),
      el("h2", { text: deal.merchant }),
      el("p", { class: "headline", text: deal.headline }),
      el(
        "dl",
        { class: "facts" },
        ...fact("Works with", worksWith(deal)),
        ...fact("Minimum spend", deal.min_spend),
        ...fact("The catch", deal.catch_note),
        ...fact("Where", (deal.branches ?? []).join(", ") || deal.mall_hub),
        ...fact("Ends", expiryLabel(deal, now)),
      ),
      steps(deal),
      el(
        "div",
        { class: "links" },
        ...placeLinks(deal),
        sourceUrl ? externalLink("Official promo page", sourceUrl) : null,
      ),
      el(
        "div",
        { class: "sheet-actions" },
        el("button", { class: "primary", type: "button", text: "Cashier Mode", onclick: () => openCashier(deal) }),
        el("button", {
          class: "ghost",
          type: "button",
          text: store.isSaved(deal.id) ? "Saved" : "Save",
          onclick: () => {
            store.toggleSaved(deal);
            render();
            openDetail(deal);
          },
        }),
      ),
      el("p", { class: "disclaimer", text: deal.source_name ? `Source: ${deal.source_name}. ${DISCLAIMER}` : DISCLAIMER }),
    ),
  );
  if (!dialog.open) dialog.showModal();
}

function openCashier(deal) {
  const dialog = $("#cashier");
  const payWith = worksWith(deal);
  dialog.replaceChildren(
    el(
      "div",
      { class: "cashier-body" },
      el("button", { class: "close", type: "button", "aria-label": "Close", text: "×", onclick: () => dialog.close() }),
      el("p", { class: "hint", text: "Show this to the cashier" }),
      el("p", { class: "big", text: deal.badge }),
      el("h2", { text: deal.merchant }),
      el("p", { text: deal.headline }),
      payWith ? el("p", { text: `Pay with: ${payWith}` }) : null,
      deal.min_spend ? el("p", { text: deal.min_spend }) : null,
      deal.catch_note ? el("p", { text: deal.catch_note }) : null,
      steps(deal),
      el("p", { class: "hint", text: expiryLabel(deal, new Date()) }),
    ),
  );
  dialog.showModal();
}

async function load() {
  state.loading = true;
  render();
  const result = await loadFeed({ fetchFn: (...args) => window.fetch(...args), store, now: new Date() });
  if (result.payload || !state.payload) Object.assign(state, result);
  state.loading = false;
  render();
}

function locate() {
  if (!navigator.geolocation) {
    state.locationNote = "Location isn't available in this browser.";
    renderNearby();
    return;
  }
  state.locationNote = "Finding you…";
  renderNearby();
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      state.position = { latitude: coords.latitude, longitude: coords.longitude };
      state.locationNote = "Sorted by distance from you.";
      render();
    },
    () => {
      state.locationNote = "Couldn't get your location.";
      render();
    },
    { maximumAge: 60_000, timeout: 10_000 },
  );
}

function finishWelcome(showAll) {
  store.setIssuers(state.draftIssuers);
  store.setShowAll(showAll);
  store.setOnboarded();
  render();
}

for (const node of document.querySelectorAll("[data-disclaimer]")) node.textContent = DISCLAIMER;
for (const tab of TABS) {
  $(`.tabs [data-tab="${tab}"]`).addEventListener("click", () => {
    state.tab = tab;
    render();
  });
}
for (const dialog of [$("#detail"), $("#cashier")]) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
$("#search").addEventListener("input", (event) => {
  state.search = event.target.value;
  renderNearby();
});
$("#refresh").addEventListener("click", load);
$("#locate").addEventListener("click", locate);
$("#more-banks").addEventListener("click", () => {
  state.tab = "banks";
  render();
});
$("#show-all").addEventListener("change", (event) => {
  store.setShowAll(event.target.checked);
  render();
});
$("#restore-hidden").addEventListener("click", () => {
  store.restoreHidden();
  render();
});
$("#welcome-continue").addEventListener("click", () => finishWelcome(false));
$("#welcome-all").addEventListener("click", () => finishWelcome(true));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

load();
