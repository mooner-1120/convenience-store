// 64x64 픽셀 초상화 생성기. 모든 인물이 같은 비율·조명·외곽선 규칙으로 그려진다.
import { Painter, sphereShade, ell, rect, and, or, not, poly } from './painter.js';
import { RAMPS, IRIS, BAYER4 } from './palette.js';

const W = 64, H = 64;
const CX = 32, CY = 30; // 얼굴 중심

const BG = {
  navy:   ['#0c1030', '#141c48', '#1d2a62'],
  teal:   ['#08202a', '#0e3340', '#164a58'],
  plum:   ['#1c0c26', '#2a1438', '#3c1e4e'],
  amber:  ['#2a160c', '#3c2210', '#563416'],
  green:  ['#0a1e18', '#123024', '#1c4434'],
  cctv:   ['#06140e', '#0a2016', '#10301e'],
};

function faceMask(fw = 12.5, fh = 15, jaw = 0.16) {
  return (x, y) => {
    const dx = x - CX, dy = y - CY;
    if (dy <= 0) return (dx / fw) ** 2 + (dy / fh) ** 2 <= 1;
    const t = dy / (fh + 0.5);
    if (t >= 1) return false;
    const hw = fw * Math.sqrt(1 - t ** 2.4) * (1 - jaw * t);
    return Math.abs(dx) <= hw;
  };
}

function bangLine(style, x) {
  const dx = x - CX;
  switch (style) {
    case 'messy': return CY - 7 + 3.2 * Math.abs(Math.sin(x * 0.62)) + (dx > 0 ? 1 : 0);
    case 'short': return CY - 7 + 2.6 * Math.abs(Math.sin(x * 0.55 + 0.6));
    case 'bob':   return CY - 5 + (Math.abs(dx) > 9 ? 3 : 0);
    case 'slick': return CY - 11 + Math.max(0, (dx + 4) * 0.12) + (Math.abs(dx) > 10 ? 4 : 0);
    case 'swept': return CY - 8 + (dx < 0 ? 5 - (dx + 12) * 0.38 : -1 + dx * 0.05) + 1.4 * Math.abs(Math.sin(x * 0.5));
    case 'pony':  return CY - 8 + 2.2 * Math.abs(Math.sin(x * 0.45 + 1.2)) + (Math.abs(dx) > 10 ? 3 : 0);
    case 'thin':  return CY - 11;
    default:      return CY - 7;
  }
}

