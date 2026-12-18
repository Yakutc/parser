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
test("Yandex Maps returns only nearby businesses with clean contact details", async (t) => {
  const city = "Якутск";
  const env = {
    ASSETS: { fetch: async () => Response.json({ якутск: [62, 129] }) },
  };
  const config = {
    source: "yandex",
    tag: "shop=car_repair",
    term: "Автосервисы",
    city,
    radius: 13,
  };
  globalThis.caches = {
    default: { match: async () => null, put: async () => {} },
  };
  const ctx = { waitUntil() {} };
  const item = {
    type: "business",
    id: "42",
    title: "Пример",
    phones: [{ value: "+71234567890" }],
    coordinates: [129, 62],
    urls: ["https://example.org/?yclid=123&q=test"],
    ratingData: { ratingValue: 4.80001, reviewCount: 115 },
    socialLinks: [{ type: "telegram", href: "https://t.me/example" }],
  };
  const items = [
    item,
    { ...item, id: "43", coordinates: [37, 55] },
    { ...item, type: "station" },
  ];
  let last;
  t.mock.method(globalThis, "fetch", async (url) => {
    last = new URL(url);
    return new Response(
      '<script type="application/json" class="state-view">' +
        JSON.stringify({ stack: [{ results: { items } }] }) +
        "</script>",
    );
  });
  const res = await worker.fetch(request(config), env, ctx);
  const data = await res.json();
  assert.equal(last.hostname, "yandex.ru");
  assert.equal(last.searchParams.get("text"), "Якутск Автосервисы");
  assert.equal(data.elements.length, 1);
  let x = data.elements[0];
  assert.equal(x.link, "https://yandex.ru/maps/org/42/");
  assert.equal(x.tags.phone, item.phones[0].value);
  assert.equal(x.tags.website, "https://example.org/?q=test");
  assert.equal(x.tags.social, item.socialLinks[0].href);
  assert.equal(x.rating, 4.8);
  assert.equal(x.reviews, 115);
  await worker.fetch(request({ ...config, sector: 1 }), env, ctx);
  assert.ok(+last.searchParams.get("ll").split(",")[1] > 62);
  assert.equal(
    (await worker.fetch(request({ ...config, sector: 6 }), env, ctx)).status,
    400,
  );
});
test("unavailable Yandex page produces a visible error", async (t) => {
  globalThis.caches = { default: { match: async () => null } };
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("no business results"),
  );
  const res = await worker.fetch(
    request({
      city: "Томск",
      source: "yandex",
      term: "Кафе",
      tag: "amenity=cafe",
      radius: 8,
    }),
    { ASSETS: { fetch: async () => Response.json({}) } },
    {},
  );
  assert.equal(res.status, 503);
  assert.match((await res.json()).message, /Яндекс Карты/);
});
