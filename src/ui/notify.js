// Сообщения пользователю: всплывающая строка внизу и фразы для экранного диктора
import { $ } from './store.js';

/** Сказать экранному диктору; фразы одного пересчёта склеиваем в одну, чтобы они не перебивали друг друга */
let spoken = [];
export function announce(text) {
  if (!text) return;
  if (!spoken.length) {
    queueMicrotask(() => {
      const el = $('#sr'), msg = spoken.join('. ');
      // тот же текст ещё раз диктор не зачитает — меняем его на неразрывный пробел в конце
      el.textContent = el.textContent === msg ? msg + '\u00a0' : msg;
      spoken = [];
    });
  }
  spoken.push(text);
}

export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2600);
}
