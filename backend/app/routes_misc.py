import re
import secrets
from datetime import datetime, timedelta

from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import func

from .common import (admin_required, audit, auth_required, body, can_access_channel, can_access_conv,
                     conv_dict, emit_users, err, hash_password, message_dict)
from .extensions import db
from .models import (Attachment, AuditLog, Channel, Conversation, ConversationMember, Invite, Meeting,
                     Message, Notification, SmtpConfiguration, Team, TeamMember, Tenant, User, iso)
from .push import encrypt_smtp_password, send_email

bp = Blueprint("misc", __name__, url_prefix="/api")


# ---------- activity feed ----------
@bp.get("/notifications")
@auth_required
def notifications():
    rows = Notification.query.filter_by(user_id=g.user.id).order_by(Notification.id.desc()).limit(100).all()
    from .common import user_brief
    return jsonify([dict(n.to_dict(), actor=user_brief(n.actor_id) if n.actor_id else None) for n in rows])


@bp.post("/notifications/read")
@auth_required
def notifications_read():
    ids = body().get("ids")
    q = Notification.query.filter_by(user_id=g.user.id, read_at=None)
    if ids:
        q = q.filter(Notification.id.in_(ids))
    q.update({"read_at": datetime.utcnow()}, synchronize_session=False)
    db.session.commit()
    return jsonify({"ok": True})


@bp.delete("/notifications")
@auth_required
def notifications_clear():
    Notification.query.filter_by(user_id=g.user.id).delete(synchronize_session=False)
    db.session.commit()
    return jsonify({"ok": True})


@bp.get("/badges")
@auth_required
def badges():
    from .routes_teams import channel_dict
    activity = Notification.query.filter_by(user_id=g.user.id, read_at=None).count()
    chat = 0
    for m in ConversationMember.query.filter_by(user_id=g.user.id, hidden=False).all():
        chat += Message.query.filter(Message.conversation_id == m.conversation_id,
                                     Message.created_at > m.last_read_at,
                                     Message.sender_id != g.user.id).count() and 1 or 0
    teams = 0
    for tm in TeamMember.query.filter_by(user_id=g.user.id).all():
        for ch in Channel.query.filter_by(team_id=tm.team_id, archived=False).all():
            if can_access_channel(g.user, ch) and channel_dict(ch, g.user)["unread"]:
                teams += 1
    return jsonify({"activity": activity, "chat": chat, "teams": teams})


# ---------- search ----------
@bp.get("/search")
@auth_required
def search():
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return jsonify({"messages": [], "people": [], "teams": [], "files": []})
    like = f"%{q}%"
    u = g.user
    people = User.query.filter(User.tenant_id == u.tenant_id, User.is_active.is_(True),
                               (User.name.ilike(like)) | (User.email.ilike(like)) | (User.title.ilike(like))).limit(10).all()
    teams = []
    for t in Team.query.filter(Team.tenant_id == u.tenant_id, Team.archived.is_(False), Team.name.ilike(like)).limit(10):
        if TeamMember.query.filter_by(team_id=t.id, user_id=u.id).first() or t.visibility == "public":
            teams.append({"id": t.id, "name": t.name, "color": t.color, "type": "team"})
    for ch in Channel.query.filter(Channel.name.ilike(like), Channel.archived.is_(False)).limit(20):
        if can_access_channel(u, ch):
            teams.append({"id": ch.id, "name": ch.name, "team": db.session.get(Team, ch.team_id).name, "type": "channel"})
    msgs = []
    for m in (Message.query.filter(Message.tenant_id == u.tenant_id, Message.deleted_at.is_(None),
                                   Message.kind == "text", (Message.body.ilike(like)) | (Message.subject.ilike(like)))
              .order_by(Message.id.desc()).limit(200)):
        ok = (m.channel_id and can_access_channel(u, db.session.get(Channel, m.channel_id))) or \
             (m.conversation_id and can_access_conv(u, db.session.get(Conversation, m.conversation_id)))
        if ok:
            d = message_dict(m)
            if m.channel_id:
                ch = db.session.get(Channel, m.channel_id)
                d["where"] = f"{db.session.get(Team, ch.team_id).name} › {ch.name}"
                d["root_id"] = m.parent_id or m.id
            else:
                d["where"] = conv_dict(db.session.get(Conversation, m.conversation_id), u)["title"]
            msgs.append(d)
        if len(msgs) >= 25:
            break
    files = []
    for a in Attachment.query.filter(Attachment.tenant_id == u.tenant_id, Attachment.filename.ilike(like),
                                     Attachment.message_id.isnot(None)).order_by(Attachment.id.desc()).limit(50):
        ok = (a.channel_id and can_access_channel(u, db.session.get(Channel, a.channel_id))) or \
             (a.conversation_id and can_access_conv(u, db.session.get(Conversation, a.conversation_id)))
        if ok:
            files.append(a.to_dict())
    return jsonify({"messages": msgs, "people": [p.to_public() for p in people], "teams": teams, "files": files[:15]})


