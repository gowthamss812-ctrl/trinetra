// Hosted adapter: login + Supabase storage behind the same claude.use() interface the app already uses.
(function(){
  const C=window.TRINETRA_CONFIG||{};
  const root=()=>document.getElementById('root');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const LS=['trinetraPub','trinetraName','trinetraTrack','trinetraDraftName'];
  let sb=null,session=null,booted=false,isOwnerFlag=null;
  window.TRINETRA_HOSTED=true;
  const table=p=>p==='board'?'board':p==='msgs'?'msgs':p.indexOf('data/users/')===0?'states':null;
  const fail=e=>{throw e instanceof Error?e:new Error((e&&e.message)||'Request failed')};
  function docRef(col,id){
    const t=table(col),uid=t==='states'?col.split('/')[2]:id;
    const ref={
      async get(){const {data,error}=await sb.from(t).select('data').eq('user_id',uid).maybeSingle();if(error)fail(error);return data?{id:uid,data:()=>data.data}:null},
      async set(v){const {error}=await sb.from(t).upsert({user_id:uid,data:v,updated_at:new Date().toISOString()});if(error)fail(error)},
      async delete(){const {error}=await sb.from(t).delete().eq('user_id',uid);if(error)fail(error)},
      onSnapshot(cb,err){const load=()=>ref.get().then(cb).catch(err||(()=>{}));const ch=sb.channel(t+'-'+uid+'-'+Math.random().toString(36).slice(2)).on('postgres_changes',{event:'*',schema:'public',table:t,filter:'user_id=eq.'+uid},load).subscribe();load();return ()=>sb.removeChannel(ch)}
    };return ref;
  }
  function colRef(col){
    const t=table(col);
    const ref={doc:id=>docRef(col,id),
      async get(){const {data,error}=await sb.from(t).select('user_id,data');if(error)fail(error);return {docs:(data||[]).map(r=>({id:r.user_id,data:()=>r.data}))}},
      onSnapshot(cb,err){const load=()=>ref.get().then(cb).catch(err||(()=>{}));const ch=sb.channel(t+'-all-'+Math.random().toString(36).slice(2)).on('postgres_changes',{event:'*',schema:'public',table:t},load).subscribe();load();const iv=setInterval(load,60000);return ()=>{clearInterval(iv);sb.removeChannel(ch)}}
    };return ref;
  }
  const DB={collection:p=>colRef(p)};
  const USER={
    id:async()=>session.user.id, me:async()=>({id:session.user.id,name:''}),
    isOwner:async()=>{if(isOwnerFlag===null){const {data,error}=await sb.rpc('is_owner');isOwnerFlag=!error&&data===true}return isOwnerFlag},
    canEdit:async()=>USER.isOwner(), profiles:async ids=>Object.fromEntries((ids||[]).map(i=>[i,{name:''}]))
  };
  window.claude={use:async n=>n==='db'?DB:n==='user'?USER:null};
  window.TRINETRA_SIGNOUT=async()=>{try{await sb.auth.signOut()}catch(e){}LS.forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});location.reload()};
  async function boot(){
    if(booted)return;booted=true;
    try{const a=document.activeElement;if(a&&a.blur)a.blur()}catch(e){}
    let owner=false;try{owner=await USER.isOwner()}catch(e){}
    if(owner)return bootOwner();
    try{const prev=localStorage.getItem('trinetraUser');if(prev!==session.user.id){LS.forEach(k=>localStorage.removeItem(k));localStorage.setItem('trinetraUser',session.user.id)}}catch(e){}
    try{const a=document.activeElement;if(a&&a.blur)a.blur()}catch(e){}
    root().innerHTML='';
    const s=document.createElement('script');s.textContent=document.getElementById('app').textContent;document.body.appendChild(s);
  }
  async function bootOwner(){
    root().innerHTML='<section class="band hero"><div class="wrap"><h1>Trinetra Technologies</h1><p class="mut">Loading your private dashboard…</p></div></section>';
    let app=null,st=null;
    try{const r=await sb.from('owner_app').select('data').eq('id',1).maybeSingle();app=r.data&&r.data.data}catch(e){}
    try{const r=await DB.collection('data/users/'+session.user.id).doc('state').get();st=r&&r.data()}catch(e){}
    if(!app||!app.js)return ownerSetup(st);
    const css=document.getElementById('css');if(css&&app.css)css.textContent=app.css;
    if(!document.getElementById('gate')){const g=document.createElement('div');g.id='gate';g.hidden=true;document.body.appendChild(g)}
    window.OWNER_STATE=st||{v:1,updated:0,netWorth:0,logs:[],rewards:[]};
    root().innerHTML='';const s=document.createElement('script');s.textContent=app.js;document.body.appendChild(s);
  }
  function ownerSetup(existing,msg){
    root().innerHTML=`<section class="band hero"><div class="wrap" style="max-width:560px"><h1>Welcome, owner</h1>
      <div class="card" style="display:grid;gap:12px"><h2 style="margin:0">Set up your private dashboard</h2>
      <p class="mut" style="margin:0">Choose the file <b>trinetra-owner-private.json</b>. This happens once: your dashboard and progress are saved to your account, where only you can open them.</p>
      <input type="file" id="ownerFile" accept=".json,application/json" aria-label="Private dashboard file">
      <p id="oMsg" role="alert" style="margin:0">${esc(msg||'')}</p>
      <button class="x" data-signout="1">Sign out</button></div></div></section>`;
    document.getElementById('ownerFile').addEventListener('change',async ev=>{
      const f=ev.target.files&&ev.target.files[0],m=document.getElementById('oMsg');if(!f)return;m.textContent='Saving…';
      try{const b=JSON.parse(await f.text());if(b.kind!=='trinetra-owner'||!b.js||!b.css)throw new Error('This is not the Trinetra owner file.');
        const {error}=await sb.from('owner_app').upsert({id:1,data:{css:b.css,js:b.js,version:b.version||1},updated_at:new Date().toISOString()});if(error)throw error;
        if(b.state&&(!existing||!(existing.updated>=b.state.updated)))await DB.collection('data/users/'+session.user.id).doc('state').set(b.state);
        location.reload();
      }catch(e){m.textContent=nice(e)}
    });
  }
  function screen(mode,msg){
    const pw=mode==='newpass';
    root().innerHTML=`<section class="band hero"><div class="wrap" style="max-width:520px">
      <h1>Trinetra Technologies</h1><p class="mut">T&amp;T · One place to learn, track and achieve everything.</p>
      <form class="card" id="authForm" style="display:grid;gap:12px;margin-top:18px" novalidate>
        <h2 style="margin:0">${pw?'Choose a new password':mode==='signup'?'Create your account':'Log in'}</h2>
        ${pw?'':`<label class="mut">Email<input id="aEmail" type="email" autocomplete="email" inputmode="email" style="width:100%;margin-top:4px;min-height:44px"></label>`}
        <label class="mut">${pw?'New password':'Password'}<input id="aPass" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" style="width:100%;margin-top:4px;min-height:44px"></label>
        <p id="aMsg" role="alert" style="margin:0">${esc(msg||'')}</p>
        <button class="pri" type="submit" style="min-height:48px">${pw?'Save new password':mode==='signup'?'Create account':'Log in'}</button>
        ${pw?'':`<div class="row" style="justify-content:space-between"><button type="button" class="x" data-amode="${mode==='signup'?'login':'signup'}">${mode==='signup'?'I already have an account':'New here? Create an account'}</button>${mode==='login'?'<button type="button" class="x" data-forgot="1">Forgot password?</button>':''}</div>`}
      </form></div></section>`;
    const f=document.getElementById('authForm');f.dataset.mode=mode;
    const first=document.getElementById(pw?'aPass':'aEmail');if(first)first.focus();
  }
  const say=t=>{const m=document.getElementById('aMsg');if(m)m.textContent=t};
  const nice=e=>{const m=(e&&e.message)||String(e||'');if(/invalid login/i.test(m))return 'Wrong email or password.';if(/already registered|already exists/i.test(m))return 'That email already has an account. Log in instead.';if(/rate limit/i.test(m))return 'Too many tries. Wait a minute and try again.';if(/network|fetch/i.test(m))return 'No connection. Check your internet and try again.';return m||'Something went wrong. Try again.'};
  async function submit(){
    const f=document.getElementById('authForm');if(!f)return;const mode=f.dataset.mode;
    const email=((document.getElementById('aEmail')||{}).value||'').trim(),pass=(document.getElementById('aPass')||{}).value||'';
    if(mode!=='newpass'&&!/^\S+@\S+\.\S+$/.test(email))return say('Enter a valid email address.');
    if(pass.length<6)return say('Password must be at least 6 characters.');
    say('Please wait…');
    try{
      if(mode==='newpass'){const {error}=await sb.auth.updateUser({password:pass});if(error)throw error;say('Password saved.');return start()}
      if(mode==='signup'){const {data,error}=await sb.auth.signUp({email,password:pass});if(error)throw error;if(!data.session)return screen('login','Account created. Check your email to confirm it, then log in.');session=data.session;return boot()}
      const {data,error}=await sb.auth.signInWithPassword({email,password:pass});if(error)throw error;session=data.session;boot();
    }catch(e){say(nice(e))}
  }
  document.addEventListener('submit',e=>{if(e.target&&e.target.id==='authForm'){e.preventDefault();e.stopImmediatePropagation();submit()}},true);
  document.addEventListener('click',async e=>{const b=e.target.closest&&e.target.closest('button');if(!b||booted&&!b.dataset.signout&&!b.dataset.exportme&&!b.dataset.exportboard)return;
    if(b.dataset.amode){e.stopImmediatePropagation();screen(b.dataset.amode)}
    else if(b.dataset.forgot){e.stopImmediatePropagation();const email=((document.getElementById('aEmail')||{}).value||'').trim();if(!/^\S+@\S+\.\S+$/.test(email))return say('Type your email above first.');const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});say(error?nice(error):'Check your email for a reset link.')}
    else if(b.type==='submit'&&b.form&&b.form.id==='authForm'){e.preventDefault();e.stopImmediatePropagation();submit()}
    else if(b.dataset.signout){e.stopImmediatePropagation();window.TRINETRA_SIGNOUT()}
    else if(b.dataset.exportme||b.dataset.exportboard){e.stopImmediatePropagation();
      let data;if(b.dataset.exportme){const r=await DB.collection('data/users/'+session.user.id).doc('state').get();data=r?r.data():JSON.parse(localStorage.getItem('trinetraPub')||'{}')}else{const r=await DB.collection('board').get();data=r.docs.map(d=>({id:d.id,...d.data()}))}
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=(b.dataset.exportme?'trinetra-my-progress-':'trinetra-board-')+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove()}
  },true);
  async function start(){
    if(!C.url||!C.anonKey||!window.supabase){root().innerHTML='<section class="band hero"><div class="wrap"><h1>Trinetra Technologies</h1><div class="card"><h2>Almost ready</h2><p>This site is not connected to its database yet. Add the Supabase URL and anon key in config.js (see README).</p></div></div></section>';return}
    sb=sb||window.supabase.createClient(C.url,C.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.sessionStorage}});
    sb.auth.onAuthStateChange((ev,s)=>{if(ev==='PASSWORD_RECOVERY'){session=s;screen('newpass')}else if(ev==='SIGNED_OUT'&&booted){location.reload()}});
    if(/type=recovery/.test(location.hash))return;
    const {data}=await sb.auth.getSession();session=data&&data.session;
    if(session)boot();else screen('login');
  }
  window.addEventListener('DOMContentLoaded',start);
})();
