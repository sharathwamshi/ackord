import secrets
import threading
from datetime import datetime, timedelta

from flask import Blueprint, Response, current_app, g, jsonify, request

from .common import (auth_required, body, can_access_channel, can_access_conv, channel_user_ids,
                     conv_user_ids, emit_users, err, message_dict, new_code, notify, user_brief)
from .extensions import db
from .models import (Channel, Conversation, ConversationMember, Meeting, MeetingAttendee, Message,
                     Team, Tenant, User, iso)
from .push import send_email

bp = Blueprint("meetings", __name__, url_prefix="/api")

_lobby = {}  # req_id -> {"meeting_id", "name", "status", "token"}
_lobby_lock = threading.Lock()


def _parse_dt(s):
    if not s:
        return None
    s = s.replace("Z", "")
    try:
        return datetime.fromisoformat(s)
    except ValueError:
        return None


def rtc_configured():
    c = current_app.config
    return bool(c["LIVEKIT_URL"] and c["LIVEKIT_API_KEY"] and c["LIVEKIT_API_SECRET"])


def rtc_token(room, identity, name, can_publish=True, admin=False):
    from livekit import api
    c = current_app.config
    grants = api.VideoGrants(room_join=True, room=room, can_publish=can_publish,
                             can_subscribe=True, can_publish_data=True, room_admin=admin,
                             room_record=admin)
    tok = (api.AccessToken(c["LIVEKIT_API_KEY"], c["LIVEKIT_API_SECRET"])
           .with_identity(identity).with_name(name).with_grants(grants)
           .with_ttl(timedelta(hours=8)))
    return tok.to_jwt()


def meeting_dict(m, me=None):
    att = MeetingAttendee.query.filter_by(meeting_id=m.id).all()
    mine = next((a for a in att if me and a.user_id == me.id), None)
    d = {"id": m.id, "title": m.title, "description": m.description,
         "start_at": iso(m.start_at), "end_at": iso(m.end_at),
         "organizer": user_brief(m.organizer_id), "channel_id": m.channel_id,
         "conversation_id": m.conversation_id, "join_code": m.join_code,
         "join_url": f"{current_app.config['PUBLIC_WEB_URL']}/join/{m.join_code}",
         "is_instant": m.is_instant, "is_call": m.is_call, "cancelled": m.cancelled,
         "my_response": mine.response if mine else None,
         "attendees": [dict(user_brief(a.user_id), response=a.response) if a.user_id
                       else {"id": None, "name": a.email, "email": a.email, "response": a.response,
                             "avatar_color": "#94A3B8", "presence": "offline"} for a in att]}
    if m.channel_id:
        ch = db.session.get(Channel, m.channel_id)
        d["channel"] = {"id": ch.id, "name": ch.name, "team": db.session.get(Team, ch.team_id).name}
    return d


def can_join(user, m):
    if not m or m.tenant_id != user.tenant_id or m.cancelled:
        return False
    if m.organizer_id == user.id:
        return True
    if MeetingAttendee.query.filter_by(meeting_id=m.id, user_id=user.id).first():
        return True
    if m.channel_id and can_access_channel(user, db.session.get(Channel, m.channel_id)):
        return True
    if m.conversation_id and can_access_conv(user, db.session.get(Conversation, m.conversation_id)):
        return True
    return user.role != "guest"  # anyone in the org with the link can join


def _create_meeting(title, organizer, start=None, end=None, description=None, channel_id=None,
                    conversation_id=None, instant=False, call=False, attendee_ids=(), emails=()):
    m = Meeting(tenant_id=organizer.tenant_id, title=title[:200], description=description,
                start_at=start or datetime.utcnow(), end_at=end or (start or datetime.utcnow()) + timedelta(minutes=30),
                organizer_id=organizer.id, channel_id=channel_id, conversation_id=conversation_id,
                room_name=f"ack-{secrets.token_hex(8)}", join_code=new_code(10),
                is_instant=instant, is_call=call)
    db.session.add(m)
    db.session.flush()
    ids = {organizer.id} | {int(x) for x in attendee_ids}
    for uid in ids:
        u = db.session.get(User, uid)
        if u and u.tenant_id == organizer.tenant_id:
            db.session.add(MeetingAttendee(meeting_id=m.id, user_id=uid,
                                           response="accepted" if uid == organizer.id else "none"))
    for e in emails:
        e = (e or "").strip().lower()
        if e and "@" in e:
            existing = User.query.filter_by(email=e, tenant_id=organizer.tenant_id).first()
            if existing and existing.id not in ids:
                db.session.add(MeetingAttendee(meeting_id=m.id, user_id=existing.id))
                ids.add(existing.id)
            elif not existing:
                db.session.add(MeetingAttendee(meeting_id=m.id, email=e))
    if not conversation_id and not channel_id and not call:
        conv = Conversation(tenant_id=organizer.tenant_id, kind="meeting", title=title[:150], created_by=organizer.id)
        db.session.add(conv)
        db.session.flush()
        for uid in ids:
            db.session.add(ConversationMember(conversation_id=conv.id, user_id=uid))
        m.conversation_id = conv.id
    return m, ids


