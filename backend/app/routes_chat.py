import mimetypes
import os
import uuid
from datetime import datetime

from flask import Blueprint, current_app, g, jsonify, request, send_file
from sqlalchemy.exc import IntegrityError
from werkzeug.utils import secure_filename

from .common import (auth_required, body, can_access_channel, can_access_conv, channel_user_ids,
                     conv_dict, conv_user_ids, emit_users, err, message_dict, notify)
from .extensions import db
from .models import (Attachment, Channel, ChannelRead, Conversation, ConversationMember, Message,
                     MessageDelivery, Reaction, SavedMessage, Team, Tenant, User)
from .push import send_push

bp = Blueprint("chat", __name__, url_prefix="/api")
PAGE = 30


def _page(q, with_replies):
    before = request.args.get("before", type=int)
    if before:
        q = q.filter(Message.id < before)
    rows = q.order_by(Message.id.desc()).limit(PAGE + 1).all()
    has_more = len(rows) > PAGE
    rows = list(reversed(rows[:PAGE]))
    saved_ids = set()
    if rows:
        saved_ids = {s.message_id for s in SavedMessage.query.filter(
            SavedMessage.user_id == g.user.id,
            SavedMessage.message_id.in_([m.id for m in rows]),
        ).all()}
    messages = [message_dict(m, with_replies=with_replies) for m in rows]
    for message in messages:
        message["saved"] = message["id"] in saved_ids
    return jsonify({"messages": messages,
                    "has_more": has_more})


def _attach(msg, file_ids):
    for fid in file_ids or []:
        a = db.session.get(Attachment, int(fid))
        if a and a.uploader_id == g.user.id and a.message_id is None:
            a.message_id = msg.id
            a.channel_id, a.conversation_id = msg.channel_id, msg.conversation_id


def _handle_mentions(msg, mention_ids, where, link, recipients):
    u = g.user
    preview = (msg.body or "")[:140]
    targets = set()
    for x in mention_ids or []:
        if x == "all":
            targets |= set(recipients)
        else:
            try:
                targets.add(int(x))
            except (TypeError, ValueError):
                pass
    targets &= set(recipients)
    targets.discard(u.id)
    for uid in targets:
        notify(uid, "mention", f"{u.name} mentioned you in {where}", preview, link, actor_id=u.id)
    return targets


# ---------- channel posts ----------
@bp.get("/channels/<int:cid>/messages")
@auth_required
def channel_messages(cid):
    ch = db.session.get(Channel, cid)
    if not can_access_channel(g.user, ch):
        return err("Channel not found.", 404)
    q = Message.query.filter_by(channel_id=cid, parent_id=None)
    return _page(q, with_replies=True)


@bp.post("/channels/<int:cid>/messages")
@auth_required
def post_channel_message(cid):
    ch = db.session.get(Channel, cid)
    if not can_access_channel(g.user, ch):
        return err("Channel not found.", 404)
    d = body()
    text = (d.get("body") or "").strip()
    if not text and not d.get("file_ids"):
        return err("Message is empty.")
    parent = None
    if d.get("parent_id"):
        parent = db.session.get(Message, int(d["parent_id"]))
        if not parent or parent.channel_id != cid:
            return err("Conversation not found.", 404)
    m = Message(tenant_id=g.user.tenant_id, channel_id=cid, parent_id=parent.id if parent else None,
                sender_id=g.user.id, body=text, subject=(d.get("subject") or "")[:200] or None,
                important=bool(d.get("important")))
    db.session.add(m)
    db.session.flush()
    _attach(m, d.get("file_ids"))
    recipients = channel_user_ids(ch)
    team = db.session.get(Team, ch.team_id)
    link = f"channel:{cid}:msg:{parent.id if parent else m.id}"
    mentioned = _handle_mentions(m, d.get("mention_ids"), f"{team.name} › {ch.name}", link, recipients)
    if parent:
        involved = {parent.sender_id} | {r.sender_id for r in Message.query.filter_by(parent_id=parent.id)}
        for uid in involved - {g.user.id} - mentioned:
            notify(uid, "reply", f"{g.user.name} replied in {ch.name}", text[:140], link, actor_id=g.user.id)
    r = ChannelRead.query.filter_by(channel_id=cid, user_id=g.user.id).first()
    if not r:
        db.session.add(ChannelRead(channel_id=cid, user_id=g.user.id, last_read_at=datetime.utcnow()))
    else:
        r.last_read_at = datetime.utcnow()
    db.session.commit()
    data = message_dict(m, with_replies=not parent)
    emit_users(recipients, "message:new", data)
    return jsonify(data)


