# Rank-up ceremony: frames through each beat, on a normal phone and an iPhone SE; overlap check at the end.
import asyncio, sys
from playwright.async_api import async_playwright
URL='http://localhost:8766/'
OVERLAP = """(()=>{const els=[...document.querySelectorAll('.rankup .ru-k,.rankup .ru-name,.rankup .ru-metal,.rankup .ru-earned,.rankup .ru-path,.rankup .ru-next,.rankup .ru-stage,.rankup .ru-actions .btn')]; const st=document.querySelector('.rankup'); if(st.scrollHeight>st.clientHeight+1) return ['content taller than screen: '+st.scrollHeight+' > '+st.clientHeight];
 const r=els.map(e=>[e.className,e.getBoundingClientRect()]); const bad=[];
 for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i][1],b=r[j][1]; if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1) bad.push(r[i][0]+' x '+r[j][0]);}
 for(const e of els){ if(!e.classList.contains('ru-stage') && e.scrollWidth>e.clientWidth+1) bad.push('overflow '+e.className); const b=e.getBoundingClientRect(); if(b.left<-1||b.right>innerWidth+1) bad.push('offscreen '+e.className);} return bad})()"""
async def main():
    errs=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        for (w,h,tag) in [(390,844,'p'),(320,568,'se')]:
            pg = await b.new_page(viewport={'width':w,'height':h}, device_scale_factor=2)
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(400)
            await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
            for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(100)
            await pg.wait_for_timeout(3300)
            await pg.evaluate("window.__lever.rankUp(4, 25)")
            t=0
            for at,name in [(200,'0'),(1100,'1charge'),(1780,'2impact'),(2500,'3name'),(4600,'4full')]:
                await pg.wait_for_timeout(at-t); t=at; await pg.screenshot(path=f'/tmp/shots/ru-{tag}-{name}.png')
            print(tag, 'overlaps:', await pg.evaluate(OVERLAP) or 'none')
            await pg.click('#ru-ok'); await pg.wait_for_timeout(500); print(tag, 'closed:', await pg.locator('.rankup').count()==0)
        await b.close()
    print('ERRORS:', errs or 'none')
asyncio.run(main())
