/**
 * script.js — 苗栗綠行通：低碳通勤計算器（v2）
 * 功能：
 *   1. 選好起訖鄉鎮 → 自動帶入預估公路距離（18 鄉鎮市任兩地皆可）
 *   2. 距離欄位可隨時手動修改，並可「還原預估」
 *   3. 結果下方公開「計算方式與係數說明」
 */

// 備援資料：讀不到 routes_data.json 時使用（本專案目前就是用這份）
const FALLBACK_DATA = {
  meta: { weeks_per_year: 52 },
  circuity_factor: 1.3, // 道路曲折係數：公路距離 ≈ 直線距離 × 1.3
  towns: [
    { name: "苗栗市", lat: 24.5602, lng: 120.8214 },
    { name: "頭份市", lat: 24.6870, lng: 120.9100 },
    { name: "竹南鎮", lat: 24.6857, lng: 120.8760 },
    { name: "後龍鎮", lat: 24.6150, lng: 120.7890 },
    { name: "通霄鎮", lat: 24.4890, lng: 120.6770 },
    { name: "苑裡鎮", lat: 24.4410, lng: 120.6490 },
    { name: "卓蘭鎮", lat: 24.3140, lng: 120.8240 },
    { name: "造橋鄉", lat: 24.6380, lng: 120.8630 },
    { name: "西湖鄉", lat: 24.5800, lng: 120.7500 },
    { name: "頭屋鄉", lat: 24.5750, lng: 120.8980 },
    { name: "公館鄉", lat: 24.4990, lng: 120.8200 },
    { name: "大湖鄉", lat: 24.4190, lng: 120.8640 },
    { name: "泰安鄉", lat: 24.4400, lng: 120.9800 },
    { name: "銅鑼鄉", lat: 24.4890, lng: 120.7860 },
    { name: "三義鄉", lat: 24.4120, lng: 120.7700 },
    { name: "南庄鄉", lat: 24.5970, lng: 121.0000 },
    { name: "獅潭鄉", lat: 24.5350, lng: 120.9300 },
    { name: "三灣鄉", lat: 24.6530, lng: 120.9500 }
  ],
  // 山線重點路線的 AI 估計公里數
  google_km: [
    { from: "苗栗市", to: "公館鄉", distance_km: 8 },
    { from: "苗栗市", to: "大湖鄉", distance_km: 25 },
    { from: "苗栗市", to: "頭份市", distance_km: 17 },
    { from: "苗栗市", to: "竹南鎮", distance_km: 19 },
    { from: "公館鄉", to: "大湖鄉", distance_km: 15 },
    { from: "公館鄉", to: "頭份市", distance_km: 25 },
    { from: "公館鄉", to: "竹南鎮", distance_km: 24 },
    { from: "大湖鄉", to: "頭份市", distance_km: 40 },
    { from: "大湖鄉", to: "竹南鎮", distance_km: 40 },
    { from: "頭份市", to: "竹南鎮", distance_km: 5 }
  ],
  emission_factors: {
    car:        { name: "自行開車", factor: 0.173, source: "參考值（未經官方核對）" },
    motorcycle: { name: "騎機車",   factor: 0.095, source: "參考值（未經官方核對）" },
    bus:        { name: "搭公車",   factor: 0.078, source: "參考值（未經官方核對）" }
  },
  tree_absorb: { value: 10.0, source: "參考值（未經官方核對）" }
};

let DATA = null;          // 載入後的資料
let autoDistance = null;  // 目前系統預估距離
let currentSource = "estimate";

const $ = (id) => document.getElementById(id);

