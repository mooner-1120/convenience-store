// 매장 지도, 타일 그리기, 길찾기
import { RAMPS, BAYER4 } from './palette.js';
import { drawText, textWidth } from './sprites.js';

export const T = 16;
export const MW = 20, MH = 12;
export const VIEW_W = MW * T, VIEW_H = MH * T;

// W 벽, F 냉장고, P 포스터벽, M 온수기/전자레인지, B 쓰레기통, D 직원 문, A 식품 매대, R 라면 매대, G 생활용품 매대,
// K 무인 계산대, X 앞쪽 유리벽, d 출입문, . 바닥
export const MAP = [
  'WWWWWWWWWWWWWWWWWWWW',
  'WFFFFFFWPWWMMBWWDDWW',
  '....................',
  '....................',
  '..AAAAAA...GGGG.KK..',
  '..AAAAAA...GGGG.KK..',
  '....................',
  '..RRRRRR............',
  '..RRRRRR............',
  '....................',
  '....................',
  'XXXXXXXXXddXXXXXXXXX',
];

export const PRODUCTS = {
  onigiri: { name: '삼각김밥', cost: 700, price: 1300, cap: 8, cat: '식품', perish: true },
  dosirak: { name: '도시락', cost: 2800, price: 4500, cap: 6, cat: '식품', perish: true },
  ramen:   { name: '컵라면', cost: 700, price: 1200, cap: 10, cat: '즉석식품' },
  water:   { name: '생수', cost: 400, price: 900, cap: 10, cat: '음료' },
  coffee:  { name: '캔커피', cost: 1100, price: 2000, cap: 10, cat: '음료' },
  cable:   { name: '충전 케이블', cost: 4000, price: 9000, cap: 5, cat: '생활용품' },
  umbrella: { name: '비닐우산', cost: 3000, price: 7000, cap: 5, cat: '생활용품', needs: 'shelf' },
};
export const PRODUCT_KEYS = Object.keys(PRODUCTS);
// 장비(진열대 확장)로 열리는 상품까지 고려한 취급 상품 목록
export function activeKeys(save) {
  return PRODUCT_KEYS.filter(k => !PRODUCTS[k].needs || (save && save.equip && save.equip[PRODUCTS[k].needs]));
}

// 진열대 4개 (기획서: 진열대 4개, 상품 6종)
export const SHELVES = {
  fridge: { name: '음료 냉장고', products: ['water', 'coffee'], tiles: rectTiles(1, 1, 6, 1), access: [[2, 2], [5, 2]] },
  food:   { name: '식품 매대', products: ['onigiri', 'dosirak'], tiles: rectTiles(2, 4, 6, 2), access: [[4, 3], [4, 6]] },
  ramen:  { name: '라면 매대', products: ['ramen'], tiles: rectTiles(2, 7, 6, 2), access: [[5, 9], [5, 6]] },
  goods:  { name: '생활용품 매대', products: ['cable', 'umbrella'], tiles: rectTiles(11, 4, 4, 2), access: [[12, 6], [12, 3]] },
};
export const PRODUCT_SPOT = {
  onigiri: [[3, 3], [3, 6]], dosirak: [[6, 3], [6, 6]], ramen: [[4, 9], [6, 6], [3, 9]],
  water: [[2, 2], [3, 2]], coffee: [[5, 2], [6, 2]], cable: [[12, 6], [13, 3]], umbrella: [[14, 6], [14, 3]],
};
export const SPOTS = {
  door: [9, 10], doorOut: [9, 12], staff: [16, 2], kiosk: [16, 6],
  queue: [[16, 6], [16, 7], [16, 8], [15, 8], [14, 8], [13, 8], [12, 8], [11, 8]],
  hotwater: [11, 2], trash: [13, 2], talk: [14, 6],
};
export const KIOSK_TILES = rectTiles(16, 4, 2, 2);
export const TRASH_TILE = [13, 1];
export const STAFF_TILES = [[16, 1], [17, 1]];
export const BLIND = (tx, ty) => tx <= 1 && ty >= 7 && ty <= 10;