# ---------- chats (1:1, group, meeting chat) ----------
@bp.get("/conversations")
@auth_required
def conversations():
    mems = ConversationMember.query.filter_by(user_id=g.user.id).all()
    ids = [m.conversation_id for m in mems]
    if not ids:
        return jsonify([])
    convs = Conversation.query.filter(Conversation.id.in_(ids)).order_by(Conversation.last_message_at.desc()).limit(200).all()
    out = [conv_dict(c, g.user) for c in convs]
    return jsonify([c for c in out if c["kind"] != "meeting" or c["last_message"]])


@bp.post("/conversations")
@auth_required
def start_conversation():
    d = body()
    ids = sorted({int(x) for x in d.get("user_ids") or []} | {g.user.id})
    users = User.query.filter(User.id.in_(ids), User.tenant_id == g.user.tenant_id).all()
    if len(users) != len(ids) or len(ids) < 2:
        return err("Choose at least one person to chat with.")
    if len(ids) == 2:
        mine = {m.conversation_id for m in ConversationMember.query.filter_by(user_id=g.user.id)}
        other = ids[0] if ids[1] == g.user.id else ids[1]
        for m in ConversationMember.query.filter_by(user_id=other).all():
            if m.conversation_id in mine:
                c = db.session.get(Conversation, m.conversation_id)
                if c.kind == "dm":
                    db.session.commit()
                    return jsonify(conv_dict(c, g.user))
    c = Conversation(tenant_id=g.user.tenant_id, kind="dm" if len(ids) == 2 else "group",
                     title=(d.get("title") or "").strip()[:150] or None, created_by=g.user.id)
    db.session.add(c)
    db.session.flush()
    for uid in ids:
        db.session.add(ConversationMember(conversation_id=c.id, user_id=uid))
    db.session.commit()
    emit_users(ids, "conversations:changed", {})
    return jsonify(conv_dict(c, g.user))


@bp.get("/conversations/<int:cid>")
@auth_required
def get_conversation(cid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c):
        return err("Chat not found.", 404)
    return jsonify(conv_dict(c, g.user))


@bp.patch("/conversations/<int:cid>")
@auth_required
def update_conversation(cid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c):
        return err("Chat not found.", 404)
    d = body()
    mine = ConversationMember.query.filter_by(conversation_id=cid, user_id=g.user.id).first()
    for f in ("muted", "pinned"):
        if f in d:
            setattr(mine, f, bool(d[f]))
    if "title" in d and c.kind == "group":
        c.title = (d["title"] or "").strip()[:150] or None
        emit_users(conv_user_ids(cid), "conversations:changed", {})
    db.session.commit()
    return jsonify(conv_dict(c, g.user))


@bp.delete("/conversations/<int:cid>")
@auth_required
def delete_conversation_for_user(cid):
    conversation = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, conversation):
        return err("Chat not found.", 404)
    ConversationMember.query.filter_by(conversation_id=cid, user_id=g.user.id).delete()
    db.session.commit()
    emit_users(conv_user_ids(cid) + [g.user.id], "conversations:changed", {})
    return jsonify({"deleted": True})


@bp.post("/conversations/<int:cid>/members")
@auth_required
def add_conv_members(cid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c):
        return err("Chat not found.", 404)
    if c.kind == "dm":
        return err("Start a new group chat to add more people.")
    if g.user.role != "admin" and c.created_by != g.user.id:
        return err("Only the group creator or an admin can add or remove people.", 403)
    added = []
    for uid in body().get("user_ids") or []:
        u = db.session.get(User, int(uid))
        if u and u.tenant_id == g.user.tenant_id and not ConversationMember.query.filter_by(conversation_id=cid, user_id=u.id).first():
            db.session.add(ConversationMember(conversation_id=cid, user_id=u.id))
            added.append(u.name)
    if added:
        db.session.add(Message(tenant_id=c.tenant_id, conversation_id=cid, kind="system",
                               body=f"{g.user.name} added {', '.join(added)} to the chat."))
    db.session.commit()
    emit_users(conv_user_ids(cid), "conversations:changed", {})
    return jsonify(conv_dict(c, g.user))


