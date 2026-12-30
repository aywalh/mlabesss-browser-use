// A tab belongs to an AI work session until explicitly released or its MCP
// client disconnects. Pauses between individual tool calls are not completion.
export function createVisualFeedback({ send, inject, interval = setInterval, cancel = clearInterval }) {
  const active = new Map();
  const injecting = new Map();
  async function notify(tabId, data) {
    try { await send(tabId,{type:'bridge_visual',...data}); }
    catch {
      try {
        if(!injecting.has(tabId)) injecting.set(tabId, Promise.resolve().then(()=>inject(tabId)).finally(()=>injecting.delete(tabId)));
        await injecting.get(tabId);
        await send(tabId,{type:'bridge_visual',...data});
      } catch { /* Protected browser pages cannot host an overlay. */ }
    }
  }
  return {
    begin(tabId, owner = 'default') {
      const current=active.get(tabId);
      if(current){current.count++;current.owners.add(owner);return notify(tabId,{kind:'activity',active:true});}
      const timer=interval(()=>{const state=active.get(tabId);void notify(tabId,{kind:'activity',active:true,point:state?.point});},4000);
      active.set(tabId,{count:1,timer,owners:new Set([owner]),point:null});
      return notify(tabId,{kind:'activity',active:true});
    },
    end(tabId) {
      const current=active.get(tabId); if(!current)return;
      current.count=Math.max(0,current.count-1);
      if(current.owners.size || current.count) return notify(tabId,{kind:'activity',active:true});
      cancel(current.timer);active.delete(tabId);return notify(tabId,{kind:'hide'});
    },
    pointer(tabId,params) {
      if(Number.isFinite(params.x)&&Number.isFinite(params.y)) {
        const current=active.get(tabId);if(current)current.point={x:params.x,y:params.y};
        void notify(tabId,{kind:'pointer',x:params.x,y:params.y,phase:params.type});
      }
    },
    restore(tabId) {const current=active.get(tabId);if(current)return notify(tabId,{kind:'activity',active:true,point:current.point});},
    release(tabId,owner) {
      const current=active.get(tabId);if(!current)return;
      if(owner===undefined)current.owners.clear();else current.owners.delete(owner);
      if(current.owners.size || current.count)return;
      cancel(current.timer);active.delete(tabId);return notify(tabId,{kind:'hide'});
    },
    releaseOwner(owner) {return Promise.all([...active.keys()].map(tabId=>this.release(tabId,owner)));},
    clear() {for(const tabId of [...active.keys()]){const current=active.get(tabId);cancel(current.timer);active.delete(tabId);void notify(tabId,{kind:'hide'});}},
    forget(tabId) {const current=active.get(tabId);if(current)cancel(current.timer);active.delete(tabId);},
  };
}
