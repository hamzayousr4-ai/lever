import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cam/pushups.y4m'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, permissions=['camera'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next')
        await pg.click('#start'); await pg.click('#go'); await pg.click('#go')
        await pg.click('#skip')                      # skip the jump block -> push-up exercise
        name = await pg.evaluate('window.__lever.state.active.sess.items[window.__lever.state.active.i].id'); print('exercise', name)
        await pg.click('#go'); await pg.wait_for_timeout(200)
        print('camera button shown:', await pg.locator('#cam').count() == 1)
        await pg.click('#cam'); await pg.wait_for_timeout(9000)
        await pg.click('[data-act="done"]'); await pg.wait_for_timeout(300)
        print('stepper after camera:', await pg.inner_text('#rv'), '|', (await pg.inner_text('.camres'))[:90])
        await pg.screenshot(path='/tmp/cam/p1.png')
        await pg.click('#done'); await pg.wait_for_timeout(200)
        print('logged set:', await pg.evaluate('JSON.stringify(window.__lever.state.active.sess.items.find(i=>i.log.length).log[0])'))
        # offline: service worker should serve the whole app
        await pg.goto('http://localhost:8765/index.html#progress'); await pg.wait_for_timeout(2500)
        sw = await pg.evaluate('navigator.serviceWorker.controller ? "controlled" : "not controlled"'); print('service worker:', sw)
        await ctx.set_offline(True)
        await pg.reload(); await pg.wait_for_timeout(1200)
        print('offline render ok:', await pg.locator('#app h1').count() > 0, '| images ok:', await pg.evaluate("[...document.images].filter(i=>i.complete&&i.naturalWidth>0).length"), 'loaded of', await pg.evaluate('document.images.length'))
        await pg.goto('http://localhost:8765/index.html#explore'); await pg.wait_for_timeout(1500)
        print('offline explore images:', await pg.evaluate("[...document.images].slice(0,20).filter(i=>i.complete&&i.naturalWidth>0).length"), 'of first 20')
        print('manifest ok:', await pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json()).then(j=>j.short_name)"))
        print('errors:', errs or 'none'); await b.close()
asyncio.run(main())
