"use strict";
// Pure decisions only. Native navigation, inventory permissions and receipts
// remain in the existing PvE controller. Never infer repair or resupply success.
const FLAGS=Object.freeze(["pveEwarPriority","pveSmartAmmo","pveSupplyRetreat","pveCapRetreat","pveRecoveryResume"]);
const SAMPLE_MS=5000, HOLD_MS=20000, MAX_RECOVERY_TRIPS=3, DOCK_WAIT_MS=60000;
function ewarPriority(type){
 const text=String(type?.groupName||"")+" "+String(type?.name||type?.typeName||"");
 if(/\b(?:warp[ -]+scrambl\w*|warp[ -]+disrupt\w*)\b/i.test(text))return 3;
 if(/\b(?:energy[ -]+neutraliz\w*|energy[ -]+nosferatu|ecm|jamm\w*)\b/i.test(text))return 2;
 if(/\b(?:stasis[ -]+web\w*|webifier\w*|sensor[ -]+damp\w*|tracking[ -]+disrupt\w*|guidance[ -]+disrupt\w*)\b/i.test(text))return 1;
 return 0;
}
function sustainedReason(op,s,ship,now,hostile,supply){
 if(!hostile||(!s.pveSupplyRetreat&&!s.pveCapRetreat)){op.supplyWatch=null;return null;}
 if(op.supplyWatch&&now<op.supplyWatch.next)return null;
 const previous=op.supplyWatch;let reason=null;
 const cap=ship?.capacitorChargeRatio;
 if(s.pveCapRetreat&&Number(ship?.capacitorCapacity)>0&&typeof cap==="number"&&Number.isFinite(cap)&&cap>=0&&cap<=1&&cap*100<=(s.pveCapReserve??25))reason="capacitor";
 if(!reason&&s.pveSupplyRetreat){const state=supply?.();if(state?.known===true&&state.ready===false&&!state.pending)reason="supplies";}
 const since=reason&&previous?.reason===reason&&now<=previous.next+SAMPLE_MS?previous.since:now;
 op.supplyWatch={reason,since,next:now+SAMPLE_MS};
 return reason&&now-since>=HOLD_MS?reason:null;
}
module.exports={FLAGS,SAMPLE_MS,HOLD_MS,MAX_RECOVERY_TRIPS,DOCK_WAIT_MS,ewarPriority,sustainedReason};
