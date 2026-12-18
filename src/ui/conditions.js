// Условия задачи: «площадь сечения = 12» или «HA = √2» вместо размера — фигура подстраивается.
import { UNIT, fittable, unknownChoices, relevantItems, condsStatus, freeDeps } from '../geom/fit.js';
import { KINDS, specUnit, relabel, subscript } from '../geom/solids.js';
import { $, app, ui, refresh, commit, newId, nextColor } from './store.js';
import { COLORS } from './scene.js';
import { toast } from './notify.js';
import { solveInBackground } from './solver.js';
import { esc, helpHtml } from './util.js';
import { icon } from './icons.js';

/** Подсказка «Как …»: раскрытые пользователем остаются раскрытыми */
const help = (key, summary, body) => helpHtml(key, summary, body, ui.helpOpen.has(key));

// Величина из условия («площадь сечения = 12») + искомый размер. Условия хранятся в app.state.conds
// и решаются вместе при каждом изменении данных размеров; искомые размеры пишутся в app.state.spec.p.

let solvedKey = null, condError = null, solving = false;

/** Ключ всего, от чего зависит решение (без самих искомых — иначе решение меняло бы ключ) */
function condKey() {
  const unk = new Set(app.state.conds.map((c) => c.unknown));
  const { p, unitVal, ...rest } = app.state.spec;
  const known = Object.fromEntries(Object.entries(p).filter(([k]) => !unk.has(k)));
  return JSON.stringify([rest, known, app.state.conds.map((c) => [c.target, c.text, c.unknown]), relevantItems(app.state.items, app.state.conds).map((it) => [it.id, it.def, it.refs])]);
}

/**
 * Если изменились данные, заново подбирает искомые размеры — в фоне (solver.js): страница рисуется сразу
 * с прежними значениями и пометкой «подбираем», а когда ответ готов и данные не успели измениться — ещё раз.
 */
export function solveIfNeeded() {
  if (!app.state.conds?.length) { condError = null; solvedKey = null; solving = false; return; }
  if (app.sliding) return; // пока тянут ползунок, не решаем — решим, когда отпустят
  const key = condKey();
  if (key === solvedKey) return;
  solvedKey = key; solving = true;
  const { spec, items, conds } = app.state;
  solveInBackground(spec, items, conds).then((r) => {
    if (solvedKey !== key) return; // уже ищем для других данных
    if (!r) { solvedKey = null; solving = false; return; } // прерван подбором из формы — она перерисует сама
    if (condKey() !== key) return; // данные изменились, пока искали (тянут ползунок) — решим, когда отпустят
    solving = false;
    let changed = false;
    if (r.error) condError = r.error;
    else {
      condError = null;
      changed = JSON.stringify(r.spec) !== JSON.stringify(app.state.spec);
      app.state.spec = r.spec;
    }
    refresh(changed);
  });
}

/** Снимок того, от чего зависит подбор из формы: ответ для устаревших данных не применяем */
const taskKey = () => JSON.stringify([app.state.spec, app.state.items, app.state.conds, app.state.seq]);

// Незаданные («?») размеры, которые не ищутся ни одним условием: проверяем, какие ответы от них зависят
let depsKey = null, deps = null;
function unpairedFree() {
  if (app.solid?.round || app.specError) return [];
  const unk = new Set(app.state.conds.map((c) => c.unknown));
  const keys = KINDS[app.state.spec.kind].params(app.state.spec).map(([k]) => k);
  return (app.state.spec.free || []).filter((k) => keys.includes(k) && !unk.has(k));
}
export function updateDeps() {
  const keys = unpairedFree();
  if (!keys.length) { deps = null; depsKey = null; return; }
  if (app.sliding) return;
  const key = JSON.stringify([app.state.spec, app.state.conds, app.state.items.map((it) => [it.id, it.kind, it.def, it.refs])]);
  if (key === depsKey) return;
  depsKey = key;
  try { deps = freeDeps(app.state.spec, app.state.items, app.state.conds, keys); } catch { deps = null; }
}
const freeNames = () => unpairedFree().map((k) => `«${unknownLabel(k)}»`).join(', ');
export function depMark(key) {
  if (!deps?.has(key)) return '';
  return ` <span class="dep" title="Значение посчитано при текущем значении незаданного размера; при другом оно будет другим">зависит от ${esc(freeNames())}</span>`;
}

const fitKey = (owner, key) => `${owner}|${key}`;
const condOf = (key) => app.state.conds.find((c) => c.key === key);

