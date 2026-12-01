import sys, asyncio
from playwright.async_api import async_playwright
async def main(url, out, w, h):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':int(w),'height':int(h)})
        msgs=[]
        pg.on('console', lambda m: msgs.append(m.text)); pg.on('pageerror', lambda e: msgs.append('ERR '+str(e)))
        await pg.goto(url); await pg.wait_for_timeout(800)
        await pg.screenshot(path=out, full_page=True); print('\n'.join(msgs)); await b.close()
asyncio.run(main(*sys.argv[1:]))
