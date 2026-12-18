import hashlib, json, base64, tempfile, unittest, weakref
import os
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace as NS

root=Path(__file__).resolve().parents[1]
def namespace():
    scope={'EveCommandService':NS(__notifyevents__=[]),'long':int,'unicode':str,'session':NS(charid=17)}
    for file in ('artwork.py','hud.py'):
        exec((root/'client'/file).read_text(encoding='utf8'),scope)
    return scope

class Orbit(unittest.TestCase):
    def test_launcher_choice_wins_only_for_a_valid_faction(self):
        origin=namespace()['_am_origin']
        for choice in ('Amarr','Caldari','Minmatar','Gallente'):
            with patch.dict(os.environ,AUTOMINING_LYRA_FACTION=choice):
                self.assertEqual(origin(1,2),choice.lower())
                self.assertEqual(origin(None,None),choice.lower())
        for invalid in ('','Opal','../amarr','caldari+gallente','unknown'):
            with patch.dict(os.environ,AUTOMINING_LYRA_FACTION=invalid):
                self.assertEqual(origin(4,6),'amarr')
                self.assertEqual(origin(None,None),'opal')
    @patch.dict(os.environ, AUTOMINING_LYRA_FACTION='')
    def test_pilot_origin(self):
        origin=namespace()['_am_origin']
        for race,group,ids in [(1,'caldari',[1,2,11]),(2,'minmatar',[3,4,14]),(4,'amarr',[5,6,13]),(8,'gallente',[7,8,12])]:
            for blood in ids:self.assertEqual(origin(race,blood),group)
        for race,blood in [(1,4),(0,0),(None,None),(False,1),(4,888),(1,True)]:
            self.assertEqual(origin(race,blood),'opal')
    def test_motion_follows_status_and_never_conceals_errors(self):
        idle=namespace()['_am_idle']
        self.assertTrue(idle(dict(enabled=False,status='AutoMining is off.')))
        for status in ['Paused while docked. AutoMining resumes in space.','Waiting for matching resources nearby.','Mining modules manually paused. Click Start / Resume to re-enable.','Transport ready for global fleet pickups.']:
            self.assertTrue(idle(dict(enabled=True,status=status)))
        for status in ['Mining with 1 module(s).','Waiting for target locks.', 'Transport paused: select an eligible ship.', 'Paused during travel or cloak.', 'Connecting to AutoMining...']:
            self.assertFalse(idle(dict(enabled=True,status=status)))
        for data in [{},dict(enabled=False,status='Could not unload'),dict(enabled=False,haul={'id':7}),dict(enabled=False,fleetOverride={'leader':'Test'})]:
            self.assertFalse(idle(data))
    def test_verified_short_path_lifecycle(self):
        files=root/'assets/orbit'
        entries=json.loads((files/'manifest.json').read_text())
        calls=[];queue=[]
        self.assertEqual(len(entries),28)
        class Remote:
            def AutoMiningOrbitArtwork(self,*args):
                calls.append(args)
                if not args:return json.dumps(dict(success=True,artwork=entries))
                key,digest,offset=args
                body=(files/(key+'.png')).read_bytes()
                self_test.assertEqual(digest,hashlib.sha256(body).hexdigest())
                part=base64.b64encode(body[offset:offset+131072]).decode()
                return json.dumps(dict(success=True,job=key,offset=offset,sha256=digest,bytes=len(body),chunk=part))
        class Pane:
            destroyed=False
            _orbitCharacter=17
            def __init__(self,group):
                self._orbitID=group
            def OrbitArt(self,rows):
                self.images=dict(rows)
        self_test=self
        with tempfile.TemporaryDirectory() as directory:
            base=Path(directory)/('test-'+'x'*max(0,162-len(directory)))
            def session():
                env=namespace()
                env.update(_am_json=json,_am_uthread=NS(new=lambda func,*args:queue.append((func,args))),sm=NS(RemoteSvc=lambda _:Remote()),
                    _am_blue=NS(paths=NS(ResolvePathForWriting=lambda key:str(base/key.split('cache:/')[1])),pyos=NS(synchro=NS(SleepWallclock=lambda _:None))))
                return env
            def drain():
                func,args=queue.pop(0)
                func(*args)
            for group in ['amarr','caldari','minmatar','gallente','opal']:
                ui,other=Pane(group),Pane(group)
                env=session()
                env['_am_load_orbit'](ui);env['_am_load_orbit'](other)
                self.assertEqual(len(queue),1);drain()
                self.assertEqual(ui.images,other.images)
                self.assertEqual(len(ui.images),4 if group=='opal' else 9)
                for pose,key in ui.images.items():
                    self.assertTrue(key.startswith('cache:/Pictures/AM/'))
                    local=base/key.split('cache:/')[1]
                    self.assertLess(len(str(local)),238)
                    item=pose if pose.startswith('space-') else group+'-'+pose
                    self.assertEqual(local.read_bytes(),(files/(item+'.png')).read_bytes())
                calls.clear()
                session()['_am_load_orbit'](ui);drain()
                self.assertEqual(calls,[()])
            other=Pane('gallente')
            env=session();env['_am_load_orbit'](other)
            env['session'].charid=41;drain()
            self.assertFalse(other.images)

if __name__=='__main__':unittest.main()
