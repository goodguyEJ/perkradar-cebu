const CEBU_CENTER = [10.318, 123.905];

export function createRadarMap(container, onPinTap) {
  const L = window.L;
  if (!L) return null;

  const map = L.map(container).setView(CEBU_CENTER, 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const pinLayer = L.layerGroup().addTo(map);
  let positionMarker = null;
  let fitted = false;

  return {
    setPins(pins) {
      pinLayer.clearLayers();
      if (!fitted && pins.length > 0) {
        map.fitBounds(L.latLngBounds(pins.map((pin) => [pin.latitude, pin.longitude])).pad(0.25), { maxZoom: 14 });
        fitted = true;
      }
      for (const pin of pins) {
        const icon = L.divIcon({ className: "pin", html: String(pin.count), iconSize: [38, 38] });
        L.marker([pin.latitude, pin.longitude], { icon, title: `${pin.hub}: ${pin.count} ${pin.count === 1 ? "deal" : "deals"}` })
          .on("click", () => onPinTap(pin.hub))
          .addTo(pinLayer);
      }
    },
    setPosition(position) {
      if (positionMarker) positionMarker.remove();
      positionMarker = position
        ? L.circleMarker([position.latitude, position.longitude], {
            radius: 8,
            color: "#ffffff",
            weight: 2,
            fillColor: "#2563eb",
            fillOpacity: 1,
          }).addTo(map)
        : null;
    },
    refreshSize: () => map.invalidateSize(),
  };
}
