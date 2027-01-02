"""Atlas UI regression checks. First: python app/build.py
Run: python app/test/ui.py [Chromium executable]
Requires Playwright; exercises both the website CSP and the packaged offline site.
"""
import asyncio
import functools
import http.server
import json
import sys
import threading
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
CSP = json.loads((ROOT / 'vercel.json').read_text())['headers'][0]['headers'][0]['value']


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def translate_path(self, path):
        if path.startswith('/brain-explorer/'):
            path = path[len('/brain-explorer'):]
        return super().translate_path(path)

    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)
        super().end_headers()


async def main():
    server = http.server.ThreadingHTTPServer(
        ('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            executable_path=sys.argv[1] if len(sys.argv) > 1 else None,
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        for packaged in (False, True):
            page = await browser.new_page(viewport={'width': 1440, 'height': 1000})
            errors, violations, external = [], [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            await page.add_init_script("""window.cspFailures=[];
                document.addEventListener('securitypolicyviolation', e =>
                cspFailures.push(e.violatedDirective + ': ' + e.blockedURI));""")
            if packaged:
                async def no_network(route):
                    external.append(route.request.url)
                    await route.abort()
                await page.route('https://**/*', no_network)
            else:
                # The existing allowlisted CDN resources are mirrored locally for
                # deterministic CI. The document still runs under the real CSP.
                await page.route('https://cdnjs.cloudflare.com/**/three.min.js',
                                 lambda r: r.fulfill(path=ROOT / 'app/android/site/three.min.js', content_type='text/javascript'))
                await page.route('https://fonts.googleapis.com/**',
                                 lambda r: r.fulfill(body='', content_type='text/css'))
            url = '/app/android/site/' if packaged else '/brain-explorer/'
            await page.goto(f'http://127.0.0.1:{server.server_port}{url}')
            await page.locator('#age.on').wait_for()
            assert await page.locator('main').evaluate('(e) => e.inert')
            await page.locator('[data-a=adult]').click()
            assert await page.locator('#stage canvas').count() == 1
            assert await page.locator('.stage-card').count() == 14
            assert await page.locator('#chips button').count() == 7
            for age in ('kid', 'teen', 'adult', 'senior'):
                await page.locator(f'[data-mode={age}]').click()
                assert await page.locator(f'[data-mode={age}]').get_attribute('aria-pressed') == 'true'
                assert await page.evaluate('document.documentElement.dataset.age') == age
                for width in (320, 390, 768, 1440):
                    await page.set_viewport_size({'width': width, 'height': 900})
                    overflow = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
                    assert overflow <= 1, (packaged, age, width, overflow)
                await page.set_viewport_size({'width': 390, 'height': 844})
                regions = await page.locator('#chips button').evaluate_all('(bs) => bs.map(b => b.dataset.r)')
                for region in regions:
                    await page.locator(f'#chips [data-r={region}]').click()
                    assert await page.locator('#panel [data-play]').count() == 2
                    assert await page.locator(f'#chips [data-r={region}]').get_attribute('aria-pressed') == 'true'
                games = await page.locator('.stage-card').evaluate_all('(bs) => bs.map(b => b.dataset.g)')
                for game in games:
                    await page.locator(f'.stage-card[data-g={game}]').click()
                    assert await page.locator('#game').get_attribute('class') == 'on'
                    assert await page.locator('#go').evaluate('(e) => e === document.activeElement')
                    await page.locator('#go').click()
                    assert await page.locator('#gbody').evaluate('(e) => e.children.length > 0')
                    overflow = await page.locator('#game').evaluate('(e) => e.scrollWidth - innerWidth')
                    assert overflow <= 1, (age, game, overflow)
                    await page.keyboard.press('Escape')
                    assert not await page.locator('#game.on').count()
                await page.locator('#rec').click()
                assert await page.locator('.rec').count() == 14
                assert await page.locator('.link').count() == 1
                if packaged and age == 'adult':
                    # A stale confirmation must not delete records minutes later.
                    wipe = page.locator('#wipe')
                    await wipe.click()
                    assert '5초 안에' in await wipe.inner_text()
                    await page.wait_for_timeout(5200)
                    assert await wipe.inner_text() == '기록 지우기'
                    assert await page.locator('.rec').count() == 14
                    # A fresh two-tap confirmation still performs the requested clear.
                    await wipe.click()
                    await wipe.click()
                    assert await page.evaluate("store.get('log', []).length") == 0
                await page.locator('#who').click()
                await page.keyboard.press('Escape')
                assert not await page.locator('#age.on').count()
                print('PASS', 'offline' if packaged else 'web CSP', age, '4 widths / 7 lobes / 14 games / records', flush=True)
            # 150% root text simulates the WebView font-scale layout contract.
            for theme in ('light', 'dark'):
                await page.evaluate("(t) => {store.set('theme', t);applyTheme()}", theme)
                assert await page.locator('#theme').get_attribute('aria-pressed') == str(theme == 'dark').lower()
                for age in ('kid', 'teen', 'adult', 'senior'):
                    await page.evaluate("(a) => setAge(a)", age)
                    await page.evaluate("""document.documentElement.style.fontSize = '';
                        document.documentElement.style.fontSize =
                            parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.5 + 'px'""")
                    for width in (320, 390, 768, 1440):
                        await page.set_viewport_size({'width': width, 'height': 900})
                        overflow = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
                        assert overflow <= 1, (packaged, theme, age, width, overflow)
                    await page.set_viewport_size({'width': 320, 'height': 900})
                    for game in games:
                        await page.evaluate('(g) => openGame(g)', game)
                        overflow = await page.locator('#game').evaluate('(e) => e.scrollWidth - innerWidth')
                        assert overflow <= 1, (theme, age, game, overflow)
                        await page.locator('#close').click()
                    await page.evaluate("openGame('motor');end(20,20)")
                    assert await page.locator('#game').evaluate('(e) => e.scrollWidth - innerWidth') <= 1
                    await page.locator('#close').click()
                    await page.locator('#rec').click()
                    assert await page.evaluate('document.documentElement.scrollWidth - innerWidth') <= 1
                await page.evaluate("document.documentElement.style.fontSize = ''")
                print('PASS', 'offline' if packaged else 'Pages subpath', theme, '150% text / all ages / all game dialogs', flush=True)
            if packaged:
                await page.evaluate("""setAge('adult');openGame('stroop');$('#go').click();
                    dispatchEvent(new Event('brain:leave'))""")
                assert await page.locator('#gstat').inner_text() == '화면을 떠나 게임이 다시 시작됐어요. 준비되면 다시 시작해 주세요.'
            await page.reload()
            assert await page.evaluate('document.documentElement.dataset.theme') == 'dark'
            assert await page.locator('#theme').get_attribute('aria-pressed') == 'true'
            await page.locator('#theme').click()
            assert await page.evaluate('document.documentElement.dataset.theme') == 'light'
            await page.evaluate("setAge('adult');intro();chips()")
            await page.locator('#xray').click()
            assert await page.locator('#xray').get_attribute('aria-pressed') == 'true'
            for view in ('side', 'top', 'front', 'back'):
                await page.locator(f'[data-v={view}]').click()
            await page.locator('#zin').click()
            await page.locator('#zout').click()
            violations = await page.evaluate('cspFailures')
            assert not errors, errors
            assert not violations, violations
            assert not external, external
            await page.close()
        # Fifty isolated persona sessions: each gets its own context and
        # varies age mode, viewport, theme and reduced-motion preference.
        for i in range(1, 51):
            width = (320, 390, 768, 1440)[(i - 1) % 4]
            context = await browser.new_context(
                viewport={'width': width, 'height': 900},
                color_scheme='dark' if i % 2 else 'light',
                reduced_motion='reduce' if i % 3 == 0 else 'no-preference')
            page = await context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            await page.route('https://cdnjs.cloudflare.com/**/three.min.js',
                             lambda r: r.fulfill(path=ROOT / 'app/android/site/three.min.js', content_type='text/javascript'))
            await page.route('https://fonts.googleapis.com/**',
                             lambda r: r.fulfill(body='', content_type='text/css'))
            await page.goto(f'http://127.0.0.1:{server.server_port}/brain-explorer/')
            await page.locator('#age.on').wait_for()
            age = ('kid', 'teen', 'adult', 'senior')[(i - 1) % 4]
            await page.locator(f'[data-a={age}]').click()
            assert await page.evaluate('document.documentElement.dataset.age') == age, (i, age)
            region_button = page.locator('#chips button').nth((i - 1) % 7)
            region = await region_button.get_attribute('data-r')
            await page.locator(f'#chips [data-r={region}]').click()
            assert await page.locator('#panel [data-play]').count() == 2, i
            game_card = page.locator('.stage-card').nth((i - 1) % 14)
            game = await game_card.get_attribute('data-g')
            if i % 4 == 0:
                # Keyboard-only profile: open a game without pointer activation.
                await game_card.focus()
                await page.keyboard.press('Enter')
            else:
                await page.locator(f'.stage-card[data-g={game}]').click()
            await page.locator('#go').wait_for()
            if i % 5 == 0:
                await page.keyboard.press('Enter')
            else:
                await page.locator('#go').click()
            assert await page.locator('#gbody').evaluate('(e) => e.children.length > 0'), i
            await page.keyboard.press('Escape')
            assert not await page.locator('#game.on').count(), i
            overflow = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
            assert overflow <= 1, (i, width, overflow)
            assert not errors, (i, errors)
            await context.close()
            if i % 10 == 0:
                print('PASS persona sessions', i, flush=True)
        await browser.close()
    server.shutdown()
    print('PASS: CSP, offline assets, WebGL, age docks, all games, responsive overflow and records')


if __name__ == '__main__':
    asyncio.run(main())
