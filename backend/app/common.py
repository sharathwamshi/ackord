"""Shared helpers: auth, permissions, serializers, realtime fan-out."""
import re
import secrets
from datetime import datetime, timedelta
from functools import wraps

import bcrypt
import jwt
from flask import current_app, g, jsonify, request

from .extensions import db, socketio
from .models import (AuditLog, Attachment, Channel, ChannelMember, Conversation,
                     ConversationMember, Message, MessageDelivery, Notification, Reaction, Team,
                     TeamMember, User, iso, now)

AVATAR_COLORS = ["#4F46E5", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6",
                 "#EC4899", "#14B8A6", "#F97316", "#6366F1"]


# ---------- auth ----------
def hash_password(pw):
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def check_password(pw, hashed):
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def make_token(user):
    payload = {"uid": user.id, "tid": user.tenant_id,
               "exp": datetime.utcnow() + timedelta(hours=current_app.config["JWT_HOURS"])}
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm="HS256")


def user_from_token(token):
    if not token:
        return None
    try:
        data = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
    except Exception:
        return None
    u = db.session.get(User, data.get("uid"))
    if not u or not u.is_active:
        return None
    return u


def auth_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        token = None
        h = request.headers.get("Authorization", "")
        if h.startswith("Bearer "):
            token = h[7:]
        token = token or request.args.get("t")
        u = user_from_token(token)
        if not u:
            return jsonify({"error": "Please sign in again."}), 401
        g.user = u
        return fn(*a, **kw)
    return wrapper


def admin_required(fn):
    @wraps(fn)
    @auth_required
    def wrapper(*a, **kw):
        if g.user.role != "admin":
            return jsonify({"error": "Only admins can do this."}), 403
        return fn(*a, **kw)
    return wrapper


def err(msg, code=400):
    return jsonify({"error": msg}), code


def body():
    return request.get_json(silent=True) or {}


def new_code(n=10):
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return "".join(secrets.choice(alphabet) for _ in range(n))


def audit(action, target=""):
    try:
        db.session.add(AuditLog(tenant_id=g.user.tenant_id, actor_id=g.user.id, action=action,
                                target=str(target)[:200], ip=request.remote_addr))
    except Exception:
        pass


# ---------- permissions ----------
def team_member(team_id, user_id):
    return TeamMember.query.filter_by(team_id=team_id, user_id=user_id).first()


def can_see_team(user, team):
    if not team or team.tenant_id != user.tenant_id:
        return False
    if team_member(team.id, user.id):
        return True
    return team.visibility == "public" and user.role != "guest"


def can_access_channel(user, ch):
    if not ch:
        return False
    team = db.session.get(Team, ch.team_id)
    if not team or team.tenant_id != user.tenant_id:
        return False
    if not team_member(team.id, user.id):
        return False
    if ch.is_private:
        return ChannelMember.query.filter_by(channel_id=ch.id, user_id=user.id).first() is not None
    return True


def can_manage_team(user, team):
    if user.role == "admin":
        return True
    tm = team_member(team.id, user.id)
    return tm is not None and tm.role == "owner"


def can_access_conv(user, conv):
    if not conv or conv.tenant_id != user.tenant_id:
        return False
    return ConversationMember.query.filter_by(conversation_id=conv.id, user_id=user.id).first() is not None


def channel_user_ids(ch):
    if ch.is_private:
        return [m.user_id for m in ChannelMember.query.filter_by(channel_id=ch.id).all()]
    return [m.user_id for m in TeamMember.query.filter_by(team_id=ch.team_id).all()]


def conv_user_ids(conv_id):
    return [m.user_id for m in ConversationMember.query.filter_by(conversation_id=conv_id).all()]


# ---------- serializers ----------
_user_cache_key = "_ackord_user_cache"


def user_brief(uid):
    cache = g.setdefault(_user_cache_key, {})
    if uid not in cache:
        u = db.session.get(User, uid) if uid else None
        cache[uid] = ({"id": u.id, "name": u.name, "avatar_color": u.avatar_color,
                       "presence": u.presence()} if u else
                      {"id": None, "name": "Ackord", "avatar_color": "#64748B", "presence": "offline"})
    return cache[uid]


