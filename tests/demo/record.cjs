// Capture genuine UI states against a disposable deployment. All records are fictional.
const {chromium}=require('playwright');
const {mkdirSync,writeFileSync}=require('node:fs');

const assert=require('node:assert/strict');
const url='http://127.0.0.1:5080', password=process.env.ADMIN_PASSWORD;
const chapters=[];
async function api(path,data,token,method='POST'){
  const response=await fetch(url+'/api'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(data?{body:JSON.stringify(data)}:{})});
  assert(response.ok, path+' '+response.status);return response.status===204?null:response.json();
}
async function login(email){return (await api('/auth/login',{email,password})).token;}
async function main(){
  mkdirSync('demo-output',{recursive:true});
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const admin=await login(process.env.ADMIN_EMAIL);
    async function account(name,email){
      await api('/auth/register',{name,email,password});
      return login(email);
    }
    const hostEmail='mira@example.test';
    const before=await account('Mira Shah',hostEmail);
    const me=await api('/me',null,before,'GET');
    await api('/admin/users/'+me.id,{role:'Organiser'},admin,'PUT');
    const host=await login(hostEmail),alice=await account('Ananya Rao','ananya@example.test');
    const bob=await account('Kabir Singh','kabir@example.test');
    const starts=Math.floor(Date.now()/1000)+3600;
    async function create(title,category,venue,description,capacity,publish){
      const id=await api('/manage/events',{title,category,venue,description,capacity,starts},host);
      if(publish)await api('/manage/events/'+id+'/publish',null,host);return id;
    }
    const target='Design Systems Workshop';
    await create(target,'Workshop','Studio 04','Build a shared component library with the product design team.',1,false);
    await create('Engineering Exchange','Conference','Auditorium','Meet the engineers behind the platform and discuss its next release.',80,true);
    await create('Community Open Mic','Culture','The Courtyard','An evening of poetry, music and stories from the community.',45,true);
    async function page(token){
      const ctx=await browser.newContext({viewport:{width:1360,height:900}});
      await ctx.addInitScript(t=>{if(!sessionStorage.getItem('session'))sessionStorage.setItem('session',t);},token);
      const p=await ctx.newPage();await p.goto(url);await p.getByRole('heading',{name:'Discover events'}).waitFor();return p;
    }
    async function frame(p,title,narration){
      const n=String(chapters.length).padStart(2,'0');
      const file='demo-output/'+n+'.png';
      await p.screenshot({path:file});
      writeFileSync('demo-output/'+n+'.txt',narration);
      chapters.push({file,title,narration});
    }
    const manager=await page(admin),organiser=await page(host),a=await page(alice),b=await page(bob);
    const visitor=await browser.newPage({viewport:{width:1360,height:900}});
    await visitor.goto(url);await visitor.getByRole('button',{name:'Sign in',exact:true}).click();
    await visitor.getByRole('button',{name:'Create account'}).click();
    await visitor.getByLabel('Full name').fill('Tara Kapoor');
    await visitor.getByLabel('Email address').fill('tara@example.test');
    await visitor.getByLabel('Password',{exact:true}).fill(password);
    await frame(visitor,'Registration   Create a participant account','A participant creates an account with a name, email address and password. EventHub issues a single-use recovery code after registration. The participant saves it privately and can later use it to reset a forgotten password. Self-registration never grants organiser or administrative access.');
    await visitor.getByRole('button',{name:'Create account',exact:true}).click();
    await visitor.getByRole('button',{name:'Continue to sign in'}).click();
    await visitor.getByLabel('Email address').fill('tara@example.test');
    await visitor.getByLabel('Password',{exact:true}).fill(password);
    await visitor.locator('form').getByRole('button',{name:'Sign in'}).click();
    await visitor.getByRole('button',{name:'Tara Kapoor'}).waitFor();
    await manager.getByRole('link',{name:'Admin',exact:true}).click();
    await manager.getByText(hostEmail,{exact:true}).waitFor();
    await frame(manager,'01   Account roles','EventHub gives each person a workspace for their role. The super administrator can see registered users, grant organiser access, and set the reminder window. New accounts start as participants. A change of role invalidates the previous session, so the new permissions take effect when the account signs in again.');
    await organiser.getByRole('link',{name:'Workspace'}).click();
    let card=organiser.locator('article').filter({hasText:target});
    await card.getByRole('button',{name:'Publish'}).waitFor();
    await frame(organiser,'02   Organiser workspace','The organiser sees their own events and totals. This design workshop is still a draft. A draft can be edited or deleted before it becomes visible to participants. The capacity is one seat, which will let us demonstrate a real race for the final place and what happens when a seat opens.');
    await card.getByRole('button',{name:'Edit',exact:true}).click();
    await frame(organiser,'03   Event details','Each event records a title, category, location, start time, description and capacity. The browser displays local time and the server stores a universal timestamp. Organisers can increase capacity after publication. The server rejects a reduction below the number of confirmed bookings, keeping existing reservations valid.');
    await organiser.getByRole('button',{name:'Save changes'}).click();
    await card.getByRole('button',{name:'Publish'}).click();
    await card.getByText(/Published ·/).waitFor();
    await a.reload();await a.getByRole('heading',{name:target}).waitFor();
    await frame(a,'04   Published event directory','Publishing makes the workshop appear in the public directory. Participants can search by title, venue or description, and filter by category. Every card shows the local start time and seats remaining. The catalogue reads the server on each visit, so availability reflects committed reservations.');
    await a.locator('article').filter({hasText:target}).getByText('Book a seat').click();
    await a.getByText('Registration saved.',{exact:false}).waitFor();
    await a.getByRole('link',{name:'My bookings'}).click();
    await a.getByText('Confirmed',{exact:true}).waitFor();
    await frame(a,'05   Booking confirmation','Ananya has reserved the only seat. Her history now shows a confirmed booking. The API checks that the event is published and still in the future. A unique database index also prevents a second active registration by the same participant, including requests sent at nearly the same time.');
    await b.reload();await b.locator('article').filter({hasText:target}).getByText('Join waitlist').click();
    await b.getByText('Registration saved.',{exact:false}).waitFor();
    await b.getByRole('link',{name:'My bookings'}).click();
    await b.getByText('Waitlisted',{exact:true}).waitFor();
    await frame(b,'06   Capacity and waitlist','Kabir sees a waitlisted booking. His request created a place in the queue without consuming a second seat. Seat allocation runs in a database transaction. The test suite also launches two simultaneous registrations against one remaining seat and verifies one confirmation and one waitlist record.');
    a.once('dialog',d=>d.accept());
    await a.getByRole('button',{name:'Cancel booking'}).click();
    await a.getByText('Cancelled',{exact:true}).waitFor();
    await frame(a,'07   Cancellation history','Ananya cancels her registration. Her original record remains in history, showing the cancellation. The same transaction releases the seat and promotes the oldest waiting registration. This also prevents a new arrival from getting the seat before someone who has already joined the queue.');
    await b.reload();await b.getByText('Confirmed',{exact:true}).waitFor();
    await b.getByRole('link',{name:'Inbox'}).click();
    await b.getByText(/Coming up/).waitFor();
    await frame(b,'08   Promotion and reminder','Kabir’s inbox records the promotion and confirms the newly available seat. The upcoming event also produces an in-app reminder because the start time falls within the organisation’s reminder window. Earlier booking updates remain available, so participants can see how their registration changed over time.');
    await organiser.reload();card=organiser.locator('article').filter({hasText:target});
    await card.getByText('Roster').click();
    await organiser.getByRole('button',{name:'Check in',exact:true}).click();
    await organiser.getByRole('button',{name:'Undo check-in'}).waitFor();
    await frame(organiser,'09   Attendance roster','The organiser opens the workshop roster and checks Kabir in. Cancelled registrations remain visible for the attendance history, while only confirmed participants can be marked present. The organiser can correct a check-in. Access to these participant details is restricted to the event owner and the super administrator.');
    await manager.getByRole('link',{name:'Workspace'}).click();
    await manager.getByRole('heading',{name:'Managed events'}).waitFor();
    await frame(manager,'10   Reports','The administrator can inspect events across all organisers. The workspace summarises seats, registrations, waitlisted participants and attendance. Each event also has its own counts and roster. These figures come from the same booking records used for check-in and confirmation, keeping reporting consistent with daily operations.');
    await organiser.getByRole('button',{name:'Close dialog'}).click();
    organiser.once('dialog',d=>d.accept());await card.getByText('Cancel event').click();
    await card.getByText(/Cancelled ·/).waitFor();
    await b.reload();await b.getByText(/Booking cancelled/).waitFor();
    await frame(b,'11   Event cancellation','When an organiser cancels a published event, every active registration is cancelled and each participant receives an alert. Refreshing the directory removes the event from upcoming choices. This walkthrough used an isolated application database. The repository includes the build, automated tests, deployment workflow and instructions for the owner’s Azure environment.');
    writeFileSync('demo-output/chapters.json',JSON.stringify(chapters));
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
