// Daily background photo from Unsplash, served through the Fokus server
// (AUTH_BASE/photo) so the Unsplash Access Key isn't shipped in the extension.
// The image is cached as a data URL so every new tab paints it instantly and offline.

import { todayKey } from './util.js';
import { AUTH_BASE } from './config.js';

// Must match PHOTO_TOPICS in the server (fokus-auth/src/index.js).
export const PHOTO_TOPICS = [
  ['nature', 'Alam'],
  ['mountains', 'Pegunungan'],
  ['ocean beach', 'Pantai & laut'],
  ['forest', 'Hutan'],
  ['night sky stars', 'Langit malam'],
  ['waterfall', 'Air terjun'],
];

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

const topicOf = (photo) => (PHOTO_TOPICS.some(([v]) => v === photo?.query) ? photo.query : 'nature');

/** Identifies the configured source; a cache with another key is stale. */
export function photoKey(photo) {
  return `unsplash:${topicOf(photo)}`;
}

function screenSize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return {
    w: Math.min(2560, Math.round(screen.width * dpr)),
    h: Math.min(1600, Math.round(screen.height * dpr)),
  };
}

async function fromServer(photo, currentId) {
  const qs = new URLSearchParams({ topic: topicOf(photo) });
  if (currentId) qs.set('not', currentId);
  let res;
  try {
    res = await fetch(`${AUTH_BASE}/photo?${qs}`, {
      cache: 'no-store',
      // Chrome omits Origin on these GETs, so the server needs to be told who we are.
      headers: { 'X-Fokus-Extension': chrome.runtime.id },
    });
  } catch {
    throw new Error('Server foto Fokus tidak bisa dihubungi');
  }
  const p = await res.json().catch(() => ({}));
  if (!res.ok || !p.raw) {
    if (p.error === 'unsplash_rate_limited') throw new Error('Batas foto Unsplash habis, coba lagi nanti');
    if (p.error === 'forbidden_origin') throw new Error(`Server menolak ekstensi ini (ID ${chrome.runtime.id} belum terdaftar)`);
    throw new Error(`Foto latar gagal dimuat (${p.error || `HTTP ${res.status}`})`);
  }
  const { w, h } = screenSize();
  return {
    id: p.id,
    url: `${p.raw}&w=${w}&h=${h}&fit=crop&q=80&fm=jpg`,
    title: p.title || '',
    author: p.author || 'Unsplash',
    link: p.authorLink,
    sourceLink: p.sourceLink,
  };
}

export async function getCachedBackground() {
  const { bgCache } = await chrome.storage.local.get('bgCache');
  return bgCache || null;
}

/** Returns today's photo for `photo` settings, downloading when needed (or when `fresh`). */
export async function loadBackground(photo, { fresh = false } = {}) {
  const key = photoKey(photo);
  const today = todayKey();
  const cached = await getCachedBackground();
  if (!fresh && cached?.date === today && cached.key === key && cached.dataUrl) return cached;

  const meta = await fromServer(photo, cached?.id);
  let res;
  try {
    res = await fetch(meta.url);
  } catch {
    throw new Error('Gambar dari images.unsplash.com tidak bisa diunduh');
  }
  if (!res.ok) throw new Error(`Gambar Unsplash gagal diunduh (HTTP ${res.status})`);
  const dataUrl = await blobToDataUrl(await res.blob());

  const entry = {
    date: today, key, id: meta.id, dataUrl, sourceUrl: meta.url,
    title: meta.title, author: meta.author, link: meta.link, sourceLink: meta.sourceLink,
  };
  await chrome.storage.local.set({ bgCache: entry });
  return entry;
}
