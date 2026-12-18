const agent = "LeadRadar/1.0 (+https://github.com/Yakutc/parser)";
async function load(url, ms) {
  const r = await fetch(url, {
    headers: { "User-Agent": agent, Accept: "application/json" },
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw Error(r.status);
  return r.json();
}
function extractBusinesses(html) {
  const marker = html.indexOf('class="state-view"');
  if (marker < 0) throw Error("missing data");
  const start = html.indexOf(">", marker) + 1,
    end = html.indexOf("</script>", start);
  const state = JSON.parse(html.slice(start, end));
  const items = state.stack?.findLast((x) => Array.isArray(x.results?.items))
    ?.results.items;
  if (!items) throw Error("missing results");
  return items
    .filter(
      (x) =>
        x.type === "business" &&
        /^\d+$/.test(x.id) &&
        x.title &&
        !["closed_permanently", "permanent-closed"].includes(x.status),
    )
    .map((x) => {
      const social =
        x.socialLinks?.filter((s) => /^https?:/.test(s.href)) || [];
      let site = x.urls?.find(
        (url) => typeof url === "string" && /^https?:/.test(url),
      );
      if (site)
        try {
          const clean = new URL(site);
          for (const param of [...clean.searchParams.keys()])
            if (/^(utm_|yclid$|ysclid$)/i.test(param))
              clean.searchParams.delete(param);
          site = clean.href;
        } catch {
          site = undefined;
        }
      const [lon, lat] = x.coordinates || [];
      const tags = {
        name: x.title,
        phone: x.phones?.find((p) => p.value)?.value,
        website: site,
        social:
          social.find((s) =>
            ["telegram", "vkontakte", "whatsapp"].includes(s.type),
          )?.href || social[0]?.href,
      };
      return {
        id: String(x.id),
        type: "ya",
        tags,
        address: x.address,
        lat,
        lon,
        link: "https://yandex.ru/maps/org/" + x.id + "/",
        rating: Number(x.ratingData?.ratingValue?.toFixed(1)) || 0,
        reviews: x.ratingData?.reviewCount || 0,
      };
    });
}
async function fromYandex(city, term, center, sector) {
  const search = new URL("https://yandex.ru/maps/");
  search.searchParams.set("lang", "ru_RU");
  search.searchParams.set("text", sector && center ? term : city + " " + term);
  if (center) {
    const { lon, lat, dx, dy } = center;
    const [east, north] = [
      [0, 0],
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ][sector];
    const scale = sector ? 0.78 : 2;
    search.searchParams.set(
      "ll",
      (lon + east * dx * 0.53).toFixed(5) +
        "," +
        (lat + north * dy * 0.53).toFixed(5),
    );
    search.searchParams.set(
      "spn",
      (scale * dx).toFixed(4) + "," + (scale * dy).toFixed(4),
    );
  }
  const response = await fetch(search, {
    headers: {
      "Accept-Language": "ru",
      "User-Agent": agent,
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(8500),
  });
  if (!response.ok || response.url.includes("showcaptcha"))
    throw Error("unavailable");
  const items = extractBusinesses(await response.text());
  const elements = center
    ? items.filter(
        (x) =>
          Math.hypot(
            (x.lat - center.lat) / center.dy,
            (x.lon - center.lon) / center.dx,
          ) <= 1,
      )
    : items;
  return {
    elements,
    area: city,
    source: "yandex",
    fetchedAt: new Date().toISOString(),
    centered: !!center,
  };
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
    const ya = p.get("source") === "yandex",
      term = p.get("term")?.trim();
    if (ya && (!term || term.length > 65))
      return error("Проверьте название ниши");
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
      } else if (!ya) {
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
    if (ya) {
      const sector = Number(p.get("sector") || 0);
      if (!Number.isInteger(sector) || sector < 0 || sector > 4)
        return error("Неверный сектор");
      try {
        const data = await fromYandex(
          city,
          term,
          Number.isFinite(lat) ? { lon, lat, dx, dy } : null,
          sector,
        );
        const result = Response.json(data, {
          headers: { "Cache-Control": "public, max-age=300" },
        });
        if (data.elements.length)
          ctx.waitUntil(cache.put(request, result.clone()));
        return result;
      } catch {
        return error(
          "Яндекс Карты не отдали список компаний. Попробуйте позже или выберите OpenStreetMap.",
          503,
        );
      }
    }
    const bounds = [lat - dy, lon - dx, lat + dy, lon + dx]
      .map((x) => x.toFixed(5))
      .join(",");
    const q = `[out:json][timeout:6];nwr["${k}"="${v}"]["name"](${bounds});out center 900;`;

    for (const [host, pointsOnly] of [
      ["maps.mail.ru/osm/tools/overpass", false],
      ["overpass.private.coffee", true],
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
          5500,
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
