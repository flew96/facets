// Подбор размеров по условиям задачи: когда решения нет, пользователь получает понятную причину
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSpec } from '../src/geom/solids.js';
import { solveConds } from '../src/geom/fit.js';
import { EXAMPLES } from '../src/ui/examples.js';

const cube = (a = '2') => ({ ...defaultSpec('cube'), p: { ...defaultSpec('cube').p, a } });
const volume = (text, unknown = 'a') => ({ id: 'c1', key: 'figure|volume', deg: 3, text, unknown, target: { src: 'figure', key: 'volume' } });
// угол между скрещивающимися диагоналями граней AB₁ и BC₁ — всегда 60°, от ребра не зависит
const ANGLE_ITEMS = [{ id: 'i1', kind: 'angleLL', color: 0, refs: ['v0', 'v5', 'v1', 'v6'] }];
const angle = (text) => ({ id: 'c1', key: 'i1|0', deg: 'angle', text, unknown: 'a', target: { src: 'item', id: 'i1', idx: 0, word: 'Угол' } });

test('подбор: точное решение находится', () => {
  const r = solveConds(cube(), [], [volume('27')]);
  assert.equal(r.error, undefined);
  assert.equal(r.spec.p.a, '3');
});

test('подбор: отрицательное и нулевое значение', () => {
  for (const v of ['-5', '0']) assert.match(solveConds(cube(), [], [volume(v)]).error, /положительн/);
});

test('подбор: корень есть, но не записывается дробью или корнем из дроби', () => {
  // a³ = 2 → a = ∛2
  const r = solveConds(cube(), [], [volume('2')]);
  assert.match(r.error, /a ≈ 1,2599.*не записывается/);
});

test('подбор: условие не выполняется ни при каком значении', () => {
  assert.equal(solveConds(cube(), ANGLE_ITEMS, [angle('60')]).error, undefined, '60° выполняется всегда');
  assert.match(solveConds(cube(), ANGLE_ITEMS, [angle('45')]).error, /Не нашлось значения/);
});

test('подбор: несовместные условия с двумя неизвестными', () => {
  const ex = EXAMPLES.find((e) => e.title.startsWith('Пирамида SABCD'));
  const { spec, items, conds } = structuredClone(ex.state);
  conds[0].text = '1000000';
  assert.match(solveConds(spec, items, conds).error, /Не удалось найти размеры/);
});

test('подбор: неверно поставленные условия', () => {
  const two = [volume('27'), { ...volume('27'), id: 'c2', key: 'figure|surface', deg: 2, target: { src: 'figure', key: 'surface' } }];
  assert.match(solveConds(cube(), [], two).error, /один и тот же размер/);
  assert.match(solveConds(cube(), [], [volume('27', 'h')]).error, /больше не задаётся/);
});

test('подбор без Web Worker (старый браузер, Node) идёт на месте и даёт тот же ответ', async () => {
  const { solveInBackground } = await import('../src/ui/solver.js');
  assert.equal(typeof globalThis.Worker, 'undefined');
  const r = await solveInBackground(cube(), [], [volume('27')]);
  assert.equal(r.spec.p.a, '3');
});
