# Streak card, challenge celebration in the summary, awards shelf and the read-only parent view.
# Overlap audit at 320 and 390 px; the parent's browser must never store athlete data.
import asyncio, re
from playwright.async_api import async_playwright
from overlap_e2e import AUDIT
from tour import SEED
URL = 'http://localhost:8766/'
async def main():
    errs = []; issues = 0
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        for w in (320, 390):
            pg = await b.new_page(viewport={'width': w, 'height': 844}, device_scale_factor=2); pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
            for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(90)
            await pg.wait_for_timeout(3300); await pg.evaluate("document.querySelectorAll('.rankup').forEach(e=>e.remove())")
            await pg.evaluate(SEED); await pg.evaluate("(()=>{const S=window.__lever.state; S.medals={'2026-12-07':['full','early','clean'],'2026-12-14':['finish']}})()")
            await pg.goto(URL + '#train'); await pg.wait_for_timeout(500)
            res = {'train week card': await pg.evaluate(AUDIT, '.wkcard')}
            assert await pg.locator('.dstrip li').count() == 7
            # summary with a fresh challenge
            await pg.evaluate("""(()=>{const S=window.__lever.state; S.active={phase:'sum',mode:'full',started:Date.now(),rankShown:true,sess:{templateName:'Test',items:[],est:30,notes:[]},result:{decisions:[],milestones:[],hooks:{fresh:['early'],perfect:false,weekDone:true,weeks:4},rank:{before:{total:10.6,level:11,tierIdx:1},after:{total:11.4,level:12,tierIdx:1}}}};})()""")
            await pg.goto(URL + '#progress'); await pg.goto(URL + '#train'); await pg.wait_for_timeout(300); await pg.click('#start'); await pg.wait_for_timeout(700)
            assert 'Week complete' in await pg.inner_text('.sumhooks')
            res['summary hooks'] = await pg.evaluate(AUDIT, '.sumhooks')
            if w == 390: await pg.locator('.sumhooks').screenshot(path='/tmp/shots/hooks-summary.png')
            await pg.evaluate("document.getElementById('ok')?.click()"); await pg.wait_for_timeout(300)
            await pg.goto(URL + '#progress/milestones'); await pg.wait_for_timeout(500)
            res['awards'] = await pg.evaluate(AUDIT, '.shelf')
            assert '4' in await pg.inner_text('.shelf-h')
            if w == 390: await pg.screenshot(path='/tmp/shots/hooks-awards.png')
            # parent link
            await pg.goto(URL + '#program/parent'); await pg.wait_for_timeout(400)
            await pg.click('#pl-on'); await pg.wait_for_timeout(1500)
            link = await pg.inner_text('#plink'); m = re.search(r'#parent/([A-Z0-9-]+)', link); assert m, link
            res['parent screen'] = await pg.evaluate(AUDIT, '.pdetail')
            if w == 390: await pg.screenshot(path='/tmp/shots/hooks-parentlink.png', full_page=True)
            cx = await b.new_context(viewport={'width': w, 'height': 844}, device_scale_factor=2); q = await cx.new_page(); q.on('pageerror', lambda e: errs.append('parent: ' + str(e)))
            await q.goto(URL + '#parent/' + m.group(1)); await q.wait_for_timeout(1500)
            txt = await q.inner_text('.pview'); assert "Hamza's training" in txt and 'read only' in txt, txt[:200]
            assert await q.evaluate("localStorage.getItem('lever.v1')") is None, 'parent device stored data'
            assert await q.locator('#tabs').is_hidden()
            res['parent view'] = await q.evaluate(AUDIT, '.pview')
            if w == 390: await q.screenshot(path='/tmp/shots/hooks-parent.png', full_page=True)
            # turning the link off kills it
            await pg.click('#pl-off'); await pg.wait_for_timeout(800)
            await q.reload(); await q.wait_for_timeout(1200)
            assert 'turned off' in await q.inner_text('.pview')
            await cx.close(); await pg.close()
            for k, v in res.items(): issues += len(v); print(f'{w}px {k}:', 'OK' if not v else v)
        await b.close()
    print('ISSUES:', issues, '| ERRORS:', errs or 'none')
if __name__ == "__main__": asyncio.run(main())