@bp.delete("/conversations/<int:cid>/members/<int:uid>")
@auth_required
def remove_conv_member(cid, uid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c):
        return err("Chat not found.", 404)
    if c.kind == "dm":
        return err("Direct chats cannot be edited.")
    if g.user.role != "admin" and c.created_by != g.user.id:
        return err("Only the group creator or an admin can remove people.", 403)
    member = ConversationMember.query.filter_by(conversation_id=cid, user_id=uid).first()
    if not member:
        return err("This person is not in the chat.", 404)
    if uid == g.user.id:
        return err("Use Leave chat to remove yourself.", 400)
    u = db.session.get(User, uid)
    if not u or u.tenant_id != g.user.tenant_id:
        return err("Person not found.", 404)
    db.session.delete(member)
    db.session.add(Message(
        tenant_id=c.tenant_id,
        conversation_id=cid,
        kind="system",
        body=f"{g.user.name} removed {u.name} from the chat.",
    ))
    db.session.commit()
    emit_users(conv_user_ids(cid) + [uid], "conversations:changed", {})
    return jsonify(conv_dict(c, g.user))


@bp.post("/conversations/<int:cid>/leave")
@auth_required
def leave_conv(cid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c) or c.kind == "dm":
        return err("You can't leave this chat.")
    ConversationMember.query.filter_by(conversation_id=cid, user_id=g.user.id).delete()
    db.session.add(Message(tenant_id=c.tenant_id, conversation_id=cid, kind="system",
                           body=f"{g.user.name} left the chat."))
    db.session.commit()
    emit_users(conv_user_ids(cid) + [g.user.id], "conversations:changed", {})
    return jsonify({"ok": True})


@bp.get("/conversations/<int:cid>/messages")
@auth_required
def conv_messages(cid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c):
        return err("Chat not found.", 404)
    return _page(Message.query.filter_by(conversation_id=cid, parent_id=None), with_replies=False)


@bp.post("/conversations/<int:cid>/messages")
@auth_required
def post_conv_message(cid):
    c = db.session.get(Conversation, cid)
    if not can_access_conv(g.user, c):
        return err("Chat not found.", 404)
    d = body()
    text = (d.get("body") or "").strip()
    if not text and not d.get("file_ids"):
        return err("Message is empty.")
    m = Message(tenant_id=g.user.tenant_id, conversation_id=cid, sender_id=g.user.id, body=text,
                important=bool(d.get("important")))
    db.session.add(m)
    db.session.flush()
    _attach(m, d.get("file_ids"))
    c.last_message_at = datetime.utcnow()
    members = ConversationMember.query.filter_by(conversation_id=cid).all()
    for mem in members:
        if mem.user_id == g.user.id:
            mem.last_read_at = datetime.utcnow()
    recipients = [x.user_id for x in members]
    mentioned = _handle_mentions(m, d.get("mention_ids"), "a chat", f"conv:{cid}", recipients)
    db.session.commit()
    data = message_dict(m)
    emit_users(recipients, "message:new", data)
    for mem in members:
        if mem.user_id != g.user.id and not mem.muted and mem.user_id not in mentioned:
            u = db.session.get(User, mem.user_id)
            if u.push_token and u.presence() != "dnd":
                send_push(u.push_token, g.user.name, text[:140] or "Sent a file", {"link": f"conv:{cid}"})
    return jsonify(data)


@bp.post("/messages/<int:mid>/delivered")
@auth_required
def acknowledge_message_delivery(mid):
    message = db.session.get(Message, mid)
    conversation = db.session.get(Conversation, message.conversation_id) if message and message.conversation_id else None
    if not message or not can_access_conv(g.user, conversation):
        return err("Message not found.", 404)
    if message.sender_id == g.user.id or message.deleted_at:
        return jsonify({"delivered": False})
    receipt = MessageDelivery.query.filter_by(message_id=mid, user_id=g.user.id).first()
    if not receipt:
        try:
            db.session.add(MessageDelivery(message_id=mid, user_id=g.user.id))
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            if not MessageDelivery.query.filter_by(message_id=mid, user_id=g.user.id).first():
                raise
        emit_users(conv_user_ids(message.conversation_id), "message:update", message_dict(message))
    return jsonify({"delivered": True})