export function drawPortrait(spec) {
  const p = new Painter(W, H);
  const skin = spec.skin || 'skinLight';
  const hairR = spec.hair || 'hairBrown';
  const cloth = spec.cloth || 'hoodie';
  const style = spec.hairStyle || 'short';
  const expr = spec.expr || 'normal';

  p.material('skin', skin);
  p.material('ear', skin);
  p.material('neck', skin);
  p.material('hand', skin);
  p.material('hairBack', hairR);
  p.material('hair', hairR);
  p.material('body', cloth);
  p.material('shirt', spec.shirt || 'shirt');
  p.material('tie', spec.tieRamp || 'tie');
  p.material('acc', spec.accRamp || 'raincoat');
  p.material('acc2', spec.acc2Ramp || 'white');
  p.material('doll', 'bunny');
  p.material('dollEar', 'pink');

  // ── 배경: 세로 그라데이션 + 디더 + 가게 조명 빛무리
  const bg = BG[spec.bg || 'navy'];
  p.background((x, y) => {
    const glow = Math.max(0, 1 - Math.hypot(x - 44, y - 14) / 40);
    let t = y / H * 1.6 + BAYER4[y & 3][x & 3] * 0.9 - glow * 0.9;
    t = Math.max(0, Math.min(2, Math.round(t + 0.2)));
    return bg[2 - t];
  });

  const fw = spec.faceW || 13.5, fh = spec.faceH || 16;
  const face = faceMask(fw, fh, spec.jaw ?? 0.16);

  // ── 뒷머리 (긴 머리 / 단발 / 포니테일)
  const hairEll = ell(CX, CY - 3, fw + 2.3, fh + 1.2);
  const hairShade = (x, y) => {
    const s = sphereShade(CX - 3, CY - 8, fw + 5, fh + 4)(x, y);
    const ny = (y - (CY - 3)) / (fh + 1.2), nx = (x - CX) / (fw + 2.3);
    const ring = Math.abs(Math.hypot(nx * 0.9, ny) - 0.72) < 0.07 && ny < -0.1 && nx < 0.55;
    return ring ? 4 : s;
  };
  if (style === 'long' || style === 'swept') {
    p.fill(or(hairEll, and(rect(CX - fw - 3, CY - 6, CX + fw + 3, 58), (x, y) => y < 58 - Math.abs(x - CX) * 0.3)), 'hairBack', 0.5, (x, y) => hairShade(x, y) - 0.6);
  }
  if (style === 'bob') {
    p.fill(or(hairEll, and(rect(CX - fw - 3.5, CY - 6, CX + fw + 3.5, CY + 12), (x, y) => y < CY + 12 - Math.abs(Math.sin(x * 0.9)) * 1.5)), 'hairBack', 0.5, (x, y) => hairShade(x, y) - 0.4);
  }
  if (style === 'pony') {
    p.fill(or(hairEll, ell(CX + fw + 2, CY + 4, 4.5, 13)), 'hairBack', 0.5, (x, y) => hairShade(x, y) - 0.5);
  }

  // ── 몸통
  const bodyMask = and(ell(CX, 70, 30, 23), rect(0, 44, W, H));
  p.fill(bodyMask, 'body', 2, (x, y) => {
    let t = sphereShade(CX - 10, 52, 30, 22)(x, y) + 0.2;
    if (spec.outfit === 'pajama' && Math.floor(x) % 5 === 0) t += 1.2;
    // 팔 경계 주름
    if (Math.abs(Math.abs(x - CX) - 18) < 0.8 && y > 54) t -= 1;
    return t;
  });

  // ── 목
  p.fill(and(rect(CX - 5, CY + 6, CX + 5, 52), (x, y) => y < 50 + (Math.abs(x - CX) < 4 ? 2 : 0)), 'neck', 1.5, (x, y) => y < CY + 18 ? 1.3 : 2.0 - (x > CX + 2 ? 0.7 : 0));

  // ── 옷 디테일 (재질 단위)
  outfitShapes(p, spec);

  // ── 귀
  const earY = CY + 1;
  if (style !== 'bob' && style !== 'long') {
    p.fill(ell(CX - fw + 0.2, earY, 2.4, 3.8), 'ear', 2.6, (x) => x < CX - fw ? 2.6 : 1.6);
    p.fill(ell(CX + fw - 0.2, earY, 2.4, 3.8), 'ear', 2.6, (x) => x > CX + fw ? 1.6 : 1.2);
  }

  // ── 얼굴
  p.fill(face, 'skin', 3, (x, y) => {
    let t = sphereShade(CX - 4, CY - 6, fw + 8, fh + 6)(x, y) + 0.35;
    const dx = x - CX, dy = y - CY;
    // 광대 아래 / 턱 옆 그림자
    if (dx > fw - 4 && dy > -2) t -= 0.6;
    if (dy > fh - 4) t -= 0.5;
    // 코 옆 그림자
    if (dx > 0.5 && dx < 2.5 && dy > 2 && dy < 6) t -= 0.7;
    return t;
  }, 0.45);

  // ── 앞머리
  if (style !== 'bald') {
    const top = and(hairEll, (x, y) => y < bangLine(style, x));
    let side = () => false;
    if (style === 'bob') side = and(hairEll, (x) => Math.abs(x - CX) > fw - 2.5);
    if (style === 'long' || style === 'swept') side = and(rect(CX - fw - 3, CY - 8, CX + fw + 3, CY + 16), (x, y) => Math.abs(x - CX) > fw - 1.8 + Math.max(0, (y - CY) * 0.05));
    if (style === 'short' || style === 'messy' || style === 'pony') side = and(hairEll, (x, y) => Math.abs(x - CX) > fw - 1.2 && y < CY - 1);
    if (style === 'slick') side = and(hairEll, (x, y) => Math.abs(x - CX) > fw - 0.8 && y < CY - 2);
    let spikes = () => false;
    if (style === 'messy') {
      spikes = (x, y) => {
        const a = Math.atan2(y - (CY - 3), x - CX);
        const r = Math.hypot((x - CX) / (fw + 2.3), (y - (CY - 3)) / (fh + 1.2));
        return y < CY - 4 && r < 1 + 0.16 * Math.max(0, Math.sin(a * 7 + 1.3));
      };
    }
    p.fill(or(top, side, spikes), 'hair', 4, hairShade);
    p.castShadow(['hair'], 'skin', 2, 1);
  }

  // ── 모자·후드 등 머리 위 소품
  headwear(p, spec, fw, fh);

  p.castShadow(['skin', 'ear'], 'neck', 3, 1);
  p.castShadow(['skin'], 'body', 0, 0);

  // ── 소품 (인형 등) — 외곽선 전에 재질로
  if (spec.doll) drawDoll(p);

  p.resolve();

  // ── 얼굴 디테일 (외곽선 이후 픽셀 단위)
  faceDetails(p, spec, expr, fw, fh);
  if (spec.glasses) glasses(p, spec.glasses);
  if (spec.outfit === 'suit') suitDetails(p);
  if (spec.outfit === 'hoodie') hoodieDetails(p, spec);
  if (spec.outfit === 'pajama') pajamaDetails(p);
  if (spec.outfit === 'raincoat') raincoatDetails(p);
  if (spec.outfit === 'vest') vestDetails(p);
  if (spec.headset) headsetDetails(p);
  if (spec.doll) dollDetails(p);
  if (spec.sweat) sweatDrop(p);
  if (spec.zzz) zzz(p);
  if (spec.drip) rainDrops(p);
  p.shiftDown(3);
  return p;
}

