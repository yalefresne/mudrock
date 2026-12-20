const HIGHWAYS = new Set(["track", "path", "footway", "bridleway"]);
const SAC_SCALES = new Set(["hiking", "mountain_hiking", "demanding_mountain_hiking"]);
const LEGAL_PAGES = new Set(["/legal/", "/legal/cgu", "/legal/donnees"]);

function response(body, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return new Response(body, { ...init, headers });
}

function error(message, status) {
  return response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function config(env) {
  const centerParts = (env.DEFAULT_CENTER || "").split(",");
  const center = centerParts.map(Number);
  const zoom = Number(env.DEFAULT_ZOOM);
  if (center.length !== 2 || centerParts.some((part) => !part.trim()) || !center.every(Number.isFinite) ||
      Math.abs(center[0]) > 180 || Math.abs(center[1]) > 85.051129 ||
      !env.DEFAULT_ZOOM || !Number.isFinite(zoom) || zoom < 0 || zoom > 22 ||
      !env.MARTIN_PUBLIC_URL) {
    throw new Error("Invalid public map configuration");
  }
  return { martinUrl: env.MARTIN_PUBLIC_URL, center, zoom };
}

function legalConfig(env) {
  const fields = {
    editorAddress: "LEGAL_EDITOR_ADDRESS",
    publicationDirector: "LEGAL_PUBLICATION_DIRECTOR",
    hostDetails: "LEGAL_HOST_DETAILS",
    logRetention: "LEGAL_LOG_RETENTION",
    contactRetention: "LEGAL_CONTACT_RETENTION",
    transferDetails: "LEGAL_TRANSFER_DETAILS",
  };
  return Object.fromEntries(Object.entries(fields).map(([field, variable]) => [
    field, typeof env[variable] === "string" && env[variable].trim()
      ? env[variable].trim() : "À préciser avant la mise en production.",
  ]));
}

async function tile(request, env, url) {
  if (env.ENABLE_TILE_PROXY !== "true") return error("Not found", 404);
  const match = /^\/tiles\/trails_mvt\/(\d+)\/(\d+)\/(\d+)$/.exec(url.pathname);
  if (!match) return error("Not found", 404);
  const [, z, x, y] = match.map(Number);
  if (z > 22 || x >= 2 ** z || y >= 2 ** z) return error("Invalid tile coordinates", 400);

  for (const [key, value] of url.searchParams) {
    const allowed = key === "highway" ? HIGHWAYS : SAC_SCALES;
    const values = value.split(",");
    if ((key !== "highway" && key !== "sac_scale") ||
        url.searchParams.getAll(key).length !== 1 ||
        new Set(values).size !== values.length ||
        values.some((item) => !allowed.has(item))) {
      return error("Invalid tile filter", 400);
    }
  }

  let upstream;
  try {
    upstream = new URL(env.MARTIN_INTERNAL_URL);
    if (!["http:", "https:"].includes(upstream.protocol) || upstream.username || upstream.password ||
        upstream.search || upstream.hash) throw new Error("Invalid upstream");
  } catch {
    console.error("Invalid MARTIN_INTERNAL_URL");
    return error("Tile service is not configured", 503);
  }
  upstream.pathname = `${upstream.pathname.replace(/\/+$/, "")}/trails_mvt/${z}/${x}/${y}`;
  upstream.search = url.search;
  try {
    const result = await fetch(upstream, { redirect: "manual", signal: request.signal });
    if (!result.ok) {
      console.error(`Martin returned HTTP ${result.status}`);
      return error("Tile service unavailable", 502);
    }
    const headers = new Headers({ "Cache-Control": "no-store" });
    const contentType = result.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);
    return response(result.body, { status: result.status, headers });
  } catch {
    console.error("Unable to reach Martin");
    return error("Tile service unavailable", 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return error("Method not allowed", 405);
    }
    if (url.pathname === "/api/config") {
      try {
        return response(JSON.stringify(config(env)), {
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
        });
      } catch (cause) {
        console.error(cause);
        return error("Map configuration unavailable", 503);
      }
    }
    if (url.pathname === "/api/legal-config") {
      return response(JSON.stringify(legalConfig(env)), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (url.pathname.startsWith("/api/legal-page/")) {
      const legalPath = `/legal/${url.pathname.slice("/api/legal-page/".length)}`;
      if (!LEGAL_PAGES.has(legalPath)) return error("Not found", 404);
      const asset = await env.ASSETS.fetch(new Request(new URL(legalPath, url), request));
      return response(asset.body, { status: asset.status, statusText: asset.statusText, headers: asset.headers });
    }
    if (url.pathname === "/tiles" || url.pathname.startsWith("/tiles/")) {
      return tile(request, env, url);
    }
    if (url.pathname.startsWith("/api/")) return error("Not found", 404);
    const assetRequest = LEGAL_PAGES.has(url.pathname)
      ? new Request(new URL("/", url), request)
      : request;
    const asset = await env.ASSETS.fetch(assetRequest);
    return response(asset.body, { status: asset.status, statusText: asset.statusText, headers: asset.headers });
  },
};
