// Точки пересечения. Как только прямая пересекает другую прямую или проходит через
// плоскость (грань, сечение, плоскость построения), в месте пересечения сразу ставится точка.
// Кандидатов ищем в числах с плавающей точкой — это быстро; саму точку считаем точно.
//
// Ссылка на такую точку — «id:x/A/B»: A — прямая (l0, l1…) или плоскость (p0…) построения id,
// B — то, с чем она пересекается: e3 — ребро фигуры, f2 — грань, l1/p0 — прямая или плоскость
// того же построения, i7#l0 — прямая или плоскость другого построения. По ссылке видно,
// от каких построений точка зависит (см. ownersOf в construct.js).
import { inApproxMode } from '../math/num.js';
import { add, sub, scale, dot, cross, len2, isZeroVec, toFloat } from '../math/vec.js';

const fsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const fdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const fat = (L, s) => [L.fP[0] + L.fu[0] * s, L.fP[1] + L.fu[1] * s, L.fP[2] + L.fu[2] * s];

/** Прямая через точки a, b; ranges — нарисованные куски в параметре s (точка fP + s·fu) */
function makeLine(a, b, fa, fb) {
  const fu = fsub(fb, fa);
  return { P: a, Q: b, fP: fa, fu, uu: fdot(fu, fu), ranges: [[0, 1]], ends: [fa, fb] };
}
const param = (L, x) => fdot(fsub(x, L.fP), L.fu) / L.uu;
const offLine = (L, x) => { const c = fcross(fsub(x, L.fP), L.fu); return Math.sqrt(fdot(c, c) / L.uu); };

function makePlane(n, d, fpts) {
  const fn = toFloat(n);
  return { n, d, fn, fd: d.toNumber(), nn: fdot(fn, fn), fpts };
}

/** Прямые и плоскости фигуры — с ними пересекаются построения */
export function crossRegistry(S) {
  const fv = S.verts.map(toFloat);
  const size = Math.max(1e-9, ...fv.flat().map(Math.abs));
  const G = { tol: size * 1e-7, lines: [], planes: [], fpos: new WeakMap() };
  S.edges.forEach(([i, j], k) => G.lines.push({ ...makeLine(S.verts[i], S.verts[j], fv[i], fv[j]), tag: `e${k}`, ids: [], name: S.names[i] + S.names[j] }));
  S.faces.forEach((f, k) => G.planes.push({ ...makePlane(S.planes[k].n, S.planes[k].d, f.map((i) => fv[i])), tag: `f${k}`, ids: [], name: `(${S.faceNames[k]})` }));
  return G;
}

/** Отрезки построения → прямые: куски одной прямой (отрезок и его продолжения) объединяем */
function itemLines(segs, tol) {
  const out = [];
  for (const s of segs || []) {
    const fa = toFloat(s.a), fb = toFloat(s.b), fu = fsub(fb, fa);
    if (fdot(fu, fu) <= tol * tol) continue;
    const g = out.find((L) => offLine(L, fa) <= tol && offLine(L, fb) <= tol);
    if (!g) { out.push(makeLine(s.a, s.b, fa, fb)); continue; }
    const r = [param(g, fa), param(g, fb)];
    g.ranges.push(r[0] < r[1] ? r : [r[1], r[0]]);
    g.ends.push(fa, fb);
  }
  return out;
}

/** Многоугольники построения (сечения, плоскости) → плоскости с точной нормалью */
function itemPlanes(polys) {
  const out = [];
  for (const pg of polys || []) {
    if (pg.pts.length < 3) continue;
    const fp = pg.pts.map(toFloat);
    // третья точка — самая далёкая от прямой через первые две: так нормаль заведомо не нулевая
    let best = -1, bestM = 0;
    for (let k = 2; k < fp.length; k++) {
      const c = fcross(fsub(fp[1], fp[0]), fsub(fp[k], fp[0])), m = fdot(c, c);
      if (m > bestM) { bestM = m; best = k; }
    }
    if (best < 0) continue;
    const n = cross(sub(pg.pts[1], pg.pts[0]), sub(pg.pts[best], pg.pts[0]));
    if (isZeroVec(n)) continue;
    out.push(makePlane(n, dot(n, pg.pts[0]), fp));
  }
  return out;
}

const inRanges = (L, s, tol) => { const e = tol / Math.sqrt(L.uu); return L.ranges.some(([a, b]) => s >= a - e && s <= b + e); };

/** Точка x внутри выпуклого многоугольника плоскости (или на его границе) */
function inPoly(Pl, x, tol) {
  const q = Pl.fpts, ln = Math.sqrt(Pl.nn);
  let pos = false, neg = false;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], e = fsub(q[(i + 1) % q.length], a), le = Math.hypot(...e);
    if (!le) continue;
    const s = fdot(fcross(e, fsub(x, a)), Pl.fn) / (le * ln);
    if (s > tol) pos = true; else if (s < -tol) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