function outfitShapes(p, spec) {
  const o = spec.outfit;
  if (o === 'suit') {
    // 흰 셔츠 V
    p.fill(and(rect(0, 46, W, H), (x, y) => Math.abs(x - CX) < (y - 45) * 0.42 + 2.5 && y < 64), 'shirt', 2.4, (x, y) => 3 - (Math.abs(x - CX) > 3 ? 0.8 : 0) - (y < 49 ? 1 : 0));
    // 넥타이
    p.fill(or(rect(CX - 1.6, 47.5, CX + 1.6, 50.5), and(rect(0, 50, W, 64), (x, y) => Math.abs(x - CX + 0.1) <= 1.2 + (y - 50) * 0.16)), 'tie', 2.6, (x, y) => (x < CX ? 3 : 2) + (y < 50.5 ? 0.6 : 0));
  }
  if (o === 'hoodie') {
    // 후드 목 둘레
    p.fill(and(ell(CX, 48.5, 13.5, 5.2), not(ell(CX, 47.5, 7.5, 3.4))), 'acc2', 2.2, (x, y) => sphereShade(CX - 4, 46, 14, 6)(x, y) + 0.3);
  }
  if (o === 'pajama') {
    // 넓은 칼라
    p.fill(poly([[CX - 11, 45.5], [CX - 1, 50], [CX - 5, 57], [CX - 13, 49]]), 'shirt', 2.4, (x) => 3 - (x > CX - 4 ? 1 : 0));
    p.fill(poly([[CX + 11, 45.5], [CX + 1, 50], [CX + 5, 57], [CX + 13, 49]]), 'shirt', 2.4, () => 2);
  }
  if (o === 'raincoat') {
    // 목 아래 여밈
    p.fill(rect(CX - 1, 49, CX + 1, 64), 'acc', 2.4, () => 1.4);
  }
  if (o === 'vest') {
    // 흰 셔츠 위에 조끼 (몸통 재질=셔츠, 조끼=acc)
    p.fill(and(ell(CX, 70, 30, 23), rect(0, 44, W, H), (x, y) => Math.abs(x - CX) > (y - 44) * 0.36 + 3.5), 'acc', 2.5, (x, y) => sphereShade(CX - 10, 52, 30, 22)(x, y) + 0.3);
  }
  if (o === 'cardigan') {
    p.fill(and(rect(0, 46, W, H), (x, y) => Math.abs(x - CX) < (y - 45) * 0.25 + 3), 'shirt', 2.4, () => 2.6);
  }
}

function headwear(p, spec, fw, fh) {
  const h = spec.headwear;
  if (h === 'hood') {
    // 얼굴 둘레를 감싸는 우비 후드
    const outer = ell(CX, CY - 1, fw + 5.5, fh + 4.5);
    const opening = or(ell(CX, CY + 1.5, fw + 0.6, fh + 0.4), rect(CX - fw + 1, CY + 2, CX + fw - 1, 64));
    p.fill(and(outer, not(opening), rect(0, 0, W, 50)), 'acc', 6, (x, y) => {
      let t = sphereShade(CX - 6, CY - 10, fw + 12, fh + 10)(x, y) + 0.3;
      const r = Math.hypot((x - CX) / (fw + 0.6), (y - CY - 1.5) / (fh + 0.4));
      if (r < 1.16) t -= 1.1; // 안쪽 테두리 그림자
      return t;
    });
    p.castShadow(['acc'], 'hair', 3, 1);
    p.castShadow(['acc'], 'skin', 2, 1);
  }
  if (h === 'nightcap') {
    // 머리 윗부분을 덮고 오른쪽으로 축 늘어진 수면 모자
    const crown = and(ell(CX, CY - 3, fw + 3, fh + 2.2), (x, y) => y < CY - 8 + (x - CX) * 0.08);
    const tail = poly([[CX - 2, CY - 18], [CX + 10, CY - 17], [CX + 19, CY - 8], [CX + 22, CY + 2], [CX + 18, CY + 3], [CX + 13, CY - 6], [CX + 4, CY - 10]]);
    p.fill(or(crown, tail), 'acc', 6, (x, y) => {
      let t = sphereShade(CX - 6, CY - 16, fw + 10, fh + 6)(x, y) + 0.4;
      if (x > CX + 12 && y > CY - 9) t -= 0.6;
      return t;
    }, 0.6);
    // 접힌 띠
    p.fill(and(ell(CX, CY - 2, fw + 3.8, fh + 2.4), (x, y) => { const b = CY - 8 + (x - CX) * 0.08; return y >= b - 1 && y < b + 2.5; }), 'acc2', 6.5, (x) => 3.2 - (x - CX) * 0.05, 0.5);
    // 방울
    p.fill(ell(CX + 20.5, CY + 4, 3.6, 3.6), 'acc2', 7, sphereShade(CX + 19.5, CY + 3, 3.8, 3.8), 0.5);
    p.castShadow(['acc2', 'acc'], 'hair', 2, 1);
    p.castShadow(['acc2'], 'skin', 2, 1);
  }
  if (h === 'beanie') {
    p.fill(and(ell(CX, CY - 4, fw + 3, fh + 2.4), (x, y) => y < CY - 8), 'acc', 6, (x, y) => sphereShade(CX - 5, CY - 14, fw + 6, fh)(x, y) + (Math.floor(x) % 3 === 0 ? -0.6 : 0.2));
    p.fill(and(ell(CX, CY - 4, fw + 3.4, fh + 2.8), (x, y) => y >= CY - 11 && y < CY - 7), 'acc', 6.2, (x) => 2.6 - (x - CX) * 0.05);
    p.castShadow(['acc'], 'hair', 2, 1);
    p.castShadow(['acc'], 'skin', 2, 1);
  }
  if (h === 'cap') {
    p.fill(and(ell(CX, CY - 5, fw + 2.6, fh + 0.5), (x, y) => y < CY - 7), 'acc', 6, sphereShade(CX - 5, CY - 14, fw + 6, fh));
    p.fill(and(ell(CX - 5, CY - 7, fw + 6, 3.2), (x, y) => y > CY - 8.5), 'acc', 6.3, () => 1.6);
    p.castShadow(['acc'], 'skin', 3, 1);
  }
}

