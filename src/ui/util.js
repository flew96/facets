// Общие мелочи интерфейса: экранирование HTML и векторы в числах с плавающей точкой (только для рисования).
// Точные векторы — в math/vec.js; здесь те же операции над обычными числами, это не дубли.
import { toFloat } from '../math/vec.js';
import { icon } from './icons.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const gcd = (a, b) => (b ? gcd(b, a % b) : a); // для обычных чисел; в math/num.js — для BigInt

/** Подсказка, свёрнутая в одну строку; open — раскрыта ли она сейчас (раскрытые остаются раскрытыми при перерисовке) */
export function helpHtml(key, summary, body, open) {
  return `<details class="help" data-help="${key}"${open ? ' open' : ''}><summary>${icon('right')}${summary}</summary>${body}</details>`;
}

/** Плоскости граней в числах с плавающей точкой: единичная нормаль n и d = n·(вершина грани) в координатах verts */
export function floatPlanes(solid, verts) {
  return solid.planes.map((pl, i) => {
    const u = unit(toFloat(pl.n));
    return { n: u, d: dot(u, verts[solid.faces[i][0]]) };
  });
}
