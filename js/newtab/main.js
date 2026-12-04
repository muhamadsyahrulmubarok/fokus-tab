import { get, update, watch } from '../lib/store.js';
import { $, $$, el } from '../lib/util.js';
import { hydrateIcons } from '../lib/icons.js';
import { quoteOfTheDay } from '../lib/quotes.js';
import { initPanels } from './panels.js';
import { initClock } from './clock.js';
import { initBackdrop } from './backdrop.js';
import { initDailyFocus } from './daily-focus.js';
import { initTodo } from './todo.js';
import { initWeather } from './weather.js';
import { initAgenda } from './agenda.js';
import { initFocusMode } from './focus-mode.js';
import { initSettings } from './settings.js';

hydrateIcons(document);

const listeners = new Set();
const app = {
  settings: await get('settings'),
  /** cb(newSettings, prevSettings) */
  onSettings(cb) { listeners.add(cb); },
  saveSettings(mutator) { return update('settings', mutator); },
  panels: null,
  openSettings: () => {},
  newPhoto: () => {},
};

watch('settings', (_, next) => {
  const prev = app.settings;
  app.settings = next;
  listeners.forEach((cb) => cb(next, prev));
});

function applyWidgets(s) {
  $$('[data-widget]').forEach((node) => {
    node.classList.toggle('is-off', s.widgets[node.dataset.widget] === false);
  });
}

function renderQuote() {
  const q = quoteOfTheDay();
  $('#quote').replaceChildren(
    el('span', { text: `“${q.text}”` }),
    el('cite', { text: q.author }),
  );
}

// Until a name is set, only the blurred photo and the name prompt are shown.
function initOnboarding() {
  const body = document.body;
  const box = $('#onboard');
  const needsName = !app.settings.onboarded || !app.settings.name.trim();
  body.classList.remove('is-booting');
  if (!needsName) return;

  body.classList.add('is-onboarding');
  box.hidden = false;
  const input = $('#onboardName');
  input.focus();
  $('#onboardForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    await app.saveSettings((s) => { s.name = name; s.onboarded = true; });
    box.hidden = true;
    body.classList.remove('is-onboarding');
    $('#dailyFocusInput')?.focus();
  });
}

applyWidgets(app.settings);
initOnboarding(); // first: it lifts the is-booting veil
app.onSettings((s) => applyWidgets(s));
renderQuote();

app.panels = initPanels();
initClock(app);
initBackdrop(app);
initSettings(app);
initDailyFocus(app);
initTodo(app);
// Picks up edits to import/todos.json without reloading the extension.
chrome.runtime.sendMessage({ type: 'todos:import' }).catch(() => {});
initWeather(app);
initAgenda(app);
initFocusMode(app);
