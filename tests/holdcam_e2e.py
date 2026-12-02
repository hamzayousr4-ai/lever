# Training holds timed by the camera: the button shows for checkable holds, and the result logs the set.
import asyncio
from playwright.async_api import async_playwright
URL = 'http://localhost:8766/'
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome'); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e) + ' @ ' + (e.stack or '')[:300]))
        await pg.goto(URL); await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(90)
        await pg.wait_for_timeout(3300); await pg.evaluate("document.querySelectorAll('.rankup').forEach(e=>e.remove())")
        # a session whose current item is a plank
        await pg.evaluate("""(()=>{const L=window.__lever,E=L.E,S=L.state; const s=E.buildSession(S,'full');
          const it={...s.items[0], id:'plank', pair:null, sets:2, target:30, log:[], calib:false, primer:false};
          s.items=[it]; S.active={phase:'set', i:0, mode:'full', started:Date.now(), sess:s}; })()""")
        await pg.goto(URL + '#progress'); await pg.goto(URL + '#train'); await pg.wait_for_timeout(300); await pg.click('#start'); await pg.wait_for_timeout(600)
        assert await pg.locator('#hcam').count() == 1, 'camera button on plank'
        await pg.evaluate("window.__leverFakeCam=[{seconds:24, passed:true, breaks:1}]")
        await pg.click('#hcam'); await pg.wait_for_timeout(500)
        log = await pg.evaluate("window.__lever.state.active.sess.items[0].log")
        assert log[0]['v'] == 24 and log[0]['cam']['breaks'] == 1 and log[0]['cam']['tech'] == 4, log
        print('plank set logged from camera:', log[0]['v'], 's, breaks', log[0]['cam']['breaks'])
        await b.close()
    print('ERRORS:', errs or 'none')
if __name__ == '__main__': asyncio.run(main())
