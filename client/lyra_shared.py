# -*- coding: utf-8 -*-
"""Standalone EveJS Lyra native UI. Both mods package these same bytes."""
import math as _lc_math
try:
    import __builtin__ as _lc_b
except ImportError:
    import builtins as _lc_b
    long=int
    basestring=str
    unicode=str

_LC_PROTOCOL='lyra/1.0-dev2'
_LC_SERVICE='_evejs_lyra_service_v1'
_LC_UNIFORMS={1:'Caldari',2:'Minmatar',4:'Amarr',8:'Gallente'}
_LC_COLOURS={'Caldari':(.44,.77,1.,1.), 'Amarr':(.98,.79,.45,1.),
    'Minmatar':(1.,.58,.39,1.), 'Gallente':(.408,.686,.663,1.), 'Neutral':(.79,.80,.91,1.)}
_LC_MUTES={'buyers':'muteBuyers','mining':'muteMining'}
_LC_DEFAULTS=dict(enabled=True,theme='auto',motion=True,size=128,seconds=7,
                  x=8800,y=8500,muteBuyers=False,muteMining=False)
_LC_OPTIONS=dict(theme=('auto','pilot','Caldari','Amarr','Gallente','Minmatar','Neutral'),
                 size=(106,128,152),seconds=(4,7,12))

def _lc_style(owner,theme):
    if theme=='auto':
        value=owner.origin()
        if value in _LC_COLOURS:return value
    if theme in ('auto','pilot'):
        return _LC_UNIFORMS.get(getattr(owner.session,'raceID',None) or getattr(owner.session,'raceid',None),'Neutral')
    return theme if theme in _LC_COLOURS else 'Neutral'

def _lc_now(owner):
    return owner.blue.os.GetWallclockTimeNow()/10000000.

def _lc_report(owner,message):
    try:owner.diagnostic(message)
    except Exception:pass

def _lc_str(text,limit):
    if not isinstance(text,basestring):return u''
    return u' '.join(unicode(text).replace(u'<',u'\u2039').replace(u'>',u'\u203a').split())[:limit]
_LC_KEY = '_evejs_lyra_overlay_v1'
_LC_ACCENT = (.39, .87, .82, 1.)
_LC_TEXT = (.90, .94, .98, 1.)
_LC_SOFT = (.65, .76, .82, 1.)
_LC_WARN = (1., .68, .42, 1.)
_LC_BG = (.034, .086, .12, .99)
_LC_BASE = (.08, .15, .19, 1.)
_LC_SLOTS = {0:0,1:1,2:2,4:3,5:4,7:5}

def _lc_tiles(size):
    # Adjacent regions share rounded edges at every UI size. No double blend.
    def edge(point):return (size*point+96)//192
    result=[]
    for x,y,right,bottom in ((0,0,192,74),(0,74,54,118),(142,74,192,118),
                              (0,118,192,192),(54,74,142,118)):
        result.append((edge(x),edge(y),edge(right)-edge(x),edge(bottom)-edge(y),
                       (x,y,right-x,bottom-y)))
    return result

