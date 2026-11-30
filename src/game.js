// 게임 상태와 시뮬레이션. 손님·사건은 async 흐름으로 작성하고, 업데이트 루프가 대기/이동을 풀어 준다.
import {
  PRODUCTS, PRODUCT_KEYS, SHELVES, PRODUCT_SPOT, SPOTS, findPath, walkable, BLIND, MW, MH, activeKeys,
} from './store.js';
import { EQUIP } from './equipment.js';
import { CHARACTERS, randomCustomer } from './portraits.js';
import { sfx, setMusic, isMusicOn, setRain, setMood } from './audio.js';
import { WEATHER, DAY_MOD, weekday, weatherKey, makeForecast } from './campaign.js';
import { EVENTS } from './events.js';

export const NIGHT_MIN = 360;           // 00:00 ~ 06:00
export const REAL_SEC = 480;            // 실제 8분
export const MIN_PER_SEC = NIGHT_MIN / REAL_SEC;
const VISION = 4.6;                     // 매장에 나갔을 때 보이는 반경(타일)

let uid = 1;

export function newGame() {
  return {
    day: 0,
    money: 100000,
    rep: 50,
    clean: 100,
    security: 70,
    equip: {},
    // 단골 이야기 진행 단계
    story: { pajama: 0, suit: 0, student: 0, raincoat: 0, doll: 0, grandpa: 0, cat: 0 },
    warehouse: { onigiri: 0, dosirak: 0, ramen: 6, water: 6, coffee: 6, cable: 2, umbrella: 0 },
    shelves: { onigiri: 0, dosirak: 0, ramen: 0, water: 0, coffee: 0, cable: 0, umbrella: 0 },
    flags: {},
    forecast: makeForecast(),   // 14일 일기예보
    endless: false,             // 캠페인 후 무한 모드
    history: [],
    phase: 'title',
  };
}

export class Night {
  constructor(save, hooks) {
    this.s = save;
    this.hooks = hooks; // { toast, onEnd, onPrompt }
    this.id = uid++;
    this.time = 0;
    this.speed = 1;
    this.paused = false;
    this.holdTime = false; // 튜토리얼 동안 시간 정지
    this.mode = 'backroom';
    this.customers = [];
    this.queue = [];
    this.spills = [];
    this.kiosk = { broken: false, reboot: 0, rebootKind: null };
    this.trash = 0;
    this.prompts = [];
    this.focusId = null;
    this.alerts = [];
    this.log = [];
    this.waiters = [];
    this.stats = { revenue: 0, sold: {}, served: 0, lostSales: 0, walkouts: 0, stolen: 0, missed: 0, slips: 0, notes: [], repStart: save.rep, secStart: save.security, cleanEvents: 0, spoiled: 0 };
    this.outage = false;        // 정전
    this.fridgeOpen = false;    // 냉장고 문 열림
    this.fridgeAcc = 0;
    this.spoilAcc = 0;
    this.doorLocked = false;    // 출입문 원격 잠금
    this.secCheckCd = 0;        // 출입문 점검 쿨타임 (게임 분)
    this.robot = save.equip.robot ? { x: 15, y: 9, path: [], speed: 1.3, dir: 'left', walk: 0, target: null, work: 0 } : null;
    this.cat = null;            // 매장 안 고양이
    this.mascot = (save.story.cat || 0) >= 3;
    this.manager = { x: SPOTS.staff[0], y: SPOTS.staff[1], tx: SPOTS.staff[0], ty: SPOTS.staff[1], path: [], dir: 'down', walk: 0, task: null, busy: 0, busyLabel: '', token: 0, visible: false };
    this.spawnAcc = 0;
    this.lastHour = -1;
    this.musicOffUntil = 0;
    this.announceUntil = 0;
    this.weatherKey = weatherKey(save, save.day);
    this.weather = WEATHER[this.weatherKey];
    this.dayName = weekday(save.day);
    this.dayMod = DAY_MOD[this.dayName];
    this.rain = this.weather.rain > 0;
    this.storm = this.weatherKey === 'storm';
    this.floaters = [];     // 떠오르는 글자 (+1,300원 등)
    this.decals = [];       // 젖은 발자국
    this.flash = 0;         // 번개 섬광
    this.thunderAt = 30 + Math.random() * 40;
    this.mood = null;
    this.schedule = EVENTS.buildSchedule(this);
    this.ended = false;
    this.t = 0;
    this.friendsBonus = save.flags.friends ? 1.15 : 1;
    save.flags.friends = false;
    setRain(this.weather.rain);
    setMusic(true);
  }

