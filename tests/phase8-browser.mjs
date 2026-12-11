import {spawn,execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {run, fixturePortal} from './phase8-scenarios.mjs';
import {resolve} from 'node:path';
const root=resolve(process.argv[2]);
const three=process.env.COGNIFY_THREE ? readFileSync(process.env.COGNIFY_THREE) : execFileSync('curl',['-fsSL','--max-time','10','https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js']);
const server=createServer(async(req,res)=>{
 try {
  const pathname=new URL(req.url,'http://localhost').pathname;
  const p=pathname==='/'?'/index.html':pathname;
  if (p.startsWith('/api/')) return await fixturePortal(req,res,p);
  const data=p==='/three.js'?three:readFileSync(root+p);
  res.setHeader('Content-Type',(p.endsWith('.js')||p.endsWith('.mjs'))?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.jpg')?'image/jpeg':'text/html');
  res.end(p.endsWith('.html')?String(data).replace('https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js','/three.js'):data);
 } catch {res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=mkdtempSync('/tmp/cognify-verification-');
const chrome=spawn('chromium',['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
try {
 const port=await new Promise((resolve,reject)=>{
  chrome.stderr.on('data',x=>{const match=String(x).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);if(match)resolve(match[1]);});
  chrome.once('exit',()=>reject(Error('Chromium exited')));
 });
 const [page]=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise(r=>ws.onopen=r);
 let id=0;const jobs=new Map(),errors=[];
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id)jobs.get(m.id)?.(m);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description);};
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  jobs.set(++id,m=>{jobs.delete(m.id);m.error?reject(Error(m.error.message)):resolve(m.result);});
  ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async expression=>{
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description);
  return result.result.value;
 };
 const open=async path=>{
  await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+path});
  for(let i=0;i<80;i++){
   if(await evaluate('document.readyState==="complete" && !!document.querySelector("canvas")'))return;
   await new Promise(r=>setTimeout(r,125));
  }
  throw Error('No canvas at '+path+' '+errors.join('; '));
 };
 await call('Runtime.enable');await call('Page.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1000,height:700,deviceScaleFactor:1,mobile:false});
 if(process.env.COGNIFY_PROFILES==='1'){
   const {runProfiles}=await import('./profile-browser-scenario.mjs');
   await runProfiles({call,evaluate,open});
 } else if(process.env.COGNIFY_GARDEN==='1'){
   const {runGarden} = await import('./garden-browser-scenario.mjs');
   await runGarden({call,evaluate,open});
 } else if(process.env.COGNIFY_UNIFIED==='1'){
   const {runUnified} = await import('./unified-browser-scenario.mjs');
   await runUnified({call,evaluate,open});
 } else await run({call,evaluate,open});
 if(errors.length)throw Error(errors.join('\n'));
 ws.close();
} finally {chrome.kill();server.close();await new Promise(r=>chrome.once('exit',r));rmSync(profile,{recursive:true,force:true,maxRetries:3});}