function drawDoll(p) {
  // 토끼 인형을 오른쪽 아래에 안고 있다
  p.fill(ell(47, 44, 2.2, 7), 'dollEar', 8, () => 2.6);
  p.fill(ell(53.5, 45, 2.2, 7), 'dollEar', 8, () => 2.4);
  p.fill(ell(47, 44.5, 1, 5), 'doll', 8.1, () => 3);
  p.fill(ell(53.5, 45.5, 1, 5), 'doll', 8.1, () => 3);
  p.fill(ell(50, 54, 7.6, 6.6), 'doll', 8.5, sphereShade(47, 51, 8, 7));
  p.fill(ell(50, 64, 8, 5.5), 'doll', 8.4, sphereShade(46, 60, 9, 6));
  // 인형을 받친 손
  p.fill(ell(42, 61, 3.6, 2.8), 'hand', 9, sphereShade(41, 60, 4, 3));
}

function dollDetails(p) {
  const d = '#2a1e2e';
  p.px(47, 53, d); p.px(53, 53, d);
  p.px(47, 52, '#ffffff');
  p.px(53, 52, '#ffffff');
  p.pattern(49, 55, ['LL', '.L'], { L: '#c25a8c' });
  p.px(45, 56, '#f095b4'); p.px(55, 56, '#f095b4');
  // 꿰맨 자국
  p.px(50, 59, '#b8a0b4'); p.px(51, 60, '#b8a0b4'); p.px(50, 61, '#b8a0b4');
}

function faceDetails(p, spec, expr, fw, fh) {
  const skin = RAMPS[spec.skin || 'skinLight'];
  const hair = RAMPS[spec.hair || 'hairBrown'];
  const iris = IRIS[spec.eyes || 'brown'];
  const lip = RAMPS.lip;
  const lash = spec.lash || hair[0];
  const ey = CY + (spec.eyeY ?? 0);
  const map = {
    L: lash, l: hair[1],
    W: '#f6f1f4', w: '#c9bccb',
    I: iris[0], i: iris[1], j: iris[2],
    h: '#ffffff',
    s: skin[1], S: skin[2], k: skin[3], o: skin[0],
  };
  const lx = CX - 10, rx = CX + 4; // 왼눈/오른눈 시작 x
  const eyes = {
    normal: ['.LLLLL', 'LWhiIl', '.wjIIW', '..sss.'],
    happy:  ['......', '.LLLL.', 'L....L', '......'],
    sleepy: ['......', '.ssss.', 'LLLLLL', '.wjIIw'],
    sad:    ['..LLL.', '.LhiIl', 'LwjIIW', '..sss.'],
    angry:  ['L.....', '.LLLL.', 'LWhIIL', '.wjII.'],
    surprised: ['.LLLL.', 'LWhiWL', 'LWjIWL', '.LWWL.'],
    smug:   ['......', '.LLLLL', 'LwhIIl', '.sssss'],
    wink:   ['.LLLLL', 'LWhiIl', '.wjIIW', '..sss.'],
  };
  const e = eyes[expr] || eyes.normal;
  p.pattern(lx, ey, e, map);
  if (expr === 'wink') p.pattern(rx, ey, ['......', '.LLLL.', 'L....L', '......'], map, true);
  else p.pattern(rx, ey, e, map, true);

  // 눈썹
  const brow = spec.brow || hair[0];
  const bm = { B: brow, b: hair[1] };
  const brows = {
    normal: ['.bBBBb', 'B.....'],
    happy:  ['.bBBB.', 'B....b'],
    sleepy: ['......', 'bBBBBb'],
    sad:    ['....bB', '.bBBb.'],
    angry:  ['BBb...', '..bBBB'],
    surprised: ['.bBBB.', 'b....b'],
    smug:   ['.bBBBb', 'B.....'],
    wink:   ['.bBBBb', 'B.....'],
  };
  const br = brows[expr] || brows.normal;
  const by = ey - 4 + (expr === 'surprised' ? -1 : 0);
  p.pattern(lx, by, br, bm);
  p.pattern(rx, by, br, bm, true);

  // 코
  p.px(CX + 1, CY + 6, skin[1]);
  p.px(CX, CY + 7, skin[1]);
  p.px(CX - 1, CY + 5, skin[3]);

  // 입
  const my = CY + 10 + (spec.mouthY ?? 0);
  const mm = { M: lip[1], m: lip[2], D: '#3a1020', T: lip[3], s: skin[1], k: skin[3] };
  const mouths = {
    normal: ['.MMm.', '..s..'],
    happy:  ['M...M', '.DDD.', '..T..'],
    smile:  ['M...M', '.MMm.', '.....'],
    sad:    ['.MMM.', 'M...M'],
    angry:  ['MMMMM', '.sss.'],
    surprised: ['.DD.', 'D..D', '.DD.'],
    sleepy: ['.Mm..', '.....'],
    smug:   ['....M', '.MMM.'],
    open:   ['.MMM.', 'MDDDM', '.MTM.'],
  };
  const mouthKey = spec.mouth || ({ happy: 'happy', sad: 'sad', angry: 'angry', surprised: 'surprised', sleepy: 'sleepy', smug: 'smug', wink: 'smile' }[expr] || 'normal');
  const mo = mouths[mouthKey];
  p.pattern(CX - Math.floor(mo[0].length / 2), my, mo, mm);

  // 볼 홍조
  if (spec.blush || expr === 'happy') {
    for (const bx of [CX - 10, CX + 7]) {
      p.px(bx, CY + 6, '#e98a8a'); p.px(bx + 2, CY + 6, '#e98a8a');
      p.px(bx + 1, CY + 7, '#d87a7a');
    }
  }
  // 다크서클
  if (spec.tired) {
    for (const bx of [lx + 1, rx + 1]) for (let i = 0; i < 4; i++) if ((i & 1) === 0) p.px(bx + i, ey + 4, '#9a6a8a');
  }
  // 수염 자국: 턱 주변에만 옅게
  if (spec.stubble) {
    for (let y = CY + 12; y <= CY + 15; y++) for (let x = CX - 6; x <= CX + 6; x++) {
      if (((x + y) & 1) === 0 && p.colorAt(x, y) === skin[2]) p.px(x, y, skin[1]);
    }
  }
  // 주름 (할아버지)
  if (spec.wrinkles) {
    p.px(CX - 10, ey + 1, skin[1]); p.px(CX + 10, ey + 1, skin[1]);
    p.px(CX - 5, CY + 8, skin[1]); p.px(CX + 5, CY + 8, skin[1]);
  }
}

