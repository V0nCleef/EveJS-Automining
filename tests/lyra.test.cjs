'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), crypto=require('node:crypto'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const events=require('../lib/lyraEvents');
class Scan{}
require('../lib/jobArtwork').installJobArtwork(Scan,root);
const svc=new Scan();
test('Lyra is silent without an authenticated pilot, with a stale mask or after turning off',()=>{
  const log=[],s={characterID:52,sendNotification:(n,t,a)=>log.push(JSON.parse(a[0]))};
  const set=(...args)=>svc.Handle_AutoMiningLyraListen(args,s), emit=(key,id)=>events.signal(s,key,id);
  assert.equal(set(52,3),-1);
  events.attach(s);
  for (const args of [[53,2],[52,1024],[52,-1],[52,true],[52,2.1],[52,1023,0]])assert.equal(set(...args),-1);
  assert.equal(emit('stopped',1),false);assert.equal(set(52,3),3);
  assert.equal(emit('retreat',2),true);assert.equal(emit('retreat',2),false);
  assert.equal(emit('stopped',3),true);assert.equal(emit('fleetDelivery',5),false);
  assert.equal(set(52,1023),1023);assert.equal(emit('fleetDelivery',5),true);
  assert.equal(emit('other',8),false);assert.equal(set(52,0),0);assert.equal(emit('jettison',6),false);
  set(52,1023);s.characterID=53;assert.equal(emit('jettison',7),false);assert.equal(set(53,3),-1);
  events.attach(s);assert.equal(emit('jettison',7),false);
  assert.deepEqual(log.map(v=>[v.pilot,v.seq,v.key]),[[52,1,'retreat'],[52,2,'stopped'],[52,3,'fleetDelivery']]);
  s.sendNotification=()=>{throw Error('disconnected')};set(53,3);assert.equal(emit('retreat',7),false);
});
test('Disconnected character control invalidates the session before socket shutdown',()=>{
  let sends=0;
  const s={characterID:71,socket:{destroyed:false},sendNotification(){sends++;}};
  for(const prop of ['_characterControlDisconnected','socket']){
    events.attach(s);assert.equal(events.listen([71,3],s),3);
    if(prop==='socket')s.socket.destroyed=true;else s[prop]=true;
    assert.equal(events.signal(s,'retreat',1),false);
    events.attach(s);assert.equal(events.listen([71,3],s),-1);
    if(prop==='socket')s.socket.destroyed=false;else s[prop]=false;
    assert.equal(events.listen([71,3],s),-1);
    assert.equal(sends,0);
  }
});
test('All ten Lyra textures use checked 192 px artwork independent of the login and job PNGs',()=>{
  const call=(args,s={characterID:81})=>JSON.parse(svc.Handle_AutoMiningLyraArtwork(args,s));
  const manifest=call([]).artwork;
  assert.equal(Object.keys(manifest).length,10);assert(!call([],{}).success);
  for (const [key,row] of Object.entries(manifest)){
    const val=call([key,row.sha256,0]);assert(val.success);
    const raw=Buffer.from(val.chunk,'base64');
    assert(raw.length<=65536);assert.equal(raw.length,row.bytes);
    assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),row.sha256);
    assert.equal(raw.readUInt32BE(16),192);assert.equal(raw.readUInt32BE(20),192);
    for(const args of [[key,row.sha256,1],[key,'0'.repeat(64),0],['../a',row.sha256,0]])
      assert(!call(args).success);
  }
});
test('Language lookup requires the pilot and exact built-in language digest',()=>{
  const get=(key,digest,session)=>svc.Handle_AutoMiningLanguage([key,digest],session);
  const digest=crypto.createHash('sha256').update(JSON.stringify(require('../client/locales.json').translations.de)).digest('hex');
  assert.equal(get('de',digest,{}),'');assert.equal(get('../',digest,{characterID:1}),'');
  assert.equal(get('de','0'.repeat(64),{characterID:1}),'');
  assert(get('de',digest,{characterID:1}).length>0);
});
