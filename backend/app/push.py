"""Mobile push via the Expo push service (works for Android FCM + iOS APNs)."""
import json
import base64
import hashlib
import smtplib
import threading
import urllib.request
from email.message import EmailMessage

from cryptography.fernet import InvalidToken
from flask import current_app

from .extensions import db


def encrypt_smtp_password(password):
    from cryptography.fernet import Fernet

    key = base64.urlsafe_b64encode(hashlib.sha256(current_app.config["SECRET_KEY"].encode()).digest())
    return Fernet(key).encrypt(password.encode()).decode()


def _decrypt_smtp_password(password):
    from cryptography.fernet import Fernet

    key = base64.urlsafe_b64encode(hashlib.sha256(current_app.config["SECRET_KEY"].encode()).digest())
    return Fernet(key).decrypt(password.encode()).decode()


def _send(token, title, body, data):
    try:
        req = urllib.request.Request(
            "https://exp.host/--/api/v2/push/send",
            data=json.dumps({"to": token, "title": title, "body": body, "data": data,
                             "sound": "default", "priority": "high"}).encode(),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        urllib.request.urlopen(req, timeout=8)
    except Exception:
        pass


def send_push(token, title, body, data=None):
    if not token or not current_app.config.get("EXPO_PUSH_ENABLED"):
        return
    if not token.startswith("ExponentPushToken"):
        return
    threading.Thread(target=_send, args=(token, title, body or "", data or {}), daemon=True).start()


def send_email(to, subject, text, tenant_id=None):
    """Best-effort SMTP email. Returns True if sent."""
    cfg = current_app.config
    settings = {
        "host": cfg.get("SMTP_HOST"),
        "port": cfg.get("SMTP_PORT", 587),
        "username": cfg.get("SMTP_USER"),
        "password": cfg.get("SMTP_PASSWORD"),
        "from_address": cfg.get("SMTP_FROM"),
        "security": "starttls",
    }
    if tenant_id is not None:
        from .models import SmtpConfiguration

        stored = db.session.get(SmtpConfiguration, tenant_id)
        if stored:
            settings.update({
                "host": stored.host,
                "port": stored.port,
                "username": stored.username,
                "password": "",
                "from_address": stored.from_address,
                "security": stored.security,
            })
            if stored.password_encrypted:
                try:
                    settings["password"] = _decrypt_smtp_password(stored.password_encrypted)
                except InvalidToken:
                    current_app.logger.error("Stored SMTP password could not be decrypted.")
                    return False
    if not settings["host"]:
        return False
    msg = EmailMessage()
    msg["From"] = settings["from_address"]
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)
    try:
        if settings["security"] == "ssl":
            smtp = smtplib.SMTP_SSL(settings["host"], settings["port"], timeout=10)
        else:
            smtp = smtplib.SMTP(settings["host"], settings["port"], timeout=10)
        with smtp as s:
            if settings["security"] == "starttls":
                s.starttls()
            if settings["username"]:
                s.login(settings["username"], settings["password"])
            s.send_message(msg)
        return True
    except Exception as e:
        current_app.logger.warning("SMTP delivery failed: %s", e)
        return False
