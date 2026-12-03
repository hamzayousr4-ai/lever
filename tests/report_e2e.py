# Camera "Wrong count?" flow: full model + person lock run on a real push-up video, the report reaches the server.
import asyncio, sys, json
from playwright.async_api import async_playwright
VIDEO = sys.argv[1] if len(sys.argv) > 1 else '/tmp/cam/pushups.y4m'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={VIDEO}', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, permissions=['camera'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://localhost:8765/'); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next')
        await pg.evaluate("""(async () => { const m = await import('./js/camera.js'), s = await import('./js/store.js'); window.__res = null;
          m.openCounter({ exId: 'pushup', name: 'Push-up', target: 5, uni: false, report: s.sendTrace }).then(r => window.__res = r); })()""")
        for t in range(20):
            await pg.wait_for_timeout(1000); print(t, await pg.inner_text('.cam-count b'), repr(await pg.inner_text('.cam-cue')))
        n = await pg.inner_text('.cam-count b'); print('counted', n, 'model', await pg.evaluate("import('./js/camera.js').then(m => m.poseModel())"))
        await pg.click('.cam-wrong'); await pg.wait_for_timeout(200)
        for _ in range(3): await pg.click('[data-act="rplus"]')
        await pg.screenshot(path='/tmp/cam/report.png')
        shown = await pg.inner_text('#cam-rn'); print('panel shows', shown)
        await pg.click('[data-act="rsend"]'); await pg.wait_for_function('window.__res', timeout=15000)
        res = json.loads(await pg.evaluate('JSON.stringify(window.__res)'))
        st = json.loads(await pg.evaluate("localStorage.getItem('lever.v1') || localStorage.getItem('lever')") or '{}')
        code = st.get('reportCode') or st.get('cloudCode'); print('result', res['reps'], 'corrected', res['summary'].get('corrected'), 'code', code)
        r = await pg.evaluate(f"fetch('/api/trace?code={code}').then(r => r.json())"); print('server has', len(r['reports']), 'report(s):', r['reports'][-1])
        assert r['reports'][-1]['counted'] == int(shown) - 3 and res['reps'] == int(shown) and r['reports'][-1]['actual'] == int(shown) and r['reports'][-1]['frames'] > 50
        print('errors:', errs or 'none'); assert not errs
        print('REPORT E2E PASSED'); await b.close()
asyncio.run(main())
