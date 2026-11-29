// 게임 전체가 공유하는 색 램프. 모든 초상화·스프라이트·타일이 이 램프만 사용해 통일감을 유지한다.
// 램프 순서: [0 외곽선, 1 그림자, 2 기본, 3 밝음, 4 하이라이트]
// 그림자는 푸른/보랏빛으로, 하이라이트는 따뜻한 쪽으로 색상을 비틀었다.

export const RAMPS = {
  // 피부
  skinLight: ['#3b1f2b', '#b0675e', '#e3a47e', '#f5c9a1', '#ffe6c8'],
  skinTan:   ['#371a22', '#8a4a3f', '#bf7a57', '#dc9e76', '#f2c59c'],
  skinPale:  ['#40263a', '#b97b7b', '#edc0a6', '#fadcc5', '#fff0e2'],
  skinDeep:  ['#24121a', '#5e2f2c', '#8c5038', '#ae6e4c', '#cf9668'],
  // 머리카락
  hairBlack: ['#0b0916', '#1b1930', '#2c2a4b', '#46467a', '#7278b0'],
  hairBrown: ['#1c0e16', '#47272a', '#71402f', '#9b6441', '#c8955c'],
  hairBlond: ['#3a2410', '#8c5a1e', '#c98e2c', '#e8c050', '#fbe89a'],
  hairGray:  ['#1d1d2b', '#4f5266', '#81879b', '#b3b8c6', '#e3e6ee'],
  hairRed:   ['#2a0c14', '#6b1f28', '#a8392e', '#d6633e', '#f39a62'],
  hairPink:  ['#2e0f26', '#7a2f5a', '#c25a8c', '#e98db4', '#ffc8dd'],
  // 옷감
  pajama:    ['#18203e', '#3b5796', '#6b92d2', '#a3c4f0', '#d8ecff'],
  suit:      ['#08090f', '#191c2b', '#2c3146', '#454d66', '#6a7390'],
  shirt:     ['#3b3f56', '#9aa2b8', '#d4dae6', '#eff2f8', '#ffffff'],
  tie:       ['#2a0a14', '#7a1830', '#b82c3c', '#e05a54', '#ff8f7a'],
  raincoat:  ['#3a2408', '#a8650c', '#e6a417', '#f7d046', '#fff29a'],
  hoodie:    ['#0e1f18', '#235139', '#3e8a59', '#6cbf79', '#a8e89a'],
  pink:      ['#3a1028', '#8f3058', '#d0608a', '#f095b4', '#ffd0e0'],
  purple:    ['#1a1030', '#433070', '#6b55a8', '#9a88d0', '#cfc2f0'],
  vest:      ['#3a1408', '#a3421a', '#e2702c', '#f6a14c', '#ffd590'],
  navy:      ['#0a0e22', '#1a2550', '#2c3f80', '#4762ad', '#7392d6'],
  beige:     ['#2e2018', '#7c6248', '#b39570', '#d6bd92', '#f2e2bc'],
  cream:     ['#3a3028', '#a89880', '#dcd0b4', '#f0e8d0', '#fffbea'],
  teal:      ['#08201f', '#1b5552', '#2f8d84', '#55bfae', '#9ae8d2'],
  plum:      ['#1e0c1c', '#4e2148', '#7a3a6e', '#a8619a', '#d699c6'],
  olive:     ['#1a1c0c', '#45491e', '#6f7530', '#9aa04a', '#c8cc7a'],
  white:     ['#2c3046', '#8890aa', '#c8cede', '#e8ecf4', '#ffffff'],
  metal:     ['#121522', '#3a4056', '#6a7290', '#9ea6c0', '#d8def0'],
  bunny:     ['#3a2c3a', '#b8a0b4', '#e8dcea', '#f8f2fa', '#ffffff'],
  lip:       ['#3a1020', '#7c2a3a', '#b8505a', '#d87a7a', '#f0a4a0'],
  gold:      ['#2e1a06', '#7a4e12', '#c08a24', '#e8c050', '#fff0a0'],
};

export const IRIS = {
  brown: ['#1a0d10', '#4a2a22', '#7a4a30'],
  dark:  ['#0b0912', '#1e1a2c', '#3a3550'],
  hazel: ['#1a120a', '#5a4a1e', '#8c7a34'],
  blue:  ['#0a1020', '#24406e', '#4a78b0'],
  green: ['#0a1a12', '#2a5a3a', '#4a8c5a'],
};

// 4x4 Bayer 행렬 (디더링)
export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map(r => r.map(v => (v + 0.5) / 16 - 0.5));

export function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
