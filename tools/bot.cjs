// 하룻밤 전체를 자동으로 플레이하며 오류와 밸런스를 점검한다
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const nights = +(process.argv[2] || 2), strat = process.argv[3] || 'mix', outDir = process.argv[4];
srv.listen(0, async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 976, height: 664 } });
  let errs = 0;
  pg.on('pageerror', e => { errs++; console.log('pageerror:', e.message, e.stack); });
  pg.on('console', m => { if (m.type() === 'error') { errs++; console.log('console.error:', m.text()); } });
  await pg.goto(`http://localhost:${srv.address().port}/index.html`); await pg.waitForTimeout(500);
  await pg.click('#btnStart'); await pg.waitForTimeout(200);
  for (let n = 0; n < nights; n++) {
    await pg.click('#oGo'); await pg.waitForTimeout(300);
    await pg.evaluate(({ strat }) => {
      const g = window.__game; const N = g.night; N.speed = 8;
      window.__seen = [];
      let i = 0;
      window.__bot = setInterval(() => {
        const n = g.night; if (!n || n.ended) return;
        for (const p of [...n.prompts]) {
          if (p.kind === 'say') { if (!window.__seen.includes(p.id)) { window.__seen.push(p.id); console.log(`[${n.clock()}] ${p.speaker.name}: ${p.text}`); setTimeout(() => n.answer(p, 'next'), 400); } continue; }
          if (window.__seen.includes(p.id)) continue;
          window.__seen.push(p.id);
          let ans;
          if (p.kind === 'microwave') ans = 36 + Math.random() * 3;
          else {
            const ok = p.choices.filter(c => !c.need || !c.need(n));
            if (strat === 'first') ans = ok[0].id;
            else if (ok.find(c => c.id === 'check') && Math.random() < 0.7) ans = 'check';
            else if (p.data == null && p.text.startsWith('(어떤 상품')) ans = n.log.find(l => l.who === '노란 우비 손님')?.item || ok[0].id;
            else ans = ok[(i++) % ok.length].id;
          }
          console.log(`[${n.clock()}] ${p.speaker.name} (${p.kind}) "${String(p.text).slice(0, 40)}" -> ${ans}`);
          setTimeout(() => n.answer(p, ans), 150);
        }
        // 진열 관리
        if (n.mode === 'backroom' && !n.manager.task) {
          const empty = Object.keys(n.s.shelves).find(k => n.s.shelves[k] <= 1 && n.s.warehouse[k] > 0);
          if (empty || n.spills.length || n.trash >= 10) { n.goFloor(); n.__botT = n.t; }
        } else if (n.mode === 'floor' && !n.manager.task) {
          const sh = { onigiri: [3, 4], dosirak: [6, 4], ramen: [3, 7], water: [2, 1], coffee: [5, 1], cable: [12, 4] };
          const empty = Object.keys(n.s.shelves).find(k => n.s.shelves[k] <= 3 && n.s.warehouse[k] > 0);
          if (n.spills.length) n.clickTile(n.spills[0].x, n.spills[0].y);
          else if (n.trash >= 8) n.clickTile(13, 1);
          else if (n.kiosk.broken) n.clickTile(16, 4);
          else if (empty) n.clickTile(...sh[empty]);
          else n.goBackroom();
        }
      }, 100);
    }, { strat });
    pg.on('console', m => { if (m.type() === 'log' && m.text().startsWith('[')) console.log(m.text()); });
    for (let k = 0; k < 200; k++) {
      await pg.waitForTimeout(500);
      const done = await pg.evaluate(() => window.__game.night.ended);
      if (outDir && k === 20) await pg.screenshot({ path: path.join(outDir, `bot-n${n}.png`) });
      if (done) break;
    }
    await pg.evaluate(() => clearInterval(window.__bot));
    await pg.waitForTimeout(900);
    const st = await pg.evaluate(() => { const n = window.__game.night; const s = window.__game.save; return { day: s.day, money: s.money, rep: s.rep.toFixed(1), clean: s.clean.toFixed(0), stats: n.stats }; });
    console.log('=== NIGHT', JSON.stringify(st));
    if (outDir) await pg.screenshot({ path: path.join(outDir, `settle-n${n}.png`) });
    const next = await pg.$('#sNext'); if (!next) break;
    await next.click(); await pg.waitForTimeout(300);
  }
  console.log('errors:', errs);
  await b.close(); srv.close();
});
