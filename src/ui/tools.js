// Инструменты: панель кнопок, подсказка с шагами и клики по чертежу
import { roundToolGroups } from '../geom/round.js';
import { $, app, ui, view, refresh, toolsNow, commit, newId, nextColor, addPoint } from './store.js';
import { snapPick } from './scene.js';
import { announce } from './notify.js';
import { esc } from './util.js';

const TOOL_GROUPS = [
  ['Точки', ['point', 'ratio', 'center', 'centroid', 'linePlane']],
  ['Прямые через точку', ['parLine', 'perpLineThru', 'normLine']],
  ['Сечения', ['section', 'secPar', 'secPerp', 'secPar2']],
  ['Перпендикуляры', ['perpPlane', 'perpLine', 'commonPerp']],
  ['Сферы', ['sphereIn', 'sphereOut']],
  ['Измерения', ['dist', 'angleLL', 'angleLP', 'anglePP', 'pyrVol']],
];
const groupsNow = () => (app.solid.round ? roundToolGroups(app.solid.shape) : TOOL_GROUPS);

function startTool(name) {
  const tool = toolsNow()[name];
  ui.picked = [];
  if (tool.slots && tool.slots.length === 0) {
    commit();
    app.state.items.push({ id: newId(), kind: name, color: nextColor() });
    ui.tool = null;
  } else ui.tool = ui.tool === name ? null : name;
  refresh();
}

/** Режим клика для текущего шага инструмента */
function pickMode(tool) {
  if (tool.face) return 'face';
  return tool.planeAt?.includes(ui.picked.length) ? 'plane' : 'pt';
}

/** Три точки, задающие плоскость грани или готового сечения */
function planeRefs(pk) {
  return pk.type === 'face' ? app.solid.faces[pk.f].slice(0, 3).map((i) => 'v' + i) : [0, 1, 2].map((k) => `${pk.id}:k${k}`);
}

view.onPick = (x, y) => {
  if (!ui.tool || app.specError) return;
  const tool = toolsNow()[ui.tool], mode = pickMode(tool);
  const pk = view.pick(x, y, mode);
  if (!pk) return;
  if (tool.face) {
    commit();
    addPoint({ t: 'center', f: pk.f });
    ui.tool = null;
    return refresh();
  }
  let refs, created = false;
  if (mode === 'plane' && (pk.type === 'face' || pk.type === 'section')) refs = planeRefs(pk);
  else {
    const sn = snapPick(pk, view.scene, app.solid);
    if (!sn.ref) { commit(); created = true; }
    refs = [sn.ref || addPoint(sn.def)];
  }
  if (!tool.free) {
    ui.picked.push(...refs);
    if (ui.picked.length === tool.slots.length) {
      if (!created) commit();
      if (ui.tool === 'ratio') addPoint({ t: 'ratio', a: ui.picked[0], b: ui.picked[1], m: '1', n: '1' });
      else app.state.items.push({ id: newId(), kind: ui.tool, color: nextColor(), refs: ui.picked });
      ui.tool = null; ui.picked = [];
    }
  }
  view.preview = null;
  refresh();
};

view.onHover = (x, y) => {
  let pv = null;
  if (ui.tool && !app.specError) {
    const tool = toolsNow()[ui.tool], mode = pickMode(tool);
    const pk = view.pick(x, y, mode);
    if (pk && tool.face) pv = { p: pk.p, label: `грань ${app.solid.faceNames[pk.f]}` };
    else if (pk && mode === 'plane' && pk.type === 'face') pv = { p: pk.p, label: `плоскость грани ${app.solid.faceNames[pk.f]}` };
    else if (pk && pk.type === 'section') pv = { p: pk.p, label: 'плоскость этого сечения' };
    else if (pk) pv = snapPick(pk, view.scene, app.solid);
  }
  if (pv || view.preview) { view.preview = pv; view.invalidate(); }
};

export function renderTools() {
  const TOOLS = toolsNow();
  $('#tools').innerHTML = groupsNow().map(([title, names]) => `<div class="group"><h4>${title}</h4>${names.map((n) => `<button class="tool${ui.tool === n ? ' on' : ''}" data-tool="${n}" aria-pressed="${ui.tool === n}">${esc(TOOLS[n].title)}</button>`).join('')}</div>`).join('');
}

let hintSaid = ''; // подсказку озвучиваем, только когда она изменилась
export function renderHint() {
  const el = $('#hint');
  const tool = ui.tool && toolsNow()[ui.tool];
  if (!tool) { ui.tool = null; el.hidden = true; hintSaid = ''; return; }
  const chips = ui.picked.map((r) => `<span class="chip">${esc(app.ctx.points.get(r)?.name ?? '?')}</span>`).join('');
  let what = esc(tool.hint || ''), said = `${tool.title}. ${tool.hint || ''}`;
  if (tool.slots) {
    const plane = pickMode(tool) === 'plane';
    const how = view.scene?.locked ? 'существующая точка (пока часть фигуры отсечена, новые точки не ставятся)'
      : app.solid.round ? (app.solid.shape === 'ball' ? 'отмеченная точка или точка экватора' : 'отмеченная точка, точка окружности основания или точка на образующей')
        : plane ? 'три точки по очереди — или один клик по грани либо по готовому сечению' : 'вершина, точка на ребре или на грани';
    const names = ui.picked.map((r) => app.ctx.points.get(r)?.name).filter(Boolean);
    said = `${tool.title}: выберите ${plane ? 'плоскость' : tool.slots[ui.picked.length]}, ${ui.picked.length + 1} из ${tool.slots.length}${names.length ? `. Уже выбрано: ${names.join(', ')}` : ''}`;
    what = `Выберите: <b>${plane ? 'плоскость' : tool.slots[ui.picked.length]}</b> <span class="count">${ui.picked.length + 1} из ${tool.slots.length}</span><span class="fine how">${how}</span>`;
  }
  el.hidden = false;
  if (said !== hintSaid) announce(hintSaid = said);
  el.innerHTML = `<strong>${esc(tool.title)}</strong> ${what} ${chips}<button data-act="cancel">Готово<kbd class="esc">Esc</kbd></button>`;
}

$('#tools').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) startTool(b.dataset.tool); });
$('#hint').addEventListener('click', (e) => { if (e.target.closest('[data-act="cancel"]')) cancelTool(); });

export function cancelTool() { ui.tool = null; ui.picked = []; view.preview = null; refresh(); }
