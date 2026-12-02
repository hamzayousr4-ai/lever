# New features: session picker + rotation, undo set, personal bests, cloud backup/restore across two devices, transitions.
import asyncio, json
from playwright.async_api import async_playwright
URL='http://localhost:8766/'
async def main():
    errs=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
        A = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = await A.new_page(); pg.on('pageerror', lambda e: errs.append('A '+str(e))); pg.on('console', lambda m: errs.append('A '+m.text) if m.type=='error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(600)
        print('restore box on welcome:', await pg.locator('#c-code').count())
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(150)
        await pg.wait_for_timeout(400)
        # session picker
        up = await pg.evaluate('window.__lever.E.nextTemplate(window.__lever.state).key')
        await pg.click('#chg'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/tmp/shots/f1-picker.png')
        keys = await pg.eval_on_selector_all('[data-t]', 'els=>els.map(e=>e.dataset.t)')
        pick = [k for k in keys if k!=up][0]
        await pg.click(f'[data-t="{pick}"]'); await pg.wait_for_timeout(300)
        print('picked', pick, 'up was', up, '| card:', await pg.inner_text('.session h2'), '|', await pg.inner_text('#chg'))
        # run: check -> warm -> intro -> set -> log -> rest -> undo
        await pg.click('#start'); await pg.wait_for_timeout(200); await pg.click('#go'); await pg.wait_for_timeout(200); await pg.click('#go'); await pg.wait_for_timeout(200)
        tpl = await pg.evaluate('window.__lever.state.active.sess.template'); print('session template:', tpl)
        await pg.click('#go'); await pg.wait_for_timeout(200)
        it = 'window.__lever.state.active.sess.items[window.__lever.state.active.i]'
        if await pg.locator('#done').count():
            await pg.click('#p'); await pg.click('#done') if await pg.locator('#p').count() else None
        else:
            await pg.click('#hgo'); await pg.wait_for_timeout(4200); await pg.click('#stop')
        await pg.wait_for_timeout(300)
        print('phase after log:', await pg.evaluate('window.__lever.state.active.phase'), 'logs:', await pg.evaluate(it+'.log.length'))
        if await pg.evaluate('window.__lever.state.active.phase') == 'rest':
            await pg.screenshot(path='/tmp/shots/f2-rest-undo.png')
            await pg.click('#undo'); await pg.wait_for_timeout(300)
            print('after undo phase:', await pg.evaluate('window.__lever.state.active.phase'), 'logs:', await pg.evaluate(it+'.log.length'), 'stepper shows:', await pg.inner_text('#rv') if await pg.locator('#rv').count() else '-')
            if await pg.locator('#done').count(): await pg.click('#done')
            else: await pg.click('#hgo'); await pg.wait_for_timeout(4200); await pg.click('#stop')
            await pg.wait_for_timeout(300); print('re-logged:', await pg.evaluate(it+'.log.length'))
        # end the session now
        await pg.click('#pl-x'); await pg.click('#q-end'); await pg.wait_for_timeout(300)
        # log at least one set first if ended with nothing
        while await pg.locator('#save, #fin, #ok, #go').count():
            if await pg.locator('#ef').count():
                await pg.click('#ef [data-v="2"]'); await pg.click('#tq [data-v="4"]'); await pg.click('#save')
            elif await pg.locator('#fin').count(): await pg.click('#fin')
            elif await pg.locator('#ok').count(): await pg.click('#ok'); break
            else: await pg.click('#go')
            await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(400)
        st = await pg.evaluate('JSON.stringify({n:window.__lever.state.sessions.length, rot:window.__lever.state.rotation, next:window.__lever.E.nextTemplate(window.__lever.state).key})')
        print('after session:', st)
        await pg.goto(URL+'#progress'); await pg.wait_for_timeout(500)
        print('personal bests shown:', await pg.locator('.pb').count())
        await pg.screenshot(path='/tmp/shots/f3-progress.png', full_page=True)
        # cloud backup on device A
        await pg.goto(URL+'#program/data'); await pg.wait_for_timeout(500)
        await pg.click('#c-on'); await pg.wait_for_timeout(900)
        code = await pg.inner_text('#ccode'); print('backup code:', code, '|', await pg.inner_text('#cloudstat'))
        await pg.screenshot(path='/tmp/shots/f4-cloud.png', full_page=True)
        # change something -> auto backup
        await pg.goto(URL+'#program/training'); await pg.wait_for_timeout(300)
        await pg.fill('#s-name', 'Hamza Y'); await pg.press('#s-name', 'Tab'); await pg.wait_for_timeout(3800)
        # device B restores from the code during onboarding
        B = await b.new_context(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
        q = await B.new_page(); q.on('pageerror', lambda e: errs.append('B '+str(e)))
        await q.goto(URL); await q.wait_for_timeout(500)
        await q.fill('#c-code', code.lower().replace('-','')); await q.click('#c-get'); await q.wait_for_timeout(1000)
        print('device B:', await q.evaluate('JSON.stringify({name:window.__lever.state.profile.name, sessions:window.__lever.state.sessions.length, code:window.__lever.state.cloudCode})'), '| hash', await q.evaluate('location.hash'))
        # B trains (changes) -> A picks it up when it comes back to the foreground
        await q.goto(URL+'#program/training'); await q.wait_for_timeout(300); await q.fill('#s-name', 'Hamza B'); await q.press('#s-name','Tab'); await q.wait_for_timeout(3800)
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(900)
        print('device A after B edit:', await pg.evaluate('window.__lever.state.profile.name'))
        # bad code
        C = await b.new_context(viewport={'width':390,'height':844}); r = await C.new_page(); await r.goto(URL); await r.wait_for_timeout(400)
        await r.fill('#c-code','AAAAA-AAAAA'); await r.click('#c-get'); await r.wait_for_timeout(600); print('bad code msg:', await r.inner_text('#c-getc'))
        # transitions: drill down + back, no errors
        await pg.goto(URL+'#program'); await pg.wait_for_timeout(300)
        await pg.click('a.prow[href="#program/voice"]'); await pg.wait_for_timeout(120)
        await pg.screenshot(path='/tmp/shots/f5-mid-slide.png'); await pg.wait_for_timeout(400)
        await pg.click('.pback'); await pg.wait_for_timeout(500)
        print('back at hub:', await pg.locator('.phub').is_visible())
        # sub-tab keeps scroll position
        await pg.goto(URL+'#train'); await pg.wait_for_timeout(400)
        await pg.evaluate("document.querySelector('.subnav').scrollIntoView()"); y0 = await pg.evaluate('scrollY')
        await pg.click('.stabs a[href="#train/week"]'); await pg.wait_for_timeout(400); y1 = await pg.evaluate('scrollY')
        print('scroll kept on section tab:', y0, y1)
        await b.close()
    print('ERRORS:', errs or 'none')
asyncio.run(main())
