# Fetch optional pictures independently of login, state snapshots and animation.
_am_art_paths = {}
_am_art_busy = False
_am_art_window = None
_am_picture_clients = []
_am_picture_work = set()
_am_portraits = {}
_am_skies = ('space-mining', 'space-hauling', 'space-boosting', 'space-pve')
_am_image_issue = None


def _am_load_job_artwork(window):
    global _am_art_window, _am_art_busy
    _am_art_window = window
    window.ApplyJobArtwork(_am_art_paths)
    if len(_am_art_paths) == 4 or _am_art_busy:
        return
    _am_art_busy = True
    _am_uthread.new(_am_fetch_job_artwork)


def _am_load_orbit(window):
    import weakref
    group = window._orbitID
    _am_picture_clients[:] = [ref for ref in _am_picture_clients if ref() and ref() is not window and not getattr(ref(), 'destroyed', False)]
    _am_picture_clients.append(weakref.ref(window))
    window.OrbitArt(_am_portraits.get(group, {}))
    if len(_am_portraits.get(group, {})) == (4 if group == 'opal' else 5 + len(_am_skies)) or group in _am_picture_work:
        return
    _am_picture_work.add(group)
    _am_uthread.new(_am_fetch_portrait, group)


def _am_fetch_portrait(group):
    def update(key, path):
        _am_portraits.setdefault(group, {})[key if key in _am_skies else key.split('-')[1]] = path
        for ref in list(_am_picture_clients):
            window = ref()
            if window and not window.destroyed and window._orbitID == group and window._orbitCharacter == getattr(session, 'charid', None):
                window.OrbitArt(_am_portraits[group])
    try:
        keys = [group + '-' + pose for pose in ('awake', 'sleep', 'zz', 'wake', 'sky') if pose != 'sky' or group != 'opal']
        if group != 'opal':
            keys.extend(_am_skies)
        _am_pictures('AutoMiningOrbitArtwork', keys, update, True)
    finally:
        _am_picture_work.discard(group)


def _am_fetch_job_artwork():
    global _am_art_busy
    def update(key, path):
        _am_art_paths[key] = path
        if _am_art_window and not getattr(_am_art_window, 'destroyed', False):
            _am_art_window.ApplyJobArtwork({key: path})
    try:
        _am_pictures('AutoMiningJobArtwork', ['mining', 'hauling', 'boosting', 'pve'], update, False)
    finally:
        _am_art_busy = False


def _am_pictures(method, keys, update, orbit, valid=None):
    global _am_image_issue
    import base64
    import hashlib
    import os
    import re
    companion = method == 'AutoMiningLyraArtwork'
    limit = 65536 if companion else 4 * 1024 * 1024
    char = getattr(session, 'charid', None)
    def cached(filename, size, digest):
        try:
            with open(filename, 'rb') as source:
                body = source.read(limit + 1)
            return len(body) == size and hashlib.sha256(body).hexdigest() == digest
        except (IOError, OSError):
            return False
    stage = 'manifest'
    try:
        remote = getattr(sm.RemoteSvc('miningScanMgr'), method)
        reply = _am_json.loads(remote())
        rows = reply.get('artwork', {})
        allowed = set(g + '-' + pose for g in ('amarr','caldari','minmatar','gallente','opal') for pose in ('awake','sleep','zz','wake','sky') if pose != 'sky' or g != 'opal') if orbit else set(keys)
        if orbit:
            allowed.update(_am_skies)
        if companion:
            allowed = set(style + '-' + pose for style in ('Amarr','Caldari','Gallente','Minmatar','Neutral') for pose in ('awake','reactions'))
        if not char or not reply.get('success') or set(rows) != allowed or not set(keys).issubset(allowed):
            return
        for job in keys:
            if getattr(session, 'charid', None) != char or valid and not valid():
                return
            row = rows[job]
            size, digest = row.get('bytes'), row.get('sha256', '')
            if not isinstance(size, (int, long)) or isinstance(size, bool) or not 24 <= size <= limit or not re.match(r'^[a-f0-9]{64}\Z', digest):
                return
            stage = 'resolve'
            resource = 'cache:/Pictures/AutoMining/%s/%s-%s.png' % ('orbit' if orbit else 'jobs', job, digest)
            filename = _am_blue.paths.ResolvePathForWriting(resource)
            # The client can include a full installation path in its cache root.
            # Keep room for the temporary suffix even on legacy Windows/Wine.
            if len(filename) > 238:
                resource = 'cache:/Pictures/AM/%s.png' % digest[:32]
                filename = _am_blue.paths.ResolvePathForWriting(resource)
            stage = 'read'
            if not cached(filename, size, digest):
                chunks, offset = [], 0
                stage = 'chunk'
                while offset < size:
                    if getattr(session, 'charid', None) != char:
                        return
                    data = _am_json.loads(remote(job, digest, offset))
                    encoded = data.get('chunk', '')
                    if not data.get('success') or data.get('job') != job or data.get('sha256') != digest or data.get('offset') != offset or data.get('bytes') != size or len(encoded) > 174764 or not re.match(r'^[A-Za-z0-9+/]+={0,2}\Z', encoded):
                        raise ValueError('Invalid artwork chunk')
                    chunk = base64.b64decode(encoded)
                    if len(chunk) != min(128 * 1024, size - offset):
                        raise ValueError('Invalid artwork size')
                    chunks.append(chunk)
                    offset += len(chunk)
                    _am_blue.pyos.synchro.SleepWallclock(1)
                stage = 'verify'
                body = b''.join(chunks)
                if not body.startswith(b'\x89PNG\r\n\x1a\n') or hashlib.sha256(body).hexdigest() != digest:
                    raise ValueError('Invalid artwork hash')
                if getattr(session, 'charid', None) != char or valid and not valid():
                    return
                stage = 'directory'
                folder = os.path.dirname(filename)
                if not os.path.isdir(folder):
                    try:
                        os.makedirs(folder)
                    except OSError:
                        if not os.path.isdir(folder):
                            raise
                stage = 'temporary'
                temporary = filename + '.tmp-%s' % os.getpid()
                try:
                    stage = 'write'
                    with open(temporary, 'wb') as target:
                        target.write(body)
                    stage = 'publish'
                    if not cached(filename, size, digest):
                        if os.path.exists(filename):
                            os.remove(filename)
                        try:
                            os.rename(temporary, filename)
                        except OSError:
                            if not cached(filename, size, digest):
                                raise
                finally:
                    if os.path.exists(temporary):
                        os.remove(temporary)
            stage = 'display'
            if getattr(session, 'charid', None) == char and (not valid or valid()):
                update(job, resource)
    except Exception as error:
        _am_image_issue = (stage, type(error).__name__, getattr(error, 'errno', None))
        print('AUTOMINING_ARTWORK:UNAVAILABLE %s %s' % (stage, type(error).__name__))