// ===== 一、載入資料 =====
async function loadData() {
  try {
    const res = await fetch("routes_data.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    DATA = await res.json();
  } catch (err) {
    console.warn("讀取 routes_data.json 失敗，改用內建備援資料：", err);
    DATA = FALLBACK_DATA;
  }
  initUI();
}

// ===== 二、距離計算 =====
// 用經緯度計算直線距離（公里）
function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// 查詢兩鄉鎮預估公路距離，回傳 { km, source }；起訖相同回傳 null
function lookupDistance(nameA, nameB) {
  if (nameA === nameB) return null;
  const same = (r) => (r.from === nameA && r.to === nameB) || (r.from === nameB && r.to === nameA);

  if (DATA.routes) {
    const hit = DATA.routes.find(same);
    if (hit) return { km: hit.distance_km, source: hit.source || "estimate" };
  }
  if (DATA.google_km) {
    const hit = DATA.google_km.find(same);
    if (hit) return { km: hit.distance_km, source: "google" };
  }
  const ta = DATA.towns.find((t) => t.name === nameA);
  const tb = DATA.towns.find((t) => t.name === nameB);
  if (!ta || !tb) return null;
  const km = Math.round(haversineKm(ta, tb) * (DATA.circuity_factor || 1.3) * 10) / 10;
  return { km, source: "estimate" };
}

// ===== 三、初始化介面 =====
function initUI() {
  const fromSel = $("from");
  const toSel = $("to");
  DATA.towns.forEach((t) => {
    fromSel.add(new Option(t.name, t.name));
    toSel.add(new Option(t.name, t.name));
  });
  fromSel.value = "苗栗市";
  toSel.value = "公館鄉";

  fromSel.addEventListener("change", autoFillDistance);
  toSel.addEventListener("change", autoFillDistance);

  // 使用者手動改公里數 → 標記為手動輸入
  $("distance").addEventListener("input", () => {
    setSourceTag("manual");
    calculate();
  });

  $("reset-dist").addEventListener("click", autoFillDistance);
  $("days").addEventListener("input", calculate);

  fillExplanation();
  autoFillDistance();
}

// 依目前起訖自動帶入距離
function autoFillDistance() {
  const from = $("from").value;
  const to = $("to").value;
  const hint = $("town-hint");

  if (from === to) {
    autoDistance = null;
    hint.textContent = "起點與終點相同，請選擇不同鄉鎮，或直接輸入公里數。";
    return calculate();
  }
  const r = lookupDistance(from, to);
  if (!r) {
    hint.textContent = "查無此路線預估距離，請直接輸入公里數。";
    return calculate();
  }
  autoDistance = r.km;
  $("distance").value = r.km;
  setSourceTag(r.source);
  hint.textContent = `${from} ↔ ${to} 預估單程約 ${r.km} 公里。`;
  calculate();
}

// 顯示距離來源標籤
function setSourceTag(source) {
  currentSource = source;
  const tag = $("dist-tag");
  const map = {
    google:   ["AI 估計公路距離", "tag-google"],
    estimate: ["座標 × 曲折係數估算", "tag-estimate"],
    manual:   ["手動輸入", "tag-manual"]
  };
  tag.textContent = map[source][0];
  tag.className = "tag " + map[source][1];
}

// ===== 四、計算 =====
function calculate() {
  $("error").textContent = "";

  const oneWayKm = parseFloat($("distance").value);
  const daysPerWeek = parseFloat($("days").value);

  if (!(oneWayKm > 0)) {
    $("error").textContent = "請輸入大於 0 的單程距離（公里）。";
    return renderEmpty();
  }
  if (!(daysPerWeek >= 1 && daysPerWeek <= 7)) {
    $("error").textContent = "每週通勤天數請輸入 1～7。";
    return renderEmpty();
  }

  const weeks = DATA.meta.weeks_per_year || 52;
  const f = DATA.emission_factors;
  const treeKg = DATA.tree_absorb.value;

  const dailyKm = oneWayKm * 2; // 來回
  const daily = {
    car:  dailyKm * f.car.factor,
    moto: dailyKm * f.motorcycle.factor,
    bus:  dailyKm * f.bus.factor
  };
  const yearly = {
    car:  daily.car  * daysPerWeek * weeks,
    moto: daily.moto * daysPerWeek * weeks,
    bus:  daily.bus  * daysPerWeek * weeks
  };
  const saveCar  = Math.max(0, yearly.car  - yearly.bus);
  const saveMoto = Math.max(0, yearly.moto - yearly.bus);

  render({
    oneWayKm, dailyKm, daysPerWeek, weeks, daily, yearly,
    saveCar, saveMoto, treeCar: saveCar / treeKg, treeMoto: saveMoto / treeKg
  });
}

// ===== 五、畫面輸出 =====
const fmt = (n, d = 1) =>
  Number(n).toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d });

