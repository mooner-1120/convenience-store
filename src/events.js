// 손님 요청 + 돌발 상황 + 튜토리얼. 1차(첫날 밤)와 2차(이틀째부터) 일정을 만든다
import { PRODUCTS, PRODUCT_KEYS, SPOTS, PRODUCT_SPOT, activeKeys } from './store.js';
import { CHARACTERS, randomCustomer } from './portraits.js';
import { sfx, setMusic, isMusicOn } from './audio.js';
import { josa } from './game.js';
import { STORIES, storyScene, advance } from './stories.js';

export const SP = key => ({ key, name: CHARACTERS[key].name, spec: CHARACTERS[key].spec || CHARACTERS[key] });
const jitter = (a, r) => a + (Math.random() * 2 - 1) * r;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// 매장에 있거나 정전으로 CCTV가 꺼지면 확인이 막힌다
export const needCCTV = night => night.mode === 'floor' ? '매장에 나와 있어 CCTV를 볼 수 없어요' : !night.cctvOn() ? '정전으로 CCTV가 꺼져 있어요' : null;

export const EVENTS = {
  buildSchedule(night) {
    if (night.s.day >= 2) return buildLater(night);
    const first = night.s.day === 1;
    const list = [];
    if (first) list.push({ at: 0, type: 'tutorial' });
    list.push({ at: jitter(22, 4), type: 'raincoatVisit' });
    list.push({ at: jitter(48, 8), type: 'student' });
    list.push({ at: jitter(74, 8), type: 'spill' });
    list.push({ at: jitter(98, 8), type: 'unpaid' });
    list.push({ at: jitter(128, 8), type: 'pajama' });
    list.push({ at: jitter(162, 8), type: 'suit' });
    list.push({ at: jitter(192, 6), type: 'kiosk' });
    list.push({ at: jitter(222, 5), type: 'raincoatReturn' });
    list.push({ at: jitter(254, 8), type: 'doll' });
    list.push({ at: jitter(285, 10), type: Math.random() < 0.5 ? 'unpaid' : 'spill' });
    list.push({ at: jitter(318, 8), type: Math.random() < 0.5 ? 'spill' : 'kiosk' });
    if (!first) list.push({ at: jitter(150, 30), type: 'unpaid' });
    return list.sort((a, b) => a.at - b.at);
  },

  run(night, ev) {
    const fn = SCRIPTS[ev.type] || STORIES[ev.type];
    if (fn) fn(night, ev).catch(e => console.error(e));
  },
};

// 2일차부터: 14일 캠페인 단계(기획서 5.2) + 날씨·요일 + 보안에 따라 일정을 짠다
function buildLater(night) {
  const s = night.s, day = s.day, sec = s.security;
  const list = [];
  if (day === 4) list.push({ at: 0, type: 'tutorial2' });
  if (day === 12) list.push({ at: 0, type: 'tutorial3' });
  // 단골: 이야기가 남은 사람 중 최대 4명 (8~11일엔 5명)
  const regulars = shuffle(['raincoat', 'student', 'pajama', 'suit', 'doll', 'grandpa'])
    .map(k => ({ k, scene: storyScene(s, k) })).filter(r => r.scene);
  regulars.sort((a, b) => (b.k === 'grandpa') - (a.k === 'grandpa'));
  const pick = regulars.slice(0, day >= 8 && day <= 11 ? 5 : 4);
  const slots = shuffle([40, 90, 140, 190, 240, 290]);
  pick.forEach((r, i) => {
    const at = jitter(slots[i], 10);
    if (r.scene === 'raincoatVisit') {
      list.push({ at: Math.min(at, 120), type: 'raincoatVisit' });
      list.push({ at: Math.min(at, 120) + 110, type: 'raincoatReturn' });
    } else list.push({ at, type: r.scene });
  });
  // 돌발 상황
  let pool, count;
  if (day <= 3) { pool = ['spill', 'kiosk', 'fridge']; count = 2; }           // 1~3일: 기본
  else {
    pool = ['spill', 'kiosk', 'drunk', 'fridge', 'fakehq'];                    // 4일~: 보안·돌발 추가
    if ((s.story.cat || 0) < 3) pool.push('cat');
    if (sec < 65 || day >= 6) pool.push('rowdy');
    if (Math.random() < night.weather.outage && !night.storm) pool.push('outage');
    count = day <= 7 ? 3 : day <= 11 ? 4 : 4;
    if (day > 14) count = 5;
  }
  const chosen = shuffle(pool).slice(0, Math.min(pool.length, count));
  chosen.push('unpaid');
  if (sec < 50) chosen.push('unpaid');
  if (sec < 35) chosen.push(Math.random() < 0.5 ? 'rowdy' : 'unpaid');
  // 요일: 금·토는 취객, 토요일은 소란
  if (day >= 4 && night.dayMod.drunk && !chosen.includes('drunk')) chosen.push('drunk');
  if (day >= 4 && night.dayMod.rowdy && !chosen.includes('rowdy')) chosen.push('rowdy');
  const span = 300 / chosen.length;
  shuffle(chosen).forEach((type, i) => list.push({ at: jitter(25 + span * i + span / 2, span * 0.3), type }));
  // 폭우: 정전은 확실하고, 출입문으로 빗물이 샌다
  if (night.storm) {
    list.push({ at: jitter(day >= 12 ? 150 : 120, 30), type: 'outage' });
    list.push({ at: jitter(70, 15), type: 'leak' });
    list.push({ at: jitter(230, 15), type: 'leak' });
  }
  // 마지막 밤의 피날레
  if (day === 14) list.push({ at: 268, type: 'finale' });
  return list.sort((a, b) => a.at - b.at);
}

export function specialCustomer(night, key, extra = {}) {
  const ch = CHARACTERS[key];
  const c = night.spawn({ look: { spec: ch.spec, sprite: ch.sprite }, name: ch.name, key, desc: extra.desc || ch.name, special: key, speed: extra.speed });
  return c;
}

export async function buyAndLeave(night, c, key, n = 1, free = 0) {
  const got = night.take(key, n);
  if (got > 0) {
    for (let i = 0; i < got; i++) night.sell(c, key, 1, i < free);
  }
  await night.leave(c);
  return got;
}

