# coding: utf-8
def _am_lyra_panel(w):
    from carbonui import uiconst as C
    from carbonui.primitives.container import Container
    from eve.client.script.ui.control.eveLabel import Label
    Button,Checkbox,Combo,unused=w.OrbitWidgets
    if w.destroyed or w._page!='lyra' or not w.ValidCharacter():return
    w._lyraPanel.Flush()
    w._lyraWidgets={}
    adapter=_am_lyra_ready()
    if not adapter or not adapter.handle.available:
        Label(parent=w._lyraPanel,align=C.TOTOP,text=_am_tr('Lyra is unavailable. Your job is unaffected.'))
        return
    handle=adapter.handle
    adapter.sync()
    try:p=handle.prefs.read()
    except Exception:
        Label(parent=w._lyraPanel,align=C.TOTOP,text=_am_tr('Character settings unavailable.'))
        return
    w._lyraBuilding=True
    w._lyraSample=getattr(w,'_lyraSample','retreat')
    def change(key,val):
        if w._lyraBuilding or w.destroyed or w._page!='lyra' or not handle.available:return
        if key=='sample':
            w._lyraSample=val
            w.LyraPanel()
            return
        if key in _AM_LYRA_EVENTS:w._lyraSample=key
        if key=='mode':
            w._lyraSample=next((k for k in _AM_LYRA_EVENTS if val=='custom' and p[k]),'retreat')
        handle.prefs.save(key,val)
    def row(col,h=38):
        return Container(parent=col,align=C.TOTOP,height=h)
    def track(key,control,locked):
        w._lyraWidgets[key]=control
        if locked:control.state,control.opacity=C.UI_DISABLED,.60
    def switch(col,key,title,locked=False,shown=None):
        value=p[key] if shown is None else shown
        def toggle(*args):
            if not locked:change(key,not value)
        control=Checkbox(parent=col,align=C.TOTOP,text=title,checked=value,callback=toggle,rowHeight=34)
        track(key,control,locked)
    def select(col,key,title,options,locked=False):
        line=row(col,39)
        Label(parent=line,align=C.CENTERLEFT,text=_am_tr(title),color=_LC_SOFT,fontsize=14,state=C.UI_DISABLED)
        def choose(combo,label,value,*args):
            if not locked:change(key,value)
        c=Combo(parent=line,align=C.TOPRIGHT,left=2,top=2,width=235,options=options,
                select=p.get(key,w._lyraSample),callback=choose)
        c.OnMouseWheel=lambda *unused:None
        track(key,c,locked)
    def action(line,key,caption,fn,locked=False,right=False):
        def run(*args):
            if not locked and not w.destroyed and handle.available:fn()
        b=Button(parent=line,align=C.TOPRIGHT if right else C.TOPLEFT,top=3,label=caption,func=run)
        track(key,b,locked)
    def reset():
        handle.prefs.save('x',_LC_DEFAULTS['x'])
        handle.prefs.save('y',_LC_DEFAULTS['y'])
        handle.refresh()
    def preview():
        if not handle.preview(w._lyraSample):w.SetNotice(_am_tr('Check your pop-up settings or finish moving Lyra.'))
    try:
        master=not p['enabled']
        off=master or not p['mining']
        disabled=off or p['muteMining']
        left,right=w.Columns(w._lyraPanel,385)
        if p['muteMining']:
            action(row(left),'unmute','Show AutoMining pop-ups again',lambda:change('muteMining',False),off)
        else:
            select(left,'mode','Event pop-ups',[('Off','off'),('Important only','important'),('Custom','custom')],off)
        for i,key in enumerate(_AM_LYRA_EVENTS):
            title=_am_tr(_AM_LYRA_TITLES[i])
            if i<2:title+=u'    /    '+_am_tr('Important')
            switch(left,key,title,disabled or p['mode']!='custom',adapter.allowed(p,key,False))
        switch(right,'enabled','Lyra for this pilot')
        switch(right,'mining','Lyra in AutoMining',master)
        select(right,'menu','In the menu',[('Hidden','hidden'),('Portrait only','portrait')],off)
        select(right,'theme','Uniform',[('Auto','auto'),('Pilot faction','pilot'),('Amarr','Amarr'),('Caldari','Caldari'),
                  ('Gallente','Gallente'),('Minmatar','Minmatar'),('Opal','Neutral')],master)
        select(right,'size','Lyra size',[('Small',106),('Normal',128),('Large',152)],master)
        select(right,'seconds','Duration',[(str(i)+' s',i) for i in (4,7,12)],master)
        switch(right,'motion','Animate Lyra',master)
        pos=row(right,40)
        action(pos,'move','Move Lyra',handle.place,master)
        action(pos,'reset','Reset position',reset,master,True)
        select(right,'sample','Sample event',list(zip(_AM_LYRA_TITLES,_AM_LYRA_EVENTS)),disabled)
        last=row(right,40)
        action(last,'test','Test pop-up',preview,not adapter.allowed(p,w._lyraSample,True),True)
        Label(parent=last,align=C.CENTERLEFT,text=_am_tr('Saves per pilot'),color=_LC_SOFT,fontsize=14,state=C.UI_DISABLED)
    finally:
        w._lyraBuilding=False
