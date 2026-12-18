// Файлы: скачивание, чертёж в SVG и PNG
import { $ } from './store.js';
import { toast } from './notify.js';

/** Скачать файл: text — строка или готовый Blob */
export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Чертёж как самостоятельный SVG: стили переносим из таблицы стилей в сами элементы.
 * extraCss — например, встроенный шрифт: картинка, открытая через <img>, не видит шрифтов страницы.
 */
function drawingSvg(extraCss = '') {
  const src = $('#view'), copy = src.cloneNode(true);
  const props = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-style', 'font-weight', 'text-anchor', 'dominant-baseline', 'paint-order'];
  const from = src.querySelectorAll('*'), to = copy.querySelectorAll('*');
  const temp = [];
  from.forEach((el, i) => {
    // превью под курсором и подсказку в файл не берём; ищем их до того, как сотрём классы
    if (el.matches('.preview, .tip')) { temp.push(to[i]); return; }
    const cs = getComputedStyle(el);
    to[i].setAttribute('style', props.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'));
    to[i].removeAttribute('class');
  });
  temp.forEach((el) => el.remove());
  const { width: w, height: h } = src.viewBox.baseVal;
  const bg = `<rect width="${w}" height="${h}" fill="${getComputedStyle(document.body).backgroundColor}"/>`;
  const style = extraCss ? `<style>${extraCss}</style>` : '';
  return { w, h, xml: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${style}${bg}${copy.innerHTML}</svg>` };
}

export function exportSvg() {
  download('чертёж.svg', drawingSvg().xml, 'image/svg+xml');
}

/** Правила @font-face страницы со шрифтами, вшитыми как data:-адреса */
async function embeddedFonts() {
  const out = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; } // чужая таблица стилей
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      let css = rule.cssText;
      for (const [, url] of css.matchAll(/url\("?([^")]+)"?\)/g)) {
        const blob = await (await fetch(new URL(url, sheet.href || location.href))).blob();
        const data = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
        css = css.replace(url, data);
      }
      out.push(css);
    }
  }
  return out.join('\n');
}

/** Чертёж как PNG — удобно вставить в документ или мессенджер. Рисуем вдвое чётче экрана. */
export async function exportPng() {
  let fonts = '';
  try { fonts = await embeddedFonts(); } catch { /* без своего шрифта подписи будут системным */ }
  const { w, h, xml } = drawingSvg(fonts);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
    if (!png) throw new Error('пустая картинка');
    download('чертёж.png', png);
  } catch (e) {
    console.error('Экспорт PNG:', e);
    toast('Не получилось сохранить PNG — попробуйте SVG');
  } finally {
    URL.revokeObjectURL(url);
  }
}