@bp.get("/rtc/status")
@auth_required
def rtc_status():
    return jsonify({"configured": rtc_configured(), "url": current_app.config["LIVEKIT_URL"]})


@bp.get("/meetings")
@auth_required
def list_meetings():
    start = _parse_dt(request.args.get("from")) or datetime.utcnow() - timedelta(days=7)
    end = _parse_dt(request.args.get("to")) or datetime.utcnow() + timedelta(days=60)
    q = Meeting.query.filter(Meeting.tenant_id == g.user.tenant_id, Meeting.is_call.is_(False),
                             Meeting.is_instant.is_(False), Meeting.cancelled.is_(False),
                             Meeting.start_at >= start, Meeting.start_at <= end).order_by(Meeting.start_at)
    mine = {a.meeting_id for a in MeetingAttendee.query.filter_by(user_id=g.user.id)}
    out = []
    for m in q.all():
        if m.id in mine or m.organizer_id == g.user.id or (
                m.channel_id and can_access_channel(g.user, db.session.get(Channel, m.channel_id))):
            out.append(meeting_dict(m, g.user))
    return jsonify(out)


@bp.post("/meetings")
@auth_required
def create_meeting():
    if g.user.role == "guest":
        return err("Guests can't schedule meetings.", 403)
    d = body()
    title = (d.get("title") or "").strip()
    start, end = _parse_dt(d.get("start_at")), _parse_dt(d.get("end_at"))
    if not title:
        return err("Please add a meeting title.")
    if not start or not end or end <= start:
        return err("Please choose a valid start and end time.")
    ch_id = d.get("channel_id")
    if ch_id and not can_access_channel(g.user, db.session.get(Channel, int(ch_id))):
        return err("Channel not found.", 404)
    m, ids = _create_meeting(title, g.user, start, end, (d.get("description") or "")[:5000],
                             channel_id=int(ch_id) if ch_id else None,
                             attendee_ids=d.get("attendee_ids") or [], emails=d.get("emails") or [])
    if ch_id:
        ch = db.session.get(Channel, int(ch_id))
        msg = Message(tenant_id=g.user.tenant_id, channel_id=ch.id, sender_id=g.user.id, kind="system",
                      body=f"📅 {g.user.name} scheduled \"{title}\" for {start.strftime('%d %b %Y, %H:%M')} UTC.\n[meeting:{m.id}]")
        db.session.add(msg)
    db.session.flush()
    for uid in ids - {g.user.id}:
        notify(uid, "meeting", f"{g.user.name} invited you to {title}",
               start.strftime("%a %d %b, %H:%M UTC"), f"meeting:{m.id}", actor_id=g.user.id)
    db.session.commit()
    if ch_id:
        emit_users(channel_user_ids(db.session.get(Channel, int(ch_id))), "message:new", message_dict(msg, with_replies=True))
    url = f"{current_app.config['PUBLIC_WEB_URL']}/join/{m.join_code}"
    for a in MeetingAttendee.query.filter_by(meeting_id=m.id).all():
        email = a.email or (db.session.get(User, a.user_id).email if a.user_id and a.user_id != g.user.id else None)
        if email:
            send_email(email, f"Invitation: {title}",
                       f"{g.user.name} invited you to \"{title}\".\n\nWhen: {start.strftime('%A %d %B %Y, %H:%M')} UTC\n"
                       f"Join: {url}\n\n{d.get('description') or ''}\n\n— Ackord by AcknowledgerFirst",
                       tenant_id=g.user.tenant_id)
    emit_users(ids, "meetings:changed", {})
    return jsonify(meeting_dict(m, g.user))


@bp.get("/meetings/<int:mid>")
@auth_required
def get_meeting(mid):
    m = db.session.get(Meeting, mid)
    if not m or not can_join(g.user, m):
        return err("Meeting not found.", 404)
    return jsonify(meeting_dict(m, g.user))


