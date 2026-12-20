import test from "node:test";
import assert from "node:assert/strict";
import { readSharedState, sharedUrl } from "../apps/web/src/share.js";

const available = {
  highway: ["track", "path", "footway", "bridleway"],
  sac_scale: ["hiking", "mountain_hiking", "demanding_mountain_hiking"],
};

test("shared links restore position and multiple filters without unrelated URL data", () => {
  const href = sharedUrl("https://example.test/map?token=private#section",
    { lat: 48.1234567, lng: 362.1234567 }, 13.456,
    { highway: ["track", "footway"], sac_scale: ["hiking", "mountain_hiking"] });
  const url = new URL(href);
  assert.equal(url.origin + url.pathname, "https://example.test/map");
  assert.equal(url.searchParams.has("token"), false);
  assert.equal(url.hash, "");
  assert.deepEqual(readSharedState(href, available), {
    center: [2.123457, 48.123457],
    zoom: 13.46,
    filters: { highway: ["track", "footway"], sac_scale: ["hiking", "mountain_hiking"] },
    invalid: false,
  });
});

test("empty filters are retained, unlike missing filters which keep defaults", () => {
  const href = sharedUrl("https://example.test/", { lat: 0, lng: 0 }, 0,
    { highway: [], sac_scale: [] });
  assert.deepEqual(readSharedState(href, available), {
    center: [0, 0], zoom: 0, filters: { highway: [], sac_scale: [] }, invalid: false,
  });
  assert.deepEqual(readSharedState("https://example.test/", available), { filters: {}, invalid: false });
});

test("invalid or repeated parameters are rejected independently", () => {
  for (const search of [
    "?lat=10&lng=20", "?lat=&lng=20&zoom=3", "?lat=86&lng=20&zoom=3",
    "?lat=10&lng=181&zoom=3", "?lat=10&lng=20&zoom=23",
    "?lat=10&lat=11&lng=20&zoom=3",
  ]) {
    assert.deepEqual(readSharedState(`https://example.test/${search}`, available),
      { filters: {}, invalid: true });
  }
  assert.deepEqual(readSharedState(
    "https://example.test/?lat=1&lng=2&zoom=3&highway=track,unknown&sac_scale=hiking", available),
  { center: [2, 1], zoom: 3, filters: { sac_scale: ["hiking"] }, invalid: true });
  assert.deepEqual(readSharedState("https://example.test/?highway=track&highway=path", available),
    { filters: {}, invalid: true });
});
