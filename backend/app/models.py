from datetime import datetime
from .extensions import db


def now():
    return datetime.utcnow()


def iso(dt):
    return dt.isoformat() + "Z" if dt else None


class Tenant(db.Model):
    __tablename__ = "tenants"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    slug = db.Column(db.String(80), unique=True, nullable=False)
    brand_color = db.Column(db.String(16), default="#4F46E5")
    logo_url = db.Column(db.String(500))
    allow_guests = db.Column(db.Boolean, default=True)
    members_can_create_teams = db.Column(db.Boolean, default=True)
    allow_message_delete = db.Column(db.Boolean, default=True)
    allow_recording = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=now)

    def to_dict(self):
        return {
            "id": self.id, "name": self.name, "slug": self.slug,
            "brand_color": self.brand_color, "logo_url": self.logo_url,
            "allow_guests": self.allow_guests,
            "members_can_create_teams": self.members_can_create_teams,
            "allow_message_delete": self.allow_message_delete,
            "allow_recording": self.allow_recording,
        }


class SmtpConfiguration(db.Model):
    __tablename__ = "smtp_configurations"
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), primary_key=True)
    host = db.Column(db.String(255), nullable=False)
    port = db.Column(db.Integer, nullable=False, default=587)
    username = db.Column(db.String(255))
    password_encrypted = db.Column(db.Text)
    from_address = db.Column(db.String(255), nullable=False)
    security = db.Column(db.String(12), nullable=False, default="starttls")
    created_at = db.Column(db.DateTime, default=now)
    updated_at = db.Column(db.DateTime, default=now, onupdate=now)


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    email = db.Column(db.String(190), unique=True, nullable=False)
    name = db.Column(db.String(120), nullable=False)
    password_hash = db.Column(db.String(200), nullable=False)
    role = db.Column(db.String(20), default="member")  # admin | member | guest
    title = db.Column(db.String(120))
    phone = db.Column(db.String(40))
    avatar_color = db.Column(db.String(16), default="#6366F1")
    status = db.Column(db.String(20), default="available")  # available busy dnd brb away offline
    status_message = db.Column(db.String(200))
    is_active = db.Column(db.Boolean, default=True)
    online = db.Column(db.Boolean, default=False)
    last_seen = db.Column(db.DateTime)
    push_token = db.Column(db.String(255))
    created_at = db.Column(db.DateTime, default=now)

    def presence(self):
        if not self.online:
            return "offline"
        return self.status or "available"

    def to_public(self):
        return {
            "id": self.id, "name": self.name, "email": self.email, "title": self.title,
            "avatar_color": self.avatar_color, "presence": self.presence(),
            "status_message": self.status_message, "role": self.role,
        }

    def to_dict(self):
        d = self.to_public()
        d.update({"status": self.status, "phone": self.phone, "is_active": self.is_active,
                  "tenant_id": self.tenant_id, "created_at": iso(self.created_at),
                  "last_seen": iso(self.last_seen)})
        return d


class Invite(db.Model):
    __tablename__ = "invites"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    email = db.Column(db.String(190), nullable=False)
    role = db.Column(db.String(20), default="member")
    token = db.Column(db.String(64), unique=True, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    expires_at = db.Column(db.DateTime)
    accepted_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=now)


class PasswordReset(db.Model):
    __tablename__ = "password_resets"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    token_hash = db.Column(db.String(64), unique=True, nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    used_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=now)


class Team(db.Model):
    __tablename__ = "teams"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.String(500))
    visibility = db.Column(db.String(10), default="public")  # public | private
    color = db.Column(db.String(16), default="#4F46E5")
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    archived = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=now)


