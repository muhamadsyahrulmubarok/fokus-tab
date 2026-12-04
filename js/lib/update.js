// Fokus App is installed with "Load unpacked" from fokus.bytara.web.id, so the
// browser never updates it. This checks the website's version.json and keeps
// `updateInfo` in storage when a newer version is out.

import { AUTH_BASE } from './config.js';

export const INSTALL_PAGE = `${AUTH_BASE}/pasang#update`;

/** True when dotted version `a` is newer than `b` ("1.10.0" > "1.9.3"). */
export function isNewer(a, b) {
  const pa = String(a || '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * Fetches version.json. Returns { version, url, isNew } where isNew is true
 * only the first time this version is seen (so it's announced once), or null
 * when up to date or the check failed.
 */
export async function checkForUpdate() {
  let info;
  try {
    const res = await fetch(`${AUTH_BASE}/version.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    info = await res.json();
  } catch {
    return null;
  }

  const current = chrome.runtime.getManifest().version;
  if (!isNewer(info?.version, current)) {
    await chrome.storage.local.remove('updateInfo');
    return null;
  }

  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  const isNew = updateInfo?.version !== info.version;
  await chrome.storage.local.set({ updateInfo: { version: info.version, url: INSTALL_PAGE } });
  return { version: info.version, url: INSTALL_PAGE, isNew };
}
