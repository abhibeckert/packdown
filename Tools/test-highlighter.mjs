#!/usr/bin/env node
// Exercise the actual standalone WASM + CSS in Chromium, independently of the Markdown editor.
import {createServer} from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(root, '.build/packdown-highlighter/assets');
const chrome = process.env.CHROME_BIN || (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : ['chromium', 'chromium-browser', 'google-chrome'].find(bin => spawnSync('which',[bin]).status === 0));
if (!chrome) throw new Error('Set CHROME_BIN to a Chrome or Chromium executable.');
const profile = await mkdtemp(join(tmpdir(), 'packdown-highlighter-test-'));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = createServer(async (request,response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const files = {'/':'Tests/Browser/highlighter.html','/highlighter.js':'.build/packdown-highlighter/assets/highlighter.js','/highlighter.css':'.build/packdown-highlighter/assets/highlighter.css','/highlighter.wasm':'.build/packdown-highlighter/assets/highlighter.wasm'};
    if (!files[path]) return response.writeHead(404).end();
    try {
        const data = await readFile(join(root, files[path]));
        response.writeHead(200, {'Content-Type':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.wasm')?'application/wasm':'text/html'}).end(data);
    } catch { response.writeHead(404).end(); }
});
let browser;
try {
    const binary = await readFile(join(assets,'highlighter.wasm'));
    if (WebAssembly.Module.imports(new WebAssembly.Module(binary)).length) throw new Error('Unexpected WASM imports');
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    const origin = 'http://127.0.0.1:'+server.address().port;
    browser = spawn(chrome, ['--headless','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,origin], {stdio:'ignore'});
    let port;
    for (let i=0;i<100&&!port;i++) {
        try { port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]; } catch { await delay(100); }
    }
    if (!port) throw new Error('Chrome did not start');
    let page;
    for (let i=0;i<50&&!page;i++) {
        page=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page'&&t.url.startsWith(origin));
        if (!page) await delay(100);
    }
    if (!page) throw new Error('No test page');
    const socket=new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
    let id=0;
    const pending=new Map();
    socket.addEventListener('message',event=>{const m=JSON.parse(event.data); if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}});
    const evaluate=expression=>new Promise(resolve=>{const requestId=++id;pending.set(requestId,m=>resolve(m.result?.result?.value));socket.send(JSON.stringify({id:requestId,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));});
    let result;
    for (let i=0;i<100&&!result;i++){result=await evaluate('window.testResults');if(!result)await delay(100);}
    if (!result) throw new Error('Test timeout: '+await evaluate('document.body.innerText'));
    console.log(result.join('\n'));
    if (result.some(r=>r.startsWith('FAIL'))) process.exitCode=1;
    // Use real browser-level touch input in addition to the fixture's
    // synthetic pointer tests. This checks capture and touch-action.
    const command=(method,params)=>new Promise(resolve=>{
        const requestId=++id;
        pending.set(requestId,m=>resolve(m));
        socket.send(JSON.stringify({id:requestId,method,params}));
    });
    await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await evaluate(`(() => {
        const pre=document.querySelector('pre.packdown-json-block');
        pre.querySelector('[data-mode="pretty"]').click();
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        fold.firstElementChild.click();
        return true;
    })()`);
    await delay(250);
    await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        fold.lastElementChild.scrollIntoView({block:'center'});
        return true;
    })()`);
    await delay(150);
    const coordinates=await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        const edge=fold.lastElementChild.getBoundingClientRect();
        return {x:Math.round(edge.left+Math.min(edge.width/2,100)),y:Math.round(edge.bottom-4),height:fold.children[1].getBoundingClientRect().height};
    })()`);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:coordinates.x,y:coordinates.y,id:1}]});
    await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:coordinates.x,y:coordinates.y+60,id:1}]});
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await delay(100);
    const dragged=await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        return {height:fold.children[1].getBoundingClientRect().height,collapsed:fold.hasAttribute('data-collapsed')};
    })()`);
    if (!dragged.collapsed || Math.abs(dragged.height-coordinates.height-60)>2) {
        console.error('FAIL real touch drag',coordinates,dragged); process.exitCode=1;
    } else console.log('PASS real browser touch drag resizes the preview');
    const scrollTarget=await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        const body=fold.children[1], bounds=body.getBoundingClientRect();
        return {x:Math.round(bounds.left+Math.min(bounds.width/2,100)),y:Math.round(bounds.bottom-30),height:bounds.height,page:scrollY};
    })()`);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:scrollTarget.x,y:scrollTarget.y,id:2}]});
    for (let delta=15;delta<=60;delta+=15) {
        await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:scrollTarget.x,y:scrollTarget.y-delta,id:2}]});
        await delay(40);
    }
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await delay(300);
    const scrolled=await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        return {scroll:fold.children[1].scrollTop,height:fold.children[1].getBoundingClientRect().height,page:scrollY};
    })()`);
    if (scrolled.scroll<=0 || Math.abs(scrolled.height-scrollTarget.height)>1 || Math.abs(scrolled.page-scrollTarget.page)>2) {
        console.error('FAIL real touch scroll inside preview',scrollTarget,scrolled); process.exitCode=1;
    } else console.log('PASS real touch swipe scrolls the preview without resizing or scrolling the page');
    const edgeTarget=await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        const body=fold.children[1],edge=fold.lastElementChild.getBoundingClientRect();
        body.scrollTop=100;
        return {x:Math.round(edge.left+Math.min(edge.width/2,100)),y:Math.round(edge.bottom-4),height:body.getBoundingClientRect().height,scroll:body.scrollTop,page:scrollY};
    })()`);
    await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:edgeTarget.x,y:edgeTarget.y,id:3}]});
    await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:edgeTarget.x,y:edgeTarget.y+40,id:3}]});
    await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await delay(150);
    const resizedScrolled=await evaluate(`(() => {
        const fold=[...document.querySelectorAll('.packdown-json-fold')].find(f=>f.dataset.summary==='array (40 items)');
        return {height:fold.children[1].getBoundingClientRect().height,scroll:fold.children[1].scrollTop,page:scrollY,collapsed:fold.hasAttribute('data-collapsed')};
    })()`);
    if (!resizedScrolled.collapsed || Math.abs(resizedScrolled.height-edgeTarget.height-40)>2 ||
        Math.abs(resizedScrolled.scroll-edgeTarget.scroll)>2 || Math.abs(resizedScrolled.page-edgeTarget.page)>2) {
        console.error('FAIL touch resize on scrolled preview',edgeTarget,resizedScrolled); process.exitCode=1;
    } else console.log('PASS touching the serration resizes without scrolling the preview or page');
    await command('Emulation.setTouchEmulationEnabled',{enabled:false});
    await evaluate("document.querySelector('pre.packdown-json-block [data-mode=raw]').click()");
    const reloadId=++id;
    await new Promise(resolve=>{pending.set(reloadId,resolve);socket.send(JSON.stringify({id:reloadId,method:'Page.reload',params:{ignoreCache:true}}));});
    let mode;
    for (let i=0;i<100&&mode!=='raw';i++){mode=await evaluate('window.initialJsonMode');if(mode!=='raw')await delay(100);}
    if (mode !== 'raw') { console.error('FAIL preference after reload'); process.exitCode=1; }
    else console.log('PASS Raw preference survives real page reload');
    socket.close();
} finally {
    browser?.kill();
    server.close();
    await delay(400);
    await rm(profile,{recursive:true,force:true});
}
