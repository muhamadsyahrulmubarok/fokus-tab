import { get, set, watch } from './lib/store.js';
import { $, el, formatDuration, formatTime, sameDay } from './lib/util.js';
import { createTodo } from './lib/todos.js';
import { hydrateIcons, setIcon } from './lib/icons.js';
import { FOCUS_DURATIONS, requestSiteAccess, startFocus, stopFocus } from './lib/focus.js';

hydrateIcons(document);

const MAX_ITEMS = 6;
let focus = await get('focus');
let todos = await get('todos');
const settings = await get('settings');

// ---------- focus ----------

function renderFocusState() {
  const state = $('#focusState');
  $('#focusBlock').classList.toggle('is-on', focus.active);
  setIcon($('#focusIcon'), focus.active ? 'shield-on' : 'shield', 18);
  state.classList.toggle('is-on', focus.active);
  state.textContent = !focus.active
    ? 'Nonaktif'
    : focus.endsAt ? `Sisa ${formatDuration(focus.endsAt - Date.now())}` : 'Aktif';
}

function renderFocus() {
  renderFocusState();
  const box = $('#focusControls');
  if (focus.active) {
    box.replaceChildren(el('button', { class: 'btn btn--danger', text: 'Akhiri sesi fokus', on: { click: () => stopFocus() } }));
  } else {
    box.replaceChildren(el('div', { class: 'durations' },
      FOCUS_DURATIONS.map((d) => el('button', {
        text: d.minutes ? d.label : '∞',
        title: d.minutes ? `Fokus ${d.minutes} menit` : 'Sampai dimatikan',
        on: { click: () => { startFocus(d.minutes); requestSiteAccess(focus.sites); } },
      }))));
  }
}

// ---------- todos ----------

function reminderText(ts) {
  const d = new Date(ts);
  const time = formatTime(d, settings.clock24);
  return sameDay(d, new Date()) ? time : `${d.getDate()}/${d.getMonth() + 1} ${time}`;
}

function renderTodos() {
  const list = $('#todos');
  const active = todos.filter((t) => !t.done);
  if (!active.length) {
    list.replaceChildren(el('li', { class: 'empty', text: 'Tidak ada tugas aktif.' }));
    return;
  }
  const items = active.slice(0, MAX_ITEMS).map((t) => el('li', {},
    el('button', {
      class: 'check',
      role: 'checkbox',
      'aria-checked': 'false',
      'aria-label': 'Tandai selesai',
      on: {
        click: () => {
          todos = todos.map((x) => (x.id === t.id ? { ...x, done: true, doneAt: Date.now() } : x));
          renderTodos();
          set('todos', todos);
        },
      },
    }),
    el('span', { class: 'text', text: t.text }),
    t.remindAt ? el('span', { class: 'when', text: reminderText(t.remindAt) }) : null));
  if (active.length > MAX_ITEMS) items.push(el('li', { class: 'more', text: `+${active.length - MAX_ITEMS} lainnya` }));
  list.replaceChildren(...items);
}

$('#todoForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#todoInput');
  const todo = createTodo(input.value);
  if (!todo) return;
  todos = [...todos, todo];
  input.value = '';
  renderTodos();
  set('todos', todos);
});

$('#openTab').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
  window.close();
});

watch('focus', (_, v) => { focus = v; renderFocus(); });
watch('todos', (_, v) => { todos = v; renderTodos(); });
setInterval(renderFocusState, 1000);

renderFocus();
renderTodos();
$('#todoInput').focus();