@bp.patch("/meetings/<int:mid>")
@auth_required
def update_meeting(mid):
    m = db.session.get(Meeting, mid)
    if not m or m.organizer_id != g.user.id:
        return err("Only the organiser can change this meeting.", 403)
    d = body()
    if d.get("title"):
        m.title = d["title"].strip()[:200]
    if "description" in d:
        m.description = d["description"]
    s, e = _parse_dt(d.get("start_at")), _parse_dt(d.get("end_at"))
    if s and e and e > s:
        m.start_at, m.end_at = s, e
    if d.get("cancelled"):
        m.cancelled = True
    ids = [a.user_id for a in MeetingAttendee.query.filter_by(meeting_id=mid) if a.user_id]
    for uid in set(ids) - {g.user.id}:
        notify(uid, "meeting", f"{g.user.name} {'cancelled' if m.cancelled else 'updated'} {m.title}",
               link=f"meeting:{m.id}", actor_id=g.user.id)
    db.session.commit()
    emit_users(ids, "meetings:changed", {})
    return jsonify(meeting_dict(m, g.user))


@bp.post("/meetings/<int:mid>/respond")
@auth_required
def respond(mid):
    a = MeetingAttendee.query.filter_by(meeting_id=mid, user_id=g.user.id).first()
    if not a:
        return err("You're not invited to this meeting.", 404)
    r = body().get("response")
    if r not in ("accepted", "tentative", "declined"):
        return err("Choose accept, tentative or decline.")
    a.response = r
    m = db.session.get(Meeting, mid)
    if m.organizer_id != g.user.id:
        notify(m.organizer_id, "meeting", f"{g.user.name} {r} {m.title}", link=f"meeting:{m.id}",
               actor_id=g.user.id, push=False)
    db.session.commit()
    return jsonify(meeting_dict(m, g.user))


@bp.get("/meetings/<int:mid>/ics")
@auth_required
def ics(mid):
    m = db.session.get(Meeting, mid)
    if not m or not can_join(g.user, m):
        return err("Meeting not found.", 404)
    fmt = "%Y%m%dT%H%M%SZ"
    url = f"{current_app.config['PUBLIC_WEB_URL']}/join/{m.join_code}"
    text = "\r\n".join([
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AcknowledgerFirst//Ackord//EN", "BEGIN:VEVENT",
        f"UID:ackord-{m.id}@acknowledgerfirst.com", f"DTSTAMP:{datetime.utcnow().strftime(fmt)}",
        f"DTSTART:{m.start_at.strftime(fmt)}", f"DTEND:{m.end_at.strftime(fmt)}",
        f"SUMMARY:{m.title}", f"DESCRIPTION:Join: {url}", f"URL:{url}", "END:VEVENT", "END:VCALENDAR"])
    return Response(text, mimetype="text/calendar",
                    headers={"Content-Disposition": f"attachment; filename=meeting-{m.id}.ics"})


@bp.post("/meetings/instant")
@auth_required
def meet_now():
    d = body()
    ch_id, conv_id = d.get("channel_id"), d.get("conversation_id")
    title = (d.get("title") or "").strip() or f"Meeting with {g.user.name}"
    rec = []
    if ch_id:
        ch = db.session.get(Channel, int(ch_id))
        if not can_access_channel(g.user, ch):
            return err("Channel not found.", 404)
        title = d.get("title") or f"Meeting in {ch.name}"
        rec = channel_user_ids(ch)
    m, _ = _create_meeting(title, g.user, channel_id=int(ch_id) if ch_id else None,
                           conversation_id=int(conv_id) if conv_id else None, instant=True)
    msg = None
    if ch_id:
        msg = Message(tenant_id=g.user.tenant_id, channel_id=int(ch_id), sender_id=g.user.id, kind="system",
                      body=f"🎥 {g.user.name} started a meeting.\n[meeting:{m.id}]")
        db.session.add(msg)
    db.session.commit()
    if msg:
        emit_users(rec, "message:new", message_dict(msg, with_replies=True))
    return jsonify(meeting_dict(m, g.user))


