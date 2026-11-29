// 모든 소리는 Web Audio로 직접 합성한다 (외부 음원 없음).
let ctx = null, master = null, musicGain = null, sfxGain = null, rainGain = null;
let musicTimer = null, musicOn = true, muted = false, step = 0;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.22; musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.5; sfxGain.connect(master);
  rainGain = ctx.createGain(); rainGain.gain.value = 0; rainGain.connect(master);
  startRain();
  startMusic();
}

function tone(freq, t0, dur, type = 'square', vol = 0.2, dest = sfxGain, slide = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  o.connect(g); g.connect(dest);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

function noise(t0, dur, vol, freq = 1200, dest = sfxGain) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t0);
}

export const sfx = {
  chime() { if (!ctx) return; const t = ctx.currentTime; tone(1318, t, 0.5, 'triangle', 0.25); tone(1047, t + 0.25, 0.7, 'triangle', 0.25); },
  blip() { if (!ctx) return; tone(880 + Math.random() * 60, ctx.currentTime, 0.03, 'square', 0.04); },
  alert() { if (!ctx) return; const t = ctx.currentTime; tone(988, t, 0.09, 'square', 0.12); tone(1319, t + 0.1, 0.12, 'square', 0.12); },
  coin() { if (!ctx) return; const t = ctx.currentTime; tone(1568, t, 0.06, 'square', 0.08); tone(2093, t + 0.06, 0.12, 'square', 0.08); },
  error() { if (!ctx) return; const t = ctx.currentTime; tone(160, t, 0.25, 'sawtooth', 0.15); tone(150, t + 0.28, 0.3, 'sawtooth', 0.15); },
  good() { if (!ctx) return; const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.07, 0.2, 'triangle', 0.15)); },
  bad() { if (!ctx) return; const t = ctx.currentTime; [392, 330, 262].forEach((f, i) => tone(f, t + i * 0.1, 0.22, 'triangle', 0.15)); },
  click() { if (!ctx) return; tone(660, ctx.currentTime, 0.04, 'square', 0.06); },
  mop() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.25, 0.25, 800); noise(t + 0.3, 0.25, 0.25, 700); },
  stock() { if (!ctx) return; const t = ctx.currentTime; tone(330, t, 0.06, 'square', 0.06); tone(392, t + 0.07, 0.06, 'square', 0.06); },
  hum() { if (!ctx) return; tone(110, ctx.currentTime, 0.2, 'sawtooth', 0.04); },
  ding() { if (!ctx) return; tone(2093, ctx.currentTime, 0.8, 'sine', 0.2); },
  slip() { if (!ctx) return; const t = ctx.currentTime; tone(600, t, 0.3, 'square', 0.1, sfxGain, -450); noise(t + 0.3, 0.2, 0.3, 300); },
  siren() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 3; i++) { tone(700, t + i * 0.5, 0.25, 'square', 0.06, sfxGain, 250); tone(950, t + i * 0.5 + 0.25, 0.25, 'square', 0.06, sfxGain, -250); } },
};

// 잔잔한 새벽 음악: Am7 - Fmaj7 - Cmaj7 - G6, 삼각파 아르페지오 + 부드러운 패드
const CHORDS = [
  [57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 64],
];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function startMusic() {
  const beat = 0.42;
  let next = ctx.currentTime + 0.1;
  musicTimer = setInterval(() => {
    if (!ctx) return;
    while (next < ctx.currentTime + 0.5) {
      const bar = Math.floor(step / 8) % 4, s = step % 8;
      const ch = CHORDS[bar];
      if (s === 0) {
        for (const m of ch) tone(mtof(m), next, beat * 7.5, 'sine', 0.05, musicGain);
        tone(mtof(ch[0] - 12), next, beat * 4, 'triangle', 0.12, musicGain);
      }
      if (s === 4) tone(mtof(ch[0] - 12), next, beat * 3.5, 'triangle', 0.09, musicGain);
      const arp = [0, 2, 1, 3, 2, 1, 3, 2][s];
      if ((step * 7) % 11 !== 3) tone(mtof(ch[arp] + 12), next, beat * 1.2, 'triangle', 0.06, musicGain);
      step++;
      next += beat;
    }
  }, 120);
}

function startRain() {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = last * 0.92 + (Math.random() * 2 - 1) * 0.08; d[i] = last * 3 + (Math.random() < 0.0008 ? (Math.random() - 0.5) * 2 : 0); }
  const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
  s.connect(f); f.connect(rainGain); s.start();
}

export function setRain(on) { if (rainGain) rainGain.gain.setTargetAtTime(on ? 0.35 : 0, ctx.currentTime, 1); }

export function setMusic(on) {
  musicOn = on;
  if (musicGain) musicGain.gain.setTargetAtTime(on && !muted ? 0.22 : 0, ctx.currentTime, 0.4);
}
export function isMusicOn() { return musicOn; }

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.05);
}
export function isMuted() { return muted; }