  // ───────── 시간 / 대기
  get hour() { return Math.floor(this.time / 60); }
  clock() {
    const m = Math.floor(this.time);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  wait(sec) {
    return new Promise(res => this.waiters.push({ t: sec, res, night: this.id }));
  }

  walk(ent, tile) {
    const path = findPath(Math.round(ent.x), Math.round(ent.y), tile[0], tile[1]);
    if (!path) return Promise.resolve(false);
    ent.path = path;
    return new Promise(res => { ent.arrive = res; if (!path.length) { ent.arrive = null; res(true); } });
  }

  // ───────── 대화 프롬프트
  // opts: { speaker, expr, text, choices:[{id,label,need}], time, kind, auto, data }
  prompt(opts) {
    return new Promise(res => {
      const p = {
        id: uid++, night: this.id, speaker: opts.speaker, expr: opts.expr || 'normal', text: opts.text,
        choices: opts.choices || [], time: opts.time || null, left: opts.time || null, kind: opts.kind || 'ask',
        auto: opts.auto || null, data: opts.data || null, title: opts.title || null, res, born: this.t,
        urgent: !!opts.time,
      };
      this.prompts.push(p);
      if (!this.focusId || !this.prompts.find(q => q.id === this.focusId)) this.focusId = p.id;
      if (p.time) sfx.alert();
      this.hooks.onPrompt && this.hooks.onPrompt(p);
    });
  }
  ask(speaker, expr, text, choices, time = 20, extra = {}) {
    return this.prompt({ speaker, expr, text, choices, time, ...extra });
  }
  say(speaker, expr, text, auto = 6) {
    return this.prompt({ speaker, expr, text, choices: [{ id: 'next', label: '▶ 다음' }], kind: 'say', auto });
  }
  focused() { return this.prompts.find(p => p.id === this.focusId) || null; }
  answer(p, id) {
    if (!this.prompts.includes(p)) return;
    this.prompts = this.prompts.filter(q => q !== p);
    if (this.focusId === p.id) {
      // 같은 흐름이 바로 다음 대사를 내면 그걸 보여 주고, 아니면 가장 급한 대화로
      this.focusId = null;
      const before = new Set(this.prompts.map(q => q.id));
      setTimeout(() => {
        if (this.focusId && this.prompts.find(q => q.id === this.focusId)) return;
        const fresh = this.prompts.find(q => !before.has(q.id) && q.speaker.key === p.speaker.key);
        const urgent = this.prompts.filter(q => q.left !== null).sort((a, b) => a.left - b.left)[0];
        this.focusId = (fresh || urgent || this.prompts[0] || {}).id || null;
      }, 0);
    }
    p.res(id);
  }
  focusNext(p) { this.focusId = p.id; }

  // ───────── 알림 (프롬프트가 아닌 상태 알림)
  alert(key, text, icon = '!', target = null) {
    if (this.alerts.find(a => a.key === key)) return;
    this.alerts.push({ key, text, icon, target, born: this.t });
    sfx.alert();
  }
  clearAlert(key) { this.alerts = this.alerts.filter(a => a.key !== key); }

  toast(text, kind = '') { this.hooks.toast && this.hooks.toast(text, kind); }

  addRep(v, why) {
    const before = this.s.rep;
    this.s.rep = Math.max(0, Math.min(100, this.s.rep + v));
    if (why && Math.abs(v) >= 1.5) this.toast(`평판 ${v > 0 ? '+' : '−'}${Math.round(Math.abs(v))} · ${why}`, v > 0 ? 'good' : 'bad');
    return this.s.rep - before;
  }
  addMoney(v) { this.s.money += v; }
  addClean(v) { this.s.clean = Math.max(0, Math.min(100, this.s.clean + v)); }
  addSec(v, why) {
    const before = this.s.security;
    this.s.security = Math.max(0, Math.min(100, this.s.security + v));
    if (why && Math.abs(v) >= 1.5) this.toast(`보안 ${v > 0 ? '+' : '−'}${Math.round(Math.abs(v))} · ${why}`, v > 0 ? 'good' : 'bad');
    return this.s.security - before;
  }
  has(k) { return !!this.s.equip[k]; }
  kioskDown() { return this.kiosk.broken || (this.outage && !this.has('ups')); }

  // 신고 후 경찰·경비 도착. 비상벨이 있으면 빠르다. 성공 여부를 돌려준다
  async police(chance = 0.6) {
    const fast = this.has('alarm');
    this.toast(fast ? '비상벨 신호 전송! 경비가 곧 도착해요.' : '112에 전화로 신고했어요… 도착까지 시간이 걸려요.');
    await this.wait(fast ? 3 : 9);
    return Math.random() < (fast ? 0.95 : chance);
  }

  // ───────── 판매
  sell(c, key, n = 1, free = false) {
    const pr = PRODUCTS[key];
    const amount = free ? 0 : pr.price * n;
    this.addMoney(amount);
    this.stats.revenue += amount;
    this.stats.sold[key] = (this.stats.sold[key] || 0) + n;
    this.log.unshift({ time: this.clock(), item: key, n, who: c ? c.desc : '손님', free });
    if (this.log.length > 60) this.log.pop();
    if (key === 'ramen') { this.trash += n; }
    if (amount) {
      sfx.coin();
      this.floaters.push({ x: 16.5 + (Math.random() - 0.5) * 0.6, y: 3.6, text: '+' + amount.toLocaleString('ko-KR'), color: '#fff29a', t: 0 });
    }
  }

  take(key, n = 1) {
    const k = Math.min(n, this.s.shelves[key]);
    this.s.shelves[key] -= k;
    if (this.s.shelves[key] === 0) this.alert('out-' + key, `${PRODUCTS[key].name} 품절`, '!', { shelf: shelfOf(key) });
    return k;
  }

  // ───────── 손님 생성
  spawn(opts = {}) {
    const look = opts.look || randomCustomer();
    const c = {
      id: uid++, x: SPOTS.doorOut[0] + (Math.random() < 0.5 ? 0 : 1), y: MH, path: [], arrive: null,
      dir: 'up', walk: 0, sprite: look.sprite, spec: look.spec,
      name: opts.name || '손님', key: opts.key || ('c' + uid), desc: opts.desc || describe(look),
      carry: [], bubble: null, bubbleT: 0, speed: opts.speed || 3.0, patience: 0, inQueue: false,
      special: opts.special || null, gone: false, hidden: false, frozen: false,
      wet: this.rain ? 6 : 0, lastTile: '',
    };
    c.speaker = { key: c.key, name: c.name, spec: c.spec, ent: c };
    this.customers.push(c);
    sfx.chime();
    return c;
  }

  bubble(c, icon, sec = 2.5) { c.bubble = icon; c.bubbleT = sec; }

  async leave(c) {
    this.queue = this.queue.filter(q => q !== c);
    c.inQueue = false;
    await this.walk(c, SPOTS.door);
    await this.walk(c, SPOTS.doorOut);
    c.gone = true;
  }

  async queueAndPay(c) {
    this.queue.push(c);
    c.inQueue = true;
    c.patience = 30;
    while (true) {
      if (c.paidRemote) return true;
      if (c.patience <= 0) {
        this.queue = this.queue.filter(q => q !== c);
        c.inQueue = false;
        this.bubble(c, '×', 3);
        this.stats.walkouts++;
        this.stats.lostSales += c.carry.reduce((a, k) => a + PRODUCTS[k].price, 0);
        // 들고 있던 물건은 진열대로 돌려놓았다고 친다
        for (const k of c.carry) this.s.shelves[k] = Math.min(PRODUCTS[k].cap, this.s.shelves[k] + 1);
        c.carry = [];
        this.addRep(-1.5, '계산 대기 중 이탈');
        return false;
      }
      const i = this.queue.indexOf(c);
      const spot = SPOTS.queue[Math.min(i, SPOTS.queue.length - 1)];
      if (Math.round(c.x) !== spot[0] || Math.round(c.y) !== spot[1] || c.path.length) {
        await this.walk(c, spot);
        continue;
      }
      if (i === 0 && !this.kioskDown()) {
        await this.wait(1.3);
        if (this.kioskDown()) continue;
        this.queue = this.queue.filter(q => q !== c);
        c.inQueue = false;
        for (const k of c.carry) this.sell(c, k);
        this.stats.served++;
        this.bubble(c, '$', 1.2);
        return true;
      }
      await this.wait(0.4);
    }
  }

  // ───────── 매니저 조작 (매장)
  goFloor() {
    if (this.mode === 'floor') return;
    this.mode = 'floor';
    const m = this.manager;
    m.x = m.tx = SPOTS.staff[0]; m.y = m.ty = SPOTS.staff[1];
    m.path = []; m.visible = true; m.task = null; m.busy = 0;
    this.toast('매장으로 나왔습니다. 이제 CCTV를 볼 수 없어요.');
  }
  goBackroom() {
    if (this.mode !== 'floor') return;
    this.managerTask('return', async () => {
      await this.walk(this.manager, SPOTS.staff);
      this.mode = 'backroom';
      this.manager.visible = false;
      this.toast('뒷방으로 돌아왔습니다. CCTV 화면이 켜졌어요.');
    });
  }

  managerTask(label, fn) {
    const m = this.manager;
    const token = ++m.token;
    m.task = label; m.busy = 0;
    if (m.arrive) { const a = m.arrive; m.arrive = null; a(false); }
    m.path = [];
    const guard = () => m.token === token;
    fn(guard).finally(() => { if (guard()) { m.task = null; m.busy = 0; } });
  }

  async work(label, sec, guard) {
    const m = this.manager;
    m.busyLabel = label; m.busy = sec; m.busyMax = sec;
    await this.wait(sec);
    m.busy = 0;
    return guard();
  }

  clickTile(tx, ty) {
    if (this.mode !== 'floor') return 'not-floor';
    // 우선순위: 쏟은 국물 → 진열대 → 계산대 → 쓰레기통 → 직원 문
    const spill = this.spills.find(s => s.x === tx && s.y === ty);
    if (spill) {
      this.managerTask('clean', async guard => {
        if (!await this.walk(this.manager, [spill.x, spill.y]) || !guard()) return;
        sfx.mop();
        if (!await this.work('청소 중', 2.2, guard)) return;
        this.spills = this.spills.filter(s => s !== spill);
        this.addClean(8);
        this.clearAlert('spill-' + spill.id);
        this.toast(spill.water ? '빗물을 닦았습니다. 청결 +8' : '국물을 깨끗이 닦았습니다. 청결 +8', 'good');
      });
      return 'ok';
    }
    if (this.fridgeOpen && ty === 1 && tx >= 1 && tx <= 6) {
      this.managerTask('fridge', async guard => {
        if (!await this.walk(this.manager, [3, 2]) || !guard()) return;
        if (!await this.work('냉장고 문 닫는 중', 1.2, guard)) return;
        this.fridgeOpen = false;
        this.clearAlert('fridge');
        sfx.good();
        this.toast('냉장고 문을 꼭 닫았어요.', 'good');
      });
      return 'ok';
    }
    if (ty === MH - 1 && (tx === 9 || tx === 10)) {
      this.managerTask('door', async guard => {
        if (!await this.walk(this.manager, [9, 10]) || !guard()) return;
        if (!await this.work('출입문 잠금장치 점검', 2.4, guard)) return;
        if (this.time < this.secCheckCd) { this.toast('방금 점검했어요. 이상 없음.'); return; }
        this.secCheckCd = this.time + 60;
        this.addSec(4, '출입문 점검');
      });
      return 'ok';
    }
    for (const [key, sh] of Object.entries(SHELVES)) {
      if (!sh.tiles.some(([x, y]) => x === tx && y === ty)) continue;
      this.managerTask('stock', async guard => {
        const spot = nearestAccess(sh.access, this.manager);
        if (!await this.walk(this.manager, spot) || !guard()) return;
        for (const pk of sh.products.filter(k => activeKeys(this.s).includes(k))) {
          const need = PRODUCTS[pk].cap - this.s.shelves[pk];
          const have = this.s.warehouse[pk];
          if (need <= 0) continue;
          if (have <= 0) { this.toast(`창고에 ${PRODUCTS[pk].name} 재고가 없어요.`, 'bad'); continue; }
          sfx.stock();
          if (!await this.work(`${PRODUCTS[pk].name} 진열 중`, 1.6, guard)) return;
          const n = Math.min(need, this.s.warehouse[pk]);
          this.s.warehouse[pk] -= n; this.s.shelves[pk] += n;
          this.clearAlert('out-' + pk);
          this.toast(`${PRODUCTS[pk].name} ${n}개 진열`, 'good');
        }
      });
      return 'ok';
    }
    if (tx >= 16 && tx <= 17 && ty >= 4 && ty <= 5) {
      if (!this.kiosk.broken) { this.toast('계산대는 정상 작동 중이에요.'); return 'ok'; }
      this.managerTask('kiosk', async guard => {
        if (!await this.walk(this.manager, [17, 6]) && !await this.walk(this.manager, [15, 5])) return;
        if (!guard()) return;
        if (!await this.work('계산대 재부팅', 3, guard)) return;
        this.fixKiosk('현장 재부팅으로 계산대가 복구됐어요.');
      });
      return 'ok';
    }
    if (tx === 13 && ty === 1) {
      this.managerTask('trash', async guard => {
        if (!await this.walk(this.manager, SPOTS.trash) || !guard()) return;
        sfx.mop();
        if (!await this.work('쓰레기통 비우는 중', 1.8, guard)) return;
        const was = this.trash;
        this.trash = 0;
        this.addClean(was >= 8 ? 10 : 4);
        this.clearAlert('trash');
        this.toast('쓰레기통을 비웠습니다.', 'good');
      });
      return 'ok';
    }
    if ((tx === 16 || tx === 17) && ty <= 2) { this.goBackroom(); return 'ok'; }
    if (walkable(tx, ty)) {
      this.managerTask('move', async () => { await this.walk(this.manager, [tx, ty]); });
      return 'ok';
    }
    return 'none';
  }

  fixKiosk(msg) {
    this.kiosk.broken = false; this.kiosk.reboot = 0;
    this.clearAlert('kiosk');
    this.toast(msg, 'good');
    sfx.good();
  }

  // ───────── 시야
  cctvOn() { return !(this.outage && !this.has('ups')); }
  canSee(ent) {
    if (this.mode === 'backroom') return this.cctvOn() && (this.has('cam2') || !BLIND(Math.round(ent.x), Math.round(ent.y)));
    const m = this.manager;
    return Math.hypot(ent.x - m.x, ent.y - m.y) <= this.visionRadius();
  }
  visionRadius() { return this.outage ? 3 : VISION; } // 정전엔 손전등 범위만

  // ───────── 업데이트
  update(dt) {
    if (this.ended) return;
    this.t += dt;
    const sdt = this.paused ? 0 : dt * this.speed;
    if (!sdt) return;

    if (!this.holdTime) this.time += sdt * MIN_PER_SEC;

    // 대기 풀기
    const ready = [];
    this.waiters = this.waiters.filter(w => {
      if (w.night !== this.id) return false;
      w.t -= sdt;
      if (w.t <= 0) { ready.push(w); return false; }
      return true;
    });
    ready.forEach(w => w.res());

    // 이동
    for (const c of this.customers) if (!c.frozen) moveEnt(c, sdt);
    if (this.cat && !this.cat.sleeping) moveEnt(this.cat, sdt);
    if (this.robot) this.updateRobot(sdt);
    if (this.mode === 'floor') moveEnt(this.manager, sdt, 4.2);
    // 작업 진행률 (머리 위 막대)
    if (this.manager.busy > 0) this.manager.busy = Math.max(0.001, this.manager.busy - sdt);

    // 비 오는 밤: 들어오는 손님이 젖은 발자국을 남긴다
    for (const c of this.customers) {
      if (c.wet > 0 && c.y < MH - 0.5) {
        const key = Math.round(c.x) + ',' + Math.round(c.y);
        if (key !== c.lastTile) { c.lastTile = key; c.wet--; this.decals.push({ x: c.x, y: c.y, t: 0, life: 30 }); }
      }
    }
    for (const d of this.decals) d.t += sdt;
    this.decals = this.decals.filter(d => d.t < d.life);
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter(f => f.t < 1.4);
    // 폭우: 번개
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.storm) {
      this.thunderAt -= sdt;
      if (this.thunderAt <= 0) { this.thunderAt = 18 + Math.random() * 30; this.flash = 1; setTimeout(() => sfx.thunder(), 250 + Math.random() * 600); }
    }
    for (const c of this.customers) {
      if (c.bubbleT > 0) { c.bubbleT -= sdt; if (c.bubbleT <= 0) c.bubble = null; }
      if (c.inQueue && (this.queue.indexOf(c) > 0 || this.kioskDown())) c.patience -= sdt;
    }
    this.customers = this.customers.filter(c => !c.gone);

    // 프롬프트 타이머
    for (const p of [...this.prompts]) {
      if (p.left !== null) {
        p.left -= sdt;
        if (p.left <= 0) { this.answer(p, 'timeout'); continue; }
      }
      if (p.auto !== null && p.id !== this.focusId) {
        // 보고 있지 않은 대사는 잠시 멈춤
      } else if (p.auto !== null) {
        p.auto -= dt; // 대사 자동 넘김은 실제 시간 기준
        if (p.auto <= 0) this.answer(p, 'next');
      }
    }

    if (this.holdTime) return;

    // 손님 생성
    this.spawnAcc += sdt * this.spawnRate();
    if (this.doorLocked) { this.spawnAcc = Math.min(this.spawnAcc, 1); this.addRep(-0.03 * sdt); }
    if (this.spawnAcc >= 1 && !this.doorLocked && this.time < NIGHT_MIN - 12 && this.customers.length < 9) {
      this.spawnAcc = 0;
      shopper(this);
    }

    // 예정된 사건
    for (const ev of this.schedule) {
      if (!ev.done && this.time >= ev.at) {
        ev.done = true;
        EVENTS.run(this, ev);
      }
    }

    // 계산대 원격 재부팅
    if (this.kiosk.broken && this.kiosk.reboot > 0) {
      this.kiosk.reboot -= sdt;
      if (this.kiosk.reboot <= 0) this.fixKiosk('원격 재부팅 완료! 계산대가 다시 작동해요.');
    }

    // 청결
    for (const s of this.spills) {
      this.addClean(-0.12 * sdt);
      for (const c of this.customers) {
        if (c.hidden || c.slipCd > this.t) continue;
        if (Math.round(c.x) === s.x && Math.round(c.y) === s.y && Math.random() < 0.3) {
          c.slipCd = this.t + 6;
          this.stats.slips++;
          sfx.slip();
          this.bubble(c, '!', 2);
          this.addRep(-3, '손님이 국물에 미끄러짐');
          this.alert('slip-' + s.id, '손님이 미끄러졌어요!', '!', { tile: [s.x, s.y] });
          setTimeout(() => this.clearAlert('slip-' + s.id), 6000);
        } else c.slipCd = this.t + 2;
      }
    }
    if (this.trash >= 10) {
      this.addClean(-0.06 * sdt);
      this.alert('trash', '쓰레기통이 가득 찼어요', '!', { tile: [13, 1] });
    }
    if (this.s.clean < 40) this.addRep(-0.05 * sdt);

    // 냉장고 문이 열려 있으면 음료가 상한다 (게임 15분마다 1개씩)
    if (this.fridgeOpen) {
      this.fridgeAcc += sdt * MIN_PER_SEC;
      if (this.fridgeAcc >= 15) { this.fridgeAcc = 0; this.spoil(['water', 'coffee'], '냉장고 문이 열려 음료가 미지근해졌어요'); }
    }
    // 정전(보조 전원 없음): 냉장 식품이 상한다
    if (this.outage && !this.has('ups')) {
      this.spoilAcc += sdt * MIN_PER_SEC;
      if (this.spoilAcc >= 12) { this.spoilAcc = 0; this.spoil(['onigiri', 'dosirak'], '정전으로 냉장 식품이 상했어요'); }
    }
    // 가게 고양이가 있으면 손님들이 좋아한다
    if (this.mascot) this.addRep(0.004 * sdt);

    // 음악 끄기 요청 시간
    if (this.musicOffUntil && this.time >= this.musicOffUntil) {
      this.musicOffUntil = 0;
      if (!isMusicOn()) { setMusic(true); this.toast('음악이 다시 켜졌어요.'); }
    }

    // 시간대 안내
    if (this.hour !== this.lastHour) {
      this.lastHour = this.hour;
      // 시간대별 음악 분위기: 붐빔 → 기묘함 → 새벽
      const mood = this.hour < 2 ? 'busy' : this.hour < 4 ? 'eerie' : 'dawn';
      if (mood !== this.mood) { this.mood = mood; setMood(mood); }
      if (this.hour === 2) this.toast('02시 — 손님은 줄었지만 이상한 요구가 많아지는 시간이에요.');
      if (this.hour === 4) this.toast('04시 — 마무리 시간. 정리와 청소를 챙기세요.');
    }

    if (this.time >= NIGHT_MIN) this.endNight();
  }

