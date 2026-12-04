// Calendar sources: Google Calendar and any number of iCal/ICS subscription
// URLs. Results are cached in chrome.storage.local under `calendarCache` so the
// new tab renders instantly and the service worker can schedule reminders.
//
// Google sign-in: authorization code + PKCE through launchWebAuthFlow. The code
// is exchanged by the Fokus auth Worker (it holds the client secret), which
// returns a refresh token kept in chrome.storage.local (`gcalAuth`). Access
// tokens (~1 h) live in chrome.storage.session (`gcalToken`) and are renewed
// through the Worker without any prompt.

import { get, update } from './store.js';
import { parseIcs } from './ics.js';
import { startOfDay, addDays } from './util.js';
import { AUTH_BASE, GOOGLE_CLIENT_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const API = 'https://www.googleapis.com/calendar/v3';
const DAYS_AHEAD = 7;
const ICS_COLORS = ['#7dd3c0', '#f4a261', '#b39ddb', '#90caf9', '#f48fb1'];

export const googleAvailable = () => !!GOOGLE_CLIENT_ID && !!AUTH_BASE;

const redirectUrl = () => chrome.identity.getRedirectURL();

// ---------- PKCE ----------

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function challengeFor(verifier) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(hash));
}

// ---------- tokens ----------

async function cachedToken() {
  const { gcalToken } = await chrome.storage.session.get('gcalToken');
  return gcalToken && gcalToken.expiresAt > Date.now() + 60_000 ? gcalToken.token : null;
}

async function storeAccess(data) {
  const expiresIn = +data.expires_in || 3600;
  await chrome.storage.session.set({ gcalToken: { token: data.access_token, expiresAt: Date.now() + expiresIn * 1000 } });
  return data.access_token;
}

async function callWorker(path, payload) {
  let res;
  try {
    res = await fetch(AUTH_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fokus-Extension': chrome.runtime.id },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Server login Fokus tidak bisa dihubungi. Coba lagi nanti.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const err = new Error(data.error === 'invalid_grant'
      ? 'Akses Google sudah dicabut atau kedaluwarsa — hubungkan ulang.'
      : `Login Google gagal (${data.error || `HTTP ${res.status}`}).`);
    err.code = data.error;
    throw err;
  }
  return data;
}

/** Interactive Google sign-in. Stores the refresh token and returns an access token. */
async function signIn() {
  const verifier = randomString(48);
  const state = randomString(16);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUrl(),
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent', // always returns a refresh token
    include_granted_scopes: 'true',
    code_challenge: await challengeFor(verifier),
    code_challenge_method: 'S256',
    state,
  });

  const responseUrl = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true });
  const params = new URL(responseUrl).searchParams;
  if (params.get('error')) {
    throw new Error(params.get('error') === 'access_denied' ? 'Akses Google tidak diizinkan.' : `Login Google gagal (${params.get('error')}).`);
  }
  if (params.get('state') !== state || !params.get('code')) throw new Error('Respons login Google tidak valid.');

  const data = await callWorker('/token', { code: params.get('code'), code_verifier: verifier, redirect_uri: redirectUrl() });
  if (!data.refresh_token) throw new Error('Google tidak memberi refresh token. Coba hubungkan ulang.');
  await chrome.storage.local.set({ gcalAuth: { refreshToken: data.refresh_token } });
  return storeAccess(data);
}

async function forgetGoogle() {
  await chrome.storage.session.remove('gcalToken');
  await chrome.storage.local.remove('gcalAuth');
  await update('settings', (s) => { s.calendar.googleConnected = false; });
}

/** Valid access token: cached → refreshed via the Worker → (interactive only) full sign-in. */
async function getToken(interactive) {
  const cached = await cachedToken();
  if (cached) return cached;

  const { gcalAuth } = await chrome.storage.local.get('gcalAuth');
  if (gcalAuth?.refreshToken) {
    try {
      return await storeAccess(await callWorker('/refresh', { refresh_token: gcalAuth.refreshToken }));
    } catch (e) {
      if (e.code !== 'invalid_grant') throw e; // network/server trouble: keep the refresh token
      await forgetGoogle();
      if (!interactive) throw e;
    }
  }
  if (interactive) return signIn();
  // e.g. connected with the old per-user client ID flow: show "Hubungkan Google" again.
  await forgetGoogle();
  throw new Error('Google belum terhubung — klik Hubungkan Google di Pengaturan.');
}

export async function connectGoogle() {
  if (!googleAvailable()) throw new Error('Login Google belum dikonfigurasi di versi ini.');
  await chrome.storage.session.remove('gcalToken');
  await signIn();
  await update('settings', (s) => { s.calendar.googleConnected = true; });
  return refreshCalendar({ interactive: false });
}

export async function disconnectGoogle() {
  const { gcalAuth } = await chrome.storage.local.get('gcalAuth');
  const { gcalToken } = await chrome.storage.session.get('gcalToken');
  // Revoking the refresh token also revokes its access tokens.
  const token = gcalAuth?.refreshToken || gcalToken?.token;
  if (token) {
    fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
    }).catch(() => {});
  }
  await forgetGoogle();
  return refreshCalendar({ interactive: false });
}

