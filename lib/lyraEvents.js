"use strict";
// Session-bound notifications only. No polling, saved state, command data or player-supplied text.
const clients = new WeakMap();
const kinds = new Set(["retreat","stopped","full","belt","drone","delivered",
  "reinforcement","jettison","fleetApproach","fleetDelivery"]);
const bits = new Map([...kinds].map((key,index)=>[key,1<<index]));
function currentPilot(session) {
  const id=Number(session?.characterID || session?.charid);
  if (!Number.isSafeInteger(id) || id<1 || session._characterControlDisconnected || session.socket?.destroyed) {
    clients.delete(session);
    return 0;
  }
  return id;
}
function attach(session) {
  const pilot = currentPilot(session);
  if (!pilot) return;
  if (clients.get(session)?.pilot !== pilot)
    clients.set(session,{pilot,sequence:0,last:new Map(),mask:0});
}
function listen(args,session) {
  const client=clients.get(session);
  if (!client || client.pilot!==currentPilot(session) ||
      args?.length!==2 || args[0]!==client.pilot || !Number.isInteger(args[1]) ||
      args[1]<0 || args[1]>=(1<<kinds.size)) return -1;
  client.mask=args[1];
  return client.mask;
}
function signal(session,key,operation,detail="") {
  try {
    const client=clients.get(session);
    if (!client || client.pilot!==currentPilot(session) ||
        !(client.mask & bits.get(key)) || (detail && (key!=="drone" || detail!=="recall"))) return false;
    const previous=client.last.get(key), now=Date.now();
    // Retain only one small identifier per category. Merge rows from the same deposit.
    if (previous && ((operation!=null && previous.id===operation) ||
        (key==="stopped" && now-previous.at<5000))) return false;
    session.sendNotification("OnAutoMiningLyra","clientID",[JSON.stringify({
      v:1,pilot:client.pilot,seq:++client.sequence,key,detail
    })]);
    client.last.set(key,{id:operation,at:now});
    return true;
  } catch { return false; } // Optional feedback must never interrupt an action.
}
module.exports={attach,listen,signal};
