import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const env = {
  MARTIN_PUBLIC_URL: "/tiles",
  MARTIN_INTERNAL_URL: "http://martin:3000",
  ENABLE_TILE_PROXY: "true",
  DEFAULT_CENTER: "2.3522,48.8566",
  DEFAULT_ZOOM: "12",
  ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
};
const request = (path) => new Request(`http://localhost${path}`);

test("configuration is public, valid and never exposes the upstream", async () => {
  const result = await worker.fetch(request("/api/config"), env);
  assert.deepEqual(await result.json(), { martinUrl: "/tiles", center: [2.3522, 48.8566], zoom: 12 });
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await worker.fetch(request("/api/config"), { ...env, DEFAULT_CENTER: ",48" })).status, 503);
});

test("proxy preserves valid filters and does not cache even an empty tile", async (t) => {
  let upstream;
  t.mock.method(globalThis, "fetch", async (url) => {
    upstream = String(url);
    return new Response(null, { status: 204 });
  });
  const result = await worker.fetch(request("/tiles/trails_mvt/2/1/3?highway=path&sac_scale=hiking"), env);
  assert.equal(upstream, "http://martin:3000/trails_mvt/2/1/3?highway=path&sac_scale=hiking");
  assert.equal(result.status, 204);
  assert.equal(result.headers.get("cache-control"), "no-store");

  await worker.fetch(request("/tiles/trails_mvt/2/1/3?highway=track%2Cpath&sac_scale=hiking%2Cmountain_hiking"), env);
  assert.equal(upstream, "http://martin:3000/trails_mvt/2/1/3?highway=track%2Cpath&sac_scale=hiking%2Cmountain_hiking");
});

test("proxy rejects invalid paths, coordinates, filters and disabled access", async () => {
  for (const [path, status] of [
    ["/tiles/other/0/0/0", 404], ["/tiles/trails_mvt/2/4/0", 400],
    ["/tiles/trails_mvt/23/0/0", 400], ["/tiles/trails_mvt/0/0/0?highway=all", 400],
    ["/tiles/trails_mvt/0/0/0?highway=path&highway=track", 400],
    ["/tiles/trails_mvt/0/0/0?highway=path,all", 400],
    ["/tiles/trails_mvt/0/0/0?highway=path,", 400],
    ["/tiles/trails_mvt/0/0/0?highway=path,path", 400],
    ["/tiles/trails_mvt/0/0/0?sac_scale=hiking,unknown", 400],
    ["/tiles/trails_mvt/0/0/0?other=x", 400],
  ]) assert.equal((await worker.fetch(request(path), env)).status, status, path);
  assert.equal((await worker.fetch(request("/tiles/trails_mvt/0/0/0"), { ...env, ENABLE_TILE_PROXY: "false" })).status, 404);
});

test("proxy reports unreachable or failing Martin without leaking details", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => { throw new Error("private upstream"); });
  let result = await worker.fetch(request("/tiles/trails_mvt/0/0/0"), env);
  assert.equal(result.status, 502);
  assert.equal(await result.text(), "Tile service unavailable");
  mock.mock.mockImplementation(async () => new Response("upstream detail", { status: 500 }));
  result = await worker.fetch(request("/tiles/trails_mvt/0/0/0"), env);
  assert.equal(result.status, 502);
  assert.equal(await result.text(), "Tile service unavailable");
});

test("unknown assets remain 404 with security headers", async () => {
  const result = await worker.fetch(request("/missing"), env);
  assert.equal(result.status, 404);
  assert.equal(result.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
});
