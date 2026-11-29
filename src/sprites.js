// 매장 안을 걷는 작은 인물 스프라이트 (12x18 + 외곽선 1px).
// 초상화와 같은 색 램프를 써서 대화창 얼굴과 매장 속 모습이 이어지게 한다.
import { RAMPS } from './palette.js';

const OUT = '#120c1c';

// H 머리, h 머리그림자, S 피부, s 피부그림자, E 눈, C 옷, c 옷그림자, P 바지, B 신발, A 모자/후드, a 모자그림자
const DOWN = [
  '...hhhhhh...',
  '..hHHHHHHh..',
  '.hHHHHHHHHh.',
  '.HHHHHHHHHHh',
  'hHHHHHHHHHHh',
  'hHSSSSSSSSHh',
  'hSSSSSSSSSSh',
  '.SSESSSSESs.',
  '.sSSSSSSSSs.',
  '..sSSSSSSs..',
  '..cCCCCCCc..',
  '.cCCCCCCCCc.',
  '.SCCCCCCCCS.',
  '.sCCCCCCCcs.',
  '..cCCCCCCc..',
  '..PPP..PPP..',
  '..PPp..PPp..',
  '..BB....BB..',
];
const UP = [
  '...hhhhhh...',
  '..hHHHHHHh..',
  '.hHHHHHHHHh.',
  '.HHHHHHHHHHh',
  'hHHHHHHHHHHh',
  'hHHHHHHHHHHh',
  'hHHHHHHHHHHh',
  '.hHHHHHHHHh.',
  '.shHHHHHHhs.',
  '..sSSSSSSs..',
  '..cCCCCCCc..',
  '.cCCCCCCCCc.',
  '.SCCCCCCCCS.',
  '.sCCCCCCCcs.',
  '..cCCCCCCc..',
  '..PPP..PPP..',
  '..PPp..PPp..',
  '..BB....BB..',
];
const SIDE = [
  '...hhhhhh...',
  '..hHHHHHHh..',
  '.hHHHHHHHHh.',
  '.HHHHHHHHHh.',
  'hHHHHHHHSSh.',
  'hHHHHHHSSSS.',
  'hHHHHHSSSSSS',
  '.hHHHSSSSES.',
  '.hhHSSSSSSs.',
  '...sSSSSss..',
  '...cCCCCc...',
  '..cCCCCCCc..',
  '..cCCSCCCc..',
  '..cCCsCCCc..',
  '...cCCCCc...',
  '...PPPPPP...',
  '...PPppPP...',
  '...BB..BB...',
];

const LEGS = {
  down: [
    ['..PPP..PPP..', '..PPp..PPp..', '..BB....BB..'],
    ['..PPP..PPP..', '..PPp...BB..', '..BB........'],
    ['..PPP..PPP..', '..BB...PPp..', '........BB..'],
  ],
  side: [
    ['...PPPPPP...', '...PPppPP...', '...BB..BB...'],
    ['...PPPPPP...', '..PPp..PPP..', '..BB....BB..'],
    ['...PPPPPP...', '....PPPP....', '....BBBB....'],
  ],
};

function applyHat(rows, dir, hat) {
  if (!hat) return rows;
  const r = rows.slice();
  if (hat === 'hood') {
    // 얼굴 둘레까지 감싼 후드
    for (let y = 0; y <= 8; y++) {
      r[y] = r[y].replace(/[Hh]/g, (m, i) => {
        if (dir === 'down' && y >= 5 && i >= 2 && i <= 9) return m;
        return m === 'H' ? 'A' : 'a';
      });
    }
    if (dir === 'down') { r[5] = 'aASSSSSSSSAa'; r[6] = 'aASSSSSSSSAa'; r[4] = 'aAAAHHHHAAAa'; }
    return r;
  }
  // 비니/모자/수면모자: 윗부분 4줄
  for (let y = 0; y <= 3; y++) r[y] = r[y].replace(/H/g, 'A').replace(/h/g, 'a');
  if (hat === 'nightcap') {
    r[0] = '...aaaaaaa..';
    r[1] = '..aAAAAAAAa.';
  }
  return r;
}

function applyLong(rows, dir) {
  const r = rows.slice();
  if (dir === 'down') {
    for (let y = 6; y <= 12; y++) { r[y] = 'h' + r[y].slice(1, 11) + 'h'; }
    r[6] = 'hHSSSSSSSSHh';
  } else if (dir === 'up') {
    for (let y = 8; y <= 12; y++) r[y] = r[y].slice(0, 2) + 'hHHHHHHh' + r[y].slice(10);
  } else {
    for (let y = 8; y <= 12; y++) r[y] = '.hH' + r[y].slice(3);
  }
  return r;
}

const cache = new Map();

