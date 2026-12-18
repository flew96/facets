// Левая панель: фигура и её размеры, ползунки, обозначения вершин, объём и площадь
import { fmtNum, fmtVal, fmtApprox, valToNumber, isPlain, parseNum, parseDim, unitStr } from '../math/num.js';
import { KINDS, BASES, SCALARS, DEFAULT_PARAMS, defaultSpec, specUnit, parseNames, relabel, harmonize } from '../geom/solids.js';
import { UNIT } from '../geom/fit.js';
import { $, app, ui, refresh, commit, resetUi } from './store.js';
import { fitBtn, fitForm, depMark, condsHtml } from './conditions.js';
import { toast } from './notify.js';
import { esc, helpHtml } from './util.js';
import { icon } from './icons.js';

/** Подсказка «Как …»: раскрытые пользователем остаются раскрытыми */
const help = (key, summary, body) => helpHtml(key, summary, body, ui.helpOpen.has(key));

// ─────────────────────────────── левая панель ───────────────────────────────

/** Числовое значение размера для положения ползунка (сам размер остаётся точным); для «3a/2» — множитель 1,5 */
function approxOf(raw) { try { return parseDim(raw).v.toNumber(); } catch { return NaN; } }

/**
 * При переключении «высота ↔ боковое ребро» новое поле заполняем значением,
 * которое было у текущей фигуры, — пирамида на чертеже не меняется.
 */
function keepShape(mode) {
  const p = { ...app.state.spec.p };
  if (app.specError || !app.solid.info?.length) return p;
  const u = app.solid.unit || '';
  if (mode === 'edge') {
    const [, l] = app.solid.info[0];
    if (l.t) p.l = fmtNum(l, u); // точное число (не «неупрощаемый корень»)
  } else p.h = fmtNum(app.solid.params.h, u);
  return p;
}

/** Ползунок шагает по «хорошим» дробям, поэтому значения остаются точными */

function sliderHtml(key, mode, raw, label, unit) {
  const v = approxOf(raw);
  const [min, max, step] = mode === 'any' ? [-10, 10, 0.25] : key === 'k' ? [0.05, 2, 0.05] : [0.25, 12, 0.25];
  const hi = Number.isFinite(v) ? Math.max(max, Math.ceil(v)) : max, lo = Number.isFinite(v) ? Math.min(min, Math.floor(v)) : min;
  return `<input type="range" data-slide="${key}" min="${mode === 'any' ? lo : min}" max="${hi}" step="${step}" value="${Number.isFinite(v) ? v : min}" aria-label="${esc(label)}: ${unit ? `ползунок множителя при ${unit}` : 'ползунок'}"${unit ? ` title="Множитель при ${unit}"` : ''}>`;
}

