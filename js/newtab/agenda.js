import { watch } from '../lib/store.js';
import { $, el, dayLabel, formatTime, startOfDay, todayKey } from '../lib/util.js';
import { getCachedCalendar, refreshCalendar, googleAvailable } from '../lib/calendar.js';

const STALE_MS = 10 * 60_000;

export const isCalendarConfigured = (s) =>
  (s.calendar.googleConnected && googleAvailable()) || s.calendar.icsUrls.length > 0;

export async function initAgenda(app) {
  const summary = $('#agendaSummary');
  const listEl = $('#agendaList');
  const foot = $('#agendaFoot');
  const refreshBtn = $('#agendaRefresh');
  let cache = await getCachedCalendar();
  let loading = false;

  const events = () => (cache?.events || []).map((e) => ({ ...e, start: new Date(e.start), end: new Date(e.end) }));

  function renderSummary(list) {
    const now = new Date();
    const h24 = app.settings.clock24;
    const today = list.filter((e) => !e.allDay && e.end > now && e.start.toDateString() === now.toDateString());
    const current = today.find((e) => e.start <= now);
    const next = today.find((e) => e.start > now);
    if (current) summary.textContent = `Sekarang · ${current.title}`;
    else if (next) summary.textContent = `${formatTime(next.start, h24)} · ${next.title}`;
    else summary.textContent = 'Agenda';
  }

  function render() {
    const configured = isCalendarConfigured(app.settings);
    refreshBtn.hidden = !configured;
    if (!configured) {
      summary.textContent = 'Agenda';
      foot.textContent = '';
      listEl.replaceChildren(el('div', { class: 'empty' },
        el('strong', { text: 'Belum ada kalender' }),
        'Hubungkan Google Calendar atau tempel URL iCal untuk melihat jadwalmu di sini.',
        el('div', {}, el('button', {
          class: 'btn btn--primary',
          text: 'Hubungkan kalender',
          on: { click: () => app.openSettings('calendar') },
        }))));
      return;
    }

    const now = new Date();
    const todayStart = startOfDay(now);
    const list = events().filter((e) => e.end > todayStart);
    renderSummary(list);

    const groups = new Map();
    for (const e of list) {
      const day = e.start < todayStart ? todayStart : startOfDay(e.start);
      const key = todayKey(day);
      if (!groups.has(key)) groups.set(key, { day, items: [] });
      groups.get(key).items.push(e);
    }

    if (!groups.size) {
      listEl.replaceChildren(el('div', { class: 'empty' },
        el('strong', { text: 'Jadwal kosong' }),
        'Tidak ada acara dalam 7 hari ke depan.'));
    } else {
      listEl.replaceChildren(...[...groups.values()].map(({ day, items }) =>
        el('div', { class: 'agenda-day' },
          el('h3', { text: dayLabel(day) }),
          items
            .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start))
            .map((e) => {
              const past = !e.allDay && e.end <= now;
              const live = !e.allDay && e.start <= now && e.end > now;
              const meta = [e.calendar, e.location].filter(Boolean).join(' · ');
              const attrs = {
                class: `event${past ? ' is-past' : ''}${live ? ' is-now' : ''}`,
                style: `--dot:${e.color || '#90caf9'}`,
              };
              const body = [
                el('span', { class: 'event__time', text: e.allDay ? 'Sehari' : formatTime(e.start, app.settings.clock24) }),
                el('div', {},
                  el('div', { class: 'event__title', text: e.title }),
                  meta ? el('div', { class: 'event__meta', text: meta }) : null),
              ];
              return /^https?:/.test(e.link || '')
                ? el('a', { ...attrs, href: e.link, target: '_blank', rel: 'noopener' }, body)
                : el('div', attrs, body);
            }))));
    }

    if (cache?.errors?.length) foot.textContent = cache.errors.join(' · ');
    else if (cache?.fetchedAt) foot.textContent = `Diperbarui ${formatTime(new Date(cache.fetchedAt), app.settings.clock24)}`;
    else foot.textContent = loading ? 'Memuat…' : '';
  }

  async function refresh() {
    if (loading || !isCalendarConfigured(app.settings)) return;
    loading = true;
    refreshBtn.disabled = true;
    refreshBtn.style.opacity = '0.4';
    try {
      cache = await refreshCalendar({ interactive: false });
    } catch (e) {
      foot.textContent = e.message;
    } finally {
      loading = false;
      refreshBtn.disabled = false;
      refreshBtn.style.opacity = '';
      render();
    }
  }

  refreshBtn.addEventListener('click', refresh);
  watch('calendarCache', (_, value) => { cache = value; render(); });
  setInterval(render, 60_000);

  const calKey = (s) => JSON.stringify([s.calendar.icsUrls, s.calendar.googleConnected]);
  app.onSettings((s, prev) => {
    if (calKey(s) !== calKey(prev)) refresh();
    else render();
  });

  render();
  if (isCalendarConfigured(app.settings) && (!cache || Date.now() - cache.fetchedAt > STALE_MS)) refresh();
}