function rectTiles(x, y, w, h) {
  const r = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) r.push([x + i, y + j]);
  return r;
}

export function walkable(tx, ty) {
  if (tx < 0 || tx >= MW) return false;
  if (ty === MH) return tx === 9 || tx === 10; // 문 밖
  if (ty < 0 || ty > MH) return false;
  const c = MAP[ty][tx];
  return c === '.' || c === 'd';
}

export function findPath(sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const key = (x, y) => y * 32 + x;
  const prev = new Map();
  const q = [[sx, sy]];
  prev.set(key(sx, sy), null);
  while (q.length) {
    const [x, y] = q.shift();
    if (x === tx && y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (prev.has(key(nx, ny))) continue;
      if (!walkable(nx, ny) && !(nx === tx && ny === ty)) continue;
      prev.set(key(nx, ny), [x, y]);
      q.push([nx, ny]);
    }
  }
  if (!prev.has(key(tx, ty))) return null;
  const path = [];
  let cur = [tx, ty];
  while (cur && !(cur[0] === sx && cur[1] === sy)) { path.unshift(cur); cur = prev.get(key(cur[0], cur[1])); }
  return path;
}

export function shelfAt(tx, ty) {
  for (const [k, s] of Object.entries(SHELVES)) if (s.tiles.some(([x, y]) => x === tx && y === ty)) return k;
  return null;
}

// ───────────────────────── 그리기
const C = {
  out: '#120c1c',
  floorA: '#e2dccb', floorB: '#d6cfbb', grout: '#bdb49e', floorShade: '#c4bba4',
  wallTop: '#222a48', wallFace: '#e9e4d6', wallShade: '#c8c0ac', stripe: RAMPS.teal[2], stripe2: RAMPS.vest[2],
  shelf: RAMPS.white, wood: RAMPS.beige, metal: RAMPS.metal,
};

function px(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }

function dither(g, x, y, w, h, c1, c2, f) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    g.fillStyle = BAYER4[(y + j) & 3][(x + i) & 3] + 0.5 < f(i, j) ? c2 : c1;
    g.fillRect(x + i, y + j, 1, 1);
  }
}

export function renderStatic() {
  const c = document.createElement('canvas');
  c.width = VIEW_W; c.height = VIEW_H;
  const g = c.getContext('2d');

  // 바닥 타일
  for (let ty = 1; ty < MH - 1; ty++) for (let tx = 0; tx < MW; tx++) {
    const x = tx * T, y = ty * T;
    px(g, x, y, T, T, (tx + ty) % 2 ? C.floorA : C.floorB);
    px(g, x, y, T, 1, C.grout); px(g, x, y, 1, T, C.grout);
    px(g, x + 2, y + 2, 3, 1, '#ece7d8');
  }
  // 문 앞 매트
  px(g, 8 * T + 4, 10 * T + 2, T * 3 - 8, T - 4, RAMPS.navy[1]);
  for (let i = 0; i < T * 3 - 10; i += 3) px(g, 8 * T + 5 + i, 10 * T + 4, 1, T - 8, RAMPS.navy[2]);

  // 뒷벽
  px(g, 0, 0, VIEW_W, T, C.wallFace);
  px(g, 0, 0, VIEW_W, 3, C.wallTop);
  px(g, 0, 3, VIEW_W, 1, C.out);
  px(g, 0, 10, VIEW_W, 2, C.stripe); px(g, 0, 12, VIEW_W, 1, C.stripe2);
  px(g, 0, T - 1, VIEW_W, 1, C.wallShade);
  // 벽 아래 걸레받이 그림자 (2행 위)
  px(g, 0, T * 2, VIEW_W, 2, C.floorShade);

  // 왼쪽/오른쪽 벽 (측벽)
  for (const x of [0, VIEW_W - 3]) { px(g, x, 0, 3, VIEW_H - T, C.wallTop); }

  // 포스터 (P)
  drawPoster(g, 8 * T, T);
  // 시계 위치
  drawClockFace(g, 9 * T + 6, 4);

  // 냉장고 (F) x1~6
  drawFridge(g, 1 * T, T - 6, 6 * T, T + 6);

  // 온수기/전자레인지 카운터
  drawHotCounter(g, 11 * T, T - 4);

  // 직원 문
  drawStaffDoor(g, 16 * T, 0);

  // 매대 몸체
  drawGondola(g, 2 * T, 4 * T, 6 * T, 2 * T, 'food');
  drawGondola(g, 2 * T, 7 * T, 6 * T, 2 * T, 'ramen');
  drawGondola(g, 11 * T, 4 * T, 4 * T, 2 * T, 'goods');

  // 계산대
  drawKioskCounter(g, 16 * T, 4 * T - 6);

  // 앞쪽 유리벽
  drawFrontWall(g);

  // 사각지대 표시선 (나중에 CCTV에서 덮음)
  return c;
}

