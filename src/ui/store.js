// Общее состояние интерфейса: задача, построенная по ней фигура, результаты построений, режимы.
// Модули интерфейса меняют его через объект app (импорт нельзя переприсвоить, свойство — можно).
import { TOOLS, POINT_POOL, evaluate } from '../geom/construct.js';
import { roundTools, evaluateRound } from '../geom/round.js';
import { View } from './view.js';
import { COLORS } from './scene.js';

export const $ = (s) => document.querySelector(s);

/** state — задача (её сохраняем и кладём в ссылку), solid — фигура, ctx — результаты построений */
export const app = { state: null, solid: null, specError: null, ctx: null, sliding: false };
export const ui = { tool: null, picked: [], unfolded: new Set(), solOpen: new Set(), helpOpen: new Set(), steps: null, fit: null, given: { text: '', err: '' } };
export const view = new View($('#view'));

/** Полная перерисовка; её задаёт app.js, остальные модули зовут её отсюда, не импортируя app.js */
export const hooks = { refresh: () => {} };
export const refresh = (figureChanged) => hooks.refresh(figureChanged);

// Тела вращения — отдельная ветка: свои инструменты и свой пересчёт построений
export const toolsNow = () => (app.solid?.round ? roundTools(app.solid.shape) : TOOLS);
export const evalNow = () => (app.solid.round ? evaluateRound : evaluate)(app.solid, app.state.items);

// Отмена и повтор: снимки состояния в JSON (не больше 100 шагов назад)
export const history = [], future = [];
export function commit() { history.push(JSON.stringify(app.state)); if (history.length > 100) history.shift(); future.length = 0; }
export function resetUi() { ui.tool = null; ui.picked = []; ui.steps = null; ui.fit = null; ui.unfolded.clear(); ui.solOpen.clear(); view.preview = null; }

export function newId() { return 'i' + app.state.seq++; }
export function nextColor() { return app.state.items.filter((it) => it.kind !== 'point').length % COLORS.length; }

export function addPoint(def) {
  const id = newId();
  app.state.items.push({ id, kind: 'point', name: app.ctx.alloc(POINT_POOL), color: nextColor(), def });
  app.ctx = evalNow();
  return id;
}

