/* Иконка приложения: картинка или буква, фон, отступ. Отдаёт PNG нужных размеров и подсказывает цвета. */
(function () {
  'use strict';

  function load(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      if (typeof src === 'string' && /^https?:/.test(src)) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Не удалось открыть картинку'));
      img.src = src instanceof Blob ? URL.createObjectURL(src) : src;
    });
  }

  // Буква на цветном фоне, если у сайта нет подходящей картинки.
  function letter(text, color) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 512);
    g.fillStyle = contrast(color);
    g.font = '800 330px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const ch = (String(text || 'A').trim().match(/[\p{L}\p{N}]/u) || ['A'])[0].toUpperCase();
    g.fillText(ch, 256, 278);
    return c;
  }

  function contain(g, img, x, y, box) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const k = Math.min(box / w, box / h);
    const dw = w * k, dh = h * k;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, x + (box - dw) / 2, y + (box - dh) / 2, dw, dh);
  }

  /**
   * mode 'full' — квадрат с фоном (Windows, Linux, macOS, iOS, обычная иконка Android);
   * mode 'foreground' — только логотип в безопасной зоне адаптивной иконки Android;
   * mode 'maskable' — то же с фоном, для веб-приложений.
   */
  function render(opts, size, mode) {
    size = size || 1024;
    mode = mode || 'full';
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    if (mode !== 'foreground' && opts.background !== 'transparent') {
      g.fillStyle = opts.background || '#ffffff';
      g.fillRect(0, 0, size, size);
    }
    if (!opts.image) return c;
    const pad = Math.max(0, Math.min(0.4, opts.padding == null ? 0.16 : opts.padding));
    let box = size * (1 - pad * 2);
    if (mode === 'foreground' || mode === 'maskable') box = Math.min(box, size * 0.6); // круг 66 из 108 с запасом
    contain(g, opts.image, (size - box) / 2, (size - box) / 2, box);
    return c;
  }

  function png(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob((b) => {
      if (!b) return reject(new Error('Браузер не смог сохранить картинку'));
      b.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
    }, 'image/png'));
  }

  const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const parse = (h) => [1, 3, 5].map((i) => parseInt(String(h || '#000000').slice(i, i + 2), 16) || 0);
  const luminance = (h) => {
    const [r, g, b] = parse(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (h) => (luminance(h) > 0.45 ? '#16151f' : '#ffffff');
  const ratio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  /** Цвета картинки: фон по краям и самый «фирменный» насыщенный цвет. */
  function palette(img) {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true });
    let data;
    try {
      contain(g, img, 0, 0, 48);
      data = g.getImageData(0, 0, 48, 48).data;
    } catch (e) {
      return null; // картинка с чужого сайта без разрешения CORS
    }
    const buckets = new Map();
    let edge = [0, 0, 0, 0], opaqueEdges = 0;
    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4, a = data[i + 3];
        if (x === 0 || y === 0 || x === 47 || y === 47) {
          if (a > 200) { edge[0] += data[i]; edge[1] += data[i + 1]; edge[2] += data[i + 2]; opaqueEdges++; }
          continue;
        }
        if (a < 160) continue;
        const r = data[i], gg = data[i + 1], b = data[i + 2];
        const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
        const sat = max ? (max - min) / max : 0;
        if (sat < 0.25 || max < 40) continue;
        const key = (r >> 5) + ',' + (gg >> 5) + ',' + (b >> 5);
        const e = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0, sat: 0 };
        e.n++; e.r += r; e.g += gg; e.b += b; e.sat += sat;
        buckets.set(key, e);
      }
    }
    const best = [...buckets.values()].sort((a, b) => b.n * (b.sat / b.n) - a.n * (a.sat / a.n))[0];
    const brand = best ? hex(best.r / best.n, best.g / best.n, best.b / best.n) : null;
    const background = opaqueEdges > 120 ? hex(edge[0] / opaqueEdges, edge[1] / opaqueEdges, edge[2] / opaqueEdges) : null;
    return { brand, background, transparent: opaqueEdges < 60 };
  }

  window.Icon = { load, letter, render, png, palette, contrast, ratio, luminance };
})();
