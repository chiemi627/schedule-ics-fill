// Simulate the bookmarklet logic against sample.ics for the visible schedule dates.
const fs = require('fs');

// Fake out the DOM: build a synthetic dateMap and form-like object.
const VISIBLE_DATES = [
  '2026-05-25', '2026-05-26', '2026-05-27', '2026-05-28', '2026-05-29',
  '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05',
];

const dateMap = new Map();
for (const d of VISIBLE_DATES) {
  const cks = Array.from({ length: 6 }, () => ({ checked: false }));
  dateMap.set(d, cks);
}

// Inline the relevant portions of fill.js (skip DOM/overlay code).
const src = fs.readFileSync('fill.js', 'utf8');

// Extract the core helpers + process by eval-ing them in a controlled scope.
// Easiest: redefine the needed helpers here (mirror of fill.js).
const PERIODS = [
  [8*60+50, 10*60+20], [10*60+30, 12*60+0], [13*60+0, 14*60+30],
  [14*60+40, 16*60+10], [16*60+20, 17*60+50], [18*60+0, 19*60+30],
];
const TZ_OFFSET_MIN = {
  'Tokyo Standard Time': 540, 'Asia/Tokyo': 540, 'JST': 540,
  'Korea Standard Time': 540, 'Asia/Seoul': 540, 'KST': 540,
  'UTC': 0, 'GMT': 0,
};
const JST_OFFSET = 540;

