const PREFIX = "perkradar.";

const isList = Array.isArray;
const isPlainObject = (value) => typeof value === "object" && value !== null && !isList(value);
const isBoolean = (value) => typeof value === "boolean";
const isDealList = (value) => isList(value) && value.every((deal) => isPlainObject(deal) && deal.id);

export function createStore(storage) {
  // Values also live here so a blocked or full storage (private browsing) still works for the visit.
  const memory = new Map();

  function read(key, fallback, isValid) {
    if (!memory.has(key)) {
      let value = fallback;
      try {
        const parsed = JSON.parse(storage.getItem(PREFIX + key));
        if (parsed !== null && isValid(parsed)) value = parsed;
      } catch {
        value = fallback;
      }
      memory.set(key, value);
    }
    return memory.get(key);
  }

  function write(key, value) {
    memory.set(key, value);
    try {
      storage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Kept in memory only.
    }
  }

  const getSaved = () => read("saved", [], isDealList);

  return {
    getIssuers: () => new Set(read("issuers", [], isList)),
    setIssuers: (issuers) => write("issuers", [...issuers]),
    getShowAll: () => read("showAll", false, isBoolean),
    setShowAll: (showAll) => write("showAll", showAll),
    isOnboarded: () => read("onboarded", false, isBoolean),
    setOnboarded: () => write("onboarded", true),
    getHidden: () => new Set(read("hidden", [], isList)),
    hide: (id) => write("hidden", [...new Set([...read("hidden", [], isList), id])]),
    restoreHidden: () => write("hidden", []),
    getSaved,
    isSaved: (id) => getSaved().some((deal) => deal.id === id),
    toggleSaved(deal) {
      const saved = getSaved();
      const without = saved.filter((entry) => entry.id !== deal.id);
      write("saved", without.length === saved.length ? [...saved, deal] : without);
    },
    getFeed: () => read("feed", null, isPlainObject),
    setFeed: (payload) => write("feed", payload),
  };
}