@bp.post("/read")
@auth_required
def mark_read():
    d = body()
    nowt = datetime.utcnow()
    if d.get("channel_id"):
        cid = int(d["channel_id"])
        r = ChannelRead.query.filter_by(channel_id=cid, user_id=g.user.id).first()
        if not r:
            db.session.add(ChannelRead(channel_id=cid, user_id=g.user.id, last_read_at=nowt))
        else:
            r.last_read_at = nowt
    if d.get("conversation_id"):
        conversation_id = int(d["conversation_id"])
        ConversationMember.query.filter_by(conversation_id=conversation_id,
                                           user_id=g.user.id).update({"last_read_at": nowt})
    db.session.commit()
    if d.get("conversation_id"):
        emit_users(conv_user_ids(conversation_id), "read", d)
    else:
        emit_users([g.user.id], "read", d)
    return jsonify({"ok": True})


# ---------- message actions ----------
def _msg_for_user(mid):
    m = db.session.get(Message, mid)
    if not m or m.tenant_id != g.user.tenant_id:
        return None, []
    if m.channel_id:
        ch = db.session.get(Channel, m.channel_id)
        return (m, channel_user_ids(ch)) if can_access_channel(g.user, ch) else (None, [])
    c = db.session.get(Conversation, m.conversation_id)
    return (m, conv_user_ids(c.id)) if can_access_conv(g.user, c) else (None, [])


def _root(m):
    return db.session.get(Message, m.parent_id) if m.parent_id else m


@bp.post("/messages/<int:mid>/forward")
@auth_required
def forward_message(mid):
    source, _ = _msg_for_user(mid)
    if not source or source.deleted_at:
        return err("Message not found.", 404)

    d = body()
    conversation_id = d.get("conversation_id")
    if type(conversation_id) is not int:
        return err("Choose a chat to forward this message to.")
    conversation = db.session.get(Conversation, conversation_id) if conversation_id else None
    if not can_access_conv(g.user, conversation):
        return err("Chat not found.", 404)

    source_sender = db.session.get(User, source.sender_id)
    forwarded_body = f"Forwarded from {source_sender.name if source_sender else 'a teammate'}:\n{source.body or ''}".strip()
    forwarded = Message(
        tenant_id=g.user.tenant_id,
        conversation_id=conversation.id,
        sender_id=g.user.id,
        kind="text",
        subject=f"Fwd: {source.subject}"[:200] if source.subject else None,
        body=forwarded_body,
    )
    db.session.add(forwarded)
    db.session.flush()

    attachments = Attachment.query.filter_by(message_id=source.id).all()
    for attachment in attachments:
        db.session.add(Attachment(
            tenant_id=attachment.tenant_id,
            message_id=forwarded.id,
            conversation_id=conversation.id,
            uploader_id=g.user.id,
            filename=attachment.filename,
            stored_name=attachment.stored_name,
            size=attachment.size,
            mime=attachment.mime,
        ))

    now = datetime.utcnow()
    conversation.last_message_at = now
    members = ConversationMember.query.filter_by(conversation_id=conversation.id).all()
    for member in members:
        if member.user_id == g.user.id:
            member.last_read_at = now
    db.session.commit()

    recipients = [member.user_id for member in members]
    data = message_dict(forwarded)
    emit_users(recipients, "message:new", data)
    preview = forwarded_body[:140] or "Forwarded a file"
    for member in members:
        if member.user_id == g.user.id or member.muted:
            continue
        recipient = db.session.get(User, member.user_id)
        if recipient.push_token and recipient.presence() != "dnd":
            send_push(recipient.push_token, g.user.name, preview, {"link": f"conv:{conversation.id}"})
    return jsonify(data)


