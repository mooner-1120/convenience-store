// 작은 픽셀 페인터: 재질(램프) 단위로 도형을 채우고, 빛 방향에 따라 단계 음영 + 디더링,
// 마지막에 재질 경계에 색 외곽선(selout)을 넣는다. 초상화와 스프라이트가 같은 규칙으로 그려진다.
import { RAMPS, BAYER4 } from './palette.js';

export class Painter {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.mat = new Int16Array(w * h).fill(-1);
    this.tone = new Int8Array(w * h);
    this.z = new Float32Array(w * h).fill(-1e9);
    this.color = new Array(w * h).fill(null); // 최종색 (외곽선/디테일 반영)
    this.bg = new Array(w * h).fill(null);
    this.mats = [];
    this.matIds = {};
  }

  material(name, ramp, opts = {}) {
    if (this.matIds[name] !== undefined) return this.matIds[name];
    const r = typeof ramp === 'string' ? RAMPS[ramp] : ramp;
    if (!r) throw new Error('unknown ramp ' + ramp);
    const id = this.mats.length;
    this.mats.push({ name, ramp: r, outline: opts.outline !== false, inner: opts.inner !== false });
    this.matIds[name] = id;
    return id;
  }

  // mask(x,y) -> bool, shade(x,y) -> 연속 톤 (1~4)
  fill(mask, matName, z, shade, dither = 0.9) {
    const m = this.matIds[matName];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!mask(x + 0.5, y + 0.5, x, y)) continue;
        const i = y * this.w + x;
        if (z < this.z[i]) continue;
        let t = shade ? shade(x + 0.5, y + 0.5, x, y) : 2;
        t = Math.round(t + BAYER4[y & 3][x & 3] * dither);
        this.mat[i] = m; this.z[i] = z;
        this.tone[i] = Math.max(1, Math.min(4, t));
      }
    }
  }

  // 이미 칠해진 특정 재질의 톤만 조정 (그림자 드리우기 등)
  adjust(matName, fn) {
    const m = this.matIds[matName];
    if (m === undefined) return;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const i = y * this.w + x;
      if (this.mat[i] !== m) continue;
      const t = fn(x, y, this.tone[i]);
      if (t !== undefined) this.tone[i] = Math.max(1, Math.min(4, t));
    }
  }

  matAt(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return -1;
    return this.mat[y * this.w + x];
  }
  nameAt(x, y) {
    const m = this.matAt(x, y);
    return m < 0 ? null : this.mats[m].name;
  }

  // 위에 있는 재질이 아래 재질에 그림자를 드리운다
  castShadow(fromNames, ontoName, dist = 2, amount = 1) {
    const from = new Set(fromNames.map(n => this.matIds[n]).filter(v => v !== undefined));
    const onto = this.matIds[ontoName];
    if (onto === undefined) return;
    const next = this.tone.slice();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const i = y * this.w + x;
      if (this.mat[i] !== onto) continue;
      for (let d = 1; d <= dist; d++) {
        if (from.has(this.matAt(x, y - d)) || (d === 1 && (from.has(this.matAt(x - 1, y - 1)) && from.has(this.matAt(x + 1, y - 1))))) {
          next[i] = Math.max(1, this.tone[i] - amount);
          break;
        }
      }
    }
    this.tone = next;
  }

  background(fn) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.bg[y * this.w + x] = fn(x, y);
  }

  resolve() {
    const { w, h } = this;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const m = this.mat[i];
      if (m < 0) { this.color[i] = this.bg[i]; continue; }
      const M = this.mats[m];
      let c = M.ramp[this.tone[i]];
      if (M.outline) {
        let edge = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          const nm = this.mat[j];
          if (nm < 0) { edge = 2; break; }
          if (nm !== m && this.z[j] < this.z[i] - 0.001 && M.inner) edge = Math.max(edge, 1);
        }
        if (edge === 2) c = M.ramp[0];
        else if (edge === 1) c = this.tone[i] >= 3 ? M.ramp[1] : M.ramp[0];
      }
      this.color[i] = c;
    }
  }

  px(x, y, c) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return;
    this.color[y * this.w + x] = c;
  }

  // 문자 패턴으로 디테일(눈, 입 등)을 찍는다. mirror=true면 좌우 반전
  pattern(x0, y0, rows, map, mirror = false) {
    rows.forEach((row, dy) => {
      const n = row.length;
      for (let dx = 0; dx < n; dx++) {
        const ch = mirror ? row[n - 1 - dx] : row[dx];
        if (ch === '.' || ch === ' ') continue;
        const c = typeof map[ch] === 'function' ? map[ch](x0 + dx, y0 + dy) : map[ch];
        if (c) this.px(x0 + dx, y0 + dy, c);
      }
    });
  }

  shiftDown(n) {
    const { w, h } = this;
    for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) {
      this.color[y * w + x] = y >= n ? this.color[(y - n) * w + x] : this.bg[y * w + x];
    }
  }

  colorAt(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.color[y * this.w + x];
  }

  toCanvas(scale = 1) {
    const c = document.createElement('canvas');
    c.width = this.w * scale; c.height = this.h * scale;
    const g = c.getContext('2d');
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const col = this.color[y * this.w + x];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x * scale, y * scale, scale, scale);
    }
    return c;
  }
}

// 구 형태 음영: 왼쪽 위에서 빛이 온다
export function sphereShade(cx, cy, rx, ry, bias = 0, spread = 1) {
  return (x, y) => {
    const nx = (x - cx) / rx, ny = (y - cy) / ry;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const d = -0.5 * nx - 0.55 * ny + 0.67 * nz; // -1..1
    return 2.2 + (d - 0.45) * 2.6 * spread + bias;
  };
}

export const ell = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
export const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
export const and = (...fs) => (x, y) => fs.every(f => f(x, y));
export const or = (...fs) => (x, y) => fs.some(f => f(x, y));
export const not = f => (x, y) => !f(x, y);

// 점이 다각형 안에 있는지
export function poly(pts) {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  };
}
