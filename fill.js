(function () {
  'use strict';

  const FALLBACK_PERIODS = [
    [8 * 60 + 50, 10 * 60 + 20],
    [10 * 60 + 30, 12 * 60 + 0],
    [13 * 60 + 0, 14 * 60 + 30],
    [14 * 60 + 40, 16 * 60 + 10],
    [16 * 60 + 20, 17 * 60 + 50],
    [18 * 60 + 0, 19 * 60 + 30],
  ];

  const TZ_OFFSET_MIN = {
    'Tokyo Standard Time': 540,
    'Asia/Tokyo': 540,
    'JST': 540,
    'Korea Standard Time': 540,
    'Asia/Seoul': 540,
    'KST': 540,
    'UTC': 0,
    'GMT': 0,
  };
  const JST_OFFSET = 540;

  const form = document.forms['selectForm'];
  if (!form) {
    alert('このページに selectForm が見つかりません。調整ツールのページで実行してください。');
    return;
  }

  let PERIODS = null;
  for (const row of form.querySelectorAll('tr')) {
    const ths = row.querySelectorAll('th');
    if (ths.length < 7) continue;
    const candidate = [];
    for (let i = 1; i < ths.length; i++) {
      const t = ths[i].textContent.replace(/\s+/g, '');
      const m = t.match(/(\d{1,2}):(\d{2})[^\d]+(\d{1,2}):(\d{2})/);
      if (!m) break;
      candidate.push([+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
    }
    if (candidate.length >= 6) { PERIODS = candidate.slice(0, 6); break; }
  }
  if (!PERIODS) PERIODS = FALLBACK_PERIODS;

  const dateMap = new Map();
  for (const row of form.querySelectorAll('tr')) {
    const th = row.querySelector('th');
    if (!th) continue;
    const m = th.textContent.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!m) continue;
    const cks = row.querySelectorAll('input[name="ck"]');
    if (cks.length === 6) dateMap.set(`${m[1]}-${m[2]}-${m[3]}`, Array.from(cks));
  }
  if (dateMap.size === 0) {
    alert('日付つきの行が見つかりませんでした。');
    return;
  }

  if (document.getElementById('icsFillOverlay')) {
    document.getElementById('icsFillOverlay').remove();
  }
  const overlay = document.createElement('div');
  overlay.id = 'icsFillOverlay';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.55);' +
    'display:flex;align-items:center;justify-content:center;font-family:sans-serif;';
  overlay.innerHTML =
    '<div style="background:#fff;padding:20px 22px;border-radius:8px;max-width:560px;width:92%;box-sizing:border-box;box-shadow:0 8px 32px rgba(0,0,0,0.3)">' +
    '<div style="font-size:16px;font-weight:bold;margin-bottom:10px">ICSファイルから自動チェック</div>' +
    '<div style="font-size:12px;color:#666;margin-bottom:10px">対象期間: <b>' +
    Array.from(dateMap.keys()).sort()[0] + ' 〜 ' +
    Array.from(dateMap.keys()).sort().slice(-1)[0] + '</b> (' + dateMap.size + '日) / 時限: ' +
    PERIODS.map((p, i) => (i + 1) + '限 ' + fmtMin(p[0]) + '-' + fmtMin(p[1])).join(', ') + '</div>' +
    '<div id="icsDrop" style="border:2px dashed #888;border-radius:6px;padding:36px 12px;text-align:center;color:#333;background:#fafafa;cursor:pointer">' +
    'ここに <b>.ics</b> ファイルをドロップ<br><small style="color:#666">またはクリックして選択</small></div>' +
    '<input type="file" id="icsInput" accept=".ics,text/calendar" style="display:none">' +
    '<div id="icsLog" style="font-size:12px;margin-top:10px;color:#333;max-height:200px;overflow:auto;line-height:1.5"></div>' +
    '<div style="text-align:right;margin-top:12px">' +
    '<button id="icsClear" style="padding:6px 12px;margin-right:6px">チェックをクリア</button>' +
    '<button id="icsClose" style="padding:6px 12px">閉じる</button>' +
    '</div></div>';
  document.body.appendChild(overlay);

  const drop = overlay.querySelector('#icsDrop');
  const input = overlay.querySelector('#icsInput');
  const log = overlay.querySelector('#icsLog');
  overlay.querySelector('#icsClose').onclick = () => overlay.remove();
  overlay.querySelector('#icsClear').onclick = () => {
    for (const cks of dateMap.values()) for (const c of cks) c.checked = false;
    log.innerHTML = '<i>すべてのチェックを外しました。</i>';
  };
  drop.onclick = () => input.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.style.background = '#e8f0ff'; };
  drop.ondragleave = () => { drop.style.background = '#fafafa'; };
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.style.background = '#fafafa';
    if (e.dataTransfer.files.length) loadFile(e.dataTransfer.files[0]);
  };
  input.onchange = () => { if (input.files.length) loadFile(input.files[0]); };

  function loadFile(file) {
    const r = new FileReader();
    r.onload = () => { try { process(r.result, file.name); } catch (e) { log.innerHTML = '<span style="color:#b00">エラー: ' + escapeHtml(e.message) + '</span>'; console.error(e); } };
    r.readAsText(file);
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function fmtMin(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }

  function unfold(text) {
    return text.replace(/\r?\n[ \t]/g, '');
  }

  function parseICS(text) {
    const lines = unfold(text).split(/\r?\n/);
    const events = [];
    let cur = null;
    for (const line of lines) {
      if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
      if (line === 'END:VEVENT') {
        if (cur && cur.dtstart) events.push(cur);
        cur = null;
        continue;
      }
      if (!cur) continue;
      const ci = line.indexOf(':');
      if (ci < 0) continue;
      const head = line.slice(0, ci);
      const val = line.slice(ci + 1);
      const semi = head.indexOf(';');
      const key = semi < 0 ? head : head.slice(0, semi);
      const paramStr = semi < 0 ? '' : head.slice(semi + 1);
      const params = {};
      if (paramStr) {
        for (const p of paramStr.split(';')) {
          const eq = p.indexOf('=');
          if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1);
        }
      }
      if (key === 'DTSTART') cur.dtstart = parseDT(val, params);
      else if (key === 'DTEND') cur.dtend = parseDT(val, params);
      else if (key === 'SUMMARY') cur.summary = val.replace(/\\,/g, ',').replace(/\\n/g, ' ').replace(/\\\\/g, '\\');
      else if (key === 'RRULE') cur.rrule = parseRRule(val);
      else if (key === 'EXDATE') for (const v of val.split(',')) cur.exdates.push(parseDT(v, params));
      else if (key === 'TRANSP') cur.transp = val;
      else if (key === 'STATUS') cur.status = val;
    }
    return events;
  }

  function parseDT(val, params) {
    const isDate = params.VALUE === 'DATE' || /^\d{8}$/.test(val);
    if (isDate) {
      const y = +val.slice(0, 4), mo = +val.slice(4, 6), d = +val.slice(6, 8);
      return { allDay: true, y: y, mo: mo, d: d };
    }
    const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
    if (!m) throw new Error('日時の形式を解釈できません: ' + val);
    const tzid = params.TZID || (m[7] === 'Z' ? 'UTC' : null);
    const offset = tzid == null ? JST_OFFSET : (TZ_OFFSET_MIN[tzid] != null ? TZ_OFFSET_MIN[tzid] : JST_OFFSET);
    return toJST(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], offset);
  }

  function toJST(y, mo, d, h, mi, s, srcOffset) {
    const utcMs = Date.UTC(y, mo - 1, d, h, mi, s) - srcOffset * 60000;
    const jst = new Date(utcMs + JST_OFFSET * 60000);
    return {
      allDay: false,
      y: jst.getUTCFullYear(),
      mo: jst.getUTCMonth() + 1,
      d: jst.getUTCDate(),
      h: jst.getUTCHours(),
      mi: jst.getUTCMinutes(),
      epoch: utcMs,
    };
  }

  function parseRRule(val) {
    const o = {};
    for (const p of val.split(';')) {
      const eq = p.indexOf('=');
      if (eq > 0) o[p.slice(0, eq)] = p.slice(eq + 1);
    }
    return o;
  }

  function dateKey(dt) {
    return dt.y.toString().padStart(4, '0') + '-' + String(dt.mo).padStart(2, '0') + '-' + String(dt.d).padStart(2, '0');
  }

  function addDaysToKey(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d) + n * 86400000);
    return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
  }

  function dowOfKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  const BYDAY_TO_DOW = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  function expandEvent(ev, minKey, maxKey) {
    const startKey = dateKey(ev.dtstart);
    let endKey;
    if (ev.dtend) {
      endKey = dateKey(ev.dtend);
      if (ev.dtstart.allDay && ev.dtend.allDay && endKey > startKey) {
        endKey = addDaysToKey(endKey, -1);
      }
    } else {
      endKey = startKey;
    }
    const instances = [];

    function maybeAdd(occStartKey) {
      const occEndKey = addDaysToKey(occStartKey, daysBetween(startKey, endKey));
      if (occEndKey < minKey || occStartKey > maxKey) return;
      if (ev.exdates && ev.exdates.some((x) => dateKey(x) === occStartKey)) return;
      instances.push({
        startKey: occStartKey,
        endKey: occEndKey,
        startMinutes: ev.dtstart.allDay ? 0 : ev.dtstart.h * 60 + ev.dtstart.mi,
        endMinutes: ev.dtstart.allDay ? 24 * 60 : (ev.dtend ? ev.dtend.h * 60 + ev.dtend.mi : ev.dtstart.h * 60 + ev.dtstart.mi),
        allDay: ev.dtstart.allDay,
        summary: ev.summary || '(無題)',
      });
    }

    if (!ev.rrule) {
      maybeAdd(startKey);
      return instances;
    }

    const r = ev.rrule;
    const freq = r.FREQ;
    const interval = +(r.INTERVAL || 1);
    const count = r.COUNT ? +r.COUNT : Infinity;
    const untilKey = r.UNTIL ? dateKeyFromRaw(r.UNTIL) : null;
    const byday = r.BYDAY ? r.BYDAY.split(',').map((d) => BYDAY_TO_DOW[d.slice(-2)]).filter((x) => x != null) : null;

    let emitted = 0;
    let stopGuard = 0;

    if (freq === 'DAILY') {
      let k = startKey;
      while (emitted < count && stopGuard++ < 2000) {
        if (untilKey && k > untilKey) break;
        if (k > maxKey) break;
        maybeAdd(k);
        emitted++;
        k = addDaysToKey(k, interval);
      }
    } else if (freq === 'WEEKLY') {
      const days = byday || [dowOfKey(startKey)];
      let weekStart = addDaysToKey(startKey, -((dowOfKey(startKey) + 6) % 7));
      while (emitted < count && stopGuard++ < 520) {
        if (weekStart > maxKey) break;
        for (let i = 0; i < 7; i++) {
          const k = addDaysToKey(weekStart, i);
          if (k < startKey) continue;
          if (untilKey && k > untilKey) { emitted = count; break; }
          const dow = dowOfKey(k);
          if (!days.includes(dow)) continue;
          maybeAdd(k);
          emitted++;
          if (emitted >= count) break;
        }
        weekStart = addDaysToKey(weekStart, 7 * interval);
      }
    } else {
      maybeAdd(startKey);
    }
    return instances;
  }

  function dateKeyFromRaw(raw) {
    const m = raw.match(/^(\d{4})(\d{2})(\d{2})/);
    return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
  }

  function daysBetween(a, b) {
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
  }

  function process(text, fileName) {
    const events = parseICS(text);
    const dates = Array.from(dateMap.keys()).sort();
    const minKey = dates[0], maxKey = dates[dates.length - 1];

    for (const cks of dateMap.values()) for (const c of cks) c.checked = false;

    const filteredEvents = events.filter((e) => !(e.status === 'CANCELLED' || e.transp === 'TRANSPARENT'));

    const allInstances = [];
    for (const ev of filteredEvents) {
      for (const inst of expandEvent(ev, minKey, maxKey)) allInstances.push(inst);
    }

    let checkedCount = 0;
    const logLines = [];
    for (const [key, cks] of dateMap.entries()) {
      const inDay = allInstances.filter((i) => i.startKey <= key && i.endKey >= key);
      for (let p = 0; p < 6; p++) {
        const [ps, pe] = PERIODS[p];
        for (const inst of inDay) {
          let s, e;
          if (inst.allDay || inst.startKey !== key || inst.endKey !== key) {
            s = (inst.startKey < key) ? 0 : inst.startMinutes;
            e = (inst.endKey > key) ? 24 * 60 : inst.endMinutes;
          } else {
            s = inst.startMinutes; e = inst.endMinutes;
          }
          if (s < pe && e > ps) {
            cks[p].checked = true;
            checkedCount++;
            logLines.push(key + ' ' + (p + 1) + '限 ← ' + inst.summary);
            break;
          }
        }
      }
    }

    const totalSlots = dateMap.size * 6;
    log.innerHTML =
      '<b>' + escapeHtml(fileName) + '</b>: ' + filteredEvents.length + ' 件中、対象期間に該当する予定で <b>' + checkedCount + '/' + totalSlots + '</b> コマをチェックしました。' +
      (logLines.length ? '<hr style="border:none;border-top:1px solid #eee;margin:8px 0">' + logLines.slice(0, 80).map(escapeHtml).join('<br>') + (logLines.length > 80 ? '<br>… 他 ' + (logLines.length - 80) + ' 件' : '') : '');
  }
})();
