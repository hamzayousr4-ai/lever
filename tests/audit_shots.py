# Screenshots every screen at phone and desktop size, and lists page errors. Usage: audit_shots.py <outdir> [port]
import asyncio, sys, os
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/audit'; PORT = sys.argv[2] if len(sys.argv) > 2 else '8765'
URL = f'http://localhost:{PORT}/index.html'
os.makedirs(OUT, exist_ok=True)
async def shoot(pg, name, full=True):
    await pg.wait_for_timeout(350); await pg.screenshot(path=f'{OUT}/{name}.png', full_page=full)
async def run(b, tag, vp):
    errs = []
    ctx = await b.new_context(viewport=vp, device_scale_factor=1, color_scheme=os.environ.get('SCHEME', 'light'))
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text) if m.type == 'error' else None)
    await pg.goto(URL); await pg.wait_for_timeout(900)
    await shoot(pg, f'{tag}-ob0', False)
    await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
    for i in range(1, 7):
        if not await pg.locator('#o-next').count(): break
        await pg.click('#o-next'); await shoot(pg, f'{tag}-ob{i}')
    await pg.wait_for_timeout(500)
    if os.environ.get('THEME'): await pg.evaluate(f"document.documentElement.dataset.theme = '{os.environ['THEME']}'")
    for h in ['train', 'train/week', 'train/notes', 'progress', 'progress/overview', 'progress/compare', 'progress/reports', 'progress/milestones', 'progress/history',
              'explore', 'explore/push', 'explore/all', 'program', 'program/plan', 'program/paths', 'program/week', 'program/training', 'program/voice', 'program/alerts', 'program/parent', 'program/data', 'program/safety', 'diag']:
        await pg.evaluate(f"location.hash = '#{h}'"); await shoot(pg, f"{tag}-{h.replace('/', '_')}")
    await pg.evaluate("location.hash = '#explore'"); await pg.wait_for_timeout(300)
    t = pg.locator('.tile[data-ex], .cat').first
    await pg.evaluate("location.hash = '#explore/all'"); await pg.wait_for_timeout(300)
    await pg.locator('.tile[data-ex]').first.click(); await shoot(pg, f'{tag}-exsheet', False)
    await pg.keyboard.press('Escape')
    await pg.evaluate("location.hash = '#train'"); await pg.wait_for_timeout(300)
    await pg.click('#start'); await shoot(pg, f'{tag}-p-check', False)
    await pg.click('#go'); await shoot(pg, f'{tag}-p-warm', False)
    await pg.click('#go')
    seen = set()
    for _ in range(300):
        ph = await pg.evaluate('window.__lever.state.active && window.__lever.state.active.phase')
        if ph not in seen:
            seen.add(ph); await shoot(pg, f'{tag}-p-{ph}', False)
            if ph == 'sum': await pg.evaluate("document.querySelector('#player').scrollTop = 0"); await shoot(pg, f'{tag}-p-sum-top', False)
        if ph == 'intro': await pg.click('#go')
        elif ph == 'set':
            if await pg.locator('#manual').count(): await pg.click('#manual')
            elif await pg.locator('#pl').count(): await pg.click('#pl')
            await pg.click('#done')
        elif ph == 'rest': await pg.click('#skip')
        elif ph == 'rate': await pg.click('#ef button[data-v="2"]'); await pg.click('#tq button[data-v="4"]'); await pg.click('#save')
        elif ph == 'fin': await pg.click('#fskip')
        elif ph == 'cool': await pg.click('#fin')
        elif ph == 'sum': await pg.click('#ok'); break
        else: break
    await pg.wait_for_timeout(600); await shoot(pg, f'{tag}-after1')
    for h in ['progress', 'progress/history', 'train']:
        await pg.evaluate(f"location.hash = '#{h}'"); await shoot(pg, f"{tag}-post-{h.replace('/', '_')}")
    print(tag, 'errors:', errs or 'none')
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        await run(b, 'm', {'width': 390, 'height': 844})
        if os.environ.get('DESKTOP', '1') == '1': await run(b, 'd', {'width': 1280, 'height': 820})
        await b.close()
asyncio.run(main())