@bp.patch("/messages/<int:mid>")
@auth_required
def edit_message(mid):
    m, rec = _msg_for_user(mid)
    if not m or m.sender_id != g.user.id or m.deleted_at:
        return err("You can only edit your own messages.", 403)
    text = (body().get("body") or "").strip()
    if not text:
        return err("Message is empty.")
    m.body, m.edited_at = text, datetime.utcnow()
    db.session.commit()
    emit_users(rec, "message:update", message_dict(_root(m), with_replies=bool(m.channel_id)))
    return jsonify({"ok": True})


@bp.delete("/messages/<int:mid>")
@auth_required
def delete_message(mid):
    m, rec = _msg_for_user(mid)
    t = db.session.get(Tenant, g.user.tenant_id)
    if not m or (m.sender_id != g.user.id and g.user.role != "admin"):
        return err("You can only delete your own messages.", 403)
    if not t.allow_message_delete and g.user.role != "admin":
        return err("Your organisation doesn't allow deleting messages.", 403)
    m.deleted_at = datetime.utcnow()
    db.session.commit()
    emit_users(rec, "message:update", message_dict(_root(m), with_replies=bool(m.channel_id)))
    return jsonify({"ok": True})


@bp.post("/messages/<int:mid>/react")
@auth_required
def react(mid):
    m, rec = _msg_for_user(mid)
    if not m:
        return err("Message not found.", 404)
    d = body()
    emoji = (d.get("emoji") or "")[:16]
    if not emoji:
        return err("Pick a reaction.")
    remove = bool(d.get("remove"))
    r = Reaction.query.filter_by(message_id=mid, user_id=g.user.id, emoji=emoji).first()
    if r:
        db.session.delete(r)
    elif not remove:
        db.session.add(Reaction(message_id=mid, user_id=g.user.id, emoji=emoji))
        if m.sender_id and m.sender_id != g.user.id and m.channel_id:
            notify(m.sender_id, "reaction", f"{g.user.name} reacted {emoji} to your message",
                   (m.body or "")[:140], f"channel:{m.channel_id}:msg:{_root(m).id}", actor_id=g.user.id, push=False)
    db.session.commit()
    emit_users(rec, "message:update", message_dict(_root(m), with_replies=bool(m.channel_id)))
    return jsonify({"ok": True})


@bp.post("/messages/<int:mid>/pin")
@auth_required
def pin(mid):
    m, rec = _msg_for_user(mid)
    if not m:
        return err("Message not found.", 404)
    m.pinned = not m.pinned
    db.session.commit()
    emit_users(rec, "message:update", message_dict(_root(m), with_replies=bool(m.channel_id)))
    return jsonify({"pinned": m.pinned})


@bp.post("/messages/<int:mid>/save")
@auth_required
def save(mid):
    m, _ = _msg_for_user(mid)
    if not m:
        return err("Message not found.", 404)
    s = SavedMessage.query.filter_by(message_id=mid, user_id=g.user.id).first()
    if s:
        db.session.delete(s)
    else:
        db.session.add(SavedMessage(message_id=mid, user_id=g.user.id))
    db.session.commit()
    return jsonify({"saved": not bool(s)})


@bp.get("/saved")
@auth_required
def saved():
    out = []
    for s in SavedMessage.query.filter_by(user_id=g.user.id).order_by(SavedMessage.id.desc()).limit(100):
        m, _ = _msg_for_user(s.message_id)
        if m and not m.deleted_at:
            out.append(message_dict(m))
    return jsonify(out)


# ---------- files ----------
def _upload_dir():
    path = os.path.join(current_app.config["UPLOAD_DIR"], str(g.user.tenant_id))
    os.makedirs(path, exist_ok=True)
    return path


@bp.post("/files")
@auth_required
def upload():
    f = request.files.get("file")
    if not f or not f.filename:
        return err("Choose a file to upload.")
    cid = request.form.get("channel_id", type=int)
    vid = request.form.get("conversation_id", type=int)
    if cid and not can_access_channel(g.user, db.session.get(Channel, cid)):
        return err("Channel not found.", 404)
    if vid and not can_access_conv(g.user, db.session.get(Conversation, vid)):
        return err("Chat not found.", 404)
    name = secure_filename(f.filename) or "file"
    stored = f"{uuid.uuid4().hex}_{name}"
    path = os.path.join(_upload_dir(), stored)
    f.save(path)
    size = os.path.getsize(path)
    if size > current_app.config["MAX_UPLOAD_MB"] * 1024 * 1024:
        os.remove(path)
        return err(f"Files must be under {current_app.config['MAX_UPLOAD_MB']} MB.")
    a = Attachment(tenant_id=g.user.tenant_id, uploader_id=g.user.id, filename=f.filename[:255],
                   stored_name=stored, size=size,
                   mime=f.mimetype or mimetypes.guess_type(name)[0] or "application/octet-stream",
                   channel_id=cid, conversation_id=vid)
    db.session.add(a)
    db.session.commit()
    return jsonify(a.to_dict())


