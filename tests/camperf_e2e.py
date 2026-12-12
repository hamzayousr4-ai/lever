# Camera coach health on a real clip, in the browser runtime: frame rate, pose time (p50/p95), counting-engine time,
# feedback latency, landmark stability (raw vs the display smoother), memory over time, and recovery when the camera
# track dies mid-set (counting must resume on its own). Usage: camperf_e2e.py [video.y4m] [seconds]
import asyncio, sys, json, os
from playwright.async_api import async_playwright
VIDEO = sys.argv[1] if len(sys.argv) > 1 else '/tmp/cam/pu_stu3_50.y4m'
SECS = int(sys.argv[2]) if len(sys.argv) > 2 else 40
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={VIDEO}', '--enable-precise-memory-info'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, permissions=['camera']); pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(os.environ.get('BASE', 'http://localhost:8765/')); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
        for _ in range(6): await pg.click('#o-next')
        # 1. landmark stability: 240 frames straight from the tracker, raw and through the display smoother
        stab = await pg.evaluate("""(async () => {
          const P = await import('./js/pose.js'); await P.loadPose();
          const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = await navigator.mediaDevices.getUserMedia({ video: true }); await v.play();
          await new Promise(r => setTimeout(r, 800));
          const sm = new P.LandmarkSmoother(), raw = [], smo = [], J = [11, 12, 23, 24, 13, 14, 25, 26];
          for (let k = 0; k < 240; k++) { await new Promise(r => requestAnimationFrame(r)); const t = performance.now(), r = P.detectPose(v, t), lm = r && r.landmarks && r.landmarks[0];
            if (!lm) continue; raw.push(J.map(i => [lm[i].x, lm[i].y])); const s = sm.apply(lm, t); smo.push(J.map(i => [s[i].x, s[i].y])); }
          v.srcObject.getTracks().forEach(t => t.stop());
          const torso = raw.map(f => Math.hypot((f[0][0] + f[1][0]) / 2 - (f[2][0] + f[3][0]) / 2, (f[0][1] + f[1][1]) / 2 - (f[2][1] + f[3][1]) / 2)).sort((a, b) => a - b)[raw.length >> 1];
          const jit = A => { const d = []; for (let t = 2; t < A.length; t++) for (let j = 0; j < J.length; j++) d.push(Math.hypot(A[t][j][0] - 2 * A[t - 1][j][0] + A[t - 2][j][0], A[t][j][1] - 2 * A[t - 1][j][1] + A[t - 2][j][1])); d.sort((a, b) => a - b); return [d[d.length >> 1] / torso, d[Math.floor(d.length * 0.95)] / torso]; };
          return { frames: raw.length, torso, raw: jit(raw), smooth: jit(smo) }; })()""")
        print('landmark jitter (2nd difference / torso length) median, p95  raw:', [round(x * 100, 2) for x in stab['raw']], '%  smoothed:', [round(x * 100, 2) for x in stab['smooth']], '%  over', stab['frames'], 'frames')
        # 2. a real set with the full counter, memory sampled, and the camera track killed halfway
        await pg.evaluate("""(async () => { const m = await import('./js/camera.js'); window.__res = null;
          m.openCounter({ exId: 'pushup', name: 'Push-up', target: 60, uni: false }).then(r => window.__res = r); })()""")
        mem, counts, rec = [], [], None
        for s in range(SECS):
            await pg.wait_for_timeout(1000)
            mem.append(await pg.evaluate('performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null'))
            counts.append(int(await pg.inner_text('.cam-count b') or 0))
            if s == SECS // 2:
                await pg.evaluate("document.querySelector('.cam video').srcObject.getVideoTracks()[0].stop()"); killed_at = counts[-1]
                t0 = await pg.evaluate('performance.now()')
                for _ in range(100):
                    await pg.wait_for_timeout(100)
                    live = await pg.evaluate("(() => { const v = document.querySelector('.cam video'), t = v.srcObject && v.srcObject.getVideoTracks()[0]; return !!t && t.readyState === 'live' && v.readyState >= 2; })()")
                    if live: rec = round(await pg.evaluate('performance.now()') - t0); break
                cue = await pg.inner_text('.cam-cue')
        await pg.click('[data-act="done"]'); await pg.wait_for_function('window.__res', timeout=8000)
        d = json.loads(await pg.evaluate("localStorage.getItem('lever.camdiag') || localStorage.getItem('lever.diag') || '[]'") or '[]')
        d = d[0] if isinstance(d, list) and d else {}
        print('frame rate', d.get('fps'), 'fps | pose', d.get('ms50'), '/', d.get('ms95'), 'ms (p50/p95) | engine p95', d.get('eng95'), 'µs | delegate', d.get('delegate'), d.get('model'))
        if d.get('ms95') is not None: print('feedback latency (frame interval + pose p95 + engine): about', round(1000 / max(1, d['fps']) + d['ms95'] + d.get('eng95', 0) / 1000), 'ms')
        print('memory MB every second:', mem)
        print('counts:', counts)
        print('recovery: track killed at', killed_at, 'reps; camera live again after', rec, 'ms; cue during:', repr(cue), '; counting resumed:', counts[-1] > killed_at)
        grow = (mem[-1] or 0) - (mem[3] or 0) if mem[3] else None
        print('heap growth after warm-up:', grow, 'MB'); print('errors:', errs or 'none')
        assert rec is not None and rec < 3000 and counts[-1] > killed_at and not errs
        assert stab['smooth'][0] < stab['raw'][0]
        print('CAMPERF E2E PASSED')
        await b.close()
asyncio.run(main())
