"""Voice control in the app: every command runs through the player's real actions (no microphone needed here),
then a full spoken round trip: a fake microphone plays "Lever, add thirty seconds" during a rest, and the rest
clock grows by 30 seconds. Run with the dev server on 8765."""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/index.html'
WAV = sys.argv[1] if len(sys.argv) > 1 else None

async def onboard(pg):
    await pg.goto(URL); await pg.wait_for_timeout(500)
    await pg.evaluate("localStorage.setItem('lever.skiptest','1')"); await pg.click('#o-next'); await pg.fill('#o-name', 'Hamza'); await pg.click('#o-next')
    for _ in range(3): await pg.click('#o-next')
    await pg.wait_for_timeout(300); await pg.click('#o-next'); await pg.wait_for_timeout(600)

async def main():
    async with async_playwright() as p:
        args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
        if WAV: args.append(f'--use-file-for-fake-audio-capture={WAV}')
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=args)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}); await ctx.grant_permissions(['microphone'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await onboard(pg)
        st = lambda: pg.evaluate("(() => { const a = window.__lever.state.active; return a && { ph: a.phase, i: a.i, val: a.val, rest: a.restEnd, log: a.sess?.items[a.i]?.log.length } })()")
        cmd = lambda t: pg.evaluate("async t => { const { parse } = await import('./js/voicecmd.js'); const r = await window.__lever.voiceCommand(parse(t)); window.__lastR = r; return r ? { say: r.say, show: r.show, ask: r.confirm?.ask } : null; }", t)
        yes = lambda: pg.evaluate("async () => { const r = await window.__lastR.confirm.yes(); return r || null }")
        ok = []
        def check(name, cond, info=''): ok.append(cond); print(('ok   ' if cond else 'FAIL ') + name, info)
        await pg.evaluate("window.__lever.state.settings.handsFree = true")
        await pg.click('#start'); await pg.wait_for_timeout(800)
        check('mic indicator in the player bar', await pg.locator('#pl-vc').count() == 1)
        r = await cmd("whats next"); check('what’s next before starting', 'First up' in (r or {}).get('say', ''), r)
        r = await cmd('start workout'); await pg.wait_for_timeout(500); check('start workout → warm-up', (await st())['ph'] == 'warm')
        r = await cmd('pause'); await pg.wait_for_timeout(300); check('pause the warm-up', await pg.locator('.wu.paused').count() == 1)
        r = await cmd('resume'); await pg.wait_for_timeout(300); check('resume the warm-up', await pg.locator('.wu.paused').count() == 0)
        r = await cmd('skip exercise'); check('skip asks first', 'Yes or no' in (r or {}).get('ask', ''), r)
        await yes(); await pg.wait_for_timeout(500); check('yes → warm-up skipped', (await st())['ph'] == 'intro')
        r = await cmd('whats next'); check('what’s next on an exercise', 'sets of' in (r or {}).get('say', ''), r)
        r = await cmd('what muscles does this work'); check('muscles', 'works the' in (r or {}).get('say', ''), r)
        r = await cmd('move on'); await pg.wait_for_timeout(500); s = await st(); check('move on → set starts', s['ph'] == 'set')
        is_hold = await pg.locator('#hgo').count() > 0
        if not is_hold:
            v0 = s['val']; r = await cmd('add two reps'); await pg.wait_for_timeout(200); check('add two reps (not logged)', (await st())['val'] == v0 + 2 and (await st())['log'] == 0, r)
            r = await cmd('log twelve reps'); await pg.wait_for_timeout(500); s = await st(); check('log twelve → set logged, rest', s['ph'] == 'rest' and s['log'] == 1, s)
        else:
            r = await cmd('log thirty seconds'); await pg.wait_for_timeout(500); s = await st(); check('log thirty seconds → rest', s['ph'] == 'rest', s)
        r0 = (await st())['rest']; r = await cmd('add thirty seconds'); await pg.wait_for_timeout(200); check('add thirty seconds of rest', (await st())['rest'] - r0 == 30000, r)
        r = await cmd('how much rest is left'); check('rest left', 'seconds' in (r or {}).get('say', ''), r)
        r = await cmd('whats my target'); check('target', bool((r or {}).get('say')), r)
        r = await cmd('skip rest'); await pg.wait_for_timeout(500); check('skip rest → next set', (await st())['ph'] == 'set')
        r = await cmd('the of a'); s = await st(); check('unclear words change nothing, and say so', s['ph'] == 'set' and 'catch' in ((r or {}).get('say') or ''), r)
        r = await cmd('end workout'); check('end asks first', 'Yes or no' in (r or {}).get('ask', ''))
        check('…and nothing ended yet', (await st())['ph'] == 'set')
        r = await cmd('pause workout'); await pg.wait_for_timeout(300); check('pause the workout', await pg.locator('#q-res').count() == 1)
        r = await cmd('resume'); await pg.wait_for_timeout(300); check('resume the workout', await pg.locator('#q-res').count() == 0)
        if WAV:
            # full round trip through the microphone: get to a rest, then the fake mic says "Lever, add thirty seconds"
            if (await st())['ph'] == 'set':
                await cmd('log ten reps' if not is_hold else 'log twenty seconds'); await pg.wait_for_timeout(500)
            st0 = await st(); check('in a rest for the spoken test', st0['ph'] == 'rest')
            vs = await pg.evaluate("window.__lever.voiceControl().state"); print('   voice control state:', vs)
            got = False
            for k in range(70):
                await pg.wait_for_timeout(500)
                s = await st()
                if s['ph'] == 'rest' and s['rest'] - st0['rest'] >= 30000: got = True; break
            check('spoken “Lever, add thirty seconds” → rest +30 s', got, await pg.evaluate("window.__lever.voiceControl().state"))
        print('errors:', [e for e in errs if 'favicon' not in e][:6])
        await b.close()
        print('VOICE CONTROL E2E', 'PASSED' if all(ok) else 'FAILED')
asyncio.run(main())
