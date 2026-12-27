import { h } from './dom.js';

/** A line of text with a button that copies it. */
export function copyRow(id: string, label: string, value: string, main = false, long = false): HTMLElement {
  const btn = h(
    'button',
    {
      type: 'button',
      class: main ? '' : 'secondary',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(value);
          btn.textContent = 'Copied';
        } catch {
          field.select();
          btn.textContent = 'Press Ctrl+C';
        }
        window.setTimeout(() => (btn.textContent = 'Copy'), 2500);
      },
    },
    'Copy',
  );
  const field = (long ? h('textarea', { id, readonly: true, rows: 5 }) : h('input', { type: 'text', id, readonly: true })) as HTMLInputElement | HTMLTextAreaElement;
  field.value = value;
  return h('div', null, h('label', { class: 'field', for: id }, label), h('div', { class: long ? 'copyrow long' : 'copyrow' }, field, btn));
}
