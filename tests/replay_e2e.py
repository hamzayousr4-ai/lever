# 3D replay inside the app: a camera set (real PushUpBench push-up poses, CC BY 4.0, fed in as the recording)
# shows the looping preview on the set screen, opens the full player, and is offered again during the rest.
# Needs Playwright + Chrome and the dev server: node tests/devserver.mjs 8765
import asyncio, os
from playwright.async_api import async_playwright
SHOTS = '/tmp/shots'
FEED = """(async () => {
  const { RepCounter, profileFor } = await import('./js/repcount.js');
  const { ReplayRecorder, setLastReplay } = await import('./js/replay-data.js');
  const gz = await (await fetch('tests/fixtures/real/pushupbench-poses.json.gz')).arrayBuffer();
  const F = JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  const K = F.keep, full = pts => { const a = Array.from({ length: 33 }, () => null); K.forEach((i, k) => { a[i] = pts[k]; }); return a; };
  const clip = Object.entries(F.clips).find(([n]) => n.includes('push up (on knees)'))[1];
  const rc = new RepCounter(profileFor('pushup'), { aspect: clip.aspect, exId: 'pushup' }), rr = new ReplayRecorder({ exId: 'pushup', name: 'Push-up' });
  for (const fr of clip.frames) {
    if (fr.length === 1) { rr.frame(fr[0], null, null); continue; }
    const lm = full(fr[1]).map(p => p ? { x: p[0], y: p[1], visibility: p[2] } : { x: 0, y: 0, visibility: 0 }), w = full(fr[2]).map(p => p ? { x: p[0], y: p[1], z: p[2] } : { x: NaN, y: NaN, z: NaN });
    const out = rc.update(lm, fr[0], w.map(p => Number.isNaN(p.x) ? { x: 0, y: 0, z: 0 } : p));
    rr.frame(fr[0], lm, w, 0, clip.aspect);
    if (out.event === 'rep') rr.mark(fr[0], 'rep', { cue: out.cue || '', n: rc.reps });
  }
  rr.id = 4242; setLastReplay(rr);
  window.__leverFakeCam = [{ reps: rc.reps, summary: { reps: rc.reps, clean: rc.reps, shallow: 0, line: 0, partials: 0, wrong: 0, tech: 5, bio: { rid: 4242, notes: [] } } }];
})()"""
async def main():
    os.makedirs(SHOTS, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None)
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')"); await pg.click('#o-next')
        await pg.fill('#o-name', 'Hamza')
        for _ in range(5): await pg.click('#o-next')
        await pg.wait_for_timeout(500); await pg.click('#start'); await pg.wait_for_timeout(200)
        await pg.click('#go'); await pg.click('#go')
        for step in range(60):
            ph = await pg.evaluate('window.__lever.state.active && window.__lever.state.active.phase')
            if ph == 'intro': await pg.click('#go'); continue
            if ph == 'set' and await pg.locator('#cam').count(): break
            if ph == 'set':
                if await pg.locator('#manual').count(): await pg.click('#manual'); await pg.click('#done')
                else: await pg.click('#done')
            elif ph == 'rest': await pg.click('#skip')
            elif ph == 'rate': await pg.click('#ef button[data-v="2"]'); await pg.click('#tq button[data-v="4"]'); await pg.click('#save')
            else: raise Exception('unexpected phase ' + str(ph))
        else: raise Exception('no camera rep exercise reached')
        await pg.evaluate(FEED)
        await pg.click('#cam')
        await pg.wait_for_selector('#rp-tz canvas', timeout=15000); await pg.wait_for_timeout(2500)
        await pg.locator('#rp-tz').scroll_into_view_if_needed(); await pg.screenshot(path=f'{SHOTS}/replay-set.png')
        await pg.click('#rp-tz'); await pg.wait_for_selector('.rp .rp-gl'); await pg.wait_for_timeout(5000)
        await pg.screenshot(path=f'{SHOTS}/replay-player.png')
        assert await pg.locator('.rp-tick').count() >= 8, 'rep ticks on the timeline'
        await pg.wait_for_selector('.rp-rep.on', timeout=20000)   # rep card showing
        await pg.click('.rp-best'); await pg.click('.rp-ghost'); await pg.click('.rp-view button[data-v="side"]'); await pg.click('.rp-speed button[data-s="0.25"]')
        await pg.wait_for_timeout(2500); await pg.screenshot(path=f'{SHOTS}/replay-best.png')
        box = await pg.locator('.rp-hud').bounding_box()
        await pg.mouse.move(box['x'] + 200, box['y'] + 400); await pg.mouse.down(); await pg.mouse.move(box['x'] + 80, box['y'] + 360, steps=8); await pg.mouse.up()
        await pg.wait_for_timeout(800)
        assert await pg.get_attribute('.rp-view button[data-v="side"]', 'aria-pressed') == 'false', 'dragging takes the camera'
        # save a clip of the best rep (webm in Chrome, mp4 on iPhone)
        if await pg.locator('.rp-clip').count():
            await pg.click('.rp-clip')
            await pg.wait_for_function("document.querySelector('.rp-clip') && /Share|Download/.test(document.querySelector('.rp-clip').textContent)", timeout=120000)
            print('clip:', await pg.text_content('.rp-clip'))
        await pg.click('.rp-x'); await pg.wait_for_timeout(500)
        assert await pg.locator('.rp').count() == 0, 'player closes'
        # the preview comes back after the player closes; a double tap opens only one player
        await pg.wait_for_selector('#rp-tz canvas', timeout=15000)
        await pg.dblclick('#rp-tz'); await pg.wait_for_timeout(2500)
        assert await pg.locator('.rp:not(.out)').count() == 1, 'one player at a time'
        await pg.click('.rp-x'); await pg.wait_for_timeout(500)
        await pg.click('#done'); await pg.wait_for_timeout(300)
        ph = await pg.evaluate('window.__lever.state.active.phase')
        if ph == 'rest':
            await pg.wait_for_selector('#rp-tz canvas', timeout=15000); await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f'{SHOTS}/replay-rest.png'); print('rest: replay offered')
            # iPhone often reloads the app while you're away: the replay is kept on the phone and comes back
            await pg.reload(); await pg.wait_for_timeout(2000)
            await pg.get_by_text('Resume session').click(); await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f'{SHOTS}/replay-reload.png')
            print('after reload:', await pg.evaluate("(() => { const S = window.__lever.state, a = S.active; const it = a.sess && a.sess.items[a.i]; return JSON.stringify([a.phase, !!document.getElementById('rp-tz'), it && it.log && it.log.at(-1)]).slice(0, 400); })()"))
            await pg.wait_for_selector('#rp-tz canvas', timeout=20000); print('after reload: replay still offered')
        print('errors:', errs or 'none')
        assert not errs
        await b.close()
asyncio.run(main())
