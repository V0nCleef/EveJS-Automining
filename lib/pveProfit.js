"use strict";
// A bounded RAM-only session view. The native balance-only projection avoids
// cloning a wallet journal. Net wallet change includes unrelated transactions;
// it must not be represented as attributable bounties or realized profit.
function createPVEProfit({clock=Date.now,balance=()=>null}={}) {
 const runs=new WeakMap();
 function read(session){try{const n=balance(session);return typeof n==='number'&&Number.isFinite(n)?n:null;}catch{return null;}}
 function start(session,s){const now=clock(),value=read(session);runs.set(s,{started:now,sampled:now,baseline:value,last:value,completed:0,ended:null});}
 function sample(session,s,force=false){const r=runs.get(s);if(!r||r.ended!==null)return;if(!force&&clock()-r.sampled<10000)return;const value=read(session);r.sampled=clock();if(value===null){r.last=null;return;}if(r.baseline===null){r.baseline=value;r.started=r.sampled;}r.last=value;}
 function completed(session,s){const r=runs.get(s);if(!r||r.ended!==null)return;r.completed++;sample(session,s,true);}
 function stop(session,s){const r=runs.get(s);if(!r||r.ended!==null)return;sample(session,s,true);r.ended=clock();}
 function view(s){const r=runs.get(s);if(!r)return null;const seconds=Math.max(0,((r.ended??clock())-r.started)/1000),delta=r.baseline===null||r.last===null?null:r.last-r.baseline;return {seconds,completed:r.completed,walletDelta:delta,iskPerHour:delta===null||seconds<60?null:delta*3600/seconds,netPerSite:delta===null||!r.completed?null:delta/r.completed,sitesPerHour:seconds<60?null:r.completed*3600/seconds,sampledAt:r.sampled};}
 return {start,sample,completed,stop,view};
}
module.exports={createPVEProfit};
