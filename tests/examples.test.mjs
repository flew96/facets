// Каждый готовый пример из выпадающего списка должен строиться без ошибок — и давать верные ответы
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/ui/examples.js';
import { buildSolid } from '../src/geom/solids.js';
import { evaluate } from '../src/geom/construct.js';
import { evaluateRound } from '../src/geom/round.js';
import { solveConds, condsStatus, buildSpec } from '../src/geom/fit.js';
import { fmtVal } from '../src/math/num.js';

/**
 * Ответы, выведенные вручную (не скопированные из программы). Ключ — начало названия примера;
 * V — объём фигуры, остальное — [вид построения, строка результата, значение].
 */
const ANSWERS = {
  // a = 2, сечение через середины трёх рёбер — правильный шестиугольник со стороной a√2/2:
  // S = (3√3/2)·2 = 3√3, P = 6√2; плоскость проходит через центр куба и делит его пополам
  'Куб: сечение через середины': { V: '8', rows: [['section', 'Площадь', '3√3'], ['section', 'Периметр', '6√2'], ['section', 'V₁ : V₂', '1 : 1']] },
  // то же с ребром a; расстояние между скрещивающимися диагоналями граней — a/√3, угол — 60° (треугольник AB₁D₁ правильный)
  'Куб с ребром a': { rows: [['section', 'Площадь', '3a²√3/4'], ['section', 'Периметр', '3a√2'], ['commonPerp', 'Расстояние HH₁', 'a√3/3'], ['angleLL', 'Угол φ', '60°']] },
  // S(2; 2; 6), K = SA·⅓, L — середина SB, M = SC·⅔ → плоскость 2x + y + 3z = 16, она режет SD при SN = ⅖SD.
  // Проекция KLMN на основание — 18/5, площадь 18/5 · √14/3 = 6√14/5; расстояние от S — 8/√14, отсюда V₁ = 16/5
  'Пирамида: сечение методом следов': { V: '32', rows: [['section', 'Площадь', '6√14/5'], ['section', 'V₁ (часть с вершиной S)', '16/5'], ['section', 'V₁ : V₂', '1 : 9']] },
  'Куб: расстояние и угол': { rows: [['commonPerp', 'Расстояние HH₁', '√3/3'], ['angleLL', 'Угол φ', '60°']] },
  // a = 2: r = a√6/12, R = a√6/4, V = a³√2/12
  'Правильный тетраэдр': { V: '2√2/3', rows: [['sphereIn', 'Радиус r', '√6/6'], ['sphereOut', 'Радиус R', '√6/2']] },
  // ромб с диагоналями 8 и 6, высота 3: V = 24·3; около ромба нельзя описать окружность, в него вписать можно,
  // но высота 3 ≠ диаметру вписанной окружности 2·(4·3/5) — сфер нет
  'Призма с ромбом': { V: '72', absent: ['sphereIn', 'sphereOut'] },
  // основание (0;0), (4;0), (5;3), (1;4) — площадь 29/2; S над (2; 1) на высоте 3: HC = √13, SC = √22, sin φ = 3/√22
  'Произвольная пирамида': { V: '29/2', rows: [['perpPlane', 'Расстояние SH', '3'], ['angleLP', 'sin φ', '3√22/22']] },
  // r = 3, h = 4, l = 5: осевое сечение 6·4/2 = 12, P = 16; r = S/p = 12/8, R = abc/4S = 150/48
  'Конус 3–4–5': { V: '12π', rows: [['axial', 'Площадь', '12'], ['axial', 'Периметр', '16'], ['rSphereIn', 'Радиус r', '3/2'], ['rSphereOut', 'Радиус R', '25/8']] },
  // r = 2, h = 3, K и L на окружности под 0° и 90°: хорда 2√2, сечение 2√2 × 3
  'Цилиндр: сечение, параллельное оси': { V: '12π', rows: [['chord', 'Площадь', '6√2'], ['chord', 'Периметр', '6 + 4√2']] },
  // r = 4, r₁ = 1, h = 4: образующая 5 = r + r₁, шар радиуса h/2; трапеция (8 + 2)/2·4 = 20, P = 8 + 2 + 5 + 5
  'Усечённый конус': { V: '28π', rows: [['axial', 'Площадь', '20'], ['axial', 'Периметр', '20'], ['rSphereIn', 'Радиус r', '2']] },
  // R = 5, d = 3: радиус круга 4; малый сегмент высотой 2 — π·2²·(15 − 2)/3 = 52π/3
  'Шар радиуса 5': { V: '500π/3', rows: [['level', 'Радиус', '4'], ['level', 'Площадь', '16π'], ['level', 'V₂ (сегмент с точкой B)', '52π/3'], ['level', 'V₁ : V₂', '112 : 13']] },
  // квадрат a, высота h: HA = a²/√(4h² + a²), HC² = 4h²a²/(4h² + a²) + a² → a = 3, h = 3√14/4, BH = 2ha/√(4h² + a²) = √7
  'Пирамида SABCD': { V: '9√14/4', rows: [['perpPlane', 'Расстояние BH', '√7'], ['dist', 'Длина', '√2'], ['dist', 'Длина', '4']] },
  // AB = 30, SA = 28: R = 10√3, h = √(784 − 300) = 22. M, N — середины SA, SB; плоскость ⟂ основанию
  // делит медиану CE в отношении 5 : 1, сечение — трапеция 15 и 25 высотой 11; CP = ⅚·15√3, V = 220·CP/3
  'Пирамида SABC: AB = 30': { V: '1650√3', rows: [['perpPlane', 'Расстояние MH', '11'], ['section', 'Площадь', '220'], ['linePlane', 'CP : PE', '5 : 1'], ['pyrVol', 'Объём', '2750√3/3']] },
  // M(0; 0; 3), N(6; 0; 3), C(3; 3√3; 0) → плоскость y + √3·z = 3√3; C₁(3; 3√3; 4) от неё на 4√3/2;
  // ось OO₁ пересекает её при z = 2 — посередине, в центроиде CMN
  'Призма ABCA₁B₁C₁': { V: '36√3', rows: [['perpPlane', 'Расстояние C₁H', '2√3'], ['linePlane', 'OG : GO₁', '1 : 1']] },
  // a = 2, AK = ½: сечение ∥ (BDD₁) — прямоугольник (√2/2) × 2, отсечённая призма ½·½·½·2 = ¼
  'Куб: сечение, параллельное диагональной': { rows: [['secPar', 'Площадь', '√2'], ['secPar', 'Периметр', '4 + √2'], ['secPar', 'V₂ (часть с вершиной A)', '1/4']] },
};