  spoil(keys, msg) {
    for (const k of keys) {
      if (this.s.shelves[k] > 0) { this.s.shelves[k]--; this.stats.spoiled += PRODUCTS[k].cost; }
    }
    this.toast(msg, 'bad');
  }

  updateRobot(sdt) {
    const r = this.robot;
    r.t = (r.t || 0) + sdt;
    if (r.work > 0) {
      r.work -= sdt;
      if (r.work <= 0 && r.target) {
        if (this.spills.includes(r.target)) {
          this.spills = this.spills.filter(s => s !== r.target);
          this.clearAlert('spill-' + r.target.id);
          this.addClean(6);
          this.toast('로봇 청소기가 국물을 닦았어요.', 'good');
        }
        r.target = null;
      }
      return;
    }
    if (r.target && !this.spills.includes(r.target)) r.target = null;
    if (!r.target && this.spills.length) {
      r.target = this.spills[0];
      const p = findPath(Math.round(r.x), Math.round(r.y), r.target.x, r.target.y);
      r.path = p || [];
      if (!r.path.length) { r.work = 4; sfx.mop(); }
      else r.arrive = () => { r.work = 4; sfx.mop(); };
    }
    if (!r.target && !r.path.length && Math.random() < 0.004) {
      // 한가할 땐 천천히 돌아다닌다
      const spots = [[15, 9], [10, 7], [4, 10], [8, 3], [14, 3]];
      const t = spots[Math.floor(Math.random() * spots.length)];
      r.path = findPath(Math.round(r.x), Math.round(r.y), t[0], t[1]) || [];
    }
    moveEnt(r, sdt);
  }