// look: { hair, cloth, pants, skin, hat, style }
export function spriteFrame(look, dir, frame) {
  const key = JSON.stringify(look) + dir + frame;
  if (cache.has(key)) return cache.get(key);
  let base = dir === 'up' ? UP : dir === 'down' ? DOWN : SIDE;
  let rows = base.slice();
  const legs = (dir === 'down' || dir === 'up') ? LEGS.down : LEGS.side;
  rows.splice(15, 3, ...legs[frame % 3]);
  if (look.style === 'long') rows = applyLong(rows, dir === 'left' || dir === 'right' ? 'side' : dir);
  const hatKind = look.hat === 'raincoat' ? 'hood' : look.hat === 'pajama' ? 'nightcap' : look.hat ? 'beanie' : null;
  rows = applyHat(rows, dir === 'left' || dir === 'right' ? 'side' : dir, hatKind);
  const hair = RAMPS[look.hair] || RAMPS.hairBrown;
  const cloth = RAMPS[look.cloth] || RAMPS.navy;
  const pants = RAMPS[look.pants] || RAMPS.navy;
  const skin = RAMPS[look.skin] || RAMPS.skinLight;
  const hatR = RAMPS[look.hat] || cloth;
  const map = {
    H: hair[2], h: hair[1], S: skin[2], s: skin[1], E: '#1a1020',
    C: cloth[2], c: cloth[1], P: pants[2], p: pants[1], B: '#2a2030', A: hatR[3], a: hatR[2],
  };
  const W = 14, H = 20;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grid = Array.from({ length: H }, () => Array(W).fill(null));
  const mirror = dir === 'right';
  rows.forEach((row, y) => {
    for (let x = 0; x < 12; x++) {
      const ch = mirror ? row[11 - x] : row[x];
      if (ch === '.') continue;
      grid[y + 1][x + 1] = map[ch];
    }
  });
  // 하이라이트 한 점 (머리 윗부분)
  if (!hatKind) { if (grid[2][4]) grid[2][4] = hair[3]; if (grid[2][5]) grid[2][5] = hair[3]; }
  else { if (grid[2][4]) grid[2][4] = hatR[4]; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y][x]) { g.fillStyle = grid[y][x]; g.fillRect(x, y, 1, 1); continue; }
    const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy] && grid[y + dy][x + dx]);
    if (n) { g.fillStyle = OUT; g.fillRect(x, y, 1, 1); }
  }
  cache.set(key, c);
  return c;
}

// 작은 아이콘 (말풍선 안)
const ICONS = {
  '!': ['.##.', '.##.', '.##.', '....', '.##.'],
  '?': ['###.', '...#', '.##.', '....', '.#..'],
  '♪': ['..##', '..#.', '..#.', '###.', '##..'],
  '$': ['.##.', '#...', '.##.', '...#', '.##.'],
  '…': ['....', '....', '....', '....', '#.#.#'],
  'z': ['###.', '..#.', '.#..', '###.', '....'],
  '♥': ['#.#.', '###.', '###.', '.#..', '....'],
  '×': ['#..#', '.##.', '.##.', '#..#', '....'],
};
export function drawBubble(g, x, y, icon, color = '#1a1020') {
  const w = 9, h = 9;
  x = Math.round(x - w / 2); y = Math.round(y - h);
  g.fillStyle = OUT;
  g.fillRect(x + 1, y, w - 2, h); g.fillRect(x, y + 1, w, h - 3);
  g.fillStyle = '#fffbea';
  g.fillRect(x + 1, y + 1, w - 2, h - 3);
  g.fillStyle = OUT; g.fillRect(x + 3, y + h - 1, 2, 2);
  g.fillStyle = '#fffbea'; g.fillRect(x + 4, y + h - 2, 1, 1);
  const pat = ICONS[icon] || ICONS['!'];
  g.fillStyle = color;
  pat.forEach((row, dy) => { for (let dx = 0; dx < row.length; dx++) if (row[dx] === '#') g.fillRect(x + 2 + dx, y + 1 + dy, 1, 1); });
}

// 3x5 숫자 글꼴 (진열대 수량 표시)
const DIG = {
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'], ':': ['.', '#', '.', '#', '.'], '/': ['..#', '..#', '.#.', '#..', '#..'],
  C: ['###', '#..', '#..', '#..', '###'], A: ['###', '#.#', '###', '#.#', '#.#'], M: ['#.#', '###', '###', '#.#', '#.#'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'], E: ['###', '#..', '##.', '#..', '###'], ' ': ['.', '.', '.', '.', '.'],
};
export function drawText(g, x, y, str, color) {
  g.fillStyle = color;
  let cx = x;
  for (const ch of String(str)) {
    const d = DIG[ch] || DIG[' '];
    d.forEach((row, dy) => { for (let dx = 0; dx < row.length; dx++) if (row[dx] === '#') g.fillRect(cx + dx, y + dy, 1, 1); });
    cx += d[0].length + 1;
  }
  return cx - x - 1;
}
export function textWidth(str) {
  let w = 0;
  for (const ch of String(str)) w += (DIG[ch] || DIG[' '])[0].length + 1;
  return w - 1;
}
