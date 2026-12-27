// 에뮬레이터에서 앱을 실제로 써 본다. CI가 부른다: node device.mjs 결과폴더
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright-core';

const PKG = 'kr.brainexplorer.app', out = process.argv[2];
mkdirSync(out, { recursive: true });
const sh = (...a) => execFileSync('adb', ['shell', ...a], { encoding: 'utf8', maxBuffer: 1 << 27 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => writeFileSync(`${out}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 27 }));
const focus = () => sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"');
const mine = () => new RegExp(`mCurrentFocus.*${PKG.replaceAll('.', '\\.')}`).test(focus());
const until = async (what, fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`기다려도 안 됨: ${what}`); await wait(300); } };
const tapText = (re) => {
  let m = null; // 가상 기기가 느리면 화면이 늦게 뜬다
  for (let k = 0; k < 6 && !m; k += 1) {
    if (k) sh('sleep 1.5');
    m = sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml 2>/dev/null; true').match(new RegExp(`${re}[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
  }
  if (!m) throw new Error(`화면에 없음: ${re}`);
  sh(`input tap ${(+m[1] + +m[3]) / 2} ${(+m[2] + +m[4]) / 2}`);
};
const report = [];
let bad = 0;
const check = async (name, fn) => {
  if (/Application Not Responding: (?!kr\.brainexplorer\.app)/.test(focus())) try { tapText('text="Wait"'); await wait(1500); } catch { /* 가상 기기의 다른 앱이 멈춘 창만 치운다 */ }
  try { const v = await fn(); report.push(`통과  ${name}${v ? ` (${v})` : ''}`); } catch (e) {
    bad += 1; report.push(`실패  ${name}: ${String(e.message).split('\n').slice(0, 4).join(' / ')}`);
    try { shot(`fail-${bad}`); } catch { /* 화면을 못 찍어도 계속 */ }
  }
  console.log(report.at(-1)); writeFileSync(`${out}/report.txt`, report.join('\n') + '\n');
};
const stop = (e) => { console.log(e); writeFileSync(`${out}/report.txt`, `${report.join('\n')}\n실패  중단: ${e.stack}\n`); process.exit(1); };
process.on('uncaughtException', stop); process.on('unhandledRejection', stop);
const [device] = await _android.devices();
sh('settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put secure anr_show_background 0; settings put global hide_error_dialogs 1');
sh('cmd connectivity airplane-mode enable');
sh(`logcat -c; am force-stop ${PKG}; am start -W -n ${PKG}/.MainActivity`);
const attach = async () => (await device.webView({ pkg: PKG }, { timeout: 90000 })).page();
let page = await attach();
const errors = [];
const listen = () => page.on('pageerror', (e) => errors.push(e.message));
listen();
const text = () => page.evaluate(() => document.body.innerText).catch(() => '');
const has = (t) => until(t, async () => (await text()).includes(t));
const reopen = async () => {
  sh(`am force-stop ${PKG}`); await wait(2500); sh(`am start -W -n ${PKG}/.MainActivity`); await wait(2500);
  for (let k = 0; ; k += 1) { try { page = await attach(); await page.evaluate(() => document.title); break; } catch (e) { if (k > 6) throw e; await wait(1500); } }
  listen();
};
const slide = (sel, v) => page.evaluate(([s, x]) => { const r = document.querySelector(s); r.value = x; r.dispatchEvent(new Event('input', { bubbles: true })); }, [sel, v]);

await check('비행기 모드에서 켜지고 3D 뇌가 그려진다', async () => {
  await has('누가 할 건가요?'); await wait(1200); shot('01-age'); await page.locator('[data-a=adult]').click(); await has('뇌를 돌려보세요'); await wait(1500); shot('02-home');
  if (!await page.evaluate(() => !!document.querySelector('#stage canvas'))) throw new Error('3D가 없다');
  return `WebView ${(await page.evaluate(() => navigator.userAgent)).match(/Chrome\/(\d+)/)[1]}`;
});
await check('손가락으로 뇌를 돌리고 부위를 고른다', async () => {
  await page.locator('#stage').scrollIntoViewIfNeeded();
  let xml = '';
  for (let k = 0; k < 6 && !xml.includes('<hierarchy'); k += 1) {
    if (k) await wait(1000);
    sh(`rm -f /sdcard/u.xml; uiautomator dump ${k % 2 ? '--compressed ' : ''}/sdcard/u.xml >/dev/null 2>&1; true`);
    xml = sh('cat /sdcard/u.xml 2>/dev/null; true');
  }
  const bounds = xml.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  const b = await page.locator('#stage').boundingBox();
  const [vw, dpr] = await page.evaluate(() => [innerWidth, devicePixelRatio]);
  let x1 = 300, x2 = 800, y = Math.round((b.y + b.height * 0.5) * dpr);
  if (bounds && b) {
    const [left, top, right] = bounds.slice(1, 4).map(Number);
    const scale = (right - left) / vw;
    x1 = Math.round(left + (b.x + b.width * 0.25) * scale);
    x2 = Math.round(left + (b.x + b.width * 0.75) * scale);
    y = Math.round(top + (b.y + b.height * 0.5) * scale);
  }
  const a = Buffer.from(execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 1 << 27 }));
  sh(`input swipe ${x1} ${y} ${x2} ${y} 500`); await wait(900);
  if (Buffer.compare(a, Buffer.from(execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 1 << 27 }))) === 0) throw new Error('안 돌아갔다'); shot('03-turned');
  for (const [r, n] of [['hippocampus', '해마'], ['occipital', '후두엽']]) { await page.locator(`#chips [data-r=${r}]`).click(); await until(n, () => page.evaluate((t) => document.querySelector('#panel h2').textContent === t, n)); await wait(1200); shot(`04-${r}`); }
});
await check('게임 열네 가지가 모두 시작된다', async () => {
  for (const g of ['prefrontal', 'motor', 'parietal', 'speed', 'occipital', 'temporal', 'cerebellum', 'hippocampus', 'stroop', 'arrows', 'change', 'echo', 'rhythm', 'path']) { await page.evaluate((x) => openGame(x), g); await page.locator('#go').click(); await wait(1300); shot(`05-${g}`); if (!await page.evaluate(() => document.querySelector('#gbody').children.length)) throw new Error(g); await page.locator('#close').click(); await wait(200); }
});
await check('한 판을 끝까지 하면 기록이 남고, 껐다 켜도 그대로다', async () => {
  await page.evaluate(() => openGame('occipital')); await page.locator('#go').click();
  for (let i = 0; i < 10; i += 1) { await until('문제', () => page.evaluate((k) => document.querySelector('#gstat').textContent.startsWith(`${k} / 10`), i + 1)); await page.evaluate(() => { const b = [...document.querySelectorAll('.grid button')], c = b.map((x) => x.style.background); b[c.findIndex((x) => c.filter((q) => q === x).length === 1)].click(); }); }
  await has('10 / 10'); await wait(500); shot('06-end'); await reopen(); await page.locator('#rec').click(); await has('최고 2단계'); await wait(700); shot('07-records');
});
await check('앱과 웹을 열쇠로 잇는다', async () => {
  // 진짜 서버 대신 같은 규칙으로 답하는 것을 둔다
  let kept = null; const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  const say = (r, status, body) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/v1/vault', (r) => { const m = r.request().method(), b = r.request().postData() ? JSON.parse(r.request().postData()) : null;
    if (m === 'OPTIONS') return say(r, 204, {}); if (m === 'POST') { kept = { blob: b.blob, rev: 1 }; return say(r, 201, { rev: 1 }); } if (!kept) return say(r, 404, {});
    if (m === 'GET') return say(r, 200, kept); if (m === 'PUT') { kept = { blob: b.blob, rev: kept.rev + 1 }; return say(r, 200, { rev: kept.rev }); } kept = null; return say(r, 200, { ok: true }); });
   await page.locator('.link button:has-text("열쇠 만들고 켜기")').click(); await until('열쇠', () => page.locator('.link textarea').count()); await page.locator('.link').scrollIntoViewIfNeeded(); await wait(500); shot('07b-link');
  await page.evaluate(() => { cur = 'motor'; end(6, 10); closeGame(); records(); }); await until('올림', () => kept.rev > 1); await page.locator('.link button:has-text("끄기")').click(); await page.locator('.link button:has-text("정말 끌까요?")').click(); await until('지움', () => kept === null); await page.unroute('**/api/v1/vault');
});
await check('다른 앱에 다녀오면 하던 판을 처음부터 한다', async () => {
  await page.evaluate(() => openGame('cerebellum')); await page.locator('#go').click(); await wait(600); sh('input keyevent HOME'); await wait(1500); sh(`am start -n ${PKG}/.MainActivity`); await wait(1500); if (!await page.locator('#go').count()) throw new Error('이어서 돌아간다');
});
await check('뒤로 가기: 게임, 설명, 처음을 거쳐 나간다', async () => {
  sh('input keyevent BACK'); await until('게임 닫힘', () => page.evaluate(() => !document.querySelector('#game').classList.contains('on'))); await wait(500); sh('input keyevent BACK'); await has('뇌를 돌려보세요'); if (!mine()) throw new Error('너무 일찍 나갔다'); await wait(500); sh('input keyevent BACK'); await until('나감', () => !mine()); await reopen();
});
await check('알림: 세 게임을 마친 날에는 오지 않는다', async () => {
  await page.locator('#rec').click(); await page.locator('#ron').click(); await until('권한 창', () => focus().includes('permissioncontroller')); tapText('permission_allow_button"'); await until('예약', () => sh('dumpsys alarm').includes(`${PKG}.RING`));
  const ring = async () => { sh(`am broadcast -a ${PKG}.RING -n ${PKG}/.Reminder`); await wait(2500); return sh('dumpsys notification --noredact').split('Archive')[0].includes('세 게임이 기다려요'); };
  if (!await ring()) throw new Error('안 울렸다'); sh('cmd statusbar expand-notifications'); await wait(1500); shot('08-notify'); sh('cmd statusbar collapse');
  await page.evaluate(() => { for (const g of ['motor', 'temporal', 'parietal']) { cur = g; end(6, 10); } closeGame(); }); await wait(500); if (await ring()) throw new Error('마쳤는데 울렸다');
});
await check('어린이와 시니어 화면, 1.5배 글자', async () => {
  for (const a of ['kid', 'senior']) { await page.evaluate((x) => setAge(x), a); await wait(1200); shot(`09-${a}`); }
  sh('settings put system font_scale 1.5'); await wait(800); await reopen(); await wait(1000); shot('10-senior-big'); await page.evaluate(() => openGame('prefrontal')); await wait(400); shot('11-big-game');
  const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, document.querySelector('#game').scrollWidth - innerWidth)); sh('settings put system font_scale 1.0'); await wait(800); await reopen(); if (over > 1) throw new Error(`${over}px 넘침`);
});
await check('다크 실험실 모드는 나이대 변경과 재시작 후에도 유지된다', async () => {
  await page.locator('#theme').click();
  if (await page.locator('#theme').getAttribute('aria-pressed') !== 'true') throw new Error('다크 모드 선택 실패');
  await page.evaluate(() => setAge('adult')); await reopen();
  if (await page.evaluate(() => document.documentElement.dataset.theme) !== 'dark') throw new Error('다크 모드 저장 실패');
  if (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--g').trim()) !== '#171b24') throw new Error('다크 배경 실패');
  sh('settings put system font_scale 1.5'); await wait(800); await reopen();
  await page.evaluate(() => openGame('prefrontal'));
  const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, document.querySelector('#game').scrollWidth - innerWidth));
  sh('settings put system font_scale 1.0'); await wait(800); await reopen();
  if (over > 1) throw new Error(`${over}px 다크 모드 넘침`);
  await page.locator('#theme').click(); shot('12-light-guide');
});
await check('자바스크립트 오류가 없다', () => { if (errors.length) throw new Error(errors.slice(0, 5).join(' | ')); });
await check('앱이 멈추거나 꺼지지 않았다', () => {
  const m = sh('logcat -d -b crash,main,system').match(new RegExp(`(FATAL EXCEPTION[^\\n]*\\n[^\\n]*${PKG}[^\\n]*\\n[^\\n]*|ANR in ${PKG}[^\\n]*)`));
  if (m) throw new Error(m[0]);
});
sh('cmd connectivity airplane-mode disable');
await device.close();
process.exit(bad ? 1 : 0);
