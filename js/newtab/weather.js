import { $, el, formatTime, shortDay } from '../lib/util.js';
import { icon, setIcon, weatherIcon } from '../lib/icons.js';
import { describe, getWeather, resolveLocation } from '../lib/weather.js';

export function initWeather(app) {
  const chipIcon = $('#weatherIcon');
  const chipTemp = $('#weatherTemp');
  const chipLoc = $('#weatherLoc');
  const detail = $('#weatherDetail');
  let updatedAt = null;

  function renderError(message) {
    chipTemp.textContent = '--°';
    chipLoc.textContent = 'Cuaca tidak tersedia';
    detail.replaceChildren(el('div', { class: 'empty', style: 'padding:22px 18px' },
      el('strong', { text: 'Cuaca tidak bisa dimuat' }),
      message,
      el('div', {},
        el('button', { class: 'btn', text: 'Coba lagi', on: { click: () => load(true) } }),
        ' ',
        el('button', { class: 'btn', text: 'Atur lokasi', on: { click: () => app.openSettings('weather') } }))));
  }

  function render(data) {
    const c = data.current;
    const now = describe(c.code);
    setIcon(chipIcon, weatherIcon(now.icon, c.isDay), 26);
    chipTemp.textContent = `${c.temp}°`;
    chipLoc.textContent = data.location;
    chipLoc.parentElement.title = `${now.label} · ${data.location}`;

    const days = data.daily.map((d) => {
      const [y, m, day] = d.date.split('-').map(Number);
      const info = describe(d.code);
      return el('div', { class: 'wx-day', title: info.label },
        el('span', { class: 'wx-day__name', text: shortDay(new Date(y, m - 1, day)) }),
        icon(weatherIcon(info.icon, true), 22),
        el('span', { class: 'wx-day__range' }, `${d.max}° `, el('span', { text: `${d.min}°` })),
        el('span', { class: 'wx-day__rain', text: d.rain ? `${d.rain}%` : '' }));
    });

    detail.replaceChildren(
      el('div', { class: 'wx-now' },
        icon(weatherIcon(now.icon, c.isDay), 48),
        el('div', {},
          el('div', { class: 'wx-now__temp', text: `${c.temp}${data.unit}` })),
        el('div', {},
          el('div', { class: 'wx-now__desc', text: now.label }),
          el('div', { class: 'wx-now__loc' }, icon('pin', 13), data.location))),
      el('div', { class: 'wx-stats' },
        el('span', {}, `Terasa ${c.feels}°`),
        el('span', {}, icon('drop', 14), `${c.humidity}%`),
        el('span', {}, icon('wind', 14), `${c.wind} km/j`)),
      el('div', { class: 'wx-days' }, days),
      el('div', { class: 'wx-foot' },
        el('span', { text: updatedAt ? `Diperbarui ${formatTime(updatedAt, app.settings.clock24)} · Open-Meteo` : 'Open-Meteo' }),
        el('button', { class: 'text-btn', text: 'Ubah lokasi', on: { click: () => app.openSettings('weather') } })));
  }

  async function load(force = false) {
    if (!app.settings.widgets.weather) return;
    try {
      const loc = await resolveLocation(app.settings);
      const data = await getWeather(loc, app.settings.tempUnit, { force });
      updatedAt = new Date();
      render(data);
    } catch (e) {
      renderError(e?.message || 'Periksa koneksi internet.');
    }
  }

  load();
  setInterval(load, 30 * 60_000);

  const key = (s) => JSON.stringify([s.location, s.tempUnit, s.widgets.weather]);
  app.onSettings((s, prev) => {
    if (key(s) !== key(prev)) load(true);
    else if (s.clock24 !== prev.clock24) load();
  });
}