@bp.post("/calls")
@auth_required
def start_call():
    d = body()
    conv_id = d.get("conversation_id")
    if not conv_id and d.get("user_ids"):
        ids = sorted({int(x) for x in d["user_ids"]} | {g.user.id})
        conv = None
        mine = {m.conversation_id for m in ConversationMember.query.filter_by(user_id=g.user.id)}
        if len(ids) == 2:
            other = [i for i in ids if i != g.user.id][0]
            for m in ConversationMember.query.filter_by(user_id=other):
                c = db.session.get(Conversation, m.conversation_id)
                if m.conversation_id in mine and c.kind == "dm":
                    conv = c
                    break
        if not conv:
            conv = Conversation(tenant_id=g.user.tenant_id, kind="dm" if len(ids) == 2 else "group", created_by=g.user.id)
            db.session.add(conv)
            db.session.flush()
            for uid in ids:
                db.session.add(ConversationMember(conversation_id=conv.id, user_id=uid))
        conv_id = conv.id
    conv = db.session.get(Conversation, int(conv_id)) if conv_id else None
    if not can_access_conv(g.user, conv):
        return err("Chat not found.", 404)
    video = bool(d.get("video"))
    other_ids = [uid for uid in conv_user_ids(conv.id) if uid != g.user.id]
    if len(other_ids) == 1:
        other = db.session.get(User, other_ids[0])
        title = f"Call with {other.name}" if other else "Call"
    else:
        title = f"Call with {conv.title or 'group'}"
    m, _ = _create_meeting(title, g.user, conversation_id=conv.id, call=True)
    m.end_at = None
    msg = Message(tenant_id=g.user.tenant_id, conversation_id=conv.id, sender_id=g.user.id, kind="call",
                  body=f"{'Video' if video else 'Audio'} call started\n[meeting:{m.id}]")
    db.session.add(msg)
    conv.last_message_at = datetime.utcnow()
    db.session.commit()
    others = [u for u in conv_user_ids(conv.id) if u != g.user.id]
    payload = {"meeting_id": m.id, "conversation_id": conv.id, "video": video,
               "caller": user_brief(g.user.id)}
    emit_users(others, "call:incoming", payload)
    emit_users(conv_user_ids(conv.id), "message:new", message_dict(msg))
    from .push import send_push
    for uid in others:
        u = db.session.get(User, uid)
        if u.push_token:
            send_push(u.push_token, f"Incoming {'video' if video else 'audio'} call", g.user.name,
                      {"link": f"call:{m.id}", "video": video})
    return jsonify(dict(meeting_dict(m, g.user), video=video))


@bp.post("/meetings/<int:mid>/invite")
@auth_required
def invite_to_call(mid):
    m = db.session.get(Meeting, mid)
    if not m or not m.is_call or m.end_at is not None or not can_join(g.user, m):
        return err("Call not found.", 404)
    is_participant = (m.organizer_id == g.user.id or
                      MeetingAttendee.query.filter_by(meeting_id=mid, user_id=g.user.id).first() or
                      (m.conversation_id and can_access_conv(g.user, db.session.get(Conversation, m.conversation_id))))
    if not is_participant:
        return err("Only call participants can invite people.", 403)
    selected = body().get("user_ids")
    if not isinstance(selected, list) or not selected:
        return err("Choose at least one person.")
    try:
        ids = {int(uid) for uid in selected}
    except (TypeError, ValueError):
        return err("Choose valid people.")
    ids.discard(g.user.id)
    if not ids:
        return err("Choose at least one person.")
    users = User.query.filter(User.id.in_(ids), User.tenant_id == g.user.tenant_id,
                              User.is_active.is_(True)).all()
    if len(users) != len(ids):
        return err("One or more people could not be found.", 404)

    already_in_call = {a.user_id for a in MeetingAttendee.query.filter_by(meeting_id=mid) if a.user_id}
    if m.conversation_id:
        already_in_call.update(conv_user_ids(m.conversation_id))
    invited = ids - already_in_call
    for uid in invited:
        db.session.add(MeetingAttendee(meeting_id=mid, user_id=uid))
    db.session.commit()

    if invited:
        video = bool(body().get("video"))
        payload = {"meeting_id": m.id, "conversation_id": m.conversation_id,
                   "video": video, "caller": user_brief(g.user.id)}
        emit_users(invited, "call:incoming", payload)
        from .push import send_push
        for uid in invited:
            user = db.session.get(User, uid)
            if user.push_token:
                send_push(user.push_token, f"Incoming {'video' if video else 'audio'} call",
                          g.user.name, {"link": f"call:{m.id}", "video": video})
    return jsonify({"invited": len(invited)})


@bp.post("/calls/<int:mid>/end")
@auth_required
def end_call(mid):
    m = db.session.get(Meeting, mid)
    if not m or not m.is_call or not can_join(g.user, m):
        return err("Call not found.", 404)
    conv = db.session.get(Conversation, m.conversation_id) if m.conversation_id else None
    is_participant = (m.organizer_id == g.user.id or
                      MeetingAttendee.query.filter_by(meeting_id=mid, user_id=g.user.id).first() or
                      (conv and can_access_conv(g.user, conv)))
    if not is_participant:
        return err("Only call participants can end the call.", 403)
    if conv and conv.kind != "dm" and m.organizer_id != g.user.id:
        return jsonify({"ended": False})
    if m.end_at is None:
        m.end_at = datetime.utcnow()
        db.session.commit()
        recipients = set(conv_user_ids(conv.id)) if conv else set()
        recipients.update(a.user_id for a in MeetingAttendee.query.filter_by(meeting_id=mid) if a.user_id)
        emit_users(recipients, "meeting:ended", {"meeting_id": m.id, "end_at": iso(m.end_at)})
    return jsonify({"ended": True, "end_at": iso(m.end_at)})


