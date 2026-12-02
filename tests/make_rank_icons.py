# Renders the nine rank crests to 192px PNGs for notification icons (icons/rank-0.png … rank-8.png).
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome'); pg = await b.new_page(viewport={'width':400,'height':400}, device_scale_factor=1)
        await pg.goto('http://localhost:8766/'); await pg.wait_for_timeout(600)
        for k in range(9):
            await pg.evaluate("""k=>{document.body.innerHTML='<div id=ic style="width:192px;height:192px;background:transparent;display:grid;place-items:center"></div>';document.body.style.background='transparent';
              document.getElementById('ic').innerHTML=window.__lever.badge(k, k+1, 184).replace('class="bdg','style="filter:none" class="bdg');}""", k)
            await pg.wait_for_timeout(150)
            await pg.locator('#ic').screenshot(path=f'icons/rank-{k}.png', omit_background=True)
        await b.close()
asyncio.run(main())
