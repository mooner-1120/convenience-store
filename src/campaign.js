// 3차: 14일 캠페인, 결말, 날씨·요일 효과 (기획서 5.2 · 5.3 · 8.3)
export const CAMPAIGN_DAYS = 14;
export const MONEY_GOAL = 700000;

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];
export const weekday = day => WEEKDAYS[(day - 1) % 7];

// 요일 효과: 금·토 밤은 붐비고 취객이 많다, 일요일 밤은 한산하다
export const DAY_MOD = {
  월: { spawn: 1.0, note: '' },
  화: { spawn: 1.0, note: '' },
  수: { spawn: 1.05, note: '' },
  목: { spawn: 1.05, note: '' },
  금: { spawn: 1.25, note: '불금! 손님이 많고 취객이 늘어요', drunk: true },
  토: { spawn: 1.3, note: '주말 밤. 가장 붐비고 소란이 잦아요', drunk: true, rowdy: true },
  일: { spawn: 0.85, note: '일요일 밤은 조용한 편이에요' },
};

// 날씨: 손님 수, 상품 수요, 정전 확률, 빗소리 세기
export const WEATHER = {
  clear:  { name: '맑음', rain: 0, spawn: 1.0, outage: 0.15, demand: { water: 1.3, coffee: 1.0 }, note: '맑은 밤. 생수가 잘 팔려요.' },
  cloudy: { name: '흐림', rain: 0, spawn: 1.0, outage: 0.2, demand: {}, note: '구름 낀 밤. 평범한 하루예요.' },
  rain:   { name: '비', rain: 1, spawn: 0.9, outage: 0.45, demand: { umbrella: 1.6, ramen: 1.25, coffee: 1.1 }, note: '비가 와요. 우산·컵라면이 잘 나가고 정전이 생길 수 있어요.' },
  storm:  { name: '폭우', rain: 2, spawn: 0.78, outage: 1, demand: { umbrella: 2.6, ramen: 1.45, water: 0.7 }, note: '폭우 경보! 손님은 적지만 정전이 거의 확실하고 출입문으로 빗물이 새요.' },
  cold:   { name: '한파', rain: 0, spawn: 0.85, outage: 0.25, demand: { coffee: 1.55, ramen: 1.45, water: 0.6, onigiri: 1.1 }, note: '한파. 따뜻한 커피와 컵라면 수요가 커요.' },
};

// 14일 일기예보. 1일차는 맑음, 2일차는 비(우비 손님), 12~14일은 폭우 (마지막 고비)
export function makeForecast() {
  const pool = ['clear', 'cloudy', 'rain', 'cold', 'clear', 'cloudy', 'rain'];
  const f = [];
  for (let d = 1; d <= CAMPAIGN_DAYS; d++) {
    if (d === 1) f.push('clear');
    else if (d === 2) f.push('rain');
    else if (d >= 12) f.push(d === 13 ? 'rain' : 'storm');
    else f.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  // 12일차 앞날엔 비구름이 몰려온다
  f[10] = 'cloudy';
  return f;
}

export function weatherKey(save, day) {
  if (!save.forecast) return day % 2 === 0 ? 'rain' : 'clear';
  if (day <= save.forecast.length) return save.forecast[day - 1];
  // 무한 모드: 날마다 무작위 (폭우는 드물게)
  const r = (Math.sin(day * 91.7) + 1) / 2;
  return r < 0.3 ? 'clear' : r < 0.5 ? 'cloudy' : r < 0.75 ? 'rain' : r < 0.9 ? 'cold' : 'storm';
}

export const PHASES = [
  { from: 1, to: 3, title: '1~3일 · 가게 익히기', desc: '진열, 발주, 기본 응대를 배우는 시기' },
  { from: 4, to: 7, title: '4~7일 · 보안과 돌발 상황', desc: '보안 장비와 새로운 사건이 등장' },
  { from: 8, to: 11, title: '8~11일 · 단골의 이야기', desc: '단골 이야기가 깊어지고 사건이 겹친다' },
  { from: 12, to: 14, title: '12~14일 · 마지막 고비', desc: '폭우와 정전이 겹치는 밤들' },
];
export function phaseOf(day) {
  return PHASES.find(p => day >= p.from && day <= p.to) || { title: `${day}일차 · 무한 영업`, desc: '캠페인을 마친 뒤 계속 영업 중' };
}

// 결말 (기획서 5.3)
export function endingOf(save) {
  if (save.money < 0 || save.rep <= 0) return {
    key: 'closed', title: '폐점', sub: '셔터가 다시 올라가지 않았다',
    text: '자금이 바닥나거나 동네의 믿음을 잃어, 가게는 문을 닫았다. 그래도 몇몇 손님은 불 꺼진 가게 앞에서 잠시 걸음을 멈췄다.',
  };
  if (save.rep >= 80) return {
    key: 'lighthouse', title: '동네의 등대', sub: '평판 80 이상',
    text: '새벽에도 불이 꺼지지 않는 가게. 잠 못 드는 사람, 비에 젖은 사람, 길 잃은 고양이까지 — 동네의 밤은 이제 이 가게를 기준으로 돈다.',
  };
  if (save.money >= MONEY_GOAL) return {
    key: 'profit', title: '알짜 가게', sub: `자금 목표 ${MONEY_GOAL.toLocaleString('ko-KR')}원 달성`,
    text: '장부는 깔끔하고 금고는 든든하다. 본사는 이 가게를 "야간 무인점 모범 사례"로 보고서에 올렸다. 다음 목표는 평판일지도.',
  };
  return {
    key: 'ordinary', title: '평범한 아침', sub: '목표에는 못 미쳤지만 가게를 지켰다',
    text: '대단한 기록은 없지만 14일 동안 한 번도 문을 닫지 않았다. 아침 해가 셔터를 비추고, 가게는 오늘도 평범하게 문을 연다.',
  };
}
