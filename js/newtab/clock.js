import { $, el, pad } from '../lib/util.js';

function partOfDay(h) {
  if (h >= 4 && h < 11) return 'pagi';
  if (h >= 11 && h < 15) return 'siang';
  if (h >= 15 && h < 18) return 'sore';
  return 'malam';
}

export function initClock(app) {
  const clock = $('#clock');
  const greeting = $('#greeting');
  let last = '';

  function tick() {
    const now = new Date();
    const s = app.settings;
    const h = now.getHours();
    let text = s.clock24 ? `${pad(h)}:${pad(now.getMinutes())}` : `${h % 12 || 12}:${pad(now.getMinutes())}`;
    if (s.showSeconds) text += `:${pad(now.getSeconds())}`;
    const suffix = s.clock24 ? '' : (h < 12 ? 'AM' : 'PM');

    if (text + suffix !== last) {
      last = text + suffix;
      clock.replaceChildren(text, suffix ? el('small', { text: suffix }) : '');
      clock.setAttribute('datetime', now.toISOString());
      const name = s.name.trim();
      greeting.textContent = `Selamat ${partOfDay(h)}${name ? `, ${name}` : ''}.`;
    }
  }

  tick();
  // Align to the start of the next second, then tick every second.
  setTimeout(() => { tick(); setInterval(tick, 1000); }, 1000 - (Date.now() % 1000));
  app.onSettings(() => { last = ''; tick(); });
}
