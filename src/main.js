import { Night, newGame, NIGHT_MIN } from './game.js';
import { initRender, render, renderTitleBg, hitTest } from './render.js';
import { PRODUCTS, PRODUCT_KEYS, SHELVES, T, VIEW_W, VIEW_H, itemIcon, activeKeys } from './store.js';
import { EQUIP, EQUIP_KEYS } from './equipment.js';
import { saveGame, loadGame, clearSave } from './save.js';
import { CAMPAIGN_DAYS, MONEY_GOAL, WEATHER, DAY_MOD, weekday, weatherKey, phaseOf, endingOf, makeForecast, PHASES } from './campaign.js';
import { CHARACTERS, portraitCanvas } from './portraits.js';
import { initAudio, sfx, setMusic, isMusicOn, setMuted, isMuted } from './audio.js';
import { BAYER4 } from './palette.js';

const $ = s => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const won = n => `${Math.round(n).toLocaleString('ko-KR')}원`;

let save = newGame();
let night = null;
let last = performance.now();
let hover = null;
const view = $('#view');
const vg = view.getContext('2d');
const face = $('#face');
const fg = face.getContext('2d');

// ───────────────────────── 화면 맞춤
function fit() {
  const s = Math.min(window.innerWidth / 976, window.innerHeight / 664);
  $('#game').style.transform = `scale(${Math.min(s, 2)})`;
}
window.addEventListener('resize', fit);
fit();

// ───────────────────────── 아이콘 (도트)
const ICON_PAT = {
  cctv: ['..........', '.######...', '.#oooo##..', '.#oooo#.#.', '.######...', '...#......', '..###.....', '..........'],
  box: ['..........', '.########.', '.#oooooo#.', '.########.', '.#o#oo#o#.', '.#oooooo#.', '.########.', '..........'],
  walk: ['....##....', '....##....', '...####...', '..#.##.#..', '....##....', '...#..#...', '..#....#..', '..........'],
  spk: ['....#.....', '...##..#..', '.####.#...', '.####.#.#.', '.####.#...', '...##..#..', '....#.....', '..........'],
  siren: ['....##....', '...#oo#...', '..#oooo#..', '..#oooo#..', '.########.', '.########.', '..........', '..........'],
};
function iconCanvas(name, color = '#fff0a0', inner = '#c02838') {
  const c = document.createElement('canvas'); c.width = 10; c.height = 8;
  const g = c.getContext('2d');
  ICON_PAT[name].forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = ch === 'o' ? inner : color; g.fillRect(x, y, 1, 1);
  }));
  return c;
}
document.querySelectorAll('.ico').forEach(sp => {
  const n = [...sp.classList].find(c => c.startsWith('ico-')).slice(4);
  sp.appendChild(iconCanvas(n, '#fff0a0', n === 'siren' ? '#e05a54' : n === 'cctv' ? '#55bfae' : '#a8650c'));
});

// ───────────────────────── 토스트
function toast(text, kind = '') {
  const t = el('div', 'toast ' + kind, text);
  $('#toasts').prepend(t);
  setTimeout(() => t.remove(), 3000);
  while ($('#toasts').children.length > 3) $('#toasts').lastChild.remove();
}

// ───────────────────────── 대화창
let shownPromptId = null, typed = 0, fullText = '', typeAcc = 0;
let microStart = 0, microRate = 4.2;

function speakerPortrait(sp, expr) {
  if (!sp) return null;
  const spec = CHARACTERS[sp.key]?.spec ? CHARACTERS[sp.key].spec : (sp.key === 'kiosk' ? { kiosk: true } : sp.spec);
  return portraitCanvas(sp.key, spec, expr, 1);
}

