# Visual tour: seeds ~3 weeks of realistic training, then screenshots every screen at phone width.
# python3 tests/tour.py [outdir] [width]
import asyncio, sys, os
from playwright.async_api import async_playwright
URL = 'http://localhost:8766/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/tour'
W = int(sys.argv[2]) if len(sys.argv) > 2 else 390
SEED = """(()=>{const L=window.__lever,E=L.E,S=L.state;
 for(let day=0; day<=19; day++){ S._dayOffset=day; if(!S.profile.days.includes((new Date(Date.now()+day*864e5)).getDay())) continue;
   const sess=E.buildSession(S,'full');
   for(const it of sess.items){ for(let k=0;k<it.sets;k++) it.log.push({v:it.target}); it.effort=2; it.tech=4; }
   if(sess.finisher) sess.finisher.log=Array(sess.finisher.rounds).fill(true);
   E.completeSession(S,sess,{score:4}); }
 S._dayOffset=20; L.setDayOffset(20); })()"""
SCREENS = ['train', 'train/week', 'train/notes', 'progress/rank', 'progress/overview', 'progress/compare', 'progress/reports',
           'progress/milestones', 'progress/history', 'explore', 'explore/push', 'program', 'program/plan', 'program/paths', 'program/training']
async def main():
    os.makedirs(OUT, exist_ok=True); errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        pg = await b.new_page(viewport={'width': W, 'height': 844}, device_scale_factor=2)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{OUT}/00-welcome.png')
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(100)
        await pg.wait_for_timeout(3500)
        await pg.evaluate("document.querySelectorAll('.rankup').forEach(e=>e.remove())")
        await pg.evaluate(SEED); await pg.wait_for_timeout(500)
        for i, s in enumerate(SCREENS, 1):
            await pg.goto(URL + '#' + s); await pg.wait_for_timeout(700)
            await pg.screenshot(path=f'{OUT}/{i:02d}-{s.replace("/", "_")}.png', full_page=True)
        await pg.goto(URL + '#train'); await pg.wait_for_timeout(400); await pg.click('#start'); await pg.wait_for_timeout(900)
        await pg.screenshot(path=f'{OUT}/90-player.png')
        await b.close()
    print('errors:', errs or 'none')
if __name__ == "__main__": asyncio.run(main())
