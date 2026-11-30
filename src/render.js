// 매장 화면 그리기 (CCTV / 매장 시야)
import { T, VIEW_W, VIEW_H, renderStatic, renderStock, drawSpill, drawOutside, BLIND, SHELVES } from './store.js';
import { spriteFrame, drawBubble, drawText, catFrame, robotFrame } from './sprites.js';
import { BAYER4, RAMPS } from './palette.js';

const MANAGER_LOOK = { hair: 'hairBlack', cloth: 'vest', pants: 'navy', skin: 'skinLight' };
let staticCanvas = null;
let fogCanvas = null, fogKey = '';
let noiseCanvas = null;

export function initRender() {
  staticCanvas = renderStatic();
  fogCanvas = document.createElement('canvas');
  fogCanvas.width = VIEW_W; fogCanvas.height = VIEW_H;
  noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = 2 * T; noiseCanvas.height = 4 * T;
}

// 타이틀·결말 배경. dawn=1이면 비 그친 아침
export function renderTitleBg(g, t, dawn = 0) {
  g.drawImage(staticCanvas, 0, 0);
  drawOutside(g, t, dawn ? 0 : 1, dawn, false, (Math.sin(t * 0.7) + 1) / 2 > 0.8 ? 1 : 0);
  renderStock(g, { onigiri: 6, dosirak: 4, ramen: 8, water: 7, coffee: 8, cable: 3 }, false);
  if (dawn) {
    const grd = g.createLinearGradient(0, VIEW_H, 0, 0);
    grd.addColorStop(0, 'rgba(255,190,130,0.35)');
    grd.addColorStop(1, 'rgba(255,220,180,0.05)');
    g.fillStyle = grd; g.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

export function render(g, night, t, hover) {
  g.imageSmoothingEnabled = false;
  g.drawImage(staticCanvas, 0, 0);
  // 자동문: 문 근처에 누군가 있으면 열린다
  const near = night.customers.some(c => c.y >= 9.4 && c.x >= 8.2 && c.x <= 10.8) || (night.mode === 'floor' && night.manager.y >= 9.4 && night.manager.x >= 8.2 && night.manager.x <= 10.8);
  const target = near && !night.doorLocked ? 1 : 0;
  const before = night.doorOpen || 0;
  night.doorOpen = before + (target - before) * 0.2;
  if (before < 0.1 && night.doorOpen >= 0.1) night.onDoor && night.onDoor();
  const dawn = Math.max(0, Math.min(1, (night.time - 300) / 60));
  drawOutside(g, t, night.weather.rain, dawn, night.weatherKey === 'cold', night.doorOpen);
  // 젖은 발자국
  for (const d of night.decals) {
    const a = 1 - d.t / d.life;
    g.fillStyle = `rgba(60,90,150,${0.45 * a})`;
    const x = Math.round(d.x * T + 5), y = Math.round(d.y * T + 11);
    g.fillRect(x, y, 2, 3); g.fillRect(x + 4, y + 1, 2, 3);
  }
  // 온수기 김
  for (let i = 0; i < 3; i++) {
    const k = ((t * 0.6 + i / 3) % 1);
    g.fillStyle = `rgba(255,255,255,${0.35 * (1 - k)})`;
    g.fillRect(Math.round(11 * T + 24 + Math.sin(k * 6 + i) * 2), Math.round(T - 12 - k * 10), 2, 2);
  }
  renderStock(g, { ...night.s.shelves, __noUmbrella: !night.s.equip.shelf }, true);
  drawEquipment(g, night, t);
  if (night.fridgeOpen) drawFridgeOpen(g, t);
  drawKioskScreen(g, night, t);
  drawTrash(g, night);
  for (const s of night.spills) drawSpill(g, s, t);

  // 로봇 청소기 · 고양이
  if (night.robot && (night.mode !== 'floor' || night.canSee(night.robot)) && night.cctvOn()) {
    g.drawImage(robotFrame(t), Math.round(night.robot.x * T + 1), Math.round(night.robot.y * T + 7));
  }
  const cat = night.cat || (night.mascot ? { x: 7.4, y: 10, sleeping: true, dir: 'left', walk: 0 } : null);
  if (cat && night.canSee(cat)) {
    const f = cat.path && cat.path.length ? Math.floor(cat.walk * 5) % 2 : 0;
    g.drawImage(catFrame(cat.dir === 'right' ? 'right' : 'left', f, cat.sleeping), Math.round(cat.x * T + 1), Math.round(cat.y * T + 5));
    if (cat.sleeping && (t * 0.8 | 0) % 2) drawBubble(g, cat.x * T + 12, cat.y * T + 4, 'z', '#6b55a8');
  }

  // 사람들 (y 순서)
  const ents = night.customers.filter(c => night.canSee(c));
  const list = ents.map(c => ({ e: c, look: c.sprite }));
  if (night.mode === 'floor') list.push({ e: night.manager, look: MANAGER_LOOK, mgr: true });
  list.sort((a, b) => a.e.y - b.e.y);
  for (const { e, look, mgr } of list) {
    const moving = e.path && e.path.length > 0;
    const frame = moving ? [1, 0, 2, 0][Math.floor(e.walk * 4) % 4] : 0; // 왼발-모음-오른발-모음
    const spr = spriteFrame(look, e.dir || 'down', frame);
    if (e.lying) {
      // 쓰러진 손님: 옆으로 눕힌다
      g.save();
      g.translate(Math.round(e.x * T + T / 2), Math.round(e.y * T + T - 4));
      g.rotate(-Math.PI / 2);
      g.drawImage(spriteFrame(look, 'down', 0), -10, -7);
      g.restore();
      continue;
    }
    const px = Math.round(e.x * T + T / 2 - 7);
    const py = Math.round(e.y * T + T - 19 - (frame !== 0 ? 1 : 0)); // 발을 디딜 때 몸이 살짝 들린다
    // 그림자
    g.fillStyle = 'rgba(18,12,28,0.28)';
    g.fillRect(px + 3, py + 18, 8, 2);
    g.drawImage(spr, px, py);
    if (mgr) {
      // 관리자 표시 화살표
      if (!(e.busy > 0)) { g.fillStyle = '#fff29a'; g.fillRect(px + 6, py - 5, 2, 1); g.fillRect(px + 5, py - 6, 4, 1); }
      if (e.busy > 0) progress(g, px - 1, py - 6, 16, 1 - e.busy / (e.busyMax || 1));
    }
  }

  // 떠오르는 매출 숫자
  for (const f of night.floaters) {
    const a = Math.min(1, 2 - f.t * 1.4);
    const x = Math.round(f.x * T - f.text.length * 2), y = Math.round(f.y * T - f.t * 14);
    g.globalAlpha = Math.max(0, a);
    drawText(g, x + 1, y + 1, f.text, '#120c1c');
    drawText(g, x, y, f.text, f.color);
    g.globalAlpha = 1;
  }
  // 정전: 매장이 어두워진다 (보조 전원이면 형광등이 가끔 깜빡인다)
  if (night.outage) {
    const flick = night.has('ups') && Math.sin(t * 37) > 0.93 ? 0.2 : 0;
    g.fillStyle = night.has('ups') ? `rgba(6,8,24,${0.45 + flick})` : 'rgba(6,8,24,0.62)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // 새벽빛: 05시부터 창가부터 따뜻하게 물든다
  const dawnK = Math.max(0, Math.min(1, (night.time - 300) / 60));
  if (dawnK > 0) {
    const grd = g.createLinearGradient(0, VIEW_H, 0, VIEW_H - 90);
    grd.addColorStop(0, `rgba(255,190,130,${0.22 * dawnK})`);
    grd.addColorStop(1, 'rgba(255,190,130,0)');
    g.fillStyle = grd; g.fillRect(0, VIEW_H - 90, VIEW_W, 90);
  }
  // 매장 시야 안개
  if (night.mode === 'floor') drawFog(g, night);

  // 말풍선 (안개 위, 보이는 손님만)
  for (const c of ents) {
    if (!c.bubble) continue;
    if (night.mode === 'floor' && !night.canSee(c)) continue;
    drawBubble(g, c.x * T + T / 2, c.y * T - 4, c.bubble, c.bubble === '!' || c.bubble === '×' ? '#c02838' : c.bubble === '$' ? '#a8650c' : '#1a1020');
  }

  // 강조 타일 (알림 클릭)
  if (night.flash && night.flash.until > t) {
    const [fx, fy] = night.flash.tile;
    if ((t * 6 | 0) % 2) { g.strokeStyle = '#fff29a'; g.lineWidth = 1; g.strokeRect(fx * T - 1.5, fy * T - 1.5, T + 3, T + 3); }
  }
  // 마우스 위치
  if (hover && night.mode === 'floor') {
    g.strokeStyle = hover.kind === 'none' ? 'rgba(255,255,255,0.25)' : '#fff29a';
    g.lineWidth = 1;
    const r = hover.rect;
    g.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
  }

  if (night.mode === 'backroom') {
    if (!night.cctvOn()) drawNoSignal(g, night, t);
    else drawCCTV(g, night, t);
  }
  // 번개 섬광
  if (night.flash > 0) {
    g.fillStyle = `rgba(230,240,255,${0.55 * night.flash * night.flash})`;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawEquipment(g, night, t) {
  const e = night.s.equip;
  const D = '#120c1c';
  // 출입문 잠금 표시
  const dy = 11 * T;
  if (night.doorLocked) {
    g.fillStyle = (t * 2 | 0) % 2 ? '#e05a54' : '#a8392e';
    g.fillRect(9 * T, dy + 6, 2 * T, 3);
    g.fillStyle = D; g.fillRect(10 * T - 3, dy + 3, 6, 8);
    g.fillStyle = '#e8c050'; g.fillRect(10 * T - 2, dy + 5, 4, 5);
  }
  // 도난 감지기: 문 양옆 기둥
  if (e.sensor) {
    for (const x of [9 * T - 4, 11 * T + 1]) {
      g.fillStyle = D; g.fillRect(x - 1, 10 * T - 2, 5, 18);
      g.fillStyle = '#c8cede'; g.fillRect(x, 10 * T - 1, 3, 16);
      g.fillStyle = '#9ea6c0'; g.fillRect(x + 2, 10 * T - 1, 1, 16);
      g.fillStyle = (t * 2 | 0) % 2 ? '#55ff9a' : '#1b5552'; g.fillRect(x + 1, 10 * T + 1, 1, 2);
    }
  }
  // 비상벨: 직원 문 옆 벽
  if (e.alarm) {
    g.fillStyle = D; g.fillRect(15 * T + 4, 3, 9, 9);
    g.fillStyle = '#c02838'; g.fillRect(15 * T + 5, 4, 7, 7);
    g.fillStyle = '#ff8f7a'; g.fillRect(15 * T + 6, 5, 2, 2);
  }
  // 추가 CCTV: 왼쪽 아래 구석 카메라
  if (e.cam2) {
    g.fillStyle = D; g.fillRect(4, 10 * T - 2, 9, 6);
    g.fillStyle = '#d8def0'; g.fillRect(5, 10 * T - 1, 7, 4);
    g.fillStyle = (t * 1.5 | 0) % 2 ? '#ff4040' : '#6b1f28'; g.fillRect(6, 10 * T, 1, 1);
  }
  // 보조 전원 표시 (벽 콘센트 옆 배터리)
  if (e.ups) {
    g.fillStyle = D; g.fillRect(14 * T + 4, 3, 9, 7);
    g.fillStyle = night.outage ? ((t * 3 | 0) % 2 ? '#f7d046' : '#a8650c') : '#6cbf79'; g.fillRect(14 * T + 5, 4, 7, 5);
    g.fillStyle = D; g.fillRect(14 * T + 12, 5, 1, 3);
  }
  // 우비 손님 동생의 그림
  if (night.s.flags.drawing) {
    const x = 15 * T + 2, y = 3 * T + 2;
    g.fillStyle = D; g.fillRect(x - 1, y - 1, 12, 10);
    g.fillStyle = '#fffbea'; g.fillRect(x, y, 10, 8);
    g.fillStyle = '#e8c050'; g.fillRect(x + 2, y + 3, 6, 4);
    g.fillStyle = '#4762ad'; g.fillRect(x + 1, y + 1, 2, 1); g.fillRect(x + 7, y + 1, 2, 1);
    g.fillStyle = '#e05a54'; g.fillRect(x + 4, y + 4, 2, 3);
  }
}

function drawFridgeOpen(g, t) {
  // 가운데 냉장고 문짝이 열려 있고 찬 기운이 새어 나온다
  const x = 3 * T, y = T - 2;
  g.fillStyle = '#120c1c'; g.fillRect(x + 1, y + 2, 4, T + 6);
  g.fillStyle = '#a3c4f0'; g.fillRect(x + 2, y + 3, 2, T + 4);
  g.fillStyle = 'rgba(216,236,255,0.55)';
  for (let i = 0; i < 6; i++) {
    const mx = x + 2 + ((i * 7 + Math.floor(t * 8)) % 24), my = y + T + 4 + ((i * 3 + Math.floor(t * 5)) % 10);
    g.fillRect(mx, my, 3, 1);
  }
}

function drawNoSignal(g, night, t) {
  for (let y = 0; y < VIEW_H; y += 4) for (let x = 0; x < VIEW_W; x += 4) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? '#0a0e1c' : v < 0.8 ? '#1c2438' : '#3a4560';
    g.fillRect(x, y, 4, 4);
  }
  g.fillStyle = '#06081a'; g.fillRect(VIEW_W / 2 - 60, VIEW_H / 2 - 14, 120, 28);
  g.fillStyle = '#e05a54'; g.fillRect(VIEW_W / 2 - 60, VIEW_H / 2 - 14, 120, 2);
  drawText(g, VIEW_W / 2 - 13, VIEW_H / 2 - 6, 'CAM1', '#ff8f7a');
  if ((t * 2 | 0) % 2) drawText(g, VIEW_W / 2 - 9, VIEW_H / 2 + 2, '- -', '#ff8f7a');
}

function progress(g, x, y, w, f) {
  f = Math.max(0, Math.min(1, f));
  g.fillStyle = '#120c1c'; g.fillRect(x, y, w, 4);
  g.fillStyle = '#3a4056'; g.fillRect(x + 1, y + 1, w - 2, 2);
  const fw = Math.round((w - 2) * f);
  g.fillStyle = '#55bfae'; g.fillRect(x + 1, y + 1, fw, 2);
  g.fillStyle = '#9ae8d2'; g.fillRect(x + 1, y + 1, fw, 1);
}

function drawKioskScreen(g, night, t) {
  const x = 16 * T + 6, y = 4 * T - 2;
  g.fillStyle = '#120c1c'; g.fillRect(x - 1, y - 1, 22, 16);
  const err = night.kiosk.broken;
  g.fillStyle = err ? ((t * 3 | 0) % 2 ? '#c02838' : '#6b1f28') : '#2f8d84';
  g.fillRect(x, y, 20, 14);
  g.fillStyle = err ? '#ffd590' : '#dcfff4';
  if (err) { g.fillRect(x + 9, y + 3, 2, 5); g.fillRect(x + 9, y + 10, 2, 2); }
  else { g.fillRect(x + 4, y + 4, 2, 2); g.fillRect(x + 14, y + 4, 2, 2); g.fillRect(x + 5, y + 9, 10, 1); g.fillRect(x + 4, y + 8, 1, 1); g.fillRect(x + 15, y + 8, 1, 1); }
  if (night.kiosk.reboot > 0) progress(g, x, y + 15, 20, 1 - night.kiosk.reboot / 12);
  // 카드 단말기
  g.fillStyle = '#28324c'; g.fillRect(x + 4, y + 18, 12, 6);
  g.fillStyle = err ? '#ff4040' : '#55ff9a'; g.fillRect(x + 13, y + 19, 2, 1);
}

function drawTrash(g, night) {
  const bx = 13 * T + 2, by = T - 6;
  if (night.trash >= 6) {
    g.fillStyle = '#fffbea'; g.fillRect(bx + 2, by - 2, 4, 3);
    g.fillStyle = '#e05a54'; g.fillRect(bx + 6, by - 3, 3, 3);
  }
  if (night.trash >= 10) {
    g.fillStyle = '#f7d046'; g.fillRect(bx + 1, by - 5, 3, 3);
    g.fillStyle = '#fffbea'; g.fillRect(bx + 7, by - 6, 3, 4);
    g.fillStyle = '#120c1c'; g.fillRect(bx + 12, by + 14, 3, 2);
  }
}

function drawFog(g, night) {
  const m = night.manager;
  const key = `${Math.round(m.x * 8)},${Math.round(m.y * 8)}`;
  if (key !== fogKey) {
    fogKey = key;
    const fg = fogCanvas.getContext('2d');
    const img = fg.createImageData(VIEW_W, VIEW_H);
    const cx = m.x * T + T / 2, cy = m.y * T + T / 2;
    const R = night.visionRadius() * T;
    for (let y = 0; y < VIEW_H; y += 2) for (let x = 0; x < VIEW_W; x += 2) {
      const d = Math.hypot(x - cx, y - cy) / R;
      let a = 0;
      if (d > 1) a = 0.93;
      else if (d > 0.72) {
        const f = (d - 0.72) / 0.28;
        a = f + BAYER4[(y >> 1) & 3][(x >> 1) & 3] > 0.75 ? (f > 0.5 ? 0.93 : 0.6) : (f > 0.5 ? 0.6 : 0.22);
      }
      const A = Math.round(a * 255);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const o = ((y + j) * VIEW_W + x + i) * 4;
        img.data[o] = 8; img.data[o + 1] = 10; img.data[o + 2] = 28; img.data[o + 3] = A;
      }
    }
    fg.putImageData(img, 0, 0);
  }
  g.drawImage(fogCanvas, 0, 0);
}

function drawCCTV(g, night, t) {
  if (!night.has('cam2')) drawBlind(g);
  // 화면 톤 + 주사선
  cctvTone(g, night, t);
}

function drawBlind(g) {
  // 사각지대 노이즈
  const ng = noiseCanvas.getContext('2d');
  for (let y = 0; y < 4 * T; y += 2) for (let x = 0; x < 2 * T; x += 2) {
    const v = Math.random();
    ng.fillStyle = v < 0.33 ? '#1a2430' : v < 0.66 ? '#3a4a52' : '#6a7a7a';
    ng.fillRect(x, y, 2, 2);
  }
  g.globalAlpha = 0.92;
  g.drawImage(noiseCanvas, 0, 7 * T);
  g.globalAlpha = 1;
}

function cctvTone(g, night, t) {
  g.fillStyle = 'rgba(60,255,170,0.07)';
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  g.fillStyle = 'rgba(0,0,0,0.13)';
  for (let y = (t * 20 | 0) % 2; y < VIEW_H; y += 2) g.fillRect(0, y, VIEW_W, 1);
  const bar = ((t * 22) % (VIEW_H + 20)) - 10;
  g.fillStyle = 'rgba(255,255,255,0.04)';
  g.fillRect(0, bar, VIEW_W, 6);
  // 비네팅 모서리
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 0, VIEW_W, 2); g.fillRect(0, VIEW_H - 2, VIEW_W, 2);
  g.fillRect(0, 0, 2, VIEW_H); g.fillRect(VIEW_W - 2, 0, 2, VIEW_H);
  // 텍스트
  shadowText(g, 6, 6, 'CAM1', '#dcfff4');
  if ((t * 1.5 | 0) % 2) { g.fillStyle = '#ff4040'; g.fillRect(VIEW_W - 30, 6, 5, 5); }
  shadowText(g, VIEW_W - 23, 6, 'REC', '#dcfff4');
  shadowText(g, VIEW_W - 26, VIEW_H - 24, night.clock(), '#dcfff4');
}

function shadowText(g, x, y, s, c) {
  drawText(g, x + 1, y + 1, s, '#06140e');
  drawText(g, x, y, s, c);
}

// 마우스 위치 → 대상
export function hitTest(night, tx, ty) {
  for (const s of night.spills) if (s.x === tx && s.y === ty) return { kind: 'spill', rect: [tx * T, ty * T, T, T], label: '국물 닦기' };
  for (const [k, sh] of Object.entries(SHELVES)) {
    if (sh.tiles.some(([x, y]) => x === tx && y === ty)) {
      const xs = sh.tiles.map(a => a[0]), ys = sh.tiles.map(a => a[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      return { kind: 'shelf', key: k, rect: [x0 * T, y0 * T - (k === 'fridge' ? 6 : 0), (Math.max(...xs) - x0 + 1) * T, (Math.max(...ys) - y0 + 1) * T + (k === 'fridge' ? 6 : 0)], label: `${sh.name} 채우기` };
    }
  }
  if (night.fridgeOpen && ty === 1 && tx >= 1 && tx <= 6) return { kind: 'fridge', rect: [T, T - 6, 6 * T, T + 6], label: '냉장고 문 닫기' };
  if (ty === 11 && (tx === 9 || tx === 10)) return { kind: 'door', rect: [9 * T, 11 * T, 2 * T, T], label: '출입문 잠금장치 점검 (보안)' };
  if (tx >= 16 && tx <= 17 && ty >= 4 && ty <= 5) return { kind: 'kiosk', rect: [16 * T, 4 * T - 6, 2 * T, 2 * T + 6], label: night.kiosk.broken ? '계산대 재부팅' : '무인 계산대' };
  if (tx === 13 && ty === 1) return { kind: 'trash', rect: [13 * T, T - 6, T, T + 6], label: '쓰레기통 비우기' };
  if ((tx === 16 || tx === 17) && ty <= 2) return { kind: 'staff', rect: [16 * T, 0, 2 * T, T + 4], label: '뒷방으로 돌아가기' };
  return { kind: 'none', rect: [tx * T, ty * T, T, T], label: '' };
}
