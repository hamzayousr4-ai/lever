# Accessibility sweep over every screen, phone size, dark and light: text contrast (WCAG AA: 4.5, or 3 for large text),
# touch targets under 24 px (WCAG 2.2 AA), controls without an accessible name, images without alt. Prints offenders per screen.
import asyncio, os, sys, json
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else '8765'
URL = f'http://localhost:{PORT}/index.html'
CHECK = r"""(() => {
  const rgb = s => { const m = s.match(/[\d.]+/g); if (!m) return [0,0,0,0]; const v = m.map(Number); return /^color\(srgb/.test(s) ? [v[0]*255, v[1]*255, v[2]*255, v[3] ?? 1] : v; };
  const lum = ([r,g,b]) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126*f(r) + .7152*f(g) + .0722*f(b); };
  const bgOf = el => { let c = [0,0,0,0], stack = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none' && !/gradient/.test(s.backgroundImage)) return null; const b = rgb(s.backgroundColor); if ((b[3] ?? 1) > 0) { stack.push(b); if ((b[3] ?? 1) >= 1) break; } }
    let out = rgb(getComputedStyle(document.documentElement).backgroundColor); for (const b of stack.reverse()) { const a = b[3] ?? 1; out = [0,1,2].map(i => b[i]*a + out[i]*(1-a)); } return out; };
  const vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > 0.2 && r.bottom > 0 && r.top < innerHeight * 3; };
  const bad = [], seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('.cam,canvas,svg,[aria-hidden=true],.demo,#splash')) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1); if (!own) continue;
    const s = getComputedStyle(el), bg = bgOf(el); if (!bg) continue;
    const fg = rgb(s.color), a = fg[3] ?? 1, op = +s.opacity; const f = [0,1,2].map(i => fg[i]*a*op + bg[i]*(1-a*op));
    const L1 = lum(f), L2 = lum(bg), cr = (Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
    const px = parseFloat(s.fontSize), large = px >= 24 || (px >= 18.6 && +s.fontWeight >= 700);
    if (el.closest('button:disabled,[disabled]')) continue;
    if (cr < (large ? 3 : 4.5)) { const k = el.textContent.trim().slice(0,30) + ' ' + cr.toFixed(2); if (!seen.has(k)) { seen.add(k); bad.push('contrast ' + cr.toFixed(2) + ': "' + el.textContent.trim().slice(0,40) + '" ' + el.className); } }
  }
  for (const el of document.querySelectorAll('button,a[href],input,select,[role=button],[role=radio],[role=tab]')) {
    if (!vis(el) || el.closest('.cam')) continue; const r = el.getBoundingClientRect();
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
    if (!inline && (r.width < 24 || r.height < 24) && el.type !== 'range' && el.type !== 'checkbox') bad.push(`target ${Math.round(r.width)}x${Math.round(r.height)}: ${el.tagName} "${(el.textContent||el.getAttribute('aria-label')||'').trim().slice(0,30)}" ${el.className}`);
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || el.closest('label')?.textContent || '').trim();
    if (!name) bad.push(`no name: ${el.tagName} ${el.className} ${el.id}`);
  }
  for (const im of document.querySelectorAll('img')) if (vis(im) && !im.hasAttribute('alt')) bad.push('img without alt: ' + im.src.slice(-40));
  return bad;
})()"""
async def main():
    total = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for theme in ['dark', 'light']:
            pg = await b.new_page(viewport={'width': 375, 'height': 667})
            await pg.goto(URL); await pg.wait_for_timeout(800)
            await pg.evaluate("localStorage.setItem('lever.skiptest','1')")
            async def sweep(name):
                nonlocal total
                await pg.wait_for_timeout(350); r = await pg.evaluate(CHECK); total += len(r)
                if r: print(f'[{theme}] {name}:', *r[:12], sep='\n   ')
            await pg.evaluate(f"document.documentElement.dataset.theme='{theme}'")
            await sweep('welcome')
            for i in range(1, 7):
                if not await pg.locator('#o-next').count(): break
                await pg.click('#o-next'); await pg.evaluate(f"document.documentElement.dataset.theme='{theme}'"); await sweep(f'onboarding {i}')
            await pg.evaluate(f"document.documentElement.dataset.theme='{theme}'")
            for h in ['train', 'progress', 'progress/overview', 'progress/compare', 'progress/reports', 'progress/milestones', 'progress/history', 'explore', 'explore/all', 'program', 'program/plan', 'program/paths', 'program/week', 'program/training', 'program/voice', 'program/alerts', 'program/parent', 'program/data', 'program/safety']:
                await pg.evaluate(f"location.hash = '#{h}'"); await sweep(h)
            await pg.evaluate("location.hash = '#explore/all'"); await pg.wait_for_timeout(300)
            await pg.locator('.tile[data-ex]').first.click(); await sweep('exercise sheet'); await pg.keyboard.press('Escape')
            await pg.evaluate("location.hash = '#train'"); await pg.wait_for_timeout(300)
            await pg.click('#start'); await sweep('check-in'); await pg.click('#go'); await sweep('warm-up'); await pg.click('#go')
            seen = set()
            for _ in range(300):
                ph = await pg.evaluate('window.__lever.state.active && window.__lever.state.active.phase')
                if ph not in seen: seen.add(ph); await sweep('player ' + str(ph))
                if ph == 'intro': await pg.click('#go')
                elif ph == 'set': await pg.click('#log') if await pg.locator('#log').count() else None
                elif ph == 'rest': await pg.click('#skip')
                elif ph == 'rate':
                    await pg.click('#ef button[data-v="2"]'); await pg.click('#tq button[data-v="4"]'); await pg.click('#save')
                elif ph == 'fin': await pg.click('#skipfin') if await pg.locator('#skipfin').count() else await pg.click('.pl-foot .btn.ghost')
                elif ph == 'cool': await pg.click('#done') if await pg.locator('#done').count() else await pg.click('.pl-foot .btn.pri')
                elif ph == 'sum' or ph is None: break
                await pg.wait_for_timeout(120)
            await pg.close()
        await b.close()
    print('A11Y ISSUES:', total)
asyncio.run(main())
