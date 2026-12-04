import { $, $$ } from '../lib/util.js';

/** One popover open at a time; closes on outside click or Escape. */
export function initPanels() {
  let open = null;

  const panel = (name) => $(`#panel-${name}`);
  const trigger = (name) => $(`[data-panel="${name}"]`);

  function close() {
    if (!open) return;
    panel(open).hidden = true;
    trigger(open).setAttribute('aria-expanded', 'false');
    open = null;
  }

  function show(name) {
    if (open === name) return;
    close();
    const p = panel(name);
    if (!p) return;
    p.hidden = false;
    trigger(name).setAttribute('aria-expanded', 'true');
    open = name;
    p.dispatchEvent(new CustomEvent('panel:open'));
  }

  $$('[data-panel]').forEach((btn) => {
    btn.addEventListener('click', () => (open === btn.dataset.panel ? close() : show(btn.dataset.panel)));
  });

  document.addEventListener('pointerdown', (e) => {
    if (!open) return;
    const widget = panel(open).closest('.widget');
    if (!e.target.isConnected || widget.contains(e.target)) return;
    if (e.target.closest('.modal')) return;
    close();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#settingsModal').hidden) close();
  });

  return { show, close, isOpen: (name) => open === name };
}
