// Подбор размеров в Web Worker (solver.worker.js). Если Worker недоступен — тот же подбор синхронно.
import { solveConds } from '../geom/fit.js';

let worker = null, broken = false, seq = 0;
const waiting = new Map(); // id → { ok, args }

function start() {
  try {
    worker = new Worker(new URL('./solver.worker.js', import.meta.url), { type: 'module' });
  } catch { broken = true; return; }
  worker.onmessage = (e) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    w?.ok(e.data.result);
  };
  // модульный Worker не загрузился (старый браузер): досчитываем ожидающих здесь и больше его не запускаем
  worker.onerror = (e) => {
    e.preventDefault?.();
    console.error('Подбор в фоне недоступен, считаем на странице:', e.message || e);
    broken = true; worker.terminate(); worker = null;
    for (const { ok, args } of waiting.values()) ok(solveConds(...args));
    waiting.clear();
  };
}

/** Прервать ещё не законченный подбор: его обещание получит null */
export function cancelSolve() {
  if (!waiting.size) return;
  worker?.terminate(); worker = null;
  for (const { ok } of waiting.values()) ok(null);
  waiting.clear();
}

/**
 * solveConds(spec, items, conds) в фоне: { spec } или { error }; null — если подбор прервал более новый.
 * Одновременно идёт один подбор: новый запрос отменяет прежний (иначе ждал бы его в очереди Worker).
 */
export function solveInBackground(spec, items, conds) {
  if (!broken) { cancelSolve(); if (!worker) start(); }
  if (broken) return Promise.resolve(solveConds(spec, items, conds));
  return new Promise((ok) => {
    const id = ++seq;
    waiting.set(id, { ok, args: [spec, items, conds] });
    worker.postMessage({ id, spec, items, conds });
  });
}