@bp.post("/calls/<int:mid>/decline")
@auth_required
def decline_call(mid):
    m = db.session.get(Meeting, mid)
    if not m or not can_join(g.user, m):
        return err("Call not found.", 404)
    emit_users([m.organizer_id], "call:declined", {"meeting_id": mid, "by": user_brief(g.user.id)})
    return jsonify({"ok": True})


@bp.post("/meetings/<int:mid>/join")
@auth_required
def join(mid):
    m = db.session.get(Meeting, mid)
    if not m or (m.is_call and m.end_at is not None) or not can_join(g.user, m):
        return err("Meeting not found.", 404)
    if not rtc_configured():
        return err("The meeting server isn't set up yet. Ask your admin to add LiveKit settings.", 503)
    host = m.organizer_id == g.user.id or g.user.role == "admin"
    tok = rtc_token(m.room_name, f"u{g.user.id}", g.user.name, admin=host)
    others = conv_user_ids(m.conversation_id) if m.conversation_id else []
    emit_users(others, "meeting:active", {"meeting_id": m.id})
    return jsonify({"url": current_app.config["LIVEKIT_URL"], "token": tok,
                    "meeting": meeting_dict(m, g.user), "is_host": host})


# ---------- guest join (no account) ----------
@bp.get("/public/meetings/<code>")
def public_meeting(code):
    m = Meeting.query.filter_by(join_code=code).first()
    if not m or m.cancelled:
        return err("This meeting link is invalid or the meeting was cancelled.", 404)
    t = db.session.get(Tenant, m.tenant_id)
    return jsonify({"id": m.id, "title": m.title, "org": t.name, "start_at": iso(m.start_at),
                    "guests_allowed": t.allow_guests, "brand_color": t.brand_color})


@bp.post("/public/meetings/<code>/join")
def guest_join(code):
    m = Meeting.query.filter_by(join_code=code).first()
    if not m or m.cancelled:
        return err("This meeting link is invalid.", 404)
    t = db.session.get(Tenant, m.tenant_id)
    if not t.allow_guests:
        return err("This organisation doesn't allow guests in meetings.", 403)
    if not rtc_configured():
        return err("The meeting server isn't set up yet.", 503)
    name = (body().get("name") or "").strip()[:60]
    if not name:
        return err("Please enter your name.")
    req_id = secrets.token_urlsafe(12)
    with _lobby_lock:
        _lobby[req_id] = {"meeting_id": m.id, "name": name, "status": "waiting", "token": None}
    hosts = {m.organizer_id} | {a.user_id for a in MeetingAttendee.query.filter_by(meeting_id=m.id) if a.user_id}
    if m.conversation_id:
        hosts |= set(conv_user_ids(m.conversation_id))
    emit_users(hosts, "lobby:request", {"meeting_id": m.id, "meeting_title": m.title,
                                        "request_id": req_id, "name": name})
    return jsonify({"request_id": req_id, "status": "waiting"})


@bp.get("/public/lobby/<req_id>")
def lobby_status(req_id):
    with _lobby_lock:
        r = _lobby.get(req_id)
    if not r:
        return err("Request not found.", 404)
    out = {"status": r["status"]}
    if r["status"] == "admitted":
        out.update({"token": r["token"], "url": current_app.config["LIVEKIT_URL"]})
    return jsonify(out)


@bp.post("/meetings/<int:mid>/lobby/<req_id>")
@auth_required
def lobby_decide(mid, req_id):
    m = db.session.get(Meeting, mid)
    if not m or not can_join(g.user, m):
        return err("Meeting not found.", 404)
    with _lobby_lock:
        r = _lobby.get(req_id)
        if not r or r["meeting_id"] != mid:
            return err("Request not found.", 404)
        if r["status"] == "waiting":
            if body().get("admit"):
                r["status"] = "admitted"
                r["token"] = rtc_token(m.room_name, f"g{req_id[:8]}", f"{r['name']} (Guest)")
            else:
                r["status"] = "denied"
    hosts = {m.organizer_id} | {a.user_id for a in MeetingAttendee.query.filter_by(meeting_id=m.id) if a.user_id}
    emit_users(hosts, "lobby:resolved", {"request_id": req_id})
    return jsonify({"status": r["status"]})