# ---------- AI assistant ----------
@bp.post("/ai/summarize")
@auth_required
def ai_summarize():
    key = current_app.config["ANTHROPIC_API_KEY"]
    if not key:
        return err("The AI assistant isn't switched on. Ask your admin to add an AI key.", 503)
    d = body()
    q = None
    if d.get("channel_id"):
        ch = db.session.get(Channel, int(d["channel_id"]))
        if not can_access_channel(g.user, ch):
            return err("Channel not found.", 404)
        q = Message.query.filter_by(channel_id=ch.id)
        if d.get("parent_id"):
            pid = int(d["parent_id"])
            q = Message.query.filter((Message.id == pid) | (Message.parent_id == pid))
    elif d.get("conversation_id"):
        c = db.session.get(Conversation, int(d["conversation_id"]))
        if not can_access_conv(g.user, c):
            return err("Chat not found.", 404)
        q = Message.query.filter_by(conversation_id=c.id)
    else:
        return err("Nothing to summarise.")
    rows = q.filter(Message.deleted_at.is_(None), Message.kind == "text").order_by(Message.id.desc()).limit(150).all()
    if not rows:
        return err("There are no messages to summarise yet.")
    names = {}
    lines = []
    for m in reversed(rows):
        if m.sender_id not in names:
            su = db.session.get(User, m.sender_id)
            names[m.sender_id] = su.name if su else "Someone"
        lines.append(f"[{m.created_at.strftime('%d %b %H:%M')}] {names[m.sender_id]}: {m.body}")
    mode = d.get("mode", "summary")
    instruction = {
        "summary": "Summarise this workplace conversation in 3-6 short bullet points. Then list any decisions and action items with owners if mentioned.",
        "actions": "List only the action items from this conversation as a checklist, with the owner and due date when mentioned.",
        "reply": "Draft a short, polite, professional reply that the current user could send next. Return only the reply text.",
    }.get(mode, "Summarise this conversation briefly.")
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=key)
        resp = client.messages.create(
            model=current_app.config["AI_MODEL"], max_tokens=800,
            system=("You are Ackord Assistant, a helpful workplace assistant inside the Ackord collaboration app. "
                    f"The current user is {g.user.name}. Be concise and use plain language. Never mention which AI company or model you are."),
            messages=[{"role": "user", "content": instruction + "\n\nConversation:\n" + "\n".join(lines)}])
        text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
    except Exception as e:
        current_app.logger.warning("AI error: %s", e)
        return err("The assistant couldn't respond right now. Please try again.", 502)
    return jsonify({"text": text})


@bp.post("/ai/ask")
@auth_required
def ai_ask():
    key = current_app.config["ANTHROPIC_API_KEY"]
    if not key:
        return err("The AI assistant isn't switched on. Ask your admin to add an AI key.", 503)
    history = body().get("messages") or []
    history = [{"role": m["role"], "content": str(m["content"])[:8000]} for m in history[-20:]
               if m.get("role") in ("user", "assistant") and m.get("content")]
    if not history or history[-1]["role"] != "user":
        return err("Ask a question first.")
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=key)
        resp = client.messages.create(
            model=current_app.config["AI_MODEL"], max_tokens=1200,
            system=("You are Ackord Assistant, a helpful workplace assistant inside the Ackord collaboration app by AcknowledgerFirst. "
                    f"You are talking to {g.user.name}. Help with writing, planning, summarising and questions. "
                    "Be concise. Never mention which AI company or model you are."),
            messages=history)
        text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
    except Exception as e:
        current_app.logger.warning("AI error: %s", e)
        return err("The assistant couldn't respond right now. Please try again.", 502)
    return jsonify({"text": text})