/** Пересечение нарисованных частей двух прямых: { f — приближённо, exact() — точно } или null */
function hitLL(A, B, tol) {
  const w = fcross(A.fu, B.fu), ww = fdot(w, w);
  if (ww <= 1e-16 * A.uu * B.uu) return null; // параллельны
  const c = fsub(B.fP, A.fP);
  if (Math.abs(fdot(c, w)) / Math.sqrt(ww) > tol) return null; // скрещиваются
  const s = fdot(c, fcross(B.fu, w)) / ww, t = fdot(c, fcross(A.fu, w)) / ww;
  if (!inRanges(A, s, tol) || !inRanges(B, t, tol)) return null;
  return {
    f: fat(A, s),
    exact() {
      // P₁ + s·u₁ = P₂ + t·u₂  ⇒  s = ((P₂ − P₁) × u₂) · w / |w|², w = u₁ × u₂
      const u1 = sub(A.Q, A.P), u2 = sub(B.Q, B.P), wx = cross(u1, u2), cx = sub(B.P, A.P);
      if (isZeroVec(wx)) return null;
      // прямые должны лежать в одной плоскости; в приближённом режиме проверка на ноль ненадёжна — там верим числам
      if (!inApproxMode() && !dot(cx, wx).isZero()) return null;
      return add(A.P, scale(u1, dot(cx, cross(u2, wx)).div(len2(wx))));
    },
  };
}

/** Пересечение нарисованной части прямой L с многоугольником плоскости Pl */
function hitLP(L, Pl, tol) {
  const den = fdot(Pl.fn, L.fu);
  if (Math.abs(den) <= 1e-8 * Math.sqrt(Pl.nn * L.uu)) return null; // прямая параллельна плоскости
  const s = (Pl.fd - fdot(Pl.fn, L.fP)) / den;
  if (!inRanges(L, s, tol)) return null;
  const f = fat(L, s);
  if (!inPoly(Pl, f, tol)) return null;
  return {
    f,
    exact() {
      const u = sub(L.Q, L.P), dn = dot(Pl.n, u);
      if (dn.isZero()) return null;
      return add(L.P, scale(u, Pl.d.sub(dot(Pl.n, L.P)).div(dn)));
    },
  };
}

/** Уже отмеченная точка в том же месте (с точностью до допуска) */
function nearPoint(ctx, G, f) {
  for (const p of new Set(ctx.points.values())) {
    let q = G.fpos.get(p);
    if (!q) { q = toFloat(p.pos); G.fpos.set(p, q); }
    if (Math.hypot(q[0] - f[0], q[1] - f[1], q[2] - f[2]) <= G.tol) return p;
  }
  return null;
}

/** Как назвать прямую или плоскость в пояснении: «AC», «(KLM)» */
function nameOf(X, ctx, G) {
  if (X.name) return X.name;
  const names = [];
  for (const f of X.fpts || X.ends) {
    const nm = nearPoint(ctx, G, f)?.name;
    if (nm && !names.includes(nm)) names.push(nm);
  }
  if (X.fpts) return names.length >= 3 ? `(${names.join('')})` : `плоскость «${X.title}»`;
  return names.length >= 2 ? names[0] + names[1] : `прямая «${X.title}»`;
}

/**
 * После построения it: отмечает точки, где его прямые и плоскости пересекают рёбра, грани
 * и всё построенное раньше (и друг друга), и запоминает их для следующих построений.
 */
export function markCrossings(it, ctx, res, pool) {
  const G = ctx.cross, dr = res.draw || {}, title = res.title || it.kind;
  const lines = itemLines(dr.segs, G.tol).map((L, k) => ({ ...L, tag: `l${k}`, ids: [it.id], title }));
  const planes = itemPlanes(dr.polys).map((P, k) => ({ ...P, tag: `p${k}`, ids: [it.id], title }));
  const found = [];
  const mark = (A, B, hit) => {
    if (!hit) return;
    const ref = `${it.id}:x/${A.tag}/${B.tag}`;
    const old = nearPoint(ctx, G, hit.f);
    // совпала с уже отмеченной — новой точки нет, но ссылка ведёт к той же точке
    if (old) { ctx.points.set(ref, old); return; }
    const pos = hit.exact();
    if (!pos) return;
    const p = { ref, name: ctx.alloc(pool), pos, role: 'derived', item: it.id, auto: [...new Set([...A.ids, ...B.ids])] };
    ctx.points.set(ref, p);
    found.push([p, A, B]);
  };
  lines.forEach((A, k) => {
    for (const B of G.lines) mark(A, B, hitLL(A, B, G.tol));
    for (const B of lines.slice(0, k)) mark(A, B, hitLL(A, B, G.tol));
    for (const B of [...G.planes, ...planes]) mark(A, B, hitLP(A, B, G.tol));
  });
  for (const A of planes) for (const B of G.lines) mark(A, B, hitLP(B, A, G.tol));

  for (const L of lines) G.lines.push({ ...L, tag: `${it.id}#${L.tag}` });
  for (const P of planes) G.planes.push({ ...P, tag: `${it.id}#${P.tag}` });
  if (found.length) {
    const list = found.map(([p, A, B]) => `${p.name} = ${nameOf(A, ctx, G)} ∩ ${nameOf(B, ctx, G)}`).join('; ');
    res.notes = [...(res.notes || []), `${found.length > 1 ? 'Отмечены точки' : 'Отмечена точка'} пересечения: ${list}.`];
  }
}
