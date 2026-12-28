import random
import re
import secrets
import hashlib
from datetime import datetime, timedelta

from flask import Blueprint, g, jsonify, current_app

from .common import (AVATAR_COLORS, auth_required, body, check_password, emit_users, err,
                     hash_password, make_token)
from .extensions import db
from .models import Channel, Invite, PasswordReset, Team, TeamMember, Tenant, User
from .push import send_email

bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _slug(name):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    base, i = s[:60], 1
    while Tenant.query.filter_by(slug=s).first():
        i += 1
        s = f"{base}-{i}"
    return s


def _session(user):
    t = db.session.get(Tenant, user.tenant_id)
    return {"token": make_token(user), "user": user.to_dict(), "tenant": t.to_dict()}


def add_to_default_team(user):
    team = Team.query.filter_by(tenant_id=user.tenant_id, archived=False).order_by(Team.id).first()
    if team and not TeamMember.query.filter_by(team_id=team.id, user_id=user.id).first():
        db.session.add(TeamMember(team_id=team.id, user_id=user.id, role="member"))


@bp.post("/register-org")
def register_org():
    d = body()
    org, name = (d.get("org_name") or "").strip(), (d.get("name") or "").strip()
    email, pw = (d.get("email") or "").strip().lower(), d.get("password") or ""
    if not org or not name:
        return err("Please enter your organisation name and your name.")
    if not EMAIL_RE.match(email):
        return err("Please enter a valid email address.")
    if len(pw) < 8:
        return err("Password must be at least 8 characters.")
    if User.query.filter_by(email=email).first():
        return err("An account with this email already exists. Please sign in.")
    t = Tenant(name=org, slug=_slug(org))
    db.session.add(t)
    db.session.flush()
    u = User(tenant_id=t.id, email=email, name=name, password_hash=hash_password(pw),
             role="admin", avatar_color=random.choice(AVATAR_COLORS))
    db.session.add(u)
    db.session.flush()
    team = Team(tenant_id=t.id, name=org, description=f"Everyone at {org}", created_by=u.id)
    db.session.add(team)
    db.session.flush()
    db.session.add(TeamMember(team_id=team.id, user_id=u.id, role="owner"))
    db.session.add(Channel(team_id=team.id, name="General", is_general=True, created_by=u.id))
    db.session.commit()
    return jsonify(_session(u))


@bp.post("/login")
def login():
    d = body()
    email = (d.get("email") or "").strip().lower()
    u = User.query.filter_by(email=email).first()
    if not u or not check_password(d.get("password") or "", u.password_hash):
        return err("Email or password is incorrect.", 401)
    if not u.is_active:
        return err("Your account has been deactivated. Please contact your admin.", 403)
    return jsonify(_session(u))


@bp.post("/forgot-password")
def forgot_password():
    email = (body().get("email") or "").strip().lower()
    user = User.query.filter_by(email=email).first()
    if user and user.is_active:
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        PasswordReset.query.filter_by(user_id=user.id, used_at=None).delete()
        reset = PasswordReset(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=datetime.utcnow() + timedelta(hours=1),
        )
        db.session.add(reset)
        db.session.commit()
        public_url = current_app.config["PUBLIC_WEB_URL"].rstrip("/")
        send_email(
            email,
            "Reset your Ackord password",
            f"Reset your Ackord password using this link:\n\n"
            f"{public_url}/reset-password/{token}\n\nThis link expires in 1 hour.",
            tenant_id=user.tenant_id,
        )
    return jsonify({"ok": True, "message": "If that email is registered, a password reset link has been sent."})


@bp.post("/reset-password")
def reset_password():
    d = body()
    token = d.get("token") or ""
    password = d.get("password") or ""
    if len(password) < 8:
        return err("Password must be at least 8 characters.")
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    reset = PasswordReset.query.filter_by(token_hash=token_hash, used_at=None).first()
    if not reset or reset.expires_at < datetime.utcnow():
        return err("This password reset link is invalid or has expired.", 400)
    user = db.session.get(User, reset.user_id)
    if not user or not user.is_active:
        return err("This account cannot reset its password.", 400)
    user.password_hash = hash_password(password)
    reset.used_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"ok": True, "message": "Your password has been reset. You can now sign in."})


@bp.get("/invite/<token>")
def invite_info(token):
    inv = Invite.query.filter_by(token=token).first()
    if not inv or inv.accepted_at or (inv.expires_at and inv.expires_at < datetime.utcnow()):
        return err("This invite link is invalid or has expired.", 404)
    t = db.session.get(Tenant, inv.tenant_id)
    return jsonify({"email": inv.email, "org": t.name, "role": inv.role})


@bp.post("/accept-invite")
def accept_invite():
    d = body()
    inv = Invite.query.filter_by(token=d.get("token") or "").first()
    if not inv or inv.accepted_at or (inv.expires_at and inv.expires_at < datetime.utcnow()):
        return err("This invite link is invalid or has expired.", 404)
    name, pw = (d.get("name") or "").strip(), d.get("password") or ""
    if not name:
        return err("Please enter your name.")
    if len(pw) < 8:
        return err("Password must be at least 8 characters.")
    if User.query.filter_by(email=inv.email).first():
        return err("An account with this email already exists. Please sign in.")
    u = User(tenant_id=inv.tenant_id, email=inv.email, name=name, password_hash=hash_password(pw),
             role=inv.role, avatar_color=random.choice(AVATAR_COLORS))
    db.session.add(u)
    db.session.flush()
    inv.accepted_at = datetime.utcnow()
    if u.role != "guest":
        add_to_default_team(u)
    db.session.commit()
    return jsonify(_session(u))


@bp.get("/me")
@auth_required
def me():
    return jsonify(_session(g.user))


@bp.patch("/me")
@auth_required
def update_me():
    d, u = body(), g.user
    if "name" in d and d["name"].strip():
        u.name = d["name"].strip()[:120]
    for f in ("title", "phone", "status_message"):
        if f in d:
            setattr(u, f, (d[f] or "").strip()[:200] or None)
    if d.get("status") in ("available", "busy", "dnd", "brb", "away"):
        u.status = d["status"]
    if d.get("avatar_color"):
        u.avatar_color = d["avatar_color"][:16]
    db.session.commit()
    others = [x.id for x in User.query.filter_by(tenant_id=u.tenant_id).all()]
    emit_users(others, "presence", {"user_id": u.id, "presence": u.presence(),
                                    "status_message": u.status_message})
    return jsonify(u.to_dict())


@bp.post("/change-password")
@auth_required
def change_password():
    d = body()
    if not check_password(d.get("current") or "", g.user.password_hash):
        return err("Current password is incorrect.")
    if len(d.get("new") or "") < 8:
        return err("New password must be at least 8 characters.")
    g.user.password_hash = hash_password(d["new"])
    db.session.commit()
    return jsonify({"ok": True})


@bp.post("/push-token")
@auth_required
def push_token():
    g.user.push_token = (body().get("token") or "")[:255] or None
    db.session.commit()
    return jsonify({"ok": True})
