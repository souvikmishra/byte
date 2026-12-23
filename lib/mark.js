// Pure geometry for the BYTE bite mark (the app icon) and the bitten-E wordmark.
// No DOM, no chrome.* calls, so it runs in a content script, the popup, the
// MV3 service worker and Node. Ported from the owner's tuner; the algorithm
// (biteGeom, biteDist, inRound) is deliberately unchanged.
//
// Loaded two ways, like lib/core.js: `globalThis.ByteMark` in the extension,
// `module.exports` when require()'d by the unit tests.
(function (root) {
  'use strict';

  const MARK_PARAMS = Object.freeze({
    size: 13.2, pos: 0.52, teeth: 5, tooth: 0.18, smooth: 0,
    crumbs: 2, csize: 2.5, round: 2.6, grid: 32,
  });
  const DEFAULT_HEX = '#C6F135';
  // Icon 2 (round 3): the outline tile on a tab where a feature stepped back.
  // One neutral grey that reads on light and dark toolbars (an extension
  // can't read the toolbar's theme).
  const OUTLINE_HEX = '#8A8A93';

  // 6x8 pixel caps with 2-pixel stems.
  const FONT = {
    B: ['111110', '110011', '110011', '111110', '110011', '110011', '110011', '111110'],
    Y: ['110011', '110011', '110011', '011110', '001100', '001100', '001100', '001100'],
    T: ['111111', '111111', '001100', '001100', '001100', '001100', '001100', '001100'],
    E: ['111111', '110000', '110000', '111110', '110000', '110000', '110000', '111111'],
  };
  const WORD = 'BYTE';
  const ADVANCE = 7;

  // The bite: a jaw circle with `teeth` bumps on its rim, plus crumbs.
  function biteGeom(W, H, scale, P) {
    const t = P.pos;
    const a = [W * 0.6, -scale], c = [W + scale * 0.2, -scale * 0.2], b = [W + scale, H * 0.4];
    const lerp = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    const ctr = t < 0.5 ? lerp(a, c, t * 2) : lerp(c, b, (t - 0.5) * 2);
    const r = Math.max(0, P.size * scale);
    const dx = ctr[0] - W / 2, dy = ctr[1] - H / 2, L = Math.hypot(dx, dy) || 1;
    const d = [dx / L, dy / L];
    const n = Math.max(1, Math.round(P.teeth));
    const circles = [];
    if (n === 1) circles.push([ctr[0], ctr[1], r]);
    else {
      const rt = Math.max(0.01, r * P.tooth), R = Math.max(0, r - rt * 0.45);
      circles.push([ctr[0], ctr[1], R]);
      const base = Math.atan2(-d[1], -d[0]);
      const step = R > 0 ? 2 * Math.asin(Math.min(1, rt / R)) * 0.95 : 0;
      for (let i = 0; i < n; i++) {
        const th = base + (i - (n - 1) / 2) * step;
        circles.push([ctr[0] + Math.cos(th) * R, ctr[1] + Math.sin(th) * R, rt]);
      }
    }
    const crumbs = [];
    for (let i = 0; i < Math.max(0, Math.round(P.crumbs)); i++) {
      const ang = (i - (P.crumbs - 1) / 2) * 0.62, ca = Math.cos(ang), sa = Math.sin(ang);
      const dir = [-(d[0] * ca - d[1] * sa), -(d[0] * sa + d[1] * ca)];
      const dist = r * (i % 2 ? 0.5 : 0.7);
      crumbs.push([ctr[0] + dir[0] * dist, ctr[1] + dir[1] * dist]);
    }
    return { circles, crumbs, k: Math.max(0, P.smooth) * scale };
  }

  // Smooth union of the teeth (signed distance; < 0 means bitten).
  function biteDist(x, y, g) {
    let d = Infinity;
    for (const c of g.circles) {
      const e = Math.hypot(x - c[0], y - c[1]) - c[2];
      if (d === Infinity || g.k <= 0) { d = Math.min(d, e); continue; }
      const h = Math.max(g.k - Math.abs(d - e), 0) / g.k;
      d = Math.min(d, e) - h * h * g.k / 4;
    }
    return d;
  }

  function inRound(x, y, r) {
    r = Math.min(Math.max(r, 0), 8);
    const cx = Math.min(Math.max(x, r), 16 - r), cy = Math.min(Math.max(y, r), 16 - r);
    return Math.hypot(x - cx, y - cy) <= r;
  }

  function gridSizeFor(px, params = MARK_PARAMS) {
    return px <= 16 ? 16 : Math.min(params.grid, Math.max(1, Math.round(px)));
  }

  // The bite on a 16-unit tile sampled at N cells, one string per row:
  // 'x' bitten, 'c' crumb, '.' untouched. markGrid lights the '.' cells inside
  // the rounded tile and every 'c' cell; dev mode cuts the 'x' cells out of
  // YouTube's play button, so both always bite the same cells.
  function biteGrid(N, params = MARK_PARAMS) {
    const g = biteGeom(16, 16, 1, params), s = 16 / N;
    const cs = Math.max(params.csize, s);
    const crumbCells = g.crumbs.map(([cx, cy]) => [
      Math.round((cx - cs / 2) / s), Math.round((cy - cs / 2) / s), Math.max(1, Math.round(cs / s)),
    ]);
    const rows = [];
    for (let y = 0; y < N; y++) {
      let row = '';
      for (let x = 0; x < N; x++) {
        const crumb = crumbCells.some(([x0, y0, n]) => x >= x0 && x < x0 + n && y >= y0 && y < y0 + n);
        row += crumb ? 'c' : biteDist((x + 0.5) * s, (y + 0.5) * s, g) < 0 ? 'x' : '.';
      }
      rows.push(row);
    }
    return rows;
  }

  // N rows of '#' (lit) and '.' (clear), on a 16-unit tile sampled at N cells.
  function markGrid(N, params = MARK_PARAMS) {
    const s = 16 / N;
    return biteGrid(N, params).map((row, y) => [...row].map((c, x) =>
      (c === 'c' || (c === '.' && inRound((x + 0.5) * s, (y + 0.5) * s, params.round)) ? '#' : '.')).join(''));
  }

  // Only #RGB / #RRGGBB reach markup or pixel data; anything else is lime.
  function normalizeHex(hex) {
    if (typeof hex !== 'string') return DEFAULT_HEX;
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
    if (/^#[0-9a-fA-F]{3}$/.test(hex)) return '#' + [...hex.slice(1)].map(c => c + c).join('');
    return DEFAULT_HEX;
  }

  function rgbOf(hex) {
    const h = normalizeHex(hex);
    return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  }

  function markPixels(px, hex, params = MARK_PARAMS) {
    const size = Math.max(1, Math.round(px));
    return gridPixels(markGrid(gridSizeFor(size, params), params), size, hex);
  }

  // The mark's edge: a lit cell stays when a cell within `w` steps (up, down,
  // left, right; Manhattan distance) is clear or off the tile. w = 1 at 16
  // cells (the review's outline), 2 at 32, so the line is the same at 16px
  // and on a 2x screen.
  function markOutlineGrid(N, params = MARK_PARAMS) {
    const full = markGrid(N, params);
    const w = Math.max(1, Math.round(N / 16));
    const lit = (x, y) => y >= 0 && y < N && x >= 0 && x < N && full[y][x] === '#';
    return full.map((row, y) => [...row].map((c, x) => {
      if (c !== '#') return '.';
      for (let dy = -w; dy <= w; dy++) {
        for (let dx = -w; dx <= w; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d >= 1 && d <= w && !lit(x + dx, y + dy)) return '#';
        }
      }
      return '.';
    }).join(''));
  }

  function gridPixels(grid, size, hex) {
    const N = grid.length;
    const [R, G, B] = rgbOf(hex);
    const out = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      const row = grid[Math.min(N - 1, Math.floor(y * N / size))];
      for (let x = 0; x < size; x++) {
        if (row[Math.min(N - 1, Math.floor(x * N / size))] !== '#') continue;
        const i = (y * size + x) * 4;
        out[i] = R; out[i + 1] = G; out[i + 2] = B; out[i + 3] = 255;
      }
    }
    return out;
  }

  function markOutlinePixels(px, hex = OUTLINE_HEX, params = MARK_PARAMS) {
    const size = Math.max(1, Math.round(px));
    return gridPixels(markOutlineGrid(gridSizeFor(size, params), params), size, hex);
  }

  // The BYTE logo is the popup's header, exactly: the mark sampled on its
  // 24-cell grid at 24px, an 8px gap, then the wordmark 24px tall (16px caps).
  // Store images, tiles and brand files scale this; they never re-sample the
  // mark at another grid (a 32-cell mark bites differently).
  const LOGO = Object.freeze({ grid: 24, mark: 24, gap: 8, word: 24 });

  // 128x128 store icon: the logo's mark at 4px a cell (96px), centred, 16px
  // transparent padding.
  function storeIconPixels(hex, params = MARK_PARAMS) {
    const out = new Uint8ClampedArray(128 * 128 * 4);
    const mark = gridPixels(markGrid(LOGO.grid, params), 96, hex);
    for (let y = 0; y < 96; y++) {
      out.set(mark.subarray(y * 96 * 4, (y + 1) * 96 * 4), ((y + 16) * 128 + 16) * 4);
    }
    return out;
  }

  function wordmarkRects(params = MARK_PARAMS) {
    const scale = 0.5, g = biteGeom(6, 8, scale, params);
    const rects = [];
    let x0 = 0;
    [...WORD].forEach((letter, i) => {
      FONT[letter].forEach((row, y) => [...row].forEach((c, x) => {
        if (c !== '1') return;
        if (i === WORD.length - 1 && biteDist(x + 0.5, y + 0.5, g) < 0) return;
        rects.push({ x: x0 + x, y, w: 1, h: 1 });
      }));
      if (i === WORD.length - 1) {
        const s = Math.max(0.6, params.csize * scale);
        g.crumbs.forEach(([cx, cy]) => rects.push({ x: x0 + cx - s / 2, y: cy - s / 2, w: s, h: s }));
      }
      x0 += ADVANCE;
    });
    return { width: 27, height: 8, rects };
  }

  const num = n => String(+n.toFixed(3));

  // One <rect> per run of lit cells, one unit per cell.
  function gridRects(grid) {
    let d = '';
    grid.forEach((row, y) => {
      for (const m of row.matchAll(/#+/g)) d += `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1"/>`;
    });
    return d;
  }

  function markSVG(px, hex, params = MARK_PARAMS) {
    const size = Math.max(1, Math.round(px));
    const grid = markGrid(gridSizeFor(size, params), params), N = grid.length;
    const fill = normalizeHex(hex);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" fill="${fill}">${gridRects(grid)}</svg>`;
  }

  // The logo's mark alone (24-cell grid), drawn at any size.
  function logoMarkSVG(px, hex, params = MARK_PARAMS) {
    const size = Math.max(1, Math.round(px)), N = LOGO.grid;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" fill="${normalizeHex(hex)}">${gridRects(markGrid(N, params))}</svg>`;
  }

  // The whole logo (mark + wordmark) in the popup's own units (86 x 24),
  // scaled to `heightPx`. The mark takes the accent; the wordmark is ink.
  function logoSVG(heightPx, markHex, wordHex, params = MARK_PARAMS) {
    const { width, height, rects } = wordmarkRects(params);
    const pad = 2, k = LOGO.word / (height + pad * 2), wordX = LOGO.mark + LOGO.gap;
    const W = wordX + width * k, H = LOGO.mark;
    const h = Math.max(1, +heightPx || H);
    const word = rects.map(r => `<rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.w)}" height="${num(r.h)}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(h * W / H)}" height="${num(h)}" viewBox="0 0 ${num(W)} ${H}" shape-rendering="crispEdges">`
      + `<g fill="${normalizeHex(markHex)}" transform="scale(${num(LOGO.mark / LOGO.grid)})">${gridRects(markGrid(LOGO.grid, params))}</g>`
      + `<g fill="${normalizeHex(wordHex)}" transform="translate(${num(wordX)} ${num(pad * k)}) scale(${num(k)})">${word}</g></svg>`;
  }

  function wordmarkSVG(heightPx, hex, params = MARK_PARAMS) {
    const { width, height, rects } = wordmarkRects(params);
    const fill = normalizeHex(hex);
    const h = Math.max(1, +heightPx || height);
    // Leave room above/below for the crumbs, which can sit outside the 27x8 box.
    const pad = 2, vbH = height + pad * 2;
    const body = rects.map(r => `<rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.w)}" height="${num(r.h)}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(h * width / vbH)}" height="${num(h)}" viewBox="0 ${-pad} ${width} ${vbH}" shape-rendering="crispEdges" fill="${fill}">${body}</svg>`;
  }

  const Mark = Object.freeze({
    MARK_PARAMS,
    biteGrid,
    markGrid,
    gridSizeFor,
    markPixels,
    OUTLINE_HEX,
    markOutlineGrid,
    markOutlinePixels,
    storeIconPixels,
    wordmarkRects,
    markSVG,
    wordmarkSVG,
    LOGO,
    logoMarkSVG,
    logoSVG,
  });

  if (typeof module === 'object' && module.exports) module.exports = Mark;
  else root.ByteMark = Mark;
})(typeof globalThis !== 'undefined' ? globalThis : this);
