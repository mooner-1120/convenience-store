// 단골손님 이야기 (2차). 각 단골은 단계(stage)를 가지며, 잘 응대하면 다음 밤에 이야기가 이어진다.
// 0단계는 1차 버전의 첫 요청(events.js), 그 뒤 단계는 여기서 진행한다.
import { PRODUCTS, SPOTS, PRODUCT_SPOT, activeKeys } from './store.js';
import { sfx } from './audio.js';
import { SP, specialCustomer, buyAndLeave, needCCTV } from './events.js';

export function advance(night, key, stage) {
  const st = night.s.story;
  if ((st[key] || 0) < stage) st[key] = stage;
}

// 단골별로 오늘 밤 실행할 장면 이름 (없으면 null)
export function storyScene(save, key) {
  const st = save.story[key] || 0;
  const table = {
    raincoat: ['raincoatVisit', 'raincoat1', 'raincoat2'],
    student: ['student', 'student1', 'student2'],
    pajama: ['pajama', 'pajama1', 'pajama2'],
    suit: ['suit', 'suit1', 'suit2'],
    doll: ['doll', 'doll1', 'doll2'],
    grandpa: ['grandpa0', 'grandpa1', 'grandpa2', 'grandpa3'],
  };
  return table[key][st] || null;
}

const done = (night, text) => night.stats.notes.push(text);

