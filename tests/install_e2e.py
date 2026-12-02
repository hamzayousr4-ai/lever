import asyncio
from playwright.async_api import async_playwright
IOS='Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
AND='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
async def main():
    errs=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        for name, ua in [('ios',IOS),('android',AND)]:
            c = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, user_agent=ua, is_mobile=True, has_touch=True)
            pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8766/'); await pg.wait_for_timeout(700)
            print(name, 'welcome banner:', await pg.locator('.ibanner').count(), await pg.inner_text('#ib-go'))
            await pg.screenshot(path=f'/tmp/shots/i-{name}-welcome.png')
            await pg.click('#ib-go'); await pg.wait_for_timeout(400)
            await pg.screenshot(path=f'/tmp/shots/i-{name}-guide.png')
            await pg.click('#sx'); 
            await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
            for _ in range(6): await pg.click('#o-next'); await pg.wait_for_timeout(120)
            await pg.wait_for_timeout(400); print(name, 'train banner:', await pg.locator('.ibanner').count())
            await pg.click('#ib-x'); await pg.goto('http://localhost:8766/#progress'); await pg.goto('http://localhost:8766/#train'); await pg.wait_for_timeout(300)
            print(name, 'after dismiss:', await pg.locator('.ibanner').count())
        c = await b.new_context(viewport={'width':1280,'height':800}); pg = await c.new_page(); await pg.goto('http://localhost:8766/'); await pg.wait_for_timeout(500)
        print('desktop (no install prompt) banner:', await pg.locator('.ibanner').count())
        await b.close()
    print('errors', errs or 'none')
asyncio.run(main())