export function fitBtn(owner, key, row) {
  if (app.solid.round || app.specError || !fittable(row)) return '';
  const k = fitKey(owner, key), c = condOf(k), on = ui.fit?.key === k;
  const title = c ? `Условие задачи: ${c.text} — изменить` : 'Задать это значение из условия задачи';
  return ` <button class="fitbtn${on ? ' on' : ''}${c ? ' has' : ''}" data-fitopen="${esc(k)}" data-deg="${row.deg}" data-word="${esc(String(row.k ?? '').split(/\s/)[0])}" title="${esc(title)}" aria-label="${esc(title)}">${icon(c ? 'pin' : 'pencil')}</button>`;
}

const rlNow = (t) => relabel(t, app.solid.defaultNames, app.solid.names);
function unknownLabel(u) {
  if (u === UNIT) return specUnit(app.state.spec) || 'масштаб';
  const ch = unknownChoices(app.state.spec).find(([k]) => k === u);
  return ch ? rlNow(ch[1]) : u;
}

/** Подпись величины условия: «Сечение (KLM): Площадь», «Объём фигуры» */
function condLabel(c) {
  const t = c.target;
  if (t.src === 'figure') {
    if (t.key === 'volume') return 'Объём фигуры';
    if (t.key === 'surface') return 'Площадь поверхности';
    return app.solid.info?.[+t.key.split(':')[1]]?.[0] || 'Величина фигуры';
  }
  const res = app.ctx.results.get(t.id);
  const row = res?.rows[t.idx];
  return `${res?.title || 'Построение'}: ${(row?.k ?? t.word).replace(/^Угол φ$/, 'угол')}`;
}

function freeNote() {
  const keys = unpairedFree();
  if (!keys.length) return '';
  const vals = keys.map((k) => `${esc(unknownLabel(k))} = ${esc(app.state.spec.p[k])}`).join(', ');
  return `<p class="fine freenote">Не задано (?): взято ${vals}. ${deps === null ? 'Проверить, какие ответы от этого зависят, не удалось.' : deps.size ? 'Ответы с пометкой «зависит от …» при другом значении будут другими; остальные от него не зависят.' : 'Ни один ответ от этого размера не зависит.'}</p>`;
}

export function condsHtml() {
  if (app.solid.round) return '';
  return condsList() + givenForm() + freeNote();
}

// ── «Дано» текстом: «HA = √2, HC = 4», «V = 36» ──

function givenForm() {
  const g = ui.given;
  return `<form class="given" data-givenform>
    <label class="field"><span>Дано из условия — текстом</span><input data-given value="${esc(g.text)}" placeholder="HA = √2, HC = 4" spellcheck="false" autocomplete="off"></label>
    <button type="submit"${g.busy ? ' disabled' : ''}>${g.busy ? 'Ищем…' : 'Добавить'}</button>
    ${g.err ? `<p class="err">${esc(g.err)}</p>` : ''}
    ${help('given', 'Как записать условие', '<p class="fine">Отрезок — по именам точек на чертеже (<code>HA = √2</code>, <code>SC = 5</code>), объём — <code>V = 36</code>. Нужной точки нет — сначала постройте её (например, перпендикуляр BH). Неизвестные размеры выбираются сами: сначала отмеченные знаком <code>?</code>, потом высота, сторона…</p>')}
  </form>`;
}