function drawPoster(g, x, y) {
  px(g, x + 3, y - 13, 11, 12, C.out);
  px(g, x + 4, y - 12, 9, 10, '#fff2c0');
  px(g, x + 5, y - 11, 7, 3, RAMPS.vest[2]);
  px(g, x + 6, y - 7, 5, 4, RAMPS.raincoat[2]);
  px(g, x + 7, y - 6, 3, 2, '#fffbea');
}

function drawClockFace(g, x, y) {
  px(g, x - 1, y - 1, 9, 9, C.out);
  px(g, x, y, 7, 7, '#fffbea');
  px(g, x + 3, y + 1, 1, 3, C.out); px(g, x + 3, y + 3, 3, 1, C.out);
}

function drawFridge(g, x, y, w, h) {
  px(g, x - 1, y - 1, w + 2, h + 2, C.out);
  px(g, x, y, w, h, RAMPS.metal[2]);
  px(g, x, y, w, 3, RAMPS.metal[3]);
  px(g, x, y + 2, w, 1, RAMPS.teal[3]); // 조명띠
  // 문짝 3개 x 2칸
  for (let i = 0; i < 6; i++) {
    const dx = x + i * T + 1;
    px(g, dx, y + 4, T - 2, h - 6, '#1c2f4a');
    px(g, dx + 1, y + 5, 2, h - 8, '#3d5a80');
    px(g, dx + T - 3, y + 6, 1, 5, RAMPS.metal[4]);
  }
  px(g, x, y + h - 2, w, 2, RAMPS.metal[1]);
}

function drawHotCounter(g, x, y) {
  // 카운터
  px(g, x - 1, y - 1, 2 * T + 2, T + 5, C.out);
  px(g, x, y, 2 * T, T + 3, RAMPS.beige[2]);
  px(g, x, y, 2 * T, 3, RAMPS.beige[3]);
  px(g, x, y + T, 2 * T, 3, RAMPS.beige[1]);
  // 전자레인지
  px(g, x + 1, y - 6, 15, 10, C.out);
  px(g, x + 2, y - 5, 13, 8, RAMPS.white[2]);
  px(g, x + 3, y - 4, 8, 6, '#28324c');
  px(g, x + 4, y - 3, 3, 2, '#55708f');
  px(g, x + 12, y - 4, 2, 1, '#55ff9a');
  // 온수기
  px(g, x + 19, y - 9, 11, 13, C.out);
  px(g, x + 20, y - 8, 9, 11, RAMPS.metal[3]);
  px(g, x + 21, y - 7, 7, 3, '#d04040');
  px(g, x + 23, y + 3, 3, 2, RAMPS.metal[1]);
  // 쓰레기통 (B)
  const bx = x + 2 * T + 2, by = y - 2;
  px(g, bx - 1, by - 1, 13, 15, C.out);
  px(g, bx, by, 11, 13, RAMPS.olive[2]);
  px(g, bx, by, 11, 2, RAMPS.olive[3]);
  px(g, bx + 2, by + 4, 7, 1, RAMPS.olive[1]);
  px(g, bx + 2, by + 7, 7, 1, RAMPS.olive[1]);
}