function drawIdleFace(t) {
  // 신호 없음 노이즈
  const img = fg.createImageData(64, 64);
  for (let i = 0; i < 64 * 64; i++) {
    const v = Math.random() < 0.5 ? 26 : Math.random() < 0.5 ? 50 : 80;
    img.data[i * 4] = v * 0.5; img.data[i * 4 + 1] = v * 0.7; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  fg.putImageData(img, 0, 0);
  fg.fillStyle = '#0c1030'; fg.fillRect(6, 26, 52, 12);
  fg.fillStyle = '#b8c8f8';
  // "NO SIGNAL" 대신 점 세 개
  for (let i = 0; i < 3; i++) if ((t * 2 | 0) % 4 > i) fg.fillRect(24 + i * 7, 31, 3, 3);
}

function updateDialog(dt, t) {
  const p = night ? night.focused() : null;
  const nameEl = $('#dlgName'), textEl = $('#dlgText'), tagEl = $('#dlgTag'), box = $('#dlgChoices');
  if (!p) {
    if (shownPromptId !== 'idle') {
      shownPromptId = 'idle';
      nameEl.textContent = '스피커 대기 중';
      tagEl.textContent = '';
      textEl.textContent = night ? '조용하다… 손님이 말을 걸면 이곳에 대화가 나타납니다.' : '';
      textEl.classList.add('idle');
      box.innerHTML = night ? `<div class="idle-tips"><b>할 일 점검</b><ul>
        <li>진열대 숫자가 <em>빨간색</em>이면 품절 — [매장 나가기]</li>
        <li>바닥의 국물 · 가득 찬 쓰레기통은 청결을 깎아요</li>
        <li>매장에 나가면 CCTV가 꺼져요. 볼일 뒤엔 뒷방으로!</li>
        <li><kbd>Space</kbd> 일시정지 · <kbd>1</kbd>~<kbd>4</kbd> 선택지</li></ul></div>` : '';
      $('#dlgTimer').style.width = '0';
    }
    drawIdleFace(t);
    return;
  }
  if (shownPromptId !== p.id) {
    shownPromptId = p.id;
    textEl.classList.remove('idle');
    fullText = p.text; typed = 0; typeAcc = 0;
    textEl.textContent = '';
    nameEl.textContent = p.speaker.name;
    tagEl.textContent = p.title || (p.kind === 'ask' ? '요청' : p.kind === 'microwave' ? '미니게임' : '');
    fg.clearRect(0, 0, 64, 64);
    const pc = speakerPortrait(p.speaker, p.expr);
    if (pc) fg.drawImage(pc, 0, 0);
    buildChoices(p);
    if (p.kind === 'microwave') { microStart = performance.now(); microRate = (p.data && p.data.rate) || 4.2; }
  }
  // 타자기 효과
  if (typed < fullText.length) {
    typeAcc += dt * 45;
    const n = Math.floor(typeAcc);
    if (n > 0) {
      typeAcc -= n;
      const before = typed;
      typed = Math.min(fullText.length, typed + n);
      if (Math.floor(before / 3) !== Math.floor(typed / 3) && fullText[typed - 1] !== ' ') sfx.blip();
      textEl.textContent = fullText.slice(0, typed);
    }
  }
  // 타이머
  const bar = $('#dlgTimer');
  if (p.time) {
    const f = Math.max(0, p.left / p.time);
    bar.style.width = (f * 100) + '%';
    bar.classList.toggle('hurry', f < 0.3);
  } else if (p.auto !== null && p.kind === 'say') {
    bar.style.width = '0';
  } else bar.style.width = '0';

  // 선택지 활성 상태 갱신 (위치 변화)
  box.querySelectorAll('.choice[data-id]').forEach(b => {
    const ch = p.choices.find(c => c.id === b.dataset.id);
    if (!ch || !ch.need) return;
    const why = ch.need(night);
    b.disabled = !!why;
    const w = b.querySelector('.why');
    if (w) w.textContent = why || '';
  });

  if (p.kind === 'microwave') {
    const temp = microTemp();
    const tEl = box.querySelector('.temp'), g = box.querySelector('.gauge b');
    if (tEl) tEl.textContent = temp.toFixed(1) + '°C';
    if (g) g.style.left = `calc(${Math.min(100, temp / 80 * 100)}% - 2px)`;
    if (temp >= 79) night.answer(p, 79);
    if ((t * 4 | 0) % 2 === 0 && Math.random() < 0.05) sfx.hum();
  }
}

function microTemp() {
  const s = (performance.now() - microStart) / 1000;
  return 18 + s * microRate + Math.sin(s * 9) * 0.15;
}

const KIND_LABEL = { yes: '들어주기', alt: '대안', no: '거절', check: '확인', report: '신고' };

function buildChoices(p) {
  const box = $('#dlgChoices');
  box.innerHTML = '';
  if (p.kind === 'microwave') {
    const m = el('div', 'micro');
    m.appendChild(el('div', 'temp', '18.0°C'));
    const gauge = el('div', 'gauge', '<i style="width:100%"></i><b></b>');
    // 37도 표시
    const mark = el('span'); mark.style.cssText = `position:absolute;left:${37 / 80 * 100}%;top:-6px;bottom:-6px;width:2px;background:#ffe060;`;
    gauge.appendChild(mark);
    m.appendChild(gauge);
    const b = el('button', 'choice', '■ 멈춤! <span class="num">Space</span>');
    b.onclick = () => { sfx.ding(); night.answer(p, Math.round(microTemp() * 10) / 10); };
    m.appendChild(b);
    box.appendChild(m);
    setTimeout(() => b.focus(), 50);
    return;
  }
  const many = p.choices.length > 4;
  const wrap = many ? el('div', 'choices-grid') : box;
  p.choices.forEach((ch, i) => {
    const b = el('button', 'choice');
    b.dataset.id = ch.id;
    const k = ch.kind ? `<span class="k ${ch.kind}">${KIND_LABEL[ch.kind]}</span>` : '';
    b.innerHTML = `${k}${ch.label}${ch.need ? '<span class="why"></span>' : ''}${many ? '' : `<span class="num">${i + 1}</span>`}`;
    b.onclick = () => {
      if (b.disabled) return;
      sfx.click();
      if (p.kind === 'say' && typed < fullText.length && ch.id === 'next') { typed = fullText.length; $('#dlgText').textContent = fullText; return; }
      night.answer(p, ch.id);
    };
    wrap.appendChild(b);
  });
  if (many) box.appendChild(wrap);
}

// 키보드: 1~4 선택, Space 다음/멈춤/일시정지
window.addEventListener('keydown', e => {
  if (!night || night.ended || !$('#screen').classList.contains('hidden')) return;
  const p = night.focused();
  if (e.code === 'Space') {
    e.preventDefault();
    if (p && (p.kind === 'microwave' || p.kind === 'say')) { $('#dlgChoices .choice')?.click(); return; }
    togglePause();
    return;
  }
  const n = parseInt(e.key, 10);
  if (p && n >= 1 && n <= 9) {
    const b = $('#dlgChoices').querySelectorAll('.choice')[n - 1];
    if (b && !b.disabled) b.click();
  }
});

// ───────────────────────── 알림 목록
let alertSig = '';
function updateAlerts() {
  const ul = $('#alerts');
  const items = [];
  for (const p of night.prompts) {
    items.push({ type: p.kind === 'say' ? 'say' : 'req', id: 'p' + p.id, p,
      text: `<b>${p.speaker.name}</b><br>${p.title || (p.kind === 'say' ? '대화 중' : p.kind === 'microwave' ? '전자레인지!' : '요청이 있어요')}` });
  }
  for (const a of night.alerts) items.push({ type: 'st', id: 'a' + a.key, a, text: a.text });
  const sig = items.map(i => i.id + (i.p && i.p.id === night.focusId ? '*' : '')).join('|');
  if (sig !== alertSig) {
    alertSig = sig;
    ul.innerHTML = '';
    if (!items.length) ul.appendChild(el('li', 'empty', '알림 없음'));
    for (const it of items) {
      const li = el('li', it.type + (it.p && it.p.id === night.focusId ? ' focus' : ''));
      li.dataset.id = it.id;
      if (it.p) {
        const pc = speakerPortrait(it.p.speaker, it.p.expr);
        const c = document.createElement('canvas'); c.width = 64; c.height = 64;
        if (pc) c.getContext('2d').drawImage(pc, 0, 0);
        li.appendChild(c);
      } else li.appendChild(el('span', 'ic', it.a.icon));
      li.appendChild(el('span', 'tx', it.text));
      if (it.p && it.p.time) li.appendChild(el('span', 'tm', '<i></i>'));
      li.onclick = () => {
        sfx.click();
        if (it.p) { night.focusNext(it.p); alertSig = ''; }
        else if (it.a.target) {
          const tile = it.a.target.tile || (it.a.target.shelf && SHELVES[it.a.target.shelf].tiles[0]);
          if (tile) night.flash = { tile, until: performance.now() / 1000 + 2 };
        }
      };
      ul.appendChild(li);
    }
  }
  // 시간 막대
  ul.querySelectorAll('li').forEach(li => {
    const it = items.find(i => i.id === li.dataset.id);
    if (!it || !it.p || !it.p.time) return;
    const i = li.querySelector('.tm i');
    const f = Math.max(0, it.p.left / it.p.time);
    i.style.width = f * 100 + '%';
    i.classList.toggle('hurry', f < 0.3);
  });
}

// ───────────────────────── 진열/창고 패널
let stockBuilt = false;
function updateStock() {
  const box = $('#stock');
  if (!stockBuilt) {
    stockBuilt = true;
    box.innerHTML = '';
    for (const k of activeKeys(save)) {
      const r = el('div', 'srow');
      r.dataset.k = k;
      r.appendChild(itemIcon(k, 2.5));
      r.appendChild(el('span', '', PRODUCTS[k].name));
      r.appendChild(el('div', 'sbar', '<i></i>'));
      r.appendChild(el('span', 'wh', ''));
      box.appendChild(r);
    }
  }
  box.querySelectorAll('.srow').forEach(r => {
    const k = r.dataset.k, n = save.shelves[k], cap = PRODUCTS[k].cap;
    const i = r.querySelector('.sbar i');
    i.style.width = (n / cap * 100) + '%';
    i.className = n === 0 ? 'low' : n <= cap * 0.3 ? 'mid' : '';
    r.querySelector('.wh').textContent = `창고 ${save.warehouse[k]}`;
  });
}

// ───────────────────────── HUD
function updateHUD() {
  $('#hudDay').textContent = night ? `${save.day}일차 ${night.dayName} · ${night.weather.name}` : `${save.day}일차`;
  $('#hudClock').textContent = night ? night.clock() : '00:00';
  $('#hudMoney').textContent = won(save.money);
  $('#hudRep').textContent = Math.round(save.rep);
  $('#hudClean').textContent = Math.round(save.clean);
  $('#hudRepBar').style.width = save.rep + '%';
  $('#hudRepBar').classList.toggle('low', save.rep < 25);
  $('#hudCleanBar').style.width = save.clean + '%';
  $('#hudCleanBar').classList.toggle('low', save.clean < 40);
  $('#hudSec').textContent = Math.round(save.security);
  $('#hudSecBar').style.width = save.security + '%';
  $('#hudSecBar').classList.toggle('low', save.security < 40);
  if (night) {
    const floor = night.mode === 'floor';
    const m = night.manager;
    $('#hudWhere').textContent = floor ? (m.busy > 0 ? m.busyLabel : '매장에서 관리 중') : (night.cctvOn() ? '뒷방 · CCTV' : '뒷방 · CCTV 꺼짐');
    $('#hudWhere').parentElement.classList.toggle('floor', floor);
    document.querySelector('[data-act="cctv"]').classList.toggle('on', !floor);
    document.querySelector('[data-act="floor"]').classList.toggle('on', floor);
    $('#pauseVeil').classList.toggle('hidden', !night.paused);
  }
}

// ───────────────────────── 매장 화면 입력
function tileFromEvent(e) {
  const r = view.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * VIEW_W;
  const y = (e.clientY - r.top) / r.height * VIEW_H;
  return [Math.floor(x / T), Math.floor(y / T), e.clientX - $('#viewport').getBoundingClientRect().left, e.clientY - $('#viewport').getBoundingClientRect().top];
}
view.addEventListener('mousemove', e => {
  if (!night) return;
  const [tx, ty, lx, ly] = tileFromEvent(e);
  hover = hitTest(night, tx, ty);
  const lab = $('#hoverLabel');
  if (hover.label) {
    lab.style.display = 'block';
    lab.textContent = night.mode === 'floor' ? hover.label : (hover.kind === 'shelf' ? `${SHELVES[hover.key].name} — 매장에 나가야 채울 수 있어요` : hover.label);
    const sc = $('#viewport').getBoundingClientRect().width / 640;
    lab.style.left = Math.min(520, lx / sc + 12) + 'px'; lab.style.top = (ly / sc + 14) + 'px';
  } else lab.style.display = 'none';
});
view.addEventListener('mouseleave', () => { hover = null; $('#hoverLabel').style.display = 'none'; });
view.addEventListener('click', e => {
  if (!night || night.ended) return;
  initAudio();
  const [tx, ty] = tileFromEvent(e);
  const h = hitTest(night, tx, ty);
  if (night.mode !== 'floor') {
    if (h.kind === 'shelf' || h.kind === 'spill' || h.kind === 'trash') toast('[매장 나가기]를 눌러야 직접 처리할 수 있어요.');
    else if (h.kind === 'kiosk' && night.kiosk.broken) toast('계산대 오류는 대화창의 원격 재부팅 또는 매장에서 직접 처리할 수 있어요.');
    return;
  }
  sfx.click();
  night.clickTile(tx, ty);
});

// ───────────────────────── 하단 버튼
document.querySelectorAll('#actions button').forEach(b => b.addEventListener('click', () => {
  if (!night || night.ended) return;
  initAudio();
  sfx.click();
  const a = b.dataset.act;
  if (a === 'cctv') {
    if (night.mode === 'floor') night.goBackroom(); else toast('이미 CCTV를 보고 있어요.');
    closeDrawer();
  }
  if (a === 'floor') { if (night.mode === 'floor') toast('이미 매장에 나와 있어요. 진열대·국물·쓰레기통을 클릭하세요.'); else night.goFloor(); closeDrawer(); }
  if (a === 'storage') openStorage('stock');
  if (a === 'speaker') openSpeaker();
  if (a === 'report') openReport();
}));

let drawerKind = null;
function closeDrawer() { $('#drawer').classList.add('hidden'); drawerKind = null; }
function drawer(kind, html) {
  const d = $('#drawer');
  d.innerHTML = html;
  d.classList.remove('hidden');
  drawerKind = kind;
  d.querySelector('.x')?.addEventListener('click', () => { sfx.click(); closeDrawer(); });
  return d;
}

function openStorage(tab) {
  if (drawerKind === 'storage' && tab === 'stock' && $('#drawer').dataset.tab === 'stock') { closeDrawer(); return; }
  let body = '';
  if (tab === 'stock') {
    body = `<table class="tbl"><tr><th></th><th>상품</th><th class="r">진열</th><th class="r">창고</th><th class="r">판매가</th></tr>` +
      activeKeys(save).map(k => `<tr><td data-icon="${k}"></td><td>${PRODUCTS[k].name}</td><td class="r">${save.shelves[k]}/${PRODUCTS[k].cap}</td><td class="r">${save.warehouse[k]}</td><td class="r">${won(PRODUCTS[k].price)}</td></tr>`).join('') +
      `</table><p>진열대를 채우려면 [매장 나가기] 후 진열대를 클릭하세요. 창고 재고에서 꺼내 옵니다.</p>`;
  } else {
    body = night.log.length ? `<table class="tbl"><tr><th>시각</th><th>손님</th><th>상품</th></tr>` +
      night.log.map(l => `<tr><td>${l.time}</td><td>${l.who}</td><td>${PRODUCTS[l.item].name}${l.n > 1 ? ' ×' + l.n : ''}${l.free ? ' (서비스)' : ''}</td></tr>`).join('') + '</table>'
      : '<p>아직 판매 기록이 없어요.</p>';
    if (night.mode === 'floor') body = '<p>매장에 나와 있어 판매 기록 단말을 볼 수 없어요. 뒷방으로 돌아가세요.</p>';
  }
  const d = drawer('storage', `<h4>창고 · 기록 <button class="x">×</button></h4>
    <div class="tabs"><button data-t="stock" class="${tab === 'stock' ? 'on' : ''}">재고</button><button data-t="log" class="${tab === 'log' ? 'on' : ''}">판매 기록</button></div>${body}`);
  d.dataset.tab = tab;
  d.querySelectorAll('[data-icon]').forEach(td => td.appendChild(itemIcon(td.dataset.icon, 2.5)));
  d.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { sfx.click(); openStorage(b.dataset.t); });
}

