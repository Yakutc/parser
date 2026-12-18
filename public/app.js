const $ = (s) => document.querySelector(s),
  id = (s) => document.getElementById(s);
const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const icon = (x) =>
  '<svg class="icon" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="/icons.svg#' +
  x +
  '"/></svg>';
document
  .querySelectorAll("i")
  .forEach((i) => (i.outerHTML = icon(i.textContent)));
const niches = [
  ["Стоматологии", "amenity=dentist", "запись на консультацию стоматолога"],
  ["Клиники", "amenity=clinic", "запись на первичный приём"],
  [
    "Строительные компании",
    "office=construction_company",
    "расчёт стоимости строительства",
  ],
  ["Агентства недвижимости", "office=estate_agent", "подбор недвижимости"],
  ["Автосервисы", "shop=car_repair", "запись на диагностику"],
  ["Автосалоны", "shop=car", "заявки на тест-драйв"],
  ["Юристы", "office=lawyer", "запись на консультацию юриста"],
  ["Фитнес-клубы", "leisure=fitness_centre", "запись на пробное занятие"],
  ["Отели", "tourism=hotel", "прямое бронирование номеров"],
  ["Мебельные магазины", "shop=furniture", "подбор мебели и расчёт цены"],
  ["Ветклиники", "amenity=veterinary", "запись на приём"],
  ["Салоны красоты", "shop=beauty", "онлайн-запись к мастеру"],
  ["Парикмахерские", "shop=hairdresser", "запись на стрижку"],
  ["Автошколы", "amenity=driving_school", "набор в новую группу"],
  ["Языковые школы", "amenity=language_school", "запись на пробный урок"],
  ["Рестораны", "amenity=restaurant", "бронирование банкетов"],
  ["Кафе", "amenity=cafe", "заказы с собой"],
  ["Пекарни", "shop=bakery", "предзаказы выпечки"],
  ["Фастфуд и шаурма", "amenity=fast_food", "заказы с самовывозом"],
  ["Цветочные магазины", "shop=florist", "доставку букетов"],
  ["Турфирмы", "shop=travel_agency", "подбор тура"],
  ["Автомойки", "amenity=car_wash", "бронирование времени мойки"],
];
const stages = ["Новый", "Написал", "В диалоге", "Сделка", "Отказ"];
const opts = (a) =>
  a.map((s, i) => '<option value="' + i + '">' + esc(s) + "</option>").join("");
id("cities").innerHTML =
  "Москва Казань Санкт-Петербург Екатеринбург Новосибирск Якутск Краснодар Самара Пермь Уфа Омск Сочи Томск Ростов-на-Дону"
    .split(" ")
    .map((s) => "<option>" + s + "</option>")
    .join("");
id("niche").innerHTML = opts(niches.map((n) => n[0]));
id("radius").innerHTML = [3, 5, 8, 13, 20, 30]
  .map((n) => '<option value="' + n + '">' + n + " км</option>")
  .join("");
id("radius").value = 13;
const read = (k, f) => JSON.parse(localStorage.getItem(k) || JSON.stringify(f));
let base = read("base", {}),
  log = read("history", []),
  results = [],
  rows = [],
  tab = 0,
  mode = 0,
  page = 1,
  selected = new Set(),
  filters = {},
  details = "",
  loading = false,
  timer;
