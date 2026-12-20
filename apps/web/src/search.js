const PHOTON_URL = "https://photon.komoot.io/api/";
const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 700;
const REQUEST_TIMEOUT_MS = 10000;

export function parsePlaces(data) {
  if (!data || !Array.isArray(data.features)) throw new Error("Réponse de recherche invalide.");
  const places = data.features.flatMap((feature) => {
    const properties = feature?.properties;
    const coordinates = feature?.geometry?.coordinates;
    const name = properties?.name || properties?.street;
    if (typeof name !== "string" || !name.trim() || feature.geometry?.type !== "Point" ||
        !Array.isArray(coordinates) || coordinates.length < 2 ||
        !coordinates.slice(0, 2).every(Number.isFinite) ||
        Math.abs(coordinates[0]) > 180 || Math.abs(coordinates[1]) > 85.051129) {
      return [];
    }

    const details = [];
    for (const value of [properties.locality, properties.city, properties.county, properties.state, properties.country]) {
      if (typeof value === "string" && value.trim() &&
          value.toLocaleLowerCase() !== name.toLocaleLowerCase() &&
          !details.some((detail) => detail.toLocaleLowerCase() === value.toLocaleLowerCase())) {
        details.push(value);
      }
    }

    const extent = properties.extent;
    const bounds = Array.isArray(extent) && extent.length === 4 && extent.every(Number.isFinite) &&
      extent[0] >= -180 && extent[2] <= 180 && extent[3] >= -85.051129 && extent[1] <= 85.051129 &&
      extent[0] < extent[2] && extent[3] < extent[1]
      ? [[extent[0], extent[3]], [extent[2], extent[1]]]
      : null;
    return [{ name, detail: details.slice(0, 3).join(" · "), coordinates: coordinates.slice(0, 2), bounds }];
  });
  if (data.features.length && !places.length) throw new Error("Résultats de recherche invalides.");
  return places;
}

