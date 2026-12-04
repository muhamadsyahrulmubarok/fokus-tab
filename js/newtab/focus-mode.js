import { get, update, watch } from '../lib/store.js';
import { $, el, formatDuration } from '../lib/util.js';
import { icon, setIcon } from '../lib/icons.js';
import { FOCUS_DURATIONS, normalizeDomain, requestSiteAccess, startFocus, stopFocus } from '../lib/focus.js';

const RING_R = 68;
const RING_C = 2 * Math.PI * RING_R;

/** Editable list of blocked domains. */
export function sitesEditor(focus) {
  const hint = el('p', { class: 'hint', text: 'Subdomain ikut diblokir (mis. m.facebook.com).' });
  const input = el('input', { class: 'field', placeholder: 'tambah situs, mis. netflix.com', 'aria-label': 'Situs baru' });

  const remove = (domain) => update('focus', (f) => ({ ...f, sites: f.sites.filter((d) => d !== domain) }));

  const form = el('form', {
    class: 'site-form',
    on: {
      submit: async (e) => {
        e.preventDefault();
        const domain = normalizeDomain(input.value);
        if (!domain) {
          hint.textContent = 'Alamat situs tidak valid. Contoh: netflix.com';
          hint.classList.add('is-error');
          return;
        }
        if (focus.sites.includes(domain)) {
          hint.textContent = `${domain} sudah ada di daftar.`;
          hint.classList.add('is-error');
          return;
        }
        if (focus.active) requestSiteAccess([domain]); // otherwise asked when the session starts
        input.value = '';
        await update('focus', (f) => ({ ...f, sites: [...f.sites, domain] }));
      },
    },
  }, input, el('button', { class: 'btn', type: 'submit', text: 'Tambah' }));

  return el('div', {},
    el('span', { class: 'section-label', text: `Situs yang diblokir (${focus.sites.length})` }),
    el('div', { class: 'sites' },
      focus.sites.length
        ? focus.sites.map((d) => el('span', { class: 'site' }, d,
          el('button', { type: 'button', title: `Hapus ${d}`, 'aria-label': `Hapus ${d}`, on: { click: () => remove(d) } }, icon('x', 12))))
        : el('span', { class: 'muted', text: 'Belum ada situs.' })),
    form,
    hint);
}

export async function initFocusMode() {
  const btn = $('#focusBtn');
  const btnIcon = $('#focusBtnIcon');
  const btnLabel = $('#focusBtnLabel');
  const body = $('#focusBody');

  let focus = await get('focus');
  let selected = 25;
  let timeEl = null;
  let barEl = null;

  function remaining() {
    return focus.endsAt ? Math.max(0, focus.endsAt - Date.now()) : null;
  }

  function renderButton() {
    btn.classList.toggle('is-active', focus.active);
    setIcon(btnIcon, focus.active ? 'shield-on' : 'shield');
    const r = remaining();
    btnLabel.textContent = focus.active
      ? (r !== null ? `Fokus · ${formatDuration(r)}` : 'Fokus aktif')
      : 'Mode Fokus';
  }

  function tick() {
    renderButton();
    const r = remaining();
    if (!focus.active || r === null) return;
    if (timeEl) timeEl.textContent = formatDuration(r);
    if (barEl && focus.startedAt) {
      const total = focus.endsAt - focus.startedAt;
      barEl.style.strokeDashoffset = String(RING_C * (1 - r / total));
    }
  }

  function renderPanel() {
    timeEl = null;
    barEl = null;
    let top;

    if (focus.active) {
      const r = remaining();
      if (r !== null) {
        timeEl = el('div', { class: 'focus-state__time', text: formatDuration(r) });
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 150 150');
        for (const cls of ['track', 'bar']) {
          const c = document.createElementNS(ns, 'circle');
          c.setAttribute('cx', '75');
          c.setAttribute('cy', '75');
          c.setAttribute('r', String(RING_R));
          c.setAttribute('class', cls);
          svg.append(c);
        }
        barEl = svg.lastChild;
        barEl.style.strokeDasharray = String(RING_C);
        top = el('div', { class: 'focus-ring' }, svg, timeEl);
      } else {
        top = el('div', { class: 'focus-state__time', text: 'Aktif' });
      }

      body.replaceChildren(
        el('div', { class: 'focus-state' },
          top,
          el('p', { class: 'muted', style: 'margin:6px 0 0', text: r !== null ? 'Situs pengganggu diblokir sampai waktu habis.' : 'Situs pengganggu diblokir sampai kamu mematikannya.' })),
        el('button', {
          class: 'btn btn--danger',
          style: 'width:100%',
          text: 'Akhiri sesi fokus',
          on: { click: () => stopFocus() },
        }),
        sitesEditor(focus));
      tick();
      return;
    }

    body.replaceChildren(
      el('p', { class: 'muted', style: 'margin:0 0 10px', text: 'Blokir media sosial dan situs pengganggu selama kamu bekerja.' }),
      el('span', { class: 'section-label', style: 'margin-top:0', text: 'Durasi' }),
      el('div', { class: 'duration-grid' },
        FOCUS_DURATIONS.map((d) => el('button', {
          type: 'button',
          text: d.label,
          'aria-pressed': String(selected === d.minutes),
          on: { click: () => { selected = d.minutes; renderPanel(); } },
        }))),
      el('button', {
        class: 'btn btn--primary',
        style: 'width:100%',
        on: { click: () => { startFocus(selected); requestSiteAccess(focus.sites); } },
      }, icon('shield-on', 18), 'Mulai fokus'),
      sitesEditor(focus));
  }

  watch('focus', (_, value) => {
    focus = value;
    renderButton();
    renderPanel();
  });

  setInterval(tick, 1000);
  renderButton();
  renderPanel();
}
