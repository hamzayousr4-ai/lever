#!/usr/bin/env python3
"""Patch vosk-browser 0.0.8 (Apache-2.0) for Lever: the command model is served as two parts (Cloudflare caps files at
25 MiB), and it's cached on the device under a fixed name. Changes inside the embedded worker:
  - modelUrl may be "url1|url2#name": the parts are downloaded one after another into one archive, and the cache
    folder is named after `name` (so a later visit finds it already extracted and downloads nothing).
Usage: python3 scripts/patch-vosk.py node_modules/vosk-browser/dist/vosk.js vendor/vosk/vosk.js"""
import base64, re, sys
src = open(sys.argv[1]).read()
m = re.search(r"createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'", src); w = base64.b64decode(m.group(1)).decode('utf8')
a = 'const modelPath = storagePath + "/" + modelUrl.replace(/[\\W]/g, "_");'
assert a in w; w = w.replace(a, 'const modelPath = storagePath + "/" + (modelUrl.split("#")[1] || modelUrl).replace(/[\\W]/g, "_");')
a = 'const fullModelUrl = new URL(modelUrl, location.href.replace(/^blob:/, ""));'
assert a in w; w = w.replace(a, 'const fullModelUrl = { toString: () => modelUrl.split("#")[0].split("|").map(u => new URL(u, location.href.replace(/^blob:/, "")).href).join("|") };')
a = 'function download(url,path){return async(function*(){log(`Attempting to download from ${url}`,2);let response=yield fetch(url);if(!response.ok){throw new Error(`HTTP error! status: ${response.status}`)}const contentLength=parseInt(response.headers.get("Content-Length"));const lastSlashIdx=path.lastIndexOf("/");const dir=path.substring(0,lastSlashIdx);if(dir!==""){log(`Ensuring ${dir} is a valid directory`,2);FS.mkdirTree(dir);}log(`Writing response to ${path}, Content-Length: ${contentLength}`,2);const file=FS.open(path,"w");try{yield writeStreamToFile(response.body.getReader(),file,contentLength);}finally{FS.close(file);}})}'
assert a in w
w = w.replace(a, 'function download(url,path){return async(function*(){const lastSlashIdx=path.lastIndexOf("/");const dir=path.substring(0,lastSlashIdx);if(dir!==""){FS.mkdirTree(dir);}const file=FS.open(path,"w");try{for(const u of url.split("|")){log(`Attempting to download from ${u}`,2);let response=yield fetch(u);if(!response.ok){throw new Error(`HTTP error! status: ${response.status}`)}const contentLength=parseInt(response.headers.get("Content-Length"));yield writeStreamToFile(response.body.getReader(),file,contentLength);}}finally{FS.close(file);}})}')
src = src.replace(m.group(1), base64.b64encode(w.encode('utf8')).decode())
open(sys.argv[2], 'w').write(src)
print('patched')
