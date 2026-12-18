const agent = "LeadRadar/1.0 (+https://github.com/Yakutc/parser)";
async function load(url, ms) {
  const r = await fetch(url, {
    headers: { "User-Agent": agent, Accept: "application/json" },
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw Error(r.status);
  return r.json();
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname != "/api/search") return env.ASSETS.fetch(request);
    const p = url.searchParams;
    const city = p.get("city")?.trim(),
      radius = Number(p.get("radius")),
      tag = p.get("tag");
    const error = (message, status = 400) =>
      Response.json({ message }, { status });
    if (
      request.method !== "GET" ||
      !city ||
      city.length > 70 ||
      ![3, 5, 8, 13, 20, 30].includes(radius) ||
      !/^\w{1,20}=\w{1,36}$/.test(tag)
    )
      return error("Проверьте параметры поиска");
    const cache = caches.default;
    const previous = await cache.match(request);
    if (previous) return previous;
    const [k, v] = tag.split("=");
    let lat, lon, area;
    try {
      // The city index uses GeoNames aliases, partitioned by a stable hash.
      const key = city.toLowerCase().replaceAll("ё", "е");
      const shard =
        Array.from(key).reduce((n, ch) => n + ch.codePointAt(0), 0) % 10;
      const index = await (
        await env.ASSETS.fetch(new URL("/geo" + shard + ".json", url))
      ).json();
      if (Object.hasOwn(index, key)) {
        [lat, lon] = index[key];
        area = city;
      } else {
        const places = await load(
          "https://photon.komoot.io/api/?limit=5&lang=default&q=" +
            encodeURIComponent(city),
          6000,
        );
        const place = places.features.find((x) =>
          ["city", "town", "village"].includes(x.properties.type),
        );
        if (!place) return error("Город не найден. Проверьте написание.");
        [lon, lat] = place.geometry.coordinates;
        area = [place.properties.name, place.properties.country]
          .filter(Boolean)
          .join(", ");
      }
    } catch {
      return error("Геокодер временно недоступен. Повторите поиск позже.", 503);
    }

    const dy = radius / 111,
      dx = dy / Math.cos((lat * Math.PI) / 180);
    const bounds = [lat - dy, lon - dx, lat + dy, lon + dx]
      .map((x) => x.toFixed(5))
      .join(",");
    const q = `[out:json][timeout:28];nwr["${k}"="${v}"]["name"](${bounds});out center 900;`;

    for (const [host, pointsOnly] of [
      ["maps.mail.ru/osm/tools/overpass", false],
      ["overpass.private.coffee", false],
      ["overpass-api.de", false],
      ["maps.mail.ru/osm/tools/overpass", true],
    ]) {
      try {
        const query = pointsOnly
          ? q.replace("nwr[", "node[").replace("out center", "out")
          : q;
        const data = await load(
          "https://" +
            host +
            "/api/interpreter?data=" +
            encodeURIComponent(query),
          pointsOnly ? 18000 : host.includes("mail.ru") ? 13000 : 9000,
        );
        if (data.remark || !data.elements) throw Error("remark");
        data.elements = data.elements
          .filter((x) => {
            let point = x.center || x;
            return (
              Math.hypot((point.lat - lat) / dy, (point.lon - lon) / dx) <= 1
            );
          })
          .slice(0, 500);
        const result = Response.json(
          { ...data, area, host, pointsOnly },
          {
            headers: {
              "Cache-Control": pointsOnly
                ? "public, max-age=300"
                : "public, max-age=3600",
            },
          },
        );
        ctx.waitUntil(cache.put(request, result.clone()));
        return result;
      } catch {}
    }
    return error(
      "Сервисы карт перегружены. Попробуйте меньший радиус или повторите позже.",
      503,
    );
  },
};
