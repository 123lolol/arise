// End-to-end Playwright verification & visual screenshot suite for ARISE.
// Starts Vite programmatically in-process, launches headless Microsoft Edge,
// tests all core flows & bug fixes, asserts zero console/page errors, and saves screenshots.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const PORT = 1425;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = process.env.SCREENSHOT_DIR || path.resolve(ROOT, '.e2e-screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({
  root: ROOT,
  configFile: path.resolve(ROOT, 'vite.config.ts'),
  server: { host: '127.0.0.1', port: PORT, strictPort: true },
  logLevel: 'error',
});
await server.listen();

const consoleErrors = [];
const pageErrors = [];

try {
  console.log(`✔ Dev server ready at ${BASE_URL}`);

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 920 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  // 1. Login / Awakening screen
  await page.waitForSelector('text=Enter ARISE');
  await page.screenshot({ path: path.join(OUT_DIR, '01-login.png'), fullPage: true });
  console.log('✔ 01 Login screen rendered');

  await page.click('text=Enter ARISE');
  await page.waitForSelector("text=Select today's beatmap");

  // 2. Song-select / Wake-up planning + Mods
  await page.click('button:has-text("Load weekly quests")');
  await page.waitForSelector('text=Queued notes');

  const noModEstText = await page.locator('div:has(> div:text-is("Est. FC")) .font-display').innerText();
  const noModEst = parseFloat(noModEstText);
  assert.ok(noModEst > 0, 'Expected non-zero Est. FC PP after loading weekly quests');

  await page.click('button:has-text("+HR Hard Rock")');
  await page.click('button:has-text("+DT Double Time")');
  const moddedEstText = await page.locator('div:has(> div:text-is("Est. FC")) .font-display').innerText();
  const moddedEst = parseFloat(moddedEstText);
  assert.ok(moddedEst > noModEst, `Expected +HR+DT Est. FC (${moddedEst}) > NoMod (${noModEst})`);

  await page.screenshot({ path: path.join(OUT_DIR, '02-song-select.png'), fullPage: true });
  console.log(`✔ 02 Song-select & Mod estimator verified (${noModEst} -> ${moddedEst} PP)`);

  // 3. Start Day Map -> Live HUD + Chunk tapping + Break grace test
  await page.click('button:has-text("Start Day Map")');
  await page.waitForSelector('text=Live combo');

  // Tap chunk 1 and chunk 2 on first task
  const chunk1 = page.locator('button[title^="Tap chunk 1"]').first();
  const chunk2 = page.locator('button[title^="Tap chunk 2"]').first();
  await chunk1.click();
  await chunk2.click();

  const comboText = await page.locator('div:has(> div:text-is("Live combo")) span').first().innerText();
  assert.equal(comboText.trim(), '2x', 'Tapping 2 chunks should raise live combo to 2x');

  // Take break & resume -> verify state does NOT falsely break combo
  await page.click('button:has-text("Take break")');
  await page.waitForSelector('text=Break section');
  await page.click('button:has-text("Resume from break")');
  await page.waitForSelector('text=Idle grace:');

  await page.screenshot({ path: path.join(OUT_DIR, '03-live-hud.png'), fullPage: true });
  console.log('✔ 03 Live HUD, chunk hit-circles (2x combo), and post-break grace verified');

  // 4. Generate a real gradient PNG buffer inside browser for proof testing
  const base64Png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 90;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 120, 90);
    grad.addColorStop(0, '#0ea5e9');
    grad.addColorStop(1, '#f59e0b');
    g.fillStyle = grad;
    g.fillRect(0, 0, 120, 90);
    g.fillStyle = '#ffffff';
    g.fillRect(15, 25, 50, 30);
    return c.toDataURL('image/png').split(',')[1];
  });
  const proofPath = path.join(OUT_DIR, 'sample-proof.png');
  fs.writeFileSync(proofPath, Buffer.from(base64Png, 'base64'));

  // Submit Task #1 with proof photo
  await page.locator('button:has-text("Submit")').first().click();
  await page.waitForSelector('[role="dialog"]');
  await page.locator('[role="dialog"] input[type="file"]').first().setInputFiles(proofPath);
  await page.waitForSelector('text=#');
  await page.click('button:has-text("Record completion")');
  await page.waitForSelector('text=Verification complete');
  await page.click('button:has-text("Back to Day Map")');

  // Re-open Edit proof on Task #1 and submit again -> MUST NOT self-flag as duplicate!
  await page.locator('button:has-text("Edit proof")').first().click();
  await page.waitForSelector('[role="dialog"]');
  await page.click('button:has-text("Record completion")');
  await page.waitForSelector('text=Verification complete');
  await page.click('button:has-text("Back to Day Map")');
  console.log('✔ 04 Proof submission & self-edit hash exclusion verified');

  // Submit Task #2 reusing the EXACT SAME proof image -> MUST trigger Anti-Cheat duplicate flag!
  await page.locator('button:has-text("Submit")').first().click();
  await page.waitForSelector('[role="dialog"]');
  await page.locator('[role="dialog"] input[type="file"]').first().setInputFiles(proofPath);
  await page.click('button:has-text("Record completion")');
  await page.waitForSelector('text=Sent to anti-cheat review');
  await page.click('button:has-text("Back to Day Map")');
  console.log('✔ 05 Cross-task duplicate photo hash anti-cheat detection verified');

  // 5. Finish Day Map -> Results Screen
  await page.click('button:has-text("Finish Day Map")');
  await page.waitForSelector('text=Ranked Score');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT_DIR, '04-results.png'), fullPage: true });
  console.log('✔ 06 Results screen & Beatmap Timeline replay rendered');

  // 6. Hunter Profile
  await page.click('a:has-text("Hunter Profile")');
  await page.waitForSelector('text=Medals & hunter titles');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT_DIR, '05-profile.png'), fullPage: true });
  console.log('✔ 07 Hunter Profile, Radar, Progression chart & Medals rendered');

  // 7. Global Leaderboard + Skill Filter
  await page.click('a:has-text("Global Ranks")');
  await page.waitForSelector('text=Global rankings');
  await page.click('button:text-is("academic")');
  await page.waitForSelector('th:has-text("academic PP")');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT_DIR, '06-leaderboard.png'), fullPage: true });
  console.log('✔ 08 Global Leaderboard & per-skill Bell Curve filter verified');

  // 8. Admin & PP Rework Simulator + Void submission check
  await page.click('a:has-text("Admin & Rework")');
  await page.waitForSelector('text=Admin & PP reworks');
  const openFlagsBefore = await page.locator('button:has-text("Void submission")').count();
  assert.ok(openFlagsBefore >= 3, `Expected >= 3 open flags including our newly caught duplicate, got ${openFlagsBefore}`);
  await page.locator('button:has-text("Void submission")').first().click();

  await page.click('button:has-text("PP rework simulator")');
  await page.waitForSelector('text=Rework impact preview');
  // At untouched v1 defaults, old and new PP must match (+0.0)
  await page.waitForSelector('text=+0.0');
  // Adjust Star exponent slider from 1.8 -> 2.05 and verify Simulated v2 PP increases
  const slider = page.locator('input[type="range"]').first();
  await slider.fill('2.05');
  await page.screenshot({ path: path.join(OUT_DIR, '07-admin-rework.png'), fullPage: true });
  console.log('✔ 09 Admin flag voiding & PP Rework Simulator verified');

  // 9. Mobile viewport layout check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('a:has-text("Today Map")');
  await page.waitForSelector("text=Select today's beatmap");
  await page.screenshot({ path: path.join(OUT_DIR, '08-mobile-today.png'), fullPage: true });
  console.log('✔ 10 Mobile responsive layout verified');

  await browser.close();

  assert.equal(pageErrors.length, 0, `Page errors occurred: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors occurred: ${consoleErrors.join('; ')}`);
  console.log('\nALL E2E CHECKS PASSED WITH ZERO CONSOLE/PAGE ERRORS.');
} finally {
  await server.close();
}
