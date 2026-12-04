import { $, el, todayKey } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { getCachedBackground, loadBackground, photoKey } from '../lib/background-image.js';

export function initBackdrop(app) {
  const bg = $('#bg');
  const credit = $('#credit');
  let busy = false;
  app.photoError = '';

  function show(entry) {
    bg.style.backgroundImage = `url("${entry.dataUrl}")`;
    bg.classList.add('is-photo');
    renderCredit(entry);
  }

  function clear() {
    bg.style.backgroundImage = '';
    bg.classList.remove('is-photo');
    credit.replaceChildren();
  }

  function renderCredit(entry) {
    const link = (href, text) => (href ? el('a', { href, target: '_blank', rel: 'noopener', text }) : text);
    // Unsplash attribution: "Photo by <photographer> on <Unsplash>", both linked.
    credit.replaceChildren(
      el('span', { title: entry.title || '' },
        entry.title ? `${entry.title} · ` : '',
        'Foto: ', link(entry.link, entry.author || 'Unsplash'),
        entry.sourceLink ? [' / ', link(entry.sourceLink, 'Unsplash')] : null),
      el('button', {
        class: 'icon-btn',
        title: 'Ganti foto',
        'aria-label': 'Ganti foto latar',
        on: { click: () => app.newPhoto() },
      }, icon('refresh', 14)),
    );
  }

  async function load(fresh) {
    try {
      const entry = await loadBackground(app.settings.photo, { fresh });
      app.photoError = '';
      show(entry);
    } catch (e) {
      app.photoError = e.message; // shown in settings; keep the current photo
    }
  }

  async function apply() {
    if (app.settings.background !== 'photo') return clear();
    const cached = await getCachedBackground();
    if (cached?.dataUrl) show(cached);
    if (!cached || cached.date !== todayKey() || cached.key !== photoKey(app.settings.photo)) {
      await load(false);
    }
  }

  app.newPhoto = async () => {
    if (busy || app.settings.background !== 'photo') return;
    busy = true;
    bg.classList.add('is-loading');
    try {
      await load(true);
    } finally {
      busy = false;
      bg.classList.remove('is-loading');
    }
  };

  apply();
  app.onSettings((s, prev) => {
    if (s.background !== prev.background || photoKey(s.photo) !== photoKey(prev.photo)) apply();
  });
}
