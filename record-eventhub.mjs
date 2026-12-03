import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base='http://127.0.0.1:5080';
const adminEmail=process.env.ADMIN_EMAIL;
const adminPassword=process.env.ADMIN_PASSWORD;
const hostEmail='mira@example.test';
const candidateEmail='kabir@example.test';
const password='EventHub-Demo-47!';
async function api(path,body,token,method='POST'){
 const response=await fetch(base+'/api'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
 assert(response.ok,path+' returned '+response.status);
 return response.json();
}
const login=(email,password)=>api('/auth/login',{email,password});
await api('/auth/register',{name:'Mira Shah',email:hostEmail,password});
await api('/auth/register',{name:'Kabir Singh',email:candidateEmail,password});
const admin=(await login(adminEmail,adminPassword)).token;
const mira=(await login(hostEmail,password)).user;
await api('/admin/users/'+mira.id,{role:'Organiser'},admin,'PUT');
const host=(await login(hostEmail,password)).token;
const programmes=[
 ['Design Systems Workshop','Workshop','Studio 04','Build a shared component library with the product team.',28],
 ['Engineering Exchange','Conference','Auditorium','Meet the engineers behind the platform and discuss its next release.',80],
 ['Weekend Coding Sprint','Hackathon','Innovation Lab','Turn a problem statement into a working prototype in an afternoon.',40],
 ['Community Open Mic','Culture','The Courtyard','An evening of poetry, music and stories from the community.',45],
 ['AI Project Showcase','Exhibition','Innovation Hall','Try student-built machine learning projects and meet their creators.',65],
 ['Cloud Deployment Lab','Workshop','Computer Lab A','Take a web app from a Git commit to its first cloud deployment.',25]
];
const starts=Math.floor(Date.now()/1000)+14400;
for(const [day,[title,category,venue,description,capacity]] of programmes.entries()){
 const id=await api('/manage/events',{title,category,venue,description,capacity,starts:starts+day*86400},host);
 await api('/manage/events/'+id+'/publish',undefined,host);
}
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
 await page.goto(base);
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
 async function type(locator,value){
  await click(locator);
  for(const [i,ch] of [...value].entries()){
   await page.keyboard.type(ch);
   const delay=[115,158,106,183,130,149,122,205,109,142,161][i%11];
   await wait(delay+('@.-_!'.includes(ch)?92:0)+(i===8?190:0));
  }
 }
 async function at(seconds){await wait(Math.max(0,seconds*1000-(performance.now()-start)));}
 const email='riya.demo@example.test';
 const named=name=>page.getByRole('link',{name,exact:true});
 await page.mouse.move(x,y);
 await at(2);await click(btn('Sign in'));
 await click(inDialog('Create account'));
 await type(page.getByLabel('Full name'),'Riya Sharma');
 await type(page.getByLabel('Email address'),email);
 await type(page.getByLabel('Password',{exact:true}),password);
 await at(16.7);await click(inDialog('Create account'));
 await at(20);await click(inDialog('Continue to sign in'));
 await type(page.getByLabel('Email address'),email);
 await type(page.getByLabel('Password',{exact:true}),password);
 await at(30);await click(inDialog('Sign in'));
 await btn('Riya Sharma').waitFor();
 assert.equal(await named('Admin').count(),0);
 const participantToken=await page.evaluate(()=>sessionStorage.getItem('session'));
 const denied=await fetch(base+'/api/admin/users',{headers:{Authorization:'Bearer '+participantToken}});
 assert.equal(denied.status,403);
 await at(33.5);await type(page.getByRole('searchbox',{name:'Search events'}),'Coding');
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'Weekend Coding Sprint'})});
 await at(38);await click(card.getByRole('button',{name:'Book a seat'}));
 await page.getByText(/Registration saved/).waitFor();
 await at(43);await click(named('My bookings'));
 await page.getByText('Confirmed',{exact:true}).waitFor();
 await at(48);await click(named('Inbox'));
 await page.getByText('Confirmed · Weekend Coding Sprint').waitFor();
 await at(52.5);await click(btn('Riya Sharma'));
 await click(inDialog('Sign out'));
 await at(55.5);await click(btn('Sign in'));
 await type(page.getByLabel('Email address'),adminEmail);
 await type(page.getByLabel('Password',{exact:true}),adminPassword);
 await at(66.8);await click(inDialog('Sign in'));
 await named('Admin').waitFor();
 await at(70.8);await click(named('Admin'));
 const candidate=page.locator('.panel.row').filter({hasText:'Kabir Singh'});
 await candidate.getByText('Participant',{exact:true}).waitFor();
 await at(75.8);await click(candidate.getByRole('button',{name:'Change role'}));
 const role=page.getByLabel('New role');
 await click(role);
 await page.keyboard.press('ArrowDown');
 await wait(480);await page.keyboard.press('Enter');
 await at(81.5);await click(inDialog('Update role'));
 await candidate.getByText('Organiser',{exact:true}).waitFor();
 const promoted=await login(candidateEmail,password);
 assert.equal(promoted.user.role,'Organiser');
 await at(85);await move(1184,394);
 await at(93.5);
 await context.close();
 const raw=await video.path();
 const clipStart=Math.max(0,(start-open)/1000);
 execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(clipStart),'-i',raw,'-t','90','-an','-c:v','libx264','-crf','18','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart','EventHub-Demo-90s.mp4'],{stdio:'inherit'});
 console.log('Recorded actual registration, sign-in, search, booking, and Admin role management with a verified Participant 403.');
}finally{await browser.close();}
