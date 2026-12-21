from flask import Blueprint, g, jsonify

from .common import (audit, auth_required, body, can_access_channel, can_manage_team,
                     can_see_team, emit_users, err, notify, team_member, user_brief)
from .extensions import db
from .models import (Attachment, Channel, ChannelMember, ChannelRead, Meeting, MeetingAttendee,
                     Message, Notification, Reaction, SavedMessage, Team, TeamMember, Tenant, User, iso)

bp = Blueprint("teams", __name__, url_prefix="/api")

TEAM_COLORS = ["#4F46E5", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#EC4899", "#14B8A6"]


def channel_dict(ch, me):
    read = ChannelRead.query.filter_by(channel_id=ch.id, user_id=me.id).first()
    q = Message.query.filter(Message.channel_id == ch.id, Message.sender_id != me.id)
    if read:
        q = q.filter(Message.created_at > read.last_read_at)
    unread = q.count()
    return {"id": ch.id, "team_id": ch.team_id, "name": ch.name, "description": ch.description,
            "is_private": ch.is_private, "is_general": ch.is_general, "unread": unread,
            "muted": bool(read and read.muted)}


def team_dict(t, me, full=True):
    tm = team_member(t.id, me.id)
    d = {"id": t.id, "name": t.name, "description": t.description, "visibility": t.visibility,
         "color": t.color, "my_role": tm.role if tm else None, "is_member": tm is not None,
         "member_count": TeamMember.query.filter_by(team_id=t.id).count(),
         "archived": t.archived}
    if full and tm:
        chans = Channel.query.filter_by(team_id=t.id, archived=False).order_by(
            Channel.is_general.desc(), Channel.name).all()
        d["channels"] = [channel_dict(c, me) for c in chans if can_access_channel(me, c)]
    return d


@bp.get("/teams")
@auth_required
def my_teams():
    ids = [m.team_id for m in TeamMember.query.filter_by(user_id=g.user.id).all()]
    teams = Team.query.filter(Team.id.in_(ids), Team.archived.is_(False)).order_by(Team.name).all() if ids else []
    return jsonify([team_dict(t, g.user) for t in teams])


@bp.get("/teams/discover")
@auth_required
def discover():
    teams = Team.query.filter_by(tenant_id=g.user.tenant_id, visibility="public", archived=False).all()
    return jsonify([team_dict(t, g.user, full=False) for t in teams if not team_member(t.id, g.user.id)])


@bp.post("/teams")
@auth_required
def create_team():
    u, d = g.user, body()
    t = db.session.get(Tenant, u.tenant_id)
    if u.role == "guest" or (u.role != "admin" and not t.members_can_create_teams):
        return err("Your organisation only lets admins create teams.", 403)
    name = (d.get("name") or "").strip()
    if not name:
        return err("Please give the team a name.")
    team = Team(tenant_id=u.tenant_id, name=name[:120], description=(d.get("description") or "")[:500],
                visibility="private" if d.get("visibility") == "private" else "public",
                color=TEAM_COLORS[Team.query.filter_by(tenant_id=u.tenant_id).count() % len(TEAM_COLORS)],
                created_by=u.id)
    db.session.add(team)
    db.session.flush()
    db.session.add(TeamMember(team_id=team.id, user_id=u.id, role="owner"))
    db.session.add(Channel(team_id=team.id, name="General", is_general=True, created_by=u.id))
    for uid in d.get("member_ids") or []:
        m = db.session.get(User, int(uid))
        if m and m.tenant_id == u.tenant_id and m.id != u.id:
            db.session.add(TeamMember(team_id=team.id, user_id=m.id))
            notify(m.id, "team", f"{u.name} added you to {team.name}", link=f"team:{team.id}", actor_id=u.id)
    audit("team.create", team.name)
    db.session.commit()
    emit_users([m.user_id for m in TeamMember.query.filter_by(team_id=team.id)], "teams:changed", {})
    return jsonify(team_dict(team, u))


@bp.get("/teams/<int:tid>")
@auth_required
def get_team(tid):
    t = db.session.get(Team, tid)
    if not can_see_team(g.user, t):
        return err("Team not found.", 404)
    d = team_dict(t, g.user)
    members = TeamMember.query.filter_by(team_id=t.id).all()
    d["members"] = [dict(user_brief(m.user_id), team_role=m.role) for m in members]
    return jsonify(d)


@bp.get("/teams/<int:tid>/members/<int:uid>")
@auth_required
def get_team_member(tid, uid):
    t = db.session.get(Team, tid)
    if not t or t.tenant_id != g.user.tenant_id:
        return err("Team member not found.", 404)
    requester_membership = team_member(tid, g.user.id)
    membership = team_member(tid, uid)
    if not requester_membership or not membership:
        return err("Team member not found.", 404)
    member = db.session.get(User, uid)
    if not member:
        return err("Team member not found.", 404)
    return jsonify({
        "id": member.id,
        "name": member.name,
        "email": member.email,
        "title": member.title,
        "phone": member.phone,
        "avatar_color": member.avatar_color,
        "presence": member.presence(),
        "team_role": membership.role,
    })


@bp.patch("/teams/<int:tid>")
@auth_required
def update_team(tid):
    t = db.session.get(Team, tid)
    if not t or t.tenant_id != g.user.tenant_id or not can_manage_team(g.user, t):
        return err("Only team owners can change this team.", 403)
    d = body()
    if d.get("name"):
        t.name = d["name"].strip()[:120]
    if "description" in d:
        t.description = (d["description"] or "")[:500]
    if d.get("visibility") in ("public", "private"):
        t.visibility = d["visibility"]
    if "archived" in d:
        t.archived = bool(d["archived"])
    audit("team.update", t.name)
    db.session.commit()
    emit_users([m.user_id for m in TeamMember.query.filter_by(team_id=t.id)], "teams:changed", {})
    return jsonify(team_dict(t, g.user))


@bp.delete("/teams/<int:tid>")
@auth_required
def delete_team(tid):
    t = db.session.get(Team, tid)
    if not t or t.tenant_id != g.user.tenant_id:
        return err("Team not found.", 404)
    if not can_manage_team(g.user, t):
        return err("Only team owners or admins can delete this team.", 403)

    member_ids = [m.user_id for m in TeamMember.query.filter_by(team_id=t.id)]
    channel_ids = [c.id for c in Channel.query.filter_by(team_id=t.id)]
    message_ids = [m.id for m in Message.query.filter(Message.channel_id.in_(channel_ids)).all()] if channel_ids else []

    if channel_ids:
        meetings = Meeting.query.filter(Meeting.channel_id.in_(channel_ids)).all()
        meeting_ids = [m.id for m in meetings]
        if meeting_ids:
            MeetingAttendee.query.filter(MeetingAttendee.meeting_id.in_(meeting_ids)).delete(synchronize_session=False)
            Meeting.query.filter(Meeting.id.in_(meeting_ids)).delete(synchronize_session=False)

        if message_ids:
            Reaction.query.filter(Reaction.message_id.in_(message_ids)).delete(synchronize_session=False)
            SavedMessage.query.filter(SavedMessage.message_id.in_(message_ids)).delete(synchronize_session=False)
            Attachment.query.filter(Attachment.message_id.in_(message_ids)).delete(synchronize_session=False)
            # Thread replies point at their parent message (messages.parent_id FK). MySQL checks
            # foreign keys row by row, so unlink replies first or the bulk delete fails on any thread.
            Message.query.filter(Message.id.in_(message_ids)).update({"parent_id": None}, synchronize_session=False)
            Message.query.filter(Message.id.in_(message_ids)).delete(synchronize_session=False)

        Attachment.query.filter(Attachment.channel_id.in_(channel_ids)).delete(synchronize_session=False)
        ChannelMember.query.filter(ChannelMember.channel_id.in_(channel_ids)).delete(synchronize_session=False)
        ChannelRead.query.filter(ChannelRead.channel_id.in_(channel_ids)).delete(synchronize_session=False)
        Channel.query.filter(Channel.id.in_(channel_ids)).delete(synchronize_session=False)

    TeamMember.query.filter_by(team_id=t.id).delete(synchronize_session=False)
    Notification.query.filter(Notification.link.like(f"team:{t.id}%")).delete(synchronize_session=False)
    name = t.name
    db.session.delete(t)
    audit("team.delete", name)  # before commit, otherwise the audit entry is never saved
    db.session.commit()
    emit_users(member_ids, "teams:changed", {})
    return jsonify({"ok": True})


@bp.post("/teams/<int:tid>/join")
@auth_required
def join_team(tid):
    t = db.session.get(Team, tid)
    if not can_see_team(g.user, t) or t.visibility != "public":
        return err("This team is private. Ask an owner to add you.", 403)
    if not team_member(t.id, g.user.id):
        db.session.add(TeamMember(team_id=t.id, user_id=g.user.id))
        db.session.commit()
    return jsonify(team_dict(t, g.user))


@bp.post("/teams/<int:tid>/leave")
@auth_required
def leave_team(tid):
    tm = team_member(tid, g.user.id)
    if tm:
        owners = TeamMember.query.filter_by(team_id=tid, role="owner").count()
        if tm.role == "owner" and owners <= 1 and TeamMember.query.filter_by(team_id=tid).count() > 1:
            return err("Make someone else an owner before you leave.")
        db.session.delete(tm)
        db.session.commit()
    return jsonify({"ok": True})


@bp.post("/teams/<int:tid>/members")
@auth_required
def add_members(tid):
    t = db.session.get(Team, tid)
    if not t or t.tenant_id != g.user.tenant_id or not can_manage_team(g.user, t):
        return err("Only team owners can add members.", 403)
    added = []
    for uid in body().get("user_ids") or []:
        m = db.session.get(User, int(uid))
        if m and m.tenant_id == t.tenant_id and not team_member(t.id, m.id):
            db.session.add(TeamMember(team_id=t.id, user_id=m.id))
            notify(m.id, "team", f"{g.user.name} added you to {t.name}", link=f"team:{t.id}", actor_id=g.user.id)
            added.append(m.id)
    db.session.commit()
    emit_users(added, "teams:changed", {})
    return jsonify({"added": added})


@bp.patch("/teams/<int:tid>/members/<int:uid>")
@auth_required
def set_member_role(tid, uid):
    t = db.session.get(Team, tid)
    if not t or not can_manage_team(g.user, t):
        return err("Only team owners can change roles.", 403)
    tm = team_member(tid, uid)
    if not tm:
        return err("Not a member.", 404)
    tm.role = "owner" if body().get("role") == "owner" else "member"
    db.session.commit()
    return jsonify({"ok": True})


@bp.delete("/teams/<int:tid>/members/<int:uid>")
@auth_required
def remove_member(tid, uid):
    t = db.session.get(Team, tid)
    if not t or not can_manage_team(g.user, t):
        return err("Only team owners can remove members.", 403)
    tm = team_member(tid, uid)
    if tm:
        db.session.delete(tm)
        db.session.commit()
        emit_users([uid], "teams:changed", {})
    return jsonify({"ok": True})


# ---------- channels ----------
@bp.post("/teams/<int:tid>/channels")
@auth_required
def create_channel(tid):
    t = db.session.get(Team, tid)
    if not t or not team_member(tid, g.user.id) or g.user.role == "guest":
        return err("You can't add channels to this team.", 403)
    d = body()
    name = (d.get("name") or "").strip()
    if not name:
        return err("Please give the channel a name.")
    if Channel.query.filter_by(team_id=tid, name=name, archived=False).first():
        return err("A channel with this name already exists.")
    ch = Channel(team_id=tid, name=name[:80], description=(d.get("description") or "")[:500],
                 is_private=bool(d.get("is_private")), created_by=g.user.id)
    db.session.add(ch)
    db.session.flush()
    if ch.is_private:
        ids = set([g.user.id] + [int(x) for x in d.get("member_ids") or []])
        for uid in ids:
            if team_member(tid, uid):
                db.session.add(ChannelMember(channel_id=ch.id, user_id=uid))
    db.session.commit()
    emit_users([m.user_id for m in TeamMember.query.filter_by(team_id=tid)], "teams:changed", {})
    return jsonify(channel_dict(ch, g.user))


@bp.get("/channels/<int:cid>")
@auth_required
def get_channel(cid):
    ch = db.session.get(Channel, cid)
    if not can_access_channel(g.user, ch):
        return err("Channel not found.", 404)
    d = channel_dict(ch, g.user)
    t = db.session.get(Team, ch.team_id)
    d["team"] = {"id": t.id, "name": t.name, "color": t.color}
    d["can_manage"] = can_manage_team(g.user, t)
    if ch.is_private:
        d["members"] = [user_brief(m.user_id) for m in ChannelMember.query.filter_by(channel_id=ch.id)]
    return jsonify(d)


@bp.patch("/channels/<int:cid>")
@auth_required
def update_channel(cid):
    ch = db.session.get(Channel, cid)
    if not can_access_channel(g.user, ch):
        return err("Channel not found.", 404)
    d = body()
    if "muted" in d:
        r = ChannelRead.query.filter_by(channel_id=cid, user_id=g.user.id).first()
        if not r:
            r = ChannelRead(channel_id=cid, user_id=g.user.id)
            db.session.add(r)
        r.muted = bool(d["muted"])
    t = db.session.get(Team, ch.team_id)
    if any(k in d for k in ("name", "description", "archived")):
        if not can_manage_team(g.user, t) and ch.created_by != g.user.id:
            return err("Only team owners can edit channels.", 403)
        if d.get("name") and not ch.is_general:
            ch.name = d["name"].strip()[:80]
        if "description" in d:
            ch.description = (d["description"] or "")[:500]
        if d.get("archived") and not ch.is_general:
            ch.archived = True
    db.session.commit()
    emit_users([m.user_id for m in TeamMember.query.filter_by(team_id=ch.team_id)], "teams:changed", {})
    return jsonify(channel_dict(ch, g.user))


@bp.post("/channels/<int:cid>/members")
@auth_required
def add_channel_members(cid):
    ch = db.session.get(Channel, cid)
    if not can_access_channel(g.user, ch) or not ch.is_private:
        return err("Not allowed.", 403)
    for uid in body().get("user_ids") or []:
        uid = int(uid)
        if team_member(ch.team_id, uid) and not ChannelMember.query.filter_by(channel_id=cid, user_id=uid).first():
            db.session.add(ChannelMember(channel_id=cid, user_id=uid))
    db.session.commit()
    emit_users([m.user_id for m in ChannelMember.query.filter_by(channel_id=cid)], "teams:changed", {})
    return jsonify({"ok": True})


# ---------- people ----------
@bp.get("/people")
@auth_required
def people():
    users = User.query.filter_by(tenant_id=g.user.tenant_id, is_active=True).order_by(User.name).all()
    return jsonify([u.to_public() for u in users])


@bp.get("/people/<int:uid>")
@auth_required
def person(uid):
    u = db.session.get(User, uid)
    if not u or u.tenant_id != g.user.tenant_id:
        return err("Person not found.", 404)
    d = u.to_public()
    d["phone"] = u.phone
    d["last_seen"] = iso(u.last_seen)
    return jsonify(d)
