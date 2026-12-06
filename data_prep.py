# -*- coding: utf-8 -*-
"""
data_prep.py — 苗栗綠行通：低碳通勤計算器 資料前處理程式
------------------------------------------------------------
功能：
  1. 建立苗栗縣主要鄉鎮之間的「預設單程通勤距離表」
  2. 內建各交通工具的碳排放係數（kg CO2e / 人公里）
  3. 匯出成 routes_data.json，供 index.html / script.js 讀取

使用方式：
    python data_prep.py
執行後會在同資料夾產生 routes_data.json

注意：
  - 距離為「概略公路距離（公里）」估計值，請用地圖服務或 TDX 路網資料核對後修改。
  - 碳排放係數為「預設參考值」，請填入官方最新公布數值與出處。
"""

import json
from itertools import combinations

# ============================================================
# 一、碳排放係數（單位：kg CO2e / 人公里，即「每延人公里」）
# ============================================================
# TODO：請至環境部／交通部查詢官方最新數值後覆蓋，並把出處填進 "source"。
EMISSION_FACTORS = {
    "car": {
        "name": "自行開車（小客車）",
        "factor": 0.173,   # TODO: 請核對官方數值
        "source": "TODO：請填入官方出處（例：環境部 OO 年度 OO 係數表，網址／頁碼）",
    },
    "motorcycle": {
        "name": "騎機車",
        "factor": 0.095,   # TODO: 請核對官方數值
        "source": "TODO：請填入官方出處",
    },
    "bus": {
        "name": "搭公車",
        "factor": 0.078,   # TODO: 請核對官方數值
        "source": "TODO：請填入官方出處",
    },
}

# ============================================================
# 二、「一棵樹一年大約吸收多少 kg CO2」
# ============================================================
# TODO：請改成有出處的數值（例如林業相關機關公布資料）。
TREE_ABSORB_KG_PER_YEAR = {
    "value": 10.0,
    "source": "TODO：請填入官方出處",
}

# 一年以幾週計算（依專案需求固定為 52 週）
WEEKS_PER_YEAR = 52

# ============================================================
# 三、鄉鎮清單與兩兩之間的預設單程距離（公里）
# ============================================================
TOWNS = ["苗栗市", "公館鄉", "大湖鄉", "頭份市", "竹南鎮", "苑裡鎮"]

# 只需填一個方向，程式會自動產生雙向。
# ⚠️ 以下為概略估計值，請自行核對修正！
DISTANCES_KM = {
    ("苗栗市", "公館鄉"): 8,
    ("苗栗市", "大湖鄉"): 30,
    ("苗栗市", "頭份市"): 20,
    ("苗栗市", "竹南鎮"): 22,
    ("苗栗市", "苑裡鎮"): 28,
    ("公館鄉", "大湖鄉"): 25,
    ("公館鄉", "頭份市"): 25,
    ("公館鄉", "竹南鎮"): 27,
    ("公館鄉", "苑裡鎮"): 33,
    ("大湖鄉", "頭份市"): 48,
    ("大湖鄉", "竹南鎮"): 50,
    ("大湖鄉", "苑裡鎮"): 55,
    ("頭份市", "竹南鎮"): 6,
    ("頭份市", "苑裡鎮"): 35,
    ("竹南鎮", "苑裡鎮"): 30,
}


def build_routes():
    """把距離字典轉成清單，並檢查是否每一組鄉鎮都有資料。"""
    routes = []
    for a, b in combinations(TOWNS, 2):
        # 兩個方向的 key 都試試看
        km = DISTANCES_KM.get((a, b)) or DISTANCES_KM.get((b, a))
        if km is None:
            raise ValueError(f"缺少距離資料：{a} ↔ {b}")
        routes.append({"from": a, "to": b, "distance_km": km})
    return routes


def main():
    data = {
        "meta": {
            "project": "苗栗綠行通：低碳通勤計算器",
            "note": "距離為概略估計值；碳排放係數為預設參考值，請以官方公布為準。",
            "weeks_per_year": WEEKS_PER_YEAR,
        },
        "towns": TOWNS,
        "emission_factors": EMISSION_FACTORS,
        "tree_absorb": TREE_ABSORB_KG_PER_YEAR,
        "routes": build_routes(),
    }

    # ensure_ascii=False 讓中文直接以可讀形式寫入
    with open("routes_data.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"✅ 已輸出 routes_data.json（{len(data['routes'])} 組路線）")


if __name__ == "__main__":
    main()
