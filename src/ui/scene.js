// Сцена чертежа в числах с плавающей точкой и привязка кликов к «хорошим» точкам.
// Без DOM и без общего состояния: всё нужное приходит аргументами (поэтому модуль проверяется в Node).
import { toFloat } from '../math/vec.js';
import { refsOf } from '../geom/construct.js';
import { ANGLE_STEP } from '../geom/round.js';
import { cutSolid } from './cut.js';
import { dot as dotF, gcd, floatPlanes } from './util.js';

// Цвета построений заданы в style.css (--c0…--c5): у светлой и тёмной темы свои оттенки
export const COLORS = [0, 1, 2, 3, 4, 5].map((i) => `var(--c${i})`);
export const SNAP = 12; // точки на рёбрах и гранях привязываются к двенадцатым долям
export const SECTIONS = ['section', 'secPar', 'secPerp', 'secPar2'];

/**
 * Сцена для View: фигура с центром в начале координат, слои построений, точки.
 * steps — шаги метода следов на экране ({ id, k }) или null, picked — выбранные точки инструмента,
 * traceOf(id) — шаги построения сечения.
 */
export function buildScene({ solid, ctx, items, steps, picked: pickedRefs, traceOf }) {
  const c = toFloat(solid.centroid);
  const F = (pos) => { const p = toFloat(pos); return [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; };
  const D = toFloat; // направления сдвигать не нужно
  const verts = solid.verts.map(F);
  const planes = floatPlanes(solid, verts);
  const colorOf = (id) => COLORS[(items.find((it) => it.id === id)?.color ?? 0) % COLORS.length];
  const layers = [];
  let hiddenNames = null, building = null;
  for (const it of items) {
    const res = ctx.results.get(it.id), dr = res.draw;
    if (it.hide || !dr) continue;
    const L = { id: it.id, color: colorOf(it.id) };
    const tr = steps?.id === it.id ? traceOf(it.id) : null;
    if (tr) {
      // показываем построение только до текущего шага
      const upTo = tr.slice(0, steps.k + 1), cur = upTo.at(-1);
      L.segs = upTo.flatMap((s) => s.segs).map((s) => ({ a: F(s.a), b: F(s.b), cls: s.cls }));
      L.labels = upTo.flatMap((s) => s.labels).map((l) => ({ name: l.name, p: F(l.pos) }));
      L.polys = cur.final ? dr.polys.map((p) => ({ pts: p.pts.map(F), cls: p.cls })) : [];
      if (cur.final) L.segs.push(...dr.segs.map((s) => ({ a: F(s.a), b: F(s.b), cls: s.cls })));
      const found = new Set(cur.found);
      hiddenNames = new Set(res.section.names.filter((nm) => !found.has(nm)));
      if (!cur.final) building = it.id;
    } else {
      L.segs = (dr.segs || []).map((s) => ({ a: F(s.a), b: F(s.b), cls: s.cls }));
      L.polys = (dr.polys || []).map((p) => ({ pts: p.pts.map(F), cls: p.cls }));
    }
    L.marks = (dr.marks || []).map((m) => ({ at: F(m.at), u: D(m.u), v: D(m.v) }));
    L.circs = (dr.circs || []).map((s) => ({ c: F(s.c), n: D(s.n), rho: s.rho, cls: s.cls, fill: s.fill }));
    L.spheres = (dr.spheres || []).map((s) => ({ c: F(s.c), r: s.r }));
    L.dots = (dr.dots || []).map(F);
    layers.push(L);
  }
  const picked = new Set(pickedRefs.map((r) => ctx.points.get(r)));
  // Точка пересечения не висит в воздухе: если одно из пересекающихся построений скрыто
  // (или сечение ещё строится по шагам), её не показываем — кроме тех, на которые опираются другие построения
  const hiddenIds = new Set(items.filter((it) => it.hide).map((it) => it.id));
  if (building) hiddenIds.add(building);
  const usedPts = new Set(items.flatMap(refsOf).map((r) => ctx.points.get(r)));
  let points = [...new Set(ctx.points.values())]
    .filter((p) => !(hiddenNames && p.role === 'derived' && hiddenNames.has(p.name)))
    .filter((p) => !p.auto || usedPts.has(p) || !p.auto.some((id) => hiddenIds.has(id)))
    .map((p) => ({ ref: p.ref, name: p.name, p: F(p.pos), role: p.role, sel: picked.has(p), color: p.item ? colorOf(p.item) : null }));
  const scene = { verts, faces: solid.faces, edges: solid.edges, planes, layers, points, names: solid.names, radius: Math.max(...verts.map((v) => Math.hypot(...v))) };
  if (solid.round) {
    // тело вращения в координатах чертежа: ось z, центр — середина оси
    const r0 = solid.r0.toNumber(), r1 = solid.r1.toNumber(), half = solid.h.toNumber() / 2;
    scene.round = { ball: solid.shape === 'ball', R: r0, r0, r1, z0: -half, z1: half };
    scene.radius = scene.round.ball ? r0 : Math.hypot(Math.max(r0, r1), half);
  }

  // Отсечение: вместо фигуры рисуем её часть по одну сторону от сечения
  const cutIt = items.find((it) => it.cut && !it.hide && ctx.results.get(it.id).section && !ctx.results.get(it.id).section.onFace);
  if (cutIt) {
    const sec = ctx.results.get(cutIt.id).section, n = toFloat(sec.n);
    const part = cutSolid(verts, solid.faces, planes, n, sec.d.toNumber() - dotF(n, c), cutIt.cut === 1 ? -1 : 1);
    Object.assign(scene, {
      verts: part.verts, faces: part.faces, edges: part.edges, planes: part.planes, locked: true,
      ghostEdges: solid.edges.map(([i, j]) => [verts[i], verts[j]]),
      points: points.filter((p) => part.inside(p.p)),
    });
  }
  return scene;
}

/** Привязка клика: ребро → точка в «хорошем» отношении, грань → точка с рациональными координатами */
export function snapPick(pk, S, solid) {
  if (pk.type === 'point') return { ref: pk.ref, p: S.points.find((p) => p.ref === pk.ref).p, label: '' };
  if (pk.type === 'circ' || pk.type === 'gen') return snapRound(pk, S, solid);
  if (pk.type === 'edge') {
    const k = Math.round(pk.t * SNAP);
    if (k === 0 || k === SNAP) { const i = k ? pk.j : pk.i; return { ref: 'v' + i, p: S.verts[i], label: '' }; }
    const g = gcd(k, SNAP - k), m = k / g, n = (SNAP - k) / g;
    const a = S.verts[pk.i], b = S.verts[pk.j], t = k / SNAP;
    return {
      def: { t: 'ratio', a: 'v' + pk.i, b: 'v' + pk.j, m: String(m), n: String(n) },
      p: a.map((x, q) => x + (b[q] - x) * t),
      label: m === n ? `середина ${solid.names[pk.i]}${solid.names[pk.j]}` : `${solid.names[pk.i]}${solid.names[pk.j]} в отношении ${m} : ${n}`,
    };
  }
  const f = S.faces[pk.f], o = S.verts[f[0]];
  const e1 = S.verts[f[1]].map((x, q) => x - o[q]), e2 = S.verts[f[f.length - 1]].map((x, q) => x - o[q]);
  const w = pk.p.map((x, q) => x - o[q]);
  const a11 = dotF(e1, e1), a12 = dotF(e1, e2), a22 = dotF(e2, e2), b1 = dotF(w, e1), b2 = dotF(w, e2), det = a11 * a22 - a12 * a12;
  const u = Math.round(((b1 * a22 - b2 * a12) / det) * SNAP), v = Math.round(((b2 * a11 - b1 * a12) / det) * SNAP);
  return {
    def: { t: 'face', f: pk.f, u: `${u}/${SNAP}`, v: `${v}/${SNAP}` },
    p: o.map((x, q) => x + (e1[q] * u + e2[q] * v) / SNAP),
    label: `на грани ${solid.faceNames[pk.f]}`,
  };
}

/** То же для тела вращения: окружность основания — углы через 15°, образующая — двенадцатые доли */
function snapRound(pk, S, solid) {
  const ang = String(pk.k * ANGLE_STEP);
  const onRim = (base, p) => ({
    def: { t: 'circ', base, ang }, p,
    label: `${solid.shape === 'ball' ? 'экватор' : base ? 'окружность верхнего основания' : 'окружность нижнего основания'}, ${ang}°`,
  });
  if (pk.type === 'circ') return onRim(pk.base, pk.p);
  const k = Math.round(pk.t * SNAP);
  if (k === 0) return onRim(0, pk.a);
  if (k === SNAP) return solid.shape === 'cone' ? { ref: 'v1', p: S.verts[1], label: '' } : onRim(1, pk.b);
  const g = gcd(k, SNAP - k), m = k / g, n = (SNAP - k) / g;
  return {
    def: { t: 'gen', ang, m: String(m), n: String(n) },
    p: pk.a.map((x, q) => x + (pk.b[q] - x) * (k / SNAP)),
    label: `образующая ${ang}°, ${m} : ${n} от нижнего основания`,
  };
}