# ---------- admin console ----------
@bp.get("/admin/overview")
@admin_required
def admin_overview():
    tid = g.user.tenant_id
    since = datetime.utcnow() - timedelta(days=30)
    storage = db.session.query(func.coalesce(func.sum(Attachment.size), 0)).filter(Attachment.tenant_id == tid).scalar()
    return jsonify({
        "tenant": db.session.get(Tenant, tid).to_dict(),
        "users": User.query.filter_by(tenant_id=tid, is_active=True).count(),
        "guests": User.query.filter_by(tenant_id=tid, role="guest", is_active=True).count(),
        "online": User.query.filter_by(tenant_id=tid, online=True).count(),
        "teams": Team.query.filter_by(tenant_id=tid, archived=False).count(),
        "messages_30d": Message.query.filter(Message.tenant_id == tid, Message.created_at >= since).count(),
        "meetings_30d": Meeting.query.filter(Meeting.tenant_id == tid, Meeting.created_at >= since).count(),
        "storage_bytes": int(storage or 0),
        "rtc_configured": bool(current_app.config["LIVEKIT_URL"]),
        "ai_configured": bool(current_app.config["ANTHROPIC_API_KEY"]),
        "email_configured": bool(current_app.config["SMTP_HOST"])
        or db.session.get(SmtpConfiguration, tid) is not None,
    })


@bp.patch("/admin/tenant")
@admin_required
def admin_tenant():
    t = db.session.get(Tenant, g.user.tenant_id)
    d = body()
    if d.get("name"):
        t.name = d["name"].strip()[:120]
    if d.get("brand_color"):
        t.brand_color = d["brand_color"][:16]
    if "logo_url" in d:
        t.logo_url = (d["logo_url"] or "")[:500] or None
    for f in ("allow_guests", "members_can_create_teams", "allow_message_delete", "allow_recording"):
        if f in d:
            setattr(t, f, bool(d[f]))
    audit("tenant.update", t.name)
    db.session.commit()
    emit_users([u.id for u in User.query.filter_by(tenant_id=t.id)], "tenant", t.to_dict())
    return jsonify(t.to_dict())


def _smtp_response(config):
    stored = db.session.get(SmtpConfiguration, g.user.tenant_id)
    if stored:
        return {
            "host": stored.host, "port": stored.port, "username": stored.username or "",
            "from_address": stored.from_address, "security": stored.security,
            "configured": True, "password_configured": bool(stored.password_encrypted),
            "using_environment": False,
        }
    return {
        "host": config.get("SMTP_HOST", ""), "port": config.get("SMTP_PORT", 587),
        "username": config.get("SMTP_USER", ""), "from_address": config.get("SMTP_FROM", ""),
        "security": "starttls", "configured": bool(config.get("SMTP_HOST")),
        "password_configured": bool(config.get("SMTP_PASSWORD")),
        "using_environment": bool(config.get("SMTP_HOST")),
    }


@bp.get("/admin/smtp")
@admin_required
def admin_smtp():
    return jsonify(_smtp_response(current_app.config))


