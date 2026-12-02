# Block focus picker, focus shown in sessions, settings, longer ladders in the exercise sheet, old saves migrate.
import asyncio, json
from playwright.async_api import async_playwright
URL='http://localhost:8766/'
async def main():
    errs=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(120)
        print('start push level:', await pg.evaluate("window.__lever.E.currentEx(window.__lever.state,'push')"))
        await pg.evaluate("window.__lever.setDayOffset(43)"); await pg.goto(URL+'#progress'); await pg.goto(URL+'#train'); await pg.wait_for_timeout(500)
        await pg.click('#nextblock'); await pg.wait_for_timeout(300); await pg.screenshot(path='/tmp/shots/b1-focus.png')
        await pg.click('[data-f="push"]'); await pg.wait_for_timeout(500)
        print('block/focus:', await pg.evaluate("[window.__lever.state.block, window.__lever.state.profile.focus]"), '| eyebrow:', await pg.inner_text('.pagehead .eyebrow'))
        print('focus pills:', await pg.locator('.pcard .pill.acc', has_text='Focus').count())
        await pg.screenshot(path='/tmp/shots/b2-train.png', full_page=True)
        await pg.goto(URL+'#program/training'); await pg.wait_for_timeout(400)
        await pg.click('[data-group="focus"] [data-v="core"]'); await pg.wait_for_timeout(300)
        print('focus changed in settings:', await pg.evaluate("window.__lever.state.profile.focus"))
        await pg.goto(URL+'#program/plan'); await pg.wait_for_timeout(300); print('plan note:', (await pg.inner_text('.pdetail')).split('Phases set')[1][:140].replace('\n',' '))
        await pg.goto(URL+'#explore/push'); await pg.wait_for_timeout(300); await pg.click('[data-ex="decline_pu"]'); await pg.wait_for_timeout(400)
        print('ladder steps in sheet:', await pg.locator('#sheet .lad i, #sheet .ladder li, #sheet .exrow').count())
        await pg.screenshot(path='/tmp/shots/b3-sheet.png', full_page=True)
        # old (v1) save migrates by exercise
        old = await pg.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('lever.v1')); delete s.ladderV; s.paths.push.idx=3; s.paths.squat.idx=4; return JSON.stringify(s)})()")
        p2 = await b.new_page(viewport={'width':390,'height':844}); p2.on('pageerror', lambda e: errs.append(str(e)))
        await p2.goto(URL); await p2.evaluate(f"localStorage.setItem('lever.v1', {json.dumps(old)})"); await p2.reload(); await p2.wait_for_timeout(600)
        print('v1 save -> push:', await p2.evaluate("window.__lever.E.currentEx(window.__lever.state,'push')"), 'squat:', await p2.evaluate("window.__lever.E.currentEx(window.__lever.state,'squat')"))
        await b.close()
    print('ERRORS:', errs or 'none')
asyncio.run(main())
