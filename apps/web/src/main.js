import { availableFilters, bindFilters, restoreFilters, selectedFilters, tileUrl } from "./filters.js";
import { bindPlaceSearch } from "./search.js";
import { createShareControl, readSharedState } from "./share.js";
import { bindLegalPanel } from "./legal-panel.js";

const status = document.querySelector("#status");
const layerId = "trails-lines";
bindLegalPanel();
document.querySelector("#filters-panel").open = !window.matchMedia("(max-width: 600px)").matches;
let map;

async function start() {
  if (!window.maplibregl) throw new Error("La bibliothèque cartographique est inaccessible. Vérifiez votre connexion.");
  const response = await fetch("/api/config");
  if (!response.ok) throw new Error("La configuration de la carte est indisponible.");
  const config = await response.json();
  const shared = readSharedState(window.location.href, availableFilters());
  restoreFilters(shared.filters);
  if (shared.invalid) console.warn("Certains paramètres du lien partagé sont invalides.");

  let style;
  let basemapError = false;
  try {
    const basemap = await fetch("https://tiles.openfreemap.org/styles/liberty");
    if (!basemap.ok) throw new Error(`Fond de carte : HTTP ${basemap.status}`);
    style = await basemap.json();
  } catch (error) {
    console.error("Fond de carte inaccessible", error);
    basemapError = true;
    style = {
      version: 8,
      sources: {},
      layers: [{ id: "background", type: "background", paint: { "background-color": "#e4e9dc" } }],
    };
  }

  map = new maplibregl.Map({
    container: "map",
    center: shared.center ?? config.center,
    zoom: shared.zoom ?? config.zoom,
    style,
    attributionControl: false,
  });
  map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");
  map.addControl(new maplibregl.NavigationControl(), "bottom-right");
  let tileError = basemapError;
  if (basemapError) {
    status.textContent = "Le fond de carte est inaccessible. Les chemins restent disponibles.";
    status.classList.add("error");
  }
  map.on("error", (event) => {
    console.error("Erreur cartographique", event.error);
    tileError = true;
    status.textContent = "Une ressource cartographique est inaccessible. Vérifiez Martin et votre connexion.";
    status.classList.add("error");
  });
  map.on("load", () => {
    map.addControl(createShareControl(shared.invalid), "bottom-right");
    const unbindSearch = bindPlaceSearch(map);
    map.once("remove", unbindSearch);
    map.addSource("trails", {
      type: "vector",
      tiles: [tileUrl(config.martinUrl, selectedFilters())],
      minzoom: 0,
      maxzoom: 22,
      attribution: 'Données de terrain · &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    });
    const firstLabel = map.getStyle().layers.find((layer) =>
      layer.type === "symbol" && layer.layout?.["text-field"] != null);
    map.addLayer({
      id: layerId,
      type: "line",
      source: "trails",
      "source-layer": "trails",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["match", ["get", "highway"],
          "track", "#b86435", "path", "#275d49", "footway", "#397db1",
          "bridleway", "#9259a3", "#6f756c"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.5, 15, 3.5],
        "line-opacity": 0.9,
      },
    }, firstLabel?.id);
    const unbind = bindFilters(map, config.martinUrl, () => {
      tileError = basemapError;
      if (!basemapError) {
        status.classList.remove("error");
        status.textContent = "Chargement des chemins…";
      }
    });
    map.once("remove", unbind);
    map.on("click", layerId, (event) => {
      const feature = event.features[0];
      const details = document.createElement("dl");
      for (const [label, value] of [
        ["Nom", feature.properties.name], ["Type", feature.properties.highway],
        ["Surface", feature.properties.surface], ["Difficulté", feature.properties.sac_scale],
        ["Accès", feature.properties.access], ["ID OSM", feature.properties.osm_id ?? feature.id],
      ]) {
        const term = document.createElement("dt");
        const description = document.createElement("dd");
        term.textContent = label;
        description.textContent = value == null || value === "" ? "Non renseigné" : String(value);
        details.append(term, description);
      }
      new maplibregl.Popup().setLngLat(event.lngLat).setDOMContent(details).addTo(map);
    });
    map.on("mouseenter", layerId, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", layerId, () => { map.getCanvas().style.cursor = ""; });
    map.on("idle", () => {
      if (tileError) return;
      status.textContent = map.queryRenderedFeatures({ layers: [layerId] }).length
        ? "Cliquez sur un chemin pour en savoir plus."
        : "Aucun chemin visible ici avec ces filtres.";
    });
  });
}

start().catch((error) => {
  console.error(error);
  status.textContent = error.message || "Impossible de charger la carte.";
  status.classList.add("error");
});