@bp.patch("/admin/smtp")
@admin_required
def admin_update_smtp():
    d = body()
    host = (d.get("host") or "").strip()
    if not host:
        stored = db.session.get(SmtpConfiguration, g.user.tenant_id)
        if stored:
            db.session.delete(stored)
        audit("smtp.update", "SMTP configuration removed")
        db.session.commit()
        return jsonify(_smtp_response(current_app.config))

    try:
        port = int(d.get("port", 587))
    except (TypeError, ValueError):
        return err("SMTP port must be a number.")
    if not 1 <= port <= 65535:
        return err("SMTP port must be between 1 and 65535.")
    security = d.get("security", "starttls")
    if security not in ("starttls", "ssl", "none"):
        return err("Choose STARTTLS, SSL, or no encryption for SMTP.")
    from_address = (d.get("from_address") or "").strip()
    if not from_address:
        return err("Enter the sender email address.")

    stored = db.session.get(SmtpConfiguration, g.user.tenant_id)
    if not stored:
        stored = SmtpConfiguration(tenant_id=g.user.tenant_id, from_address=from_address, host=host)
        db.session.add(stored)
    stored.host = host[:255]
    stored.port = port
    stored.username = (d.get("username") or "").strip()[:255] or None
    stored.from_address = from_address[:255]
    stored.security = security
    if d.get("clear_password"):
        stored.password_encrypted = None
    elif d.get("password"):
        stored.password_encrypted = encrypt_smtp_password(d["password"])
    audit("smtp.update", "SMTP configuration updated")
    db.session.commit()
    return jsonify(_smtp_response(current_app.config))


@bp.post("/admin/smtp/test")
@admin_required
def admin_test_smtp():
    email = (body().get("email") or "").strip()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return err("Enter a valid email address for the test message.")
    sent = send_email(email, "Ackord SMTP test", "Your SMTP settings are working.",
                      tenant_id=g.user.tenant_id)
    if not sent:
        return err("The test email could not be sent. Check the SMTP settings and server logs.", 502)
    return jsonify({"ok": True})


@bp.get("/admin/users")
@admin_required
def admin_users():
    rows = User.query.filter_by(tenant_id=g.user.tenant_id).order_by(User.name).all()
    invites = Invite.query.filter_by(tenant_id=g.user.tenant_id, accepted_at=None).order_by(Invite.id.desc()).all()
    base = current_app.config["PUBLIC_WEB_URL"]
    return jsonify({"users": [u.to_dict() for u in rows],
                    "invites": [{"id": i.id, "email": i.email, "role": i.role,
                                 "link": f"{base}/invite/{i.token}", "expires_at": iso(i.expires_at)} for i in invites]})


@bp.post("/admin/users")
@admin_required
def admin_add_user():
    """Create an account directly with a temporary password (no invite link or email needed)."""
    import random
    import re as _re
    from .common import AVATAR_COLORS
    from .routes_auth import add_to_default_team
    d = body()
    name = (d.get("name") or "").strip()
    email = (d.get("email") or "").strip().lower()
    role = d.get("role") if d.get("role") in ("admin", "member", "guest") else "member"
    if not name:
        return err("Please enter the person's name.")
    if not _re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return err("Please enter a valid email address.")
    if User.query.filter_by(email=email).first():
        return err("Someone with this email already has an account.")
    temp = secrets.token_urlsafe(8)
    u = User(tenant_id=g.user.tenant_id, email=email, name=name[:120], password_hash=hash_password(temp),
             role=role, title=(d.get("title") or "").strip()[:120] or None, avatar_color=random.choice(AVATAR_COLORS))
    db.session.add(u)
    db.session.flush()
    if role != "guest":
        add_to_default_team(u)
    Invite.query.filter_by(tenant_id=g.user.tenant_id, email=email, accepted_at=None).delete()
    audit("user.add", email)
    db.session.commit()
    t = db.session.get(Tenant, g.user.tenant_id)
    send_email(email, f"Your Ackord account at {t.name}",
               f"Hi {name},\n\n{g.user.name} created an Ackord account for you.\n\nSign in at: {current_app.config['PUBLIC_WEB_URL']}\n"
               f"Email: {email}\nTemporary password: {temp}\n\nPlease change your password in Settings after signing in.\n\n— Ackord by AcknowledgerFirst",
               tenant_id=g.user.tenant_id)
    emit_users([x.id for x in User.query.filter_by(tenant_id=t.id)], "presence", {"user_id": u.id, "presence": "offline"})
    return jsonify({"user": u.to_dict(), "temp_password": temp})