def _file_for_user(fid):
    a = db.session.get(Attachment, fid)
    if not a or a.tenant_id != g.user.tenant_id:
        return None
    if a.message_id:
        message = db.session.get(Message, a.message_id)
        if not message or message.deleted_at:
            return None
    if a.channel_id and not can_access_channel(g.user, db.session.get(Channel, a.channel_id)):
        return None
    if a.conversation_id and not can_access_conv(g.user, db.session.get(Conversation, a.conversation_id)):
        return None
    return a


@bp.get("/files/<int:fid>")
@auth_required
def download(fid):
    a = _file_for_user(fid)
    if not a:
        return err("File not found.", 404)
    path = os.path.join(current_app.config["UPLOAD_DIR"], str(a.tenant_id), a.stored_name)
    if not os.path.exists(path):
        return err("File is missing on the server.", 404)
    inline = request.args.get("inline") == "1"
    return send_file(path, mimetype=a.mime, as_attachment=not inline, download_name=a.filename)


@bp.delete("/files/<int:fid>")
@auth_required
def delete_file(fid):
    a = _file_for_user(fid)
    if not a or (a.uploader_id != g.user.id and g.user.role != "admin"):
        return err("You can only delete files you uploaded.", 403)
    shared_file = Attachment.query.filter(
        Attachment.tenant_id == a.tenant_id,
        Attachment.stored_name == a.stored_name,
        Attachment.id != a.id,
    ).first()
    if not shared_file:
        try:
            os.remove(os.path.join(current_app.config["UPLOAD_DIR"], str(a.tenant_id), a.stored_name))
        except OSError:
            pass
    db.session.delete(a)
    db.session.commit()
    return jsonify({"ok": True})


@bp.get("/channels/<int:cid>/files")
@auth_required
def channel_files(cid):
    if not can_access_channel(g.user, db.session.get(Channel, cid)):
        return err("Channel not found.", 404)
    rows = Attachment.query.filter(Attachment.channel_id == cid, Attachment.message_id.isnot(None)).order_by(Attachment.id.desc()).all()
    return jsonify([dict(a.to_dict(), uploader=(db.session.get(User, a.uploader_id).name if a.uploader_id else ""))
                    for a in rows if _file_for_user(a.id)])


@bp.get("/conversations/<int:cid>/files")
@auth_required
def conv_files(cid):
    if not can_access_conv(g.user, db.session.get(Conversation, cid)):
        return err("Chat not found.", 404)
    rows = Attachment.query.filter(Attachment.conversation_id == cid, Attachment.message_id.isnot(None)).order_by(Attachment.id.desc()).all()
    return jsonify([dict(a.to_dict(), uploader=(db.session.get(User, a.uploader_id).name if a.uploader_id else ""))
                    for a in rows if _file_for_user(a.id)])


@bp.get("/files")
@auth_required
def my_files():
    """All files the user can see (recent first)."""
    rows = Attachment.query.filter(Attachment.tenant_id == g.user.tenant_id,
                                   Attachment.message_id.isnot(None)).order_by(Attachment.id.desc()).limit(300).all()
    out = []
    for a in rows:
        if _file_for_user(a.id):
            where = ""
            if a.channel_id:
                ch = db.session.get(Channel, a.channel_id)
                where = f"{db.session.get(Team, ch.team_id).name} › {ch.name}"
            else:
                where = conv_dict(db.session.get(Conversation, a.conversation_id), g.user)["title"]
            u = db.session.get(User, a.uploader_id) if a.uploader_id else None
            out.append(dict(a.to_dict(), uploader=u.name if u else "", where=where))
    return jsonify(out)