function unfold(text) { return text.replace(/\r?\n[ \t]/g, ''); }
function parseICS(text) {
  const lines = unfold(text).split(/\r?\n/);
  const events = []; let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur && cur.dtstart) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const ci = line.indexOf(':'); if (ci<0) continue;
    const head = line.slice(0, ci), val = line.slice(ci+1);
    const semi = head.indexOf(';');
    const key = semi<0?head:head.slice(0,semi);
    const paramStr = semi<0?'':head.slice(semi+1);
    const params = {};
    if (paramStr) for (const p of paramStr.split(';')) { const eq=p.indexOf('='); if (eq>0) params[p.slice(0,eq).toUpperCase()]=p.slice(eq+1); }
    if (key==='DTSTART') cur.dtstart = parseDT(val, params);
    else if (key==='DTEND') cur.dtend = parseDT(val, params);
    else if (key==='SUMMARY') cur.summary = val.replace(/\\,/g,',').replace(/\\n/g,' ').replace(/\\\\/g,'\\');
    else if (key==='RRULE') cur.rrule = parseRRule(val);
    else if (key==='EXDATE') for (const v of val.split(',')) cur.exdates.push(parseDT(v, params));
    else if (key==='TRANSP') cur.transp = val;
    else if (key==='STATUS') cur.status = val;
  }
  return events;
}
function parseDT(val, params) {
  const isDate = params.VALUE === 'DATE' || /^\d{8}$/.test(val);
  if (isDate) { return {allDay:true, y:+val.slice(0,4), mo:+val.slice(4,6), d:+val.slice(6,8)}; }
  const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) throw new Error('bad dt: '+val);
  const tzid = params.TZID || (m[7]==='Z'?'UTC':null);
  const offset = tzid==null ? JST_OFFSET : (TZ_OFFSET_MIN[tzid]!=null?TZ_OFFSET_MIN[tzid]:JST_OFFSET);
  return toJST(+m[1],+m[2],+m[3],+m[4],+m[5],+m[6],offset);
}
function toJST(y,mo,d,h,mi,s,srcOffset) {
  const utcMs = Date.UTC(y,mo-1,d,h,mi,s) - srcOffset*60000;
  const j = new Date(utcMs + JST_OFFSET*60000);
  return {allDay:false, y:j.getUTCFullYear(), mo:j.getUTCMonth()+1, d:j.getUTCDate(), h:j.getUTCHours(), mi:j.getUTCMinutes(), epoch:utcMs};
}
function parseRRule(val) { const o={}; for (const p of val.split(';')) { const eq=p.indexOf('='); if (eq>0) o[p.slice(0,eq)]=p.slice(eq+1); } return o; }
function dateKey(dt) { return dt.y.toString().padStart(4,'0')+'-'+String(dt.mo).padStart(2,'0')+'-'+String(dt.d).padStart(2,'0'); }
function addDaysToKey(key,n) { const [y,m,d]=key.split('-').map(Number); const t=new Date(Date.UTC(y,m-1,d)+n*86400000); return t.getUTCFullYear()+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0'); }
function dowOfKey(key) { const [y,m,d]=key.split('-').map(Number); return new Date(Date.UTC(y,m-1,d)).getUTCDay(); }
function daysBetween(a,b) { const [ay,am,ad]=a.split('-').map(Number); const [by,bm,bd]=b.split('-').map(Number); return Math.round((Date.UTC(by,bm-1,bd)-Date.UTC(ay,am-1,ad))/86400000); }
const BYDAY_TO_DOW = { SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6 };

function expandEvent(ev, minKey, maxKey) {
  const startKey = dateKey(ev.dtstart);
  let endKey;
  if (ev.dtend) {
    endKey = dateKey(ev.dtend);
    if (ev.dtstart.allDay && ev.dtend.allDay && endKey > startKey) endKey = addDaysToKey(endKey, -1);
  } else endKey = startKey;
  const instances = [];
  function maybeAdd(occStartKey) {
    const occEndKey = addDaysToKey(occStartKey, daysBetween(startKey, endKey));
    if (occEndKey < minKey || occStartKey > maxKey) return;
    if (ev.exdates && ev.exdates.some(x => dateKey(x) === occStartKey)) return;
    instances.push({
      startKey: occStartKey, endKey: occEndKey,
      startMinutes: ev.dtstart.allDay ? 0 : ev.dtstart.h*60+ev.dtstart.mi,
      endMinutes: ev.dtstart.allDay ? 24*60 : (ev.dtend ? ev.dtend.h*60+ev.dtend.mi : ev.dtstart.h*60+ev.dtstart.mi),
      allDay: ev.dtstart.allDay, summary: ev.summary || '(無題)',
    });
  }
  if (!ev.rrule) { maybeAdd(startKey); return instances; }
  const r = ev.rrule;
  const freq = r.FREQ, interval = +(r.INTERVAL||1), count = r.COUNT?+r.COUNT:Infinity;
  const untilKey = r.UNTIL ? (r.UNTIL.match(/^(\d{4})(\d{2})(\d{2})/) ? r.UNTIL.slice(0,4)+'-'+r.UNTIL.slice(4,6)+'-'+r.UNTIL.slice(6,8) : null) : null;
  const byday = r.BYDAY ? r.BYDAY.split(',').map(d=>BYDAY_TO_DOW[d.slice(-2)]).filter(x=>x!=null) : null;
  let emitted = 0, stopGuard = 0;
  if (freq==='DAILY') {
    let k = startKey;
    while (emitted < count && stopGuard++ < 2000) {
      if (untilKey && k > untilKey) break;
      if (k > maxKey) break;
      maybeAdd(k); emitted++; k = addDaysToKey(k, interval);
    }
  } else if (freq==='WEEKLY') {
    const days = byday || [dowOfKey(startKey)];
    let weekStart = addDaysToKey(startKey, -((dowOfKey(startKey)+6)%7));
    while (emitted < count && stopGuard++ < 520) {
      if (weekStart > maxKey) break;
      for (let i=0;i<7;i++) {
        const k = addDaysToKey(weekStart, i);
        if (k < startKey) continue;
        if (untilKey && k > untilKey) { emitted=count; break; }
        if (!days.includes(dowOfKey(k))) continue;
        maybeAdd(k); emitted++;
        if (emitted >= count) break;
      }
      weekStart = addDaysToKey(weekStart, 7*interval);
    }
  } else maybeAdd(startKey);
  return instances;
}

const text = fs.readFileSync('sample.ics','utf8');
const events = parseICS(text);
console.log('Parsed events:', events.length);

const dates = Array.from(dateMap.keys()).sort();
const minKey = dates[0], maxKey = dates[dates.length-1];
const filtered = events.filter(e => !(e.status==='CANCELLED' || e.transp==='TRANSPARENT'));
console.log('After filter:', filtered.length);

const allInstances = [];
for (const ev of filtered) for (const inst of expandEvent(ev, minKey, maxKey)) allInstances.push(inst);
console.log('Instances in window:', allInstances.length);
for (const i of allInstances) console.log(' ', i.startKey, i.startMinutes+'~'+i.endMinutes, i.summary);

let checked = 0;
for (const [key, cks] of dateMap.entries()) {
  const inDay = allInstances.filter(i => i.startKey<=key && i.endKey>=key);
  for (let p=0;p<6;p++) {
    const [ps,pe] = PERIODS[p];
    for (const inst of inDay) {
      let s, e;
      if (inst.allDay || inst.startKey !== key || inst.endKey !== key) {
        s = (inst.startKey<key)?0:inst.startMinutes;
        e = (inst.endKey>key)?24*60:inst.endMinutes;
      } else { s = inst.startMinutes; e = inst.endMinutes; }
      if (s<pe && e>ps) {
        cks[p].checked = true; checked++;
        console.log(' CHECK', key, (p+1)+'限', '←', inst.summary);
        break;
      }
    }
  }
}
console.log('TOTAL CHECKED:', checked);
