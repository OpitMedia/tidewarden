// Capture the four judged screenshots from the real game in a desktop Chromium.
// Run on Ubuntu with Xvfb (headful Chromium): `xvfb-run -a node tools/capture.mjs`.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, statSync, readFileSync } from 'node:fs';

const base = process.env.GAME_URL || 'http://127.0.0.1:8080';
const shots = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
mkdirSync(new URL('../screenshots', import.meta.url), { recursive: true });
mkdirSync(new URL('../test-results', import.meta.url), { recursive: true });

const browser = await chromium.launch({
  headless: false,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--force-device-scale-factor=1',
    '--window-size=1280,720',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
  ],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.on('console', (m) => {
  if (m.type() === 'error') console.log(`[page error] ${m.text()}`);
});
page.on('pageerror', (e) => console.log(`[page exception] ${e.message}`));

const report = [];
for (const shot of shots) {
  const url = `${base}/${shot.query}`;
  console.log(`capturing ${shot.name} from ${url}`);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  const path = new URL(`../screenshots/${shot.name}`, import.meta.url).pathname;
  await page.screenshot({ path, type: 'jpeg', quality: 86 });
  const size = statSync(path).size;
  const dims = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
  report.push({ name: shot.name, bytes: size, viewport: dims, query: shot.query });
  console.log(`  ${shot.name}: ${size} bytes at ${dims[0]}x${dims[1]}`);
}

writeFileSync(new URL('../test-results/capture-report.json', import.meta.url), JSON.stringify(report, null, 2));
await browser.close();
console.log('capture complete');