function openSpeaker() {
  if (drawerKind === 'speaker') { closeDrawer(); return; }
  const cool = night.time < night.announceUntil;
  const d = drawer('speaker', `<h4>스피커 <button class="x">×</button></h4>
    <p>매장 스피커로 음악을 조절하거나 안내 방송을 합니다.</p>
    <button class="pbtn" data-s="music">${isMusicOn() ? '음악 끄기' : '음악 켜기'}<small>${isMusicOn() ? '잔잔한 새벽 음악이 흐르고 있어요' : '지금은 음악이 꺼져 있어요'}</small></button>
    <button class="pbtn" data-s="pay" ${cool ? 'disabled' : ''}>"계산 잊지 마세요" 안내 방송<small>${cool ? '방송 효과가 이어지는 중' : '30분 동안 손님이 계산을 덜 잊어요'}</small></button>
    <button class="pbtn" data-s="lock">${night.doorLocked ? '출입문 잠금 해제' : '출입문 원격 잠금'}<small>${night.doorLocked ? '지금은 새 손님이 들어올 수 없어요 (평판 서서히 하락)' : '위험할 때 새 손님 입장을 막아요'}</small></button>
    <button class="pbtn" data-s="hello">"어서 오세요, 편히 둘러보세요"<small>지금 매장에 있는 손님에게 인사 (평판 소폭)</small></button>`);
  d.querySelectorAll('.pbtn').forEach(b => b.onclick = () => {
    sfx.click();
    const s = b.dataset.s;
    if (s === 'music') { setMusic(!isMusicOn()); toast(isMusicOn() ? '음악을 켰어요.' : '음악을 껐어요.'); }
    if (s === 'lock') { night.doorLocked = !night.doorLocked; toast(night.doorLocked ? '출입문을 잠갔어요.' : '출입문 잠금을 풀었어요.', night.doorLocked ? 'bad' : 'good'); }
    if (s === 'pay') { night.announceUntil = night.time + 30; toast('안내 방송: "계산 잊지 마세요~"', 'good'); }
    if (s === 'hello') {
      const n = night.customers.length;
      if (!night.helloCd || night.time > night.helloCd) {
        night.helloCd = night.time + 40;
        if (n > 0) night.addRep(Math.min(2, n * 0.5), '친절한 인사'); else toast('매장에 손님이 없어요…');
      } else toast('방금 인사했어요. 너무 자주 하면 시끄러워요.');
    }
    closeDrawer(); openSpeaker();
  });
}

