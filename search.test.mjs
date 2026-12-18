import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "./public/_worker.js";
const request = (query) =>
  new Request("https://example.org/api/search?" + new URLSearchParams(query));
test("reject invalid tags and radius", async () => {
  for (let [tag, radius] of [
    ["amenity=dentist", 999],
    ["foo=bar];out;", 3],
  ])
    assert.equal(
      (await worker.fetch(request({ city: "Москва", tag, radius }))).status,
      400,
    );
});
test("local coordinates, fallback, radius and caching", async (t) => {
  let cached = false,
    n = 0;
  globalThis.caches = {
    default: {
      match: async () => null,
      put: async () => {
        cached = true;
      },
    },
  };
  const env = {
    ASSETS: {
      fetch: async (url) =>
        new Response(await readFile("public" + url.pathname)),
    },
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.ok(decodeURIComponent(url).includes('["amenity"="dentist"]'));
    if (!n++) return new Response("", { status: 503 });
    return Response.json({
      elements: [{ lat: 55.75, lon: 37.62 }, { center: { lat: 62, lon: 129 } }],
    });
  });
  const res = await worker.fetch(
    request({ city: "Москва", tag: "amenity=dentist", radius: 8 }),
    env,
    { waitUntil() {} },
  );
  assert.equal(res.status, 200);
  assert.equal((await res.json()).elements.length, 1);
  assert.ok(cached);
  assert.equal(n, 2);
});
