# Camera set end to end with the movement analysis on: reps still counted, analysis attached, #diag shows it,
# live debug overlay works, no page errors.
import asyncio, sys, json, os
from playwright.async_api import async_playwright
VIDEO = sys.argv[1] if len(sys.argv) > 1 else '/tmp/cam/pushups.y4m'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={VIDEO}', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, permissions=['camera'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(os.environ.get('BASE', 'http://localhost:8765/')); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1'); localStorage.setItem('lever.debug','1')")
        for _ in range(6): await pg.click('#o-next')
        await pg.evaluate("""(async () => { const m = await import('./js/camera.js'); window.__res = null;
          m.openCounter({ exId: 'pushup', name: 'Push-up', target: 50, uni: false }).then(r => window.__res = r); })()""")
        await pg.wait_for_timeout(30000)
        print('overlay:', (await pg.inner_text('.cam-dbg')).replace('\n', ' | '))
        await pg.screenshot(path='/tmp/cam/bio_cam.png')
        await pg.click('[data-act="done"]'); await pg.wait_for_function('window.__res', timeout=5000)
        res = json.loads(await pg.evaluate('JSON.stringify(window.__res)'))
        print('reps', res['reps'], 'bio', json.dumps(res['summary'].get('bio')))
        assert res['reps'] > 0 and res['summary'].get('bio') and res['summary']['bio']['rom']
        await pg.goto(os.environ.get('BASE', 'http://localhost:8765/') + '#diag'); await pg.wait_for_timeout(800)
        txt = await pg.inner_text('.diag'); print('diag:', txt[:600].replace('\n', ' | '))
        assert 'Push-up' in txt and 'reps measured' in txt
        await pg.screenshot(path='/tmp/cam/diag.png', full_page=True)
        print('errors:', errs or 'none'); assert not errs
        print('BIOMECH E2E PASSED'); await b.close()
asyncio.run(main())
