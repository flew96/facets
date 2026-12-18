// Сцена чертежа и привязка кликов (src/ui/scene.js) — без DOM
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSolid, defaultSpec } from '../src/geom/solids.js';
import { evaluate } from '../src/geom/construct.js';
import { buildScene, snapPick } from '../src/ui/scene.js';

const cube = buildSolid(defaultSpec('cube')); // ребро 2
const scene = (items = [], extra = {}) => buildScene({ solid: cube, ctx: evaluate(cube, items), items, steps: null, picked: [], traceOf: () => null, ...extra });
const mid = (id, name, a, b) => ({ id, kind: 'point', name, color: 0, def: { t: 'ratio', a, b, m: '1', n: '1' } });

test('сцена: фигура с центром в начале координат', () => {
  const S = scene();
  assert.equal(S.verts.length, 8);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(S.verts.reduce((s, v) => s + v[k], 0)) < 1e-12);
  assert.ok(Math.abs(S.radius - Math.sqrt(3)) < 1e-12);
  assert.deepEqual(S.points.map((p) => p.name), cube.names);
});

test('сцена: скрытое построение не рисуется, отсечение оставляет часть фигуры', () => {
  const items = [mid('i1', 'K', 'v0', 'v1'), mid('i2', 'L', 'v1', 'v2'), mid('i3', 'M', 'v2', 'v6'), { id: 'i4', kind: 'section', color: 1, refs: ['i1', 'i2', 'i3'] }];
  assert.equal(scene(items).layers.filter((L) => L.polys?.length).length, 1);
  items[3].hide = true;
  assert.equal(scene(items).layers.filter((L) => L.polys?.length).length, 0);
  delete items[3].hide;
  items[3].cut = 1;
  const S = scene(items);
  assert.ok(S.locked, 'пока часть отсечена, новые точки не ставятся');
  assert.equal(S.ghostEdges.length, 12, 'контур целой фигуры остаётся бледным');
  assert.ok(S.points.length < 8 + 6, 'точки отсечённой части скрыты');
});

test('привязка клика: вершина, середина ребра, доли грани', () => {
  const S = scene();
  assert.deepEqual(snapPick({ type: 'edge', i: 0, j: 1, t: 0.03 }, S, cube).ref, 'v0');
  const m = snapPick({ type: 'edge', i: 0, j: 1, t: 0.49 }, S, cube);
  assert.deepEqual(m.def, { t: 'ratio', a: 'v0', b: 'v1', m: '1', n: '1' });
  assert.equal(m.label, 'середина AB');
  assert.equal(snapPick({ type: 'edge', i: 0, j: 1, t: 0.34 }, S, cube).label, 'AB в отношении 1 : 2');
  // грань: точка в центре — по половине каждого направления, в двенадцатых
  const f = 0, o = S.verts[S.faces[f][0]], e1 = S.verts[S.faces[f][1]], e2 = S.verts[S.faces[f].at(-1)];
  const p = o.map((x, k) => x + (e1[k] - x) / 2 + (e2[k] - x) / 2);
  assert.deepEqual(snapPick({ type: 'face', f, p }, S, cube).def, { t: 'face', f, u: '6/12', v: '6/12' });
});