export function renderFigure() {
  const s = app.state.spec, k = KINDS[s.kind];
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`;
  const unit = specUnit(s);
  // подписи полей — с именами вершин, которые выбрал пользователь
  const fresh = !app.specError && app.solid.from === s && !k.round;
  const rl = (t) => (fresh ? relabel(t, app.solid.defaultNames, app.solid.names) : t);
  let html = `<label class="field"><span>Фигура</span><select data-spec="kind">${Object.entries(KINDS).map(([v, x]) => opt(v, x.title, s.kind)).join('')}</select></label>`;
  if (k.bases) html += `<label class="field"><span>Основание</span><select data-spec="base">${k.bases.map((b) => opt(b, BASES[b].title, s.base)).join('')}</select></label>`;
  if (k.tilt) html += `<label class="field"><span>Боковые рёбра</span><select data-spec="tilt">${opt('right', 'перпендикулярны основанию (прямая)', s.tilt || 'right')}${opt('oblique', 'наклонные (наклонная призма)', s.tilt)}</select></label>`;
  if (k.hmode) html += `<label class="field"><span>Высоту задаём</span><select data-spec="hmode">${opt('h', 'высотой', s.hmode || 'h')}${opt('edge', 'боковым ребром', s.hmode)}</select></label>`;
  if (k.apex) {
    const n = !app.specError && app.solid.from === s ? app.solid.baseSize : { tri: 3, rtri: 3, tri3: 3, hex: 6 }[s.base] || 4;
    const centerName = s.base === 'rtri' ? 'в середину гипотенузы' : ['tri3', 'trap', 'poly'].includes(s.base) ? 'в центроид вершин основания' : 'в центр основания';
    const who = s.kind === 'frustum' ? 'Вершина полной пирамиды проецируется' : rl('Вершина S проецируется');
    const vn = fresh ? app.solid.names : [...'ABCDEFGH'];
    html += `<label class="field"><span>${who}</span><select data-spec="apex">${opt('center', centerName, s.apex)}${vn.slice(0, n).map((c, i) => opt(String(i), `в вершину ${c}`, s.apex)).join('')}${opt('custom', 'в произвольную точку (x; y)', s.apex)}</select></label>`;
  }
  const unknown = new Set((app.state.conds || []).map((c) => c.unknown));
  html += '<div class="params">' + k.params(s).map(([key, label, mode]) => {
    const raw = s.p[key] ?? DEFAULT_PARAMS[key];
    if (!unknown.has(key) && mode !== 'pts' && (s.free || []).includes(key)) {
      return `<label class="field free"><span>${esc(rl(label))}</span><input data-param="${key}" value="?" spellcheck="false" autocomplete="off" title="Размер не задан. Введите число, чтобы задать его"><small>не задано · сейчас ${esc(raw)}</small></label>`;
    }
    if (unknown.has(key)) {
      return `<label class="field solved"><span>${esc(rl(label))}</span><input data-param="${key}" value="${esc(raw)}" readonly title="Находится из условия задачи — чтобы задать вручную, удалите условие"><small>ищем из условия</small></label>`;
    }
    return mode === 'pts'
      ? `<label class="field wide"><span>${esc(rl(label))}</span><textarea data-param="${key}" rows="3" spellcheck="false">${esc(raw)}</textarea></label>`
      : `<label class="field"><span>${esc(rl(label))}</span><input data-param="${key}" value="${esc(raw)}" spellcheck="false" autocomplete="off">${sliderHtml(key, mode, raw, label, SCALARS.includes(key) ? null : unit)}</label>`;
  }).join('') + '</div>';
  html += help('sizes', 'Как вводить размеры', `<p class="fine">Неизвестный размер — знак <code>?</code>: его найдёт условие задачи (${icon('pencil', 'inline')}), а если условия нет, ответы, которые от него зависят, будут помечены.</p>`
    + '<p class="fine">Размеры можно вводить точно: <code>3/2</code>, <code>2√3</code>, <code>sqrt(2)</code> — или буквой: <code>a</code>, <code>2a</code>, <code>a/2</code>, <code>a√3</code>. С буквой все размеры должны быть пропорциональны ей, а ответы получатся в виде <code>a√3/2</code>, <code>a²√3/4</code>.</p>');
  if (unit) html += `<p class="fine">Ползунки меняют множитель при ${esc(unit)}.</p>`;
  if (unit && unknown.has(UNIT) && s.unitVal) html += `<p class="fine solvedline">Из условия: <b>${esc(unit)} = ${esc(s.unitVal)}</b> — ответы ниже посчитаны при этом значении.</p>`;
  if (!k.round) {
    const names = fresh ? app.solid.names : [];
    const shown = names.every((x) => x.length === 1) ? names.join('') : names.join(' ');
    html += `<label class="field"><span>Обозначения вершин</span><input data-names value="${esc(shown)}" spellcheck="false" autocomplete="off" aria-describedby="names-help"></label>`
      + help('names', 'Как обозначать вершины', '<p class="fine" id="names-help">По порядку, например <code>ABCD</code> вместо <code>ABCS</code>; с индексами — через пробел: <code>A B C A1 B1 C1</code>. Пустое поле — обозначения по умолчанию.</p>');
  }
  $('#figure').innerHTML = html;
}

function valHtml(v, deg) {
  const u = unitStr(app.solid.unit, deg);
  return `<b>${esc(fmtVal(v, u))}</b>${isPlain(v) ? '' : ` <span class="approx">≈ ${fmtApprox(valToNumber(v))}${u ? '·' + esc(u) : ''}</span>`}`;
}

export function renderFigureInfo() {
  $('#figure-info').innerHTML = app.specError
    ? `<p class="err">${esc(app.specError)}</p>`
    : `<dl><dt>Объём</dt><dd>${valHtml(app.solid.volume, 3)}${fitBtn('figure', 'volume', { val: app.solid.volume, deg: 3 })}${depMark('figure|volume')}</dd><dt>Площадь поверхности</dt><dd>${valHtml(app.solid.surface, 2)}${fitBtn('figure', 'surface', { val: app.solid.surface, deg: 2 })}${depMark('figure|surface')}</dd>${(app.solid.info || []).map(([k, v, deg], i) => `<dt>${esc(k)}</dt><dd>${valHtml(v, deg)}${deg ? fitBtn('figure', 'info:' + i, { val: v, deg }) : ''}${depMark('figure|info:' + i)}</dd>`).join('')}</dl>`
      + fitForm('figure')
      + condsHtml()
      + (app.solid.unit ? `<p class="fine">Размеры заданы буквой: считаем, что ${esc(app.solid.unit)} > 0 — произвольная положительная длина. Ответы точны при любом таком ${esc(app.solid.unit)}.</p>` : '')
      + (app.solid.baseCoords && (app.state.spec.apex === 'custom' || app.state.spec.tilt === 'oblique' || app.state.spec.base === 'poly')
        ? `<p class="fine coords">Координаты основания: ${esc(app.solid.baseCoords)}</p>` : '');
}

// ──────────────────────────────── события ────────────────────────────────

// Ползунок: фигура перестраивается на лету, в историю отмены попадает одно движение целиком
$('#figure').addEventListener('input', (e) => {
  const key = e.target.dataset.slide;
  if (!key) return;
  if (!app.sliding) { commit(); app.sliding = true; }
  const value = fmtNum(parseNum(e.target.value), SCALARS.includes(key) ? '' : specUnit(app.state.spec) || '');
  app.state.spec = { ...app.state.spec, p: { ...app.state.spec.p, [key]: value } };
  $(`#figure [data-param="${key}"]`).value = value;
  refresh();
});