function openReport() {
  if (drawerKind === 'report') { closeDrawer(); return; }
  const target = night.prompts.find(p => p.choices.some(c => c.id === 'report' || c.id === 'call'));
  const d = drawer('report', `<h4>112 신고 <button class="x">×</button></h4>
    <p>정말 위험하거나 범죄가 의심될 때만 사용하세요. 잘못 신고하면 평판이 크게 떨어집니다.</p>
    ${target ? `<p>현재 상황: <b style="color:#ffe060">${target.title || target.speaker.name}</b></p>` : '<p>지금은 신고할 만한 상황이 보이지 않아요.</p>'}
    <button class="pbtn danger" data-r="go">신고한다${save.equip.alarm ? '<small>비상벨로 빠르게 출동 요청</small>' : '<small>비상벨이 없어 전화 신고만 가능 (느림)</small>'}</button>
    <button class="pbtn" data-r="no">취소</button>`);
  d.querySelectorAll('.pbtn').forEach(b => b.onclick = () => {
    sfx.click();
    if (b.dataset.r === 'go') {
      if (target) night.answer(target, target.choices.some(c => c.id === 'report') ? 'report' : 'call');
      else { sfx.siren(); night.addRep(-4, '불필요한 신고'); toast('출동한 경찰이 허탕을 치고 돌아갔습니다.', 'bad'); }
    }
    closeDrawer();
  });
}

$('#btnPause').onclick = () => togglePause();
$('#btnSpeed1').onclick = () => setSpeed(1);
$('#btnSpeed2').onclick = () => setSpeed(2);
$('#btnSound').onclick = () => { initAudio(); setMuted(!isMuted()); $('#btnSound').classList.toggle('on', isMuted()); $('#btnSound').textContent = isMuted() ? '×' : '♪'; };
function togglePause() { if (!night) return; night.paused = !night.paused; $('#btnPause').classList.toggle('on', night.paused); }
function setSpeed(s) {
  if (!night) return;
  night.speed = s; night.paused = false;
  $('#btnPause').classList.remove('on');
  $('#btnSpeed1').classList.toggle('on', s === 1);
  $('#btnSpeed2').classList.toggle('on', s === 2);
}

// ───────────────────────── 전체 화면들
function showScreen(html) {
  const s = $('#screen');
  s.innerHTML = html;
  s.classList.remove('hidden');
  return s;
}
function hideScreen() { $('#screen').classList.add('hidden'); $('#screen').innerHTML = ''; }

let titleAnim = null;
function titleScreen() {
  night = null;
  const saved = loadGame();
  const s = showScreen(`<div id="titleScreen">
    <canvas id="titleBg" width="320" height="192"></canvas>
    <div class="title-box">
      <div class="kicker">새벽 3시, 무인점</div>
      <h1>심야 무인 편의점</h1>
      <div class="tag">이상한 손님과 돌발 상황을 처리하며 아침까지 가게를 지켜라</div>
    </div>
    <div class="title-cast"></div>
    <div class="title-menu">
      ${saved ? `<button class="big" id="btnContinue">이어하기 · ${saved.day + 1}일차${saved.endless ? ' (무한)' : ` / ${CAMPAIGN_DAYS}`} 밤 준비<small class="tsub">자금 ${won(saved.money)} · 평판 ${Math.round(saved.rep)}</small></button>` : ''}
      <button class="big ${saved ? 'ghost' : ''}" id="btnStart">${saved ? '새로 시작' : '영업 시작하기'}</button>
    </div>
    <div class="title-foot">폰트: Galmuri (OFL) · 그래픽·사운드: 코드로 직접 생성 · 진행은 아침마다 자동 저장</div>
  </div>`);
  const cast = s.querySelector('.title-cast');
  for (const [k, ex] of [['pajama', 'sleepy'], ['suit', 'smug'], ['grandpa', 'happy'], ['student', 'surprised'], ['raincoat', 'normal'], ['doll', 'happy'], ['cat', 'normal']]) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    c.getContext('2d').drawImage(portraitCanvas(k, CHARACTERS[k].spec || CHARACTERS[k], ex, 1), 0, 0);
    cast.appendChild(c);
  }
  const bg = s.querySelector('#titleBg').getContext('2d');
  cancelAnimationFrame(titleAnim);
  const loop = () => {
    if (!document.getElementById('titleBg')) return;
    renderTitleBg(bg, performance.now() / 1000);
    titleAnim = requestAnimationFrame(loop);
  };
  loop();
  s.querySelector('#btnStart').onclick = () => {
    if (saved && !confirm('저장된 진행을 지우고 처음부터 시작할까요?')) return;
    clearSave();
    save = newGame();
    initAudio(); sfx.good(); orderScreen();
  };
  s.querySelector('#btnContinue')?.addEventListener('click', () => {
    save = migrate(saved);
    initAudio(); sfx.good(); orderScreen();
  });
}