/** «HA» → [точка H, точка A] по именам точек на чертеже (самые длинные имена — первыми) */
function pointsByName(src) {
  const pts = [...new Set(app.ctx.points.values())];
  const names = [...new Set(pts.map((p) => p.name))].sort((a, b) => b.length - a.length);
  const str = src.replace(/\s+/g, '').replace(/(\p{L})(\d+)/gu, (_, l, d) => l + subscript(d));
  const out = [];
  for (let i = 0; i < str.length;) {
    const nm = names.find((n) => str.startsWith(n, i));
    if (!nm) {
      const rest = str.slice(i).match(/^\p{L}[₀-₉']*/u)?.[0] || str[i];
      throw new Error(`Точки «${rest}» на чертеже нет — сначала постройте её (например, перпендикуляр или точку на ребре).`);
    }
    out.push(pts.find((p) => p.name === nm));
    i += nm.length;
  }
  return out;
}

/** Порядок, в котором выбираем неизвестное для нового условия */
function pickUnknown(taken) {
  const free = new Set(app.state.spec.free || []);
  const ch = unknownChoices(app.state.spec).map(([k]) => k).filter((k) => !taken.has(k));
  return ch.find((k) => free.has(k)) || ch.find((k) => k === UNIT) || ch.find((k) => k === 'h' || k === 'l') || ch[0];
}

async function addGiven() {
  const g = ui.given;
  if (g.busy) return;
  const parts = g.text.split(/[;\n]|,\s*(?=[^,=]+=)|\s+и\s+/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) { g.err = 'Введите, например, «HA = √2».'; return refresh(); }
  const items = app.state.items.map((it) => ({ ...it }));
  let conds = [...app.state.conds];
  let seq = app.state.seq, color = nextColor();
  try {
    for (const part of parts) {
      const m = /^(.+?)=(.+)$/.exec(part);
      if (!m) throw new Error(`«${part}»: нужна запись вида «HA = √2».`);
      const left = m[1].trim(), text = m[2].trim();
      let target, deg, key;
      if (/^(V|объ[её]м)$/i.test(left)) { target = { src: 'figure', key: 'volume' }; deg = 3; key = fitKey('figure', 'volume'); }
      else if (/^(Sполн|Sпов|S_?полн)$/i.test(left)) { target = { src: 'figure', key: 'surface' }; deg = 2; key = fitKey('figure', 'surface'); }
      else {
        const pts = pointsByName(left);
        if (pts.length !== 2) throw new Error(`«${left}»: нужен отрезок из двух точек, например HA.`);
        if (pts[0] === pts[1]) throw new Error(`«${left}»: концы отрезка совпадают.`);
        const refs = pts.map((p) => p.ref);
        let it = items.find((x) => x.kind === 'dist' && ((x.refs[0] === refs[0] && x.refs[1] === refs[1]) || (x.refs[0] === refs[1] && x.refs[1] === refs[0])));
        if (!it) { it = { id: 'i' + seq++, kind: 'dist', color: color++ % COLORS.length, refs }; items.push(it); }
        target = { src: 'item', id: it.id, idx: 0, word: 'Длина' }; deg = 1; key = fitKey(it.id, '0');
      }
      const old = conds.find((c) => c.key === key);
      const taken = new Set(conds.filter((c) => c !== old).map((c) => c.unknown));
      const unknown = old?.unknown || pickUnknown(taken);
      if (!unknown) throw new Error('Все размеры фигуры уже ищутся по другим условиям — новому условию нечего искать.');
      const cond = { id: old?.id || 'c' + seq++, key, deg, text, unknown, target };
      conds = old ? conds.map((c) => (c === old ? cond : c)) : [...conds, cond];
    }
  } catch (e) { g.err = e.message; return refresh(); }
  g.busy = true; refresh();
  const before = taskKey();
  const r = await solveInBackground(app.state.spec, items, conds);
  g.busy = false;
  if (!r || ui.given !== g || taskKey() !== before) return refresh(); // пока искали, задачу изменили — ответ устарел
  if (r.error) { g.err = r.error; return refresh(); }
  commit();
  app.state.items = items; app.state.conds = conds; app.state.seq = seq; app.state.spec = r.spec;
  ui.given = { text: '', err: '' };
  refresh(true);
  toast('Найдено: ' + conds.map((c) => `${unknownLabel(c.unknown)} = ${c.unknown === UNIT ? app.state.spec.unitVal : app.state.spec.p[c.unknown]}`).join(', '));
}

document.addEventListener('input', (e) => { if ('given' in e.target.dataset) { ui.given.text = e.target.value; ui.given.err = ''; } });
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-givenform]')) return;
  e.preventDefault();
  addGiven().then(() => $('[data-given]')?.focus());
});

function condsList() {
  const conds = app.state.conds || [];
  if (!conds.length) return `<div class="conds"><h4>Условия задачи</h4><p class="fine">Дано не размер, а площадь сечения, расстояние, угол или объём? Нажмите ${icon('pencil', 'inline')} рядом с величиной или впишите её ниже — фигура подстроится, остальные размеры останутся как есть.</p></div>`;
  const status = condError ? condsStatus(app.state.spec, app.state.items, app.state.conds) : conds.map(() => true);
  const found = conds.map((c) => `${esc(unknownLabel(c.unknown))} = <b>${esc(c.unknown === UNIT ? app.state.spec.unitVal || '?' : app.state.spec.p[c.unknown] ?? '?')}</b>`).join(', ');
  return `<div class="conds"><h4>Условия задачи</h4><ul>${conds.map((c, i) => `<li class="${status[i] ? 'ok' : 'bad'}"><span class="cstat" aria-hidden="true">${icon(status[i] ? 'check' : 'x')}</span><span>${esc(condLabel(c))} = <b>${esc(c.deg === 'angle' && /^\d+$/.test(c.text.trim()) ? c.text.trim() + '°' : c.text)}</b></span><button data-conddel="${esc(c.id)}" class="ib" title="Удалить условие" aria-label="Удалить условие">${icon('x')}</button></li>`).join('')}</ul>`
    + `<p class="fine">Ищем: ${found}${conds.length > 1 ? ' — все условия решаются вместе' : ''}.</p>`
    + (solving ? '<p class="fine">Подбираем размеры под условия…</p>' : '')
    + (condError ? `<p class="err">${esc(condError)}</p>` : '')
    + '</div>';
}

