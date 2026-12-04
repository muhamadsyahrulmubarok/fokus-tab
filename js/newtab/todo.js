import { get, set, watch } from '../lib/store.js';
import { $, $$, el, dayLabel, formatTime, toLocalInput, startOfDay, addDays } from '../lib/util.js';
import { createTodo } from '../lib/todos.js';
import { icon } from '../lib/icons.js';

const HOUR = 3_600_000;

export async function initTodo(app) {
  const list = $('#todoList');
  const form = $('#todoForm');
  const input = $('#todoInput');
  const badge = $('#todoBadge');
  const clearDone = $('#clearDone');
  const clearAll = $('#clearAll');

  let todos = await get('todos');
  let filter = 'active';
  let reminderFor = null; // id of the todo whose reminder editor is open
  let editing = false;

  input.placeholder = 'Tambah tugas — mis. Kirim laporan @14:30';

  const save = () => set('todos', todos);
  const patch = (id, changes) => {
    todos = todos.map((t) => (t.id === id ? { ...t, ...changes } : t));
    render();
    save();
  };

  function reminderLabel(t) {
    if (!t.remindAt) return null;
    const d = new Date(t.remindAt);
    const diff = t.remindAt - Date.now();
    const cls = t.done ? '' : diff < 0 ? 'is-late' : diff < HOUR ? 'is-soon' : '';
    return el('span', { class: `todo__when ${cls}` },
      icon('bell', 12),
      `${dayLabel(d)} ${formatTime(d, app.settings.clock24)}`);
  }

  function reminderEditor(t) {
    const hint = el('p', { class: 'hint', hidden: true });
    const now = new Date();
    const fallback = Math.ceil((Date.now() + HOUR) / (15 * 60_000)) * 15 * 60_000;
    const dt = el('input', {
      type: 'datetime-local',
      class: 'field',
      value: toLocalInput(t.remindAt || fallback),
      'aria-label': 'Waktu pengingat',
    });

    const setAt = (ts) => {
      if (!Number.isFinite(ts) || ts <= Date.now()) {
        hint.textContent = 'Pilih waktu di masa depan.';
        hint.classList.add('is-error');
        hint.hidden = false;
        return;
      }
      reminderFor = null;
      patch(t.id, { remindAt: ts, reminded: false });
    };

    // Relative options are computed on click so they stay accurate.
    const quick = [
      ['+15 menit', () => Date.now() + 15 * 60_000],
      ['+1 jam', () => Date.now() + HOUR],
    ];
    const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 17, 0);
    if (evening > now) quick.push(['Sore ini 17:00', () => evening.getTime()]);
    const tomorrow = addDays(startOfDay(now), 1);
    tomorrow.setHours(9);
    quick.push(['Besok 09:00', () => tomorrow.getTime()]);

    return el('div', { class: 'reminder' },
      el('div', { class: 'reminder__quick' },
        quick.map(([label, at]) => el('button', { type: 'button', text: label, on: { click: () => setAt(at()) } }))),
      el('div', { class: 'reminder__row' },
        dt,
        el('button', {
          class: 'btn btn--primary',
          type: 'button',
          text: 'Simpan',
          on: { click: () => setAt(new Date(dt.value).getTime()) },
        })),
      t.remindAt
        ? el('button', {
          class: 'text-btn',
          type: 'button',
          text: 'Hapus pengingat',
          style: 'justify-self:start',
          on: { click: () => { reminderFor = null; patch(t.id, { remindAt: null, reminded: false }); } },
        })
        : null,
      hint);
  }

  function startEdit(t, span) {
    editing = true;
    span.contentEditable = 'true';
    span.focus();
    document.getSelection().selectAllChildren(span);
    let cancelled = false;
    const finish = () => {
      span.removeEventListener('blur', finish);
      editing = false;
      span.contentEditable = 'false';
      const text = span.textContent.trim();
      if (cancelled || !text) { render(); return; }
      if (text !== t.text) patch(t.id, { text });
    };
    span.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); span.blur(); }
      if (e.key === 'Escape') { e.stopPropagation(); cancelled = true; span.blur(); }
    });
    span.addEventListener('blur', finish);
  }

  function item(t) {
    const text = el('span', { class: 'todo__text', text: t.text, title: 'Klik dua kali untuk mengubah' });
    text.addEventListener('dblclick', () => startEdit(t, text));
    const open = reminderFor === t.id && !t.done;

    return el('li', { class: `todo${t.done ? ' is-done' : ''}${open ? ' is-editing' : ''}` },
      el('div', { class: 'todo__row' },
        el('button', {
          class: 'check',
          role: 'checkbox',
          'aria-checked': String(t.done),
          'aria-label': t.done ? 'Tandai belum selesai' : 'Tandai selesai',
          on: {
            click: () => patch(t.id, t.done
              ? { done: false, doneAt: null }
              : { done: true, doneAt: Date.now() }),
          },
        }),
        el('div', { class: 'todo__main' }, text, reminderLabel(t)),
        el('div', { class: 'todo__tools' },
          t.url ? el('a', {
            class: 'icon-btn',
            href: t.url,
            target: '_blank',
            rel: 'noopener',
            title: 'Buka tautan',
            'aria-label': 'Buka tautan',
          }, icon('external', 16)) : null,
          t.done ? null : el('button', {
            class: `icon-btn${t.remindAt ? ' has-reminder' : ''}`,
            title: 'Atur pengingat',
            'aria-label': 'Atur pengingat',
            'aria-expanded': String(open),
            on: { click: () => { reminderFor = open ? null : t.id; render(); } },
          }, icon('bell', 16)),
          el('button', {
            class: 'icon-btn icon-btn--danger',
            title: 'Hapus',
            'aria-label': 'Hapus tugas',
            on: { click: () => { todos = todos.filter((x) => x.id !== t.id); render(); save(); } },
          }, icon('trash', 16)))),
      open ? reminderEditor(t) : null);
  }

  function render() {
    const active = todos.filter((t) => !t.done);
    const done = todos.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

    badge.hidden = !active.length;
    badge.textContent = active.length;
    $('#countActive').textContent = active.length || '';
    $('#countDone').textContent = done.length || '';
    clearDone.hidden = filter !== 'done' || !done.length;
    clearAll.hidden = filter !== 'active' || !todos.length;
    form.hidden = filter !== 'active';
    $$('.tab[data-filter]').forEach((b) => {
      const on = b.dataset.filter === filter;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });

    const items = filter === 'active' ? active : done;
    if (!items.length) {
      list.replaceChildren(el('li', { class: 'empty' },
        filter === 'active'
          ? [el('strong', { text: 'Belum ada tugas' }), 'Tulis satu hal yang ingin kamu selesaikan.']
          : [el('strong', { text: 'Belum ada yang selesai' }), 'Tugas yang dicentang akan muncul di sini.']));
      return;
    }
    list.replaceChildren(...items.map(item));
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const todo = createTodo(input.value);
    if (!todo) return;
    todos = [...todos, todo];
    input.value = '';
    render();
    save();
    list.scrollTop = list.scrollHeight;
  });

  $$('.tab[data-filter]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    reminderFor = null;
    render();
  }));

  clearDone.addEventListener('click', () => {
    todos = todos.filter((t) => !t.done);
    render();
    save();
  });

  clearAll.addEventListener('click', () => {
    const n = todos.length;
    if (!n || !confirm(`Hapus semua ${n} tugas (aktif dan selesai)? Ini tidak bisa dibatalkan.\n\nRencana dari import/todos.json akan dimuat ulang saat tab baru dibuka.`)) return;
    todos = [];
    reminderFor = null;
    render();
    save();
    // Forget which import keys were seen so the plan file can be re-imported.
    set('importedTodoKeys', []);
  });

  $('#panel-todo').addEventListener('panel:open', () => {
    if (filter === 'active') input.focus();
  });

  watch('todos', (_, value) => {
    todos = value;
    if (!editing) render();
  });

  // Keep "late / soon" colouring fresh without disturbing an open editor.
  setInterval(() => { if (!editing && !reminderFor) render(); }, 60_000);
  app.onSettings((s, prev) => { if (s.clock24 !== prev.clock24 && !editing) render(); });

  render();
}