def message_dict(m, with_replies=False, me_id=None):
    reacts = {}
    for r in Reaction.query.filter_by(message_id=m.id).all():
        e = reacts.setdefault(r.emoji, {"emoji": r.emoji, "count": 0, "user_ids": [], "users": []})
        e["count"] += 1
        e["user_ids"].append(r.user_id)
        person = user_brief(r.user_id)
        e["users"].append({"id": person["id"], "name": person["name"], "avatar_color": person["avatar_color"]})
    files = [a.to_dict() for a in Attachment.query.filter_by(message_id=m.id).all()]
    d = {
        "id": m.id, "channel_id": m.channel_id, "conversation_id": m.conversation_id,
        "parent_id": m.parent_id, "kind": m.kind, "subject": m.subject,
        "body": "" if m.deleted_at else m.body, "deleted": bool(m.deleted_at),
        "important": m.important, "pinned": m.pinned, "edited": bool(m.edited_at),
        "created_at": iso(m.created_at), "sender": user_brief(m.sender_id),
        "reactions": list(reacts.values()), "files": [] if m.deleted_at else files,
    }
    if m.conversation_id:
        read_by = []
        for member in ConversationMember.query.filter_by(conversation_id=m.conversation_id).all():
            if member.user_id != m.sender_id and member.last_read_at and member.last_read_at >= m.created_at:
                read_by.append(user_brief(member.user_id))
        d["read_by"] = read_by
        d["delivered_by"] = [
            user_brief(receipt.user_id)
            for receipt in MessageDelivery.query.filter_by(message_id=m.id).all()
        ]
    if with_replies:
        q = Message.query.filter_by(parent_id=m.id).order_by(Message.created_at.asc())
        d["reply_count"] = q.count()
        d["replies"] = [message_dict(r) for r in q.all()]
    return d


def conv_dict(conv, me):
    members = ConversationMember.query.filter_by(conversation_id=conv.id).all()
    mine = next((x for x in members if x.user_id == me.id), None)
    others = [user_brief(x.user_id) for x in members if x.user_id != me.id]
    title = conv.title
    if not title:
        title = ", ".join(o["name"] for o in others[:3]) or me.name
        if len(others) > 3:
            title += f" +{len(others) - 3}"
    last = (Message.query.filter_by(conversation_id=conv.id, parent_id=None)
            .order_by(Message.created_at.desc()).first())
    unread = 0
    if mine:
        unread = (Message.query.filter(Message.conversation_id == conv.id,
                                       Message.created_at > mine.last_read_at,
                                       Message.sender_id != me.id).count())
    return {
        "id": conv.id, "kind": conv.kind, "title": title, "custom_title": conv.title,
        "created_by": conv.created_by,
        "members": [user_brief(x.user_id) for x in members],
        "last_message": ({"body": ("Message deleted" if last.deleted_at else
                                   (re.sub(r"\*\*|`|\n?\[meeting:\d+\]", "", last.body or "").replace("\n", " ") or "Sent a file")),
                          "sender": user_brief(last.sender_id)["name"],
                          "created_at": iso(last.created_at)} if last else None),
        "last_message_at": iso(conv.last_message_at), "unread": unread,
        "muted": mine.muted if mine else False, "pinned": mine.pinned if mine else False,
    }


# ---------- realtime fan-out ----------
def emit_users(user_ids, event, data):
    for uid in set(user_ids):
        socketio.emit(event, data, to=f"user:{uid}")


def notify(user_id, kind, title, text="", link="", actor_id=None, push=True):
    u = db.session.get(User, user_id)
    if not u:
        return
    text = re.sub(r"\*\*|`|\[meeting:\d+\]", "", text or "").strip()
    n = Notification(tenant_id=u.tenant_id, user_id=user_id, actor_id=actor_id, kind=kind,
                     title=title[:200], body=text[:500], link=link)
    db.session.add(n)
    db.session.flush()
    emit_users([user_id], "notification", n.to_dict())
    if push and u.push_token and u.presence() != "dnd":
        from .push import send_push
        send_push(u.push_token, title, text, {"link": link})
