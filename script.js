/**
 * script.js — 苗栗綠行通：低碳通勤計算器 計算與圖表邏輯
 * ------------------------------------------------------------
 * 流程：
 *   1. 讀取 routes_data.json（由 data_prep.py 產生）
 *   2. 依使用者輸入（起訖鄉鎮 或 手動距離）取得「單程距離」
 *   3. 計算 單日 / 一年 碳排放量 並比較 開車、機車、公車
 *   4. 顯示改搭公車可減少的碳排放量與「相當於種幾棵樹」
 *
 * 公式：
 *   單日排放(kg)   = 單程距離(km) × 2(來回) × 排放係數(kg CO2e/人公里)
 *   一年排放(kg)   = 單日排放 × 每週通勤天數 × 52 週
 *   一年減碳量(kg) = 原交通工具一年排放 − 公車一年排放
 *   等同種樹(棵)   = 一年減碳量 ÷ 每棵樹一年吸碳量(kg)
 */

// ============================================================
// 備援資料：萬一 fetch 讀不到 routes_data.json（例如直接雙擊開啟檔案），
// 仍可使用。請與 data_prep.py 內的數值保持一致。
// ============================================================
const FALLBACK_DATA = {
  meta: { weeks_per_year: 52 },
  towns: ["苗栗市", "公館鄉", "大湖鄉", "頭份市", "竹南鎮", "苑裡鎮"],
  emission_factors: {
    car:        { name: "自行開車", factor: 0.173 }, // TODO: 核對官方數值
    motorcycle: { name: "騎機車",   factor: 0.095 }, // TODO: 核對官方數值
    bus:        { name: "搭公車",   factor: 0.078 }  // TODO: 核對官方數值
  },
  tree_absorb: { value: 10.0 },                      // TODO: 核對官方數值
  routes: [
    { from: "苗栗市", to: "公館鄉", distance_km: 8 },
    { from: "苗栗市", to: "大湖鄉", distance_km: 30 },
    { from: "苗栗市", to: "頭份市", distance_km: 20 },
    { from: "苗栗市", to: "竹南鎮", distance_km: 22 },
    { from: "苗栗市", to: "苑裡鎮", distance_km: 28 },
    { from: "公館鄉", to: "大湖鄉", distance_km: 25 },
    { from: "公館鄉", to: "頭份市", distance_km: 25 },
    { from: "公館鄉", to: "竹南鎮", distance_km: 27 },
    { from: "公館鄉", to: "苑裡鎮", distance_km: 33 },
    { from: "大湖鄉", to: "頭份市", distance_km: 48 },
    { from: "大湖鄉", to: "竹南鎮", distance_km: 50 },
    { from: "大湖鄉", to: "苑裡鎮", distance_km: 55 },
    { from: "頭份市", to: "竹南鎮", distance_km: 6 },
    { from: "頭份市", to: "苑裡鎮", distance_km: 35 },
    { from: "竹南鎮", to: "苑裡鎮", distance_km: 30 }
  ]
};

// 全域資料（載入後填入）
let DATA = null;

// 簡化取得 DOM 元素
const $ = (id) => document.getElementById(id);

// ============================================================
// 一、載入資料
// ============================================================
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

// ============================================================
// 二、初始化介面（下拉選單、事件監聽）
// ============================================================
function initUI() {
  // 填入鄉鎮下拉選單
  const fromSel = $("from");
  const toSel = $("to");
  DATA.towns.forEach((t) => {
    fromSel.add(new Option(t, t));
    toSel.add(new Option(t, t));
  });
  // 預設：苗栗市 → 公館鄉
  fromSel.value = DATA.towns[0];
  toSel.value = DATA.towns[1];

  // 輸入方式切換
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener("change", () => {
      const isTown = getInputMode() === "town";
      $("panel-town").classList.toggle("hidden", !isTown);
      $("panel-manual").classList.toggle("hidden", isTown);
      calculate();
    })
  );

  // 任何輸入變動即時重算
  ["from", "to", "distance", "days"].forEach((id) => {
    $(id).addEventListener("input", calculate);
    $(id).addEventListener("change", calculate);
  });

  calculate();
}

// 目前選擇的輸入方式："town" 或 "manual"
function getInputMode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

// ============================================================
// 三、查詢兩鄉鎮距離（雙向皆可）
// ============================================================
function lookupDistance(a, b) {
  if (a === b) return 0;
  const hit = DATA.routes.find(
    (r) => (r.from === a && r.to === b) || (r.from === b && r.to === a)
  );
  return hit ? hit.distance_km : null;
}

