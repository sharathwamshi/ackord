import threading
from datetime import datetime

from flask import request
from flask_socketio import join_room, disconnect

from .common import (can_access_channel, can_access_conv, channel_user_ids, conv_user_ids,
                     emit_users, user_from_token)
from .extensions import db, socketio
from .models import Channel, Conversation, User

_conns = {}       # user_id -> count
_sid_user = {}    # sid -> user_id
_lock = threading.Lock()


def _broadcast_presence(u):
    ids = [x.id for x in User.query.filter_by(tenant_id=u.tenant_id).all()]
    emit_users(ids, "presence", {"user_id": u.id, "presence": u.presence(),
                                 "status_message": u.status_message})


@socketio.on("connect")
def on_connect(auth=None):
    token = (auth or {}).get("token") if isinstance(auth, dict) else None
    token = token or request.args.get("token")
    u = user_from_token(token)
    if not u:
        return False
    join_room(f"user:{u.id}")
    with _lock:
        _sid_user[request.sid] = u.id
        _conns[u.id] = _conns.get(u.id, 0) + 1
        first = _conns[u.id] == 1
    if first or not u.online:
        u.online = True
        u.last_seen = datetime.utcnow()
        db.session.commit()
        _broadcast_presence(u)
    db.session.remove()


@socketio.on("disconnect")
def on_disconnect(*args):
    with _lock:
        uid = _sid_user.pop(request.sid, None)
        if uid is None:
            return
        _conns[uid] = max(0, _conns.get(uid, 1) - 1)
        gone = _conns[uid] == 0
    if gone:
        u = db.session.get(User, uid)
        if u:
            u.online = False
            u.last_seen = datetime.utcnow()
            db.session.commit()
            _broadcast_presence(u)
    db.session.remove()


@socketio.on("typing")
def on_typing(data):
    uid = _sid_user.get(request.sid)
    if not uid or not isinstance(data, dict):
        return
    u = db.session.get(User, uid)
    recipients = []
    if data.get("channel_id"):
        ch = db.session.get(Channel, int(data["channel_id"]))
        if can_access_channel(u, ch):
            recipients = channel_user_ids(ch)
    elif data.get("conversation_id"):
        c = db.session.get(Conversation, int(data["conversation_id"]))
        if can_access_conv(u, c):
            recipients = conv_user_ids(c.id)
    recipients = [r for r in recipients if r != uid]
    emit_users(recipients, "typing", {"user_id": uid, "name": u.name,
                                      "channel_id": data.get("channel_id"),
                                      "conversation_id": data.get("conversation_id"),
                                      "parent_id": data.get("parent_id")})
    db.session.remove()


@socketio.on("away")
def on_away(data):
    """Desktop/mobile idle detection: {away: true|false}."""
    uid = _sid_user.get(request.sid)
    if not uid:
        return
    u = db.session.get(User, uid)
    want = "away" if (data or {}).get("away") else "available"
    if u.status in ("available", "away") and u.status != want:
        u.status = want
        db.session.commit()
        _broadcast_presence(u)
    db.session.remove()
