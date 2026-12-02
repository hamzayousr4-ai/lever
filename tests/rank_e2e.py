# Rank card on Train, Rank tab, and the end-of-session animation (2 levels + new rank).
import asyncio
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
        await pg.wait_for_timeout(500)
        r = await pg.evaluate("(()=>{const r=window.__lever.E.rank(window.__lever.state);return [r.level,Math.round(r.frac*100),r.tier.name,r.maxLevel]})()"); print('start rank:', r)
        await pg.screenshot(path='/tmp/shots/r1-train.png')
        await pg.click('.rankchip'); await pg.wait_for_timeout(600)
        print('rank tab hash:', await pg.evaluate('location.hash'), '| movements listed:', await pg.locator('.mrow').count(), '| ranks:', await pg.locator('.rstep').count())
        await pg.screenshot(path='/tmp/shots/r2-ranktab.png', full_page=True)
        await pg.evaluate("""(()=>{const S=window.__lever.state;
          S.sessions.push({date:'2026-12-02',pday:0,minutes:32,items:[],week:1,templateName:'Test',mode:'full',done:true});
          S.active={phase:'sum',mode:'full',started:Date.now(),sess:{templateName:'Test',items:[],est:30,notes:[]},
            result:{decisions:[],milestones:[],rank:{before:{total:10.62,level:11,tierIdx:1},after:{total:12.38,level:13,tierIdx:2}}}};})()""")
        await pg.goto(URL+'#progress'); await pg.goto(URL+'#train'); await pg.wait_for_timeout(300)
        await pg.click('#start')
        prev=0
        for t,name in [(300,'a'),(1800,'b'),(3200,'c'),(4700,'d'),(6200,'e')]:
            await pg.wait_for_timeout(t - (0 if name=='a' else prev)); prev=t
            await pg.screenshot(path=f'/tmp/shots/r3-sum-{name}.png')
        print('overlay shown:', await pg.locator('.rankup').count(), '| level now:', await pg.text_content('#rs .rs-lv'))
        await pg.click('#ru-ok'); await pg.wait_for_timeout(400)
        print('shown flag:', await pg.evaluate('window.__lever.state.active.rankShown'))
        await pg.set_viewport_size({'width':1280,'height':860}); await pg.click('#ok'); await pg.goto(URL+'#progress/rank'); await pg.wait_for_timeout(600)
        await pg.screenshot(path='/tmp/shots/r4-desk.png')
        await b.close()
    print('ERRORS:', errs or 'none')
prev=0
asyncio.run(main())