/** GET from the Calendar API; on 401 drops the cached token and retries once with a fresh one. */
async function gfetch(path, interactive) {
  for (let attempt = 0; ; attempt++) {
    const token = await getToken(interactive);
    const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401 && attempt === 0) {
      await chrome.storage.session.remove('gcalToken');
      continue;
    }
    if (res.status === 401) throw new Error('Sesi Google kedaluwarsa — hubungkan ulang.');
    if (!res.ok) throw new Error(`Google Calendar: HTTP ${res.status}`);
    return res.json();
  }
}

function googleDate(d) {
  if (d.dateTime) return { date: new Date(d.dateTime), allDay: false };
  const [y, m, day] = d.date.split('-').map(Number);
  return { date: new Date(y, m - 1, day), allDay: true };
}

async function fetchGoogle(from, to, interactive) {
  const list = await gfetch('/users/me/calendarList?minAccessRole=reader', interactive);
  const calendars = (list.items || []).filter((c) => c.selected !== false && !c.hidden);
  const qs = new URLSearchParams({
    timeMin: from.toISOString(),
    timeMax: to.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });
  const perCalendar = await Promise.all(calendars.map(async (cal) => {
    try {
      const data = await gfetch(`/calendars/${encodeURIComponent(cal.id)}/events?${qs}`, false);
      return (data.items || [])
        .filter((e) => e.status !== 'cancelled' && e.start)
        .filter((e) => !(e.attendees || []).some((a) => a.self && a.responseStatus === 'declined'))
        .map((e) => {
          const s = googleDate(e.start);
          const en = googleDate(e.end || e.start);
          return {
            id: `g:${e.id}`,
            title: e.summary || '(Tanpa judul)',
            start: s.date.toISOString(),
            end: en.date.toISOString(),
            allDay: s.allDay,
            location: e.location || '',
            link: e.hangoutLink || e.htmlLink || '',
            calendar: cal.summaryOverride || cal.summary,
            color: cal.backgroundColor || '#90caf9',
          };
        });
    } catch {
      return [];
    }
  }));
  return perCalendar.flat();
}

const icsHttpUrl = (raw) => raw.trim().replace(/^webcal:\/\//i, 'https://');

/** Host patterns the iCal URLs need, e.g. "https://calendar.google.com/*". */
export function icsOrigins(urls) {
  const out = new Set();
  for (const raw of urls) {
    try {
      const u = new URL(icsHttpUrl(raw));
      if (/^https?:$/.test(u.protocol)) out.add(`${u.protocol}//${u.hostname}/*`);
    } catch { /* skip invalid */ }
  }
  return [...out];
}

/** Call synchronously from a click handler: Chrome only prompts during a user gesture. */
export function requestIcsAccess(urls) {
  const origins = icsOrigins(urls);
  if (!origins.length) return Promise.resolve(true);
  return chrome.permissions.request({ origins }).catch(() => false);
}

async function fetchIcs(rawUrl, index, from, to) {
  const url = icsHttpUrl(rawUrl);
  const [origin] = icsOrigins([url]);
  if (origin && !(await chrome.permissions.contains({ origins: [origin] }))) {
    throw new Error(`akses ke ${new URL(url).hostname} belum diizinkan. Buka Pengaturan → Kalender lalu klik Simpan.`);
  }
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('Bukan file iCal yang valid');
  const calName = (/^X-WR-CALNAME:(.*)$/m.exec(text)?.[1] || `Kalender ${index + 1}`).trim();
  return parseIcs(text, from, to).map((e) => ({
    id: `i${index}:${e.uid}:${e.start.getTime()}`,
    title: e.title,
    start: e.start.toISOString(),
    end: e.end.toISOString(),
    allDay: e.allDay,
    location: e.location,
    link: e.url,
    calendar: calName,
    color: ICS_COLORS[index % ICS_COLORS.length],
  }));
}

/** Fetch all sources, store into `calendarCache` and return it. */
export async function refreshCalendar({ interactive = false } = {}) {
  const settings = await get('settings');
  const cal = settings.calendar;
  const from = startOfDay(new Date());
  const to = addDays(from, DAYS_AHEAD);
  const errors = [];
  const jobs = [];

  if (cal.googleConnected && googleAvailable()) {
    jobs.push(fetchGoogle(from, to, interactive)
      .catch((e) => { errors.push(`Google: ${e.message}`); return []; }));
  }
  cal.icsUrls.filter(Boolean).forEach((url, i) => {
    jobs.push(fetchIcs(url, i, from, to)
      .catch((e) => { errors.push(`iCal ${i + 1}: ${e.message}`); return []; }));
  });

  const events = (await Promise.all(jobs)).flat()
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));

  const cache = {
    fetchedAt: Date.now(),
    configured: jobs.length > 0,
    events,
    errors,
  };
  await chrome.storage.local.set({ calendarCache: cache });
  return cache;
}

export async function getCachedCalendar() {
  const { calendarCache } = await chrome.storage.local.get('calendarCache');
  return calendarCache || null;
}