export async function searchPlaces(query, signal) {
  const url = new URL(PHOTON_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("lang", "fr");
  url.searchParams.set("limit", "6");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Recherche indisponible : HTTP ${response.status}`);
  return parsePlaces(await response.json());
}

export function bindPlaceSearch(map) {
  const root = document.querySelector(".place-search");
  const input = document.querySelector("#place-search");
  const results = document.querySelector("#place-results");
  const feedback = document.querySelector("#place-feedback");
  const panel = document.querySelector(".panel");
  const cache = new Map();
  let places = [];
  let active = -1;
  let timer;
  let controller;
  let generation = 0;
  let marker;

  function cancel() {
    clearTimeout(timer);
    controller?.abort();
    controller = undefined;
    generation++;
  }

  function close() {
    results.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }

  function show() {
    results.replaceChildren(...places.map((place, index) => {
      const option = document.createElement("li");
      option.id = `place-result-${index}`;
      option.className = "place-result";
      option.dataset.index = String(index);
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === active));
      const name = document.createElement("span");
      name.className = "place-result-name";
      name.textContent = place.name;
      option.append(name);
      if (place.detail) {
        const detail = document.createElement("span");
        detail.className = "place-result-detail";
        detail.textContent = place.detail;
        option.append(detail);
      }
      return option;
    }));
    results.hidden = places.length === 0;
    input.setAttribute("aria-expanded", String(places.length > 0));
    if (active >= 0) {
      const selected = results.children[active];
      input.setAttribute("aria-activedescendant", selected.id);
      selected.scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function select(index) {
    const place = places[index];
    if (!place) return;
    cancel();
    input.value = place.name;
    places = [];
    close();
    feedback.classList.remove("error");
    feedback.textContent = place.detail ? `${place.name} · ${place.detail}` : place.name;

    const canvas = map.getContainer().getBoundingClientRect();
    const panelBounds = panel.getBoundingClientRect();
    const offset = panelBounds.width < canvas.width * .6
      ? [Math.min(panelBounds.right - canvas.left, canvas.width * .6) / 2, 0]
      : [0, Math.min(panelBounds.bottom - canvas.top, canvas.height * .6) / 2];
    if (place.bounds) {
      map.fitBounds(place.bounds, { padding: 32, offset, maxZoom: 14, duration: 800 });
    } else {
      map.flyTo({ center: place.coordinates, zoom: 13, offset, duration: 800 });
    }
    marker?.remove();
    marker = new maplibregl.Marker({ color: "#527b53" }).setLngLat(place.coordinates).addTo(map);
  }

  function onInput() {
    cancel();
    places = [];
    close();
    feedback.classList.remove("error");
    const query = input.value.trim();
    if (query.length < MIN_QUERY_LENGTH) {
      feedback.textContent = query ? `Saisissez au moins ${MIN_QUERY_LENGTH} caractères.` : "";
      return;
    }
    feedback.textContent = "Recherche en cours…";
    const current = generation;
    timer = setTimeout(async () => {
      const request = new AbortController();
      controller = request;
      const timeout = setTimeout(() => request.abort(), REQUEST_TIMEOUT_MS);
      try {
        const found = cache.has(query) ? cache.get(query) : await searchPlaces(query, request.signal);
        if (current !== generation) return;
        if (!cache.has(query)) {
          if (cache.size >= 25) cache.delete(cache.keys().next().value);
          cache.set(query, found);
        }
        places = found;
        feedback.textContent = places.length ? `${places.length} suggestion(s).` : "Aucun lieu trouvé.";
        if (document.activeElement === input) show();
      } catch (error) {
        if (current !== generation) return;
        console.error("Recherche de lieu impossible", error);
        feedback.classList.add("error");
        feedback.textContent = "Recherche indisponible. Vérifiez votre connexion et réessayez.";
      } finally {
        clearTimeout(timeout);
      }
    }, DEBOUNCE_MS);
  }

  function onKeydown(event) {
    if (event.key === "Escape") {
      if (!results.hidden || feedback.textContent === "Recherche en cours…") event.preventDefault();
      cancel();
      places = [];
      close();
      feedback.classList.remove("error");
      feedback.textContent = "";
      event.stopPropagation();
    } else if (places.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      active = event.key === "ArrowDown"
        ? (active + 1) % places.length
        : (active <= 0 ? places.length - 1 : active - 1);
      show();
    } else if (event.key === "Enter" && !results.hidden && places.length) {
      event.preventDefault();
      select(active < 0 ? 0 : active);
    }
  }

  function dismiss() {
    cancel();
    close();
    if (feedback.textContent === "Recherche en cours…") feedback.textContent = "";
  }

  function onOutside(event) {
    if (!root.contains(event.target)) dismiss();
  }

  function onResultClick(event) {
    const option = event.target.closest("[role=option]");
    if (option) select(Number(option.dataset.index));
  }

  const preventBlur = (event) => event.preventDefault();
  const onFocus = () => {
    if (places.length) show();
    else if (!feedback.textContent && input.value.trim().length >= MIN_QUERY_LENGTH) onInput();
  };
  input.disabled = false;
  input.addEventListener("input", onInput);
  input.addEventListener("keydown", onKeydown);
  input.addEventListener("focus", onFocus);
  input.addEventListener("blur", dismiss);
  results.addEventListener("pointerdown", preventBlur);
  results.addEventListener("click", onResultClick);
  document.addEventListener("pointerdown", onOutside);
  return () => {
    cancel();
    marker?.remove();
    input.removeEventListener("input", onInput);
    input.removeEventListener("keydown", onKeydown);
    input.removeEventListener("focus", onFocus);
    input.removeEventListener("blur", dismiss);
    results.removeEventListener("pointerdown", preventBlur);
    results.removeEventListener("click", onResultClick);
    document.removeEventListener("pointerdown", onOutside);
  };
}