function glasses(p, kind) {
  const f = kind === 'round' ? '#2a1e30' : '#1a1a28';
  const g = '#a8c8f0';
  const ey = CY - 1;
  for (const x0 of [CX - 11, CX + 3]) {
    for (let x = x0; x < x0 + 8; x++) { p.px(x, ey, f); p.px(x, ey + 6, f); }
    for (let y = ey; y <= ey + 6; y++) { p.px(x0, y, f); p.px(x0 + 7, y, f); }
    p.px(x0 + 1, ey + 1, g); p.px(x0 + 2, ey + 1, g); p.px(x0 + 1, ey + 2, g);
  }
  p.px(CX - 2, ey + 2, f); p.px(CX - 1, ey + 1, f); p.px(CX, ey + 1, f); p.px(CX + 1, ey + 2, f);
  p.px(CX - 12, ey + 2, f); p.px(CX - 13, ey + 2, f); p.px(CX + 11, ey + 2, f); p.px(CX + 12, ey + 2, f);
}

function suitDetails(p) {
  const r = RAMPS.suit;
  // 라펠 선
  for (let y = 47; y < 64; y++) {
    const off = Math.round((y - 45) * 0.42 + 2.5);
    p.px(CX - off - 1, y, r[0]); p.px(CX + off, y, r[0]);
    if (y > 50 && y < 58) { p.px(CX - off - 2, y, r[3]); }
  }
  p.px(CX - 9, 58, r[4]); // 행커치프
  p.px(CX - 10, 58, '#e8e0ff'); p.px(CX - 9, 57, '#e8e0ff');
}

function hoodieDetails(p, spec) {
  const s = RAMPS[spec.acc2Ramp || 'white'];
  for (let y = 51; y < 59; y++) { p.px(CX - 3, y, s[2]); p.px(CX + 3, y, s[1]); }
  p.px(CX - 3, 59, s[3]); p.px(CX + 3, 59, s[2]);
  // 주머니 선
  const b = RAMPS[spec.cloth || 'hoodie'];
  for (let x = CX - 12; x <= CX + 12; x++) if (x < CX - 7 || x > CX + 7) p.px(x, 61, b[1]);
}

function pajamaDetails(p) {
  const r = RAMPS.pajama;
  for (const y of [53, 58, 63]) { p.px(CX, y, '#ffffff'); p.px(CX, y + 1, r[1]); }
  for (let y = 52; y < 64; y++) p.px(CX + 1, y, r[1]);
}

function raincoatDetails(p) {
  const r = RAMPS.raincoat;
  for (const y of [52, 57, 62]) { p.px(CX - 3, y, r[0]); p.px(CX + 2, y, r[0]); p.px(CX - 3, y - 1, r[4]); }
  // 빗방울 반짝임
  for (const [x, y] of [[16, 52], [46, 50], [20, 60], [12, 20], [52, 24], [50, 34]]) {
    if (p.colorAt(x, y) && Object.values(RAMPS.raincoat).includes(p.colorAt(x, y))) { p.px(x, y, '#ffffff'); p.px(x, y + 1, r[3]); }
  }
}

function vestDetails(p) {
  const r = RAMPS.vest;
  for (let y = 50; y < 64; y++) {
    const off = Math.round((y - 44) * 0.36 + 3.5);
    p.px(CX - off - 1, y, r[0]); p.px(CX + off, y, r[0]);
  }
  // 명찰
  for (let x = CX + 9; x < CX + 15; x++) { p.px(x, 54, '#f0f0f8'); p.px(x, 55, '#c8cede'); }
  p.px(CX + 10, 54, '#4762ad'); p.px(CX + 11, 54, '#4762ad');
}