function drawStaffDoor(g, x, y) {
  px(g, x + 3, y + 1, 2 * T - 6, T + 1, C.out);
  px(g, x + 4, y + 2, 2 * T - 8, T, RAMPS.metal[2]);
  px(g, x + 4, y + 2, 2 * T - 8, 2, RAMPS.metal[3]);
  px(g, x + 6, y + 5, 2 * T - 12, 4, '#fffbea');
  px(g, x + 8, y + 6, 2 * T - 16, 2, '#d04040');
  px(g, x + 2 * T - 8, y + 11, 2, 2, RAMPS.gold[3]);
}

function drawGondola(g, x, y, w, h, kind) {
  // 그림자
  px(g, x + 2, y + h, w, 3, '#00000033');
  px(g, x - 1, y - 3, w + 2, h + 4, C.out);
  // 윗면
  px(g, x, y - 2, w, h - 4, C.shelf[3]);
  // 앞면
  px(g, x, y + h - 6, w, 6, C.shelf[2]);
  px(g, x, y + h - 2, w, 2, C.shelf[1]);
  // 가격표 띠
  const band = kind === 'food' ? RAMPS.vest[2] : kind === 'ramen' ? RAMPS.tie[2] : RAMPS.teal[2];
  px(g, x, y + h - 6, w, 2, band);
  // 가운데 칸막이
  px(g, x, y + (h - 4) / 2 - 2, w, 1, C.shelf[1]);
}

function drawKioskCounter(g, x, y) {
  px(g, x - 1, y - 1, 2 * T + 2, 2 * T + 8, C.out);
  px(g, x, y, 2 * T, 2 * T + 6, RAMPS.beige[2]);
  px(g, x, y, 2 * T, 3, RAMPS.beige[3]);
  px(g, x, y + 2 * T + 2, 2 * T, 4, RAMPS.beige[1]);
}

function drawFrontWall(g) {
  const y = (MH - 1) * T;
  px(g, 0, y, VIEW_W, T, '#0c1230');
  for (let tx = 0; tx < MW; tx++) {
    if (tx === 9 || tx === 10) continue;
    const x = tx * T;
    px(g, x, y, T, 2, RAMPS.metal[2]);
    px(g, x, y + T - 3, T, 3, RAMPS.metal[1]);
    px(g, x, y, 1, T, RAMPS.metal[1]);
  }
  // 문 틀
  px(g, 9 * T - 1, y, 1, T, RAMPS.metal[3]);
  px(g, 11 * T, y, 1, T, RAMPS.metal[3]);
}

// 진열 상품 아이콘 (4x5 정도)
const ITEM_DRAW = {
  onigiri: (g, x, y) => { px(g, x + 1, y, 2, 1, '#fffbea'); px(g, x, y + 1, 4, 2, '#fffbea'); px(g, x, y + 3, 4, 1, '#1c2a24'); px(g, x + 1, y + 2, 2, 2, '#1c2a24'); },
  dosirak: (g, x, y) => { px(g, x, y, 6, 4, '#1a1a20'); px(g, x + 1, y + 1, 2, 2, '#fffbea'); px(g, x + 3, y + 1, 2, 1, RAMPS.tie[3]); px(g, x + 3, y + 2, 2, 1, RAMPS.hoodie[3]); },
  ramen:   (g, x, y) => { px(g, x, y, 4, 1, '#fffbea'); px(g, x, y + 1, 4, 3, RAMPS.tie[2]); px(g, x + 1, y + 2, 2, 1, RAMPS.raincoat[3]); },
  water:   (g, x, y) => { px(g, x + 1, y, 1, 1, '#4762ad'); px(g, x, y + 1, 3, 5, '#bfe4ff'); px(g, x, y + 3, 3, 1, '#4762ad'); },
  coffee:  (g, x, y) => { px(g, x, y, 3, 5, RAMPS.hairBrown[2]); px(g, x, y + 1, 3, 2, '#fffbea'); px(g, x, y, 3, 1, RAMPS.metal[3]); },
  umbrella: (g, x, y) => { px(g, x + 1, y, 1, 6, '#3a4056'); px(g, x, y + 1, 3, 3, '#a3c4f0'); px(g, x, y + 5, 2, 1, '#3a4056'); px(g, x + 1, y + 1, 1, 3, '#d8ecff'); },
  cable:   (g, x, y) => { px(g, x, y, 5, 6, '#fffbea'); px(g, x + 1, y + 1, 3, 3, '#f0f0f8'); px(g, x + 2, y + 2, 1, 3, '#1a1a28'); px(g, x, y, 5, 1, RAMPS.teal[2]); },
};

