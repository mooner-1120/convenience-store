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

// 다리: 0 서기, 1 왼발 앞, 2 오른발 앞
const LEGS = {
  down: [
    ['..PPP..PPP..', '..PPp..PPp..', '..BB....BB..'],
    ['..PPP..PPP..', '..BBp..PPp..', '........BB..'],
    ['..PPP..PPP..', '..PPp..BBp..', '..BB........'],
  ],
  side: [
    ['...PPPPPP...', '...PPppPP...', '...BB..BB...'],
    ['...PPPPPP...', '..pp....PP..', '.BB......BB.'],
    ['...PPPPPP...', '..PP....pp..', '.BB......BB.'],
  ],
};

function setCh(rows, y, x, ch) {
  if (!rows[y]) return;
  rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
}

// 걸을 때 팔을 앞뒤로 흔든다
function swingArms(rows, dir, frame) {
  if (!frame) return;
  if (dir === 'side') {
    // 손 위치(가운데 S)를 앞(오른쪽)·뒤로 옮긴다
    setCh(rows, 12, 5, 'C'); setCh(rows, 13, 5, 'C');
    const hx = frame === 1 ? 7 : 3;
    setCh(rows, 12, hx, 'S'); setCh(rows, 13, hx, 's');
    return;
  }
  const down = frame === 1 ? 1 : 10, up = frame === 1 ? 10 : 1;
  // 내려가는 팔: 손이 한 칸 아래로
  setCh(rows, 12, down, 'c'); setCh(rows, 13, down, 'S'); setCh(rows, 14, down, 's');
  // 올라가는 팔: 손이 한 칸 위로
  setCh(rows, 11, up, 'S'); setCh(rows, 12, up, 's'); setCh(rows, 13, up, 'c');
}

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
  swingArms(rows, dir === 'left' || dir === 'right' ? 'side' : dir, frame % 3);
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
  const mirror = dir === 'left'; // 옆모습 원본은 오른쪽을 본다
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
  R: ['##.', '#.#', '##.', '#.#', '#.#'], '+': ['...', '.#.', '###', '.#.', '...'], ',': ['.', '.', '.', '#', '#'], '-': ['...', '...', '###', '...', '...'], E: ['###', '#..', '##.', '#..', '###'], ' ': ['.', '.', '.', '.', '.'],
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

// 고양이 스프라이트 (옆모습 12x9, 외곽선 포함 14x11)
const CAT = [
  ['............', '.O.O........', '.OOO........', 'OGOGO.......', 'OOOOOOOOOO.O', '.OOOOOOOOOOO', '..OOOOOOOO..', '..O.O..O.O..', '............'],
  ['............', '.O.O........', '.OOO........', 'OGOGO.......', 'OOOOOOOOOO..', '.OOOOOOOOOOO', '..OOOOOOOO.O', '...O.O.O.O..', '............'],
];
export function catFrame(dir, frame, sleeping = false) {
  const key = 'cat' + dir + frame + sleeping;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = 14; c.height = 11;
  const g = c.getContext('2d');
  const fur = RAMPS.hairBlond;
  let rows = CAT[frame % 2];
  if (sleeping) rows = ['............', '............', '............', '............', '..OOOOOO....', '.OOOOOOOOO..', 'OOOOOOOOOOO.', '.OOOOOOOOOO.', '............'];
  const grid = Array.from({ length: 11 }, () => Array(14).fill(null));
  const mirror = dir === 'right';
  rows.forEach((row, y) => [...row].forEach((ch, i) => {
    const x = mirror ? 11 - i : i;
    if (ch === '.') return;
    grid[y + 1][x + 1] = ch === 'G' ? '#3f8a59' : ((x + y) % 3 === 0 ? fur[1] : y < 5 ? fur[3] : fur[2]);
  }));
  for (let y = 0; y < 11; y++) for (let x = 0; x < 14; x++) {
    if (grid[y][x]) { g.fillStyle = grid[y][x]; g.fillRect(x, y, 1, 1); continue; }
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy] && grid[y + dy][x + dx])) { g.fillStyle = OUT; g.fillRect(x, y, 1, 1); }
  }
  cache.set(key, c);
  return c;
}

// 로봇 청소기 (12x7 원반)
export function robotFrame(t) {
  const c = document.createElement('canvas'); c.width = 14; c.height = 9;
  const g = c.getContext('2d');
  const m = RAMPS.metal;
  const rows = ['...OOOOOO...', '.OOaaaaaaOO.', 'OaAAAAAAAAaO', 'OaAAALLAAAaO', 'OaaaaaaaaaaO', '.OOddddddOO.', '...OOOOOO...'];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = ch === 'O' ? OUT : ch === 'A' ? m[3] : ch === 'a' ? m[2] : ch === 'd' ? m[1] : ((t * 4 | 0) % 2 ? '#55ff9a' : '#1b5552');
    g.fillRect(x + 1, y + 1, 1, 1);
  }));
  return c;
}
