# -*- coding: utf-8 -*-
"""push_web_data.py -- ฝั่งโน๊ตบุ๊ค: คัดลอก flood_latest.json (จาก WMB) ลงเว็บ แล้ว commit+push ไฟล์ข้อมูลเว็บใน allowlist
(ชุดเดียวกับที่ Colab push) -- เดิม run_all_laptop.bat push เฉพาะ last_run/latest/ml_features ทำให้ flood_latest.json,
reservoir_inflow.json, water_ledger.json ฯลฯ ที่เครื่องสร้างไม่ขึ้นเว็บ (พบ 2026-11-08)
ใช้: python push_web_data.py [--web D:\\maenaruea-water-web] [--wmb D:\\WMB_Phayao]"""
import argparse, json, os, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "colab_migration"))
import run_extras_colab as rx
ap = argparse.ArgumentParser()
ap.add_argument("--web", default=r"D:\maenaruea-water-web"); ap.add_argument("--wmb", default=r"D:\WMB_Phayao")
a = ap.parse_args()
src = Path(a.wmb) / "09_live" / "output" / "flood_latest.json"
dst = Path(a.web) / "03_website" / "assets" / "data" / "flood_latest.json"
try:
    g = lambda p: json.load(open(p, encoding="utf-8")).get("generated_at", "")
    if src.exists() and (not dst.exists() or g(src) >= g(dst)):
        shutil.copy(src, dst); print("flood_latest.json: copy จาก WMB", g(src))
except Exception as e:
    print("copy flood_latest.json ไม่สำเร็จ:", e)
# 2026-12-22: reservoir_inflow.json ที่ daily_update.py เขียนไว้ ถูก "git checkout --" ใน run_sar_background_job.bat /
# run_monitoring_data_builder.bat ย้อนกลับก่อนถึงขั้น push (กราฟ 5 อ่างค้างที่ 6 ธ.ค.) -> สร้างใหม่จาก CSV ของ WMB ตรงนี้ก่อน push ทันที
try:
    csv_p = Path(a.wmb) / "05_outputs" / "tables" / "reservoir_inflow_daily.csv"
    out_p = Path(a.web) / "03_website" / "assets" / "data" / "reservoir_inflow.json"
    last_csv = csv_p.read_text(encoding="utf-8-sig").strip().splitlines()[-1][:10]
    daily = json.load(open(out_p, encoding="utf-8")).get("daily") if out_p.exists() else None
    if not daily or last_csv > daily[-1]["date"][:10]:
        r = subprocess.run([sys.executable, str(Path(a.wmb) / "06_scripts" / "phase5_outputs" / "gen_reservoir_inflow_json.py")],
                           env={**os.environ, "WMB_ROOT": a.wmb, "PYTHONIOENCODING": "utf-8"}, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=120)
        print("reservoir_inflow.json:", "สร้างใหม่ถึง " + last_csv if r.returncode == 0 else "สร้างไม่สำเร็จ " + (r.stderr or "")[-300:])
except Exception as e:
    print("สร้าง reservoir_inflow.json ไม่สำเร็จ:", e)
ok = rx.push_repo(a.web, rx.WEB_PREFIXES, "master", None, f"Auto-update: web data {rx._now():%Y-%m-%d %H:%M} (laptop)")
sys.exit(0 if ok else 1)