function headsetDetails(p) {
  const m = RAMPS.metal;
  // 머리띠
  for (let a = Math.PI * 1.05; a <= Math.PI * 1.95; a += 0.02) {
    const x = CX + Math.cos(a) * 15.2, y = CY - 2 + Math.sin(a) * 17.2;
    p.px(x, y, m[0]);
    p.px(x, y + 1, m[2]);
  }
  // 이어컵
  for (let y = CY - 3; y <= CY + 5; y++) for (let x = CX - 17; x <= CX - 12; x++) {
    const d = ((x - (CX - 14.5)) / 3) ** 2 + ((y - (CY + 1)) / 4.6) ** 2;
    if (d <= 1) p.px(x, y, d > 0.6 ? m[0] : (x < CX - 14.5 ? m[3] : m[1]));
  }
  // 마이크
  for (let i = 0; i < 12; i++) p.px(CX - 13 + i, CY + 5 + Math.round(i * 0.42), m[0]);
  p.px(CX - 1, CY + 10, '#1a1a28'); p.px(CX - 2, CY + 10, '#1a1a28'); p.px(CX - 1, CY + 9, '#3a4056');
}

function sweatDrop(p) {
  p.pattern(CX + 13, CY - 10, ['.a.', 'aba', 'abb', '.a.'], { a: '#4a78b0', b: '#bfe4ff' });
}
function zzz(p) {
  p.pattern(6, 9, ['ZZZZ', '..Z.', '.Z..', 'ZZZZ'], { Z: '#cfc2f0' });
  p.pattern(12, 4, ['ZZZ', '.Z.', 'ZZZ'], { Z: '#9a88d0' });
}
function rainDrops(p) {
  for (const [x, y] of [[6, 8], [14, 3], [58, 12], [4, 30], [60, 40], [10, 44]]) {
    p.px(x, y, '#7392d6'); p.px(x, y + 1, '#4762ad');
  }
}

// 길고양이 (치즈 태비)
export function drawCat(expr = 'normal') {
  const p = new Painter(W, H);
  p.material('fur', 'hairBlond');
  p.material('chest', 'white');
  p.material('earIn', 'pink', { outline: false });
  p.background((x, y) => BG.green[Math.max(0, Math.min(2, Math.round(2 - y / H * 1.8 + BAYER4[y & 3][x & 3] * 0.9)))]);
  const angry = expr === 'angry';
  // 몸통
  p.fill(ell(32, 66, 22, 18), 'fur', 1, sphereShade(26, 56, 24, 18));
  p.fill(ell(32, 62, 9, 10), 'chest', 1.5, sphereShade(30, 58, 10, 10));
  // 귀
  const earL = angry ? [[13, 26], [16, 10], [26, 20]] : [[14, 24], [17, 6], [27, 18]];
  const earR = angry ? [[51, 26], [48, 10], [38, 20]] : [[50, 24], [47, 6], [37, 18]];
  p.fill(poly(earL), 'fur', 2, () => 2.8);
  p.fill(poly(earR), 'fur', 2, () => 2.2);
  p.fill(poly(earL.map(([x, y], i) => i === 1 ? [x + 1, y + 4] : [x + (i === 0 ? 3 : -2), y - 1])), 'earIn', 2.1, () => 2);
  p.fill(poly(earR.map(([x, y], i) => i === 1 ? [x - 1, y + 4] : [x + (i === 0 ? -3 : 2), y - 1])), 'earIn', 2.1, () => 1);
  // 머리
  p.fill(ell(32, 34, 19, 15), 'fur', 3, (x, y) => {
    let t = sphereShade(26, 28, 22, 18)(x, y) + 0.3;
    // 이마 줄무늬
    if (y < 28 && [29, 32, 35].some(sx => Math.abs(x - sx - (y - 20) * 0.05) < 0.8)) t -= 1.3;
    // 볼 줄무늬
    if (Math.abs(Math.abs(x - 32) - 15) < 2.5 && [32, 35].some(sy => Math.abs(y - sy) < 0.7)) t -= 1.2;
    return t;
  });
  // 주둥이
  p.fill(ell(32, 41, 8, 5.5), 'chest', 3.5, sphereShade(30, 39, 9, 6));
  p.resolve();
  const eyeY = 32;
  const eye = { G: '#6cbf79', g: '#3f8a59', P: '#0b0916', h: '#ffffff', L: '#3a2410' };
  const eyes = {
    normal: ['.LLLL.', 'LGGPGL', 'LGhPgL', 'LgGPgL', '.LLLL.'],
    happy: ['......', '.L..L.', 'L....L', '......', '......'],
    angry: ['L.....', 'LLLLL.', 'LGGPGL', '.LgPgL', '..LLL.'],
    surprised: ['.LLLL.', 'LGPPGL', 'LGhPPL', 'LgPPgL', '.LLLL.'],
    sad: ['..LLL.', '.LGPGL', 'LGhPgL', 'LgGPgL', '.LLLL.'],
  };
  const e = eyes[expr] || eyes.normal;
  p.pattern(21, eyeY - 2, e, eye);
  p.pattern(37, eyeY - 2, e, eye, true);
  // 코와 입
  p.pattern(30, 38, ['PPPP', '.PP.'], { P: '#e98db4' });
  p.pattern(28, 40, ['..LL..', '.L..L.', 'L....L'].map(r => r), { L: '#3a2410' });
  if (expr === 'surprised' || expr === 'angry') p.pattern(31, 42, ['DD', 'DD'], { D: '#7a2f5a' });
  // 수염
  for (const [x0, dir] of [[22, -1], [42, 1]]) {
    for (let i = 0; i < 9; i++) { p.px(x0 + dir * i, 40 + Math.round(i * 0.15), '#fffbea'); p.px(x0 + dir * i, 43 + Math.round(i * 0.35), '#fffbea'); }
  }
  return p;
}

