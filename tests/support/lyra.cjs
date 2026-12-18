'use strict';
const assert=require('node:assert/strict');
module.exports=function capture(session){
  const received=[],legacy=session.sendNotification;
  session.sendNotification=function(name,target,args){
    if(name!=='OnAutoMiningLyra')return legacy?.apply(this,arguments);
    received.push(JSON.parse(args[0]));
  };
  require('../../lib/lyraEvents').attach(session);
  assert.equal(require('../../lib/lyraEvents').listen([session.characterID,1023],session),1023);
  return (...keys)=>{
    assert.deepEqual(received.map(e=>e.key+(e.detail?'/'+e.detail:'')),keys);
    for (const [i,e] of received.entries()) {
      assert.equal(e.seq,i+1);
      assert.equal(e.pilot,session.characterID);
      assert.equal(e.v,1);
    }
  };
};
