# Exercise demos in WebKit (Safari's engine) on an iPhone 13 profile, with pictures arriving slowly (150 ms each):
#  - every visible demo always shows a picture (never blank), and two poses overlap only during the brief eased
#    dissolve between them, on Train, Explore,
#    a path page, an exercise sheet and in the workout player;
#  - the clip (animated, transparent) takes over in a big viewer and actually animates;
#  - the Train session card has rounded corners from its very first frame (no square-corner flash).
# Needs: node tests/devserver.mjs 8791, and `python3 -m playwright install webkit`.
import asyncio, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8791/'
ONE = """() => [...document.querySelectorAll('.demo')].filter(d => { const r = d.getBoundingClientRect(); return d.offsetParent && r.width > 20 && r.bottom > 0 && r.top < innerHeight; })
  .filter(d => [...d.querySelectorAll('.pose img')].every(i => i.complete))   // a picture still downloading is loading, not blank
  .map(d => [...d.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth && +getComputedStyle(i).opacity > 0.5 && getComputedStyle(i).visibility === 'visible').length)"""
problems = []

async def onboard(pg):
    await pg.goto(URL); await pg.wait_for_timeout(800)
    await pg.evaluate("localStorage.setItem('lever.skiptest','1')"); await pg.click('#o-next')
    await pg.fill('#o-name', 'Hamza'); await pg.click('#o-next')
    for _ in range(3): await pg.click('#o-next')
    await pg.wait_for_timeout(300); await pg.click('#o-next'); await pg.wait_for_timeout(800)

async def one_picture(pg, tag, ms):
    blank = both = tot = 0
    for _ in range(ms // 100):
        await pg.wait_for_timeout(100); r = await pg.evaluate(ONE); tot += len(r); blank += sum(1 for x in r if x == 0); both += sum(1 for x in r if x >= 2)
    print(f'{tag}: {tot} samples, {blank} blank, {both} mid-dissolve')
    # never blank; two poses overlap only during the short eased dissolve between them (about 2 x 0.2 s per cycle)
    if blank: problems.append(f'{tag}: {blank} samples blank')
    if tot and both / tot > 0.16: problems.append(f'{tag}: two poses visible in {both} of {tot} samples (longer than the dissolve)')

async def main():
    async with async_playwright() as p:
        b = await p.webkit.launch(); dev = p.devices['iPhone 13']
        ctx = await b.new_context(**dev, record_video_dir='/tmp/wk-corner', record_video_size={'width': 390, 'height': 844})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        async def slow(r):
            await asyncio.sleep(0.15); await r.continue_()
        await pg.route('**/*.webp', lambda r: asyncio.ensure_future(slow(r)))
        await onboard(pg)
        # rounded corners from the first frame: reload, and come back from another tab, while recording
        await pg.reload(); await pg.wait_for_timeout(1500)
        await pg.click('nav >> text=Explore'); await pg.wait_for_timeout(700); await pg.click('nav >> text=Train'); await pg.wait_for_timeout(1500)
        await one_picture(pg, 'train', 3000)
        await pg.click('nav >> text=Explore'); await one_picture(pg, 'explore', 2000)
        await pg.locator('a.cat').nth(0).click(); await one_picture(pg, 'path', 2000)
        await pg.locator('[data-ex]').nth(0).click(); await one_picture(pg, 'sheet', 4000)
        vid = await pg.evaluate("[...document.querySelectorAll('#sheet .demo.vid img.cv')].length")
        a = await pg.screenshot(); await pg.wait_for_timeout(450); bb = await pg.screenshot()
        print('sheet clip playing:', vid, '| animates:', a != bb)
        if vid != 1: problems.append('sheet clip did not take over')
        if a == bb: problems.append('sheet clip not animating')
        await pg.keyboard.press('Escape'); await pg.click('nav >> text=Train'); await pg.wait_for_timeout(600)
        await pg.click('#start'); await pg.wait_for_timeout(300); await pg.click('#go'); await pg.wait_for_timeout(200); await pg.click('#go')
        await one_picture(pg, 'player', 4000)
        await ctx.close(); await b.close()
        # corners: in every recorded frame showing Train, the pixel just inside the card's top-left corner is page background
        import glob, subprocess, os
        from PIL import Image
        v = sorted(glob.glob('/tmp/wk-corner/*.webm'), key=os.path.getmtime)[-1]
        subprocess.run(['rm', '-rf', '/tmp/wk-corner/f']); os.makedirs('/tmp/wk-corner/f')
        subprocess.run(['ffmpeg', '-v', 'error', '-i', v, '-t', '8', '-vf', 'fps=25', '/tmp/wk-corner/f/%04d.png'], check=True)
        sq = seen = 0
        for f in sorted(glob.glob('/tmp/wk-corner/f/*.png')):
            im = Image.open(f).convert('RGB'); W, H = im.size
            if sum(im.getpixel((2, 2))) < 600: continue                        # splash or a dark overlay: no page to judge against
            top = next((y for y in range(0, H // 2) if sum(im.getpixel((W // 2, y))) < 200), None)   # the card's top edge, in this frame
            if top is None or sum(im.getpixel((W // 2, top + 40))) > 200: continue
            left = next((x for x in range(0, W // 2) if sum(im.getpixel((x, top + 40))) < 200), None)
            if left is None or left > 40 or sum(im.getpixel((max(0, left - 3), top + 40))) < 600: continue   # the full-width Train card, not a dark chip
            seen += 1
            if sum(im.getpixel((left + 2, top + 2))) < 300: sq += 1             # dark just inside the corner's curve = square
        print(f'corner frames: {seen} with the card on screen, {sq} with a square corner')
        if sq: problems.append(f'{sq} frames with square corners')
        if errs: problems.append('errors: ' + '; '.join(errs[:5]))
    print('PROBLEMS:', problems or 'none')
    sys.exit(1 if problems else 0)
asyncio.run(main())
