# Landmarks from the browser runtime for every clip in a list, into the bench fixture format.
#   python3 tests/bench/webextract.py <out.json.gz> <clips.json> [port]
import asyncio, sys, json, gzip, os
from playwright.async_api import async_playwright
OUT, LIST = sys.argv[1], sys.argv[2]; PORT = sys.argv[3] if len(sys.argv) > 3 else '8765'
async def main():
    clips = json.load(open(LIST)); res = json.load(gzip.open(OUT)) if os.path.exists(OUT) else {'keep': list(range(33)), 'clips': {}}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(); await pg.goto(f'http://localhost:{PORT}/tests/bench/webextract.html'); await pg.wait_for_function('window.ready', timeout=60000)
        for c in clips:
            if c['name'] in res['clips']: continue
            url = '/tests/bench/vids/' + os.path.basename(c['path'])
            try: d = await pg.evaluate('u => extract(u)', url)
            except Exception as e: print('fail', c['name'], str(e)[:120], flush=True); continue
            d.update(ex=c['ex'], truth=c['truth']); res['clips'][c['name']] = d
            print('ok', c['name'], len(d['frames']), flush=True); json.dump(res, gzip.open(OUT, 'wt'))
        await b.close()
asyncio.run(main())
