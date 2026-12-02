# Placement test: question flow, camera proofs (scripted results), cap at Intermediate I, rank reveal, retake,
# rank cues in sessions and coach notes; plus the real hold checker opening with Chrome's fake camera.
import asyncio
from playwright.async_api import async_playwright
URL='http://localhost:8766/'
async def onboard_to_test(pg):
    await pg.goto(URL); await pg.wait_for_timeout(400)
    await pg.click('#o-next'); await pg.wait_for_timeout(150); await pg.click('#o-next'); await pg.wait_for_timeout(250)
async def answer(pg, yes, fake=None):
    if fake is not None: await pg.evaluate(f"window.__leverFakeCam=[{fake}]")
    await pg.click('#pt-yes' if yes else '#pt-no'); await pg.wait_for_timeout(250)
async def main():
    errs=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await onboard_to_test(pg)
        print('next disabled before test:', await pg.is_disabled('#o-next'))
        await pg.screenshot(path='/tmp/shots/pt-0-intro.png')
        await pg.click('#pt-go'); await pg.wait_for_timeout(250); await pg.screenshot(path='/tmp/shots/pt-1-q.png')
        print('Q1:', await pg.inner_text('.pt-q h3'))
        await answer(pg, True, "{reps:21,l:undefined,r:undefined,summary:{}}")          # push: diamond 20 -> proven (step 3)
        print('after push:', await pg.inner_text('.pt-q h3'))
        await answer(pg, False); await answer(pg, False)                                      # legs: no, no -> base
        await answer(pg, True, "{seconds:31,passed:true}")                                   # core: hollow 30 s -> step 3
        await answer(pg, True, "{seconds:12,passed:false}")                                  # back: tabletop fails
        print('fail msg:', await pg.inner_text('.pt-msg'))
        await answer(pg, True, "{seconds:30,passed:true}")                                   # back: superman -> step 2
        await answer(pg, True, "{reps:8,summary:{}}")                                        # overhead: tempo pike -> step 2
        await pg.screenshot(path='/tmp/shots/pt-2-done.png', full_page=True)
        print('place:', await pg.evaluate('JSON.stringify(window.__lever ? null : null)'), '| next enabled:', not await pg.is_disabled('#o-next'), await pg.inner_text('#o-next'))
        for _ in range(3): await pg.click('#o-next'); await pg.wait_for_timeout(200)
        await pg.wait_for_timeout(900); await pg.screenshot(path='/tmp/shots/pt-3-reveal.png', full_page=True)
        print('reveal:', (await pg.inner_text('.startrank h2')), '|', await pg.inner_text('.startrank .small'))
        await pg.click('#o-next'); await pg.wait_for_timeout(600)
        st = await pg.evaluate("(()=>{const S=window.__lever.state,E=window.__lever.E;return ['push','squat','core','row','vpush'].map(p=>p+':'+E.currentEx(S,p)).join(' ')+' | '+E.rank(S).tier.name})()")
        print('placed:', st)
        # rank cues in today's plan + coach suggestion
        print('rank pills on plan:', await pg.locator('.pcard .pill', has_text='Rank:').count())
        # retake: legs proven now
        await pg.goto(URL+'#program/training'); await pg.wait_for_timeout(400)
        print('suggested focus hint:', await pg.locator('text=Suggested:').count())
        await pg.click('#s-retest'); await pg.wait_for_timeout(300); await pg.click('#pt-go'); await pg.wait_for_timeout(200)
        await answer(pg, False); await answer(pg, False)                                      # push no/no (keeps 3)
        await answer(pg, True, "{reps:12,l:12,r:13,summary:{}}")                              # legs split squat proven -> 3
        for _ in range(2): await answer(pg, False)
        for _ in range(2): await answer(pg, False)
        await answer(pg, False)
        print('retake msg:', await pg.inner_text('#pt2 .pt-msg'))
        await pg.click('#pt2-ok'); await pg.wait_for_timeout(5200)
        print('after retake:', await pg.evaluate("(()=>{const S=window.__lever.state,E=window.__lever.E;return E.currentEx(S,'squat')+' | '+E.rank(S).tier.name})()"), '| ceremony:', await pg.locator('.rankup').count())
        if await pg.locator('#ru-ok').count(): await pg.click('#ru-ok'); await pg.wait_for_timeout(400)
        # cap: prove everything on a fresh device
        p2 = await b.new_page(viewport={'width':390,'height':844}); p2.on('pageerror', lambda e: errs.append(str(e)))
        await onboard_to_test(p2); await p2.click('#pt-go'); await p2.wait_for_timeout(200)
        for f in ["{reps:25,summary:{}}","{reps:15,l:15,r:15,summary:{}}","{seconds:40,passed:true}","{seconds:40,passed:true}","{reps:10,summary:{}}"]: await answer(p2, True, f)
        for _ in range(3): await p2.click('#o-next'); await p2.wait_for_timeout(150)
        print('everything proven -> starting rank:', await p2.inner_text('.startrank h2'))
        # real hold checker opens with the (fake) camera and can be cancelled
        p3 = await b.new_page(viewport={'width':390,'height':844}); p3.on('pageerror', lambda e: errs.append(str(e)))
        await onboard_to_test(p3); await p3.click('#pt-go'); await p3.wait_for_timeout(200)
        await answer(p3, False); await answer(p3, False); await answer(p3, False); await answer(p3, False)
        await p3.click('#pt-yes'); await p3.wait_for_timeout(2500)
        print('hold checker opened:', await p3.locator('.cam').count(), '|', await p3.inner_text('.cam-of'), '|', await p3.inner_text('.cam-cue'))
        await p3.screenshot(path='/tmp/shots/pt-4-holdcam.png')
        await p3.click('[data-act="cancel"]'); await p3.wait_for_timeout(300); print('cancel returns to question:', await p3.locator('#pt-yes').count())
        await b.close()
    print('ERRORS:', [e for e in errs if 'Permissions policy' not in e] or 'none')
asyncio.run(main())
