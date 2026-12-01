const $ = s => document.querySelector(s);
const main = $('#main'), modal = $('#dialog'), box = $('#dialogBody');
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token=sessionStorage.getItem('session'), user=null, events=[], settings={}, renderId=0;
const staff=()=>user && ['Admin','Organiser'].includes(user.role);
const date=t=>new Date(t*1000).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
const button=(label,act,id='',primary=false)=>`<button data-act="${act}" data-id="${esc(id)}" class="${primary?'primary':''}">${esc(label)}</button>`;
const field=(name,label,type='text',value='',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" required ${attrs}></label>`;
const empty=text=>`<div class="panel empty">${esc(text)}</div>`;
function notify(text){$('#toast').textContent=text;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('#toast').textContent='',4200);}
function logout(){token=null;user=null;sessionStorage.removeItem('session');}
async function api(path,method='GET',data){
  const r=await fetch('/api'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
  const value=await r.text();let json;try{json=JSON.parse(value)}catch{}
  if(!r.ok){if(r.status===401 && token && !path.startsWith('/auth')){logout();location.hash='events';void render();}
    throw Error(json?.error || ({401:'Sign in to continue.',403:'Access denied.',429:'Too many attempts. Please try again in a minute.'}[r.status]) || 'Request failed ('+r.status+').');}
  return json;
}
function form(title,fields,submit,onSubmit,extra=''){
  box.innerHTML=`<h2>${esc(title)}</h2><form>${fields}<div role="alert" class="error"></div><button class="primary">${esc(submit)}</button></form>${extra}`;
  if(!modal.open)modal.showModal();
  box.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;
    try{await onSubmit(Object.fromEntries(new FormData(f)));}catch(err){f.querySelector('.error').textContent=err.message;}finally{b.disabled=false;}};
}
function auth(mode){
  const signup=mode==='register',reset=mode==='reset';
  form(signup?'Create an account':reset?'Reset password':'Welcome back',
    (signup?field('name','Full name','text','','maxlength="80"'):'')+field('email','Email address','email')+
    (reset?field('code','Recovery code'):'')+field('password',reset?'New password':'Password','password','',signup||reset?'minlength="12" maxlength="128"':''),
    signup?'Create account':reset?'Reset password':'Sign in',async data=>{
      const result=await api('/auth/'+mode,'POST',data);
      if(result.recoveryCode){recovery(result.recoveryCode,true);return;}
      token=result.token;sessionStorage.setItem('session',token);user=result.user;modal.close();location.hash=staff()?'manage':'events';await render();
    },'<p class="actions">'+(mode==='login'?button('Create account','register')+button('Forgot password?','reset'):button('Sign in','login'))+'</p>');
}
function recovery(code,signin){box.innerHTML=`<h2>Save your recovery code</h2><p>Keep this single-use code somewhere private. You’ll need it if you forget your password.</p><p><code>${esc(code)}</code></p>${button(signin?'Continue to sign in':'Done',signin?'login':'close','','true')}`;if(!modal.open)modal.showModal();}
function nav(page){
  const links=[['events','Discover'],...(user?[['bookings','My bookings'],['notifications','Inbox']]:[]),...(staff()?[['manage','Workspace']]:[]),...(user?.role==='Admin'?[['admin','Admin']]:[])];
  $('#nav').innerHTML=links.map(([id,title])=>`<a href="#${id}" ${page===id?'aria-current="page"':''}>${title}</a>`).join('')+(user?button(user.name,'profile'):button('Sign in','login','',true));
}
const hero=(title,subtitle)=>`<section class="hero"><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></section>`;
function cards(list,manage=false){
  if(!list.length)return empty(manage?'Create your first event to start accepting bookings.':'No events match this view.');
  return '<div class="grid">'+list.map(e=>{
    const open=e.starts>Date.now()/1000 && ['Draft','Published'].includes(e.status);
    let actions=manage?button('Roster','roster',e.id):button(e.confirmed>=e.capacity?'Join waitlist':'Book a seat','book',e.id,true);
    if(manage&&open) actions+=button('Edit','edit',e.id)+(e.status==='Draft'?button('Publish','publish',e.id)+button('Delete','delete',e.id):'')+button('Cancel event','cancelEvent',e.id);
    return `<article class="card"><div class="poster tone${e.id%4}"><strong>${esc(e.category)}</strong></div><div class="pad"><span class="tag">${manage?esc(e.status)+' · ':''}${e.capacity-e.confirmed} seats left</span><h3>${esc(e.title)}</h3><small>${esc(date(e.starts))} · ${esc(e.venue)}</small><p>${esc(e.description)}</p>${manage?`<small>${e.confirmed} confirmed · ${e.waitlisted} waiting · ${e.attended} attended</small>`:''}<div class="actions">${actions}</div></div></article>`;
  }).join('')+'</div>';
}
function filter(){const q=$('#search').value.toLowerCase(),cat=$('#category').value;$('#catalog').innerHTML=cards(events.filter(e=>(!cat||e.category===cat)&&[e.title,e.venue,e.description].some(x=>x.toLowerCase().includes(q))));}
async function render(){
  const seq=++renderId,page=location.hash.slice(1)||'events';nav(page);
  const show=html=>{if(seq===renderId)main.innerHTML=html;};document.title='EventHub · '+page;
  try{
    if(page==='events'){
      const list=await api('/events');if(seq!==renderId)return;events=list;
      show(hero('Discover events','Conferences, workshops and gatherings from '+settings.organization+'.')+
      '<div class="bar"><h2>Upcoming events</h2><div class="filters"><input id="search" type="search" placeholder="Search events" aria-label="Search events"><select id="category" aria-label="Category"><option value="">All categories</option>'+
      [...new Set(events.map(e=>e.category))].map(c=>`<option>${esc(c)}</option>`).join('')+'</select></div></div><div id="catalog"></div>');filter();$('#search').oninput=filter;$('#category').onchange=filter;
    }else if(page==='manage'&&staff()){
      const [list,d]=await Promise.all([api('/manage/events'),api('/manage/dashboard')]);if(seq!==renderId)return;events=list;
      show(hero('Event workspace','Manage your events, participants and attendance.')+'<div class="metrics">'+['events','seats','confirmed','waitlisted','attended'].map(k=>`<div class="panel metric"><strong>${d[k]}</strong>${k}</div>`).join('')+'</div><div class="bar"><h2>Managed events</h2>'+button('Create event','create','',true)+'</div>'+cards(events,true));
    }else if(page==='bookings'&&user){
      const rows=await api('/bookings');show(hero('My bookings','Your registrations, waitlist positions by status and booking history.')+'<div class="bar"><h2>Booking history</h2></div><div class="list">'+(rows.map(b=>`<article class="panel row"><div><span class="tag">${esc(b.status)}</span><h3>${esc(b.title)}</h3><small>${esc(date(b.starts))} · ${esc(b.venue)}</small></div>${b.status!=='Cancelled'&&b.starts>Date.now()/1000?button('Cancel booking','cancelBooking',b.id):''}</article>`).join('')||empty('Your bookings will appear here.'))+'</div>');
    }else if(page==='notifications'&&user){
      const rows=await api('/notifications');show(hero('Inbox','Booking updates, cancellations and upcoming event reminders.')+'<div class="bar"><h2>Notifications</h2></div><div class="list">'+(rows.map(n=>`<article class="panel"><strong>${esc(n.message)}</strong><br><small>${esc(date(n.created))}</small></article>`).join('')||empty('You’re all caught up.'))+'</div>');
    }else if(page==='admin'&&user?.role==='Admin'){
      const users=await api('/admin/users');show(hero('Administration',settings.organization)+'<div class="bar"><h2>User access</h2>'+button('Application settings','settings')+'</div><div class="list">'+users.map(u=>`<div class="panel row"><div><strong>${esc(u.name)}</strong><br><small>${esc(u.email)}</small></div><div class="actions"><span class="tag">${esc(u.role)}</span>${u.id!==user.id?button('Change role','role',u.id):''}</div></div>`).join('')+'</div>');
    }else{location.hash='events';}
  }catch(e){show(empty(e.message));}
}
async function roster(id){
 const rows=await api('/manage/events/'+id+'/roster');
 box.innerHTML='<h2>Participant roster</h2><div class="list">'+(rows.map(r=>`<div class="panel"><strong>${esc(r.name)}</strong><p>${esc(r.email)}<br>${esc(r.status)}${r.attended?' · Attended':''}</p><div class="actions">${r.status==='Confirmed'?button(r.attended?'Undo check-in':'Check in','attend',r.id+'/'+(!r.attended)+'/'+id):''}${r.status!=='Cancelled'?button('Cancel booking','cancelBooking',r.id):''}</div></div>`).join('')||empty('No participants yet.'))+'</div>';if(!modal.open)modal.showModal();
}
function editor(id){
 const e=events.find(x=>x.id==id)||{}, local=e.starts?new Date((e.starts-new Date(e.starts*1000).getTimezoneOffset()*60)*1000).toISOString().slice(0,16):'';
 form(id?'Edit event':'Create event',field('title','Event title','text',e.title)+field('category','Category','text',e.category)+field('venue','Venue or online location','text',e.venue)+field('starts','Starts (local time)','datetime-local',local)+field('capacity','Capacity','number',e.capacity??30,'min="1" max="100000"')+`<label>Description<textarea name="description" required maxlength="3000">${esc(e.description)}</textarea></label>`,id?'Save changes':'Save draft',async d=>{d.capacity=Number(d.capacity);d.starts=Math.floor(new Date(d.starts).getTime()/1000);await api('/manage/events'+(id?'/'+id:''),id?'PUT':'POST',d);modal.close();await render();});
}
async function action(act,id){
 if(['login','register','reset'].includes(act))return auth(act);
 if(act==='close')return modal.close();
 if(act==='logout'){logout();modal.close();location.hash='events';return render();}
 if(act==='profile')return form('Your profile',field('name','Display name','text',user.name),'Save profile',async d=>{await api('/me','PUT',d);user=await api('/me');modal.close();await render();},'<p class="actions">'+button('New recovery code','recovery')+button('Sign out','logout')+'</p>');
 if(act==='recovery'){if(confirm('Replace your existing recovery code?'))recovery((await api('/me/recovery','POST')).recoveryCode,false);return;}
 if(act==='create'||act==='edit')return editor(id);
 if(act==='roster')return roster(id);
 if(act==='attend'){const [b,p,e]=id.split('/');await api('/manage/attendance/'+b+'/'+p,'POST');await roster(e);return render();}
 if(act==='role')return form('Change account role','<label>New role<select name="role"><option>Participant</option><option>Organiser</option><option>Admin</option></select></label>','Update role',async d=>{await api('/admin/users/'+id,'PUT',d);modal.close();await render();});
 if(act==='settings')return form('Application settings',field('organization','Organization','text',settings.organization)+field('reminderHours','Reminder window (hours)','number',settings.reminderHours,'min="1" max="168"'),'Save settings',async d=>{d.reminderHours=Number(d.reminderHours);await api('/admin/settings','PUT',d);await getSettings();modal.close();await render();});
 if(act==='book'&&!user)return auth('login');
 if(act==='book'&&user.role!=='Participant')return notify('Use a participant account to book an event.');
 const paths={book:'/events/'+id+'/book',publish:'/manage/events/'+id+'/publish',cancelEvent:'/manage/events/'+id+'/cancel',delete:'/manage/events/'+id+'/delete',cancelBooking:'/bookings/'+id+'/cancel'};
 if(!paths[act])return;
 if(['cancelEvent','cancelBooking','delete'].includes(act)&&!confirm('Confirm '+({cancelEvent:'event cancellation for all participants',cancelBooking:'booking cancellation',delete:'draft deletion'}[act])+'?'))return;
 await api(paths[act],'POST');if(modal.open)modal.close();notify(act==='book'?'Registration saved. See My bookings for your status.':'Updated.');await render();
}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b)return;b.disabled=true;try{await action(b.dataset.act,b.dataset.id);}catch(err){if(modal.open)alert(err.message);else notify(err.message);}finally{b.disabled=false;}});
$('#close').onclick=()=>modal.close();
async function getSettings(){settings=await api('/settings');$('#organization').textContent=settings.organization;}
try{await getSettings();if(token)user=await api('/me');}catch{if(!settings.organization)settings.organization='XYZ Events Pvt Ltd';}
window.addEventListener('hashchange',render);await render();
