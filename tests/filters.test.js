import test from "node:test";
import assert from "node:assert/strict";
import { tileUrl } from "../apps/web/src/filters.js";

test("tile URLs encode selected filters and omit empty ones", () => {
  globalThis.window = { location: { href: "http://localhost:8787/" } };
  assert.equal(tileUrl("/tiles", { highway: ["path"], sac_scale: [] }),
    "http://localhost:8787/tiles/trails_mvt/{z}/{x}/{y}?highway=path");
  assert.equal(tileUrl("https://martin.example/", {
    highway: ["track", "path"], sac_scale: ["hiking", "mountain_hiking"],
  }), "https://martin.example/trails_mvt/{z}/{x}/{y}?highway=track%2Cpath&sac_scale=hiking%2Cmountain_hiking");
  assert.equal(tileUrl("/tiles", { highway: [], sac_scale: [] }),
    "http://localhost:8787/tiles/trails_mvt/{z}/{x}/{y}");
});
