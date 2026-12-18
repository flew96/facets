import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, BASES, buildSolid, defaultSpec } from '../src/geom/solids.js';
import { toFloat } from '../src/math/vec.js';
import { unfold, netSvg } from '../src/ui/net.js';

// Все многогранники: каждое основание, прямые и наклонные призмы, разные положения вершины пирамиды
function* polyhedra() {
  for (const [kind, k] of Object.entries(KINDS)) {
    if (k.round) continue;
    if (!k.bases) { yield defaultSpec(kind); continue; }
    for (const base of Object.keys(BASES)) {
      const s = { ...defaultSpec(kind), base };
      if (k.tilt) { yield s; yield { ...s, tilt: 'oblique' }; continue; }
      for (const apex of ['center', '0', 'custom']) yield { ...s, apex, p: { ...s.p, sx: '7', sy: '-2' } };
    }
  }
}

function floatSolid(spec) {
  const S = buildSolid(spec);
  const verts = S.verts.map(toFloat);
  const planes = S.planes.map((pl, i) => {
    const n = toFloat(pl.n), l = Math.hypot(...n), u = n.map((x) => x / l);
    return { n: u, d: u.reduce((s, x, k) => s + x * verts[S.faces[i][0]][k], 0) };
  });
  return { verts, faces: S.faces, planes, names: S.names };
}

const label = (s) => [s.kind, s.base, s.tilt !== 'right' && s.tilt, s.apex !== 'center' && `apex ${s.apex}`].filter(Boolean).join(' ');

// Пересекаются ли внутренности двух выпуклых многоугольников (теорема о разделяющей оси)
function overlap(P, Q) {
  for (const poly of [P, Q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], n = [a[1] - b[1], b[0] - a[0]];
      const proj = (pts) => pts.map((p) => p[0] * n[0] + p[1] * n[1]);
      const p = proj(P), q = proj(Q), eps = 1e-7 * Math.hypot(...n);
      if (Math.max(...p) <= Math.min(...q) + eps || Math.max(...q) <= Math.min(...p) + eps) return false;
    }
  }
  return true;
}

test('развёртка: каждая грань в натуральную величину', () => {
  for (const spec of polyhedra()) {
    const { verts, faces, planes } = floatSolid(spec);
    const maps = unfold(verts, faces, planes);
    faces.forEach((f, i) => {
      assert.ok(maps[i], `${label(spec)}: грань ${i} не попала на развёртку`);
      // отображение грани — движение плоскости: все расстояния между её вершинами сохраняются
      for (const a of f) for (const b of f) {
        const d3 = Math.hypot(...verts[a].map((x, k) => x - verts[b][k]));
        const pa = maps[i](verts[a]), pb = maps[i](verts[b]);
        assert.ok(Math.abs(Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) - d3) < 1e-9 * (1 + d3), `${label(spec)}: грань ${i} искажена`);
      }
    });
  }
});

test('развёртка: соседние грани приложены по общему ребру', () => {
  for (const spec of polyhedra()) {
    const { verts, faces, planes } = floatSolid(spec);
    const maps = unfold(verts, faces, planes);
    const at = (fi, v) => maps[fi](verts[v]);
    // у дерева развёртки faces.length − 1 «петель»: столько пар граней делят ребро и на развёртке
    let glued = 0;
    for (let i = 0; i < faces.length; i++) {
      for (let j = i + 1; j < faces.length; j++) {
        const common = faces[i].filter((v) => faces[j].includes(v));
        if (common.length !== 2) continue;
        if (common.every((v) => Math.hypot(...at(i, v).map((x, k) => x - at(j, v)[k])) < 1e-9)) glued++;
      }
    }
    assert.ok(glued >= faces.length - 1, `${label(spec)}: склеено рёбер ${glued}, нужно не меньше ${faces.length - 1}`);
  }
});

test('развёртка: грани не налезают друг на друга', () => {
  const bad = [];
  for (const spec of polyhedra()) {
    const { verts, faces, planes } = floatSolid(spec);
    const maps = unfold(verts, faces, planes);
    const polys = faces.map((f, i) => f.map((v) => maps[i](verts[v])));
    for (let i = 0; i < polys.length; i++) {
      for (let j = i + 1; j < polys.length; j++) if (overlap(polys[i], polys[j])) bad.push(`${label(spec)}: грани ${i} и ${j}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('развёртка куба: шесть квадратов и след сечения на гранях', () => {
  const S = floatSolid(defaultSpec('cube'));
  // сечение через середины AB, BC и CC₁ — правильный шестиугольник, по стороне на каждой грани
  const mid = (a, b) => S.verts[a].map((x, k) => (x + S.verts[b][k]) / 2);
  const hexagon = [mid(0, 1), mid(1, 2), mid(2, 6), mid(6, 7), mid(7, 4), mid(4, 0)];
  const svg = netSvg(S, [{ color: 'red', pts: hexagon }]);
  assert.equal(svg.match(/<polygon class="nface"/g).length, 6);
  assert.equal(svg.match(/<line class="ncut"/g).length, 6);
});
