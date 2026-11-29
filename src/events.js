// 손님 요청 5종 + 돌발 상황 3종 + 튜토리얼
import { PRODUCTS, PRODUCT_KEYS, SPOTS, PRODUCT_SPOT } from './store.js';
import { CHARACTERS } from './portraits.js';
import { sfx, setMusic, isMusicOn } from './audio.js';
import { josa } from './game.js';

const SP = key => ({ key, name: CHARACTERS[key].name, spec: CHARACTERS[key].spec || CHARACTERS[key] });
const jitter = (a, r) => a + (Math.random() * 2 - 1) * r;

// 매장에 있을 때는 CCTV·기록 확인이 막힌다
const needCCTV = night => night.mode === 'floor' ? '매장에 나와 있어 CCTV를 볼 수 없어요' : null;

export const EVENTS = {
  buildSchedule(night) {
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
    const fn = SCRIPTS[ev.type];
    if (fn) fn(night, ev).catch(e => console.error(e));
  },
};

function specialCustomer(night, key, extra = {}) {
  const ch = CHARACTERS[key];
  const c = night.spawn({ look: { spec: ch.spec, sprite: ch.sprite }, name: ch.name, key, desc: extra.desc || ch.name, special: key, speed: extra.speed });
  return c;
}

async function buyAndLeave(night, c, key, n = 1, free = 0) {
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
      if (ok) night.s.flags.raincoatItem = item; // 오늘 밤 기록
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
        const pick = await night.ask(sp, 'normal', '(어떤 상품을 건넬까?)', PRODUCT_KEYS.map(k => ({ id: k, label: `${PRODUCTS[k].name} (진열 ${night.s.shelves[k]})` })), 18);
        if (pick === item) {
          if (night.s.shelves[item] <= 0) {
            await night.say(sp, 'sad', '맞아요, 그거예요. …근데 다 떨어졌네요.');
            night.addRep(-1, '찾는 상품 품절');
            await night.leave(c); return;
          }
          await night.say(sp, 'happy', '맞아요, 이거였어요. …밖에서 비 맞으며 기다리는 동생 몫이에요. 고마워요.');
          night.addRep(4, '우비 손님의 부탁을 기억함');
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
        night.stats.notes.push(`잠옷 손님: ${t.toFixed(1)}도 삼각김밥에 감동해 단골이 되었다.`);
      } else if (d <= 3) {
        await night.say(sp, 'normal', `${t.toFixed(1)}도… 음, 나쁘지 않네요.`);
        night.addRep(2);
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
      night.stats.notes.push('인형 손님: 토끼 인형과 함께 커피를 샀다.');
      await buyAndLeave(night, c, 'coffee', 2);
    } else if (r === 'free') {
      await night.say(sp, 'happy', '토끼가 고맙대요! 나중에 꼭 다시 올게요.');
      night.addRep(6, '인형 손님 감동');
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
    const truth = Math.random() < 0.62 ? 'mistake' : 'thief';
    await night.walk(c, SPOTS.door);
    const pool = ['dosirak', 'coffee', 'cable', 'onigiri', 'ramen'].filter(k => night.s.shelves[k] > 0);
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
    if (!night.canSee(c)) {
      await night.leave(c);
      night.stats.missed++;
      night.stats.stolen += price;
      night.stats.notes.push(`보지 못한 사이 ${PRODUCTS[item].name} 1개가 계산되지 않고 나갔다.`);
      return;
    }
    c.frozen = true;
    night.bubble(c, '?', 30);
    let info = false;
    while (true) {
      const r = await night.ask(sp, truth === 'thief' ? 'normal' : 'normal', `(${josa(c.desc, '이/가')} ${josa(PRODUCTS[item].name, '을/를')} 든 채 계산대를 지나 출입문 쪽으로 간다…)`, [
        ...(info ? [] : [{ id: 'check', label: 'CCTV를 돌려 본다', kind: 'check', need: needCCTV }]),
        { id: 'announce', label: '"혹시 계산을 잊으셨나요?" 안내 방송', kind: 'yes' },
        { id: 'report', label: '도난으로 신고한다', kind: 'report' },
        { id: 'ignore', label: '그냥 둔다', kind: 'no' },
      ], 15, { title: '미결제 의심' });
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
        } else if (Math.random() < 0.55) {
          await night.say(sp, 'sad', '…아, 네. 계산할게요.');
          await night.queueAndPay(c);
        } else {
          night.bubble(c, '!', 2);
          c.speed = 5;
          night.toast('손님이 그대로 뛰어나갔습니다…', 'bad');
          night.stats.stolen += price;
        }
      } else if (r === 'report') {
        sfx.siren();
        if (truth === 'thief') {
          await night.say(sp, 'angry', '…쳇.');
          night.toast('경찰이 도착해 상품을 회수했습니다.', 'good');
          night.s.shelves[item] = Math.min(PRODUCTS[item].cap, night.s.shelves[item] + 1);
          c.carry = [];
          night.addRep(1);
          night.stats.notes.push('도난을 신고해 상품을 되찾았다.');
        } else {
          await night.say(sp, 'angry', '네? 저 지금 계산하려던 건데요?! 도둑 취급이라니…');
          night.addRep(-12, '억울한 의심');
          night.stats.notes.push('실수한 손님을 도둑으로 신고해 큰 항의를 받았다.');
          await night.queueAndPay(c);
        }
      } else {
        if (r === 'timeout') night.toast('손님이 그대로 나갔습니다.');
        night.stats.stolen += price;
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
};