const modal = $("dialog");
function toast(s) {
  let el = id("toast");
  el.hidden = false;
  el.textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => (el.hidden = true), 3200);
}
function persist() {
  try {
    localStorage.setItem("base", JSON.stringify(base));
    localStorage.setItem("history", JSON.stringify(log));
  } catch {
    toast("Память браузера заполнена. Выгрузите базу в CSV.");
  }
}
function web(s) {
  if (!s) return "";
  try {
    let u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
    return u.hostname.includes(".") && /^https?:$/.test(u.protocol)
      ? u.href
      : "";
  } catch {
    return "";
  }
}
function normalize(e, config) {
  const t = e.tags,
    field = (k) => t["contact:" + k] || t[k] || "";
  let site = web((field("website") || t.url || "").split(";")[0]),
    social = "";
  for (let [k, u] of Object.entries({
    vk: "vk.com/",
    telegram: "t.me/",
    instagram: "instagram.com/",
    facebook: "facebook.com/",
  })) {
    let v = field(k);
    if (v) {
      social = web(v.includes("/") ? v : u + v.replace(/^@/, ""));
      if (social) break;
    }
  }
  if (
    site &&
    /(^|\.)(vk\.com|vk\.ru|instagram\.com|t\.me|ok\.ru|facebook\.com|taplink\.cc|wa\.me)$/.test(
      new URL(site).hostname,
    )
  ) {
    social = site;
    site = "";
  }
  let phone = (field("phone") || field("mobile")).split(";")[0].trim(),
    email = field("email").split(";")[0].trim();
  let num = phone.replace(/\D/g, "");
  if (num.length === 11 && /^[78]/.test(num))
    phone =
      "+7 " +
      num.slice(1).replace(/(\d{3})(\d{3})(\d{2})(\d{2})/, "($1) $2-$3-$4");
  const kind = site ? 2 : social ? 1 : 0,
    contact = !!(phone || email || social);
  let score = (site ? 0 : 2) + (phone ? 2 : 0) + (email || social ? 1 : 0);
  return {
    key: e.type + e.id,
    name: t.name || "",
    city: config.city,
    niche: config.niche,
    address:
      e.address ||
      [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(", ") ||
      config.city,
    phone,
    email,
    site,
    social,
    kind,
    contact,
    score,
    link: e.link || "https://www.openstreetmap.org/" + e.type + "/" + e.id,
  };
}
function display(data, c, offline) {
  let seen = new Set();
  results = data.elements
    .map((e) => normalize(e, c))
    .filter((x) => {
      let key =
        x.name.trim().toLowerCase() + "|" + (x.phone || x.email || x.address);
      if (!x.name || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const date = new Date(
    data.osm3s?.timestamp_osm_base || Date.now(),
  ).toLocaleDateString("ru");
  details = [
    data.area || c.city,
    niches[c.niche][0],
    c.source ? "2ГИС" : c.radius + " км",
    offline ? "Снимок от " + date : date,
  ].join(" · ");
  if (!offline) {
    log = [
      { ...c, date: new Date().toLocaleString("ru"), total: results.length },
      ...log,
    ].slice(0, 40);
    persist();
  }
  reset();
  render();
}
async function snapshot(c) {
  const m = c.city.toLowerCase() === "москва";
  const parts = await Promise.all(
    Array.from({ length: m ? 5 : 1 }, (_, i) =>
      fetch("/" + (m ? "moscow" : "kazan") + i + ".json").then((r) => r.json()),
    ),
  );
  return { ...parts[0], elements: parts.flatMap((x) => x.elements) };
}
async function gis(c) {
  const list = [];
  for (let page = 1; page <= 5; page++) {
    let params = new URLSearchParams({
      q: c.city + " " + niches[c.niche][0],
      type: "branch",
      fields: "items.contact_groups,items.address_name",
      page,
      page_size: 10,
      key: sessionStorage.gis,
    });
    const r = await fetch("https://catalog.api.2gis.com/3.0/items?" + params, {
      referrerPolicy: "no-referrer",
    });
    const d = await r.json();
    if (d.meta?.code === 404) break;
    if (!d.result?.items)
      throw Error("Проверьте ключ 2ГИС и доступ к контактам.");
    for (let x of d.result.items) {
      let tags = { name: x.name };
      for (let g of x.contact_groups || [])
        for (let a of g.contacts || []) {
          let k = a.type === "url" ? "website" : a.type;
          if (!tags[k]) tags[k] = a.value;
        }
      list.push({
        type: "gis",
        id: x.id,
        address: x.address_name,
        tags,
        link: "https://2gis.ru/firm/" + encodeURIComponent(x.id),
      });
    }
    if (list.length >= d.result.total) break;
  }
  return { elements: list };
}
function config() {
  return {
    city: id("city").value.trim(),
    radius: +id("radius").value,
    niche: +id("niche").value,
    source: id("source").selectedIndex,
  };
}
async function search(initial = false) {
  if (loading) return;
  const c = config();
  if (!c.city) return;
  if (c.source && !sessionStorage.gis) return settings();
  loading = true;
  id("alert").hidden = true;
  id("run").disabled = true;
  id("run").textContent = "Идёт поиск…";
  const progress = setTimeout(() => {
    id("run").textContent = "Ждём ответ карт…";
  }, 6000);
  let offline = initial;
  try {
    let data;
    if (initial) data = await snapshot(c);
    else if (c.source) data = await gis(c);
    else {
      let p = new URLSearchParams({
        city: c.city,
        radius: c.radius,
        tag: niches[c.niche][1],
      });
      let r = await fetch("/api/search?" + p);
      data = await r.json();
      if (!r.ok) throw Error(data.message);
    }
    display(data, c, offline);
    if (data.pointsOnly) {
      id("alert").textContent =
        "Карты перегружены. Показаны только точки без объектов, нанесённых контурами. Для полной выборки повторите поиск позже.";
      id("alert").hidden = tab !== 0;
    }
  } catch (e) {
    let note =
      e.message && /[а-я]/i.test(e.message)
        ? e.message
        : "Источник недоступен. Повторите поиск позже.";
    if (
      !initial &&
      !c.source &&
      !c.niche &&
      { москва: 13, казань: 8 }[c.city.toLowerCase()] === c.radius
    ) {
      try {
        display(await snapshot(c), c, true);
        note += " Показан сохранённый снимок.";
      } catch {}
    } else if (results.length) note += " Оставлены предыдущие результаты.";
    id("alert").textContent = note;
    id("alert").hidden = tab !== 0;
  } finally {
    clearTimeout(progress);
    loading = false;
    id("run").disabled = false;
    id("run").innerHTML = icon("Search") + "Найти компании";
  }
}
id("search").onsubmit = (e) => {
  e.preventDefault();
  search();
};
id("source").onchange = () => {
  id("radius").disabled = !!id("source").selectedIndex;
  if (id("radius").disabled && !sessionStorage.gis) settings();
};
const types = ["Без сайта", "Только соцсети", "С сайтом"];
function reset() {
  mode = 0;
  page = 1;
  selected.clear();
  filters = {};
  id("contact").checked = false;
}
function switchTab(i) {
  tab = i;
  reset();
  document
    .querySelectorAll("nav button")
    .forEach((el, j) => el.classList.toggle("active", i === j));
  $("h1").textContent = ["Поиск компаний", "Моя база", "История поиска"][i];
  id("search").hidden = i !== 0;
  id("results").hidden = id("export").hidden = i === 2;
  id("history").hidden = i !== 2;
  id("alert").hidden = true;
  render();
}
document
  .querySelectorAll("nav button")
  .forEach((el) => (el.onclick = () => switchTab(+el.dataset.tab)));
function render() {
  id("count").textContent = Object.keys(base).length;
  if (tab === 2) {
    id("history").innerHTML =
      log
        .map(
          (c, i) =>
            '<div class="line"><div>' +
            esc(c.city) +
            " · " +
            niches[c.niche][0] +
            " · " +
            (c.source ? "2ГИС" : c.radius + " км") +
            '<div class="sub">' +
            c.date +
            " · Найдено " +
            c.total +
            '</div></div><button data-history="' +
            i +
            '">' +
            icon("RefreshCw") +
            "Повторить</button></div>",
        )
        .join("") ||
      '<div class="empty">Здесь появятся ваши поисковые запросы.</div>';
    return;
  }
  let all = (tab ? Object.values(base) : results).filter(
    (x) =>
      (!id("contact").checked || x.contact) &&
      (!filters.phone || x.phone) &&
      (!filters.email || x.email) &&
      (!filters.text ||
        [x.name, x.address, x.city, niches[x.niche][0]]
          .join(" ")
          .toLowerCase()
          .includes(filters.text)) &&
      (!filters.stage || base[x.key]?.stage === +filters.stage - 1),
  );
  id("filter").classList.toggle("on", Object.values(filters).some(Boolean));
  id("info").textContent = tab ? "Хранится в этом браузере" : details;
  const subset = (i) => all.filter((x) => !i || x.kind === i - 1);
  rows = subset(mode).sort(
    (a, b) =>
      b.score - a.score ||
      a.kind - b.kind ||
      Number(!!b.phone) - Number(!!a.phone),
  );
  id("total").textContent = rows.length;
  id("tabs").innerHTML = ["Все", ...types]
    .map(
      (s, i) =>
        '<button data-mode="' +
        i +
        '" class="' +
        (mode === i ? "active" : "") +
        '">' +
        s +
        " <span>" +
        subset(i).length +
        "</span></button>",
    )
    .join("");
  const start = (page - 1) * 15,
    end = Math.min(start + 15, rows.length),
    max = Math.ceil(rows.length / 15),
    slice = rows.slice(start, end);
  id("batch").hidden = !!tab || !selected.size;
  id("export").disabled = !rows.length;
  id("export").innerHTML =
    icon("Download") +
    "Экспорт CSV" +
    (selected.size ? " (" + selected.size + ")" : "");
  const empty =
    tab && !Object.keys(base).length
      ? "Добавляйте компании из поиска кнопкой закладки."
      : "Компаний не найдено. Измените запрос или фильтры.";
  id("grid").innerHTML = !rows.length
    ? '<div class="empty">' + empty + "</div>"
    : '<div class="row head"><input aria-label="Выбрать страницу" id="all" type="checkbox" ' +
      (slice.every((x) => selected.has(x.key)) ? "checked" : "") +
      "><span>Компания</span><span>Контакты</span><span>Сайт</span><span>" +
      (tab ? "Статус" : "Приоритет ↓") +
      "</span></div>" +
      slice
        .map((x, i) => {
          const color = [
            "#ab98fc",
            "#72c7f5",
            "#ffab79",
            "#77dcb8",
            "#f295c0",
            "#f4d378",
          ][i % 6];
          const label = [
              "Низкий",
              "Низкий",
              "Средний",
              "Средний",
              "Высокий",
              "Высокий",
            ][x.score],
            paint =
              x.score >= 4
                ? "var(--lime)"
                : x.score >= 2
                  ? "#f7bd60"
                  : "#a2a3ae";
          const pos = start + i;
          return (
            '<div class="row" data-row="' +
            pos +
            '"><input aria-label="Выбрать компанию" type="checkbox" data-check="' +
            pos +
            '" ' +
            (selected.has(x.key) ? "checked" : "") +
            '><div class="item"><span class="monogram" style="color:' +
            color +
            ";background:" +
            color +
            '1c">' +
            esc(
              x.name
                .replace(/^[^\p{L}\d]+/u, "")
                .slice(0, 1)
                .toUpperCase(),
            ) +
            '</span><div class="ellipsis"><div class="name ellipsis">' +
            esc(x.name) +
            '</div><div class="sub ellipsis">' +
            esc(
              x.address === x.city
                ? x.city + " · " + niches[x.niche][0]
                : x.address,
            ) +
            '</div></div></div><section class="phone">' +
            contacts(x) +
            '</section><div class="badge"><span class="pill p' +
            x.kind +
            '">' +
            types[x.kind] +
            "</span></div>" +
            (tab
              ? "<div>" + stages[x.stage] + "</div>"
              : '<div class="score"><span class="bars">' +
                Array.from(
                  { length: 5 },
                  (_, j) =>
                    '<b style="background:' +
                    (j < x.score ? paint : "") +
                    '"></b>',
                ).join("") +
                "</span>" +
                label +
                "</div>") +
            '<div class="actions"><button aria-label="' +
            (base[x.key] ? "Убрать из базы" : "В базу") +
            '" data-save="' +
            pos +
            '" class="' +
            (base[x.key] ? "saved" : "") +
            '">' +
            icon("Bookmark") +
            '</button><button aria-label="Карточка компании">' +
            icon("ChevronRight") +
            "</button></div></div>"
          );
        })
        .join("");
  let pager = "";
  for (let i = 1; i <= max; i++)
    if (i === 1 || i === max || Math.abs(i - page) < 2)
      pager +=
        '<button class="' +
        (page === i ? "active" : "") +
        '" data-page="' +
        i +
        '">' +
        i +
        "</button>";
    else if (Math.abs(i - page) === 2) pager += " … ";
  id("pages").hidden = !rows.length;
  id("pages").innerHTML =
    "<span>" +
    (start + 1) +
    "–" +
    end +
    " из " +
    rows.length +
    '</span><div><button aria-label="Назад" data-page="' +
    (page - 1) +
    '" ' +
    (page === 1 ? "disabled" : "") +
    ">" +
    icon("ChevronLeft") +
    "</button>" +
    pager +
    '<button aria-label="Далее" data-page="' +
    (page + 1) +
    '" ' +
    (page === max ? "disabled" : "") +
    ">" +
    icon("ChevronRight") +
    "</button></div>";
}
function contacts(x) {
  return (
    (x.phone
      ? '<a class="ellipsis" href="tel:' +
        x.phone.replace(/[^+\d]/g, "") +
        '">' +
        icon("Phone") +
        esc(x.phone) +
        "</a>"
      : "") +
      (x.email
        ? '<a class="sub ellipsis" href="mailto:' +
          encodeURIComponent(x.email).replace("%40", "@") +
          '">' +
          icon("Mail") +
          esc(x.email) +
          "</a>"
        : "") || (x.social ? link(x.social, "Соцсеть") : "—")
  );
}
function link(url, label) {
  return (
    '<a target="_blank" rel="noopener noreferrer" href="' +
    esc(url) +
    '">' +
    label +
    " " +
    icon("ArrowUpRight") +
    "</a>"
  );
}
id("contact").onchange = () => {
  selected.clear();
  page = 1;
  render();
};
$("main").addEventListener("click", (e) => {
  let t = e.target.closest("button,input,a"),
    d = t?.dataset || {};
  if (t?.closest("a")) return;
  if (d.history) {
    let c = log[d.history];
    switchTab(0);
    for (let k of ["city", "niche", "radius"]) id(k).value = c[k];
    id("source").selectedIndex = c.source;
    id("radius").disabled = !!c.source;
    search();
    return;
  }
  if (d.mode) {
    mode = +d.mode;
    selected.clear();
    page = 1;
  } else if (d.page) {
    page = +d.page;
    $(".heading").scrollIntoView();
  } else if (d.check || t?.id === "all") {
    for (let x of d.check
      ? [rows[d.check]]
      : rows.slice((page - 1) * 15, page * 15))
      selected[t.checked ? "add" : "delete"](x.key);
  } else if (d.save) {
    let x = rows[d.save];
    if (base[x.key]) {
      if (!confirm("Убрать компанию из базы вместе с заметкой?")) return;
      delete base[x.key];
      selected.delete(x.key);
      if (tab && rows.length % 15 === 1 && page > 1) page--;
    } else {
      base[x.key] = { ...x, stage: 0, note: "" };
      toast("Добавлено в базу");
    }
    persist();
  } else {
    let el = e.target.closest("[data-row]");
    if (el) card(rows[el.dataset.row]);
    return;
  }
  render();
});
function openBox(title, body) {
  modal.innerHTML =
    '<div class="line"><h2>' +
    esc(title) +
    '</h2><button class="bare" aria-label="Закрыть" id="close">' +
    icon("X") +
    "</button></div>" +
    body;
  id("close").onclick = () => modal.close();
  modal.showModal();
}
function card(x) {
  let old = base[x.key];
  openBox(
    x.name,
    '<p class="muted">' +
      esc(
        [x.city, x.address].filter((v, i, a) => a.indexOf(v) === i).join(", "),
      ) +
      " · " +
      niches[x.niche][0] +
      "</p><p>" +
      contacts(x) +
      '</p><div class="links">' +
      (x.site ? link(x.site, "Сайт") : "") +
      (x.social ? link(x.social, "Соцсеть") : "") +
      link(x.link, "На карте") +
      link(
        "https://ya.ru/search/?text=" +
          encodeURIComponent(
            x.name +
              " " +
              x.city +
              " " +
              niches[x.niche][0] +
              " официальный сайт",
          ),
        "Проверить сайт",
      ) +
      '</div><p class="muted">Приоритет ' +
      x.score +
      ' из 5. До 2 баллов за отсутствие ссылки на отдельный сайт, 2 за телефон и 1 за почту или соцсеть.</p><label>Предложение лендинга<textarea id="pitch"></textarea></label><button id="copy">' +
      icon("Copy") +
      'Копировать текст</button><label>Статус<div class="field"><select id="stage">' +
      opts(stages) +
      "</select>" +
      icon("ChevronDown") +
      '</div></label><label>Заметка<textarea id="note" placeholder="Например, перезвонить во вторник"></textarea></label><button class="primary" id="commit">' +
      (old ? "Сохранить изменения" : "Добавить в базу") +
      "</button>",
  );
  id("pitch").value =
    "Здравствуйте! Я разрабатываю лендинги. Для «" +
    x.name +
    "» предлагаю сделать страницу под " +
    niches[x.niche][2] +
    ". На ней можно показать цены, ответить на частые вопросы и дать короткую форму заявки. Кому можно прислать пример первого экрана?";
  id("stage").value = old?.stage || 0;
  id("note").value = old?.note || "";
  id("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(id("pitch").value);
      id("copy").textContent = "Скопировано";
    } catch {
      id("pitch").select();
      id("copy").textContent = "Нажмите Ctrl+C";
    }
  };
  id("commit").onclick = () => {
    base[x.key] = { ...x, stage: +id("stage").value, note: id("note").value };
    persist();
    modal.close();
    if (tab) {
      page = 1;
      selected.clear();
    }
    render();
    toast("Сохранено в базе");
  };
}
id("filter").onclick = () => {
  openBox(
    "Фильтры",
    '<label>Название, город, улица или ниша<div class="field"><input id="text" placeholder="Поиск в результатах"></div></label><label class="toggle"><input id="phone" type="checkbox"><b></b>Есть телефон</label><label class="toggle"><input id="email" type="checkbox"><b></b>Есть электронная почта</label>' +
      (tab
        ? '<label>Статус<div class="field"><select id="status">' +
          opts(["Любой", ...stages]) +
          "</select>" +
          icon("ChevronDown") +
          "</div></label>"
        : "") +
      '<button class="primary" id="apply">Применить</button><button class="bare" id="clear">Сбросить</button>',
  );
  id("text").value = filters.text || "";
  for (let k of ["phone", "email"]) id(k).checked = !!filters[k];
  if (tab) id("status").value = filters.stage || 0;
  id("apply").onclick = () => {
    filters = {
      text: id("text").value.trim().toLowerCase(),
      phone: id("phone").checked,
      email: id("email").checked,
      stage: +id("status")?.value || 0,
    };
    page = 1;
    selected.clear();
    modal.close();
    render();
  };
  id("clear").onclick = () => {
    reset();
    modal.close();
    render();
  };
};
function settings() {
  openBox(
    "Настройки",
    '<p>OpenStreetMap работает без ключа. Поиск охватывает до 500 объектов от центра города.</p><label>Ключ API Поиска 2ГИС<div class="field"><input type="password" id="key" autocomplete="off"></div></label><p class="muted">Нужен собственный ключ с доступом к контактам. Запросы идут из браузера напрямую в 2ГИС, до 5 запросов на поиск по тарифу ключа. Ключ хранится до закрытия вкладки. Для удаления очистите поле.</p><p class="links">' +
      link("https://dev.2gis.com/", "Получить ключ") +
      '</p><button class="primary" id="update">Сохранить</button>',
  );
  id("key").value = sessionStorage.gis || "";
  id("update").onclick = () => {
    sessionStorage.gis = id("key").value.trim();
    modal.close();
    toast("Настройки сохранены");
  };
}
id("prefs").onclick = settings;
id("export").onclick = () => {
  const table = [
    [
      "Компания",
      "Город",
      "Ниша",
      "Адрес",
      "Телефон",
      "Email",
      "Сайт",
      "Соцсеть",
      "Наличие сайта",
      "Приоритет из 5",
      "Карточка",
      "Статус",
      "Заметка",
    ],
  ];
  for (let x of rows)
    if (!selected.size || selected.has(x.key))
      table.push([
        x.name,
        x.city,
        niches[x.niche][0],
        x.address,
        x.phone,
        x.email,
        x.site,
        x.social,
        types[x.kind],
        x.score,
        x.link,
        stages[base[x.key]?.stage],
        base[x.key]?.note,
      ]);
  const csv = table
    .map((r) =>
      r
        .map(
          (v) =>
            '"' +
            String(v ?? "")
              .replace(/^([\s]*[=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(";"),
    )
    .join("\r\n");
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "LeadRadar.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
id("batch").onclick = () => {
  let added = 0;
  for (const x of rows)
    if (selected.has(x.key) && !base[x.key]) {
      base[x.key] = { ...x, stage: 0, note: "" };
      added++;
    }
  selected.clear();
  persist();
  render();
  toast("Добавлено в базу — " + added);
};
search(true);
