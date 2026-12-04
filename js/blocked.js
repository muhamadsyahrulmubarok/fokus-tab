import { get, watch } from './lib/store.js';
import { $, el, formatDuration, todayKey } from './lib/util.js';
import { hydrateIcons } from './lib/icons.js';
import { isBlocked, stopFocus } from './lib/focus.js';

hydrateIcons(document);

const target = location.hash.slice(1);
let host = '';
try { host = new URL(target).hostname.replace(/^www\./, ''); } catch { /* unknown target */ }

let focus = await get('focus');

const { bgCache } = await chrome.storage.local.get('bgCache');
if (bgCache?.dataUrl) $('#bg').style.backgroundImage = `url("${bgCache.dataUrl}")`;

const daily = await get('dailyFocus');
if (daily.date === todayKey() && daily.text && !daily.done) {
  $('#goal').hidden = false;
  $('#goalText').textContent = daily.text;
}

const isSafeTarget = () => /^https?:\/\//i.test(target);

function render() {
  const timer = $('#timer');
  const stillBlocked = focus.active && (!isSafeTarget() || isBlocked(target, focus.sites));

  if (stillBlocked) {
    $('#title').textContent = 'Tetap fokus.';
    $('#lead').replaceChildren(host ? el('strong', { text: host }) : 'Situs ini', ' diblokir selama sesi fokus.');
    const left = focus.endsAt ? focus.endsAt - Date.now() : null;
    timer.hidden = left === null;
    if (left !== null) timer.textContent = formatDuration(left);
    $('#continue').hidden = true;
    $('#stop').hidden = false;
  } else {
    $('#title').textContent = focus.active ? 'Situs ini tidak lagi diblokir.' : 'Sesi fokus selesai.';
    $('#lead').textContent = 'Kerja bagus. Kamu boleh lanjut sekarang.';
    timer.hidden = true;
    $('#continue').hidden = !isSafeTarget();
    $('#stop').hidden = true;
  }
}

$('#newTab').addEventListener('click', () => {
  location.href = chrome.runtime.getURL('newtab.html');
});

$('#continue').addEventListener('click', () => {
  if (isSafeTarget()) location.href = target;
});

$('#stop').addEventListener('click', async () => {
  if (!confirm('Akhiri sesi fokus sekarang? Semua situs akan dibuka kembali.')) return;
  await stopFocus();
  await rulesCleared();
  if (isSafeTarget()) location.href = target;
});

// The service worker removes the blocking rules asynchronously; wait for it
// so navigating back doesn't bounce straight to this page again.
async function rulesCleared(timeoutMs = 2000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!(await chrome.declarativeNetRequest.getDynamicRules()).length) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}

watch('focus', (_, value) => { focus = value; render(); });
setInterval(render, 1000);
render();
