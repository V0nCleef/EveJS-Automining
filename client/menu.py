# coding: utf-8
# Launcher shared Mods menu API v1. The login companion owns the actual HUD.
import evejs_mod_menu as mods
import os as _os
try:
    import __builtin__ as _builtins
except ImportError:
    import builtins as _builtins

def _owner():
    return getattr(_builtins, '_evejs_automining_login_v1', None)


def _ready_owner():
    owner = _owner()
    try:
        return owner if owner is not None and owner.usable() else None
    except Exception:
        return None


def _legacy_commands():
    # The host helper selects legacy only after verifying the owned archive.
    # Keep that existing route; never create a second login owner or fake its ack.
    if _os.environ.get('AUTOMINING_CLIENT_DELIVERY') != 'legacy':
        return None
    manager = globals().get('sm') or getattr(_builtins, 'sm', None)
    session = globals().get('session') or getattr(_builtins, 'session', None)
    if manager is None or not getattr(session, 'charid', None):
        return None
    try:
        commands = manager.GetService('cmd')
        events = getattr(commands, '__notifyevents__', ())
        if (all(event in events for event in ('OnAutoMiningSurvey', 'OnAutoMiningOpen'))
                and callable(getattr(commands, 'OnAutoMiningSurvey', None))
                and callable(getattr(commands, 'OnAutoMiningOpen', None))):
            return commands
    except Exception:
        pass
    return None


def _character():
    # The shared registry owns the current session; the adapter namespace can
    # retain the login-time session object after a character transition.
    session = getattr(mods, 'session', None) or getattr(_owner(), 'session', None) or getattr(_builtins, 'session', None) or globals().get('session')
    return getattr(session, 'charid', None)


def _notice(message):
    try:
        from player_messaging.client.ui_message import message_player
        message_player(message)
    except Exception:
        print(message)


def available():
    # The registration is an entry point, not a readiness indicator. Keeping it
    # visible while a character is logged in allows diagnosis and manual retry.
    return _ready_owner() is not None or _legacy_commands() is not None or bool(_character())


def open_window():
    owner = _ready_owner()
    if owner is not None:
        owner.OnAutoMiningOpen()
        return
    commands = _legacy_commands()
    if commands is not None:
        commands.OnAutoMiningOpen()
        return
    if not _character():
        return
    owner = _owner()
    try:
        if owner is not None and callable(getattr(owner, 'request_open', None)) and owner.request_open():
            _notice('AutoMining is connecting. The window will open when ready.')
            return
    except Exception:
        print('AUTOMINING_MENU:RETRY_FAILED')
    _notice('AutoMining is not ready. Enable the mod, restart Game and launch the client through EVEJS Launcher. Check the Game and client logs for AutoMining errors.')


registration = mods.register('automining', {
    'en': u'AutoMining', 'de': u'Automatischer Bergbau',
    'fr': u'Minage automatique', 'es': u'Miner\u00eda autom\u00e1tica',
    'it': u'Estrazione automatica', 'ru': u'\u0410\u0432\u0442\u043e\u0434\u043e\u0431\u044b\u0447\u0430',
    'zh_CN': u'\u81ea\u52a8\u91c7\u77ff', 'ja': u'\u81ea\u52d5\u63a1\u6398',
    'ko': u'\uc790\ub3d9 \ucc44\uad74',
}, open_window, is_available=available, api_version=1)
print("AUTOMINING_MENU:REGISTERED")


def cleanup():
    # This adapter owns only the registration. The existing login companion
    # closes its window and jobs on logout, character change and replacement.
    registration.close()
