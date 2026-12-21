/* supabase-monitoring.js — ดึงข้อมูลโทรมาตรอ่างเก็บน้ำจาก Supabase (RPC get_monitoring_snapshot)
   รูปแบบผลลัพธ์เหมือน assets/data/monitoring.json ทุกฟิลด์ (drop-in)
   ใช้: SBMon.load().then(function (j) { ... j.stations ... j.__source === 'supabase' | 'json' })
   - ลอง Supabase ก่อน (timeout 8 วินาที) ถ้าล้มเหลว/ข้อมูลเก่าเกิน MAX_AGE_H ชั่วโมง/ไม่มีสถานี -> ถอยไปใช้ monitoring.json
   - คีย์ด้านล่างเป็น publishable key (เปิดเผยในเบราว์เซอร์ได้) อ่านได้เฉพาะ RPC นี้ ตารางดิบปิดด้วย RLS
   - ห้ามใส่ลิงก์ API สสน. (มีรหัสผ่าน) หรือ service_role key ในไฟล์นี้ */
(function (root) {
  'use strict';
  var URL_ = 'https://khfixycxjwxcpayiwxap.supabase.co';
  var KEY_ = 'sb_publishable_1Iju7_QORaqhtYE4HryrGQ_KzYGx_1i';
  var JSON_URL = 'assets/data/monitoring.json';
  var MAX_AGE_H = 3;      // ข้อมูลเก่ากว่านี้ถือว่าไม่สด -> fallback
  var TIMEOUT_MS = 8000;

  function withTimeout(p, ms) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }

  function ageHours(updated) {            // updated = เวลาไทยแบบไม่มีโซน เช่น 2026-12-21T10:20:00
    if (!updated) return Infinity;
    var t = Date.parse(updated + '+07:00');
    return isNaN(t) ? Infinity : (Date.now() - t) / 36e5;
  }

  function fromSupabase(levelDays, rainDays) {
    var body = JSON.stringify({ p_level_days: levelDays || 14, p_rain_days: rainDays || 60 });
    return withTimeout(fetch(URL_ + '/rest/v1/rpc/get_monitoring_snapshot', {
      method: 'POST',
      headers: { 'apikey': KEY_, 'Content-Type': 'application/json' },
      body: body, cache: 'no-store'
    }), TIMEOUT_MS).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || !j.stations || !j.stations.length) throw new Error('no stations');
      if (ageHours(j.meta && j.meta.updated) > MAX_AGE_H) throw new Error('stale');
      j.__source = 'supabase';
      return j;
    });
  }

  function fromJson(url) {
    return fetch(url || JSON_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) { j.__source = 'json'; return j; });
  }

  function load(opts) {
    opts = opts || {};
    return fromSupabase(opts.levelDays, opts.rainDays).catch(function (e) {
      if (root.console) console.warn('[SBMon] ใช้ monitoring.json แทน Supabase:', e && e.message);
      return fromJson(opts.jsonUrl);
    });
  }

  root.SBMon = { load: load, fromSupabase: fromSupabase, fromJson: fromJson, ageHours: ageHours };
})(window);
