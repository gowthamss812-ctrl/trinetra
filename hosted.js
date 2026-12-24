// Hosted adapter: login + Supabase storage behind the same claude.use() interface the app already uses.
(function(){
  const C=window.TRINETRA_CONFIG||{};
  const root=()=>document.getElementById('root');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const LS=['trinetraPub','trinetraName','trinetraTrack','trinetraDraftName'];
  let sb=null,session=null,booted=false,isOwnerFlag=null;
  window.TRINETRA_HOSTED=true;
  const THEME=':root{color-scheme:dark;--bg:#0a1024;--ink:#f1f3fa;--mut:#9aa6cc;--line:#243263;--card:#141f44;--mist:#1a2552;--g:#8c2440;--g2:#e8b9c5;--hot:#ef8354;--gold:#d4a340;--navy:#0f1a3a;--ok:#4cc38a}\n:root[data-theme=light],:root[data-theme=dark]{color-scheme:dark}\nhtml{scroll-behavior:smooth}body{background:var(--bg);color:var(--ink)}\n.hero{background:var(--navy);color:#fff;border-bottom:4px solid var(--gold)}\n.hero .mut,.save{color:#c3cbe6}.stat{background:#1a2552;border:1px solid #2a3a72}.stat span{color:var(--gold)}\n.navl{color:#fff;background:rgba(255,255,255,.06);border:1px solid #2e3d73;transition:border-color .15s,background-color .15s}.navl:hover{border-color:var(--gold);background:rgba(212,163,64,.1)}\n.card{background:var(--card);border-color:var(--line);transition:border-color .2s,box-shadow .2s}.card:hover{border-color:#34457f;box-shadow:0 14px 34px -20px rgba(0,0,0,.9)}\nbutton{background:#18234d;border-color:#2e3d73;color:var(--ink);transition:background-color .15s,border-color .15s,transform .1s}button:hover:not([disabled]){border-color:#5163a8;background:#1e2b5c}button:active:not([disabled]){transform:scale(.97)}\nbutton.pri{background:var(--g);border-color:var(--g);color:#fff}button.pri:hover:not([disabled]){background:#a62e50;border-color:#a62e50}button[disabled]{opacity:.55;cursor:not-allowed}\nbutton:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--gold);outline-offset:2px}\ninput,select,textarea{background:#0f1836;border-color:#2e3d73;color:var(--ink)}\n.tile{background:#0f1836;transition:transform .15s,border-color .15s}.tile:hover{transform:translateY(-2px);border-color:var(--gold)}.tile i{background:#1d2a5c}.tile.done i{background:rgba(212,163,64,.28)}\n.bar{background:#1a2552}.bar i{background:linear-gradient(90deg,#8c2440,#d4a340);transition:width .6s cubic-bezier(.2,.8,.2,1)}\n.got{color:var(--gold)}.cur{outline:2px solid var(--gold)}.probs a{color:var(--gold)}\n.opt{background:#0f1836}.opt.ok{background:#1f7a52;border-color:#1f7a52;color:#fff}.opt.bad{background:#a8324a;border-color:#a8324a}\n#gate{background:var(--navy)}#sheet{background:rgba(4,8,20,.62)}.panel{background:var(--bg)}.pat{background:#141f44}\n.bub.ai{background:#1a2552}.bub.me{background:var(--g)}.msg{color:var(--ink)}\n#route [stroke="#9ee8c4"]{stroke:var(--gold)}#route [stroke="#00663b"]{stroke:var(--g)}#route [fill="#00a862"]{fill:var(--g)}#route [fill="#eafff4"]{fill:#e6e9f5}\n#ttbar{background:#0a1024!important;border-bottom:1px solid #243263!important}#ttbar .ttb{border-color:#2e3d73!important}#ttbar .ttb:hover{border-color:var(--gold)!important}#ttbar .ttb.on{background:#1a2552!important;border-color:var(--gold)!important;color:#fff}\ndetails>summary{cursor:pointer}\n@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}';
  (function(){const st=document.createElement('style');st.id='theme';st.textContent=THEME;(document.head||document.documentElement).appendChild(st)})();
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
  const VKEY='trinetraView';
  const getView=()=>{try{return sessionStorage.getItem(VKEY)||'owner'}catch(e){return 'owner'}};
  window.TRINETRA_GO=async v=>{
    if(window.TRINETRA_FLUSH){try{await window.TRINETRA_FLUSH()}catch(e){}}else await new Promise(r=>setTimeout(r,1000));
    try{sessionStorage.setItem(VKEY,v)}catch(e){}location.reload()};
  function topBar(owner){
    if(!document.getElementById('ttcss')){const st=document.createElement('style');st.id='ttcss';st.textContent='#ttbar{position:relative;z-index:40;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;align-items:center;padding:8px 12px;background:var(--bg,#fff);border-bottom:1px solid var(--line,rgba(127,127,127,.3))}#ttbar .ttb{font:inherit;font-size:14px;padding:6px 12px;min-height:36px;border-radius:8px;border:1px solid var(--line,rgba(127,127,127,.4));background:transparent;color:inherit;cursor:pointer}#ttbar .ttb.on{font-weight:600;background:var(--card,rgba(127,127,127,.15))}#ttbar .who{margin-right:auto;font-size:13px;opacity:.75}';document.head.appendChild(st)}
    let el=document.getElementById('ttbar');if(!el){el=document.createElement('nav');el.id='ttbar';el.setAttribute('aria-label','Account');document.body.insertBefore(el,document.body.firstChild)}
    const v=getView(),go=(id,l)=>`<button class="ttb${v===id?' on':''}" data-ttgo="${id}"${v===id?' aria-current="page"':''}>${l}</button>`;
    el.innerHTML=`<span class="who">${esc((session&&session.user&&session.user.email)||'')}</span>`+(owner?go('owner','My dashboard')+go('python','Python track')+go('java','Java track')+go('team','Team board'):'')+'<button class="ttb" data-signout="1">Sign out</button>';
  }
  window.TRINETRA_SIGNOUT=async()=>{try{if(window.TRINETRA_FLUSH)await window.TRINETRA_FLUSH()}catch(e){}try{sessionStorage.removeItem(VKEY)}catch(e){}try{await sb.auth.signOut()}catch(e){}LS.forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});location.reload()};
  async function boot(){
    if(booted)return;booted=true;
    try{const a=document.activeElement;if(a&&a.blur)a.blur()}catch(e){}
    let owner=false;try{owner=await USER.isOwner()}catch(e){}
    topBar(owner);
    if(owner&&getView()==='owner')return bootOwner();
    window.TRINETRA_VIEW=owner?getView():null;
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
  document.addEventListener('click',async e=>{const b=e.target.closest&&e.target.closest('button');if(!b||booted&&!b.dataset.signout&&!b.dataset.exportme&&!b.dataset.exportboard&&!b.dataset.ttgo)return;
    if(b.dataset.ttgo){e.stopImmediatePropagation();if(b.getAttribute('aria-current'))return;b.disabled=true;window.TRINETRA_GO(b.dataset.ttgo);return}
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