def _lc_expression(mood):
    slot=_LC_SLOTS[mood]
    return (4+96*(slot%2),2+48*(slot//2))
def _lc_limits(x,y,width,height,size,bw,bh):
    x=int(round(8+max(0,width-size-16)*x/10000.))
    y=int(round(8+max(0,height-size-16)*y/10000.))
    bx=max(8,min(width-bw-8,x+(size-bw)//2))
    by=y-bh-12 if y>=bh+20 else min(height-bh-8,y+size+12)
    return x,y,bx,max(8,by)

def _lc_ease(t):
    x=max(0.,min(1.,t))
    return x*x*(3-2*x)

def _lc_jump(t,start,end):
    x=(t-start)/(end-start)
    return 4*x*(1-x) if 0 < x < 1 else 0.

def _lc_motion(key,t,space):
    rise=1.-(1.-min(1.,max(0.,(t-.175)/.518)))**2.5
    drop=min(1.,max(0.,(t-.693)/.167))
    gate=_lc_ease(t/.29)*(1-_lc_ease((t-.865)/.385))
    lift=min(.19,max(0.,space))
    offset=1.05*(1-rise)-lift*(rise-drop*drop)-.05*_lc_jump(t,.927,1.085)
    s=max(0.,t-.92)
    face,dx=0,0.
    blink=2.2<s%3.8<2.34
    if key=='sales':
        face=1 if .29<s<.95 else 0
        offset-=min(lift,.079)*_lc_jump(s,.15,.88)
        dx=-.034*_lc_jump(s,.22,.9)
    elif key=='last':
        face=2 if .12<s<1.28 else 0
        offset-=min(lift,.098)*(_lc_jump(s,.12,.71)+.64*_lc_jump(s,.71,1.2))
    elif key=='blocked':
        face=4 if s<.5 else 5
        offset-=min(lift,.046)*_lc_jump(s,0,.49)
        dx=.043*_lc_math.sin(15*s)*_lc_jump(s,.1,1.52)
    elif key=='resumed':
        face=2 if .24<s<.85 else 0
        offset+=.032*(_lc_jump(s,.41,.78)+_lc_jump(s,.85,1.22))
    offset+=.009*_lc_math.sin(3*s)
    return gate,offset,dx,7 if blink and key!='blocked' else face,_lc_ease((t-.84)/.32)

class _LyraPrefs(object):
    def __init__(self,owner):
        self.owner=owner
        self.pilot=owner.characterID
        self.epoch=owner.generation
        if owner.mod_id not in _LC_MUTES:raise ValueError('Unknown Lyra adapter')
        self.defaults=dict(owner.defaults)
        self.defaults.update(_LC_DEFAULTS)
        self.options=dict(owner.options)
        self.options.update(_LC_OPTIONS)
    def valid(self):
        a=self.owner
        try:
            return bool(self.pilot and a.usable() and self.pilot==a.characterID and
                        self.pilot==getattr(a.session,'charid',None) and self.epoch==a.generation)
        except Exception:return False
    def store(self):
        if not self.valid():raise RuntimeError('Pilot changed')
        return (getattr(self.owner,'settings',None) or getattr(_lc_b,'settings',None)).char.ui
    def key(self,k):
        return 'evejs.lyra.v1.'+('' if k in _LC_DEFAULTS else self.owner.mod_id+'.')+k
    def accepts(self,k,v):
        if k not in self.defaults:return False
        if k in ('x','y'):return type(v) in (int,long) and 0<=v<=10000
        if k in self.options:
            return type(v) is not bool and isinstance(v,(int,long,basestring)) and v in self.options[k]
        return type(v) is bool
    def read(self):
        db=self.store()
        result=dict(self.defaults)
        for k in result:
            v=db.Get(self.key(k),result[k])
            if self.accepts(k,v):result[k]=v
        return result
    def save(self,k,v):
        if not self.accepts(k,v):raise ValueError('Invalid Lyra preference')
        self.store().Set(self.key(k),v)
        if k not in ('x','y'):
            service=getattr(_lc_b,_LC_SERVICE,None)
            if getattr(service,'protocol',None)==_LC_PROTOCOL and service.pilot==self.pilot:
                service.refresh(self.owner.mod_id,k in _LC_DEFAULTS)

class _LyraHandle(object):
    def __init__(self,adapter):
        self.owner=adapter
        self.mod_id=adapter.mod_id
        self.seen=[]
        self.prefs=_LyraPrefs(adapter)
        self.service=None
    @property
    def available(self):
        return self.service is not None and self.prefs.valid()
    def allowed(self,kind,preview,placement=False):
        if not self.available:return False
        try:
            p=self.prefs.read()
            if not p['enabled']:return False
            if placement:return True
            return (p.get(self.mod_id,True) and not p[_LC_MUTES[self.mod_id]] and
                    bool(self.owner.allowed(p,kind,preview)))
        except Exception:
            _lc_report(self.owner,'Lyra event permission unavailable')
            return False
    def notify(self,kind,identity,payload=None,priority=False):
        if not self.available or not isinstance(identity,(int,long,basestring)) or type(identity) is bool:return False
        try:
            token=unicode(identity)
            if not token or len(token)>256:return False
            return self.service.offer(self,kind,payload,token,False,False,bool(priority))
        except Exception:
            _lc_report(self.owner,'Lyra event unavailable')
            return False
    def preview(self,kind):
        return self.available and self.service.offer(self,kind,None,None,True,False,False)
    def place(self):
        return self.available and self.service.offer(self,None,None,None,False,True,False)
    def refresh(self):
        if self.service:self.service.refresh(self.owner.mod_id,False)
    def close(self):
        if self.service:self.service.drop(self)

class _LyraService(object):
    protocol=_LC_PROTOCOL
    def __init__(self,pilot):
        self.pilot=pilot
        self.members={}
        self.pending=[]
        self.card=None
        self.busy=False
    def drop(self,h):
        if self.members.get(h.mod_id) is not h:return
        del self.members[h.mod_id]
        h.service=None
        h.seen=[]
        self.pending=[p for p in self.pending if p[0] is not h]
        if self.card and self.card.handle is h:self.card.close()
        if not self.members and getattr(_lc_b,_LC_SERVICE,None) is self:delattr(_lc_b,_LC_SERVICE)
    def refresh(self,source,shared):
        self.pending=[p for p in self.pending if p[0].allowed(p[1],p[4],p[5])]
        c=self.card
        if c and not c.handle.allowed(c.event,c.preview,c.placement):c.close()
        for key,h in list(self.members.items()):
            if not h.available:continue
            if shared or key==source:
                try:h.owner.changed()
                except Exception:pass
    def offer(self,h,kind,payload,identity,preview,placement,urgent):
        if not h.allowed(kind,preview,placement):return False
        active=self.card
        try:now=_lc_now(h.owner)
        except Exception:return False
        record=(h,kind,payload,identity,preview,placement,urgent,now)
        if preview or placement:
            if active and (active.placement or active.drag or active.urgent):return False
            self.pending.insert(0,record)
        else:
            token=(kind,identity)
            if token in h.seen:return False
            self.pending=[p for p in self.pending if 0<=now-p[7]<=60]
            if len(self.pending)>=12:
                index=next((i for i,p in enumerate(self.pending) if not any(p[4:7])),None)
                if index is None:return False
                del self.pending[index]
            h.seen=(h.seen+[token])[-256:]
            self.pending.append(record)
            if urgent:self.pending.sort(key=lambda v:not v[6])
        if active and not active.placement and not active.drag and not active.urgent and (placement or preview or urgent):
            active.close()
        self.pump()
        # True means scheduled. A texture may still fail asynchronously.
        return (self.card is not None and self.card.ticket is record) or any(p is record for p in self.pending)
    def release(self,card):
        if self.card is card:
            self.card=None
            self.pump()
    def pump(self):
        if self.busy or self.card:return
        self.busy=True
        try:
            while self.pending and not self.card:
                record=self.pending.pop(0)
                h,kind,payload,identity,preview,place,urgent,stamp=record
                try:
                    if not h.allowed(kind,preview,place) or not 0<=_lc_now(h.owner)-stamp<=60:continue
                    if getattr(_lc_b,_LC_KEY,None) is not None:continue
                    self.card=_LyraFloat(h,kind,payload,preview,place,urgent)
                    self.card.ticket=record
                    self.card.start()
                except Exception:
                    failed=self.card
                    self.card=None
                    if failed:failed.close()
                    _lc_report(h.owner,'Lyra display unavailable')
        finally:self.busy=False

def _lc_register(adapter):
    h=_LyraHandle(adapter)
    if not h.prefs.valid():return h
    service=getattr(_lc_b,_LC_SERVICE,None)
    if service is not None:
        if getattr(service,'protocol',None)!=_LC_PROTOCOL:return h
        if service.pilot!=h.prefs.pilot:
            if any(v.available for v in service.members.values()):return h
            for v in list(service.members.values()):v.close()
            service=None
    if service is None:
        if getattr(_lc_b,_LC_KEY,None) is not None:return h
        service=_LyraService(h.prefs.pilot)
    old=service.members.get(adapter.mod_id)
    if old is not None:
        if old.owner is adapter and old.available:return old
        if old.available:return h
        old.close()
    setattr(_lc_b,_LC_SERVICE,service)
    service.members[adapter.mod_id]=h
    h.service=service
    return h

class _LyraFloat(object):
    def __init__(self,handle,event,payload,preview,placement,urgent):
        self.handle=handle
        self.service=handle.service
        self.prefs=handle.prefs
        self.pilot=self.prefs.pilot
        self.owner=handle.owner
        self.event,self.payload,self.preview,self.urgent=event,payload,preview,urgent
        self.options=options=self.prefs.read()
        data={} if placement else self.owner.describe(event,payload,preview)
        self.kind=data.get('reaction','sales')
        if self.kind not in ('sales','last','blocked','resumed'):raise ValueError('Unknown reaction')
        self.words=tuple(_lc_str(data.get(key,''),72) for key in ('title','sub','amount','net'))
        self.action=_lc_str(data.get('action','Open'),40)
        self.header=_lc_str(self.owner.title,27).upper()+('    /    SAMPLE' if preview else '')
        self.placement=placement
        self.style=_lc_style(self.owner,options['theme'])
        self.accent=_LC_COLOURS[self.style]
        self.position=(options['x'],options['y'])
        self.size=options['size']
        self.root=self.drag=self.menu=self.error=None
        self.closed=False
        self.deadline=0
        self.scene='loading'
        self.crop=[]
        self.phase=0.
        self.clock=0.
        self.glassView=None
        self.glassFailure=None
    def valid(self):
        return (not self.closed and getattr(_lc_b,_LC_KEY,None) is self
                and self.prefs.valid() and (self.root is None or not self.root.destroyed))
    def close(self,*args):
        if self.closed:return
        self.closed=True
        self.drag=None
        self.clearGlass()
        if getattr(_lc_b,_LC_KEY,None) is self:delattr(_lc_b,_LC_KEY)
        try:
            if self.root is not None and not self.root.destroyed:self.root.Close()
        finally:self.service.release(self)
    def start(self):
        if getattr(_lc_b,_LC_KEY,None) is not None:raise RuntimeError('Overlay busy')
        setattr(_lc_b,_LC_KEY,self)
        self.owner.uthread.new(self.run)
    def run(self):
        try:
            skin=self.owner.getPortrait(self.style+'-awake',self.valid)
            atlas=self.owner.getPortrait(self.style+'-reactions',self.valid)
            if not self.valid():return
            if not skin or not atlas:raise ValueError('Portrait check failed')
            self.build(skin,atlas)
            until=_lc_now(self.owner)+5.
            while self.valid():
                if all(item.texture.atlasTexture and item.texture.atlasTexture.isGood for item in self.crop):
                    break
                if _lc_now(self.owner)>until:raise ValueError('Texture unavailable')
                self.owner.sleep(40)
            if not self.valid():return
            self.layout()
            self.clock=_lc_now(self.owner)
            self.scene='placing' if self.placement else 'showing'
            self.deadline=self.clock+(300 if self.placement else self.options['seconds']+(1.28 if self.options['motion'] else 0))
            self.frame(0)
            self.root.opacity=1.
            while self.valid():
                now=_lc_now(self.owner)
                if self.drag:
                    if self.ui.uilib.leftbtn:self.dragTo(self.ui.uilib.x,self.ui.uilib.y)
                    else:self.up(self.C.MOUSELEFT)
                if self.bounds!=self.dimensions():self.layout()
                if now>=self.deadline and not self.drag:break
                if not self.drag and self.options['motion'] and not self.placement:
                    self.frame(now-self.clock)
                if self.glassFailure is None:
                    try:self.syncGlass()
                    except Exception as error:
                        self.glassFailure=type(error).__name__
                        self.clearGlass()
                self.owner.sleep(32 if self.drag or (not self.placement and self.options['motion']) else 100)
        except Exception as error:
            self.error='%s: %s'%(type(error).__name__,str(error)[:160])
            _lc_report(self.owner,'Lyra display unavailable')
        finally:
            self.close()
    def box(self,parent,x,y,w,h,click=False,name='lyra'):
        return self.Container(parent=parent,name=name,align=self.C.TOPLEFT,left=int(x),top=int(y),width=int(w),height=int(h),
                              state=self.C.UI_NORMAL if click else self.C.UI_DISABLED)
    def fill(self,parent,color):
        self.Fill(bgParent=parent,color=color,state=self.C.UI_DISABLED)
    def text(self,parent,x,y,w,text,pt,color,bold=False):
        return self.Label(parent=parent,align=self.C.TOPLEFT,left=x,top=y,width=w,text=text,fontsize=pt,
                          bold=bold,color=color,maxLines=1,state=self.C.UI_DISABLED)
    def line(self,parent,pts,color,weight=1.5):
        obj=self.Trace(parent=parent,align=self.C.TOPLEFT,width=parent.width,height=parent.height,
                       lineWidth=weight,state=self.C.UI_DISABLED)
        for pt in pts:obj.AddPoint(pt,color=color)
    def chip(self,parent,x,y,w,h,title,action):
        c=self.box(parent,x,y,w,h,True)
        self.fill(c,_LC_BASE)
        self.Frame(bgParent=c,color=(.3,.51,.57,1.))
        self.Label(parent=c,align=self.C.CENTER,text=title,fontsize=14,color=_LC_TEXT,state=self.C.UI_DISABLED)
        c.OnClick=action
        return c
    def sprite(self,parent,path,x,y,w,h,rect=None):
        s=self.Sprite(parent=parent,align=self.C.TOPLEFT,left=int(x),top=int(y),width=int(w),height=int(h),
                      state=self.C.UI_DISABLED,texturePath=path)
        if rect is not None:s.rectLeft,s.rectTop,s.rectWidth,s.rectHeight=rect
        self.crop.append(s)
        return s
    def portrait(self,parent,skin,atlas,warm=False):
        parts=[]
        for i,(x,y,w,h,rect) in enumerate(_lc_tiles(self.size)):
            if i==4:rect=(4,2,88,44)
            item=self.Sprite(parent=parent,align=self.C.TOPLEFT,left=x,top=y,width=w,height=h,
                texturePath=atlas if i==4 else skin,state=self.C.UI_DISABLED)
            item.rectLeft,item.rectTop,item.rectWidth,item.rectHeight=rect
            if warm:self.crop.append(item)
            parts.append(item)
        return parts[0],parts[-1]
    def build(self,skin,atlas):
        from carbonui.uicore import uicore
        from carbonui import uiconst as C
        from carbonui.primitives.container import Container
        from carbonui.primitives.sprite import Sprite
        from carbonui.primitives.fill import Fill
        from carbonui.primitives.frame import Frame
        from carbonui.primitives.vectorlinetrace import VectorLineTrace
        from eve.client.script.ui.control.eveLabel import Label
        self.ui,self.C,self.Container,self.Sprite=uicore,C,Container,Sprite
        self.Fill,self.Frame,self.Trace,self.Label=Fill,Frame,VectorLineTrace,Label
        # One ordinary sibling of Inventory and the other windows. Enter in
        # front once, without activating, focusing or reordering on later frames.
        layer=uicore.layer.main
        self.root=Container(parent=layer,name='evejsLyraCompanionV1',align=C.TOALL,idx=0,
                            state=C.UI_PICKCHILDREN,opacity=0.)
        s=self.size
        self.pad=self.box(self.root,0,0,s,s,True,'lyraPortrait')
        self.pad.hint='Drag Lyra   /   Right-click for pop-ups'
        self.pad.OnMouseDown=self.down
        self.pad.OnMouseUp=self.up
        self.pad.GetMenu=lambda *args: []
        self.gate=self.sprite(self.pad,atlas,0,int(.89*s),s,int(.16*s),(0,145,160,46))
        self.gate.color=self.accent
        self.clip=self.box(self.pad,0,-s*.26,s,s*1.24)
        self.clip.clipChildren=True
        self.figure=self.box(self.clip,0,s*.26,s,s)
        self.skin,self.face=self.portrait(self.figure,skin,atlas,True)
        self.stars=[]
        for x,y in ((.10,.25),(.83,.14),(.91,.5)):
            star=self.sprite(self.pad,atlas,x*s,y*s,16,16,(160,152,32,32))
            star.SetOrder(0)
            self.stars.append(star)
        self.bw,self.bh=312,(104 if self.placement else 158 if self.words[2] else 115)
        self.bubble=self.box(self.root,0,0,self.bw,self.bh,True,'lyraSpeech')
        self.fill(self.bubble,_LC_BG)
        self.Frame(bgParent=self.bubble,color=(.25,.41,.49,1.))
        hue=_LC_WARN if self.kind=='blocked' and not self.placement else self.accent
        self.fill(self.box(self.bubble,0,0,self.bw,2),hue)
        self.tail=self.box(self.bubble,0,0,20,12)
        self.text(self.bubble,15,11,282,'LYRA    /    POSITION' if self.placement else self.header,12,hue,True)
        if self.placement:
            self.text(self.bubble,15,32,282,'Drag me to a spot on your screen.',16,_LC_TEXT,True)
            self.cancel=self.chip(self.bubble,14,60,106,33,'Cancel',self.close)
            self.save=self.chip(self.bubble,128,60,170,33,'Save position',self.commit)
            self.text(self.pad,6,s-16,116,'',11,hue)
        else:
            title,sub,amount,net=self.words
            self.text(self.bubble,15,32,285,title,18,_LC_TEXT,True)
            self.text(self.bubble,15,56,285,sub,14,_LC_SOFT)
            if amount:
                self.text(self.bubble,15,77,285,amount,14,_LC_SOFT)
                self.text(self.bubble,15,98,285,net,17,hue,True)
            self.text(self.bubble,15,self.bh-30,282,self.action,14,hue,True)
            self.bubble.OnMouseDown=self.down
            self.bubble.OnMouseUp=self.up
            self.bubble.OnClick=self.detail
    def dimensions(self):
        _,_,width,height=self.ui.desktop.GetAbsolute()
        return int(width),int(height)
    def clearGlass(self):
        hint=getattr(self,'glassView',None)
        self.glassView=None
        self.glassFigure=self.glassFace=self.glassSpeech=self.glassBacking=None
        if hint and not hint.destroyed:
            try:hint.Close()
            except Exception:pass
    def glassTarget(self):
        # EVE's scene blur hides earlier UI siblings. Restrict the additional
        # decoration to one native glass surface, below its content. No window
        # control, blur parameter, opacity or native event handler is changed.
        main=self.ui.layer.main
        if self.root.parent is not main:return
        order=self.root.GetOrder()
        if order<=0:return
        x,y,w,h=self.pad.GetAbsolute()
        bx,by,bw,bh=self.bubble.GetAbsolute()
        right,bottom=max(x+w,bx+bw),max(y+h,by+bh)
        x,y=min(x,bx),min(y,by)
        w,h=right-x,bottom-y
        for window in reversed(list(main.children)[:order]):
            if window.destroyed or not window.display or window.opacity<=.01:continue
            if type(window).__name__ in ('Container','Fill','Sprite'):continue
            l,t,width,height=window.GetAbsolute()
            if l>=x+w or t>=y+h or l+width<=x or t+height<=y:continue
            if type(window).__name__ not in ('InventoryPrimary','InventorySecondary','RegionalMarket'):return
            for underlay in window.children:
                if type(underlay).__name__!='WindowUnderlay' or not underlay.display:continue
                blur=getattr(underlay,'blurredUnderlay',None)
                if (type(blur).__name__!='BlurredSceneUnderlay' or blur.destroyed or
                        not blur.display or blur.opacity<.65 or blur.parent is not underlay):continue
                a,b,bw,bh=blur.GetAbsolute()
                xx,yy=max(a,x),max(b,y)
                ww,hh=min(a+bw,x+w)-xx,min(b+bh,y+h)-yy
                if ww<=0 or hh<=0:return
                gx,gy=underlay.GetAbsolute()[:2]
                return (underlay,blur,xx-gx,yy-gy,ww,hh,xx,yy)
            return
    def speechGlass(self,view):
        panel=self.box(view,0,0,self.bw,self.bh)
        self.glassBacking=self.Fill(bgParent=panel,color=(.017,.048,.067,1.),state=self.C.UI_DISABLED)
        self.Frame(bgParent=panel,color=(.25,.41,.49,1.))
        hue=_LC_WARN if self.kind=='blocked' and not self.placement else self.accent
        self.fill(self.box(panel,0,0,self.bw,2),hue)
        self.text(panel,15,11,282,'LYRA    /    POSITION' if self.placement else self.header,12,hue,True)
        if self.placement:
            self.text(panel,15,32,282,'Drag me to a spot on your screen.',16,_LC_TEXT,True)
            for x,width,title in ((14,106,'Cancel'),(128,170,'Save position')):
                tag=self.box(panel,x,60,width,33)
                self.fill(tag,_LC_BASE)
                self.Frame(bgParent=tag,color=(.3,.51,.57,1.))
                self.Label(parent=tag,align=self.C.CENTER,text=title,fontsize=14,color=_LC_TEXT,state=self.C.UI_DISABLED)
        else:
            title,sub,amount,net=self.words
            self.text(panel,15,32,285,title,18,_LC_TEXT,True)
            self.text(panel,15,56,285,sub,14,_LC_TEXT)
            if amount:
                self.text(panel,15,77,285,amount,14,_LC_TEXT)
                self.text(panel,15,98,285,net,17,hue,True)
            self.text(panel,15,self.bh-30,282,self.action,14,hue,True)
        flag=self.box(panel,self.tail.left,self.tail.top,20,12)
        self.line(flag,[(1,10),(10,1),(19,10)] if self.tail.top<0 else [(1,1),(10,10),(19,1)],self.accent)
        self.glassSpeech=panel
    def marketGlass(self,window,box):
        # Only the covered portion is affected. Do not walk order rows, fetch
        # records, or change the market window. These are native layout nodes.
        if type(window).__name__!='RegionalMarket':return None
        x,y,w,h=box
        def intersects(v):
            a,b,c,d=v.GetAbsolute()
            return min(a+c,x+w)>max(x,a) and min(b+d,y+h)>max(y,b)
        branches=('content','main','MarketBase','leftSide','Container','details',
                  'marketinfo','marketQuote','buyParent','sellParent')
        todo=[window]
        for step in range(48):
            if not todo:break
            parent=todo.pop()
            for item in getattr(parent,'children',()) or ():
                if item.destroyed or not item.display:continue
                name=item.name
                if name in ('buyscroll','sellscroll','typescroll') and intersects(item):
                    if item.GetNodes():return 'rows'
                elif name=='pricehistory' and intersects(item):return 'graph'
                elif name in branches:todo.append(item)
        return None
    def syncGlass(self):
        target=self.glassTarget()
        if not target or self.bubble.opacity<.98:
            self.clearGlass()
            return
        underlay,blur,x,y,w,h,ax,ay=target
        view=self.glassView
        if not view or view.destroyed or view.parent is not underlay:
            self.clearGlass()
            view=self.glassView=self.Container(parent=underlay,name='lyraBehindGlass',
                idx=-1,align=self.C.TOPLEFT,state=self.C.UI_DISABLED,clipChildren=True,
                left=x,top=y,width=w,height=h)
            self.glassFigure=self.box(view,0,0,self.size,self.size)
            _,self.glassFace=self.portrait(self.glassFigure,self.skin.texturePath,self.face.texturePath)
            self.speechGlass(view)
        view.left,view.top,view.width,view.height=x,y,w,h
        light=getattr(underlay.parent,'light_background_enabled',False)
        # Keep Lyra behind the glass without fading the message down to a watermark.
        self.glassFigure.opacity=.36 if light else max(.13,min(.32,1.-float(blur.effectOpacity)))
        bubble=self.bubble.GetAbsolute()
        bx,by=bubble[:2]
        surface=self.marketGlass(underlay.parent,bubble) if light else None
        speech,backing=((.26,.14) if surface=='rows' else (.40,.21) if surface=='graph'
                        else (.76,.50) if light else (.74,.74))
        self.glassSpeech.opacity=speech
        self.glassBacking.opacity=backing/speech
        self.glassSpeech.left,self.glassSpeech.top=bx-ax,by-ay
        # CarbonUI computes descendant absolute positions on its next layout.
        # Apply the same current-frame offsets to both halves before that pass.
        rx,ry=self.root.GetAbsolute()[:2]
        sx=rx+self.pad.left+self.clip.left+self.figure.left
        sy=ry+self.pad.top+self.clip.top+self.figure.top
        self.glassFigure.left,self.glassFigure.top=sx-ax,sy-ay
        # One animation clock, including partial overlap, drag and muted motion.
        self.glassFace.rectLeft,self.glassFace.rectTop=self.face.rectLeft,self.face.rectTop
    def layout(self):
        self.bounds=self.dimensions()
        w,h=self.bounds
        x,y,bx,by=_lc_limits(self.position[0],self.position[1],w,h,self.size,self.bw,self.bh)
        self.pad.left,self.pad.top=x,y
        self.bubble.left,self.bubble.top=bx,by
        below=by>y
        self.tail.Flush()
        self.tail.left=max(3,min(self.bw-23,x+self.size//2-bx-10))
        self.tail.top=-11 if below else self.bh-1
        self.line(self.tail,[(1,10),(10,1),(19,10)] if below else [(1,1),(10,10),(19,1)],self.accent)
        if self.menu:self.closeMenu()
    def frame(self,t):
        static=self.placement or not self.options['motion']
        if static:
            gate,offset,dx,mood,reveal=0.,0.,0.,(5 if self.kind=='blocked' and not self.placement else 0),1.
        else:gate,offset,dx,mood,reveal=_lc_motion(self.kind,t,self.pad.top/float(self.size))
        self.phase=t
        self.gate.opacity=gate
        self.gate.width=max(1,int(self.size*gate))
        self.gate.left=(self.size-self.gate.width)//2
        self.figure.top=int(round(self.size*(.26+offset)))
        self.figure.left=int(round(self.size*dx))
        self.face.rectLeft,self.face.rectTop=_lc_expression(mood)
        self.bubble.opacity=reveal
        self.bubble.state=self.C.UI_NORMAL if reveal>.7 else self.C.UI_DISABLED
        for i,star in enumerate(self.stars):
            f=(t-1.04-i*.155)/1.58
            star.opacity=_lc_math.sin(_lc_math.pi*f) if not static and 0<f<1 and self.kind in ('sales','last','resumed') else 0.
            if star.opacity:star.top=int(self.size*(.48-.53*f))
    def down(self,button,*args):
        if not self.valid() or button!=self.C.MOUSELEFT:return
        self.closeMenu()
        self.drag=(self.ui.uilib.x-self.pad.left,self.ui.uilib.y-self.pad.top)
        self.moved=False
        self.frame(3.)
    def dragTo(self,x,y):
        if not self.valid() or not self.drag:return
        left,top=x-self.drag[0],y-self.drag[1]
        if not self.moved and abs(left-self.pad.left)+abs(top-self.pad.top)<5:return
        w,h=self.dimensions()
        def bound(v,dimension):
            return max(0,min(10000,int(round((v-8)*10000./max(1,dimension-self.size-16)))))
        self.moved=True
        self.position=(bound(left,w),bound(top,h))
        self.layout()
    def up(self,button,*args):
        if not self.valid():return
        if button==self.C.MOUSERIGHT:
            self.drag=None
            if self.menu:self.closeMenu()
            else:self.openMenu()
        elif button==self.C.MOUSELEFT and self.drag:
            self.drag=None
            if self.moved and not self.placement:self.store()
        self.deadline=_lc_now(self.owner)+(300 if self.placement else self.options['seconds'])
    def store(self):
        self.prefs.save('x',self.position[0]);self.prefs.save('y',self.position[1])
    def commit(self,*args):
        if self.valid():self.store()
        self.close()
    def detail(self,*args):
        if not self.valid() or getattr(self,'moved',False):return
        self.close()
        if not self.prefs.valid():return
        try:self.owner.activate(self.event,self.payload,self.preview)
        except Exception:_lc_report(self.owner,'Lyra action unavailable')
    def closeMenu(self):
        if self.menu:
            for m in self.menu:m.Close()
        self.menu=None
    def openMenu(self):
        self.menu=[]
        self.deadline=_lc_now(self.owner)+20
        w,h=self.bounds
        side=228
        left,right=self.pad.left-9-side,self.pad.left+self.size+9
        both=left>=8 and right+side<w-8
        for i,(key,name) in enumerate((('muteBuyers','NPC Market Buyers'),('muteMining','AutoMining'))):
            x=(right if i else left) if both else (left if left>=8 else right)
            y=max(8,min(h-132,self.pad.top+self.size//2-(29 if both else 61)))+(62*i if not both else 0)
            item=self.box(self.root,max(8,min(w-side-8,x)),y,side,56,True,'lyraModChoice')
            item.SetOrder(0)
            self.menu.append(item)
            self.fill(item,_LC_BG)
            self.Frame(bgParent=item,color=(.28,.49,.55,1.))
            self.fill(self.box(item,0,0,side,2),self.accent)
            self.text(item,15,9,166,name,15,_LC_TEXT,True)
            muted=self.prefs.read()[key]
            self.text(item,15,29,166,'Show pop-ups' if muted else 'Hide pop-ups',13,_LC_SOFT)
            self.line(item,[(184,28),(190,22),(198,20),(205,22),(211,28),(205,34),(198,36),(190,34),(184,28)],self.accent)
            if not muted:self.line(item,[(185,16),(211,40)],self.accent)
            item.OnClick=self.muter(key)
    def muter(self,key):
        def choose(*args):
            if not self.valid():return
            self.closeMenu()
            self.prefs.save(key,not self.prefs.read()[key])
        return choose