const SCRIPTS = {
  async tutorial(night) {
    night.holdTime = true;
    const hq = SP('hq');
    const lines = [
      ['happy', '야간 관리자님, 첫 근무 환영해요! 본사 야간 지원팀 한 소장입니다.'],
      ['normal', '지금 계신 곳은 뒷방이에요. 가운데 화면이 매장 CCTV, 손님 응대는 이 대화창과 스피커로 해요.'],
      ['normal', '진열대 숫자가 줄어들면 [매장 나가기]를 누르고 진열대를 클릭해 채우세요. 창고 재고에서 꺼내 와요.'],
      ['sad', '단, 매장에 나가 있는 동안엔 CCTV를 못 봐요. 주변만 보이니까, 볼일이 끝나면 직원 문(오른쪽 위)으로 돌아오세요.'],
      ['normal', '손님 요청엔 제한 시간이 있어요. 여러 개가 겹치면 오른쪽 알림을 눌러 먼저 응대할 걸 고르세요.'],
      ['smug', '그리고… 겉모습만 보고 판단하지 마세요. 판매 기록이랑 CCTV가 단서예요. 그럼 아침 6시까지 부탁해요!'],
    ];
    for (let i = 0; i < lines.length; i++) {
      const r = await night.prompt({ speaker: hq, expr: lines[i][0], text: lines[i][1], kind: 'say', choices: [{ id: 'next', label: '▶ 다음' }, ...(i === 0 ? [{ id: 'skip', label: '설명 건너뛰기' }] : [])] });
      if (r === 'skip' || r === 'timeout') break;
    }
    night.holdTime = false;
  },

  // ── 우비 손님: 첫 방문 (기록을 남긴다)
  async raincoatVisit(night) {
    const c = specialCustomer(night, 'raincoat', { desc: '노란 우비 손님' });
    const opts = ['onigiri', 'coffee', 'water', 'dosirak', 'ramen'].filter(k => night.s.shelves[k] > 0);
    await night.walk(c, SPOTS.door);
    if (!opts.length) { night.bubble(c, '…'); await night.leave(c); return; }
    const item = opts[Math.floor(Math.random() * opts.length)];
    c.memo = item;
    await night.walk(c, PRODUCT_SPOT[item][0]);
    await night.wait(1.2);
    if (night.take(item) > 0) {
      c.carry.push(item);
      night.bubble(c, '♪', 2);
      const ok = await night.queueAndPay(c);
      if (ok) { night.s.flags.raincoatItem = item; night.s.flags.raincoatLast = item; } // 오늘 밤 기록
    }
    await night.leave(c);
  },

  async raincoatReturn(night) {
    const item = night.s.flags.raincoatItem;
    if (!item) return; // 첫 방문에 아무것도 못 샀다면 다시 오지 않는다
    night.s.flags.raincoatItem = null;
    const c = specialCustomer(night, 'raincoat', { desc: '노란 우비 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    let checked = false;
    while (true) {
      const r = await night.ask(sp, 'normal', '…아까 제가 산 것과 똑같은 걸 하나 더 주세요. (무엇을 샀는지는 말하지 않는다)', [
        { id: 'pick', label: '기억대로 골라 드린다', kind: 'yes' },
        ...(checked ? [] : [{ id: 'check', label: '판매 기록을 확인한다', kind: 'check', need: needCCTV }]),
        { id: 'askwhat', label: '무엇이었는지 여쭤본다', kind: 'alt' },
        { id: 'no', label: '정중히 거절한다', kind: 'no' },
      ], 24);
      if (r === 'check') {
        checked = true;
        await night.wait(1.5);
        const rec = night.log.filter(l => l.who === '노란 우비 손님').pop();
        await night.say({ ...sp, name: '판매 기록' }, 'normal', rec ? `[${rec.time}] 노란 우비 손님 — ${PRODUCTS[rec.item].name} ${rec.n}개 결제` : '기록이 지워져 있다…', 8);
        continue;
      }
      if (r === 'pick') {
        const pick = await night.ask(sp, 'normal', '(어떤 상품을 건넬까?)', activeKeys(night.s).map(k => ({ id: k, label: `${PRODUCTS[k].name} (진열 ${night.s.shelves[k]})` })), 18);
        if (pick === item) {
          if (night.s.shelves[item] <= 0) {
            await night.say(sp, 'sad', '맞아요, 그거예요. …근데 다 떨어졌네요.');
            night.addRep(-1, '찾는 상품 품절');
            await night.leave(c); return;
          }
          await night.say(sp, 'happy', '맞아요, 이거였어요. …밖에서 비 맞으며 기다리는 동생 몫이에요. 고마워요.');
          night.addRep(4, '우비 손님의 부탁을 기억함');
          advance(night, 'raincoat', 1);
          night.stats.notes.push('우비 손님: 동생 몫까지 같은 걸 사 갔다.');
          await buyAndLeave(night, c, item);
          return;
        }
        if (pick === 'timeout') { night.addRep(-2, '응대 지연'); await night.leave(c); return; }
        await night.say(sp, 'sad', '…이게 아닌데. 됐어요.');
        night.addRep(-2, '엉뚱한 상품');
        await night.leave(c); return;
      }
      if (r === 'askwhat') {
        await night.say(sp, 'sad', '…기억이 안 나서 여쭤본 건데요.');
        night.addRep(-1);
        continue;
      }
      if (r === 'timeout') night.addRep(-2, '응대 지연');
      else night.addRep(-2, '요청 거절');
      await night.leave(c);
      return;
    }
  },

  // ── 급한 대학생: 휴대폰 충전
  async student(night) {
    const c = specialCustomer(night, 'student', { desc: '초록 후드티 대학생', speed: 4 });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'surprised', '저기요! 휴대폰 배터리가 1%라서요… 충전 좀 하게 해 주실 수 있어요? 택시를 불러야 하거든요!', [
      { id: 'yes', label: '계산대 옆 충전기를 빌려준다', kind: 'yes' },
      { id: 'sell', label: '충전 케이블 구매를 권한다 (9,000원)', kind: 'alt' },
      { id: 'no', label: '충전은 어렵다고 거절한다', kind: 'no' },
    ], 20);
    if (r === 'yes') {
      await night.say(sp, 'happy', '와, 진짜 감사합니다! 금방 충전하고 갈게요!');
      night.bubble(c, '♪', 8);
      await night.wait(9);
      await night.say(sp, 'happy', '살았다…! 다음에 친구들이랑 꼭 다시 올게요!');
      night.addRep(5, '대학생을 도와줌');
      night.s.flags.friends = true;
      advance(night, 'student', 1);
      night.stats.notes.push('대학생: 다음 날 친구들을 데려오겠다고 했다.');
      await buyAndLeave(night, c, 'water');
    } else if (r === 'sell') {
      if (night.s.shelves.cable > 0) {
        await night.say(sp, 'sad', '윽… 비싸지만 어쩔 수 없죠. 하나 주세요.');
        night.addRep(1);
        await buyAndLeave(night, c, 'cable');
      } else {
        await night.say(sp, 'angry', '케이블도 다 떨어졌는데요?!');
        night.addRep(-3, '권한 상품이 품절');
        await night.leave(c);
      }
    } else {
      await night.say(sp, 'sad', r === 'timeout' ? '…다른 데 가 볼게요.' : '아… 네. 알겠어요.');
      night.addRep(r === 'timeout' ? -2 : -3, r === 'timeout' ? '응대 지연' : '요청 거절');
      await night.leave(c);
    }
  },

  // ── 잠옷 손님: 37도 삼각김밥
  async pajama(night) {
    const c = specialCustomer(night, 'pajama', { desc: '잠옷 입은 손님', speed: 2.2 });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'sleepy', '(하품) 삼각김밥… 딱 37도로 데워 주세요. 36도도 38도도 말고요. 체온이랑 똑같아야 잠이 오거든요.', [
      { id: 'yes', label: '전자레인지 앞에서 신호를 준다', kind: 'yes' },
      { id: 'alt', label: '"20초면 대충 맞아요"라고 안내한다', kind: 'alt' },
      { id: 'no', label: '온도까지는 맞출 수 없다고 한다', kind: 'no' },
    ], 22);
    if (r === 'yes' || r === 'alt') {
      if (night.s.shelves.onigiri <= 0) {
        await night.say(sp, 'sad', '…삼각김밥이 하나도 없네. 흐암.');
        night.addRep(-2, '삼각김밥 품절');
        await night.leave(c); return;
      }
      night.take('onigiri');
      c.carry.push('onigiri');
      await night.walk(c, SPOTS.hotwater);
      if (r === 'alt') {
        await night.say(sp, 'sleepy', '대충은 싫은데… 뭐, 알겠어요.');
        night.queue.includes(c) || await night.queueAndPay(c);
        await night.leave(c);
        return;
      }
      const temp = await night.prompt({ speaker: sp, expr: 'sleepy', kind: 'microwave', text: '전자레인지가 돌아간다. 37도가 되는 순간 [멈춤]!', choices: [{ id: 'stop', label: '■ 멈춤!' }], time: 14 });
      const t = typeof temp === 'number' ? temp : 80;
      const d = Math.abs(t - 37);
      if (d <= 0.6) {
        await night.say(sp, 'happy', `${t.toFixed(1)}도…! 완벽해요. 내일도 올게요. 꼭.`);
        night.addRep(6, '완벽한 37도');
        night.s.flags.regularPajama = true;
        advance(night, 'pajama', 1);
        night.stats.notes.push(`잠옷 손님: ${t.toFixed(1)}도 삼각김밥에 감동해 단골이 되었다.`);
      } else if (d <= 3) {
        await night.say(sp, 'normal', `${t.toFixed(1)}도… 음, 나쁘지 않네요.`);
        night.addRep(2);
        advance(night, 'pajama', 1);
      } else {
        await night.say(sp, t > 37 ? 'surprised' : 'sad', t > 37 ? `앗 뜨거! ${t.toFixed(1)}도잖아요!` : `${t.toFixed(1)}도… 차가워요.`);
        night.addRep(-2, '온도 실패');
      }
      await night.queueAndPay(c);
      await night.leave(c);
    } else {
      await night.say(sp, 'sleepy', '흐암… 그럼 그냥 갈래요.');
      night.addRep(-2, r === 'timeout' ? '응대 지연' : '요청 거절');
      await night.leave(c);
    }
  },

  // ── 정장 손님: 10분만 음악을 꺼 주세요
  async suit(night) {
    const c = specialCustomer(night, 'suit', { desc: '정장 입은 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'normal', '실례합니다. 지금부터 10분만 음악을 꺼 주실 수 있을까요? 아주 중요한 전화를 기다리고 있어서요.', [
      { id: 'yes', label: '음악을 끈다', kind: 'yes' },
      { id: 'alt', label: '볼륨만 줄여 드린다', kind: 'alt' },
      { id: 'no', label: '다른 손님도 있어 어렵다고 한다', kind: 'no' },
    ], 20);
    if (r === 'yes') {
      setMusic(false);
      night.musicOffUntil = night.time + 10;
      await night.say(sp, 'normal', '감사합니다. (휴대폰을 쥐고 창가에 선다)');
      await night.walk(c, [8, 10]);
      await night.wait(5);
      // 조용해진 매장에 대한 다른 손님 반응
      const other = night.customers.find(x => !x.special && !x.gone);
      if (other) {
        if (Math.random() < 0.5) { night.bubble(other, '♥', 3); night.toast('다른 손님: "조용하니까 좋네요."'); night.addRep(1); }
        else { night.bubble(other, '?', 3); night.toast('다른 손님: "왜 이렇게 조용해… 좀 으스스한데."'); night.addRep(-1); }
      }
      await night.wait(6);
      night.bubble(c, '!', 2);
      await night.walk(c, SPOTS.talk);
      await night.say(sp, 'happy', '(전화를 끊고) …합격했답니다! 정말 고맙습니다. 이건 제 기분이에요.');
      night.addRep(5, '정장 손님의 중요한 전화');
      advance(night, 'suit', 1);
      night.stats.notes.push('정장 손님: 조용한 가게에서 합격 전화를 받았다.');
      if (!isMusicOn()) { setMusic(true); night.musicOffUntil = 0; }
      await buyAndLeave(night, c, 'coffee', 2);
    } else if (r === 'alt') {
      if (Math.random() < 0.5) {
        await night.say(sp, 'normal', '음… 그 정도면 괜찮겠네요. 감사합니다.');
        night.addRep(1);
        await night.wait(6);
        await buyAndLeave(night, c, 'coffee');
      } else {
        await night.say(sp, 'sad', '그래도 들려서요… 밖에서 받겠습니다.');
        night.addRep(-1);
        await night.leave(c);
      }
    } else {
      await night.say(sp, 'sad', '…알겠습니다.');
      night.addRep(-2, r === 'timeout' ? '응대 지연' : '요청 거절');
      await night.leave(c);
    }
  },

  // ── 인형을 든 손님
  async doll(night) {
    const c = specialCustomer(night, 'doll', { desc: '인형을 든 손님' });
    const sp = c.speaker;
    await night.walk(c, PRODUCT_SPOT.coffee[0]);
    await night.wait(1);
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'happy', '이 친구 몫까지 계산할게요. 캔커피 두 개요! …얘도 밤샘이 처음이라 졸리대요.', [
      { id: 'both', label: '"두 분 모두 좋은 밤 되세요!"', kind: 'yes' },
      { id: 'free', label: '"친구분 몫은 서비스로 드릴게요"', kind: 'alt' },
      { id: 'one', label: '"인형은 계산 안 하셔도 돼요"', kind: 'no' },
    ], 18);
    const stock = night.s.shelves.coffee;
    if (r === 'both') {
      await night.say(sp, 'happy', stock >= 2 ? '들었지? 우리 둘 다 좋은 밤이래!' : '…어, 한 캔밖에 없네. 나눠 마시자.');
      night.addRep(stock >= 2 ? 4 : 2, '인형 손님 응대');
      advance(night, 'doll', 1);
      night.stats.notes.push('인형 손님: 토끼 인형과 함께 커피를 샀다.');
      await buyAndLeave(night, c, 'coffee', 2);
    } else if (r === 'free') {
      await night.say(sp, 'happy', '토끼가 고맙대요! 나중에 꼭 다시 올게요.');
      night.addRep(6, '인형 손님 감동');
      advance(night, 'doll', 1);
      night.stats.notes.push('인형 손님: 토끼 몫 커피를 서비스로 받았다.');
      await buyAndLeave(night, c, 'coffee', 2, 1);
    } else {
      await night.say(sp, 'sad', '…이 친구도 손님인데.');
      night.addRep(r === 'timeout' ? -1 : -2, '인형 손님이 서운해함');
      await buyAndLeave(night, c, 'coffee', 1);
    }
  },

  // ── 돌발: 컵라면 국물을 쏟음
  async spill(night) {
    const c = night.spawn();
    const sp = c.speaker;
    await night.walk(c, SPOTS.door);
    await night.walk(c, PRODUCT_SPOT.ramen[0]);
    await night.wait(0.8);
    if (night.take('ramen') > 0) {
      c.carry.push('ramen');
      await night.queueAndPay(c);
    }
    await night.walk(c, SPOTS.hotwater);
    await night.wait(1.2);
    const spots = [[11, 3], [12, 3], [10, 2], [10, 3], [12, 2]];
    const [x, y] = spots[Math.floor(Math.random() * spots.length)];
    await night.walk(c, [x, y]);
    const s = { id: Math.random().toString(36).slice(2), x, y };
    night.spills.push(s);
    night.addClean(-6);
    sfx.slip();
    night.bubble(c, '!', 3);
    if (night.canSee(c)) {
      night.alert('spill-' + s.id, '컵라면 국물이 쏟아졌어요', '!', { tile: [x, y] });
      const r = await night.ask(sp, 'surprised', '앗…! 죄송해요, 국물을 쏟았어요…!', [
        { id: 'ok', label: '"괜찮아요, 제가 치울게요"', kind: 'yes' },
        { id: 'help', label: '"휴지로 같이 닦아 주실래요?"', kind: 'alt' },
        { id: 'scold', label: '"조심 좀 해 주세요"', kind: 'no' },
      ], 14);
      if (r === 'ok') { await night.say(sp, 'happy', '정말 죄송하고 감사합니다…'); night.addRep(1); }
      else if (r === 'help') {
        await night.say(sp, 'normal', '네, 네! 제가 닦을게요.');
        await night.wait(3);
        if (Math.random() < 0.5) {
          night.spills = night.spills.filter(q => q !== s);
          night.clearAlert('spill-' + s.id);
          night.addClean(4);
          night.toast('손님이 국물을 거의 다 닦았어요.', 'good');
        } else night.toast('손님이 닦았지만 아직 흔적이 남았어요.');
      } else if (r === 'scold') { await night.say(sp, 'sad', '…죄송합니다.'); night.addRep(-2, '손님을 나무람'); }
      else night.addRep(-1);
    } else {
      // 보지 못했다면 나중에 발견
      const watch = setInterval(() => {
        if (night.ended) return clearInterval(watch);
        if (!night.spills.includes(s)) return clearInterval(watch);
        if (night.mode === 'backroom' || Math.hypot(night.manager.x - x, night.manager.y - y) < night.visionRadius()) {
          night.alert('spill-' + s.id, '바닥에 국물이 쏟아져 있어요', '!', { tile: [x, y] });
          clearInterval(watch);
        }
      }, 300);
    }
    await night.leave(c);
  },

  // ── 돌발: 계산하지 않고 나가려 함
  async unpaid(night) {
    const c = night.spawn();
    const sp = c.speaker;
    // 보안이 낮을수록 고의일 확률이 높다. 도난 감지기는 도둑을 줄인다
    const thiefP = Math.max(0.12, Math.min(0.7, 0.3 + (70 - night.s.security) / 120 - (night.has('sensor') ? 0.12 : 0)));
    const truth = Math.random() < thiefP ? 'thief' : 'mistake';
    await night.walk(c, SPOTS.door);
    const pool = ['dosirak', 'coffee', 'cable', 'onigiri', 'ramen', 'umbrella'].filter(k => activeKeys(night.s).includes(k) && night.s.shelves[k] > 0);
    if (!pool.length) { await night.leave(c); return; }
    const item = pool[Math.floor(Math.random() * Math.min(3, pool.length))];
    await night.walk(c, PRODUCT_SPOT[item][0]);
    await night.wait(1.4);
    night.take(item);
    c.carry.push(item);
    c.unpaid = true;
    if (truth === 'thief') night.bubble(c, '…', 2);
    // 출입문 쪽으로 걸어간다. 안내 방송 효과가 있으면 스스로 계산하러 갈 수 있다
    if (night.time < night.announceUntil && Math.random() < 0.6) {
      night.toast('"계산 잊지 마세요" 방송을 들은 손님이 계산대로 향합니다.', 'good');
      await night.queueAndPay(c);
      await night.leave(c);
      return;
    }
    await night.walk(c, [9, 9]);
    const price = PRODUCTS[item].price;
    const sensor = night.has('sensor');
    if (!night.canSee(c) && !sensor) {
      await night.leave(c);
      night.stats.missed++;
      night.stats.stolen += price;
      night.addSec(-3);
      night.stats.notes.push(`보지 못한 사이 ${PRODUCTS[item].name} 1개가 계산되지 않고 나갔다.`);
      return;
    }
    if (sensor) { sfx.siren(); night.alert('sensor-' + c.id, '도난 감지기 경보!', '!', { tile: [9, 10] }); }
    c.frozen = true;
    night.bubble(c, '?', 30);
    let info = false;
    while (true) {
      const r = await night.ask(sp, 'normal', sensor
        ? `(삐삐삐! 도난 감지기가 울린다. ${josa(c.desc, '이/가')} ${josa(PRODUCTS[item].name, '을/를')} 든 채 출입문 앞에 멈춰 섰다…)`
        : `(${josa(c.desc, '이/가')} ${josa(PRODUCTS[item].name, '을/를')} 든 채 계산대를 지나 출입문 쪽으로 간다…)`, [
        ...(info ? [] : [{ id: 'check', label: 'CCTV를 돌려 본다', kind: 'check', need: needCCTV }]),
        { id: 'announce', label: '"혹시 계산을 잊으셨나요?" 안내 방송', kind: 'yes' },
        { id: 'report', label: '도난으로 신고한다', kind: 'report' },
        { id: 'ignore', label: '그냥 둔다', kind: 'no' },
      ], sensor ? 18 : 15, { title: sensor ? '도난 감지기 경보' : '미결제 의심' });
      night.clearAlert('sensor-' + c.id);
      if (r === 'check') {
        info = true;
        await night.wait(1.5);
        await night.say({ ...sp, name: 'CCTV 다시보기' }, 'normal', truth === 'mistake'
          ? '휴대폰 통화를 하며 두리번거린다. 손에 든 상품은 신경 쓰지 않는 듯하다.'
          : '계산대 쪽 카메라를 힐끔 보더니, 상품을 외투 안쪽으로 밀어 넣었다.', 8);
        continue;
      }
      c.frozen = false;
      c.bubble = null;
      if (r === 'announce') {
        if (truth === 'mistake') {
          await night.say(sp, 'surprised', '앗! 죄송해요, 통화하느라 깜빡했어요!');
          night.addRep(2, '정중한 안내');
          await night.queueAndPay(c);
        } else if (Math.random() < (sensor ? 0.8 : 0.55)) {
          await night.say(sp, 'sad', '…아, 네. 계산할게요.');
          await night.queueAndPay(c);
        } else {
          night.bubble(c, '!', 2);
          c.speed = 5;
          night.toast('손님이 그대로 뛰어나갔습니다…', 'bad');
          night.stats.stolen += price;
          night.addSec(-2);
        }
      } else if (r === 'report') {
        sfx.siren();
        if (truth === 'thief') {
          await night.say(sp, 'angry', '…쳇.');
          c.frozen = true;
          const ok = await night.police(sensor ? 0.8 : 0.55);
          c.frozen = false;
          if (ok) {
            night.toast('경찰이 도착해 상품을 회수했습니다.', 'good');
            night.s.shelves[item] = Math.min(PRODUCTS[item].cap, night.s.shelves[item] + 1);
            c.carry = [];
            night.addRep(1);
            night.addSec(3, '도난 대응');
            night.stats.notes.push('도난을 신고해 상품을 되찾았다.');
          } else {
            night.toast('경찰이 도착하기 전에 달아났습니다…', 'bad');
            c.speed = 5;
            night.stats.stolen += price;
            if (!night.has('alarm')) night.stats.notes.push('전화 신고가 늦어 도둑을 놓쳤다. (비상벨이 있었다면…)');
          }
        } else {
          await night.say(sp, 'angry', '네? 저 지금 계산하려던 건데요?! 도둑 취급이라니…');
          night.addRep(-12, '억울한 의심');
          night.stats.notes.push('실수한 손님을 도둑으로 신고해 큰 항의를 받았다.');
          await night.queueAndPay(c);
        }
      } else {
        if (r === 'timeout') night.toast('손님이 그대로 나갔습니다.');
        night.stats.stolen += price;
        night.addSec(-3);
      }
      await night.leave(c);
      return;
    }
  },

  // ── 돌발: 결제기 오류
  async kiosk(night) {
    night.kiosk.broken = true;
    sfx.error();
    night.alert('kiosk', '무인 계산대 오류!', '!', { tile: [16, 4] });
    const sp = SP('kiosk');
    const r = await night.ask(sp, 'error', '오류 코드 E-37: 결제 모듈이 응답하지 않습니다. 대기 중인 손님이 있습니다.', [
      { id: 'reboot', label: '원격 재부팅 (약 12초)', kind: 'yes', need: n => n.mode === 'floor' ? '원격 조작은 뒷방에서만 할 수 있어요 (매장에선 계산대 클릭)' : null },
      { id: 'manual', label: '대기 손님만 원격 결제 승인', kind: 'alt', need: n => n.mode === 'floor' ? '원격 조작은 뒷방에서만 할 수 있어요' : null },
      { id: 'later', label: '나중에 처리한다', kind: 'no' },
    ], 16);
    if (!night.kiosk.broken) return;
    if (r === 'reboot') {
      night.kiosk.reboot = 12;
      night.toast('원격 재부팅을 시작했어요… (12초)');
    } else if (r === 'manual') {
      const waiting = [...night.queue];
      for (const c of waiting) {
        for (const k of c.carry) night.sell(c, k);
        c.carry = [];
        c.paidRemote = true;
        night.stats.served++;
      }
      // 결제를 끝낸 손님은 줄에서 빠진다 (각자의 흐름이 알아서 나간다)
      night.queue = night.queue.filter(c => !waiting.includes(c));
      for (const c of waiting) { c.inQueue = false; night.bubble(c, '$', 1.5); }
      night.toast(`${waiting.length}명 원격 결제 완료. 계산대는 아직 고장 상태예요.`);
    }
  },

  // ───────── 2차: 둘째 날 안내
  async tutorial2(night) {
    night.holdTime = true;
    const hq = SP('hq');
    const lines = [
      ['happy', '벌써 4일차네요! 오늘부터 본사가 보안 장비 구매를 허가했어요. 위쪽 [보안] 막대도 챙겨 주세요.'],
      ['normal', '보안이 낮으면 도난과 소란이 늘어요. 매장 아래쪽 출입문을 직접 점검하거나, 영업 준비 화면의 [장비] 탭에서 장비를 사면 올라가요.'],
      ['sad', '정전, 취객, 본사 사칭… 별일이 다 생길 거예요. 직접 맞서지 말고 스피커·출입문 잠금·신고를 쓰세요.'],
      ['smug', '그리고 단골손님들 이야기가 이어질 거예요. 지난밤 일을 기억해 두면 좋은 일이 있을지도? 진행은 아침마다 자동 저장돼요.'],
    ];
    for (let i = 0; i < lines.length; i++) {
      const r = await night.prompt({ speaker: hq, expr: lines[i][0], text: lines[i][1], kind: 'say', choices: [{ id: 'next', label: '▶ 다음' }, ...(i === 0 ? [{ id: 'skip', label: '설명 건너뛰기' }] : [])] });
      if (r === 'skip' || r === 'timeout') break;
    }
    night.holdTime = false;
  },

  // ───────── 3차: 폭우 경보 (12일차)
  async tutorial3(night) {
    const hq = SP('hq');
    await night.say(hq, 'sad', '관리자님, 오늘부터 사흘간 폭우 경보예요. 정전은 거의 확실하고, 출입문 틈으로 빗물도 샐 거예요.', 9);
    await night.say(hq, 'normal', `보조 전원이 ${night.has('ups') ? '있으니 CCTV는 버틸 거예요.' : '없으니 정전 땐 뒷방 차단기를 바로 올려야 해요.'} 이 고비만 넘기면 2주 근무 끝이에요. 힘내요!`, 9);
  },

  // ───────── 3차: 폭우로 출입문에 빗물이 샌다
  async leak(night) {
    const tiles = [[9, 10], [10, 10], [8, 10], [11, 10], [10, 9]];
    night.toast('출입문 틈으로 빗물이 새어 들어와요!', 'bad');
    for (let i = 0; i < 3 && !night.ended; i++) {
      const [x, y] = tiles[Math.floor(Math.random() * tiles.length)];
      if (!night.spills.some(sp => sp.x === x && sp.y === y)) {
        const sp = { id: Math.random().toString(36).slice(2), x, y, water: true };
        night.spills.push(sp);
        night.addClean(-3);
        night.alert('spill-' + sp.id, '출입문 앞이 빗물로 젖었어요', '!', { tile: [x, y] });
      }
      await night.wait(12 + Math.random() * 8);
    }
  },

  // ───────── 3차: 14일차 마지막 밤 — 이야기를 끝낸 단골들이 폭우를 피해 모인다
  async finale(night) {
    const st = night.s.story;
    const lines = {
      pajama: ['happy', '퇴근길에 비가 너무 와서요. 오늘은 37도 말고… 여기 잠깐 있다 가도 되죠?'],
      suit: ['smug', '팀 회식 끝나고 왔어요. 이 동네에서 제일 밝은 곳이 여기라서요.'],
      student: ['happy', '사장님! 우산 없어서 뛰어왔어요. 친구들한테도 여기서 비 피하라고 했어요!'],
      raincoat: ['happy', '…동생이 여기 그림 보러 가자고 해서요. 오늘은 우비 두 벌이에요.'],
      doll: ['happy', '할머니가 이거 갖다주래요. 밤마다 불 켜 줘서 고맙다고요. (따뜻한 보리차 보온병)'],
      grandpa: ['happy', '허허, 비가 이렇게 오는데 젊은이 혼자 있을까 봐 와 봤네.'],
    };
    const done = Object.keys(lines).filter(k => (st[k] || 0) >= (k === 'grandpa' ? 4 : 3));
    const hq = SP('hq');
    if (!done.length) {
      await night.say(hq, 'normal', '마지막 밤까지 수고 많았어요. 날이 밝으면 2주 정산이에요. 조금만 더 버텨요!', 8);
      return;
    }
    night.toast('폭우를 피해 단골손님들이 하나둘 가게로 들어와요…', 'good');
    const spots = [[6, 10], [7, 10], [12, 10], [13, 10], [5, 9], [14, 9]];
    const people = [];
    for (let i = 0; i < done.length; i++) {
      const k = done[i];
      const c = specialCustomer(night, k, { desc: CHARACTERS[k].name });
      people.push(c);
      await night.walk(c, SPOTS.door);
      night.walk(c, spots[i % spots.length]);
      await night.say(c.speaker, lines[k][0], lines[k][1], 7);
      night.addRep(2);
      night.bubble(c, '♥', 4);
    }
    if (night.mascot) { sfx.meow(); night.toast('가게 고양이가 단골들 발치에서 몸을 말았어요.'); }
    await night.say(hq, 'happy', done.length >= 4
      ? '관리자님, CCTV 보고 있어요. …이 가게, 이제 진짜 동네의 등대네요.'
      : '단골손님들이 와 줬네요. 2주 동안 잘 지켜 줬어요.', 8);
    night.stats.notes.push(`마지막 밤, 폭우 속에서 단골 ${done.length}명이 가게에 모였다.`);
    await night.wait(30);
    for (const c of people) night.leave(c);
  },

  // ───────── 2차 돌발: 취객이 잠듦
  async drunk(night) {
    const ch = CHARACTERS.drunk;
    const c = night.spawn({ look: { spec: ch.spec, sprite: ch.sprite }, name: ch.name, key: 'drunk', desc: '술 취한 손님', special: 'drunk', speed: 1.6 });
    const sp = c.speaker;
    const truth = Math.random() < 0.6 ? 'dozing' : 'unresponsive';
    await night.walk(c, SPOTS.door);
    await night.walk(c, [7, 10]);
    c.lying = true;
    night.bubble(c, 'z', 999);
    await waitUntilSeen(night, c, 40);
    night.alert('drunk', '손님이 창가에 쓰러져 있어요', '!', { tile: [7, 10] });
    let tried = false, info = false;
    while (true) {
      const r = await night.ask(sp, 'sleepy', '(창가에 기대 쓰러진 손님이 꼼짝하지 않는다. 술 냄새가 난다…)', [
        ...(tried ? [] : [{ id: 'wake', label: '스피커로 말을 걸어 깨운다', kind: 'yes' }]),
        ...(info ? [] : [{ id: 'check', label: 'CCTV로 숨을 쉬는지 확인한다', kind: 'check', need: needCCTV }]),
        { id: 'call', label: '119에 신고한다', kind: 'report' },
        { id: 'ignore', label: '자게 둔다', kind: 'no' },
      ], 20, { title: '쓰러진 손님' });
      if (r === 'check') {
        info = true;
        await night.wait(1.5);
        await night.say({ ...sp, name: 'CCTV 확인' }, 'sleepy', truth === 'dozing' ? '가슴이 규칙적으로 오르내린다. 코를 고는 것 같다.' : '숨이 얕고 불규칙하다. 얼굴이 창백하다…', 8);
        continue;
      }
      if (r === 'wake') {
        tried = true;
        await night.wait(1.5);
        if (truth === 'dozing') {
          c.lying = false; c.bubble = null;
          night.clearAlert('drunk');
          await night.say(sp, 'sleepy', '으, 으응…? 아, 편의점이구나. 죄송합니다… 물 하나만 살게요.');
          night.addRep(2, '취객을 무사히 깨움');
          await buyAndLeave(night, c, 'water');
          return;
        }
        await night.say({ ...sp, name: '스피커' }, 'sleepy', '(…아무 반응이 없다.)', 5);
        continue;
      }
      night.clearAlert('drunk');
      if (r === 'call') {
        sfx.siren();
        await night.wait(night.has('alarm') ? 3 : 7);
        if (truth === 'unresponsive') {
          night.toast('구급대원이 손님을 병원으로 옮겼습니다.', 'good');
          night.addRep(5, '위급한 손님을 도움');
          night.stats.notes.push('쓰러진 손님을 119에 신고해 병원으로 옮겼다.');
        } else {
          night.toast('구급대원이 깨우자 손님이 멋쩍게 일어났습니다.');
          night.addRep(tried ? 1 : 0);
        }
      } else if (truth === 'unresponsive') {
        night.addRep(-8, '쓰러진 손님 방치');
        night.addSec(-4);
        night.stats.notes.push('쓰러진 손님을 방치했다. 다른 손님이 대신 119를 불렀다.');
        await night.wait(15);
      } else {
        night.addRep(-1);
        await night.wait(20);
      }
      c.lying = false; c.bubble = null;
      await night.leave(c);
      return;
    }
  },

  // ───────── 2차 돌발: 정전
  async outage(night) {
    night.outage = true;
    sfx.error();
    setMusic(false);
    const ups = night.has('ups');
    night.alert('outage', '정전! 매장 전기가 나갔어요', '!');
    if (ups) night.toast('보조 전원으로 전환! CCTV와 냉장고는 유지돼요.', 'good');
    const sp = SP('power');
    const r = await night.ask(sp, 'error', ups
      ? '주 전원 차단. 보조 전원으로 CCTV·냉장고를 유지하고 있습니다. 무인 계산대는 정지했습니다.'
      : '주 전원 차단. CCTV·냉장고·계산대가 모두 꺼졌습니다. 뒷방 배전반의 차단기를 확인하세요.', [
      { id: 'breaker', label: '뒷방 차단기를 올린다 (약 6초)', kind: 'yes', need: n => n.mode === 'floor' ? '차단기는 뒷방에 있어요. 먼저 돌아가세요' : null },
      { id: 'wait', label: '전력 회사 복구를 기다린다', kind: 'no' },
    ], 25, { title: '정전' });
    if (r === 'breaker') {
      night.toast('손전등을 켜고 배전반을 여는 중…');
      await night.wait(6);
    } else {
      await night.wait(18 + Math.random() * 14);
    }
    night.outage = false;
    night.clearAlert('outage');
    setMusic(true);
    sfx.good();
    night.toast(r === 'breaker' ? '차단기를 올려 전기가 돌아왔어요!' : '전기가 복구됐어요.', 'good');
    if (!ups && r !== 'breaker') night.addSec(-3, '정전 중 감시 공백');
    if (!ups) night.stats.notes.push('정전으로 한동안 CCTV가 꺼졌다. (보조 전원이 있었다면…)');
  },

  // ───────── 2차 돌발: 냉장고 문 열림
  async fridge(night) {
    const c = night.spawn();
    await night.walk(c, SPOTS.door);
    await night.walk(c, PRODUCT_SPOT.water[0]);
    await night.wait(1.2);
    const k = night.s.shelves.water > 0 ? 'water' : night.s.shelves.coffee > 0 ? 'coffee' : null;
    if (k) { night.take(k); c.carry.push(k); }
    night.fridgeOpen = true;
    night.fridgeAcc = 0;
    watchPlace(night, [3, 1], () => night.fridgeOpen, () => night.alert('fridge', '냉장고 문이 열려 있어요', '!', { tile: [3, 1] }));
    if (c.carry.length) await night.queueAndPay(c);
    await night.leave(c);
  },

  // ───────── 2차 돌발: 길 잃은 동물
  async cat(night) {
    if (night.mascot) return;
    const cat = { x: 9, y: 12, path: [], speed: 2.4, dir: 'up', walk: 0, sleeping: false };
    night.cat = cat;
    sfx.meow();
    const walkCat = t => night.walk(cat, t);
    sfx.chime();
    await walkCat([9, 10]);
    await walkCat([4, 6]);
    await waitUntilSeen(night, cat, 30);
    const sp = SP('cat');
    const r = await night.ask(sp, 'normal', '(치즈색 고양이 한 마리가 식품 매대 앞을 어슬렁거린다. "냐아~")', [
      { id: 'lure', label: '삼각김밥 하나로 밖으로 유인한다', kind: 'yes', need: n => n.s.shelves.onigiri <= 0 ? '진열된 삼각김밥이 없어요' : null },
      { id: 'shelter', label: '동물보호센터에 연락한다', kind: 'alt' },
      { id: 'shoo', label: '스피커로 큰 소리를 내 쫓는다', kind: 'no' },
    ], 18, { title: '길 잃은 동물' });
    if (r === 'lure') {
      night.take('onigiri');
      night.stats.spoiled += PRODUCTS.onigiri.cost;
      await night.say(sp, 'happy', '(냠냠… 고양이가 꼬리를 세우고 문 쪽으로 따라 나간다)', 5);
      night.s.story.cat = (night.s.story.cat || 0) + 1;
      night.addRep(2, '고양이를 다정하게 내보냄');
      const n = night.s.story.cat;
      night.stats.notes.push(n >= 3 ? '치즈 고양이: 세 번째 밤, 가게 앞에 눌러앉기로 한 모양이다. (가게 고양이가 되었다)' : `치즈 고양이: 삼각김밥을 얻어먹고 나갔다. (${n}번째 방문)`);
    } else if (r === 'shelter') {
      night.toast('보호센터에 연락했어요. 직원이 오기까지 고양이가 매대 옆에서 잠들었어요.');
      cat.sleeping = true;
      await night.wait(14);
      cat.sleeping = false;
      night.addRep(1);
      night.toast('보호센터 직원이 고양이를 데려갔어요.', 'good');
      night.cat = null;
      return;
    } else {
      // 놀란 고양이가 매대를 엎는다
      sfx.slip();
      const lost = Math.min(2, night.s.shelves.onigiri);
      night.s.shelves.onigiri -= lost;
      night.stats.spoiled += lost * PRODUCTS.onigiri.cost;
      night.addClean(-6);
      night.addRep(r === 'timeout' ? -2 : -1, r === 'timeout' ? '고양이가 매대를 어지럽힘' : '놀란 고양이가 상품을 떨어뜨림');
      cat.speed = 5;
    }
    await walkCat([9, 10]);
    await walkCat([9, 12]);
    night.cat = null;
  },

  // ───────── 2차 돌발: 자칭 본사 직원
  async fakehq(night) {
    const c = specialCustomer(night, 'fakehq', { desc: '본사 조끼를 입은 남자' });
    const sp = c.speaker;
    const truth = Math.random() < 0.7 ? 'fake' : 'real';
    await night.walk(c, SPOTS.talk);
    let checked = false;
    while (true) {
      const r = await night.ask(sp, 'smug', '본사 점검팀입니다. 재고 점검을 해야 하니 창고 문 좀 열어 주세요. 금방 끝나요.', [
        ...(checked ? [] : [{ id: 'check', label: '본사 한 소장에게 확인 전화', kind: 'check' }]),
        { id: 'open', label: '창고 문을 열어 준다', kind: 'yes' },
        { id: 'refuse', label: '"확인 전에는 열 수 없어요"', kind: 'no' },
        { id: 'report', label: '사칭으로 신고한다', kind: 'report' },
      ], 22, { title: '창고 점검 요청' });
      if (r === 'check') {
        checked = true;
        await night.wait(2);
        await night.say(SP('hq'), truth === 'fake' ? 'surprised' : 'normal', truth === 'fake'
          ? '점검이요? 오늘 그런 일정 없어요! 절대 열지 마세요. 요즘 본사 사칭이 돌아요.'
          : '아, 오늘 불시 점검 맞아요. 사번 HQ-0412면 열어 주셔도 돼요.', 8);
        continue;
      }
      if (r === 'open') {
        if (truth === 'fake') {
          let lostValue = 0;
          for (const k of PRODUCT_KEYS) {
            const n = Math.floor((night.s.warehouse[k] || 0) * 0.4);
            night.s.warehouse[k] -= n; lostValue += n * PRODUCTS[k].cost;
          }
          night.stats.stolen += lostValue;
          await night.say(sp, 'smug', '(상자 몇 개를 들고 나가며) 네~ 점검 끝났습니다. 수고하세요.');
          night.addSec(-15, '창고 털림');
          night.toast('본사에 확인해 보니 그런 직원은 없었어요…', 'bad');
          night.stats.notes.push(`자칭 본사 직원에게 창고를 열어 줬다가 재고를 잃었다. (${lostValue.toLocaleString('ko-KR')}원어치)`);
          c.speed = 4.5;
        } else {
          await night.say(sp, 'happy', '협조 감사합니다. 점검 결과 보안 상태 양호합니다.');
          night.addSec(6, '본사 점검 완료');
        }
      } else if (r === 'report') {
        sfx.siren();
        if (truth === 'fake') {
          c.frozen = true;
          const ok = await night.police(0.5);
          c.frozen = false;
          if (ok) { night.toast('본사 사칭범이 붙잡혔습니다!', 'good'); night.addSec(6, '사칭범 검거'); night.addRep(3); night.stats.notes.push('본사 직원을 사칭한 남자를 신고해 붙잡았다.'); }
          else { night.toast('신고하는 사이 남자가 달아났습니다.'); night.addSec(2); c.speed = 4.5; }
        } else {
          await night.say(sp, 'angry', '아니, 진짜 본사 직원이라고요! …본사에 보고하겠습니다.');
          night.addRep(-6, '진짜 본사 직원을 신고함');
        }
      } else if (r === 'refuse') {
        if (truth === 'fake') { await night.say(sp, 'angry', '…쳇, 다음에 오죠.'); night.addSec(3, '사칭에 넘어가지 않음'); }
        else { await night.say(sp, 'normal', '규정은 규정이죠. 확인되면 다시 오겠습니다.'); }
      } else {
        await night.say(sp, 'angry', '바쁘신가 보네요. 다음에 오죠.');
      }
      await night.leave(c);
      return;
    }
  },

  // ───────── 2차 돌발: 소란·위협 행동 (직접 맞서지 않는다)
  async rowdy(night) {
    const c = specialCustomer(night, 'rowdy', { desc: '소란 피우는 손님', speed: 3.6 });
    const sp = c.speaker;
    await night.walk(c, SPOTS.door);
    await night.walk(c, [15, 7]);
    c.rowdy = true;
    sfx.error();
    night.bubble(c, '!', 999);
    night.alert('rowdy', '손님이 소란을 피우고 있어요', '!', { tile: [15, 7] });
    // 소란이 이어지는 동안 피해가 쌓인다
    (async () => {
      let n = 0;
      while (c.rowdy && !night.ended) {
        await night.wait(4);
        if (!c.rowdy) break;
        n++;
        night.addRep(-0.8);
        const other = night.customers.find(x => !x.special && !x.gone && !x.inQueue);
        if (other && !night.doorLocked) night.bubble(other, '!', 2);
        if (n === 4 && !night.kiosk.broken) { night.kiosk.broken = true; night.alert('kiosk', '소란 중 계산대가 망가졌어요!', '!', { tile: [16, 4] }); sfx.error(); }
      }
    })();
    let calmTried = false;
    while (true) {
      const r = await night.ask(sp, 'angry', '아 이거 왜 안 돼?! (계산대를 쾅쾅 치며 고함을 지른다) 사람 없어?! 나와 봐!', [
        ...(calmTried ? [] : [{ id: 'calm', label: '스피커로 차분하게 진정시킨다', kind: 'yes' }]),
        ...(night.doorLocked ? [] : [{ id: 'lock', label: '출입문을 잠가 새 손님을 막는다', kind: 'alt' }]),
        { id: 'report', label: '경비·경찰을 부른다', kind: 'report' },
        { id: 'ignore', label: '그냥 지켜본다', kind: 'no' },
      ], 18, { title: '소란' });
      if (r === 'calm') {
        calmTried = true;
        await night.wait(1.5);
        if (Math.random() < 0.45) {
          c.rowdy = false; c.bubble = null;
          await night.say(sp, 'sad', '…죄송합니다. 술이 좀 과했네요. 가 볼게요.');
          night.addRep(2, '소란을 말로 진정시킴');
          break;
        }
        await night.say(sp, 'angry', '스피커 말고 사람이 나오라고!', 4);
        continue;
      }
      if (r === 'lock') {
        night.doorLocked = true;
        night.toast('출입문을 잠갔어요. 새 손님이 들어오지 못해요. (스피커 메뉴에서 해제)');
        continue;
      }
      if (r === 'report') {
        sfx.siren();
        const ok = await night.police(0.7);
        c.rowdy = false; c.bubble = null;
        if (ok) { night.toast('경찰이 도착해 손님을 데리고 나갔습니다.', 'good'); night.addSec(4, '소란 대응'); night.addRep(1); }
        else { night.toast('경찰이 오기 전에 손님이 소리를 지르며 나갔습니다.'); night.addRep(-2); }
        break;
      }
      // 지켜보기 / 시간 초과
      await night.wait(8);
      c.rowdy = false; c.bubble = null;
      night.addRep(-4, '소란 방치');
      night.addSec(-6, '소란 방치');
      night.stats.notes.push('소란을 피우는 손님을 방치해 다른 손님들이 떠났다.');
      break;
    }
    night.clearAlert('rowdy');
    if (night.doorLocked) night.toast('소란이 끝났어요. 출입문 잠금을 잊지 말고 풀어 주세요.');
    await night.leave(c);
  },
};

// CCTV나 손전등 시야에 들어올 때까지 기다린다 (최대 sec초)
async function waitUntilSeen(night, ent, sec) {
  for (let i = 0; i < sec && !night.canSee(ent); i++) await night.wait(1);
}

// 자리(tile)를 본 순간 알림을 띄운다 (뒷방 CCTV 또는 매장 시야)
function watchPlace(night, tile, stillActive, onSeen) {
  const id = setInterval(() => {
    if (night.ended || !stillActive()) return clearInterval(id);
    const seen = night.mode === 'backroom' ? night.cctvOn() : Math.hypot(night.manager.x - tile[0], night.manager.y - tile[1]) < night.visionRadius();
    if (seen) { onSeen(); clearInterval(id); }
  }, 300);
}