// 예전 저장 파일이나 빠진 값을 새 형식에 맞춘다
function migrate(data) {
  const base = newGame();
  const s = { ...base, ...data };
  s.equip = { ...base.equip, ...(data.equip || {}) };
  s.story = { ...base.story, ...(data.story || {}) };
  s.flags = { ...(data.flags || {}) };
  s.warehouse = { ...base.warehouse, ...Object.fromEntries(PRODUCT_KEYS.map(k => [k, 0])), ...(data.warehouse || {}) };
  s.shelves = { ...Object.fromEntries(PRODUCT_KEYS.map(k => [k, 0])), ...(data.shelves || {}) };
  if (typeof s.security !== 'number') s.security = 70;
  if (!Array.isArray(s.forecast)) s.forecast = makeForecast();
  return s;
}

const RECOMMEND = { onigiri: 18, dosirak: 8, ramen: 22, water: 14, coffee: 18, cable: 4, umbrella: 4 };
let prepTab = 'order';
function orderScreen(tab = 'order') {
  prepTab = tab;
  const nextDay = save.day + 1;
  saveGame(save);
  const keys = activeKeys(save);
  const order = orderScreen.order && orderScreen.day === nextDay ? orderScreen.order : {};
  orderScreen.order = order; orderScreen.day = nextDay;
  for (const k of keys) if (order[k] === undefined) order[k] = Math.max(0, RECOMMEND[k] - save.warehouse[k] - save.shelves[k]);
  const tabs = `<div class="tabs ptabs">
    <button data-tab="order" class="${tab === 'order' ? 'on' : ''}">발주</button>
    <button data-tab="equip" class="${tab === 'equip' ? 'on' : ''}">장비 · 보안</button>
    <button data-tab="notes" class="${tab === 'notes' ? 'on' : ''}">단골 수첩</button></div>`;
  let body = '';
  if (tab === 'order') {
    body = `<table class="tbl order"><tr><th></th><th>상품</th><th>분류</th><th class="r">원가 / 판매가</th><th class="r">보유</th><th class="r">주문</th><th class="r">금액</th></tr>
    ${keys.map(k => `<tr data-k="${k}"><td data-icon="${k}"></td><td>${PRODUCTS[k].name}${PRODUCTS[k].perish ? ' <small class="neg">유통기한 짧음</small>' : ''}${k === 'umbrella' ? ' <small class="pos">비 오는 밤 인기</small>' : ''}</td><td>${PRODUCTS[k].cat}</td>
      <td class="r">${won(PRODUCTS[k].cost)} / ${won(PRODUCTS[k].price)}</td><td class="r">${save.warehouse[k] + save.shelves[k]}</td>
      <td class="r"><span class="qty"><button data-d="-2">−</button><b></b><button data-d="2">+</button></span></td><td class="r sum"></td></tr>`).join('')}
    </table>
    <div class="tip">
      <b>예보</b> · ${WEATHER[weatherKey(save, nextDay)].note}${DAY_MOD[weekday(nextDay)].note ? ` · <b>${weekday(nextDay)}요일</b>: ${DAY_MOD[weekday(nextDay)].note}` : ''}<br>
      <b>주의</b> · 삼각김밥·도시락은 아침에 남으면 전부 폐기됩니다. 너무 적게 시키면 품절로 평판이 내려가요.
      ${save.flags.friends ? '<br><b>소식</b> · 단골이 친구들을 데려온대요! (손님 증가)' : ''}
    </div>`;
  } else if (tab === 'equip' && nextDay < 4 && !save.endless) {
    body = `<div class="tip locked"><b>잠김</b> · 본사가 4일차부터 보안 장비 구매를 허가합니다. 지금은 진열과 발주에 익숙해지세요.<br>
      대신 매장 아래쪽 <b>출입문</b>을 직접 점검하면 보안을 조금 올릴 수 있어요.</div>`;
  } else if (tab === 'equip') {
    body = `<div class="sub">보안 <b class="${save.security < 50 ? 'neg' : 'pos'}">${Math.round(save.security)}</b> / 100 — 보안이 낮으면 도난과 소란이 자주 생깁니다.</div>
    <div class="equip-grid">${EQUIP_KEYS.map(k => {
      const e = EQUIP[k], own = !!save.equip[k];
      return `<div class="ecard ${own ? 'own' : ''}" data-e="${k}">
        <canvas class="eicon" width="12" height="12" data-ei="${k}"></canvas>
        <div class="einfo"><b>${e.name}</b>${e.sec ? ` <small class="pos">보안 +${e.sec}</small>` : ''}<p>${e.desc}</p></div>
        <div class="ebuy">${own ? '<span class="owned">설치됨</span>' : `<button class="big small" ${save.money < e.price ? 'disabled' : ''}>${won(e.price)}</button>`}</div>
      </div>`;
    }).join('')}</div>
    <div class="tip"><b>팁</b> · 장비 없이도 매장 아래쪽 <b>출입문</b>을 직접 점검하면 보안이 조금 오릅니다. (한 시간에 한 번)</div>`;
  } else {
    body = `<div class="notes-grid">${NOTEBOOK.map(n => {
      const st = save.story[n.key] || 0;
      const met = st > 0;
      return `<div class="ncard ${met ? '' : 'unknown'}"><canvas width="64" height="64" data-face="${n.key}"></canvas>
        <div><b>${met ? CHARACTERS[n.key].name : '???'}</b><div class="stars">${'★'.repeat(Math.min(st, n.max))}${'☆'.repeat(Math.max(0, n.max - st))}</div>
        <p>${met ? n.lines[Math.min(st, n.lines.length) - 1] : n.hint}</p></div></div>`;
    }).join('')}</div>`;
  }
  const s = showScreen(`<div class="panel">
    <h2>${nextDay}일차 (${weekday(nextDay)}) · 영업 준비</h2>
    ${campaignStrip(nextDay)}
    <div class="sub">자금 <b>${won(save.money)}</b> · 평판 <b>${Math.round(save.rep)}</b> · 청결 <b>${Math.round(save.clean)}</b> · 보안 <b>${Math.round(save.security)}</b></div>
    ${tabs}${body}
    ${tab === 'order' ? '<div class="row"><span>발주 금액 <b id="oTotal"></b> · 남는 돈 <b id="oLeft"></b></span></div>' : ''}
    <div class="row"><button class="big ghost" id="oTitle">타이틀로</button>${tab === 'order' ? '<button class="big ghost" id="oReco">추천 수량</button>' : ''}<button class="big" id="oGo">영업 시작 (00:00)</button></div>
  </div>`);
  s.querySelectorAll('.ptabs button').forEach(b => b.onclick = () => { sfx.click(); orderScreen(b.dataset.tab); });
  s.querySelectorAll('[data-icon]').forEach(td => td.appendChild(itemIcon(td.dataset.icon, 2.5)));
  s.querySelectorAll('[data-face]').forEach(cv => {
    const k = cv.dataset.face;
    cv.getContext('2d').drawImage(portraitCanvas(k, CHARACTERS[k].spec || CHARACTERS[k], (save.story[k] || 0) >= 3 ? 'happy' : 'normal', 1), 0, 0);
  });
  s.querySelectorAll('[data-ei]').forEach(cv => drawEquipIcon(cv, cv.dataset.ei));
  s.querySelectorAll('[data-wx]').forEach(cv => drawWeatherIcon(cv, cv.dataset.wx));
  const total = () => keys.reduce((a, k) => a + order[k] * PRODUCTS[k].cost, 0);
  const refresh = () => {
    if (tab !== 'order') return total();
    s.querySelectorAll('tr[data-k]').forEach(tr => {
      const k = tr.dataset.k;
      tr.querySelector('.qty b').textContent = order[k];
      tr.querySelector('.sum').textContent = won(order[k] * PRODUCTS[k].cost);
    });
    const t = total(), left = save.money - t;
    s.querySelector('#oTotal').textContent = won(t);
    s.querySelector('#oLeft').textContent = won(left);
    s.querySelector('#oLeft').className = left < 0 ? 'neg' : 'pos';
    s.querySelector('#oGo').style.opacity = left < 0 ? 0.5 : 1;
    return t;
  };
  s.querySelectorAll('.qty button').forEach(b => b.onclick = () => {
    sfx.click();
    const k = b.closest('tr').dataset.k;
    order[k] = Math.max(0, Math.min(60, order[k] + +b.dataset.d));
    refresh();
  });
  s.querySelector('#oReco')?.addEventListener('click', () => { sfx.click(); for (const k of keys) order[k] = Math.max(0, RECOMMEND[k] - save.warehouse[k] - save.shelves[k]); refresh(); });
  s.querySelectorAll('.ecard .ebuy button').forEach(b => b.onclick = () => {
    const k = b.closest('.ecard').dataset.e, e = EQUIP[k];
    if (save.money < e.price || save.equip[k]) return;
    save.money -= e.price;
    save.equip[k] = true;
    save.security = Math.min(100, save.security + e.sec);
    sfx.good();
    saveGame(save);
    orderScreen('equip');
  });
  s.querySelector('#oTitle').onclick = () => { sfx.click(); saveGame(save); titleScreen(); };
  s.querySelector('#oGo').onclick = () => {
    const t = total();
    if (save.money - t < 0) { sfx.bad(); if (tab !== 'order') orderScreen('order'); return; }
    sfx.good();
    save.money -= t;
    for (const k of keys) save.warehouse[k] += order[k];
    orderScreen.order = null;
    startNight();
  };
  refresh();
}

