-- Ackord by AcknowledgerFirst - database schema (MySQL 8 / MariaDB 10.4+)
-- Import with phpMyAdmin (Import tab) or MySQL Workbench (File > Run SQL Script).
-- Safe to re-run: only CREATE ... IF NOT EXISTS. It never drops or changes existing data.

CREATE DATABASE IF NOT EXISTS `ackord` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `ackord`;
SET FOREIGN_KEY_CHECKS=0;

CREATE TABLE IF NOT EXISTS tenants (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	name VARCHAR(120) NOT NULL, 
	slug VARCHAR(80) NOT NULL, 
	brand_color VARCHAR(16), 
	logo_url VARCHAR(500), 
	allow_guests BOOL, 
	members_can_create_teams BOOL, 
	allow_message_delete BOOL, 
	allow_recording BOOL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	UNIQUE (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smtp_configurations (
	tenant_id INTEGER NOT NULL,
	host VARCHAR(255) NOT NULL,
	port INTEGER NOT NULL DEFAULT 587,
	username VARCHAR(255),
	password_encrypted TEXT,
	from_address VARCHAR(255) NOT NULL,
	security VARCHAR(12) NOT NULL DEFAULT 'starttls',
	created_at DATETIME,
	updated_at DATETIME,
	PRIMARY KEY (tenant_id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	email VARCHAR(190) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	password_hash VARCHAR(200) NOT NULL, 
	`role` VARCHAR(20), 
	title VARCHAR(120), 
	phone VARCHAR(40), 
	avatar_color VARCHAR(16), 
	status VARCHAR(20), 
	status_message VARCHAR(200), 
	is_active BOOL, 
	online BOOL, 
	last_seen DATETIME, 
	push_token VARCHAR(255), 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	UNIQUE (email), 
	INDEX ix_users_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	actor_id INTEGER, 
	action VARCHAR(80), 
	target VARCHAR(200), 
	ip VARCHAR(64), 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(actor_id) REFERENCES users (id), 
	INDEX ix_audit_logs_created_at (created_at), 
	INDEX ix_audit_logs_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversations (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	kind VARCHAR(10), 
	title VARCHAR(150), 
	created_by INTEGER, 
	last_message_at DATETIME, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	INDEX ix_conversations_last_message_at (last_message_at), 
	INDEX ix_conversations_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invites (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	email VARCHAR(190) NOT NULL, 
	`role` VARCHAR(20), 
	token VARCHAR(64) NOT NULL, 
	created_by INTEGER, 
	expires_at DATETIME, 
	accepted_at DATETIME, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	UNIQUE (token), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	INDEX ix_invites_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	actor_id INTEGER, 
	kind VARCHAR(20), 
	title VARCHAR(200), 
	body VARCHAR(500), 
	link VARCHAR(300), 
	read_at DATETIME, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	FOREIGN KEY(actor_id) REFERENCES users (id), 
	INDEX ix_notifications_created_at (created_at), 
	INDEX ix_notifications_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teams (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	description VARCHAR(500), 
	visibility VARCHAR(10), 
	color VARCHAR(16), 
	created_by INTEGER, 
	archived BOOL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	INDEX ix_teams_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS channels (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	team_id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	description VARCHAR(500), 
	is_private BOOL, 
	is_general BOOL, 
	created_by INTEGER, 
	archived BOOL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(team_id) REFERENCES teams (id), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	INDEX ix_channels_team_id (team_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversation_members (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	conversation_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	last_read_at DATETIME, 
	muted BOOL, 
	pinned BOOL, 
	hidden BOOL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_conv_user UNIQUE (conversation_id, user_id), 
	FOREIGN KEY(conversation_id) REFERENCES conversations (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_conversation_members_conversation_id (conversation_id), 
	INDEX ix_conversation_members_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_members (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	team_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	`role` VARCHAR(10), 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_team_user UNIQUE (team_id, user_id), 
	FOREIGN KEY(team_id) REFERENCES teams (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_team_members_team_id (team_id), 
	INDEX ix_team_members_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS channel_members (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	channel_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_channel_user UNIQUE (channel_id, user_id), 
	FOREIGN KEY(channel_id) REFERENCES channels (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_channel_members_channel_id (channel_id), 
	INDEX ix_channel_members_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS channel_reads (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	channel_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	last_read_at DATETIME, 
	muted BOOL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_channel_read UNIQUE (channel_id, user_id), 
	FOREIGN KEY(channel_id) REFERENCES channels (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_channel_reads_channel_id (channel_id), 
	INDEX ix_channel_reads_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meetings (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	description TEXT, 
	start_at DATETIME, 
	end_at DATETIME, 
	organizer_id INTEGER, 
	channel_id INTEGER, 
	conversation_id INTEGER, 
	room_name VARCHAR(80) NOT NULL, 
	join_code VARCHAR(20) NOT NULL, 
	lobby_for_guests BOOL, 
	is_instant BOOL, 
	is_call BOOL, 
	cancelled BOOL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(organizer_id) REFERENCES users (id), 
	FOREIGN KEY(channel_id) REFERENCES channels (id), 
	FOREIGN KEY(conversation_id) REFERENCES conversations (id), 
	UNIQUE (room_name), 
	UNIQUE (join_code), 
	INDEX ix_meetings_start_at (start_at), 
	INDEX ix_meetings_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	channel_id INTEGER, 
	conversation_id INTEGER, 
	parent_id INTEGER, 
	sender_id INTEGER, 
	kind VARCHAR(10), 
	subject VARCHAR(200), 
	body TEXT, 
	important BOOL, 
	pinned BOOL, 
	edited_at DATETIME, 
	deleted_at DATETIME, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(channel_id) REFERENCES channels (id), 
	FOREIGN KEY(conversation_id) REFERENCES conversations (id), 
	FOREIGN KEY(parent_id) REFERENCES messages (id), 
	FOREIGN KEY(sender_id) REFERENCES users (id), 
	INDEX ix_messages_channel_id (channel_id), 
	INDEX ix_messages_conversation_id (conversation_id), 
	INDEX ix_messages_created_at (created_at), 
	INDEX ix_messages_parent_id (parent_id), 
	INDEX ix_messages_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attachments (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	tenant_id INTEGER NOT NULL, 
	message_id INTEGER, 
	channel_id INTEGER, 
	conversation_id INTEGER, 
	uploader_id INTEGER, 
	filename VARCHAR(255) NOT NULL, 
	stored_name VARCHAR(255) NOT NULL, 
	size BIGINT, 
	mime VARCHAR(120), 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id), 
	FOREIGN KEY(message_id) REFERENCES messages (id), 
	FOREIGN KEY(channel_id) REFERENCES channels (id), 
	FOREIGN KEY(conversation_id) REFERENCES conversations (id), 
	FOREIGN KEY(uploader_id) REFERENCES users (id), 
	INDEX ix_attachments_channel_id (channel_id), 
	INDEX ix_attachments_conversation_id (conversation_id), 
	INDEX ix_attachments_message_id (message_id), 
	INDEX ix_attachments_tenant_id (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_attendees (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	meeting_id INTEGER NOT NULL, 
	user_id INTEGER, 
	email VARCHAR(190), 
	response VARCHAR(12), 
	PRIMARY KEY (id), 
	CONSTRAINT uq_meeting_user UNIQUE (meeting_id, user_id), 
	FOREIGN KEY(meeting_id) REFERENCES meetings (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_meeting_attendees_meeting_id (meeting_id), 
	INDEX ix_meeting_attendees_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_reactions (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	message_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	emoji VARCHAR(16) NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_reaction UNIQUE (message_id, user_id, emoji), 
	FOREIGN KEY(message_id) REFERENCES messages (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_message_reactions_message_id (message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS saved_messages (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	message_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_saved UNIQUE (message_id, user_id), 
	FOREIGN KEY(message_id) REFERENCES messages (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	INDEX ix_saved_messages_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS=1;