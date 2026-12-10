/* Headless smoke test of the flow unit tests cannot see: new game -> creator -> Begin -> play -> reload (resume) -> die -> restart -> creator -> Begin.
 * It exists because destroying the creator's preview PixiJS Application with destroy(true) once froze the game on a black screen right after "Begin".
 *
 *   npm run dev            (the test hooks window.__dw only exist in the dev server)
 *   node tools/smoke-newgame.cjs [url]        needs `playwright` resolvable from here (npm i -g playwright, or NODE_PATH)
 *
 * Exits 1 on any page error, console error, failed request or frozen game clock. */
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:5180/?q=battery';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage();
  const bad = [];
  page.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') bad.push(`console.error: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`http ${r.status()} ${r.url()}`); });
  const running = async (label) => {
    const t0 = await page.evaluate(() => window.__dw().time);
    const t1 = await page.evaluate(() => new Promise((r) => setTimeout(() => r(window.__dw().time), 1500)));
    const ok = t1 > t0; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: game clock ${t0.toFixed(2)} -> ${t1.toFixed(2)}`); if (!ok) bad.push(`${label}: game clock frozen`);
  };
  const begin = async () => { await page.getByText('Next: occupation').click(); await page.getByText('Begin').click(); await page.waitForTimeout(3000); };
  await page.goto(url, { waitUntil: 'load' }); await page.waitForTimeout(5000);
  await page.getByText('Randomize all').click(); await page.waitForTimeout(600);
  await begin(); await running('after Begin');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(5000);
  if (await page.getByText('Next: occupation').count()) bad.push('creator shown again after reload: save was not resumed');
  await running('after reload (resumed save)');
  await page.evaluate(() => { window.__dw().player.hp = -5; }); await page.waitForTimeout(2500); await page.keyboard.press('r'); await page.waitForTimeout(2500);
  await begin(); await running('after restart + Begin');
  console.log(bad.length ? `\nFAILED:\n${bad.join('\n')}` : '\nall good'); await b.close(); process.exit(bad.length ? 1 : 0);
})();
