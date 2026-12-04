// Minimal iCalendar (.ics) parser: VEVENT with DTSTART/DTEND/DURATION, TZID,
// all-day dates, EXDATE, RECURRENCE-ID overrides and common RRULEs
// (DAILY/WEEKLY/MONTHLY/YEARLY with INTERVAL, COUNT, UNTIL, weekly BYDAY).

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX_ITERATIONS = 3000;

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function unescapeText(v) {
  return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
}

function parseLine(line) {
  // NAME;PARAM=VAL;PARAM="a:b":value — find the first colon outside quotes.
  let inQuote = false;
  let idx = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ':' && !inQuote) { idx = i; break; }
  }
  if (idx === -1) return null;
  const head = line.slice(0, idx);
  const value = line.slice(idx + 1);
  const [name, ...rawParams] = head.split(';');
  const params = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

function tzOffsetMs(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - utcMs;
}

/** Returns { date: Date, allDay: boolean } */
export function parseDateValue(value, params = {}) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss, z] = m;
  if (hh === undefined || params.VALUE === 'DATE') {
    return { date: new Date(+y, +mo - 1, +d), allDay: true };
  }
  const fields = [+y, +mo - 1, +d, +hh, +mi, +(ss || 0)];
  if (z) return { date: new Date(Date.UTC(...fields)), allDay: false };
  if (params.TZID) {
    try {
      const guess = Date.UTC(...fields);
      let ts = guess - tzOffsetMs(guess, params.TZID);
      ts = guess - tzOffsetMs(ts, params.TZID);
      return { date: new Date(ts), allDay: false };
    } catch {
      // Unknown TZID (e.g. Windows zone names) — fall back to local time.
    }
  }
  return { date: new Date(...fields), allDay: false };
}

function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return 0;
  const [, sign, w, d, h, mi, s] = m;
  const ms = ((+w || 0) * 7 * 86400 + (+d || 0) * 86400 + (+h || 0) * 3600 + (+mi || 0) * 60 + (+s || 0)) * 1000;
  return sign === '-' ? -ms : ms;
}

function parseRule(v) {
  const rule = {};
  for (const part of v.split(';')) {
    const [k, val] = part.split('=');
    if (k && val) rule[k.toUpperCase()] = val;
  }
  return rule;
}

// End is exclusive; zero-length events count if they start inside the window.
function overlaps(startMs, endMs, from, to) {
  return startMs <= to.getTime() && (endMs > from.getTime() || startMs >= from.getTime());
}

function shift(base, freq, n) {
  const d = new Date(base);
  if (freq === 'DAILY') d.setDate(d.getDate() + n);
  else if (freq === 'WEEKLY') d.setDate(d.getDate() + n * 7);
  else if (freq === 'MONTHLY') d.setMonth(d.getMonth() + n);
  else if (freq === 'YEARLY') d.setFullYear(d.getFullYear() + n);
  return d;
}

function expand(ev, from, to) {
  const out = [];
  const rule = ev.rrule;
  const freq = rule.FREQ;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return out;

  const duration = ev.end - ev.start;
  const interval = Math.max(1, +rule.INTERVAL || 1);
  const count = rule.COUNT ? +rule.COUNT : Infinity;
  const until = rule.UNTIL ? parseDateValue(rule.UNTIL)?.date : null;
  let emitted = 0;

  // Returns false once the series is exhausted.
  const emit = (start) => {
    if (start < ev.start) return true;
    if (until && start > until) return false;
    if (emitted >= count) return false;
    if (start > to) return false;
    emitted++;
    const key = start.getTime();
    if (!ev.exdates.has(key) && !ev.overrides.has(key) && overlaps(key, key + duration, from, to)) {
      out.push({ ...ev, start, end: new Date(key + duration) });
    }
    return true;
  };

  const byDay = freq === 'WEEKLY' && rule.BYDAY
    ? rule.BYDAY.split(',').map((d) => WEEKDAYS.indexOf(d.slice(-2))).filter((d) => d >= 0).sort()
    : null;

  // Jump close to `from` for long-running series (impossible with COUNT,
  // which has to be counted from the first occurrence).
  let first = 0;
  if (!rule.COUNT && from > ev.start) {
    const unitDays = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }[freq];
    first = Math.max(0, Math.floor((from - ev.start) / 86_400_000 / unitDays / interval) - 2);
  }

  for (let i = first; i < first + MAX_ITERATIONS; i++) {
    if (byDay) {
      const weekStart = new Date(ev.start);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay() + i * 7 * interval);
      for (const wd of byDay) {
        const occ = new Date(weekStart);
        occ.setDate(occ.getDate() + wd);
        if (!emit(occ)) return out;
      }
    } else {
      const occ = shift(ev.start, freq, i * interval);
      // Skip invalid dates like Feb 31 (setMonth overflow).
      if ((freq === 'MONTHLY' || freq === 'YEARLY') && occ.getDate() !== ev.start.getDate()) continue;
      if (!emit(occ)) return out;
    }
  }
  return out;
}

