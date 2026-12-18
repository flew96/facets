// Точка входа: загрузка задачи, пересчёт и перерисовка, отмена и повтор, файлы, ссылки, клавиши.
// Панели живут в своих модулях: figure.js, tools.js, results.js, conditions.js; общее состояние — в store.js.
import { buildSolid, defaultSpec, KINDS, BASES } from '../geom/solids.js';
import { buildSpec } from '../geom/fit.js';
import { HOME } from './view.js';
import { netSvg } from './net.js';
import { EXAMPLES } from './examples.js';
import { esc, floatPlanes } from './util.js';
import { toFloat } from '../math/vec.js';
import { validState, encodeState as encodeTask, decodeState, packState, packHistory, unpackHistory } from './state.js';
import { publicLink, issueUrl } from './feedback.js';
import { $, app, ui, view, hooks, hist, HISTORY_LIMIT, commit, resetUi, evalNow, toolsNow } from './store.js';
import { buildScene, COLORS, SECTIONS } from './scene.js';
import { renderFigure, renderFigureInfo } from './figure.js';
import { renderTools, renderHint, cancelTool } from './tools.js';
import { renderResults, traceOf, traces } from './results.js';
import { solveIfNeeded, updateDeps } from './conditions.js';
import { download, exportSvg, exportPng } from './export.js';
import { announce, toast } from './notify.js';

const STORE = 'facets.v1', HISTORY = 'facets.v1.history';
const HISTORY_CHARS = 1_000_000; // localStorage вмещает около 5 млн символов на сайт

const freshState = (ex) => validState(structuredClone(ex.state)).state;

const linked = fromHash(), stored = load();
app.state = linked || stored || freshState(EXAMPLES[0]);
restoreHistory();

/**
 * История отмены переживает перезагрузку. Если открыли ссылку на задачу, прежняя работа становится
 * шагом назад: одно «Отменить» — и она вернулась.
 */
function restoreHistory() {
  let saved;
  try { saved = unpackHistory(localStorage.getItem(HISTORY)); } catch { return; }
  hist.past.push(...saved.past);
  if (!linked) hist.future.push(...saved.future);
  else if (stored && JSON.stringify(packState(stored)) !== JSON.stringify(packState(linked))) {
    hist.past.push(JSON.stringify(stored));
    hist.version++; // записать: после перезагрузки адрес уже без ссылки, а шаг назад должен остаться
  }
  hist.past.splice(0, hist.past.length - HISTORY_LIMIT);
}

/** Проверенное состояние или null; о выброшенных испорченных построениях сообщаем */
function valid(s, where) {
  const r = validState(s);
  if (r?.dropped) setTimeout(() => toast(`${where}: пропущено испорченных построений и условий — ${r.dropped}`));
  return r?.state ?? null;
}
function load() { try { return valid(JSON.parse(localStorage.getItem(STORE)), 'Сохранённая задача'); } catch { return null; } }
let savedVersion = 0; // историю записываем, только когда она изменилась, а не на каждом шаге ползунка
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(app.state)); } catch { /* хранилище недоступно */ }
  if (hist.version === savedVersion) return;
  savedVersion = hist.version;
  for (const limit of [HISTORY_CHARS, HISTORY_CHARS / 4]) {
    try { localStorage.setItem(HISTORY, packHistory(hist.past, hist.future, limit)); return; } catch { /* не влезло — попробуем короче */ }
  }
}
function undo() {
  if (!hist.past.length) return;
  hist.future.push(JSON.stringify(app.state));
  app.state = JSON.parse(hist.past.pop());
  hist.version++;
  resetUi(); shownIds = null;
  refresh(true);
  announce('Действие отменено');
}
function redo() {
  if (!hist.future.length) return;
  hist.past.push(JSON.stringify(app.state));
  app.state = JSON.parse(hist.future.pop());
  hist.version++;
  resetUi(); shownIds = null;
  refresh(true);
  announce('Действие повторено');
}
function replaceState(next) { commit(); app.state = next; resetUi(); shownIds = null; syncViewControls(); refresh(true); }

// Ссылка на задачу: всё состояние упаковано в адрес после #
const encodeState = () => encodeTask(app.state);
function fromHash() {
  const m = /^#s=([\w-]+)$/.exec(location.hash);
  if (!m) return null;
  const r = decodeState(m[1]);
  if (!r) return null;
  window.history.replaceState(null, '', location.pathname);
  if (r.dropped) setTimeout(() => toast(`Ссылка на задачу: пропущено испорченных построений и условий — ${r.dropped}`));
  return r.state;
}

// ───────────────────────────── пересчёт и сцена ─────────────────────────────

function refresh(figureChanged = false) {
  solveIfNeeded(); // ответ придёт позже и перерисует ещё раз
  try { app.solid = buildSolid(buildSpec(app.state.spec, app.state.conds)); app.solid.from = app.state.spec; app.specError = null; } catch (e) { app.specError = e.message; if (!app.solid) app.solid = buildSolid(defaultSpec('cube')); }
  app.ctx = evalNow();
  updateDeps();
  traces.clear();
  if (ui.steps && !traceOf(ui.steps.id)) ui.steps = null;
  view.opts = app.state.opts;
  view.setScene(buildScene({ solid: app.solid, ctx: app.ctx, items: app.state.items, steps: ui.steps, picked: ui.picked, traceOf }));
  if (figureChanged) renderFigure();
  renderFigureInfo();
  renderTools();
  renderHint();
  renderResults();
  announceNew();
  $('#undo').disabled = !hist.past.length;
  $('#redo').disabled = !hist.future.length;
  save();
}
hooks.refresh = refresh;