  spawnRate() {
    const h = this.time / 60;
    const base = h < 2 ? 1 / 5.4 : h < 4 ? 1 / 12 : 1 / 9.5; // 실제 초당 손님 수
    const repMul = 0.6 + this.s.rep / 100 * 0.8;
    return base * repMul * this.friendsBonus * this.weather.spawn * this.dayMod.spawn;
  }

  endNight() {
    if (this.ended) return;
    this.ended = true;
    // 남은 대화는 정리
    for (const p of this.prompts) p.res('timeout');
    this.prompts = [];
    this.waiters = [];
    this.hooks.onEnd && this.hooks.onEnd(this);
  }
}

function moveEnt(e, sdt, speedOverride) {
  if (!e.path || !e.path.length) return;
  const sp = (speedOverride || e.speed || 3) * sdt;
  let left = sp;
  while (left > 0 && e.path.length) {
    const [tx, ty] = e.path[0];
    const dx = tx - e.x, dy = ty - e.y;
    const d = Math.hypot(dx, dy);
    if (Math.abs(dx) > Math.abs(dy)) e.dir = dx > 0 ? 'right' : 'left'; else if (d > 0.01) e.dir = dy > 0 ? 'down' : 'up';
    if (d <= left) {
      e.x = tx; e.y = ty; left -= d; e.path.shift();
      e.walk += d;
    } else {
      e.x += dx / d * left; e.y += dy / d * left; e.walk += left; left = 0;
    }
  }
  if (!e.path.length && e.arrive) { const a = e.arrive; e.arrive = null; a(true); }
}