export function renderStock(g, shelves, showLabels, hiddenFn) {
  // 냉장고: 생수(앞 3칸), 커피(뒤 3칸)
  drawSlots(g, 'water', shelves.water, 1 * T + 3, T + 1, 3 * T - 4, 2, 5, 4, 7);
  drawSlots(g, 'coffee', shelves.coffee, 4 * T + 3, T + 1, 3 * T - 4, 2, 5, 4, 7);
  drawSlots(g, 'onigiri', shelves.onigiri, 2 * T + 3, 4 * T, 3 * T - 4, 2, 4, 5, 7);
  drawSlots(g, 'dosirak', shelves.dosirak, 5 * T + 3, 4 * T, 3 * T - 4, 2, 3, 7, 7);
  drawSlots(g, 'ramen', shelves.ramen, 2 * T + 3, 7 * T, 6 * T - 4, 2, 5, 5, 7);
  if (shelves.umbrella === undefined || shelves.__noUmbrella) drawSlots(g, 'cable', shelves.cable, 11 * T + 4, 4 * T - 1, 4 * T - 6, 1, 5, 7, 8);
  else {
    drawSlots(g, 'cable', shelves.cable, 11 * T + 3, 4 * T - 1, 2 * T - 2, 1, 4, 6, 8);
    drawSlots(g, 'umbrella', shelves.umbrella, 13 * T + 2, 4 * T - 1, 2 * T - 2, 1, 5, 4, 8);
  }
  if (showLabels) {
    label(g, 'water', shelves.water, 2 * T, T + 13);
    label(g, 'coffee', shelves.coffee, 5 * T, T + 13);
    label(g, 'onigiri', shelves.onigiri, 3 * T + 8, 6 * T - 4);
    label(g, 'dosirak', shelves.dosirak, 6 * T + 8, 6 * T - 4);
    label(g, 'ramen', shelves.ramen, 5 * T, 9 * T - 4);
    if (shelves.umbrella === undefined || shelves.__noUmbrella) label(g, 'cable', shelves.cable, 13 * T, 6 * T - 4);
    else { label(g, 'cable', shelves.cable, 12 * T, 6 * T - 4); label(g, 'umbrella', shelves.umbrella, 14 * T, 6 * T - 4); }
  }
}

function drawSlots(g, key, n, x, y, w, rows, perRow, stepX, stepY) {
  const cap = PRODUCTS[key].cap;
  let shown = 0;
  const total = rows * perRow;
  const visible = Math.round(n / cap * total);
  for (let r = 0; r < rows; r++) for (let i = 0; i < perRow; i++) {
    if (shown >= visible) return;
    const ix = x + i * Math.min(stepX + 1, Math.floor(w / perRow));
    ITEM_DRAW[key](g, ix, y + r * stepY);
    shown++;
  }
}

function label(g, key, n, cx, y) {
  const cap = PRODUCTS[key].cap;
  const s = `${n}/${cap}`;
  const w = textWidth(s) + 4;
  const x = Math.round(cx - w / 2);
  const low = n === 0 ? '#d04040' : n <= cap * 0.3 ? '#e8a020' : '#2c3146';
  px(g, x - 1, y - 1, w + 2, 9, C.out);
  px(g, x, y, w, 7, n === 0 ? '#ffd0d0' : '#fffbea');
  drawText(g, x + 2, y + 1, s, low);
}