// 단골 수첩: 이야기 진행 단계별 메모
const NOTEBOOK = [
  { key: 'pajama', max: 3, hint: '새벽 2시쯤, 졸린 눈으로 오는 손님이 있다던데…', lines: ['37도 삼각김밥을 좋아한다. 딱 37도.', '병원 야간 근무를 마친 간호사. 37도는 퇴근 의식.', '동료들에게 가게를 소개해 줬다. 단골 가게가 되었다.'] },
  { key: 'suit', max: 3, hint: '중요한 전화를 기다리는 손님이 올지도.', lines: ['가게에서 합격 전화를 받았다.', '첫 출근 날 새벽에 들러 용기를 얻었다.', '팀원들에게 "우리 동네 단골집"이라고 소개했다.'] },
  { key: 'student', max: 3, hint: '배터리가 다 된 학생이 급하게 뛰어올지도.', lines: ['휴대폰 충전을 도와줬다. 친구들을 데려온댔다.', '창가 자리에서 기말고사 공부를 했다.', 'A+를 받았다! 친구들 야식을 사 갔다.'] },
  { key: 'raincoat', max: 3, hint: '비 오는 밤, 노란 우비를 입은 손님.', lines: ['"아까 산 것과 똑같은 것" — 동생 몫이었다.', '밖에서 기다리던 동생에게 우산을 씌워 줬다.', '동생이 그린 가게 그림을 선물로 받았다.'] },
  { key: 'doll', max: 3, hint: '토끼 인형과 함께 오는 손님.', lines: ['토끼 몫까지 커피를 산다.', '가게에서 토끼의 생일을 축하했다.', '토끼는 할머니의 선물. 할머니가 퇴원했다.'] },
  { key: 'grandpa', max: 4, hint: '잠이 오지 않아 밤 산책을 하는 할아버지.', lines: ['밤 산책 중에 들른다. 사 간 물건을 기억해 두자.', '"늘 먹던 그거"를 기억해 줬다.', '먼저 떠난 할머니 몫까지 두 개를 산다.', '손주네 떡집 떡을 선물로 주었다.'] },
  { key: 'cat', max: 3, hint: '가끔 매장에 들어오는 치즈색 고양이.', lines: ['삼각김밥을 얻어먹고 나갔다.', '또 왔다. 이제 얼굴을 알아보는 것 같다.', '가게 고양이가 되었다. 문 앞 매트에서 잔다.'] },
];

function drawEquipIcon(cv, k) {
  const g = cv.getContext('2d');
  const P = {
    cam2: ['............', '.########...', '.#oooooo##..', '.#oooooo#.#.', '.########...', '....##......', '...####.....', '............'],
    sensor: ['.##......##.', '.#o#....#o#.', '.#o#....#o#.', '.#o#....#o#.', '.#o#....#o#.', '.#o#....#o#.', '.###....###.', '............'],
    alarm: ['....####....', '..##oooo##..', '.#oooooooo#.', '.#oooooooo#.', '.#oooooooo#.', '..##oooo##..', '....####....', '............'],
    ups: ['............', '.#########..', '.#ooooooo##.', '.#ooooooo##.', '.#ooooooo##.', '.#########..', '............', '............'],
    robot: ['............', '...######...', '.##oooooo##.', '#oooo##oooo#', '#oooooooooo#', '.##########.', '............', '............'],
    shelf: ['....#.......', '...###......', '..#####.....', '.#######....', '....#.......', '....#.......', '...##.......', '............'],
  }[k];
  const col = { cam2: '#55bfae', sensor: '#c8cede', alarm: '#e05a54', ups: '#6cbf79', robot: '#9ea6c0', shelf: '#a3c4f0' }[k];
  P.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = ch === 'o' ? col : '#fff0a0'; g.fillRect(x, y + 2, 1, 1); }));
}

