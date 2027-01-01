#!/usr/bin/env node
import {createServer} from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetRoot = join(root,'.build',process.argv.includes('--standard')?'packdown-web':'packdown-web-embedded','assets');
const chrome = process.env.CHROME_BIN || (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : ['chromium', 'chromium-browser', 'google-chrome'].find(bin => spawnSync('which',[bin]).status === 0));
if (!chrome) throw new Error('Set CHROME_BIN to a Chrome or Chromium executable.');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = await mkdtemp(join(tmpdir(), 'packdown-browser-'));
const server = createServer(async (request,response) => {
    const path = new URL(request.url,'http://localhost').pathname;
    if (!/^\/(assets\/|Tests\/Browser\/|demo\.html$|packdown\.svg$)/.test(path)) {
        response.writeHead(404).end(); return;
    }
    const file = path.startsWith('/assets/') ? resolve(assetRoot,path.slice(8)) : resolve(root,'.'+path);
    if (!file.startsWith(root+'/')) { response.writeHead(404).end(); return; }
    const ext = file.split('.').pop();
    try {
        const data = await readFile(file);
        response.writeHead(200,{'Content-Type':({html:'text/html',js:'text/javascript',wasm:'application/wasm',svg:'image/svg+xml'})[ext] || 'application/octet-stream'});
        response.end(data);
    } catch { response.writeHead(404).end(); }
});
let browser;
try {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    const origin = 'http://127.0.0.1:'+server.address().port;
    browser = spawn(chrome,['--headless','--no-first-run','--no-default-browser-check','--disable-background-networking','--window-size=1200,900','--remote-debugging-port=0','--user-data-dir='+profile,origin+'/Tests/Browser/index.html'],{stdio:'ignore'});
    let port;
    for(let i=0;i<100 && !port;i++) {
        try { port = (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]; } catch { await delay(100); }
    }
    if (!port) throw new Error('Chrome did not start.');
    let page;
    for (let i=0;i<50&&!page;i++) {
        const targets = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
        page = targets.find(target=>target.type==='page' && target.url.startsWith(origin));
        if (!page) await delay(100);
    }
    if (!page) throw new Error('Browser test page was not found.');
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true}); socket.addEventListener('error',reject,{once:true});});
    let id=0;
    const pending=new Map();
    socket.addEventListener('message',event=>{
        const message=JSON.parse(event.data);
        if(pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
    });
    const send=(method,params)=>new Promise(resolve=>{
        const requestId=++id;
        pending.set(requestId,resolve);
        socket.send(JSON.stringify({id:requestId,method,params}));
    });
    const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result?.result?.value;
    let result;
    for(let i=0;i<240&&!result;i++){result=await evaluate('window.testResults'); if(!result)await delay(250);}
    if (!result) throw new Error('Browser tests timed out: '+await evaluate('document.body.innerText'));
    console.log(await evaluate("document.querySelector('#results').textContent"));
    if(result.failures.length)process.exitCode=1;
    // Also load the actual playground using the same generated assets.
    await send('Page.navigate',{url:pathToFileURL(join(root,'demo.html')).href});
    let demoReady;
    for(let i=0;i<60&&!demoReady;i++){await delay(250);demoReady=await evaluate("location.protocol==='file:' && document.querySelector('#editor')?.active && document.querySelector('#editor [data-markdown-menu]')?.hidden===false && document.querySelector('#renderer h2')?.textContent==='JSON that is a pleasure to read'");}
    if (!demoReady) throw new Error('Playground did not initialize.');
    const updated = await evaluate(`(() => {
        const editor = document.querySelector('#editor');
        editor.value = 'Updated **preview**';
        editor.dispatchEvent(new Event('input'));
        return document.querySelector('#renderer strong')?.textContent;
    })()`);
    if (updated !== 'preview') throw new Error('Live rendering did not update.');
    console.log('PASS standalone file:// playground and live renderer');
    socket.close();
} finally {
    if(browser) {
        browser.kill();
        await Promise.race([new Promise(resolve=>browser.once('exit',resolve)),delay(1500)]);
    }
    server.close();
    await rm(profile,{recursive:true,force:true,maxRetries:5});
}
