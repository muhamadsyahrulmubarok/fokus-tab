import { get } from '../lib/store.js';
import { $, el } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { searchCity } from '../lib/weather.js';
import { PHOTO_TOPICS } from '../lib/background-image.js';
import { connectGoogle, disconnectGoogle, googleAvailable, refreshCalendar, requestIcsAccess } from '../lib/calendar.js';

export function initSettings(app) {
  const modal = $('#settingsModal');
  const body = $('#settingsBody');
  let lastFocus = null;

  const save = (fn) => app.saveSettings(fn);

  // ---------- small control builders ----------

  function switchRow(label, value, onChange) {
    const sw = el('button', {
      class: 'switch',
      role: 'switch',
      type: 'button',
      'aria-checked': String(value),
      'aria-label': label,
      on: {
        click: () => {
          const next = sw.getAttribute('aria-checked') !== 'true';
          sw.setAttribute('aria-checked', String(next));
          onChange(next);
        },
      },
    });
    return el('div', { class: 'set-row' }, el('span', { text: label }), sw);
  }

  function segRow(label, options, value, onChange) {
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': label });
    for (const [val, text] of options) {
      seg.append(el('button', {
        type: 'button',
        text,
        'aria-pressed': String(val === value),
        on: {
          click: (e) => {
            seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
            e.currentTarget.setAttribute('aria-pressed', 'true');
            onChange(val);
          },
        },
      }));
    }
    return el('div', { class: 'set-row' }, el('span', { text: label }), seg);
  }

  function group(id, title, ...children) {
    return el('section', { class: 'set-group', id: `set-${id}` }, el('h3', { text: title }), children);
  }

  // ---------- sections ----------

  function generalSection(s, updateInfo) {
    const name = el('input', { class: 'field', id: 'setName', value: s.name, maxlength: '40', placeholder: 'Namamu' });
    name.addEventListener('change', () => save((x) => { x.name = name.value.trim(); }));
    return group('general', 'Umum',
      el('div', { class: 'set-row' }, el('label', { for: 'setName', text: 'Nama' }), name),
      switchRow('Format 24 jam', s.clock24, (v) => save((x) => { x.clock24 = v; })),
      switchRow('Tampilkan detik', s.showSeconds, (v) => save((x) => { x.showSeconds = v; })),
      el('div', { class: 'set-row' },
        el('span', { text: 'Versi' }),
        el('span', { class: 'muted' },
          chrome.runtime.getManifest().version,
          updateInfo?.version
            ? [' · ', el('a', { href: updateInfo.url, target: '_blank', rel: 'noopener', text: `Versi ${updateInfo.version} tersedia, cara update` })]
            : null)));
  }

  function backgroundSection(s) {
    const p = s.photo;
    const msg = el('p', { class: 'hint is-error', text: app.photoError || '', hidden: !app.photoError });

    const newPhotoBtn = el('button', {
      class: 'btn',
      type: 'button',
      on: {
        click: async () => {
          newPhotoBtn.disabled = true;
          await app.newPhoto();
          newPhotoBtn.disabled = false;
          msg.textContent = app.photoError;
          msg.hidden = !app.photoError;
        },
      },
    }, icon('image', 16), 'Ganti foto sekarang');

    const topic = el('select', { class: 'field', id: 'setTopic' },
      PHOTO_TOPICS.map(([value, label]) => el('option', { value, text: label })));
    topic.value = PHOTO_TOPICS.some(([v]) => v === p.query) ? p.query : 'nature';
    topic.addEventListener('change', () => save((x) => { x.photo.query = topic.value; }));

    return group('background', 'Latar',
      segRow('Latar belakang', [['photo', 'Foto harian'], ['gradient', 'Gradien']], s.background,
        (v) => save((x) => { x.background = v; })),
      el('div', { class: 'set-row' }, el('label', { for: 'setTopic', text: 'Kategori foto' }), topic),
      el('p', { class: 'set-help', text: 'Foto baru tiap hari dari Unsplash, lengkap dengan nama fotografernya.' }),
      el('div', { class: 'set-actions' }, newPhotoBtn),
      msg);
  }

  function weatherSection(s) {
    const status = el('div', { class: 'status-line' },
      icon('pin', 15),
      s.location ? `${s.location.name}${s.location.detail ? `, ${s.location.detail}` : ''}` : 'Otomatis (lokasi perangkat)');
    const query = el('input', { class: 'field', placeholder: 'Cari kota, mis. Bandung', 'aria-label': 'Cari kota' });
    const results = el('div', { class: 'city-results' });

    const search = async () => {
      const q = query.value.trim();
      if (q.length < 2) return;
      results.replaceChildren(el('span', { class: 'muted', text: 'Mencari…' }));
      try {
        const found = await searchCity(q);
        results.replaceChildren(...(found.length ? found.map((c) => el('button', {
          type: 'button',
          on: { click: () => save((x) => { x.location = c; }).then(() => render('weather')) },
        }, c.name, el('small', { text: c.detail }))) : [el('span', { class: 'muted', text: 'Kota tidak ditemukan.' })]));
      } catch (e) {
        results.replaceChildren(el('span', { class: 'muted', text: e.message }));
      }
    };
    query.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });

    return group('weather', 'Cuaca',
      segRow('Satuan suhu', [['celsius', '°C'], ['fahrenheit', '°F']], s.tempUnit,
        (v) => save((x) => { x.tempUnit = v; })),
      el('div', { class: 'set-stack' },
        el('span', { class: 'muted', text: 'Lokasi' }),
        status,
        el('div', { class: 'site-form' }, query, el('button', { class: 'btn', type: 'button', text: 'Cari', on: { click: search } })),
        results,
        s.location
          ? el('div', {}, el('button', {
            class: 'text-btn',
            type: 'button',
            text: 'Gunakan lokasi otomatis',
            on: {
              click: async () => {
                await chrome.storage.local.remove(['geoCache', 'weatherCache']);
                await save((x) => { x.location = null; });
                render('weather');
              },
            },
          }))
          : null));
  }

  function calendarSection(s) {
    const c = s.calendar;
    const msg = el('p', { class: 'hint', hidden: true });
    const showMsg = (text, error = false) => {
      msg.textContent = text;
      msg.classList.toggle('is-error', error);
      msg.hidden = false;
    };

    const connectBtn = el('button', {
      class: c.googleConnected ? 'btn btn--danger' : 'btn btn--primary',
      type: 'button',
      text: c.googleConnected ? 'Putuskan Google' : 'Hubungkan Google',
      on: {
        click: async () => {
          connectBtn.disabled = true;
          try {
            if (c.googleConnected) await disconnectGoogle();
            else await connectGoogle();
            render('calendar');
          } catch (e) {
            showMsg(e.message || 'Gagal terhubung ke Google.', true);
            connectBtn.disabled = false;
          }
        },
      },
    });

    const ics = el('textarea', {
      class: 'field',
      id: 'setIcs',
      placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics',
      spellcheck: 'false',
    });
    ics.value = c.icsUrls.join('\n');
    const icsSave = el('button', {
      class: 'btn',
      type: 'button',
      text: 'Simpan',
      on: {
        click: () => {
          const urls = ics.value.split(/\s+/).map((u) => u.trim()).filter((u) => /^(https?|webcal):\/\//i.test(u));
          // Ask first, while the click still counts as a user gesture.
          requestIcsAccess(urls).then((granted) => {
            if (!granted) showMsg('Tanpa izin akses, Fokus tidak bisa membaca URL iCal itu.', true);
            return save((x) => { x.calendar.icsUrls = urls; });
          });
        },
      },
    });

    const lead = el('select', { class: 'field', style: 'max-width:140px', 'aria-label': 'Ingatkan sebelum' },
      [0, 5, 10, 15, 30, 60].map((m) => el('option', { value: String(m), text: m ? `${m} menit` : 'Saat mulai' })));
    lead.value = String(c.remindBefore);
    lead.addEventListener('change', () => save((x) => { x.calendar.remindBefore = +lead.value; }));

    return group('calendar', 'Kalender',
      el('div', { class: 'set-stack' },
        el('span', { class: 'muted', text: 'Google Calendar' }),
        el('div', { class: 'status-line' },
          el('span', { class: `status-dot${c.googleConnected ? ' is-on' : ''}` }),
          c.googleConnected ? 'Terhubung' : 'Belum terhubung'),
        el('p', {
          class: 'set-help',
          text: googleAvailable()
            ? 'Akses baca-saja ke kalendermu. Data acara hanya disimpan di browser ini.'
            : 'Login Google belum tersedia di versi ini. Pakai URL iCal di bawah.',
        }),
        googleAvailable() || c.googleConnected ? el('div', { class: 'set-actions' }, connectBtn) : null,
        msg),
      el('div', { class: 'set-stack', style: 'margin-top:16px' },
        el('label', { for: 'setIcs' }, 'URL iCal (satu per baris)'),
        ics,
        el('div', { class: 'set-actions' }, icsSave),
        el('p', { class: 'set-help', text: 'Cara tanpa akun Google: Google Calendar → Setelan → pilih kalender → "Alamat rahasia dalam format iCal". Juga bisa dari Outlook, Apple, Notion Calendar, dll. Saat menyimpan, browser meminta izin agar Fokus boleh membaca alamat itu.' })),
      switchRow('Notifikasi sebelum acara dimulai', c.notify, (v) => save((x) => { x.calendar.notify = v; })),
      el('div', { class: 'set-row' }, el('span', { text: 'Ingatkan sebelum' }), lead),
      el('div', { class: 'set-actions' },
        el('button', {
          class: 'btn',
          type: 'button',
          on: {
            click: async (e) => {
              const b = e.currentTarget;
              b.disabled = true;
              try {
                const res = await refreshCalendar({ interactive: false });
                showMsg(res.errors.length ? res.errors.join(' · ') : `${res.events.length} acara dimuat.`, res.errors.length > 0);
              } finally {
                b.disabled = false;
              }
            },
          },
        }, icon('refresh', 16), 'Segarkan kalender')));
  }

  function scheduleSection(s) {
    const sc = s.schedule;
    const time = (id, value, key) => {
      const input = el('input', { class: 'field', type: 'time', id, value, style: 'max-width:120px' });
      input.addEventListener('change', () => {
        if (input.value) save((x) => { x.schedule[key] = input.value; });
      });
      return input;
    };
    return group('schedule', 'Jadwal to-do',
      switchRow('Majukan jadwal saat tugas selesai lebih cepat', sc.autoShift,
        (v) => save((x) => { x.schedule.autoShift = v; })),
      el('div', { class: 'set-row' },
        el('span', { text: 'Jam istirahat' }),
        el('div', { style: 'display:flex;gap:8px;align-items:center' },
          time('setBreakStart', sc.breakStart, 'breakStart'),
          el('span', { class: 'muted', text: '–' }),
          time('setBreakEnd', sc.breakEnd, 'breakEnd'))),
      el('p', {
        class: 'set-help',
        text: 'Saat to-do berjam dicentang sebelum slotnya habis, to-do berjam berikutnya hari itu digeser maju ke waktu yang kosong. Jam istirahat dilewati, dan to-do impor bertanda "fixed" tidak ikut digeser.',
      }));
  }

  function widgetSection(s) {
    const w = s.widgets;
    const row = (key, label) => switchRow(label, w[key] !== false, (v) => save((x) => { x.widgets[key] = v; }));
    return group('widgets', 'Tampilkan',
      row('dailyFocus', 'Fokus harian'),
      row('todo', 'To-do'),
      row('weather', 'Cuaca'),
      row('agenda', 'Agenda kalender'),
      row('quote', 'Kutipan'));
  }

  // ---------- open / close ----------

  // Reads straight from storage so it reflects writes made a moment ago.
  async function render(scrollTo) {
    const s = await get('settings');
    const { updateInfo } = await chrome.storage.local.get('updateInfo');
    const top = body.scrollTop;
    body.replaceChildren(
      generalSection(s, updateInfo),
      backgroundSection(s),
      weatherSection(s),
      calendarSection(s),
      scheduleSection(s),
      widgetSection(s));
    if (scrollTo) $(`#set-${scrollTo}`)?.scrollIntoView({ block: 'start' });
    else body.scrollTop = top;
  }

  function open(section) {
    app.panels?.close();
    lastFocus = document.activeElement;
    modal.hidden = false;
    render(section);
    $('#settingsClose').focus();
  }

  function close() {
    modal.hidden = true;
    lastFocus?.focus?.();
  }

  app.openSettings = open;
  $('#settingsBtn').addEventListener('click', () => open());
  $('#settingsClose').addEventListener('click', close);
  modal.addEventListener('pointerdown', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });
}