// 캠페인 진행 막대 + 7일 일기예보
function campaignStrip(day) {
  if (save.endless || day > CAMPAIGN_DAYS) {
    return `<div class="camp"><div class="camp-phase">무한 영업 · ${day}일차</div><div class="camp-goal">2주 캠페인 완료 — 결말: <b>${save.endingTitle || '-'}</b></div></div>`;
  }
  const ph = phaseOf(day);
  const days = [];
  for (let d = day; d < day + 7 && d <= CAMPAIGN_DAYS; d++) {
    const w = weatherKey(save, d);
    days.push(`<div class="fc ${d === day ? 'today' : ''} ${w}"><span>${d === day ? '오늘' : d + '일'}</span><canvas width="12" height="12" data-wx="${w}"></canvas><em>${weekday(d)} · ${WEATHER[w].name}</em></div>`);
  }
  return `<div class="camp">
    <div class="camp-top"><div class="camp-phase">${ph.title}<small>${ph.desc}</small></div>
      <div class="camp-goal">결말 목표 · 평판 <b>80</b> 또는 자금 <b>${won(MONEY_GOAL)}</b></div></div>
    <div class="camp-bar">${Array.from({ length: CAMPAIGN_DAYS }, (_, i) => `<i class="${i + 1 < day ? 'done' : i + 1 === day ? 'now' : ''} ${PHASES.find(p => i + 1 >= p.from && i + 1 <= p.to).from === i + 1 ? 'ph' : ''}"></i>`).join('')}</div>
    <div class="forecast">${days.join('')}</div>
  </div>`;
}

function drawWeatherIcon(cv, w) {
  const g = cv.getContext('2d');
  const P = {
    clear: ['....#.#.....', '.#..###..#..', '...#####....', '..#######...', '.#########..', '..#######...', '...#####....', '.#..###..#..', '....#.#.....'],
    cloudy: ['............', '....###.....', '..#######...', '.#########..', '###########.', '###########.', '.#########..', '............'],
    rain: ['....###.....', '..#######...', '.#########..', '###########.', '.#########..', '..r..r..r...', '.r..r..r....', 'r..r..r.....'],
    storm: ['..#######...', '.#########..', '###########.', '.####y####..', '....yy......', '...yyyy.....', '.r..yy..r...', 'r...y..r....'],
    cold: ['.....#......', '..#..#..#...', '...#.#.#....', '.#########..', '...#.#.#....', '..#..#..#...', '.....#......', '............'],
  }[w] || [];
  const col = { clear: '#f7d046', cloudy: '#b3b8c6', rain: '#9ea6c0', storm: '#6a7290', cold: '#bfe4ff' }[w];
  P.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = ch === 'r' ? '#7392d6' : ch === 'y' ? '#fff29a' : col;
    g.fillRect(x, y + 2, 1, 1);
  }));
}

// 결말 화면 (기획서 5.3)
function endingScreen() {
  const e = endingOf(save);
  save.endingTitle = e.title;
  const total = save.history.reduce((a, h) => a + (h.revenue || 0), 0);
  const STORY_MAX = { pajama: 3, suit: 3, student: 3, raincoat: 3, doll: 3, grandpa: 4, cat: 3 };
  const doneKeys = Object.keys(STORY_MAX).filter(k => (save.story[k] || 0) >= STORY_MAX[k]);
  const closed = e.key === 'closed';
  const s = showScreen(`<div id="endingScreen" class="ending ${e.key}">
    <canvas id="endBg" width="320" height="192"></canvas>
    <div class="end-box">
      <div class="kicker">${closed ? `${save.day}일차 아침` : '14일 근무 완료 · 결말'}</div>
      <h1>${e.title}</h1>
      <div class="end-sub">${e.sub}</div>
      <p>${e.text}</p>
      <div class="end-stats">
        <span>총매출 <b>${won(total)}</b></span><span>최종 자금 <b>${won(save.money)}</b></span>
        <span>평판 <b>${Math.round(save.rep)}</b></span><span>보안 <b>${Math.round(save.security)}</b></span>
        <span>완결한 단골 이야기 <b>${doneKeys.length} / 7</b></span>
      </div>
      <div class="end-cast"></div>
      <div class="row">${closed ? '' : '<button class="big ghost" id="eEndless">무한 모드로 계속 영업</button>'}<button class="big" id="eNew">처음부터 다시</button></div>
    </div>
  </div>`);
  const cast = s.querySelector('.end-cast');
  for (const k of doneKeys) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    c.getContext('2d').drawImage(portraitCanvas(k, CHARACTERS[k].spec || CHARACTERS[k], 'happy', 1), 0, 0);
    cast.appendChild(c);
  }
  const bg = s.querySelector('#endBg').getContext('2d');
  const loop = () => {
    if (!document.getElementById('endBg')) return;
    renderTitleBg(bg, performance.now() / 1000, closed ? 0 : 1);
    requestAnimationFrame(loop);
  };
  loop();
  setMusic(false);
  closed ? sfx.bad() : sfx.ending();
  if (closed) clearSave(); else { save.endless = true; saveGame(save); }
  s.querySelector('#eEndless')?.addEventListener('click', () => { sfx.click(); setMusic(true); orderScreen(); });
  s.querySelector('#eNew').addEventListener('click', () => { sfx.click(); clearSave(); save = newGame(); setMusic(true); titleScreen(); });
}

function startNight() {
  save.day += 1;
  // 저녁 근무자가 진열대를 채워 둔다
  for (const k of activeKeys(save)) {
    const n = Math.min(PRODUCTS[k].cap - save.shelves[k], save.warehouse[k]);
    save.shelves[k] += n; save.warehouse[k] -= n;
  }
  night = new Night(save, { toast, onEnd: n => setTimeout(() => settleScreen(n), 600), onPrompt: () => { alertSig = ''; } });
  night.onDoor = () => sfx.door();
  shownPromptId = null; alertSig = ''; stockBuilt = false;
  closeDrawer();
  setSpeed(1);
  hideScreen();
  toast(`${save.day}일차 ${night.dayName}요일 밤 · ${night.weather.name}. 영업을 시작합니다.`);
  if (night.dayMod.note) toast(night.dayMod.note);
  if (night.mascot) toast('가게 고양이가 문 앞 매트에서 졸고 있어요.', 'good');
}

