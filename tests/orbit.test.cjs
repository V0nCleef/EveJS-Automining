const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'), art=require('../lib/jobArtwork');
test('Launcher faction is local to the captured profile and never changes the preferences file',t=>{
  const {launcherFaction}=require('../helper');
  const base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'orbit-theme-'));
  const win=process.platform==='win32',key=win?'APPDATA':'XDG_CONFIG_HOME',old=process.env[key];
  const home=fs.realpathSync.native(base);
  process.env[key]=home;
  const cfg=path.join(home,win?'EveJS-Launcher':'evejs-launcher');
  const ini=path.join(cfg,'orbit.ini');
  const a={root:path.join(cfg,'Profiles','alpha')};
  const b={root:path.join(cfg,'Installations','install-22','Profiles','beta')};
  t.after(()=>{
    if(old===undefined)delete process.env[key];else process.env[key]=old;
    fs.rmSync(base,{recursive:true,force:true});
  });
  fs.mkdirSync(cfg);
  assert.equal(launcherFaction(a),'');
  for(const theme of ['Gallente','Caldari','Amarr','Minmatar']){
    const body='\uFEFF[General]\r\nempire='+theme+'\r\n[lyra]\r\nempire=unrelated\r\n';
    fs.writeFileSync(ini,body);
    for(const p of [a,b])assert.equal(launcherFaction(p),theme.toLowerCase());
    for(const p of [null,{}, {root:path.join(home,'Profiles','fake')}, {root:path.join(cfg,'different','alpha')}])
      assert.equal(launcherFaction(p),'');
    assert.equal(fs.readFileSync(ini,'utf8'),body);
  }
  for(const body of ['','[Other]\nempire=Amarr','[General]\nempire=../amarr','[General]\nempire=Opal',
     '[General]\nempire=Gallente\nempire=Amarr','[General]\nempire=Minmatar\n'+'x'.repeat(65536)]){
    fs.writeFileSync(ini,body);
    assert.equal(launcherFaction(a),'');
  }
  fs.writeFileSync(ini,'[General]\nempire=Amarr\n');
  fs.linkSync(ini,path.join(home,'unexpected.ini'));
  assert.equal(launcherFaction(a),'');
});
test('Orbit and the original banners use separate fixed manifests, session checks and hashes',()=>{
  class Service{}
  art.installJobArtwork(Service,root);
  const client=new Service(),read=(...args)=>JSON.parse(client.Handle_AutoMiningOrbitArtwork(args,{characterID:1234}));
  const rows=read().artwork;
  assert.equal(Object.keys(rows).length,28);
  assert.equal(JSON.parse(client.Handle_AutoMiningOrbitArtwork([],{})).success,false);
  for(const [key,r] of Object.entries(rows)){
    let pieces=[];
    for(let offset=0;offset<r.bytes;offset+=art.CHUNK_BYTES){
      const p=read({type:'wstring',value:key},Buffer.from(r.sha256),offset);
      assert.ok(p.success);assert.equal(p.offset,offset);
      pieces.push(Buffer.from(p.chunk,'base64'));
    }
    const body=Buffer.concat(pieces);
    assert.equal(crypto.createHash('sha256').update(body).digest('hex'),r.sha256);
    assert.equal(body.length,r.bytes);
    assert.deepEqual(body,fs.readFileSync(path.join(root,'assets','orbit',key+'.png')));
    assert.equal(read(key,r.sha256,1).success,false);
    assert.equal(read(key,'0'.repeat(64),0).success,false);
    assert.equal(JSON.parse(client.Handle_AutoMiningJobArtwork([key,r.sha256,0],{characterID:1})).success,false);
  }
  for(const key of ['mining','../../loader','opal-sky','amarr-fake','__proto__'])assert.equal(read(key,'0'.repeat(64),0).success,false)
});
test('Visual update stays within both delivery budgets without embedding any PNG data',()=>{
  const d=require('../lib/loginDelivery').createDelivery(root);
  assert.ok(Buffer.byteLength(d.source)<=256*1024);
  const s=require('../lib/clientSource').buildClientSource(root);
  assert.ok(s.includes('_am_load_orbit')&&!s.includes('iVBORw0KGgo')&&!s.includes('root:/amfc39'));
  assert.equal((s.match(/AutoMiningOrbitArtwork/g)||[]).length,1);
});