function render(r) {
  $("summary-line").textContent =
    `單程 ${fmt(r.oneWayKm)} 公里、來回 ${fmt(r.dailyKm)} 公里／天，每週 ${r.daysPerWeek} 天、一年 ${r.weeks} 週。`;

  $("car-day").textContent  = fmt(r.daily.car, 2);
  $("moto-day").textContent = fmt(r.daily.moto, 2);
  $("bus-day").textContent  = fmt(r.daily.bus, 2);
  $("car-year").textContent  = fmt(r.yearly.car);
  $("moto-year").textContent = fmt(r.yearly.moto);
  $("bus-year").textContent  = fmt(r.yearly.bus);

  const max = Math.max(r.yearly.car, r.yearly.moto, r.yearly.bus, 0.0001);
  setBar("car", r.yearly.car, max);
  setBar("moto", r.yearly.moto, max);
  setBar("bus", r.yearly.bus, max);

  $("save-car").textContent  = fmt(r.saveCar);
  $("save-moto").textContent = fmt(r.saveMoto);
  $("tree-car").textContent  = fmt(r.treeCar);
  $("tree-moto").textContent = fmt(r.treeMoto);

  // 樹木表情符號：最多顯示 20 棵
  const count = Math.min(20, Math.round(r.treeCar));
  $("tree-car-emoji").textContent = count > 0 ? "🌳".repeat(count) + (r.treeCar > 20 ? " …" : "") : "🌱";

  // 計算範例（隨輸入即時更新）
  const f = DATA.emission_factors;
  $("worked-example").innerHTML =
    `開車：${fmt(r.oneWayKm)} km × 2 × ${f.car.factor} kg／km ＝ <b>${fmt(r.daily.car, 2)}</b> kg／天<br>` +
    `一年：${fmt(r.daily.car, 2)} × ${r.daysPerWeek} 天 × ${r.weeks} 週 ＝ <b>${fmt(r.yearly.car)}</b> kg CO₂e<br>` +
    `公車一年：${fmt(r.yearly.bus)} kg → 改搭公車減少 <b>${fmt(r.saveCar)}</b> kg`;
}

function setBar(key, value, max) {
  $("bar-" + key).style.width = (value / max) * 100 + "%";
  $("bar-" + key + "-val").textContent = fmt(value) + " kg";
}

function renderEmpty() {
  render({
    oneWayKm: 0, dailyKm: 0, daysPerWeek: 0, weeks: 0,
    daily: { car: 0, moto: 0, bus: 0 }, yearly: { car: 0, moto: 0, bus: 0 },
    saveCar: 0, saveMoto: 0, treeCar: 0, treeMoto: 0
  });
  $("summary-line").textContent = "";
  $("worked-example").textContent = "請先輸入有效的距離與天數。";
}

// 填入「計算方式與係數說明」中固定的內容
function fillExplanation() {
  const f = DATA.emission_factors;
  $("coef-car").textContent  = f.car.factor;
  $("coef-moto").textContent = f.motorcycle.factor;
  $("coef-bus").textContent  = f.bus.factor;
  $("src-car").textContent   = f.car.source || "—";
  $("src-moto").textContent  = f.motorcycle.source || "—";
  $("src-bus").textContent   = f.bus.source || "—";
  $("tree-factor").textContent = DATA.tree_absorb.value;
  $("circuity").textContent = DATA.circuity_factor || 1.3;
}

document.addEventListener("DOMContentLoaded", loadData);