export function fitForm(owner) {
  const f = ui.fit;
  if (!f || f.owner !== owner) return '';
  const angle = f.deg === 'angle';
  const taken = new Set(app.state.conds.filter((c) => c.key !== f.key).map((c) => c.unknown));
  const choices = unknownChoices(app.state.spec).filter(([k]) => !taken.has(k) && !(k === UNIT && (angle || f.deg === '0')));
  const free = new Set(app.state.spec.free || []);
  if (!choices.find(([k]) => k === f.unknown)) f.unknown = (choices.find(([k]) => free.has(k)) || choices.find(([k]) => k === 'h' || k === 'l') || choices.find(([k]) => k === UNIT) || choices[0])?.[0];
  const editing = !!condOf(f.key);
  const ph = angle ? '60 или tg = 2' : 'например, 12 или 6√3';
  return `<form class="fit" data-fitform>
    <label class="field"><span>${angle ? 'Угол по условию (в градусах или значение функции)' : 'Значение по условию задачи'}</span><input data-fitval value="${esc(f.text)}" placeholder="${esc(ph)}" spellcheck="false" autocomplete="off"></label>
    ${choices.length ? `<label class="field"><span>Какой размер неизвестен (его и найдём)</span><select data-fitmode>${choices.map(([k, t]) => `<option value="${esc(k)}"${k === f.unknown ? ' selected' : ''}>${esc((k === UNIT ? t : rlNow(t)) + (free.has(k) ? ' (?)' : ''))}</option>`).join('')}</select></label>`
    : '<p class="err">Все размеры уже ищутся по другим условиям — удалите одно из них или задайте размер вручную.</p>'}
    <div class="row">${choices.length ? `<button type="submit"${f.busy ? ' disabled' : ''}>${f.busy ? 'Ищем…' : editing ? 'Сохранить' : 'Добавить условие'}</button>` : ''}${editing ? '<button type="button" data-fitdel>Удалить</button>' : ''}<button type="button" data-fitcancel>Отмена</button></div>
    ${f.err ? `<p class="err">${esc(f.err)}</p>` : ''}
    <p class="fine">Остальные размеры — данные: они не меняются. Можно добавить несколько условий, у каждого — своё неизвестное.</p>
  </form>`;
}

/** Перерисовать с открытой формой условия и вернуть в неё фокус */
function renderFit() { refresh(); $('[data-fitform] [data-fitval]')?.focus(); }

async function applyFit() {
  const f = ui.fit;
  if (!f || !f.unknown || f.busy) return;
  const [owner, key] = f.key.split('|');
  const old = condOf(f.key);
  const cond = {
    id: old?.id || newId(), key: f.key, deg: f.deg === 'angle' ? 'angle' : +f.deg, text: f.text.trim(), unknown: f.unknown,
    target: owner === 'figure' ? { src: 'figure', key } : { src: 'item', id: owner, idx: +key, word: f.word },
  };
  const conds = old ? app.state.conds.map((c) => (c === old ? cond : c)) : [...app.state.conds, cond];
  f.busy = true; renderFit();
  const before = taskKey();
  const r = await solveInBackground(app.state.spec, app.state.items, conds);
  f.busy = false;
  if (!r || ui.fit !== f || taskKey() !== before) return renderFit(); // форму закрыли или задачу изменили — ответ устарел
  if (r.error) { f.err = r.error; renderFit(); return; }
  commit();
  app.state.spec = r.spec;
  app.state.conds = conds;
  ui.fit = null;
  refresh(true);
  toast(`${unknownLabel(cond.unknown)} = ${cond.unknown === UNIT ? app.state.spec.unitVal : app.state.spec.p[cond.unknown]}`);
}

function removeCond(pred) {
  commit();
  app.state.conds = app.state.conds.filter((c) => !pred(c));
  ui.fit = null;
  refresh(true);
}

document.addEventListener('click', (e) => {
  const open = e.target.closest('[data-fitopen]');
  if (open) {
    const key = open.dataset.fitopen, c = condOf(key);
    ui.fit = ui.fit?.key === key ? null : { key, owner: key.split('|')[0], deg: open.dataset.deg, word: open.dataset.word, text: c?.text || '', unknown: c?.unknown || null, err: '' };
    renderFit();
  } else if (e.target.closest('[data-fitcancel]')) { ui.fit = null; renderFit(); }
  else if (e.target.closest('[data-fitdel]')) { const k = ui.fit.key; removeCond((c) => c.key === k); }
  else if (e.target.closest('[data-conddel]')) { const id = e.target.closest('[data-conddel]').dataset.conddel; removeCond((c) => c.id === id); }
});
document.addEventListener('input', (e) => { if (ui.fit && 'fitval' in e.target.dataset) { ui.fit.text = e.target.value; ui.fit.err = ''; } });
document.addEventListener('change', (e) => { if (ui.fit && 'fitmode' in e.target.dataset) { ui.fit.unknown = e.target.value; ui.fit.err = ''; } });
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-fitform]')) return;
  e.preventDefault();
  applyFit();
});

