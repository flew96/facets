import test from 'node:test';
import assert from 'node:assert/strict';

// View рисует в <svg>; в Node хватает заглушки: размер, атрибуты, innerHTML и обработчики событий
globalThis.ResizeObserver ??= class { observe() {} };
globalThis.requestAnimationFrame ??= () => 0;
globalThis.cancelAnimationFrame ??= () => {};
const { View, HOME } = await import('../src/ui/view.js');

function fakeSvg() {
  const on = {};
  return {
    on, innerHTML: '',
    addEventListener(type, fn) { on[type] = fn; },
    getBoundingClientRect: () => ({ width: 800, height: 600, left: 0, top: 0 }),
    setAttribute() {},
  };
}

// Куб с ребром 2 и центром в начале координат; вершины A…D₁ как в solids.js
const V = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
const FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const NORMALS = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const NAMES = ['A', 'B', 'C', 'D', 'A₁', 'B₁', 'C₁', 'D₁'];

function cube({ points = true } = {}) {
  const svg = fakeSvg(), view = new View(svg);
  view.setScene({
    verts: V, faces: FACES, edges: EDGES, planes: NORMALS.map((n) => ({ n, d: 1 })), layers: [], names: NAMES, radius: Math.sqrt(3),
    points: points ? V.map((p, i) => ({ ref: 'v' + i, name: NAMES[i], p, role: 'vertex' })) : [],
  });
  view.render();
  return { svg, view };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const screen = (view, p) => { const F = view._frame; return [F.cx + dot(p, F.r) * F.sc, F.cy - dot(p, F.u) * F.sc]; };

test('чертёж: у куба невидимы ровно три ребра — из дальней вершины', () => {
  const { svg, view } = cube();
  const d = view.basis().d; // направление к наблюдателю
  const far = V.reduce((best, p, i) => (dot(p, d) < dot(V[best], d) ? i : best), 0);
  assert.equal((svg.innerHTML.match(/<line class="edge hid"/g) || []).length, 3);
  assert.equal((svg.innerHTML.match(/<line class="edge"/g) || []).length, 9);
  V.forEach((p, i) => assert.equal(view.hiddenAt(p, d), i === far, `вершина ${NAMES[i]}`));
  assert.equal(view.hiddenAt([0, 0, 0], d), true, 'центр куба закрыт гранями');
});

test('чертёж: клик выбирает точку, ребро или грань', () => {
  const { view } = cube();
  const [x, y] = screen(view, V[1]);
  assert.deepEqual({ ...view.pick(x + 3, y - 2), dist: undefined }, { type: 'point', ref: 'v1', dist: undefined });

  const bare = cube({ points: false }).view;
  const d = bare.basis().d;
  // середина видимого ребра — ребро с t ≈ ½
  const [i, j] = EDGES.find(([a, b]) => !bare.hiddenAt([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2], d));
  const m = screen(bare, V[i].map((c, k) => (c + V[j][k]) / 2));
  const e = bare.pick(m[0], m[1]);
  assert.equal(e.type, 'edge');
  assert.deepEqual([e.i, e.j], [i, j]);
  assert.ok(Math.abs(e.t - 0.5) < 1e-6);
  // центр передней грани в режиме «грань» (в обычном туда может проецироваться невидимое ребро)
  const fi = NORMALS.findIndex((n) => dot(n, d) > 0.5);
  const c = screen(bare, NORMALS[fi]), f = bare.pick(c[0], c[1], 'face');
  assert.deepEqual([f.type, f.f], ['face', fi]);
  assert.ok(Math.hypot(...f.p.map((x, k) => x - NORMALS[fi][k])) < 1e-9, 'точка грани под курсором — её центр');
});

test('чертёж: пальцем попасть в точку проще, чем мышью', () => {
  const { view } = cube();
  const [x, y] = screen(view, V[1]);
  view._touch = false;
  assert.notEqual(view.pick(x + 19, y)?.type, 'point', 'мышь: 19 px — мимо точки');
  view._touch = true;
  assert.deepEqual(view.pick(x + 19, y)?.ref, 'v1', 'палец: 19 px — ещё точка');
});

test('чертёж: стрелки вращают, плюс и минус меняют масштаб', () => {
  const { svg, view } = cube();
  const key = (k) => {
    const e = { key: k, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    svg.on.keydown(e);
    return e;
  };
  const yaw = view.yaw;
  const e = key('ArrowLeft');
  assert.ok(Math.abs(view.yaw - yaw - Math.PI / 12) < 1e-12);
  assert.ok(e.prevented && e.stopped, 'стрелка не должна листать шаги построения на странице');
  key('+');
  assert.ok(view.zoom > 1);
  for (let k = 0; k < 40; k++) key('ArrowDown');
  assert.ok(view.pitch <= 1.55, 'наклон ограничен');
  assert.equal(key('x').prevented, false, 'чужие клавиши не перехватываем');
});

test('чертёж: при «уменьшить движение» поворот без анимации', () => {
  const { view } = cube();
  const saved = globalThis.matchMedia;
  globalThis.matchMedia = (q) => ({ matches: q.includes('reduce') });
  try {
    view.yaw = 2; view.pitch = 0;
    view.animateTo(HOME.yaw, HOME.pitch);
    assert.ok(Math.abs(view.yaw - HOME.yaw) < 1e-12 && view.pitch === HOME.pitch);
  } finally { globalThis.matchMedia = saved; }
});