function nearestAccess(list, m) {
  let best = list[0], bd = 1e9;
  for (const a of list) {
    const p = findPath(Math.round(m.x), Math.round(m.y), a[0], a[1]);
    if (p && p.length < bd) { bd = p.length; best = a; }
  }
  return best;
}

export function shelfOf(key) {
  for (const [k, s] of Object.entries(SHELVES)) if (s.products.includes(key)) return k;
  return null;
}

// 받침에 따라 조사를 고른다 (을/를, 이/가, 은/는)
export function josa(word, pair) {
  const ch = word.charCodeAt(word.length - 1);
  const has = ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 !== 0;
  const [a, b] = pair.split('/');
  return word + (has ? a : b);
}

function describe(look) {
  const c = look.sprite.cloth;
  const col = { navy: '남색', olive: '올리브색', teal: '청록색', beige: '베이지색', plum: '자주색', hoodie: '초록', white: '흰', vest: '주황', raincoat: '노란', pajama: '하늘색', suit: '검은', purple: '보라색' }[c] || '';
  const top = look.spec.outfit === 'hoodie' ? '후드티' : look.spec.outfit === 'cardigan' ? '가디건' : '옷';
  return `${col} ${top} 손님`;
}

// 시간대별 수요
const DEMAND = [
  { onigiri: 3, dosirak: 2.4, ramen: 3, water: 1.4, coffee: 1.5, cable: 0.35 },
  { onigiri: 1.6, dosirak: 1, ramen: 2.6, water: 1.5, coffee: 2.1, cable: 0.6 },
  { onigiri: 2.6, dosirak: 1.4, ramen: 1, water: 2, coffee: 3, cable: 0.3 },
];
function pickWant(night, exclude = []) {
  const d = { ...DEMAND[Math.min(2, Math.floor(night.time / 120))], umbrella: 0.12 };
  for (const [k, m] of Object.entries(night.weather.demand)) d[k] = k === 'umbrella' ? m : (d[k] || 0) * m;
  const ks = activeKeys(night.s).filter(k => !exclude.includes(k));
  let sum = ks.reduce((a, k) => a + d[k], 0);
  let r = Math.random() * sum;
  for (const k of ks) { r -= d[k]; if (r <= 0) return k; }
  return ks[0];
}

