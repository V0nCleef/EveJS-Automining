def _am_language_ready():
    import base64
    import hashlib
    import json
    code = _am_language()
    char = getattr(session, 'charid', None)
    if not char or code == 'en' or code in _AM_TRANSLATIONS:
        return
    try:
        length, digest = _am_locale_data['index'][code]
        raw = sm.RemoteSvc('miningScanMgr').AutoMiningLanguage(code, digest)
        if not raw or len(raw) != 4 * ((length+2)//3) or length > 98304:
            return
        data = base64.b64decode(raw)
        if len(data) != length or hashlib.sha256(data).hexdigest() != digest:
            return
        values = json.loads(data.decode('utf-8'))
        keys = _am_locale_data['keys']
        if (not isinstance(values, list) or len(values) != len(keys) or
                not all(isinstance(v, unicode) for v in values) or
                char != getattr(session,'charid',None) or not globals().get('_am_is_active',lambda:True)()):
            return
        table = dict(zip(keys, values))
        if code == 'zh':
            _AM_ZH.update(table)
        _AM_TRANSLATIONS[code] = table
    except Exception:
        # No label or input handler polls the service. Retry only on open.
        return
