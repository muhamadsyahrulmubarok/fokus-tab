import { get, set, watch } from '../lib/store.js';
import { $, todayKey } from '../lib/util.js';

export async function initDailyFocus() {
  const form = $('#dailyFocusForm');
  const input = $('#dailyFocusInput');
  const show = $('#dailyFocusShow');
  const text = $('#dailyFocusText');
  const check = $('#dailyFocusCheck');
  const praise = $('#dailyFocusPraise');

  let state = await get('dailyFocus');

  function render() {
    const active = state.date === todayKey() && !!state.text;
    form.hidden = active;
    show.hidden = !active;
    if (!active) return;
    text.textContent = state.text;
    check.setAttribute('aria-checked', String(state.done));
    show.classList.toggle('is-done', state.done);
    praise.hidden = !state.done;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) return;
    state = { date: todayKey(), text: value, done: false };
    input.value = '';
    render();
    set('dailyFocus', state);
  });

  check.addEventListener('click', () => {
    state = { ...state, done: !state.done };
    render();
    set('dailyFocus', state);
  });

  $('#dailyFocusClear').addEventListener('click', () => {
    state = { date: '', text: '', done: false };
    render();
    set('dailyFocus', state);
    input.focus();
  });

  watch('dailyFocus', (_, value) => { state = value; render(); });
  setInterval(render, 60_000); // roll over at midnight
  render();
}