$('#figure').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.slide) { app.sliding = false; if (app.state.conds.length) refresh(true); return; }
  if (t.dataset.param && t.dataset.param !== 'pts') {
    const sl = $(`#figure [data-slide="${t.dataset.param}"]`), v = approxOf(t.value);
    if (sl && Number.isFinite(v)) { sl.max = Math.max(+sl.max, Math.ceil(v)); sl.min = Math.min(+sl.min, Math.floor(v)); sl.value = v; }
  }
  if ('names' in t.dataset) {
    let names;
    try {
      if (app.specError) throw new Error('сначала исправьте размеры фигуры');
      names = parseNames(t.value);
      if (names) {
        const n = app.solid.defaultNames.length;
        if (names.length !== n) throw new Error(`нужно ${n} имён — по одному на каждую вершину, а введено ${names.length}`);
        const dup = names.find((x, i) => names.indexOf(x) !== i);
        if (dup) throw new Error(`имя ${dup} повторяется`);
        const taken = app.state.items.find((it) => it.kind === 'point' && names.includes(it.name));
        if (taken) throw new Error(`имя ${taken.name} уже носит построенная точка — переименуйте её или выберите другое`);
      }
    } catch (err) {
      toast(`Обозначения вершин: ${err.message}`);
      t.value = app.solid.names.every((x) => x.length === 1) ? app.solid.names.join('') : app.solid.names.join(' ');
      return;
    }
    commit();
    app.state.spec = { ...app.state.spec, names: names || undefined };
    refresh(true);
    return;
  }
  if (t.dataset.spec) {
    commit();
    const key = t.dataset.spec;
    if (key === 'kind') app.state.spec = { ...defaultSpec(t.value), p: app.state.spec.p };
    else if (key === 'hmode') app.state.spec = { ...app.state.spec, hmode: t.value, p: keepShape(t.value) };
    else app.state.spec = { ...app.state.spec, [key]: t.value };
    if (key === 'kind' || key === 'base') { app.state.items = []; app.state.conds = []; resetUi(); }
    if (key === 'base') { app.state.spec.apex = 'center'; delete app.state.spec.names; delete app.state.spec.free; }
    app.state.spec = harmonize(app.state.spec);
    ui.tool = null; ui.picked = [];
    refresh(true);
  } else if (t.dataset.param) {
    commit();
    const key = t.dataset.param, v = t.value.trim();
    const free = new Set(app.state.spec.free || []), wasFree = free.has(key);
    if (v === '?' && key !== 'pts') {
      free.add(key);
      app.state.spec = { ...app.state.spec, free: [...free] };
      return refresh(true);
    }
    free.delete(key);
    app.state.spec = { ...app.state.spec, free: free.size ? [...free] : undefined, p: { ...app.state.spec.p, [key]: v } };
    if (wasFree) return refresh(true);
    // если у основания стало другое число вершин, старые построения к новой фигуре не относятся
    const before = app.solid.verts.length;
    refresh();
    if (!app.specError && app.solid.verts.length !== before) { app.state.items = []; app.state.conds = []; delete app.state.spec.names; resetUi(); refresh(true); }
  }
});

// раскрытые подсказки помним между перерисовками (toggle не всплывает — слушаем на перехвате)
for (const box of [$('#figure'), $('#figure-info')]) {
  box.addEventListener('toggle', (e) => {
    const key = e.target.dataset?.help;
    if (key) e.target.open ? ui.helpOpen.add(key) : ui.helpOpen.delete(key);
  }, true);
}
