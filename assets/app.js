/* Shared helpers for the three prototypes. Data lives at ../data/web/data.json */
const BASE = /^\/prototype\//.test(location.pathname) ? "../data/web/" : "data/web/";
const TITLES = {
  city:       { en: "The City",       ru: "Город" },
  conference: { en: "The Conference", ru: "Конференция" },
  university: { en: "The University", ru: "Университет" },
  labs:       { en: "The Labs",       ru: "Лаборатории" },
};
const TRIP = {
  en: "Shanghai · Report about visiting BIBE2026",
  ru: "Шанхай · Поездка на BIBE2026",
};
const CONF_URL = "https://www.bibeconference.com/";
let DATA = null;

async function loadData() {
  const r = await fetch(BASE + "data.json");
  DATA = await r.json();
  return DATA;
}

/* ---- language ---- */
function langToggle() {
  const el = document.createElement("div");
  el.className = "langtoggle";
  el.innerHTML = `<button data-l="en">EN</button><button data-l="ru">RU</button>`;
  document.body.appendChild(el);
  const set = (l) => {
    document.body.dataset.lang = l;
    document.documentElement.lang = l;
    localStorage.setItem("lang", l);
    el.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.l === l));
  };
  el.querySelectorAll("button").forEach(b => b.onclick = () => set(b.dataset.l));
  set(localStorage.getItem("lang") || "en");
  return el;
}
const T = (en, ru) => `<span data-en>${en}</span><span data-ru>${ru}</span>`;

/* RU count words: остановка/остановки/остановок, фото is indeclinable */
const ruPl = (n, one, few, many) =>
  (n % 100 >= 11 && n % 100 <= 14) ? many
    : n % 10 === 1 ? one : (n % 10 >= 2 && n % 10 <= 4) ? few : many;
const stopsW = (n, ru) => ru ? n + " " + ruPl(n, "остановка", "остановки", "остановок") : n + " stops";
const photosW = (n, ru) => ru ? n + " фото" : n + " photos";

/* ---- lightbox ---- */
function lightbox() {
  const lb = document.createElement("div");
  lb.className = "lb";
  lb.setAttribute("role", "dialog");
  lb.setAttribute("aria-label", "Photo");
  lb.tabIndex = -1;
  lb.innerHTML = "<img alt=''>";
  document.body.appendChild(lb);
  const im = lb.querySelector("img");
  let opener = null, want = null;
  const show = (url, alt) => {
    want = url;
    im.alt = alt; lb.setAttribute("aria-label", alt || "Photo");
    const abs = new URL(url, location.href).href;
    if ((im.currentSrc || im.src) === abs && im.complete) { lb.classList.remove("loading"); return; }
    im.removeAttribute("src");
    lb.classList.add("loading");
    const pre = new Image();
    pre.onload = () => { if (want === url) { im.src = url; lb.classList.remove("loading"); } };
    pre.onerror = () => { if (want === url) lb.classList.remove("loading"); };
    pre.src = url;
  };
  const close = () => {
    if (!lb.classList.contains("open")) return;
    lb.classList.remove("open", "loading");
    want = null;
    if (opener && opener.focus) opener.focus();
    opener = null;
  };
  const open = (fig) => {
    const img = fig.querySelector("img") || fig;
    opener = fig.hasAttribute("tabindex") ? fig : img || fig;
    lb.classList.add("open");
    show(fig.dataset.full, img.alt || "");
    lb.focus();
  };
  lb.onclick = close;
  document.addEventListener("click", (e) => {
    const fig = e.target.closest("figure.shot[data-full]");
    if (!fig) return;
    e.preventDefault();
    open(fig);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { close(); return; }
    if ((e.key === "Enter" || e.key === " ") &&
        document.activeElement && document.activeElement.matches("figure.shot[data-full]")) {
      e.preventDefault();
      open(document.activeElement);
    }
  });
}

/* ---- media rendering for one group ---- */
function esc(s) { return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

function mediaHTML(g) {
  const items = g.photos.map(p => {
    if (p.mp4) return `<figure class="shot"><video controls preload="none"
      poster="${BASE + p.poster}" src="${BASE + p.mp4}"></video></figure>`;
    return `<figure class="shot" data-full="${BASE + p.jpg}" tabindex="0" role="button"
      aria-label="${esc(p.place)}" style="${p.ar ? `aspect-ratio:${p.ar};` : ""}">
      <img loading="lazy" src="${BASE + p.thumb}" alt="${esc(p.place)}"></figure>`;
  });
  switch (g.layout) {
    case "single":
      return `<div class="lay-single">${items[0] || ""}</div>`;
    case "angles":
      return `<div class="lay-angles">${items.join("")}</div>`;
    case "grid":
      return `<div class="lay-grid">${items.join("")}</div>`;
    case "video":
      return `<div class="lay-video">${items.join("")}</div>`;
    default:
      return items.join("");
  }
}
function captionHTML(g) {
  const c = g.caption || { en: g.place, ru: g.place };
  return `<p class="cap serif">${T(esc(c.en), esc(c.ru))}</p>`;
}
const captionFor = (g, l) => esc((g.caption || {})[l] || g.place);

/* ---- leaflet helpers ---- */
const gemIcon = (active) => L.divIcon({
  className: "", html: `<div class="gem${active ? " active" : ""}"></div>`,
  iconSize: [14, 14], iconAnchor: [7, 7],
});
function makeMap(el, opts) {
  const m = L.map(el, Object.assign({ scrollWheelZoom: false, zoomControl: true, attributionControl: false }, opts || {}));
  L.tileLayer("https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
    { subdomains: ["1", "2", "3", "4"], maxZoom: 18 }).addTo(m);
  return m;
}
/* WGS-84 → GCJ-02: all legal China basemaps are offset; markers must be too */
const _a = 6378245.0, _ee = 0.00669342162296594323, _pi = Math.PI;
const _ty = (x, y) => { let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += (20 * Math.sin(6 * x * _pi) + 20 * Math.sin(2 * x * _pi)) * 2 / 3;
  r += (20 * Math.sin(y * _pi) + 40 * Math.sin(y / 3 * _pi)) * 2 / 3;
  r += (160 * Math.sin(y / 12 * _pi) + 320 * Math.sin(y * _pi / 30)) * 2 / 3; return r; };
const _tx = (x, y) => { let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += (20 * Math.sin(6 * x * _pi) + 20 * Math.sin(2 * x * _pi)) * 2 / 3;
  r += (20 * Math.sin(x * _pi) + 40 * Math.sin(x / 3 * _pi)) * 2 / 3;
  r += (150 * Math.sin(x / 12 * _pi) + 300 * Math.sin(x / 30 * _pi)) * 2 / 3; return r; };
function gcj(lat, lng) {
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lat, lng];
  let dLat = _ty(lng - 105, lat - 35), dLng = _tx(lng - 105, lat - 35);
  const mg = lat / 180 * _pi;
  const cc = 1 - _ee * Math.sin(mg) * Math.sin(mg), sq = Math.sqrt(cc);
  dLat = (dLat * 180) / ((_a * (1 - _ee)) / (cc * sq) * _pi);
  dLng = (dLng * 180) / (_a / sq * Math.cos(mg) * _pi);
  return [lat + dLat, lng + dLng];
}
const gcjAll = (pts) => pts.map(p => gcj(p[0], p[1]));
function chapterRoute(ch) {
  const pts = gcjAll(ch.groups.map(g => g.center).filter(c => c[0] != null));
  return pts.length > 1 ? L.polyline(pts, { color: "#b9892f", weight: 2, opacity: .8, dashArray: "1 6", lineCap: "round" }) : null;
}
