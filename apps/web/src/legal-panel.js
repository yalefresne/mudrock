import { loadLegalConfig } from "./legal.js";

const pages = new Map([
  ["/legal/", ""],
  ["/legal/cgu", "cgu"],
  ["/legal/donnees", "donnees"],
]);

export function bindLegalPanel() {
  const panel = document.querySelector(".panel");
  const aside = panel.closest("aside");
  const header = panel.querySelector(".legal-header");
  const content = panel.querySelector(".legal-content");
  const mapContent = panel.querySelector(".map-panel-content");
  const returnLink = header.querySelector("[data-legal-return]");
  let mapUrl = pages.has(location.pathname) ? "/" : `${location.pathname}${location.search}${location.hash}`;
  let returnFocus = null;
  let renderId = 0;

  async function render(focus = false) {
    const currentRender = ++renderId;
    const path = location.pathname;
    const isLegal = pages.has(path);
    panel.classList.toggle("panel--legal", isLegal);
    document.body.classList.toggle("legal-open", isLegal);
    header.hidden = !isLegal;
    content.hidden = !isLegal;
    mapContent.hidden = isLegal;
    aside.setAttribute("aria-label", isLegal ? "Informations légales" : "Filtres de la carte");

    if (!isLegal) {
      mapUrl = `${location.pathname}${location.search}${location.hash}`;
      document.title = "Mudrock";
      if (focus) (returnFocus || panel.querySelector(".panel-summary")).focus();
      return;
    }

    panel.open = true;
    panel.scrollTop = 0;
    returnLink.href = mapUrl;
    for (const link of header.querySelectorAll("a[href^='/legal/']")) {
      if (link.pathname === path) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    const loading = document.createElement("p");
    loading.setAttribute("role", "status");
    loading.textContent = "Chargement des informations légales…";
    content.replaceChildren(loading);

    try {
      const response = await fetch(`/api/legal-page/${pages.get(path)}`);
      if (!response.ok) throw new Error(`Page légale : HTTP ${response.status}`);
      const html = await response.text();
      const page = new DOMParser().parseFromString(html, "text/html");
      const main = page.querySelector("main");
      if (!main || !main.querySelector("h1")) throw new Error("Page légale invalide.");
      if (currentRender !== renderId) return;
      const article = document.createElement("div");
      article.append(...main.childNodes);
      content.replaceChildren(article);
      document.title = page.title;
      if (focus) {
        const heading = content.querySelector("h1");
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      await loadLegalConfig(article);
    } catch (error) {
      if (currentRender !== renderId) return;
      console.error("Page légale indisponible", error);
      loading.textContent = "Impossible de charger cette page. Réessayez ultérieurement.";
      content.replaceChildren(loading);
    }
  }

  panel.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        link.target || link.hasAttribute("download")) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin) return;
    const isReturn = link.hasAttribute("data-legal-return");
    if (!pages.has(url.pathname) && !isReturn) return;
    event.preventDefault();
    if (!pages.has(location.pathname) && pages.has(url.pathname)) returnFocus = link;
    if (url.href === location.href) return;
    history.pushState(null, "", url);
    render(true);
  });
  window.addEventListener("popstate", () => render(true));
  render();
}
