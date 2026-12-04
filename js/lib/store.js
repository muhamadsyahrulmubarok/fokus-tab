// Single source of truth for persisted data (chrome.storage.local).
// Shared by the new tab page, popup, blocked page and the service worker.

export const DEFAULT_SITES = [
  'facebook.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'youtube.com',
  'reddit.com',
];

export const DEFAULTS = {
  settings: {
    name: '',
    onboarded: false,
    clock24: true,
    showSeconds: false,
    tempUnit: 'celsius',
    background: 'photo', // 'photo' | 'gradient'
    photo: {
      query: 'nature', // Unsplash topic, see PHOTO_TOPICS
    },
    widgets: {
      weather: true,
      agenda: true,
      todo: true,
      quote: true,
      dailyFocus: true,
    },
    location: null, // { name, lat, lon } — null means detect automatically
    calendar: {
      icsUrls: [],
      googleConnected: false,
      notify: true,
      remindBefore: 10, // minutes
    },
    schedule: {
      autoShift: true, // pull later timed todos earlier when one is finished early
      breakStart: '12:00',
      breakEnd: '13:00',
    },
  },
  todos: [],
  importedTodoKeys: [],
  dailyFocus: { date: '', text: '', done: false },
  focus: { active: false, startedAt: null, endsAt: null, sites: DEFAULT_SITES },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function merge(def, val) {
  if (val === undefined) return def;
  if (isObj(def) && isObj(val)) {
    const out = { ...def };
    for (const k of Object.keys(val)) out[k] = merge(def[k], val[k]);
    return out;
  }
  return val;
}

export function withDefaults(key, value) {
  const def = DEFAULTS[key] === undefined ? undefined : structuredClone(DEFAULTS[key]);
  return merge(def, value);
}

export async function get(key) {
  const res = await chrome.storage.local.get(key);
  return withDefaults(key, res[key]);
}

export async function set(key, value) {
  await chrome.storage.local.set({ [key]: value });
  return value;
}

/** Read-modify-write. `fn` may mutate and return nothing, or return a new value. */
export async function update(key, fn) {
  const current = await get(key);
  const result = await fn(current);
  return set(key, result === undefined ? current : result);
}

/** Calls cb(key, newValue) whenever one of `keys` changes in local storage. */
export function watch(keys, cb) {
  const list = Array.isArray(keys) ? keys : [keys];
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of list) {
      if (key in changes) cb(key, withDefaults(key, changes[key].newValue));
    }
  });
}
