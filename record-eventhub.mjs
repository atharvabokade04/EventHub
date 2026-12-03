import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';
import {execFileSync} from 'node:child_process';
const {chromium}=createRequire(import.meta.url)('playwright');
const db=new DatabaseSync(':memory:');
db.exec(fs.readFileSync('EventHub-demo/drizzle/0000_eventhub.sql','utf8'));
const env={DB:{
 prepare(query){return {bind(...parameters){
  const stmt=db.prepare(query);
  return {first:()=>stmt.get(...parameters)??null,all:()=>({results:stmt.all(...parameters)}),run:()=>({meta:stmt.run(...parameters)})};
 }}},
 async batch(statements){
  db.exec('BEGIN');
  try{const results=statements.map(stmt=>stmt.run());db.exec('COMMIT');return results;}
  catch(e){db.exec('ROLLBACK');throw e;}
 }
}};
const worker=(await import('data:text/javascript;base64,'+fs.readFileSync('EventHub-demo/dist/server/index.js','base64'))).default;
const server=createServer(async (req,res)=>{
 const chunks=[];for await(const data of req)chunks.push(data);
 const result=await worker.fetch(new Request('http://127.0.0.1:5111'+req.url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined}),env);
 res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
}).listen(5111,'127.0.0.1');
const browser=await chromium.launch({channel:'chrome',args:['--no-sandbox','--hide-scrollbars']});
const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:'/tmp/eventhub-recording',size:{width:1440,height:900}},timezoneId:'Asia/Kolkata',locale:'en-IN'});
const page=await context.newPage();
const video=page.video();
try{
 await page.addInitScript(()=>{
  document.addEventListener('DOMContentLoaded',()=>{
   const cursor=document.createElement('div');
   cursor.setAttribute('popover','manual');
   cursor.setAttribute('aria-hidden','true');
   cursor.style.cssText='position:fixed;inset:auto;margin:0;padding:0;border:0;overflow:visible;width:23px;height:27px;background:none;pointer-events:none;left:717px;top:267px;filter:drop-shadow(0 1px 2px #0006)';
   cursor.innerHTML='<svg width="23" height="27" viewBox="0 0 23 27"><path fill="white" stroke="#18251f" stroke-width="1.6" stroke-linejoin="round" d="M2 1.5v20l5-5 3.6 8.1 3.6-1.5-3.7-8.2h7.8z"/></svg>';
   document.body.append(cursor);
   cursor.showPopover();
   const position=e=>{cursor.style.left=e.clientX+'px';cursor.style.top=e.clientY+'px'};
   window.addEventListener('pointermove',position,true);
   new MutationObserver(()=>{
    if(cursor.matches(':popover-open'))cursor.hidePopover();
    cursor.showPopover();
   }).observe(document.querySelector('dialog'),{attributes:true,attributeFilter:['open']});
  });
 });
 const open=performance.now();
 await page.goto('http://127.0.0.1:5111');
 await page.getByRole('heading',{name:'Discover events'}).waitFor();
 const start=performance.now();
 let x=717,y=267;
 const btn=name=>page.getByRole('button',{name,exact:true});
 const inDialog=name=>page.getByRole('dialog').getByRole('button',{name,exact:true});
 async function move(tx,ty){
  const a=x,b=y,dist=Math.hypot(tx-a,ty-b),steps=Math.min(29,Math.max(12,Math.round(dist/29)));
  const bend=Math.min(45,dist*.11),dir=Math.sign(ty-b)||1;
  for(let i=1;i<=steps;i++){
   const t=i/steps,f=t*t*(3-2*t);
   await page.mouse.move(a+(tx-a)*f,b+(ty-b)*f-dir*bend*Math.sin(Math.PI*f));
   await wait(13);
  }
  x=tx;y=ty;
 }
 async function click(locator){
  await locator.scrollIntoViewIfNeeded();
  const b=await locator.boundingBox();
  await move(b.x+b.width*.46,b.y+b.height*.56);
  await wait(145);await page.mouse.down();await wait(62);await page.mouse.up();
 }
 async function type(locator,value,delay=65){await click(locator);await page.keyboard.type(value,{delay});}
 async function at(seconds){await wait(Math.max(0,seconds*1000-(performance.now()-start)));}
 const email='riya.demo@example.test',pass='EventHub-Demo-47!';
 await page.mouse.move(x,y);
 await at(2.8);await click(btn('Register'));
 await type(page.getByLabel('Full name'),'Riya Sharma');
 await type(page.getByLabel('Email address'),email,33);
 await type(page.getByLabel('Password',{exact:true}),pass,38);
 await at(10.7);await click(inDialog('Create account'));
 await at(14);await click(inDialog('Continue to sign in'));
 await type(page.getByLabel('Email address'),email,31);
 await type(page.getByLabel('Password',{exact:true}),pass,39);
 await at(20);await click(inDialog('Sign in'));
 await btn('Riya Sharma').waitFor();
 await at(23.5);await type(page.getByRole('searchbox',{name:'Search events'}),'Work',120);
 await at(28);await page.keyboard.press('ControlOrMeta+A');await page.keyboard.press('Backspace');
 await page.keyboard.type('Coding',{delay:95});
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'Weekend Coding Sprint'})});
 await card.getByRole('button',{name:'Book a seat'}).waitFor();
 await at(33.3);await click(card.getByRole('button',{name:'Book a seat'}));
 await page.getByText(/Registration saved/).waitFor();
 await at(38.7);await click(page.getByRole('link',{name:'My bookings'}));
 await page.getByText('Confirmed',{exact:true}).waitFor();
 await at(45.2);await click(page.getByRole('link',{name:'Inbox'}));
 await page.getByText('Confirmed · Weekend Coding Sprint').waitFor();
 await at(50.8);await click(page.getByRole('link',{name:'Discover'}));
 await at(54);await move(1020,740);await page.mouse.wheel(0,375);
 await at(57.5);await page.mouse.wheel(0,-145);
 await at(63.5);
 await context.close();
 const raw=await video.path();
 const clipStart=Math.max(0,(start-open)/1000);
 execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(clipStart),'-i',raw,'-t','60','-an','-c:v','libx264','-crf','18','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart','EventHub-Demo.mp4'],{stdio:'inherit'});
 console.log('Recorded actual registration, sign-in, search, booking, confirmation and inbox.');
}finally{await browser.close();server.close();}
