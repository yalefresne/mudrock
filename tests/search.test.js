import test from "node:test";
import assert from "node:assert/strict";
import { parsePlaces, searchPlaces } from "../apps/web/src/search.js";

test("places retain coordinates and convert Photon extents into map bounds", () => {
  const places = parsePlaces({ features: [
    { geometry: { type: "Point", coordinates: [1.8, 48.6] }, properties: {
      name: "Forêt de Rambouillet", city: "Rambouillet", county: "Yvelines",
      country: "France", extent: [1.6, 48.8, 2.0, 48.4],
    } },
    { geometry: { type: "Point", coordinates: [2.7, 48.4] }, properties: {
      name: "Fontainebleau", city: "Fontainebleau", state: "Île-de-France",
      extent: [2, 48, 1, 49],
    } },
  ] });
  assert.deepEqual(places, [
    { name: "Forêt de Rambouillet", detail: "Rambouillet · Yvelines · France",
      coordinates: [1.8, 48.6], bounds: [[1.6, 48.4], [2, 48.8]] },
    { name: "Fontainebleau", detail: "Île-de-France", coordinates: [2.7, 48.4], bounds: null },
  ]);
});

test("empty, malformed and invalid results are distinguished", () => {
  assert.deepEqual(parsePlaces({ features: [] }), []);
  assert.throws(() => parsePlaces({}), /invalide/);
  assert.throws(() => parsePlaces({ features: [
    { properties: { name: "Lieu" }, geometry: { type: "Point", coordinates: [200, 0] } },
  ] }), /invalides/);
});

test("search encodes the query and surfaces HTTP failures", async (t) => {
  let url;
  const mock = t.mock.method(globalThis, "fetch", async (request) => {
    url = request;
    return new Response(JSON.stringify({ features: [] }));
  });
  assert.deepEqual(await searchPlaces("forêt & étang"), []);
  assert.equal(url.searchParams.get("q"), "forêt & étang");
  assert.equal(url.searchParams.get("lang"), "fr");
  mock.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(searchPlaces("forêt"), /HTTP 503/);
});