export function drawSpill(g, s, t) {
  const x = s.x * T, y = s.y * T;
  if (s.water) {
    // 빗물 웅덩이
    px(g, x + 2, y + 6, 12, 6, '#2c3f80');
    px(g, x + 3, y + 5, 9, 8, '#4762ad');
    px(g, x + 5, y + 6, 6, 4, '#7392d6');
    if ((t * 3 | 0) % 2) px(g, x + 7, y + 7, 2, 1, '#d8ecff');
    return;
  }
  const shades = ['#8a4a20', '#b8702c', '#d89a48'];
  const blob = [[3, 6, 10, 5], [5, 4, 6, 9], [2, 8, 12, 3], [9, 9, 4, 4]];
  px(g, x + 3, y + 6, 10, 6, shades[0]);
  for (const [bx, by, bw, bh] of blob) px(g, x + bx, y + by, bw, bh, shades[1]);
  px(g, x + 5, y + 6, 3, 1, shades[2]);
  px(g, x + 10, y + 10, 2, 1, shades[2]);
  if ((t * 2 | 0) % 2) px(g, x + 6, y + 5, 1, 1, '#fff2c0');
  // 면발
  px(g, x + 7, y + 8, 3, 1, '#f7d046'); px(g, x + 9, y + 9, 2, 1, '#f7d046');
  // 엎어진 컵
  px(g, x + 1, y + 9, 4, 4, C.out); px(g, x + 1, y + 10, 3, 2, RAMPS.tie[2]);
}

// 앞쪽 유리창 너머 밤거리. rain: 0/1/2, dawn: 0~1 (05시부터 밝아짐), cold: 성에
export function drawOutside(g, t, rain, dawn = 0, cold = false, doorOpen = 0) {
  const y = (MH - 1) * T + 2;
  const lerp = (a, b, k) => '#' + [0, 2, 4].map(i => Math.round(parseInt(a.slice(1 + i, 3 + i), 16) * (1 - k) + parseInt(b.slice(1 + i, 3 + i), 16) * k).toString(16).padStart(2, '0')).join('');
  const sky = lerp('#101840', '#e8a070', dawn * 0.85);
  const skyHi = lerp('#1d2a62', '#ffd0a0', dawn * 0.9);
  for (let tx = 0; tx < MW; tx++) {
    if (tx === 9 || tx === 10) continue;
    const x = tx * T + 1;
    const glow = tx === 4 || tx === 15;
    px(g, x, y, T - 1, T - 5, glow && dawn < 0.6 ? skyHi : sky);
    if (glow && dawn < 0.7) { px(g, x + 6, y + 1, 3, 2, '#fff29a'); px(g, x + 5, y + 3, 5, 1, '#e8c05044'); }
    px(g, x + 2, y + 1, 1, T - 7, '#2c3f8044');
    if (cold) { px(g, x, y + T - 7, T - 1, 2, '#d8ecffaa'); px(g, x + 3, y + T - 8, 4, 1, '#d8ecff77'); }
  }
  // 자동문: 사람이 다가오면 양쪽으로 열린다
  const open = Math.round(doorOpen * 12);
  px(g, 9 * T, y, 2 * T, T - 2, lerp('#0e1438', '#c08060', dawn * 0.8));
  px(g, 9 * T - open, y, T, T - 2, '#2c3f80aa');
  px(g, 10 * T + open, y, T, T - 2, '#2c3f80aa');
  px(g, 10 * T - 1 - open, y, 1, T - 2, RAMPS.metal[2]);
  px(g, 10 * T + open, y, 1, T - 2, RAMPS.metal[2]);
  if (rain) {
    const n = rain >= 2 ? 70 : 26, sp = rain >= 2 ? 150 : 90;
    for (let i = 0; i < n; i++) {
      const rx = (i * 53 + Math.floor(t * sp) * (i % 3 + 1)) % VIEW_W;
      const ry = y + ((i * 7 + Math.floor(t * 40)) % (T - 6));
      px(g, rx, ry, 1, rain >= 2 ? 3 : 2, '#7392d6');
    }
  }
}

// DOM용 상품 아이콘
export function itemIcon(key, scale = 3) {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 8;
  const g = c.getContext('2d');
  ITEM_DRAW[key](g, 1, 1);
  c.style.width = 8 * scale + 'px'; c.style.height = 8 * scale + 'px';
  c.className = 'item-icon';
  return c;
}