/**
 * Появилось одно новое построение — назвать его и первый ответ. После смены задачи, отмены и повтора
 * shownIds = null: id построений в разных задачах совпадают (i1, i2…), сравнивать их нельзя.
 */
let shownIds = null;
function announceNew() {
  const fresh = shownIds ? app.state.items.filter((it) => !shownIds.has(it.id)) : [];
  shownIds = new Set(app.state.items.map((it) => it.id));
  if (fresh.length !== 1) return;
  const it = fresh[0], r = app.ctx.results.get(it.id);
  const title = it.kind === 'point' ? `Точка ${it.name}` : r.title || toolsNow()[it.kind]?.title || 'Построение';
  const row = r.rows?.[0];
  announce(`Построено: ${title}${r.error ? `. ${r.error}` : row ? `. ${row.k}: ${row.v}` : ''}`);
}

// ──────────────────────────── развёртка и файлы ────────────────────────────

function showNet() {
  if (app.solid.round) return toast('Развёртка пока строится только для многогранников');
  const whole = { verts: app.solid.verts.map(toFloat), faces: app.solid.faces, names: app.solid.names };
  whole.planes = floatPlanes(app.solid, whole.verts);
  const sections = app.state.items.filter((it) => SECTIONS.includes(it.kind) && !it.hide && app.ctx.results.get(it.id).section)
    .map((it) => ({ color: COLORS[it.color % COLORS.length], pts: app.ctx.results.get(it.id).section.pts.map(toFloat) }));
  $('#net-body').innerHTML = netSvg(whole, sections)
    + `<p class="fine">Все грани — в натуральную величину. ${sections.length ? 'Цветные линии — следы сечений на гранях.' : 'Постройте сечение, и его линия появится на развёртке.'}</p>`;
  $('#net').showModal();
}

// ──────────────────────────────── события ────────────────────────────────

const alpha = $('#alpha'), hidden = $('#hidden'), labels = $('#labels');
function syncViewControls() { alpha.value = app.state.opts.alpha; hidden.checked = app.state.opts.hidden; labels.checked = app.state.opts.labels; }
alpha.addEventListener('input', () => { app.state.opts.alpha = +alpha.value; view.opts = app.state.opts; view.invalidate(); save(); });
hidden.addEventListener('change', () => { app.state.opts.hidden = hidden.checked; view.invalidate(); save(); });
labels.addEventListener('change', () => { app.state.opts.labels = labels.checked; view.invalidate(); save(); });
$('#home').addEventListener('click', () => { view.zoom = 1; view.animateTo(HOME.yaw, HOME.pitch); });
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#clear').addEventListener('click', () => { if (!app.state.items.length) return; commit(); app.state.items = []; app.state.conds = app.state.conds.filter((c) => c.target.src !== 'item'); resetUi(); refresh(true); });
$('#show-net').addEventListener('click', showNet);
$('#net-close').addEventListener('click', () => $('#net').close());
$('#export-svg').addEventListener('click', exportSvg);
$('#export-png').addEventListener('click', exportPng);

const exSel = $('#examples');
exSel.innerHTML = '<option value="">Примеры задач…</option>' + EXAMPLES.map((ex, i) => `<option value="${i}">${esc(ex.title)}</option>`).join('');
exSel.addEventListener('change', () => {
  const ex = EXAMPLES[+exSel.value];
  exSel.value = '';
  if (!ex) return;
  replaceState({ ...freshState(ex), opts: app.state.opts });
  if (ex.steps) { ui.steps = { id: ex.steps, k: 0 }; refresh(); }
});

$('#save-file').addEventListener('click', () => download('задача.facets.json', JSON.stringify(packState(app.state), null, 2), 'application/json'));
$('#open-file').addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let next = null;
  try { next = valid(JSON.parse(await file.text()), 'Файл задачи'); } catch { /* не JSON */ }
  if (!next) return toast('Не удалось прочитать файл: это не сохранённая задача');
  replaceState({ ...next, opts: app.state.opts });
});

// ── Баг / идея: готовое сообщение в GitHub Issues ──
const taskLink = () => publicLink(location.origin, location.pathname, encodeState());

$('#feedback').addEventListener('click', () => { $('#fb').showModal(); $('#fb-summary').focus(); });
$('#fb-close').addEventListener('click', () => $('#fb').close());
$('#fb-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const bug = $('#fb-form').querySelector('[name="fb-kind"]:checked').value === 'bug';
  const figure = KINDS[app.state.spec.kind]?.title + (app.state.spec.base ? `, основание: ${BASES[app.state.spec.base]?.title}` : '');
  const url = issueUrl({
    bug, figure, items: app.state.items.length, conds: app.state.conds.length,
    summary: $('#fb-summary').value.trim(), details: $('#fb-details').value.trim(),
    link: $('#fb-attach').checked ? taskLink() : undefined,
  });
  window.open(url, '_blank', 'noopener');
  $('#fb').close();
  $('#fb-form').reset();
});

$('#copy-link').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#s=${encodeState()}`;
  try { await navigator.clipboard.writeText(url); toast('Ссылка на задачу скопирована'); } catch { window.prompt('Скопируйте ссылку на задачу:', url); }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.fit) { ui.fit = null; refresh(); return; }
  if (e.key === 'Escape' && ui.tool) cancelTool();
  if ((e.ctrlKey || e.metaKey) && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
    // Ctrl+Z — отменить; Ctrl+Shift+Z и Ctrl+Y — повторить
    if (e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (e.code === 'KeyY') { e.preventDefault(); redo(); }
  }
  if (ui.steps && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const n = traceOf(ui.steps.id).length;
    ui.steps.k = Math.max(0, Math.min(n - 1, ui.steps.k + (e.key === 'ArrowRight' ? 1 : -1)));
    refresh();
  }
});

syncViewControls();
refresh(true);
