import asyncio, importlib.util, sys
spec = importlib.util.spec_from_file_location('e2e', 'tests/e2e.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m) if False else None
from playwright.async_api import async_playwright
sys.path.insert(0,'tests')
async def main():
    src = open('tests/e2e.py').read(); ns = {}; exec(src.split('async def main')[0], ns)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':390,'height':844}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(400)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next')
        await pg.click('[data-mode="time"]'); await pg.click('[data-min="30"]'); await pg.click('#start')
        order=[]
        pg.on('console', lambda m_: None)
        await pg.click('#go'); await pg.click('#go')
        for step in range(300):
            a = await pg.evaluate('(()=>{const a=window.__lever.state.active; return a && [a.phase, a.i, a.sess && a.sess.items[a.i] && a.sess.items[a.i].id]})()')
            if not a: break
            ph, i, idd = a
            if ph=='set': order.append(idd)
            if ph=='intro': await pg.click('#go')
            elif ph=='set':
                if await pg.locator('#manual').count(): await pg.click('#manual'); await pg.click('#done')
                else: await pg.click('#done')
            elif ph=='rest': await pg.click('#skip')
            elif ph=='rate': await pg.click('#ef button[data-v="2"]'); await pg.click('#tq button[data-v="4"]'); await pg.click('#save')
            elif ph=='fin': await pg.click('#fskip')
            elif ph=='cool': await pg.click('#fin')
            elif ph=='sum': await pg.click('#ok'); break
        print('set order:', ' > '.join(order))
        print(await pg.evaluate('JSON.stringify(window.__lever.state.sessions[0].items.map(i=>[i.id,i.pair||"",i.log.length+"/"+i.sets]))'))
        print('errors', errs or 'none'); await b.close()
asyncio.run(main())
