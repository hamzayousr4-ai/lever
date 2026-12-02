# Runs full sessions with the coach voice on and checks every spoken line came from the recordings.
import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 390, 'height': 844}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next')
        print('pack loaded:', await pg.evaluate('window.__lever.voice.hasPack()'))
        # decode check: a real clip decodes to audio
        print('decoded test line:', await pg.evaluate("""(async () => { const v = window.__lever.voice; v.unlock(); await v.say("Hey Hamza! I'm your Lever coach. Let's get to work.", true); return v.stats.pack; })()"""))
        for day, mode in [(0, 'full'), (2, 'full'), (4, 'recovery'), (16, 'time')]:
            await pg.evaluate(f'window.__lever.setDayOffset({day})')
            if mode != 'full': await pg.click(f'[data-mode="{mode}"]')
            await pg.click('#start'); await pg.click('#go'); await pg.click('#go')
            for _ in range(400):
                ph = await pg.evaluate('window.__lever.state.active && window.__lever.state.active.phase')
                if ph == 'intro':
                    if await pg.locator('#trial').count(): await pg.click('#trial')
                    else: await pg.click('#go')
                elif ph == 'set':
                    if await pg.locator('#hgo').count():                # use the real hold timer so hold lines are spoken
                        await pg.evaluate('(()=>{const a=window.__lever.state.active; a.manual=false})()')
                        await pg.click('#hgo'); await pg.wait_for_timeout(3300)
                        await pg.click('#stop') if await pg.locator('#stop').count() else None
                    elif await pg.locator('#done').count(): await pg.click('#done')
                elif ph == 'trialrate': await pg.click('#tq button[data-v="5"]')
                elif ph == 'rest': await pg.click('#skip')
                elif ph == 'rate': await pg.click('#ef button[data-v="2"]'); await pg.click('#tq button[data-v="4"]'); await pg.click('#save')
                elif ph == 'fin':
                    if await pg.locator('#fgo').count(): await pg.click('#fgo'); await pg.wait_for_timeout(400); await pg.click('#pl-x'); await pg.click('#q-res')
                    await pg.evaluate('window.__lever.state.active.finStart -= 6*60*1000'); await pg.wait_for_timeout(600)
                    if await pg.locator('#fe').count(): await pg.click('#fe button[data-v="2"]'); await pg.click('#fdone')
                elif ph == 'cool': await pg.click('#fin')
                elif ph == 'sum': await pg.click('#ok'); break
                await pg.wait_for_timeout(30)
            st = await pg.evaluate('JSON.stringify(window.__lever.voice.stats)')
            print(f'day {day} {mode}:', st[:300])
        stats = json.loads(await pg.evaluate('JSON.stringify(window.__lever.voice.stats)'))
        print('TOTAL lines from recordings:', stats['pack'], '| device fallback:', stats['fallback'], '| missing:', sorted(set(stats['misses'])))
        print('errors:', errs or 'none'); await b.close()
asyncio.run(main())
