// 장비·매장 업그레이드 (기획서 5.1)
export const EQUIP = {
  cam2:   { name: '추가 CCTV', price: 50000, sec: 6, desc: '왼쪽 아래 사각지대가 사라져 매장 전체가 보입니다.' },
  sensor: { name: '도난 감지기', price: 80000, sec: 10, desc: '계산하지 않은 상품이 출입문을 지나면 어디에 있든 경보가 울립니다. 도둑이 줄어듭니다.' },
  alarm:  { name: '비상벨', price: 60000, sec: 6, desc: '신고 후 경찰·경비 도착이 빨라집니다. (없으면 전화 신고라 늦어요)' },
  ups:    { name: '보조 전원', price: 120000, sec: 5, desc: '정전 때도 CCTV와 냉장고가 유지됩니다.' },
  robot:  { name: '로봇 청소기', price: 150000, sec: 0, desc: '쏟은 국물 같은 작은 오염을 알아서 닦습니다. (조금 느려요)' },
  shelf:  { name: '진열대 확장', price: 100000, sec: 0, desc: '생활용품 매대에 비닐우산을 취급합니다. 비 오는 밤에 잘 팔려요.' },
};
export const EQUIP_KEYS = Object.keys(EQUIP);
