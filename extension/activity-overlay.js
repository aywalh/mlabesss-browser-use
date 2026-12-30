// Visual feedback only. Never dispatches input, captures input or takes focus.
(() => {
  if (globalThis.__mlabesssOverlayLoaded) return;
  globalThis.__mlabesssOverlayLoaded = true;
  let enabled = true;
  let host, root, edge, cursor, ripple;
  let expiry;
  let concealed = false, revealTimer;
  function mount() {
    if (host?.isConnected) return;
    // After the extension reloads, the old script's overlay stays in open pages,
    // frozen with its old colours (the mint cursor). Only the newest one may stay.
    for (const old of document.querySelectorAll('[data-mlabesss-overlay]')) old.remove();
    host = document.createElement('div');
    host.setAttribute('data-mlabesss-overlay', '');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;user-select:none!important;contain:layout style!important;'+(concealed?'visibility:hidden!important;':'');
    root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      :host,*{pointer-events:none!important;box-sizing:border-box;user-select:none!important}
      /* Base glow plus a brighter pulse; only opacity is animated. s = strength, w = width, t = pace. --c and --hot come from the tab group. */
      :host{--c:217,119,87;--hot:236,140,100;--s:.3;--w:.4;--t:2s}
      .edge{position:fixed;inset:0;opacity:0;transition:opacity .5s ease}
      .edge.on{opacity:1}
      .edge::before,.edge::after{content:"";position:absolute;inset:0}
      .edge::before{box-shadow:inset 0 0 0 calc(1.5px*var(--w)) rgba(var(--c),calc(.85*var(--s))),inset 0 0 calc(10px*var(--w)) calc(2px*var(--w)) rgba(var(--c),calc(.75*var(--s))),inset 0 0 calc(28px*var(--w)) calc(6px*var(--w)) rgba(var(--c),calc(.50*var(--s))),inset 0 0 calc(64px*var(--w)) calc(12px*var(--w)) rgba(var(--c),calc(.28*var(--s))),inset 0 0 calc(130px*var(--w)) calc(24px*var(--w)) rgba(var(--c),calc(.14*var(--s)))}
      .edge::after{box-shadow:inset 0 0 0 calc(2.5px*var(--w)) rgba(var(--hot),calc(.95*var(--s))),inset 0 0 calc(18px*var(--w)) calc(4px*var(--w)) rgba(var(--hot),calc(.80*var(--s))),inset 0 0 calc(48px*var(--w)) calc(10px*var(--w)) rgba(var(--c),calc(.55*var(--s))),inset 0 0 calc(110px*var(--w)) calc(22px*var(--w)) rgba(var(--c),calc(.25*var(--s)));opacity:0}
      .edge.on::after{animation:glow-pulse var(--t) ease-in-out infinite}
      @keyframes glow-pulse{0%,100%{opacity:.15}50%{opacity:1}}
      /* The pointer glows like the edge. */
      .cursor{position:fixed;left:0;top:0;width:34px;height:43px;opacity:0;will-change:transform;transition:transform 65ms linear,opacity .3s ease}
      .cursor.on{opacity:1}.cursor.down{transition-duration:0ms}
      svg{position:absolute;left:0;top:0;display:block;width:28px;height:34px;overflow:visible}
      .base{filter:drop-shadow(0 1px 2px #0008) drop-shadow(0 0 calc(10px*var(--w)) rgba(var(--c),calc(.85*var(--s)))) drop-shadow(0 0 calc(28px*var(--w)) rgba(var(--c),calc(.6*var(--s))))}
      .pulse{opacity:0;filter:drop-shadow(0 0 calc(18px*var(--w)) rgba(var(--hot),calc(.95*var(--s)))) drop-shadow(0 0 calc(48px*var(--w)) rgba(var(--c),calc(.7*var(--s))))}
      .cursor.on .pulse{animation:glow-pulse var(--t) ease-in-out infinite}
      .cursor.down .pulse{animation:none;opacity:1}
      .label{position:absolute;left:19px;top:25px;background:rgba(var(--c),.92);color:#fff;border:1px solid rgba(var(--hot),.9);border-radius:5px;font:600 8px/13px system-ui,sans-serif;letter-spacing:.6px;padding:0 3px;box-shadow:0 0 calc(10px*var(--w)) rgba(var(--c),calc(.8*var(--s)))}
      .ripple{position:fixed;left:0;top:0;width:38px;height:38px;margin:-19px;border:1.5px solid rgba(var(--hot),.95);border-radius:50%;opacity:0;box-shadow:0 0 calc(28px*var(--w)) rgba(var(--c),calc(.9*var(--s)))}
      .ripple.play{animation:click-ring .5s ease-out forwards}
      @keyframes click-ring{0%{opacity:.85;scale:.35}100%{opacity:0;scale:1.5}}
      @media(prefers-reduced-motion:reduce){.cursor{transition:opacity .15s}.edge{transition:opacity .15s}.edge.on::after,.cursor.on .pulse{animation:none;opacity:.6}.ripple.play{animation:none;opacity:0}}
    </style><div class="edge"></div><div class="ripple"></div><div class="cursor"><svg class="pulse" viewBox="0 0 28 34"><path d="M3 2.5L23 20.5L14.7 21.3L19 30L14.4 32L10.2 23L4 29Z" fill="#fff" style="stroke:rgb(var(--c))" stroke-width="1.4" stroke-linejoin="round"/></svg><svg class="base" viewBox="0 0 28 34"><path d="M3 2.5L23 20.5L14.7 21.3L19 30L14.4 32L10.2 23L4 29Z" fill="#fff" style="stroke:rgb(var(--c))" stroke-width="1.4" stroke-linejoin="round"/></svg><span class="label">AI</span></div>`;
    edge = root.querySelector('.edge'); cursor = root.querySelector('.cursor'); ripple = root.querySelector('.ripple');
    (document.documentElement || document).appendChild(host);
  }
  function hide() {
    clearTimeout(expiry);
    edge?.classList.remove('on'); cursor?.classList.remove('on','down');
    if (host) host.dataset.active = 'false';
  }
  function expire() { clearTimeout(expiry); expiry = setTimeout(hide, 10000); }
  function show() {
    mount();
    for (const old of document.querySelectorAll('[data-mlabesss-overlay]')) if (old !== host) old.remove();edge.classList.add('on');host.dataset.active='true';
    if(!host.dataset.x){
      const x=Math.max(0,innerWidth-64),y=Math.max(0,Math.min(72,innerHeight-1));
      host.dataset.x=String(x);host.dataset.y=String(y);host.dataset.parked='true';
      cursor.style.transform=`translate3d(${x-3}px,${y-2.5}px,0)`;
    }
    cursor.classList.add('on');expire();
  }
  function update(msg) {
    if (!enabled || msg.kind === 'hide') { hide(); return; }
    show();
    // On the host, so the edge and the cursor glow in the same colour.
    host.style.setProperty('--c', msg.glow?.c || '217,119,87'); host.style.setProperty('--hot', msg.glow?.hot || '236,140,100');
    if(msg.kind==='activity' && msg.point && Number.isFinite(msg.point.x) && Number.isFinite(msg.point.y)){
      const x=Math.max(0,Math.min(innerWidth-1,msg.point.x)),y=Math.max(0,Math.min(innerHeight-1,msg.point.y));
      host.dataset.x=String(x);host.dataset.y=String(y);host.dataset.parked='false';
      cursor.style.transform=`translate3d(${x-3}px,${y-2.5}px,0)`;
    }
    if (msg.kind === 'pointer' && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
      const x=Math.max(0,Math.min(innerWidth-1,msg.x)), y=Math.max(0,Math.min(innerHeight-1,msg.y));
      host.dataset.x=String(x); host.dataset.y=String(y);
      host.dataset.parked='false';
      cursor.classList.toggle('down',msg.phase==='mousePressed');
      cursor.style.transform=`translate3d(${x-3}px,${y-2.5}px,0)`;
      cursor.classList.add('on');
      if(msg.phase==='mousePressed') {
        // Position with layout coordinates so the animated scale cannot also
        // scale the translation and pull the ring away from the click point.
        ripple.style.left=`${x}px`; ripple.style.top=`${y}px`;
        ripple.classList.remove('play'); void ripple.offsetWidth; ripple.classList.add('play');
      }
    }
    if(msg.kind==='activity' && !msg.active) hide();
  }
  const ready=chrome.storage.local.get('bridge_visual_enabled').then(values=>{enabled=values.bridge_visual_enabled!==false;}).catch(()=>{});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local' && changes.bridge_visual_enabled){enabled=changes.bridge_visual_enabled.newValue!==false;if(!enabled)hide();}
  });
  chrome.runtime.onMessage.addListener((msg,_sender,reply)=>{
    if(msg?.type!=='bridge_visual')return;
    // Screenshots are for the AI: it must see the page, not its own glow and cursor.
    if(msg.kind==='conceal'||msg.kind==='reveal'){
      const hidden=concealed=msg.kind==='conceal';
      clearTimeout(revealTimer);
      // In case the reveal never arrives (extension reloaded mid-screenshot).
      if(hidden) revealTimer=setTimeout(()=>{concealed=false;host?.style.removeProperty('visibility');},25000);
      for(const n of document.querySelectorAll('[data-mlabesss-overlay]')) n.style.setProperty('visibility',hidden?'hidden':'visible','important');
      if(!hidden){reply({ok:true});return;}
      let done=false;const go=()=>{if(!done){done=true;reply({ok:true});}};
      requestAnimationFrame(()=>requestAnimationFrame(go));setTimeout(go,60);
      return true;
    }
    ready.then(()=>{
      try { update(msg); reply({ok:true}); }
      catch { reply({ok:false}); } // Visual feedback must never block a tool.
    });
    return true;
  });
  addEventListener('pagehide',hide);
  addEventListener('blur',()=>cursor?.classList.remove('down'));
})();