// ============================================================
// 四、主計算函式
// ============================================================
function calculate() {
  const errEl = $("error");
  errEl.textContent = "";

  // ---- 1. 取得單程距離 ----
  let oneWayKm = 0;
  if (getInputMode() === "town") {
    const from = $("from").value;
    const to = $("to").value;
    if (from === to) {
      errEl.textContent = "起點與終點相同，請選擇不同鄉鎮。";
      return renderEmpty();
    }
    const d = lookupDistance(from, to);
    if (d === null) {
      errEl.textContent = "查無此路線距離，請改用「手動輸入距離」。";
      return renderEmpty();
    }
    oneWayKm = d;
    $("town-hint").textContent = `${from} ↔ ${to} 單程約 ${d} 公里（概略估計值）。`;
  } else {
    oneWayKm = parseFloat($("distance").value);
  }

  // ---- 2. 取得每週通勤天數 ----
  const daysPerWeek = parseFloat($("days").value);

  // ---- 3. 驗證輸入 ----
  if (!(oneWayKm > 0)) {
    errEl.textContent = "請輸入大於 0 的單程距離。";
    return renderEmpty();
  }
  if (!(daysPerWeek >= 1 && daysPerWeek <= 7)) {
    errEl.textContent = "每週通勤天數請輸入 1～7。";
    return renderEmpty();
  }

  // ---- 4. 計算 ----
  const weeks = DATA.meta.weeks_per_year || 52;
  const f = DATA.emission_factors;
  const treeKg = DATA.tree_absorb.value;

  const dailyKm = oneWayKm * 2; // 來回
  const daily = {
    car:   dailyKm * f.car.factor,
    moto:  dailyKm * f.motorcycle.factor,
    bus:   dailyKm * f.bus.factor
  };
  const yearly = {
    car:   daily.car  * daysPerWeek * weeks,
    moto:  daily.moto * daysPerWeek * weeks,
    bus:   daily.bus  * daysPerWeek * weeks
  };

  // 改搭公車可減少的量（不會出現負值）
  const saveCar  = Math.max(0, yearly.car  - yearly.bus);
  const saveMoto = Math.max(0, yearly.moto - yearly.bus);

  // 換算成樹
  const treeCar  = saveCar  / treeKg;
  const treeMoto = saveMoto / treeKg;

  render({ oneWayKm, dailyKm, daysPerWeek, weeks, daily, yearly, saveCar, saveMoto, treeCar, treeMoto });
}

// ============================================================
// 五、把結果畫到畫面上
// ============================================================
const fmt = (n, d = 1) =>
  Number(n).toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d });

function render(r) {
  $("summary-line").textContent =
    `單程 ${fmt(r.oneWayKm)} 公里、來回 ${fmt(r.dailyKm)} 公里／天，` +
    `每週 ${r.daysPerWeek} 天、一年 ${r.weeks} 週。`;

  // 單日 / 一年
  $("car-day").textContent  = fmt(r.daily.car, 2);
  $("moto-day").textContent = fmt(r.daily.moto, 2);
  $("bus-day").textContent  = fmt(r.daily.bus, 2);
  $("car-year").textContent  = fmt(r.yearly.car);
  $("moto-year").textContent = fmt(r.yearly.moto);
  $("bus-year").textContent  = fmt(r.yearly.bus);

  // 長條圖（以三者最大值為 100%）
  const max = Math.max(r.yearly.car, r.yearly.moto, r.yearly.bus, 0.0001);
  setBar("car",  r.yearly.car,  max);
  setBar("moto", r.yearly.moto, max);
  setBar("bus",  r.yearly.bus,  max);

  // 減碳亮點
  $("save-car").textContent  = fmt(r.saveCar);
  $("save-moto").textContent = fmt(r.saveMoto);
  $("tree-car").textContent  = fmt(r.treeCar);
  $("tree-moto").textContent = fmt(r.treeMoto);

  // 樹木表情符號：最多顯示 20 棵，避免版面爆掉
  const count = Math.min(20, Math.round(r.treeCar));
  $("tree-car-emoji").textContent = count > 0 ? "🌳".repeat(count) + (r.treeCar > 20 ? " …" : "") : "🌱";
}

function setBar(key, value, max) {
  $("bar-" + key).style.width = (value / max) * 100 + "%";
  $("bar-" + key + "-val").textContent = fmt(value) + " kg";
}

// 輸入不合法時，把數字歸零
function renderEmpty() {
  render({
    oneWayKm: 0, dailyKm: 0, daysPerWeek: 0, weeks: 0,
    daily:  { car: 0, moto: 0, bus: 0 },
    yearly: { car: 0, moto: 0, bus: 0 },
    saveCar: 0, saveMoto: 0, treeCar: 0, treeMoto: 0
  });
  $("summary-line").textContent = "";
}

// ============================================================
// 啟動
// ============================================================
document.addEventListener("DOMContentLoaded", loadData);