// 키오스크(무인 계산대) 화면 얼굴
export function drawKiosk(expr = 'normal') {
  const p = new Painter(W, H);
  p.material('case', 'metal');
  p.material('screen', 'teal', { outline: false });
  p.material('slot', 'suit');
  p.background((x, y) => BG.cctv[Math.max(0, Math.min(2, Math.round(y / H * 2 + BAYER4[y & 3][x & 3])))]);
  p.fill(rect(12, 6, 52, 64), 'case', 1, (x, y) => sphereShade(24, 14, 30, 40)(x, y) + 0.4);
  p.fill(rect(16, 10, 48, 38), 'screen', 2, (x, y) => (expr === 'error' ? 1.2 : 2.3) + (y < 14 ? 0.8 : 0) - ((y & 1) ? 0.4 : 0));
  p.fill(rect(20, 44, 44, 47), 'slot', 2, () => 1.4);
  p.fill(rect(26, 52, 38, 58), 'slot', 2, () => 2);
  p.resolve();
  const c = expr === 'error' ? '#ff6a5a' : '#dcfff4';
  const faces = {
    normal: { e: ['.cc.', 'cccc', '.cc.'], m: ['c......c', '.cccccc.'] },
    error:  { e: ['c..c', '.cc.', 'c..c'], m: ['.cccccc.', 'c......c'] },
    happy:  { e: ['.cc.', 'c..c', '....'], m: ['c......c', '.cccccc.'] },
  };
  const f = faces[expr] || (expr === 'angry' || expr === 'sad' ? faces.error : faces.normal);
  p.pattern(22, 18, f.e, { c });
  p.pattern(38, 18, f.e, { c });
  p.pattern(28, 28, f.m, { c });
  if (expr === 'error') {
    p.pattern(43, 11, ['.!.', '.!.', '...', '.!.'], { '!': '#ffd590' });
  }
  // LED
  p.px(46, 50, expr === 'error' ? '#ff4040' : '#55ff9a');
  return p;
}

