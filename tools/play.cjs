// 헤드리스 브라우저에서 게임을 진행하며 스크린샷을 찍는 점검 도구
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2', '.png':'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const out = process.argv[2] || '.';
const script = process.argv[3] || 'basic';
srv.listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 976, height: 664 } });
  pg.on('console', m => { if (m.type() !== 'log' || /error/i.test(m.text())) console.log('console:', m.type(), m.text()); });
  pg.on('pageerror', e => console.log('pageerror:', e.message));
  await pg.goto(`http://localhost:${port}/index.html`); await pg.waitForTimeout(800);
  const shot = async n => { await pg.screenshot({ path: path.join(out, n + '.png') }); console.log('shot', n); };
  await shot('01-title');
  await pg.click('#btnStart'); await pg.waitForTimeout(300); await shot('02-order');
  await pg.click('#oGo'); await pg.waitForTimeout(1500); await shot('03-tutorial');
  await pg.click('#dlgChoices .choice:nth-child(2)'); await pg.waitForTimeout(300);
  await pg.evaluate(() => { window.__game.night.speed = 6; });
  const stamp = async () => pg.evaluate(() => { const n = window.__game.night; return { clock: n.clock(), money: n.s.money, rep: n.s.rep.toFixed(1), clean: n.s.clean.toFixed(0), cust: n.customers.length, prompts: n.prompts.map(p => p.speaker.name + ':' + p.kind), alerts: n.alerts.map(a => a.text), shelves: JSON.stringify(n.s.shelves) }; });
  for (let i = 0; i < 12; i++) {
    await pg.waitForTimeout(2500);
    console.log(JSON.stringify(await stamp()));
    if (i === 3) await shot('04-mid');
    if (i === 5) { await pg.click('[data-act="floor"]'); await pg.waitForTimeout(200); await pg.evaluate(() => window.__game.night.clickTile(3, 4)); await pg.waitForTimeout(1500); await shot('05-floor'); }
    // 요청이 있으면 첫 선택지
    await pg.evaluate(() => { const n = window.__game.night; const p = n.focused(); if (p && p.kind !== 'microwave') { const c = p.choices.find(c => !c.need || !c.need(n)); n.answer(p, c.id); } else if (p) n.answer(p, 37.2); });
  }
  await pg.evaluate(() => { window.__game.night.time = 359.5; });
  await pg.waitForTimeout(1500); await shot('06-settle');
  await b.close(); srv.close();
});