class TeamMember(db.Model):
    __tablename__ = "team_members"
    id = db.Column(db.Integer, primary_key=True)
    team_id = db.Column(db.Integer, db.ForeignKey("teams.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    role = db.Column(db.String(10), default="member")  # owner | member
    created_at = db.Column(db.DateTime, default=now)
    __table_args__ = (db.UniqueConstraint("team_id", "user_id", name="uq_team_user"),)


class Channel(db.Model):
    __tablename__ = "channels"
    id = db.Column(db.Integer, primary_key=True)
    team_id = db.Column(db.Integer, db.ForeignKey("teams.id"), nullable=False, index=True)
    name = db.Column(db.String(80), nullable=False)
    description = db.Column(db.String(500))
    is_private = db.Column(db.Boolean, default=False)
    is_general = db.Column(db.Boolean, default=False)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    archived = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=now)


class ChannelMember(db.Model):
    __tablename__ = "channel_members"
    id = db.Column(db.Integer, primary_key=True)
    channel_id = db.Column(db.Integer, db.ForeignKey("channels.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    __table_args__ = (db.UniqueConstraint("channel_id", "user_id", name="uq_channel_user"),)


class ChannelRead(db.Model):
    __tablename__ = "channel_reads"
    id = db.Column(db.Integer, primary_key=True)
    channel_id = db.Column(db.Integer, db.ForeignKey("channels.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    last_read_at = db.Column(db.DateTime, default=now)
    muted = db.Column(db.Boolean, default=False)
    __table_args__ = (db.UniqueConstraint("channel_id", "user_id", name="uq_channel_read"),)


class Conversation(db.Model):
    __tablename__ = "conversations"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    kind = db.Column(db.String(10), default="dm")  # dm | group | meeting
    title = db.Column(db.String(150))
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    last_message_at = db.Column(db.DateTime, default=now, index=True)
    created_at = db.Column(db.DateTime, default=now)


class ConversationMember(db.Model):
    __tablename__ = "conversation_members"
    id = db.Column(db.Integer, primary_key=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    last_read_at = db.Column(db.DateTime, default=now)
    muted = db.Column(db.Boolean, default=False)
    pinned = db.Column(db.Boolean, default=False)
    hidden = db.Column(db.Boolean, default=False)
    __table_args__ = (db.UniqueConstraint("conversation_id", "user_id", name="uq_conv_user"),)


class Message(db.Model):
    __tablename__ = "messages"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    channel_id = db.Column(db.Integer, db.ForeignKey("channels.id"), index=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), index=True)
    parent_id = db.Column(db.Integer, db.ForeignKey("messages.id"), index=True)
    sender_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    kind = db.Column(db.String(10), default="text")  # text | system | call
    subject = db.Column(db.String(200))
    body = db.Column(db.Text)
    important = db.Column(db.Boolean, default=False)
    pinned = db.Column(db.Boolean, default=False)
    edited_at = db.Column(db.DateTime)
    deleted_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=now, index=True)


class MessageDelivery(db.Model):
    __tablename__ = "message_deliveries"
    id = db.Column(db.Integer, primary_key=True)
    message_id = db.Column(db.Integer, db.ForeignKey("messages.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=now)
    __table_args__ = (db.UniqueConstraint("message_id", "user_id", name="uq_message_delivery"),)


class Reaction(db.Model):
    __tablename__ = "message_reactions"
    id = db.Column(db.Integer, primary_key=True)
    message_id = db.Column(db.Integer, db.ForeignKey("messages.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    emoji = db.Column(db.String(16), nullable=False)
    __table_args__ = (db.UniqueConstraint("message_id", "user_id", "emoji", name="uq_reaction"),)


class SavedMessage(db.Model):
    __tablename__ = "saved_messages"
    id = db.Column(db.Integer, primary_key=True)
    message_id = db.Column(db.Integer, db.ForeignKey("messages.id"), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=now)
    __table_args__ = (db.UniqueConstraint("message_id", "user_id", name="uq_saved"),)


class Attachment(db.Model):
    __tablename__ = "attachments"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    message_id = db.Column(db.Integer, db.ForeignKey("messages.id"), index=True)
    channel_id = db.Column(db.Integer, db.ForeignKey("channels.id"), index=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), index=True)
    uploader_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    filename = db.Column(db.String(255), nullable=False)
    stored_name = db.Column(db.String(255), nullable=False)
    size = db.Column(db.BigInteger, default=0)
    mime = db.Column(db.String(120))
    created_at = db.Column(db.DateTime, default=now)

    def to_dict(self):
        return {"id": self.id, "filename": self.filename, "size": self.size, "mime": self.mime,
                "uploader_id": self.uploader_id, "channel_id": self.channel_id,
                "conversation_id": self.conversation_id, "message_id": self.message_id,
                "created_at": iso(self.created_at)}


class Meeting(db.Model):
    __tablename__ = "meetings"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    start_at = db.Column(db.DateTime, index=True)
    end_at = db.Column(db.DateTime)
    organizer_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    channel_id = db.Column(db.Integer, db.ForeignKey("channels.id"))
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"))
    room_name = db.Column(db.String(80), unique=True, nullable=False)
    join_code = db.Column(db.String(20), unique=True, nullable=False)
    lobby_for_guests = db.Column(db.Boolean, default=True)
    is_instant = db.Column(db.Boolean, default=False)
    is_call = db.Column(db.Boolean, default=False)
    cancelled = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=now)


class MeetingAttendee(db.Model):
    __tablename__ = "meeting_attendees"
    id = db.Column(db.Integer, primary_key=True)
    meeting_id = db.Column(db.Integer, db.ForeignKey("meetings.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), index=True)
    email = db.Column(db.String(190))
    response = db.Column(db.String(12), default="none")  # none accepted tentative declined
    __table_args__ = (db.UniqueConstraint("meeting_id", "user_id", name="uq_meeting_user"),)


class Notification(db.Model):
    __tablename__ = "notifications"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    kind = db.Column(db.String(20))  # mention reply reaction call team meeting
    title = db.Column(db.String(200))
    body = db.Column(db.String(500))
    link = db.Column(db.String(300))  # e.g. channel:12:msg:40 | conv:3 | meeting:5
    read_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=now, index=True)

    def to_dict(self):
        return {"id": self.id, "kind": self.kind, "title": self.title, "body": self.body,
                "link": self.link, "actor_id": self.actor_id, "read": bool(self.read_at),
                "created_at": iso(self.created_at)}


class AuditLog(db.Model):
    __tablename__ = "audit_logs"
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey("tenants.id"), nullable=False, index=True)
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    action = db.Column(db.String(80))
    target = db.Column(db.String(200))
    ip = db.Column(db.String(64))
    created_at = db.Column(db.DateTime, default=now, index=True)