function settleScreen(n) {
  const st = n.stats;
  // 아침 폐기: 식품
  let waste = 0; const wasteList = [];
  for (const k of PRODUCT_KEYS) {
    if (!PRODUCTS[k].perish) continue;
    const q = save.shelves[k] + save.warehouse[k];
    if (q > 0) { waste += q * PRODUCTS[k].cost; wasteList.push(`${PRODUCTS[k].name} ${q}개`); }
    save.shelves[k] = 0; save.warehouse[k] = 0;
  }
  const cleanEnd = save.clean;
  const repDelta = save.rep - st.repStart;
  const secDelta = save.security - st.secStart;
  const soldCount = Object.values(st.sold).reduce((a, b) => a + b, 0);
  const closed = save.money < 0 || save.rep <= 0;
  const score = st.revenue / 1000 + repDelta * 3 - st.stolen / 1000 - waste / 2000;
  const grade = closed ? '폐점' : score > 150 ? 'S' : score > 110 ? 'A' : score > 75 ? 'B' : score > 40 ? 'C' : 'D';
  save.history.push({ day: save.day, revenue: st.revenue, rep: save.rep, security: save.security });
  const notes = st.notes.length ? st.notes : ['특별히 기억에 남는 손님은 없었다.'];
  const finalDay = !save.endless && save.day >= CAMPAIGN_DAYS;
  const advice = [];
  if (save.security < 50) advice.push(`보안이 ${Math.round(save.security)}까지 떨어졌어요. 도난·소란이 늘어날 거예요. ${save.equip.sensor ? '' : '도난 감지기나 '}출입문 점검을 고려해 보세요.`);
  if (st.missed && !save.equip.cam2) advice.push('CCTV 사각지대나 매장에 나간 사이 놓친 사건이 있어요. 추가 CCTV가 도움이 돼요.');
  if (st.spoiled > 3000 && !save.equip.ups) advice.push('정전·냉장고 문으로 상품이 상했어요. 보조 전원이 있으면 막을 수 있어요.');
  const s = showScreen(`<div class="panel">
    <h2>${save.day}일차 아침 정산 · 06:00</h2>
    <div class="sub">${closed ? '가게를 더 이상 운영할 수 없게 되었습니다…' : '셔터 너머로 해가 뜹니다. 밤새 수고했어요.'}${closed ? '' : ' <span class="pos">· 자동 저장됨</span>'}</div>
    <div class="settle">
      <div class="card"><h5>매출</h5>
        <table class="tbl">
          <tr><td>판매 매출</td><td class="r pos">${won(st.revenue)}</td></tr>
          <tr><td>판매 수량 / 결제 손님</td><td class="r">${soldCount}개 / ${st.served}명</td></tr>
          <tr><td>품절·이탈로 놓친 매출</td><td class="r neg">${won(st.lostSales)}</td></tr>
          <tr><td>도난·미결제 손실</td><td class="r neg">${won(st.stolen)}${st.missed ? ` (못 본 사건 ${st.missed}건)` : ''}</td></tr>
          <tr><td>상한 상품 · 아침 폐기</td><td class="r neg">${won(st.spoiled + waste)}</td></tr>
          <tr><td>현재 자금</td><td class="r"><b>${won(save.money)}</b></td></tr>
        </table></div>
      <div class="card"><h5>가게 상태</h5>
        <table class="tbl">
          <tr><td>평판</td><td class="r">${Math.round(st.repStart)} → <b>${Math.round(save.rep)}</b> <span class="${repDelta >= 0 ? 'pos' : 'neg'}">(${repDelta >= 0 ? '+' : ''}${Math.round(repDelta)})</span></td></tr>
          <tr><td>보안</td><td class="r">${Math.round(st.secStart)} → <b>${Math.round(save.security)}</b> <span class="${secDelta >= 0 ? 'pos' : 'neg'}">(${secDelta >= 0 ? '+' : ''}${Math.round(secDelta)})</span></td></tr>
          <tr><td>청결</td><td class="r">${Math.round(cleanEnd)}</td></tr>
          <tr><td>계산 대기 이탈 / 미끄럼</td><td class="r">${st.walkouts}명 / ${st.slips}건</td></tr>
          <tr><td>폐기 상품</td><td class="r">${wasteList.join(', ') || '없음'}</td></tr>
          <tr><td>오늘 밤 등급</td><td class="r grade">${grade}</td></tr>
        </table></div>
    </div>
    <div class="card" style="margin-top:14px;background:#0c1030aa;box-shadow:inset 0 0 0 1px #4a62d8;padding:10px 12px">
      <h5 style="margin:0 0 6px;color:#e8c050">기억에 남는 손님 · 사건</h5>
      <ul class="notes">${notes.map(t => `<li>${t}</li>`).join('')}</ul>
      ${advice.length ? `<h5 style="margin:10px 0 6px;color:#9ae8d2">한 소장의 조언</h5><ul class="notes">${advice.map(t => `<li>${t}</li>`).join('')}</ul>` : ''}
    </div>
    ${!closed && !save.endless && save.day < CAMPAIGN_DAYS ? `<div class="tip">내일 밤 예보 · <b>${weekday(save.day + 1)}요일 ${WEATHER[weatherKey(save, save.day + 1)].name}</b> — ${WEATHER[weatherKey(save, save.day + 1)].note} <span class="dim">(캠페인 ${save.day} / ${CAMPAIGN_DAYS}일)</span></div>` : ''}
    <div class="row">${closed ? '<button class="big" id="sEnd">결말 보기</button>' : finalDay ? '<button class="big" id="sEnd">2주의 결말 보기</button>' : '<button class="big ghost" id="sTitle">타이틀로</button><button class="big" id="sNext">다음 밤 준비</button>'}</div>
  </div>`);
  // 아침 청소·점검으로 일부 회복 (다음 밤 시작 값)
  save.clean = Math.min(100, save.clean + 40);
  save.security = Math.min(100, save.security + 4);
  if (!closed) saveGame(save);
  closed ? sfx.bad() : sfx.good();
  s.querySelector('#sNext')?.addEventListener('click', () => { sfx.click(); orderScreen(); });
  s.querySelector('#sTitle')?.addEventListener('click', () => { sfx.click(); titleScreen(); });
  s.querySelector('#sEnd')?.addEventListener('click', () => { sfx.click(); endingScreen(); });
}

// ───────────────────────── 메인 루프
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  if (night && !night.ended) {
    night.update(dt);
  }
  if (night) {
    render(vg, night, t, hover);
    updateDialog(dt, t);
    updateAlerts();
    updateStock();
    updateHUD();
    // 진열대가 비었을 때 '매장 나가기' 버튼 깜빡임
    const empty = activeKeys(save).some(k => save.shelves[k] === 0 && save.warehouse[k] > 0);
    document.querySelector('[data-act="floor"]').classList.toggle('attn', night.mode === 'backroom' && empty);
  }
  requestAnimationFrame(frame);
}

initRender();
save = newGame();
titleScreen();
updateHUD();
requestAnimationFrame(frame);

// 디버그/테스트용
window.__game = { get night() { return night; }, get save() { return save; }, startNight, orderScreen };