// 평범한 손님의 행동
async function shopper(night) {
  const c = night.spawn();
  const wants = [pickWant(night)];
  if (Math.random() < 0.3) wants.push(pickWant(night, wants));
  await night.walk(c, SPOTS.door);
  for (const w of wants) {
    const spots = PRODUCT_SPOT[w];
    await night.walk(c, spots[Math.floor(Math.random() * spots.length)]);
    await night.wait(0.6 + Math.random() * 0.6);
    if (night.s.shelves[w] > 0) {
      night.take(w);
      c.carry.push(w);
    } else {
      night.bubble(c, '!', 2.2);
      night.stats.lostSales += PRODUCTS[w].price;
      night.addRep(-0.5);
      // 같은 분류 대체품을 고를 수도 있다
      const alt = activeKeys(night.s).find(k => k !== w && PRODUCTS[k].cat === PRODUCTS[w].cat && night.s.shelves[k] > 0);
      if (alt && Math.random() < 0.5) {
        const sp = PRODUCT_SPOT[alt][0];
        await night.walk(c, sp);
        await night.wait(0.5);
        if (night.s.shelves[alt] > 0) { night.take(alt); c.carry.push(alt); }
      }
    }
  }
  if (c.carry.length) {
    const ok = await night.queueAndPay(c);
    if (ok && c.carry.includes('ramen')) {
      await night.walk(c, SPOTS.hotwater);
      await night.wait(1.4);
    }
  }
  await night.leave(c);
}

export { shopper, VISION };