// ─────────────────────────────────────────────────────────────
// 인물 정의
export const CHARACTERS = {
  hq: {
    name: '한 소장', role: '본사 야간 지원팀',
    spec: { skin: 'skinLight', hair: 'hairBlack', hairStyle: 'pony', outfit: 'vest', cloth: 'shirt', accRamp: 'vest', headset: true, bg: 'teal', eyes: 'dark', faceW: 13, jaw: 0.2 },
    sprite: { hair: 'hairBlack', cloth: 'vest', pants: 'navy', skin: 'skinLight', style: 'long' },
  },
  pajama: {
    name: '잠옷 손님', role: '',
    spec: { skin: 'skinPale', hair: 'hairBrown', hairStyle: 'messy', outfit: 'pajama', cloth: 'pajama', headwear: 'nightcap', accRamp: 'pajama', acc2Ramp: 'white', bg: 'navy', tired: true, eyes: 'brown', zzz: true },
    sprite: { hair: 'hairBrown', cloth: 'pajama', pants: 'pajama', skin: 'skinPale', hat: 'pajama' },
  },
  suit: {
    name: '정장 손님', role: '',
    spec: { skin: 'skinTan', hair: 'hairBlack', hairStyle: 'slick', outfit: 'suit', cloth: 'suit', bg: 'plum', eyes: 'dark', faceW: 13.2, jaw: 0.24, stubble: false, brow: '#0b0916' },
    sprite: { hair: 'hairBlack', cloth: 'suit', pants: 'suit', skin: 'skinTan' },
  },
  student: {
    name: '급한 대학생', role: '',
    spec: { skin: 'skinLight', hair: 'hairRed', hairStyle: 'messy', outfit: 'hoodie', cloth: 'hoodie', acc2Ramp: 'cream', glasses: 'square', bg: 'green', eyes: 'hazel', sweat: true },
    sprite: { hair: 'hairRed', cloth: 'hoodie', pants: 'navy', skin: 'skinLight' },
  },
  raincoat: {
    name: '우비 입은 손님', role: '',
    spec: { skin: 'skinPale', hair: 'hairBlack', hairStyle: 'bob', outfit: 'raincoat', cloth: 'raincoat', headwear: 'hood', accRamp: 'raincoat', bg: 'navy', eyes: 'dark', drip: true, faceW: 12.8 },
    sprite: { hair: 'hairBlack', cloth: 'raincoat', pants: 'navy', skin: 'skinPale', hat: 'raincoat' },
  },
  doll: {
    name: '인형을 든 손님', role: '',
    spec: { skin: 'skinLight', hair: 'hairPink', hairStyle: 'long', outfit: 'cardigan', cloth: 'purple', shirt: 'cream', bg: 'plum', eyes: 'brown', doll: true, blush: true, faceW: 13 },
    sprite: { hair: 'hairPink', cloth: 'purple', pants: 'plum', skin: 'skinLight', style: 'long' },
  },
  kiosk: { name: '무인 계산대', role: '', kiosk: true },
  power: { name: '전력 관리 시스템', role: '', kiosk: true },
  grandpa: {
    name: '매일 오는 할아버지', role: '',
    spec: { skin: 'skinTan', hair: 'hairGray', hairStyle: 'thin', outfit: 'cardigan', cloth: 'beige', shirt: 'cream', glasses: 'round', wrinkles: true, bg: 'amber', eyes: 'brown', faceW: 13.4, jaw: 0.12, brow: '#e3e6ee' },
    sprite: { hair: 'hairGray', cloth: 'beige', pants: 'suit', skin: 'skinTan' },
  },
  fakehq: {
    name: '자칭 본사 직원', role: '',
    spec: { skin: 'skinLight', hair: 'hairBrown', hairStyle: 'short', outfit: 'vest', cloth: 'shirt', accRamp: 'vest', headwear: 'cap', bg: 'teal', eyes: 'dark', faceW: 13.6, jaw: 0.22, stubble: true },
    sprite: { hair: 'hairBrown', cloth: 'vest', pants: 'suit', skin: 'skinLight', hat: 'vest' },
  },
  drunk: {
    name: '술 취한 손님', role: '',
    spec: { skin: 'skinTan', hair: 'hairBrown', hairStyle: 'messy', outfit: 'suit', cloth: 'suit', bg: 'plum', eyes: 'brown', blush: true, stubble: true, faceW: 13.8, jaw: 0.1, forceExprMap: { normal: 'sleepy' } },
    sprite: { hair: 'hairBrown', cloth: 'suit', pants: 'suit', skin: 'skinTan' },
  },
  rowdy: {
    name: '소란 피우는 손님', role: '',
    spec: { skin: 'skinLight', hair: 'hairBlack', hairStyle: 'short', outfit: 'hoodie', cloth: 'olive', acc2Ramp: 'suit', headwear: 'beanie', accRamp: 'suit', bg: 'amber', eyes: 'dark', stubble: true, faceW: 14, jaw: 0.08 },
    sprite: { hair: 'hairBlack', cloth: 'olive', pants: 'suit', skin: 'skinLight', hat: 'suit' },
  },
  cat: { name: '길 잃은 고양이', role: '', cat: true },
};

// 이름 없는 손님(미결제, 쏟은 국물 등)을 위한 무작위 조합
const RAND = {
  skin: ['skinLight', 'skinTan', 'skinPale', 'skinDeep'],
  hair: ['hairBlack', 'hairBrown', 'hairBlond', 'hairGray', 'hairBlack', 'hairBrown'],
  style: ['short', 'messy', 'bob', 'swept', 'long', 'pony', 'slick'],
  cloth: ['navy', 'olive', 'teal', 'beige', 'plum', 'hoodie', 'white', 'vest'],
  outfit: ['hoodie', 'cardigan', 'plain', 'plain', 'hoodie'],
  headwear: [null, null, null, 'beanie', 'cap'],
  hat: ['navy', 'olive', 'tie', 'suit'],
  bg: ['navy', 'teal', 'plum', 'amber', 'green'],
  eyes: ['brown', 'dark', 'hazel'],
};

export function randomCustomer(rng = Math.random) {
  const pick = a => a[Math.floor(rng() * a.length)];
  const style = pick(RAND.style);
  const headwear = (style === 'long' || style === 'pony') ? null : pick(RAND.headwear);
  const cloth = pick(RAND.cloth);
  const hat = pick(RAND.hat);
  const spec = {
    skin: pick(RAND.skin), hair: pick(RAND.hair), hairStyle: style, outfit: pick(RAND.outfit), cloth,
    acc2Ramp: pick(['white', 'cream', 'shirt']), headwear, accRamp: hat, bg: pick(RAND.bg), eyes: pick(RAND.eyes),
    faceW: 12.6 + rng() * 1.4, jaw: 0.1 + rng() * 0.16, glasses: rng() < 0.2 ? 'square' : null,
  };
  if (spec.hair === 'hairGray') spec.wrinkles = true;
  return {
    spec,
    sprite: { hair: spec.hair, cloth, pants: pick(['navy', 'suit', 'beige', 'olive']), skin: spec.skin, hat: headwear ? hat : null, style: (style === 'long' || style === 'bob' || style === 'pony') ? 'long' : 'short' },
  };
}

const cache = new Map();
export function portraitCanvas(key, spec, expr = 'normal', scale = 1) {
  const k = key + '|' + expr + '|' + scale;
  if (cache.has(k)) return cache.get(k);
  let p;
  if (spec && spec.kiosk) p = drawKiosk(expr);
  else if (spec && spec.cat) p = drawCat(expr);
  else p = drawPortrait({ ...spec, expr: spec.forceExpr || (spec.forceExprMap && spec.forceExprMap[expr]) || expr });
  const c = p.toCanvas(scale);
  cache.set(k, c);
  return c;
}
