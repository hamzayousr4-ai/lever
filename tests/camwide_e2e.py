# 0.5x lens: with an iPhone-style lens list, the back camera opens the ultra-wide by deviceId, the button toggles it,
# and the front camera hides the button. Run against: node tests/devserver.mjs 8765
import asyncio, json
from playwright.async_api import async_playwright
SHIM = """(() => { const md = navigator.mediaDevices, real = md.getUserMedia.bind(md); window.__gum = [];
  md.enumerateDevices = async () => [
    { kind: 'videoinput', deviceId: 'front', label: 'Front Camera' },
    { kind: 'videoinput', deviceId: 'back', label: 'Back Camera' },
    { kind: 'videoinput', deviceId: 'uw', label: 'Back Ultra Wide Camera' },
    { kind: 'videoinput', deviceId: 'tri', label: 'Back Triple Camera' }];
  md.getUserMedia = c => { window.__gum.push(JSON.stringify(c.video)); return real({ video: true }); }; })()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, permissions=['camera'])
        await ctx.add_init_script(SHIM)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(400)
        ok = True
        def check(name, cond):
            nonlocal ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name)
        for opener in ["m.openCounter({ exId: 'pushup', name: 'Push-up', target: 5 })", "m.openHold ? m.openHold({ exId: Object.keys(window.__H)[0], name: 'Hold', seconds: 20 }) : null"]:
            await pg.evaluate("window.__gum = []")
            await pg.evaluate("""(async () => { const m = await import('./js/camera.js'); const h = await import('./js/holds.js'); window.__H = h.HOLDS; window.__p = %s; })()""" % opener)
            await pg.wait_for_timeout(800)
            if not await pg.query_selector('.cam-zoom'): print('skip (no camera screen for)', opener[:30]); continue
            check('front: 0.5x hidden', await pg.is_hidden('.cam-zoom'))
            await pg.click('.cam-flip'); await pg.wait_for_timeout(600)
            g = await pg.evaluate('window.__gum')
            check('back opens the ultra-wide by deviceId', '"exact":"uw"' in g[-1])
            check('button shows 0.5x', (await pg.inner_text('.cam-zoom')) == '0.5×' and await pg.is_visible('.cam-zoom'))
            await pg.click('.cam-zoom'); await pg.wait_for_timeout(600)
            g = await pg.evaluate('window.__gum')
            check('tap: 1x on the fixed Back Camera lens (not the self-switching virtual camera)', '"exact":"back"' in g[-1])
            check('back camera never asks for facingMode (no lens switching)', not any('environment' in x for x in g))
            check('button shows 1x and stays', (await pg.inner_text('.cam-zoom')) == '1×' and await pg.is_visible('.cam-zoom'))
            await pg.click('.cam-zoom'); await pg.wait_for_timeout(600)
            check('tap again: 0.5x', '"exact":"uw"' in (await pg.evaluate('window.__gum'))[-1])
            await pg.screenshot(path='/tmp/camwide.png')
            await pg.click('.cam-flip'); await pg.wait_for_timeout(600)
            check('front again: hidden', await pg.is_hidden('.cam-zoom'))
            await pg.click('[data-act="cancel"]'); await pg.wait_for_timeout(300)
        check('no page errors', not errs); print(errs)
        print('ALL PASS' if ok else 'SOME FAILED')
        await b.close()
asyncio.run(main())
