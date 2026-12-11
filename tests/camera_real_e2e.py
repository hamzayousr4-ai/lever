# End to end on a real push-up video: Chrome plays it as the camera, the app's own camera screen runs the MediaPipe
# web model and the counter, and the count on screen is compared with the truth.
#   python3 tests/camera_real_e2e.py <video.y4m> <seconds> <truth> [exId]   (dev server on :8765)
import asyncio, sys, time
from playwright.async_api import async_playwright
VIDEO, SECS, TRUTH = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]); EX = sys.argv[4] if len(sys.argv) > 4 else 'pushup'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={VIDEO}', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, permissions=['camera'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(300)
        await pg.evaluate("localStorage.setItem('lever.debug','1')")
        if '--cpu' in sys.argv: await pg.evaluate("localStorage.setItem('lever.posecpu','1')")
        await pg.evaluate("""(async () => { const m = await import('./js/camera.js'); window.__res = null;
          m.openCounter({ exId: '%s', name: 'Push-up', target: 50, uni: false }).then(r => window.__res = r); })()""" % EX)
        # the clip starts when the camera opens; wait for the tracker to load first
        t0 = time.time()
        await pg.wait_for_function("document.querySelector('.cam-dbg') && /fps/.test(document.querySelector('.cam-dbg').textContent)", timeout=60000)
        load = time.time() - t0
        await pg.wait_for_timeout(int(SECS * 1000) - int(load * 1000))
        n = int(await pg.inner_text('.cam-count b')); dbg = await pg.inner_text('.cam-dbg')
        print(f'counted {n} truth {TRUTH} (tracker ready after {load:.1f} s)'); print(dbg)
        print('errors:', errs or 'none'); await b.close()
asyncio.run(main())
