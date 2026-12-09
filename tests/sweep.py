# Full visual sweep: every screen, light and dark, small and large iPhone. Saves screenshots and reports
# overlapping text, text spilling out of its box, content wider than the screen, and page errors.
# python3 tests/sweep.py [outdir]
import asyncio, sys, os, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(__file__))
# like overlap_e2e's AUDIT, but an overlap only counts when the text boxes really cover each other (at least 35% of
# the smaller box's height and 6 px), so tight headings whose line boxes touch don't count
AUDIT = """(sel)=>{const roots=[...document.querySelectorAll(sel)]; const bad=[];
 const vis=e=>{ for(let x=e;x;x=x.parentElement){ const cs=getComputedStyle(x); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false; } return true; };
 for(const root of roots){
  const txt=[...root.querySelectorAll('*')].filter(e=>!e.closest('svg') && [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()) && vis(e));
  const boxes=txt.map(e=>{const r=document.createRange(); r.selectNodeContents(e); return [e,[...r.getClientRects()].filter(b=>b.width>0&&b.height>0)];});
  for(let i=0;i<boxes.length;i++){ const [e]=boxes[i]; const cs=getComputedStyle(e);
    if(e.scrollWidth>e.clientWidth+2 && !['auto','scroll'].includes(cs.overflowX) && cs.textOverflow!=='ellipsis' && e.clientWidth>0 && cs.display!=='inline') bad.push('spills: '+(e.className||e.tagName)+' "'+e.textContent.trim().slice(0,30)+'"');
    const rb=e.getBoundingClientRect(); if((rb.right>innerWidth+1||rb.left<-1) && !e.closest('.road,.stabs,.climb,.dtab,.subnav')) bad.push('offscreen: "'+e.textContent.trim().slice(0,30)+'"');
    for(let j=i+1;j<boxes.length;j++){ const [f]=boxes[j]; if(e.contains(f)||f.contains(e)) continue;
      for(const a of boxes[i][1]) for(const b of boxes[j][1]){ const ox=Math.min(a.right,b.right)-Math.max(a.left,b.left), oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
        if(ox>2&&oy>=6&&oy>=0.35*Math.min(a.height,b.height)) bad.push('overlap: "'+e.textContent.trim().slice(0,24)+'" x "'+f.textContent.trim().slice(0,24)+'"'); } } }
 } return [...new Set(bad)]; }"""
URL = os.environ.get('BASE', 'http://localhost:8766/')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/sweep'
SIZES = [('se', 375, 667), ('max', 430, 932)]
SEED = """(()=>{const L=window.__lever,E=L.E,S=L.state;
 for(let day=0; day<=19; day++){ S._dayOffset=day; if(!S.profile.days.includes((new Date(Date.now()+day*864e5)).getDay())) continue;
   const sess=E.buildSession(S,'full');
   for(const it of sess.items){ for(let k=0;k<it.sets;k++) it.log.push({v:it.target}); it.effort=2; it.tech=4; }
   if(sess.finisher) sess.finisher.log=Array(sess.finisher.rounds).fill(true);
   E.completeSession(S,sess,{score:4}); }
 S._dayOffset=20; L.setDayOffset(20); })()"""
SCREENS = ['train', 'train/week', 'train/notes', 'progress/rank', 'progress/overview', 'progress/compare', 'progress/reports',
           'progress/milestones', 'progress/history', 'explore', 'explore/push', 'explore/core', 'program', 'program/plan', 'program/paths',
           'program/week', 'program/training', 'program/voice', 'program/alerts', 'program/parent', 'program/data', 'program/safety', 'diag']
