import asyncio, sys
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html'
errs=[]
async def run_session(pg, shots, tag):
    await pg.click('#go')                      # start warm-up
    await pg.screenshot(path=f'{shots}/{tag}-warm.png')
    await pg.click('#go')                      # warm-up done
    seen=set()
    for step in range(400):
        ph = await pg.evaluate('window.__lever.state.active && window.__lever.state.active.phase')
        if ph not in seen: seen.add(ph); await pg.screenshot(path=f'{shots}/{tag}-{ph}.png')
        if ph == 'intro': await pg.click('#go')
        elif ph == 'set':
            if await pg.locator('#manual').count(): await pg.click('#manual'); await pg.click('#done')
            elif await pg.locator('#pl').count(): await pg.click('#pl'); await pg.click('#done')
            elif await pg.locator('#done').count(): await pg.click('#done')
        elif ph == 'rest': await pg.click('#skip')
        elif ph == 'rate':
            await pg.click('#ef button[data-v="2"]'); await pg.click('#tq button[data-v="4"]'); await pg.click('#save')
        elif ph == 'fin': await pg.click('#fskip')
        elif ph == 'cool': await pg.click('#fin')
        elif ph == 'sum':
            await pg.screenshot(path=f'{shots}/{tag}-summary.png'); await pg.click('#ok'); return
        else: raise Exception('unexpected phase '+str(ph))
    raise Exception('session did not finish')

async def main():
    shots='/tmp/shots'
    import os; os.makedirs(shots, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{shots}/01-welcome.png')
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')"); await pg.click('#o-next')
        await pg.fill('#o-name','Hamza'); await pg.click('#o-next')
        await pg.screenshot(path=f'{shots}/02-capabilities.png')
        await pg.click('#o-next'); await pg.click('#o-next'); await pg.click('#o-next')
        await pg.wait_for_timeout(300); await pg.screenshot(path=f'{shots}/03-plan.png', full_page=True)
        await pg.click('#o-next'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{shots}/04-train.png', full_page=True)
        # session 1 (calibration week)
        await pg.click('#start'); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f'{shots}/05-checkin.png')
        await run_session(pg, shots, 's1')
        # swap flow + persistence
        await pg.reload(); await pg.wait_for_timeout(600)
        n = await pg.evaluate('window.__lever.state.sessions.length'); print('sessions after reload:', n)
        # session 2 with a swap
        await pg.evaluate('window.__lever.setDayOffset(2)')
        await pg.click('#start'); await pg.click('#go'); await pg.click('#go')
        await pg.click('#swap'); await pg.screenshot(path=f'{shots}/06-swap.png')
        await pg.click('[data-swap]')
        await pg.click('#go')
        if await pg.locator('#manual').count(): await pg.click('#manual')
        await pg.click('#done')
        await pg.click('#pl-x'); await pg.click('#q-end')
        await pg.screenshot(path=f'{shots}/06b-partial-summary.png')
        await pg.click('#ok')
        # week 2: recovery mode with pain
        await pg.evaluate('window.__lever.setDayOffset(7)')
        await pg.click('[data-mode="recovery"]'); await pg.screenshot(path=f'{shots}/07-train-recovery.png', full_page=True)
        await pg.click('#start'); await pg.click('.ck-area[data-a="wrists"]')
        await pg.screenshot(path=f'{shots}/08-checkin-pain.png')
        await run_session(pg, shots, 's3')
        # week 4: time mode
        await pg.evaluate('window.__lever.setDayOffset(23)')
        await pg.click('[data-mode="time"]'); await pg.click('[data-min="20"]')
        await pg.screenshot(path=f'{shots}/09-train-time.png', full_page=True)
        await pg.click('[data-min="30"]'); await pg.click('#start')
        await run_session(pg, shots, 's4')
        last = await pg.evaluate('JSON.stringify(window.__lever.state.sessions.at(-1).items.map(i=>[i.id,i.pair||"",i.log.length,i.sets,i.log.map(l=>[l.l,l.r])]))')
        print('superset session:', last)
        # calendar export from Program
        await pg.goto(URL+'#program/alerts'); await pg.wait_for_timeout(400)
        async with pg.expect_download() as dl: await pg.click('#s-ics')
        d0 = await dl.value; path = await d0.path(); txt = open(path).read()
        print('ics events:', txt.count('BEGIN:VEVENT'), 'alarm:', 'TRIGGER:-PT15M' in txt)
        # finish the block and start the next one
        await pg.evaluate('window.__lever.setDayOffset(43)'); await pg.goto(URL+'#train'); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{shots}/12-blockdone.png')
        await pg.click('#nextblock'); await pg.wait_for_timeout(300)
        print('block now', await pg.evaluate('window.__lever.state.block'), 'past sessions', await pg.evaluate('window.__lever.state.pastSessions.length'))
        # pages
        for h in ['train/week','train/notes','progress','progress/compare','progress/reports','progress/milestones','progress/history','explore','explore/push','program','program/plan','program/paths','program/training','program/voice','program/alerts','program/data']:
            await pg.goto(URL+'#'+h); await pg.wait_for_timeout(450)
            await pg.screenshot(path=f'{shots}/10-{h.replace("/","-")}.png', full_page=True)
        await pg.goto(URL+'#explore/squat'); await pg.wait_for_timeout(300)
        await pg.click('[data-ex="pistol"]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f'{shots}/11-sheet.png')
        st = await pg.evaluate('JSON.stringify({s:window.__lever.state.sessions.map(x=>[x.week,x.mode,x.items.map(i=>i.id+":"+i.decision.kind).join(",")]), adj: window.__lever.state.adjust, ms: window.__lever.state.milestones})')
        print(st[:1500])
        # desktop with the same data
        d = await ctx.new_page(); await d.set_viewport_size({'width':1440,'height':900})
        await d.evaluate('1') if False else None
        for h in ['train','progress/compare','explore','program/voice']:
            await d.goto(URL+'#'+h); await d.wait_for_timeout(700)
            await d.screenshot(path=f'{shots}/30-desk-{h.replace("/","-")}.png')
        await d.goto(URL+'#explore/push'); await d.wait_for_timeout(400); await d.click('[data-ex="archer_pu"]'); await d.wait_for_timeout(400)
        await d.screenshot(path=f'{shots}/31-desk-sheet.png')
        await d.goto(URL+'#train'); await d.wait_for_timeout(400); await d.click('#start'); await d.click('#go'); await d.click('#go'); await d.wait_for_timeout(300)
        await d.screenshot(path=f'{shots}/32-desk-player.png')
        await d.click('#go'); await d.wait_for_timeout(300); await d.screenshot(path=f'{shots}/33-desk-set.png')
        await pg.goto(URL+'#train'); await pg.wait_for_timeout(600); await pg.screenshot(path=f'{shots}/40-phone-train.png', full_page=True)
        d = await b.new_page(viewport={'width':1280,'height':860})
        d.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await d.goto(URL); await d.wait_for_timeout(500)
        await d.screenshot(path=f'{shots}/20-desktop-welcome.png')
        await b.close()
    print('ERRORS:', errs if errs else 'none')
asyncio.run(main())