/**
 * Parse ICS text and return event instances overlapping [from, to].
 * Each event: { uid, title, start: Date, end: Date, allDay, location, url }
 */
export function parseIcs(text, from, to) {
  const lines = unfold(text).split('\n');
  const raw = [];
  let cur = null;
  let depth = 0; // ignore nested components such as VALARM

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: new Set() }; depth = 0; continue; }
    if (!cur) continue;
    if (line.startsWith('BEGIN:')) { depth++; continue; }
    if (line.startsWith('END:') && depth > 0) { depth--; continue; }
    if (line === 'END:VEVENT') { raw.push(cur); cur = null; continue; }
    if (depth > 0) continue;

    const p = parseLine(line);
    if (!p) continue;
    switch (p.name) {
      case 'UID': cur.uid = p.value; break;
      case 'SUMMARY': cur.title = unescapeText(p.value); break;
      case 'LOCATION': cur.location = unescapeText(p.value); break;
      case 'URL': cur.url = p.value; break;
      case 'STATUS': cur.status = p.value.toUpperCase(); break;
      case 'DTSTART': {
        const d = parseDateValue(p.value, p.params);
        if (d) { cur.start = d.date; cur.allDay = d.allDay; }
        break;
      }
      case 'DTEND': { const d = parseDateValue(p.value, p.params); if (d) cur.end = d.date; break; }
      case 'DURATION': cur.duration = parseDuration(p.value); break;
      case 'RRULE': cur.rrule = parseRule(p.value); break;
      case 'EXDATE':
        for (const v of p.value.split(',')) {
          const d = parseDateValue(v, p.params);
          if (d) cur.exdates.add(d.date.getTime());
        }
        break;
      case 'RECURRENCE-ID': {
        const d = parseDateValue(p.value, p.params);
        if (d) cur.recurrenceId = d.date.getTime();
        break;
      }
    }
  }

  // Map UID -> set of overridden instance start times.
  const overrides = new Map();
  for (const ev of raw) {
    if (ev.uid && ev.recurrenceId !== undefined) {
      if (!overrides.has(ev.uid)) overrides.set(ev.uid, new Set());
      overrides.get(ev.uid).add(ev.recurrenceId);
    }
  }

  const result = [];
  for (const ev of raw) {
    if (!ev.start || ev.status === 'CANCELLED') continue;
    if (!ev.end) {
      ev.end = ev.duration
        ? new Date(ev.start.getTime() + ev.duration)
        : ev.allDay
          ? new Date(ev.start.getFullYear(), ev.start.getMonth(), ev.start.getDate() + 1)
          : new Date(ev.start);
    }
    ev.title = ev.title || '(Tanpa judul)';
    ev.overrides = (ev.recurrenceId === undefined && overrides.get(ev.uid)) || new Set();

    const instances = ev.rrule && ev.recurrenceId === undefined
      ? expand(ev, from, to)
      : (overlaps(ev.start.getTime(), ev.end.getTime(), from, to) ? [ev] : []);

    for (const inst of instances) {
      result.push({
        uid: ev.uid || '',
        title: inst.title,
        start: inst.start,
        end: inst.end,
        allDay: !!ev.allDay,
        location: ev.location || '',
        url: ev.url || '',
      });
    }
  }
  return result;
}