@bp.post("/admin/invites")
@admin_required
def admin_invite():
    d = body()
    emails = d.get("emails") or ([d["email"]] if d.get("email") else [])
    role = d.get("role") if d.get("role") in ("admin", "member", "guest") else "member"
    t = db.session.get(Tenant, g.user.tenant_id)
    base = current_app.config["PUBLIC_WEB_URL"]
    out, skipped = [], []
    for e in emails:
        e = (e or "").strip().lower()
        if not e or "@" not in e:
            continue
        if User.query.filter_by(email=e).first():
            skipped.append(e)
            continue
        inv = Invite(tenant_id=t.id, email=e, role=role, token=secrets.token_urlsafe(24),
                     created_by=g.user.id, expires_at=datetime.utcnow() + timedelta(days=14))
        db.session.add(inv)
        link = f"{base}/invite/{inv.token}"
        sent = send_email(e, f"{g.user.name} invited you to {t.name} on Ackord",
                          f"Hi,\n\n{g.user.name} invited you to join {t.name} on Ackord.\n\n"
                          f"Accept your invite: {link}\n\nThis link expires in 14 days.\n\n— Ackord by AcknowledgerFirst",
                          tenant_id=t.id)
        out.append({"email": e, "link": link, "emailed": sent})
    audit("user.invite", ", ".join(x["email"] for x in out))
    db.session.commit()
    return jsonify({"invites": out, "skipped": skipped})


@bp.delete("/admin/invites/<int:iid>")
@admin_required
def admin_revoke_invite(iid):
    inv = db.session.get(Invite, iid)
    if inv and inv.tenant_id == g.user.tenant_id:
        db.session.delete(inv)
        db.session.commit()
    return jsonify({"ok": True})


@bp.patch("/admin/users/<int:uid>")
@admin_required
def admin_update_user(uid):
    u = db.session.get(User, uid)
    if not u or u.tenant_id != g.user.tenant_id:
        return err("User not found.", 404)
    d = body()
    if d.get("role") in ("admin", "member", "guest"):
        if u.id == g.user.id and d["role"] != "admin":
            return err("You can't remove your own admin role.")
        u.role = d["role"]
    if "is_active" in d:
        if u.id == g.user.id:
            return err("You can't deactivate yourself.")
        u.is_active = bool(d["is_active"])
        if not u.is_active:
            u.online = False
    temp = None
    if d.get("reset_password"):
        temp = secrets.token_urlsafe(8)
        u.password_hash = hash_password(temp)
    if d.get("name"):
        u.name = d["name"].strip()[:120]
    if "title" in d:
        u.title = (d["title"] or "")[:120] or None
    audit("user.update", u.email)
    db.session.commit()
    out = u.to_dict()
    if temp:
        out["temp_password"] = temp
    return jsonify(out)


@bp.get("/admin/teams")
@admin_required
def admin_teams():
    rows = Team.query.filter_by(tenant_id=g.user.tenant_id).order_by(Team.name).all()
    out = []
    for t in rows:
        owners = [db.session.get(User, m.user_id).name for m in TeamMember.query.filter_by(team_id=t.id, role="owner")]
        out.append({"id": t.id, "name": t.name, "visibility": t.visibility, "archived": t.archived,
                    "members": TeamMember.query.filter_by(team_id=t.id).count(), "owners": owners,
                    "channels": Channel.query.filter_by(team_id=t.id, archived=False).count()})
    return jsonify(out)


@bp.patch("/admin/teams/<int:tid>")
@admin_required
def admin_team_update(tid):
    t = db.session.get(Team, tid)
    if not t or t.tenant_id != g.user.tenant_id:
        return err("Team not found.", 404)
    if "archived" in body():
        t.archived = bool(body()["archived"])
    audit("team.archive" if t.archived else "team.restore", t.name)
    db.session.commit()
    emit_users([m.user_id for m in TeamMember.query.filter_by(team_id=t.id)], "teams:changed", {})
    return jsonify({"ok": True})


@bp.get("/admin/audit")
@admin_required
def admin_audit():
    rows = AuditLog.query.filter_by(tenant_id=g.user.tenant_id).order_by(AuditLog.id.desc()).limit(300).all()
    names = {}
    out = []
    for r in rows:
        if r.actor_id not in names:
            a = db.session.get(User, r.actor_id) if r.actor_id else None
            names[r.actor_id] = a.name if a else "System"
        out.append({"id": r.id, "actor": names[r.actor_id], "action": r.action, "target": r.target,
                    "ip": r.ip, "created_at": iso(r.created_at)})
    return jsonify(out)
