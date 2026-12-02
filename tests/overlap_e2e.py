# Overlap audit for the rank UI: no two text elements may intersect, and no text may spill out of its box,
# at 320 / 390 / 768 / 1280 px. Checks the Train card, the Rank tab, the session summary and the rank-up ceremony.
import asyncio, sys
from playwright.async_api import async_playwright
URL='http://localhost:8766/'
AUDIT = """(sel)=>{const roots=[...document.querySelectorAll(sel)]; const bad=[];
 for(const root of roots){
  const txt=[...root.querySelectorAll('*')].filter(e=>{ if(e.closest('svg')) return false; const cs=getComputedStyle(e); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false;
     return [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()); });
  const boxes=txt.map(e=>{const r=document.createRange(); r.selectNodeContents(e); const rs=[...r.getClientRects()].filter(b=>b.width>0&&b.height>0); return [e,rs];});
  for(let i=0;i<boxes.length;i++){ const [e]=boxes[i];
    if(e.scrollWidth>e.clientWidth+2 && getComputedStyle(e).overflowX!=='auto' && e.clientWidth>0 && getComputedStyle(e).display!=='inline') bad.push('spills: '+(e.className||e.tagName)+' "'+e.textContent.trim().slice(0,30)+'"');
    const rb=e.getBoundingClientRect(); if(rb.right>innerWidth+1||rb.left<-1){ if(!e.closest('.road,.stabs,.climb')) bad.push('offscreen: "'+e.textContent.trim().slice(0,30)+'"'); }
    for(let j=i+1;j<boxes.length;j++){ const [f]=boxes[j]; if(e.contains(f)||f.contains(e)) continue;
      for(const a of boxes[i][1]) for(const b of boxes[j][1]) if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1){ bad.push('overlap: "'+e.textContent.trim().slice(0,24)+'" x "'+f.textContent.trim().slice(0,24)+'"'); } } }
 } return [...new Set(bad)]; }"""
async def main():
    errs=[]; total=0
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        for w,h in [(320,568),(390,844),(768,1024),(1280,900)]:
            pg = await b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(400)
            await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
            for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(90)
            await pg.wait_for_timeout(3300)
            res = {}
            res['train card'] = await pg.evaluate(AUDIT, '.rankchip')
            await pg.goto(URL+'#progress/rank'); await pg.wait_for_timeout(700)
            res['rank tab'] = await pg.evaluate(AUDIT, '.rhero, .rnext, .fastlist, .road, .mlist')
            await pg.evaluate("""(()=>{const S=window.__lever.state; S.sessions.push({date:'2026-12-02',pday:0,minutes:32,items:[],week:1,templateName:'Test',mode:'full',done:true});
              S.active={phase:'sum',mode:'full',started:Date.now(),rankShown:true,sess:{templateName:'Test',items:[],est:30,notes:[]},result:{decisions:[],milestones:[],rank:{before:{total:10.6,level:11,tierIdx:1},after:{total:11.4,level:12,tierIdx:1}}}};})()""")
            await pg.goto(URL+'#progress'); await pg.goto(URL+'#train'); await pg.wait_for_timeout(300); await pg.click('#start'); await pg.wait_for_timeout(600)
            res['summary'] = await pg.evaluate(AUDIT, '.rstage')
            await pg.evaluate("window.__lever.rankUp(5, 31)"); await pg.wait_for_timeout(4800)
            res['ceremony'] = await pg.evaluate(AUDIT, '.rankup .ru-in')
            if w==390: await pg.screenshot(path='/tmp/shots/ov-ceremony.png')
            await pg.evaluate("document.getElementById('ru-ok')?.click()"); await pg.wait_for_timeout(400)
            # summary with rank notes (close the previous summary first)
            await pg.evaluate("document.getElementById('ok')?.click()"); await pg.wait_for_timeout(400)
            await pg.evaluate("""(()=>{const S=window.__lever.state; S.sessions[S.sessions.length-1].rankNotes=[{area:'Core',needId:'hollow',before:.2,after:.45,met:false,next:'Intermediate I'},{area:'Overhead',needId:'tempo_pike',before:.8,after:1,met:true,next:'Intermediate I'}]; S.active={phase:'sum',mode:'full',started:Date.now(),rankShown:true,sess:{templateName:'Test',items:[],est:30,notes:[]},result:{decisions:[],milestones:[],rank:{before:{total:10.6,level:11,tierIdx:1},after:{total:11.4,level:12,tierIdx:1}}}};})()""")
            await pg.goto(URL+'#progress'); await pg.goto(URL+'#train'); await pg.wait_for_timeout(300); await pg.click('#start'); await pg.wait_for_timeout(600)
            res['rank notes'] = await pg.evaluate(AUDIT, '.rnotes')
            await pg.evaluate("document.getElementById('ok')?.click()"); await pg.wait_for_timeout(300)
            # placement test screens
            q = await b.new_page(viewport={'width':w,'height':h})
            await q.goto(URL); await q.wait_for_timeout(300); await q.click('#o-next'); await q.wait_for_timeout(120); await q.click('#o-next'); await q.wait_for_timeout(200)
            res['test intro'] = await q.evaluate(AUDIT, '.ptest')
            await q.click('#pt-go'); await q.wait_for_timeout(200); res['test question'] = await q.evaluate(AUDIT, '.ptest')
            await q.evaluate("window.__leverFakeCam=[{reps:21,summary:{}}]"); await q.click('#pt-yes'); await q.wait_for_timeout(200)
            for _ in range(7): await q.click('#pt-no'); await q.wait_for_timeout(120)
            res['test done'] = await q.evaluate(AUDIT, '.ptest')
            for _ in range(3): await q.click('#o-next'); await q.wait_for_timeout(150)
            await q.wait_for_timeout(900); res['start rank'] = await q.evaluate(AUDIT, '.startrank, .exrow')
            await q.close()
            for k,v in res.items():
                total += len(v); print(f'{w}px {k}:', 'OK' if not v else v)
            await pg.close()
        await b.close()
    print('ISSUES:', total, '| ERRORS:', errs or 'none')
if __name__ == "__main__": asyncio.run(main())
