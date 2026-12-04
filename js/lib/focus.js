import { update } from './store.js';

/** Turns "https://www.Instagram.com/explore" into "instagram.com". Returns null if invalid. */
export function normalizeDomain(input) {
  let s = String(input || '').trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, '').replace(/^www\./, '');
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(s) ? s : null;
}

export function hostMatches(host, domain) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  return h === domain || h.endsWith('.' + domain);
}

export function isBlocked(url, sites) {
  try {
    const { hostname, protocol } = new URL(url);
    if (!/^https?:$/.test(protocol)) return false;
    return sites.some((d) => hostMatches(hostname, d));
  } catch {
    return false;
  }
}

/** Host pattern for a blocked domain; `*.d` also matches `d` itself. */
export const sitePattern = (domain) => `*://*.${domain}/*`;

/**
 * Asks for access to the blocked sites so they can be redirected to the
 * friendly "Tetap fokus" page; without it they are still blocked, just with
 * the browser's own error page. Must be called synchronously from a click or
 * submit handler (Chrome only shows the prompt during a user gesture).
 */
export function requestSiteAccess(sites) {
  if (!sites?.length || !chrome.permissions?.request) return Promise.resolve(false);
  return chrome.permissions.request({ origins: sites.map(sitePattern) }).catch(() => false);
}

/** minutes = null → stays on until turned off manually. */
export function startFocus(minutes) {
  const now = Date.now();
  return update('focus', (f) => ({
    ...f,
    active: true,
    startedAt: now,
    endsAt: minutes ? now + minutes * 60_000 : null,
  }));
}

export function stopFocus() {
  return update('focus', (f) => ({ ...f, active: false, startedAt: null, endsAt: null }));
}

export const FOCUS_DURATIONS = [
  { label: '25 mnt', minutes: 25 },
  { label: '50 mnt', minutes: 50 },
  { label: '90 mnt', minutes: 90 },
  { label: 'Sampai dimatikan', minutes: null },
];
