// 3차 점검: 캠페인 예보, 폭우 밤(번개·누수·정전), 14일차 피날레, 결말
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(f)] }); r.end(d); }); });
const out = process.argv[2];
srv.listen(0, async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 976, height: 664 } });
  pg.on('pageerror', e => console.log('pageerror:', e.message, e.stack));
  pg.on('console', m => { if (m.type() === 'error') console.log('console.error:', m.text()); });
  await pg.goto(`http://localhost:${srv.address().port}/index.html`); await pg.waitForTimeout(500);
  await pg.click('#btnStart'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: out + '/c-day1.png' });
  // 13일차 밤을 끝낸 상태로 → 14일차 준비
  await pg.evaluate(() => { const s = window.__game.save; s.day = 13; s.money = 820000; s.rep = 84; Object.assign(s.story, { pajama: 3, suit: 3, student: 3, raincoat: 3, doll: 2, grandpa: 4, cat: 3 }); s.flags.drawing = true; window.__game.orderScreen(); });
  await pg.waitForTimeout(300); await pg.screenshot({ path: out + '/c-day14.png' });
  await pg.click('#oGo'); await pg.waitForTimeout(600);
  await pg.evaluate(() => { const n = window.__game.night; n.speed = 4; n.schedule.forEach(e => { if (!['finale', 'leak', 'outage'].includes(e.type)) e.done = true; }); n.schedule.find(e => e.type === 'leak').at = 1; n.schedule.find(e => e.type === 'outage').at = 3; n.schedule.find(e => e.type === 'finale').at = 6; n.thunderAt = 2; });
  for (let i = 0; i < 40; i++) {
    await pg.waitForTimeout(500);
    await pg.evaluate(() => { const n = window.__game.night; for (const p of [...n.prompts]) if (p.kind === 'say' || p.choices.find(c => c.id === 'breaker')) n.answer(p, p.kind === 'say' ? 'next' : 'wait'); });
    if (i === 6) await pg.screenshot({ path: out + '/c-storm.png' });
    const fl = await pg.evaluate(() => window.__game.night.flash);
    if (fl > 0.6 && !global.f) { global.f = 1; await pg.screenshot({ path: out + '/c-flash.png' }); }
    if (i === 30) await pg.screenshot({ path: out + '/c-finale.png' });
  }
  console.log(await pg.evaluate(() => JSON.stringify(window.__game.night.stats.notes)));
  await pg.evaluate(() => { window.__game.night.time = 359.9; });
  await pg.waitForTimeout(1600); await pg.screenshot({ path: out + '/c-settle.png' });
  await pg.click('#sEnd'); await pg.waitForTimeout(800); await pg.screenshot({ path: out + '/c-ending.png' });
  await pg.click('#eEndless'); await pg.waitForTimeout(400); await pg.screenshot({ path: out + '/c-endless.png' });
  await b.close(); srv.close();
});
