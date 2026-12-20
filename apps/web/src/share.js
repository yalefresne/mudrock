import { selectedFilters } from "./filters.js";

const MAP_KEYS = ["lat", "lng", "zoom"];

export function readSharedState(href, available) {
  const params = new URL(href).searchParams;
  const result = { filters: {}, invalid: false };
  if (MAP_KEYS.some((key) => params.has(key))) {
    const values = MAP_KEYS.map((key) => {
      const entries = params.getAll(key);
      return entries.length === 1 && entries[0].trim() ? Number(entries[0]) : NaN;
    });
    const [lat, lng, zoom] = values;
    if (values.every(Number.isFinite) && Math.abs(lat) <= 85.051129 &&
        Math.abs(lng) <= 180 && zoom >= 0 && zoom <= 22) {
      result.center = [lng, lat];
      result.zoom = zoom;
    } else {
      result.invalid = true;
    }
  }

  for (const [key, choices] of Object.entries(available)) {
    const entries = params.getAll(key);
    if (!entries.length) continue;
    const values = entries[0] ? entries[0].split(",") : [];
    if (entries.length !== 1 || values.some((value) => !choices.includes(value))) {
      result.invalid = true;
      continue;
    }
    result.filters[key] = [...new Set(values)];
  }
  return result;
}

export function sharedUrl(href, center, zoom, filters) {
  const source = new URL(href);
  const url = new URL(source.origin);
  url.pathname = source.pathname;
  const longitude = ((center.lng + 180) % 360 + 360) % 360 - 180;
  url.searchParams.set("lat", center.lat.toFixed(6));
  url.searchParams.set("lng", longitude.toFixed(6));
  url.searchParams.set("zoom", zoom.toFixed(2));
  for (const [key, values] of Object.entries(filters)) {
    url.searchParams.set(key, values.join(","));
  }
  return url.href;
}

export function createShareControl(invalidLink = false) {
  let root;
  let timer;
  let onShare;
  let onClose;
  let onKeydown;
  let onInputFocus;

  return {
    onAdd(map) {
      root = document.querySelector("#share-control-template").content.firstElementChild.cloneNode(true);
      const button = root.querySelector(".share-button");
      const notice = root.querySelector(".share-notice");
      const message = notice.querySelector("p");
      const label = notice.querySelector("label");
      const input = label.querySelector("input");
      const close = root.querySelector(".share-close");

      function show(text, url) {
        clearTimeout(timer);
        message.textContent = text;
        label.hidden = !url;
        input.value = url || "";
        notice.hidden = false;
      }

      function hide() {
        clearTimeout(timer);
        notice.hidden = true;
      }

      onShare = async () => {
        hide();
        const url = sharedUrl(window.location.href, map.getCenter(), map.getZoom(), selectedFilters());
        if (navigator.share) {
          try {
            await navigator.share({ title: "Mudrock", url });
          } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Partage impossible", error);
            show("Le partage est indisponible.", url);
          }
        } else if (navigator.clipboard?.writeText) {
          try {
            await navigator.clipboard.writeText(url);
            show("Lien copié.");
            timer = setTimeout(hide, 4000);
          } catch (error) {
            console.error("Copie du lien impossible", error);
            show("La copie automatique est indisponible.", url);
          }
        } else {
          show("Le partage automatique est indisponible.", url);
        }
      };
      onClose = () => { hide(); button.focus(); };
      onKeydown = (event) => {
        if (event.key === "Escape" && !notice.hidden) {
          event.stopPropagation();
          onClose();
        }
      };
      onInputFocus = () => input.select();
      button.addEventListener("click", onShare);
      close.addEventListener("click", onClose);
      root.addEventListener("keydown", onKeydown);
      input.addEventListener("focus", onInputFocus);
      if (invalidLink) show("Certains paramètres du lien sont invalides et n’ont pas été appliqués.");
      return root;
    },
    onRemove() {
      clearTimeout(timer);
      root.querySelector(".share-button").removeEventListener("click", onShare);
      root.querySelector(".share-close").removeEventListener("click", onClose);
      root.removeEventListener("keydown", onKeydown);
      root.querySelector("input").removeEventListener("focus", onInputFocus);
      root.remove();
    },
  };
}