WHOLE = '#app, #player:not([hidden]), #sheet:not([hidden]), .sheet:not([hidden])'
async def main():
    os.makedirs(OUT, exist_ok=True); report = {}; errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for theme in ['light', 'dark']:
            for tag, w, h in SIZES:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, color_scheme=theme)
                pg = await ctx.new_page(); pg.on('pageerror', lambda e, k=f'{theme}-{tag}': errs.append(f'{k}: {e}'))
                n = [0]
                async def shot(name, sel=None, full=False):
                    sel = sel or await pg.evaluate("!document.querySelector('#player')?.hidden ? '#player' : document.querySelector('#sheet:not([hidden]), .sheet:not([hidden])') ? '#sheet:not([hidden]), .sheet:not([hidden])' : '#app'")
                    n[0] += 1; f = f'{OUT}/{theme}-{tag}-{n[0]:02d}-{name.replace("/", "_")}.png'
                    await pg.evaluate("document.querySelectorAll('.toast').forEach(e=>e.remove())")
                    await pg.screenshot(path=f, full_page=full)
                    issues = await pg.evaluate(AUDIT, sel)
                    wide = await pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
                    if wide: issues = issues + ['page wider than screen']
                    if issues: report[f'{theme}-{tag} {name}'] = issues
                await pg.goto(URL); await pg.evaluate("localStorage.clear()"); await pg.goto(URL); await pg.wait_for_timeout(900)
                for i in range(2):
                    await shot(f'setup{i}'); await pg.click('#o-next'); await pg.wait_for_timeout(250)
                await shot('test-intro'); await pg.click('#pt-go'); await pg.wait_for_timeout(250); await shot('test-question')
                await pg.evaluate("localStorage.setItem('lever.skiptest','1')"); await pg.goto(URL); await pg.wait_for_timeout(600)
                for i in range(6):
                    if i >= 2: await shot(f'setup{i}')
                    if not await pg.query_selector('#o-next'): break
                    await pg.click('#o-next'); await pg.wait_for_timeout(250)
                await pg.wait_for_timeout(3500); await pg.evaluate("document.querySelectorAll('.rankup').forEach(e=>e.remove())")
                await pg.evaluate(SEED); await pg.wait_for_timeout(500)
                for s in SCREENS:
                    await pg.goto(URL + '#' + s); await pg.wait_for_timeout(600); await shot(s, full=True)
                # an exercise sheet and the session picker
                await pg.goto(URL + '#explore'); await pg.wait_for_timeout(400)
                el = await pg.query_selector('[data-ex]')
                if el: await el.click(); await pg.wait_for_timeout(600); await shot('exercise-sheet'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
                # workout player, every phase, plus the pause screen
                await pg.goto(URL + '#train'); await pg.wait_for_timeout(400); await pg.click('#start'); await pg.wait_for_timeout(700)
                seen = set()
                for step in range(40):
                    ph = await pg.evaluate("(window.__lever.state.active||{}).phase || 'none'")
                    kind = await pg.evaluate("document.querySelector('#hv') ? 'hold' : document.querySelector('#rt') ? 'rest' : ''")
                    key = ph + kind
                    if key not in seen:
                        seen.add(key); await shot(f'player-{key}')
                        if ph == 'rest' and 'pause' not in seen:
                            seen.add('pause'); await pg.click('#pl-x'); await pg.wait_for_timeout(300); await shot('player-pause'); await pg.click('#q-res'); await pg.wait_for_timeout(300)
                    if ph in ('none', 'sum') and step > 2: break
                    # answer anything that has to be answered before the main button works (effort/form ratings)
                    await pg.evaluate("document.querySelectorAll('#player .ck-meter').forEach(g => { const b = g.querySelectorAll('button'); if (b.length && !g.querySelector('.on, [aria-pressed=true]')) b[Math.min(3, b.length - 1)].click(); })")
                    await pg.wait_for_timeout(100)
                    btn = await pg.query_selector('#player .btn.pri:visible:not([disabled])')
                    if not btn: break
                    await btn.click(timeout=4000); await pg.wait_for_timeout(350)
                await ctx.close()
        await b.close()
    json.dump(report, open(f'{OUT}/report.json', 'w'), indent=1)
    print('screens with issues:', len(report)); [print(' ', k, '->', v[:4]) for k, v in report.items()]
    print('page errors:', errs or 'none')
if __name__ == '__main__': asyncio.run(main())
