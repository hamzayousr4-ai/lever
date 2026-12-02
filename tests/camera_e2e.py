import asyncio, sys
from playwright.async_api import async_playwright
VIDEO = sys.argv[1] if len(sys.argv) > 1 else '/tmp/cam/pushups.y4m'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={VIDEO}', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, permissions=['camera'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next')
        # open the counter exactly as the workout screen does
        await pg.evaluate("""(async () => { const m = await import('./js/camera.js'); window.__res = null;
          m.openCounter({ exId: 'pushup', name: 'Push-up', target: 5, uni: false }).then(r => window.__res = r); })()""")
        await pg.wait_for_timeout(4000); await pg.screenshot(path='/tmp/cam/c1.png')
        for t in range(14):
            await pg.wait_for_timeout(1000)
            n = await pg.inner_text('.cam-count b'); cue = await pg.inner_text('.cam-cue')
            print(f't+{t+5}s reps={n} cue={cue!r}')
        await pg.screenshot(path='/tmp/cam/c2.png')
        await pg.click('[data-act="done"]'); await pg.wait_for_timeout(300)
        print('RESULT', await pg.evaluate('JSON.stringify(window.__res)'))
        print('errors:', errs or 'none')
        await b.close()
asyncio.run(main())