for (const ex of EXAMPLES) {
  test(`пример: ${ex.title}`, () => {
    let spec = ex.state.spec;
    const items = ex.state.items, conds = ex.state.conds || [];
    if (conds.length) {
      const r = solveConds(spec, items, conds);
      assert.equal(r.error, undefined, r.error);
      spec = r.spec;
      assert.ok(condsStatus(spec, items, conds).every(Boolean), 'не все условия выполнены');
    }
    const S = buildSolid(buildSpec(spec, conds));
    const ctx = (S.round ? evaluateRound : evaluate)(S, items);
    for (const it of items) {
      const res = ctx.results.get(it.id);
      assert.ok(res, `нет результата для ${it.id}`);
      assert.equal(res.error, undefined, `${it.id} (${it.kind}): ${res.error}`);
    }
    if (ex.steps) assert.ok(items.some((it) => it.id === ex.steps), 'шаги ссылаются на несуществующее построение');

    const key = Object.keys(ANSWERS).find((k) => ex.title.startsWith(k));
    assert.ok(key, 'для примера не записаны ответы — добавьте их в ANSWERS');
    const ans = ANSWERS[key];
    if (ans.V) assert.equal(fmtVal(S.volume, S.unit ? S.unit + '³' : ''), ans.V, 'объём фигуры');
    for (const [kind, k, v] of ans.rows || []) {
      const got = items.filter((it) => it.kind === kind).map((it) => ctx.results.get(it.id).rows.find((r) => r.k === k)?.v);
      assert.ok(got.includes(v), `${kind}: «${k}» = ${v}, а получено ${got.join(' / ') || 'ничего'}`);
    }
    for (const kind of ans.absent || []) {
      const it = items.find((x) => x.kind === kind);
      assert.ok(ctx.results.get(it.id).absent, `${kind}: должно быть «не существует»`);
    }
  });
}

test('ответы записаны только для существующих примеров', () => {
  for (const k of Object.keys(ANSWERS)) assert.ok(EXAMPLES.some((ex) => ex.title.startsWith(k)), k);
});
