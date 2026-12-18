// Подбор размеров по условиям задачи в фоне: невыполнимое условие перебирается до секунды и дольше,
// и страница при этом не должна замирать. fit.js и всё, что он подключает, не трогает DOM.
import { solveConds } from '../geom/fit.js';

self.onmessage = (e) => {
  const { id, spec, items, conds } = e.data;
  self.postMessage({ id, result: solveConds(spec, items, conds) });
};