export const STORIES = {
  // ───────── 잠옷 손님: 37도 → 야간 근무 간호사 → 동료들
  async pajama1(night) {
    const c = specialCustomer(night, 'pajama', { desc: '잠옷 입은 손님', speed: 2.2 });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'happy', '어제 그 37도… 잊을 수가 없어요. 오늘도 부탁해요. 오늘은 조금 더 빨리 데워질 거예요.', [
      { id: 'yes', label: '이번에도 신호를 준다', kind: 'yes' },
      { id: 'no', label: '"오늘은 그냥 드세요"', kind: 'no' },
    ], 20);
    if (r !== 'yes' || night.s.shelves.onigiri <= 0) {
      await night.say(sp, 'sad', night.s.shelves.onigiri <= 0 ? '삼각김밥이 없네요… 아쉽다.' : '…그래요. 흐암.');
      night.addRep(-1);
      await night.leave(c); return;
    }
    night.take('onigiri'); c.carry.push('onigiri');
    await night.walk(c, SPOTS.hotwater);
    const temp = await night.prompt({ speaker: sp, expr: 'sleepy', kind: 'microwave', data: { rate: 6 }, text: '오늘은 화력이 세다! 37도에서 [멈춤]!', choices: [{ id: 'stop', label: '■ 멈춤!' }], time: 12 });
    const t = typeof temp === 'number' ? temp : 80;
    if (Math.abs(t - 37) <= 1) {
      await night.say(sp, 'happy', `${t.toFixed(1)}도. 역시. …사실 저, 병원 야간 근무 끝나고 자러 가는 길이에요. 이게 제 퇴근 의식이거든요.`);
      night.addRep(5, '잠옷 손님의 퇴근 의식');
      advance(night, 'pajama', 2);
      done(night, '잠옷 손님: 야간 근무를 마친 간호사였다. 37도 삼각김밥이 퇴근 의식이란다.');
    } else {
      await night.say(sp, 'normal', `${t.toFixed(1)}도… 오늘은 살짝 아쉽네요. 내일 또 올게요.`);
      night.addRep(1);
    }
    await night.queueAndPay(c);
    await night.leave(c);
  },

  async pajama2(night) {
    const c = specialCustomer(night, 'pajama', { desc: '잠옷 입은 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'happy', '병동 동료들한테 소문냈어요. 여기 "37도 장인"이 있다고요. 오늘은 다 같이 마실 캔커피 4개 주세요!', [
      { id: 'yes', label: '캔커피 4개를 준비한다', kind: 'yes' },
      { id: 'alt', label: '"따뜻한 건 없어요, 차가운 걸로 괜찮을까요?"', kind: 'alt' },
    ], 18);
    const n = Math.min(4, night.s.shelves.coffee);
    if (n >= 4 || r === 'alt') {
      await night.say(sp, 'happy', '고마워요. 다음엔 동료들도 직접 올 거예요. 단골 가게가 생겼다!');
      night.addRep(r === 'yes' ? 6 : 4, '간호사들의 단골 가게');
      night.s.flags.friends = true;
      advance(night, 'pajama', 3);
      done(night, '잠옷 손님: 병동 동료들에게 가게를 소개했다. (이야기 완결)');
      await buyAndLeave(night, c, 'coffee', 4);
    } else {
      await night.say(sp, 'sad', `${n}개밖에 없네요… 나눠 마실게요.`);
      night.addRep(1);
      await buyAndLeave(night, c, 'coffee', n);
    }
  },

  // ───────── 정장 손님: 합격 → 첫 출근 → 팀 간식
  async suit1(night) {
    const c = specialCustomer(night, 'suit', { desc: '정장 입은 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'surprised', '그때 합격 전화 받은 사람이에요! 오늘 첫 출근인데… 새벽부터 떨려서요. 넥타이 이상하지 않나요?', [
      { id: 'cheer', label: '"멋져요. 자신감 가지세요!"', kind: 'yes' },
      { id: 'honest', label: '"조금 비뚤어졌어요. 왼쪽으로 살짝"', kind: 'alt' },
      { id: 'meh', label: '"잘 모르겠네요"', kind: 'no' },
    ], 18);
    if (r === 'cheer') { await night.say(sp, 'happy', '…네! 힘이 나네요. 커피 한 캔 주세요.'); night.addRep(3); advance(night, 'suit', 2); }
    else if (r === 'honest') { await night.say(sp, 'happy', '(넥타이를 고쳐 매며) 이제 됐다! 솔직하게 말해 줘서 고마워요.'); night.addRep(4, '솔직한 조언'); advance(night, 'suit', 2); }
    else { await night.say(sp, 'sad', '아… 네. 그냥 가 볼게요.'); night.addRep(-1); }
    if (r === 'cheer' || r === 'honest') done(night, '정장 손님: 첫 출근 날 새벽, 가게에 들러 용기를 얻었다.');
    await buyAndLeave(night, c, 'coffee');
  },

  async suit2(night) {
    const c = specialCustomer(night, 'suit', { desc: '정장 입은 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const opts = ['dosirak', 'onigiri', 'ramen', 'coffee'].filter(k => night.s.shelves[k] >= 3);
    const r = await night.ask(sp, 'smug', '팀 전체가 야근이라 간식 사러 왔어요. 사장님이 추천해 주시는 걸로 세 개씩 살게요!', [
      ...opts.map(k => ({ id: k, label: `${PRODUCTS[k].name} 추천 (진열 ${night.s.shelves[k]})` })),
      { id: 'none', label: '"지금은 넉넉한 게 없네요…"', kind: 'no' },
    ], 18);
    if (opts.includes(r)) {
      await night.say(sp, 'happy', `${PRODUCTS[r].name}! 좋네요. 팀원들한테 "우리 동네 단골집"이라고 소개할게요.`);
      night.addRep(5, '정장 손님의 단골 선언');
      advance(night, 'suit', 3);
      done(night, `정장 손님: 팀 야근 간식으로 ${PRODUCTS[r].name} 3개를 사 갔다. (이야기 완결)`);
      await buyAndLeave(night, c, r, 3);
    } else {
      await night.say(sp, 'sad', '아쉽네요. 다음에 올게요.');
      await night.leave(c);
    }
  },

  // ───────── 급한 대학생: 충전 → 시험공부 → 성적
  async student1(night) {
    const c = specialCustomer(night, 'student', { desc: '초록 후드티 대학생' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'surprised', '저 그때 충전했던 학생이에요! 기말고사 기간인데… 창가에서 조금만 공부하다 가도 될까요? 계속 뭐 사 먹을게요!', [
      { id: 'yes', label: '창가 자리를 내준다', kind: 'yes' },
      { id: 'alt', label: '"한 시간만이에요"', kind: 'alt' },
      { id: 'no', label: '"오래 머무르는 건 어려워요"', kind: 'no' },
    ], 18);
    if (r === 'no' || r === 'timeout') { await night.say(sp, 'sad', '넵… 도서관 가 볼게요.'); night.addRep(-2); await night.leave(c); return; }
    await night.say(sp, 'happy', '감사합니다! 조용히 있을게요.');
    await night.walk(c, [7, 10]);
    const rounds = r === 'yes' ? 3 : 2;
    for (let i = 0; i < rounds; i++) {
      night.bubble(c, '…', 6);
      await night.wait(7);
      const k = i % 2 ? 'onigiri' : 'coffee';
      if (night.take(k) > 0) night.sell(c, k);
    }
    await night.say(sp, 'happy', '덕분에 범위 다 봤어요! 시험 잘 보고 올게요.');
    night.addRep(r === 'yes' ? 4 : 2, '대학생의 밤샘 공부');
    advance(night, 'student', 2);
    done(night, '대학생: 창가 자리에서 기말고사 공부를 했다.');
    await night.leave(c);
  },

  async student2(night) {
    const c = specialCustomer(night, 'student', { desc: '초록 후드티 대학생', speed: 4 });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'happy', '사장님!! 그 과목 A+ 받았어요! 오늘은 제가 친구들 야식 쏩니다. 도시락 있는 대로 주세요!', [
      { id: 'yes', label: '"축하해요! 도시락 챙겨 줄게요"', kind: 'yes' },
      { id: 'alt', label: '"축하 기념으로 하나는 서비스!"', kind: 'alt' },
    ], 16);
    const n = Math.min(3, night.s.shelves.dosirak);
    if (n === 0) {
      await night.say(sp, 'sad', '앗, 도시락이 다 떨어졌네요. 삼각김밥으로 할게요!');
      night.addRep(2);
      await buyAndLeave(night, c, 'onigiri', 3);
    } else {
      await night.say(sp, 'happy', r === 'alt' ? '헉, 진짜요?! 여기 평생 단골 할게요!' : '감사합니다! 친구들 다 데려올게요!');
      night.addRep(r === 'alt' ? 6 : 4, '대학생의 A+');
      await buyAndLeave(night, c, 'dosirak', n, r === 'alt' ? 1 : 0);
    }
    night.s.flags.friends = true;
    advance(night, 'student', 3);
    done(night, '대학생: A+를 받고 친구들 야식을 사 갔다. (이야기 완결)');
  },

  // ───────── 우비 손님: 동생 몫 → 동생의 우산 → 동생의 그림
  async raincoat1(night) {
    const c = specialCustomer(night, 'raincoat', { desc: '노란 우비 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const umb = night.s.equip.shelf && night.s.shelves.umbrella > 0;
    const r = await night.ask(sp, 'normal', '…오늘은 동생이랑 왔어요. 밖에 있어요. 동생은 우산이 없대요.', [
      ...(umb ? [{ id: 'sell', label: '비닐우산을 권한다 (7,000원)', kind: 'yes' }] : []),
      { id: 'lend', label: '분실물 우산을 빌려준다', kind: umb ? 'alt' : 'yes' },
      { id: 'bag', label: '큰 비닐봉지로 대신한다', kind: 'alt' },
      { id: 'no', label: '"우산은 없어요"', kind: 'no' },
    ], 18);
    if (r === 'sell') { await night.say(sp, 'happy', '파란 우산이다. 동생이 좋아할 거예요.'); night.addRep(3); advance(night, 'raincoat', 2); await buyAndLeave(night, c, 'umbrella'); }
    else if (r === 'lend') { await night.say(sp, 'happy', '빌려주시는 거예요? …꼭 돌려드릴게요.'); night.addRep(4, '우산을 빌려줌'); advance(night, 'raincoat', 2); await night.leave(c); }
    else if (r === 'bag') { await night.say(sp, 'normal', '비닐봉지 모자… 동생이 웃겠네요. 고마워요.'); night.addRep(2); advance(night, 'raincoat', 2); await night.leave(c); }
    else { await night.say(sp, 'sad', '…그렇구나.'); night.addRep(-1); await night.leave(c); }
    if (night.s.story.raincoat >= 2) done(night, '우비 손님: 밖에서 기다리던 동생에게 우산을 씌워 줬다.');
  },

  async raincoat2(night) {
    const c = specialCustomer(night, 'raincoat', { desc: '노란 우비 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'happy', '동생이 그림을 그렸어요. 불 켜진 이 가게요. …여기 붙여도 돼요?', [
      { id: 'yes', label: '"계산대 옆에 붙여 둘게요!"', kind: 'yes' },
      { id: 'alt', label: '"뒷방에 소중히 걸어 둘게요"', kind: 'alt' },
      { id: 'no', label: '"벽에는 붙일 수 없어요"', kind: 'no' },
    ], 18);
    if (r === 'yes') { night.s.flags.drawing = true; night.addRep(5, '동생의 그림'); await night.say(sp, 'happy', '…동생한테 말해 줄게요. 우리 그림이 가게에 걸렸다고.'); }
    else if (r === 'alt') { night.addRep(3); await night.say(sp, 'happy', '뒷방이라도 좋아요. 고마워요.'); }
    else { night.addRep(-2); await night.say(sp, 'sad', '…네.'); }
    if (r === 'yes' || r === 'alt') { advance(night, 'raincoat', 3); done(night, '우비 손님: 동생이 그린 가게 그림을 선물했다. (이야기 완결)'); }
    await buyAndLeave(night, c, night.s.flags.raincoatLast || 'coffee');
  },

  // ───────── 인형 든 손님: 커피 두 캔 → 토끼 생일 → 할머니 퇴원
  async doll1(night) {
    const c = specialCustomer(night, 'doll', { desc: '인형을 든 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'happy', '오늘 토끼 생일이에요! 스피커로 축하 방송 한 번만 해 주실 수 있어요?', [
      { id: 'yes', label: '"생일 축하해, 토끼!" 방송한다', kind: 'yes' },
      { id: 'alt', label: '삼각김밥에 초 대신 이쑤시개를 꽂아 준다 (서비스)', kind: 'alt' },
      { id: 'no', label: '"방송은 어려워요"', kind: 'no' },
    ], 18);
    if (r === 'yes') {
      sfx.good();
      const others = night.customers.filter(x => !x.special && !x.gone);
      if (others.length && Math.random() < 0.4) { night.toast('다른 손님: "…토끼?"'); night.addRep(-1); }
      else if (others.length) { for (const o of others) night.bubble(o, '♥', 3); night.toast('다른 손님들이 박수를 쳤어요!', 'good'); night.addRep(2); }
      await night.say(sp, 'happy', '들었지, 토끼야? 오늘 최고의 생일이다!');
      night.addRep(4, '토끼 생일 방송'); advance(night, 'doll', 2);
    } else if (r === 'alt') {
      if (night.take('onigiri') > 0) night.sell(c, 'onigiri', 1, true);
      await night.say(sp, 'happy', '케이크다! 토끼가 소원 빌었대요.');
      night.addRep(5, '깜짝 생일 케이크'); advance(night, 'doll', 2);
    } else { await night.say(sp, 'sad', '…괜찮아, 토끼야. 내가 불러 줄게.'); night.addRep(-2); }
    if (night.s.story.doll >= 2) done(night, '인형 손님: 토끼 인형의 생일을 가게에서 축하했다.');
    await buyAndLeave(night, c, 'coffee');
  },

  async doll2(night) {
    const c = specialCustomer(night, 'doll', { desc: '인형을 든 손님' });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    await night.say(sp, 'normal', '사실 이 토끼, 할머니가 만들어 주신 거예요. 할머니가 오래 입원해 계셔서… 밤마다 토끼랑 같이 왔어요.', 9);
    const r = await night.ask(sp, 'happy', '오늘 할머니 퇴원하셨어요! 아침에 같이 먹을 도시락 두 개 주세요.', [
      { id: 'yes', label: '"정말 축하드려요!"', kind: 'yes' },
      { id: 'alt', label: '"할머니 몫은 제가 대접할게요"', kind: 'alt' },
      { id: 'no', label: '"…네, 두 개요."', kind: 'no' },
    ], 18);
    const free = r === 'alt' ? 1 : 0;
    night.addRep(r === 'alt' ? 6 : r === 'yes' ? 4 : 1, '할머니의 퇴원');
    await night.say(sp, 'happy', free ? '할머니한테 꼭 말할게요. 밤에 불 켜진 가게가 우리를 지켜 줬다고.' : '고마워요. 이제 토끼랑 낮에도 올게요!');
    advance(night, 'doll', 3);
    done(night, '인형 손님: 할머니가 퇴원했다. 토끼 인형은 할머니의 선물이었다. (이야기 완결)');
    if (night.s.shelves.dosirak >= 1) await buyAndLeave(night, c, 'dosirak', 2, free);
    else await buyAndLeave(night, c, 'onigiri', 2, free);
  },

  // ───────── 매일 오는 할아버지 (2차 신규 단골)
  async grandpa0(night) {
    const c = specialCustomer(night, 'grandpa', { desc: '할아버지', speed: 1.8 });
    const sp = c.speaker;
    const pool = ['onigiri', 'coffee', 'water', 'ramen'].filter(k => night.s.shelves[k] > 0);
    await night.walk(c, SPOTS.door);
    if (!pool.length) { await night.leave(c); return; }
    const item = pool[Math.floor(Math.random() * pool.length)];
    await night.walk(c, PRODUCT_SPOT[item][0]);
    await night.wait(2);
    await night.walk(c, SPOTS.talk);
    await night.say(sp, 'happy', `(${josaObj(PRODUCTS[item].name)} 들어 보이며) 젊은이, 밤새 고생이 많구먼. 나는 잠이 안 와서 걷는 중이야. …이게 제일이지.`, 8);
    night.s.flags.grandpaItem = item;
    advance(night, 'grandpa', 1);
    done(night, `할아버지: 잠이 안 와 밤 산책을 한다며 ${josaObj(PRODUCTS[item].name)} 사 갔다.`);
    if (night.take(item) > 0) { c.carry.push(item); await night.queueAndPay(c); }
    await night.leave(c);
  },

  async grandpa1(night) {
    const c = specialCustomer(night, 'grandpa', { desc: '할아버지', speed: 1.8 });
    const sp = c.speaker;
    const item = night.s.flags.grandpaItem || 'coffee';
    await night.walk(c, SPOTS.talk);
    let checked = false;
    while (true) {
      const r = await night.ask(sp, 'normal', '늘 먹던 그거 있나?', [
        { id: 'pick', label: '기억대로 골라 드린다', kind: 'yes' },
        ...(checked ? [] : [{ id: 'check', label: '지난밤 기록을 찾아본다', kind: 'check', need: needCCTV }]),
        { id: 'ask', label: '"어떤 거였죠?"라고 여쭌다', kind: 'alt' },
      ], 22);
      if (r === 'check') {
        checked = true;
        await night.wait(1.5);
        await night.say({ ...sp, name: '지난밤 판매 기록' }, 'normal', `할아버지 — ${PRODUCTS[item].name} 1개`, 7);
        continue;
      }
      if (r === 'pick') {
        const pick = await night.ask(sp, 'normal', '(어떤 상품을 건넬까?)', activeKeys(night.s).map(k => ({ id: k, label: `${PRODUCTS[k].name} (진열 ${night.s.shelves[k]})` })), 16);
        if (pick === item) {
          await night.say(sp, 'happy', '허허, 기억하고 있었구먼! 요즘 젊은이 중에 이런 사람이 없어.');
          night.addRep(4, '할아버지의 "늘 먹던 그거"');
          advance(night, 'grandpa', 2);
          done(night, '할아버지: "늘 먹던 그거"를 기억해 줘서 무척 기뻐했다.');
          await buyAndLeave(night, c, item);
          return;
        }
        await night.say(sp, 'sad', '허허, 그게 아닌데… 됐네, 내가 찾지.');
        night.addRep(-1);
      } else if (r === 'ask') {
        await night.say(sp, 'sad', `…${PRODUCTS[item].name}. 그새 잊었나 보구먼.`);
      } else night.addRep(-1);
      await buyAndLeave(night, c, item);
      return;
    }
  },

  async grandpa2(night) {
    const c = specialCustomer(night, 'grandpa', { desc: '할아버지', speed: 1.8 });
    const sp = c.speaker;
    const item = night.s.flags.grandpaItem || 'coffee';
    await night.walk(c, SPOTS.talk);
    const r = await night.ask(sp, 'normal', `오늘은 ${PRODUCTS[item].name} 두 개 주게. 할멈 몫까지. …아니, 할멈은 작년에 갔지. 그래도 습관이 돼서 말이야.`, [
      { id: 'yes', label: '"두 개 챙겨 드릴게요"', kind: 'yes' },
      { id: 'alt', label: '"할머님 몫은 제가 드릴게요"', kind: 'alt' },
      { id: 'no', label: '"한 개만 드릴까요?"', kind: 'no' },
    ], 20);
    if (r === 'yes') { await night.say(sp, 'happy', '…그래. 고맙네.'); night.addRep(4); advance(night, 'grandpa', 3); await buyAndLeave(night, c, item, 2); }
    else if (r === 'alt') { await night.say(sp, 'happy', '(한참 말이 없다가) …할멈도 좋아했을 게야.'); night.addRep(6, '할머님 몫'); advance(night, 'grandpa', 3); await buyAndLeave(night, c, item, 2, 1); }
    else { await night.say(sp, 'sad', '…그래, 하나면 되지.'); night.addRep(-1); await buyAndLeave(night, c, item, 1); }
    if (night.s.story.grandpa >= 3) done(night, '할아버지: 먼저 떠난 할머니 몫까지 두 개를 사 갔다.');
  },

  async grandpa3(night) {
    const c = specialCustomer(night, 'grandpa', { desc: '할아버지', speed: 1.8 });
    const sp = c.speaker;
    await night.walk(c, SPOTS.talk);
    await night.say(sp, 'happy', '요즘은 잠이 좀 오네. 밤에 불 켜진 이 가게 보고 걸으면 마음이 편해서 그런가 봐. 이거 받게. 손주네 떡집 떡이야.', 9);
    night.addRep(5, '할아버지의 떡 선물');
    advance(night, 'grandpa', 4);
    done(night, '할아버지: 손주네 떡집 떡을 선물로 두고 갔다. (이야기 완결)');
    await buyAndLeave(night, c, night.s.flags.grandpaItem || 'coffee');
  },
};

function josaObj(w) {
  const ch = w.charCodeAt(w.length - 1);
  const has = ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 !== 0;
  return w + (has ? '을' : '를');
}
