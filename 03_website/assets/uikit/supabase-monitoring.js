/* supabase-monitoring.js — ดึงข้อมูลโทรมาตรอ่างเก็บน้ำจาก Supabase (RPC get_monitoring_snapshot)
   รูปแบบผลลัพธ์เหมือน assets/data/monitoring.json ทุกฟิลด์ (drop-in)

   ใช้ 2 แบบ:
   1) เรียกตรง:  SBMon.load().then(function (j) { ... j.__source === 'supabase' | 'json' })
   2) อัตโนมัติ (ค่าเริ่มต้น): ไฟล์นี้ดักการ fetch('…/assets/data/monitoring.json') ของทุกหน้า/ทุก kit แล้วตอบด้วยข้อมูลจาก Supabase
      จึงไม่ต้องแก้โค้ดแต่ละหน้า — ใส่ <script src="assets/uikit/supabase-monitoring.js"> ไว้ต้น <head> ก่อนสคริปต์อื่น

   ความปลอดภัยของการแสดงผล:
   - ลอง Supabase ก่อน (timeout 8 วินาที) ถ้าล้มเหลว / ไม่มีสถานี / ข้อมูลเก่าเกิน MAX_AGE_H ชั่วโมง -> ถอยไปใช้ monitoring.json
   - ปิดการดักชั่วคราวได้โดยเติม ?sb=0 ท้าย URL หน้า (หรือตั้ง window.SBMON_DISABLE = true ก่อนโหลดไฟล์นี้)
   - ผลลัพธ์ถูกแชร์ในหน้าเดียวกัน 60 วินาที (ไม่ยิง RPC ซ้ำจากหลาย kit)
   - คีย์ด้านล่างเป็น publishable key (เปิดเผยในเบราว์เซอร์ได้) อ่านได้เฉพาะ RPC นี้ ตารางดิบปิดด้วย RLS
   - ห้ามใส่ลิงก์ API สสน. (มีรหัสผ่าน) หรือ service_role key ในไฟล์นี้ */
(function (root) {
  'use strict';
  var URL_ = 'https://khfixycxjwxcpayiwxap.supabase.co';
  var KEY_ = 'sb_publishable_1Iju7_QORaqhtYE4HryrGQ_KzYGx_1i';
  var JSON_URL = 'assets/data/monitoring.json';
  var MAX_AGE_H = 3;      // ข้อมูลเก่ากว่านี้ถือว่าไม่สด -> fallback
  var TIMEOUT_MS = 8000;
  var SHARE_MS = 60000;
  var RETRIES = 2, RETRY_WAIT_MS = 700;

  var CADENCE = [
    { source: 'สถานีโทรมาตร (อากาศ/ระดับน้ำ)', frequency: 'ทุก 10 นาที',
      note: 'ดึงจาก API สสน. เก็บลงฐานข้อมูล Supabase อัตโนมัติ (pg_cron) แล้วหน้าเว็บอ่านตรง' },
    { source: 'Sentinel-1 SAR', frequency: 'ทุก ~7–10 วัน', note: 'ตาม revisit cycle ของดาวเทียม' },
    { source: 'MODIS ET', frequency: 'ทุก ~2 สัปดาห์', note: 'ต้องมี gap-filling สำหรับช่วงที่ latency ค้าง' }
  ];

  var origFetch =root.fetch ? root.fetch.bind(root) : null;   // เก็บ fetch เดิมไว้ใช้เองเสมอ (กันวนซ้ำกับตัวดัก)

  function withTimeout(p, ms) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }

  function ageHours(updated) {            // updated = เวลาไทยแบบไม่มีโซน เช่น 2026-12-21T10:20:00
    if (!updated) return Infinity;
    var t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(updated) ? updated : updated + '+07:00');
    return isNaN(t) ? Infinity : (Date.now() - t) / 36e5;
  }

  function callOnce(levelDays, rainDays) {
    var body = JSON.stringify({ p_level_days: levelDays || 14, p_rain_days: rainDays || 60 });
    return withTimeout(origFetch(URL_ + '/rest/v1/rpc/get_monitoring_snapshot', {
      method: 'POST',
      headers: { 'apikey': KEY_, 'Content-Type': 'application/json' },
      body: body, cache: 'no-store'
    }), TIMEOUT_MS).then(function (r) {
      if (!r.ok) { var e = new Error('HTTP ' + r.status); e.retry = r.status >= 500; throw e; }
      return r.json();
    }).then(function (j) {
      if (!j || !j.stations || !j.stations.length) throw new Error('no stations');
      if (ageHours(j.meta && j.meta.updated) > MAX_AGE_H) throw new Error('stale');
      if (!j.cadence_table) j.cadence_table = CADENCE;   // ตารางความถี่ข้อมูล (คงที่) ที่ monitoring.html แสดง
      j.__source = 'supabase';
      return j;
    });
  }

  /* 2027-01-02: ครั้งแรกหลังฐานข้อมูลว่างนาน ต้องอ่านจากดิสก์ จึงอาจเกินเพดาน 3 วินาทีของ Supabase (HTTP 500)
     ครั้งถัดไปข้อมูลอยู่ในหน่วยความจำแล้ว (~0.6 วินาที) -> ลองใหม่ก่อน ค่อยถอยไปใช้ monitoring.json */
  function fromSupabase(levelDays, rainDays) {
    var left = RETRIES;
    function attempt() {
      return callOnce(levelDays, rainDays).catch(function (e) {
        if (left-- <= 0 || !(e && (e.retry || e instanceof TypeError))) throw e;   // TypeError = เครือข่ายสะดุด ; timeout/stale ไม่ลองซ้ำ
        return new Promise(function (res) { setTimeout(res, RETRY_WAIT_MS); }).then(attempt);
      });
    }
    return attempt();
  }

  function fromJson(url) {
    return origFetch(url || JSON_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) { j.__source = 'json'; return j; });
  }

  var memo = null, memoAt = 0;
  function load(opts) {
    opts = opts || {};
    if (!opts.levelDays && !opts.rainDays && !opts.jsonUrl && memo && Date.now() - memoAt < SHARE_MS) return memo;
    var p = fromSupabase(opts.levelDays, opts.rainDays).catch(function (e) {
      if (root.console) console.warn('[SBMon] ใช้ monitoring.json แทน Supabase:', e && e.message);
      return fromJson(opts.jsonUrl);
    });
    if (!opts.levelDays && !opts.rainDays && !opts.jsonUrl) { memo = p; memoAt = Date.now(); p.catch(function () { memo = null; }); }
    return p;
  }

  root.SBMon = { load: load, fromSupabase: fromSupabase, fromJson: fromJson, ageHours: ageHours };

  /* ---- ตัวดัก fetch('…/assets/data/monitoring.json') ---- */
  var disabled = root.SBMON_DISABLE === true || /[?&]sb=0(&|$)/.test((root.location && root.location.search) || '');
  if (!disabled && origFetch) {
    root.fetch = function (input, init) {
      try {
        var u = typeof input === 'string' ? input : (input && input.url) || '';
        var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        if (method === 'GET' && /(^|\/)assets\/data\/monitoring\.json(\?|#|$)/.test(u)) {
          return load().then(function (j) {
            return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
          }).catch(function () { return origFetch(input, init); });
        }
      } catch (e) { /* ตกลงไปใช้ fetch เดิม */ }
      return origFetch(input, init);
    };
  }
})(window);
