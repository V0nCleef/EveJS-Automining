# coding: utf-8
# AutoMining owns the event facts and navigation. The shared renderer owns all presentation.
_am_lyra = None
_am_lyra_epoch = 0
_am_lyra_cache = {}
_AM_LYRA_EVENTS = ('retreat','stopped','full','belt','drone','delivered','reinforcement','jettison','fleetApproach','fleetDelivery')
_AM_LYRA_TITLES = ('Emergency retreat','Job needs attention','Hold full and docking','Belt arrival','Drone launch, recall or swap',
    'Hauler delivery complete','PvE reinforcement dispatch','Ore or ice jettisoned','Approaching fleet booster','Fleet hangar delivery')
_AM_LYRA_COPY = {
    'retreat':('blocked','Emergency retreat!','We are heading back to safety.',4),
    'stopped':('blocked','Your job needs attention.','Check the job before restarting.',9),
    'full':('resumed','Hold full. Heading home!','Starting the trip to unload.',6),
    'belt':('resumed','We reached the belt.','Our PvE patrol is on site.',10),
    'drone':('resumed','Drones launched.','The new drones are in space.',3),
    'delivered':('last','Cargo delivered.','The station received our cargo.',8),
    'reinforcement':('resumed','The fleet needs backup!',"Call accepted. Preparing to undock.",10),
    'jettison':('sales','Jettison confirmed.','Resources transferred to a jetcan.',6),
    'fleetApproach':('resumed','Heading to the booster.','Moving into range to unload.',6),
    'fleetDelivery':('last','Ore transferred!',"Delivered to the fleet hangar.",6)
}

class _AMLyraPilot(object):
    mod_id, title = 'mining', 'AutoMining'
    defaults = dict(mining=True,mode='off',menu='portrait',retreat=True,stopped=True,full=True,belt=False,drone=False,
                    delivered=True,reinforcement=False,jettison=False,fleetApproach=False,fleetDelivery=False)
    options = dict(mode=('off','important','custom'),menu=('hidden','portrait'))
    def __init__(self):
        self.session, self.characterID, self.generation = session, session.charid, _am_lyra_epoch
        self.blue, self.uthread = _am_blue, _am_uthread
        self.settings = globals().get('settings',getattr(_lc_b,'settings',None))
        self.sequence = 0
        self.mask,self.busy=0,False
        self.handle = _lc_register(self)

    def usable(self):
        return (self.session is session and self.characterID == getattr(session,'charid',None)
                and self.generation == _am_lyra_epoch and globals().get('_am_is_active',lambda:True)())

    def sleep(self,ms):
        self.blue.pyos.synchro.SleepWallclock(ms)

    def origin(self):
        style = _am_origin(getattr(session,'raceID',None),getattr(session,'bloodlineID',None))
        return 'Neutral' if style=='opal' else style.title()

    def getPortrait(self,key,valid):
        if not valid():return None
        if key not in _am_lyra_cache:
            keys=[key.split('-')[0]+'-'+pose for pose in ('awake','reactions')]
            _am_pictures('AutoMiningLyraArtwork',keys,_am_lyra_cache.__setitem__,False,valid)
        return _am_lyra_cache.get(key) if valid() else None

    def allowed(self,p,kind,preview):
        if kind not in _AM_LYRA_EVENTS or not p['enabled'] or not p['mining'] or p['muteMining']:
            return False
        return preview or (p['mode']=='important' and kind in ('retreat','stopped')) or (p['mode']=='custom' and p[kind])

    def describe(self,kind,payload,preview):
        reaction,title,sub,page=_AM_LYRA_COPY[kind]
        if kind=='drone' and payload=='recall':
            title,sub='Drones recalled.','Confirmed back in the drone bay.'
        elif kind=='drone' and payload=='swap':
            title,sub='Drone group changed.','The new group is in space.'
        if preview and kind=='jettison':
            title,sub='Ore jettisoned.',u'8,000 m\u00b3 of ore ready for pickup.'
        return dict(reaction=reaction,title=_am_tr(title),sub=_am_tr(sub),action=_am_tr('Open AutoMining'))

    def activate(self,kind,payload,preview):
        if not self.usable():return
        _am_open_hud(None)
        if self.usable() and _am_window_class:
            window=_am_window_class.GetIfOpen()
            if window and window.ValidCharacter():
                page=_AM_LYRA_COPY[kind][3]
                window.tabs.SelectByIdx(page if page in window.JobPages() else 9)

    def wanted(self):
        p=self.handle.prefs.read()
        return sum(1<<i for i,k in enumerate(_AM_LYRA_EVENTS) if self.allowed(p,k,False))

    def sync(self):
        if self.busy or not self.handle.available:return
        try:
            if self.mask==self.wanted():return
            self.busy=True
            self.uthread.new(self.subscribe)
        except Exception:self.busy=False

    def subscribe(self):
        try:
            while self.handle.available:
                mask=self.wanted()
                if self.mask==mask:return
                reply=sm.RemoteSvc('miningScanMgr').AutoMiningLyraListen(self.characterID,mask)
                if reply!=mask:return
                self.mask=mask
        except Exception:self.diagnostic('Subscription unavailable')
        finally:self.busy=False

    def changed(self):
        self.sync()
        for name in ('_am_window_class','_am_fleet_command_class'):
            cls=globals().get(name)
            if cls and self.usable():
                w=cls.GetIfOpen()
                if w and not w.destroyed and w._orbitCharacter==self.characterID:
                    w.LyraSync()
                    if w._page=='lyra':w.LyraPanel()

    def diagnostic(self,message):
        print('AUTOMINING_LYRA:UNAVAILABLE')

def _am_lyra_close():
    global _am_lyra, _am_lyra_epoch
    old, _am_lyra = _am_lyra, None
    _am_lyra_epoch += 1
    if old:
        try:old.handle.close()
        except Exception:pass

def _am_lyra_ready():
    global _am_lyra
    if _am_lyra and _am_lyra.usable() and _am_lyra.handle.available:return _am_lyra
    _am_lyra_close()
    if getattr(session,'charid',None) and globals().get('_am_is_active',lambda:True)():
        try:
            _am_lyra = _AMLyraPilot()
            _am_lyra.sync()
        except Exception:pass
    return _am_lyra

def _am_lyra_event(key,identity,detail=''):
    try:
        pilot=_am_lyra
        if pilot and pilot.usable() and key in _AM_LYRA_EVENTS:
            return pilot.handle.notify(key,identity,detail,priority=key in ('retreat','stopped'))
    except Exception:pass
    return False

def _am_lyra_receive(self,raw):
    try:
        pilot=_am_lyra
        if not pilot or not pilot.usable() or not isinstance(raw,basestring) or len(raw)>240:return
        item=_am_json.loads(raw)
        if not isinstance(item,dict) or set(item)!=set(('v','pilot','seq','key','detail')):return
        if type(item['v']) is not int or item['v']!=1 or type(item['pilot']) not in (int,long) or item['pilot']!=pilot.characterID:return
        key,detail,seq=item['key'],item['detail'],item['seq']
        if key not in _AM_LYRA_EVENTS or type(seq) not in (int,long) or not pilot.sequence<seq<=9007199254740991:return
        if detail!='' and not (key=='drone' and detail=='recall'):return
        pilot.sequence=seq
        return _am_lyra_event(key,seq,detail)
    except Exception:pass

if 'OnAutoMiningLyra' not in EveCommandService.__notifyevents__:
    EveCommandService.__notifyevents__ = list(EveCommandService.__notifyevents__) + ['OnAutoMiningLyra']
    EveCommandService.OnAutoMiningLyra = _am_lyra_receive
