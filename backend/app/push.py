"""Mobile push via the Expo push service (works for Android FCM + iOS APNs)."""
import json
import threading
import urllib.request

from flask import current_app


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


def send_email(to, subject, text):
    """Best-effort SMTP email. Returns True if sent."""
    cfg = current_app.config
    if not cfg.get("SMTP_HOST"):
        return False
    import smtplib
    from email.message import EmailMessage
    msg = EmailMessage()
    msg["From"] = cfg["SMTP_FROM"]
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)
    try:
        with smtplib.SMTP(cfg["SMTP_HOST"], cfg["SMTP_PORT"], timeout=10) as s:
            s.starttls()
            if cfg.get("SMTP_USER"):
                s.login(cfg["SMTP_USER"], cfg["SMTP_PASSWORD"])
            s.send_message(msg)
        return True
    except Exception:
        return False
