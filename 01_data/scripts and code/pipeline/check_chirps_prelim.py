# -*- coding: utf-8 -*-
"""ทดสอบ/เติมแคช CHIRPS v3 prelim ผ่าน HTTPS (โหลดสูงสุด 5 ไฟล์ล่าสุดที่ยังไม่มี ~60 MB)  ใช้: python check_chirps_prelim.py"""
import sys
from datetime import date, timedelta
sys.stdout.reconfigure(encoding="utf-8")
import chirps_feature as c

t = date.today()
df = c._fetch_chirps_prelim_from_https(t - timedelta(days=25), t + timedelta(days=1), max_files=5)
print(df.to_string(index=False) if len(df) else "ไม่ได้ข้อมูลเลย -- ดูข้อความ WARNING ด้านบน")
