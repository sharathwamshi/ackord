import os

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from sqlalchemy import event
from werkzeug.middleware.proxy_fix import ProxyFix

from .config import Config
from .extensions import db, socketio


def create_app(config_object=Config):
    web_dist = os.getenv("WEB_DIST", os.path.join(os.path.dirname(__file__), "..", "..", "web", "dist"))
    app = Flask(__name__, static_folder=None)
    app.config.from_object(config_object)
    # behind nginx: trust X-Forwarded-For / -Proto / -Host from the one proxy in front
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
    app.config["MAX_CONTENT_LENGTH"] = app.config["MAX_UPLOAD_MB"] * 1024 * 1024 + 1024 * 1024
    os.makedirs(app.config["UPLOAD_DIR"], exist_ok=True)

    origins = app.config["CORS_ORIGINS"]
    CORS(app, resources={r"/api/*": {"origins": origins.split(",") if origins != "*" else "*"}})
    db.init_app(app)
    if app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite"):
        with app.app_context():
            @event.listens_for(db.engine, "connect")
            def _set_sqlite_pragma(dbapi_connection, _connection_record):
                cursor = dbapi_connection.cursor()
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.execute("PRAGMA busy_timeout=30000")
                cursor.execute("PRAGMA synchronous=NORMAL")
                cursor.close()
    socketio.init_app(app, cors_allowed_origins="*" if origins == "*" else origins.split(","),
                      message_queue=app.config["REDIS_URL"] or None, async_mode="threading",
                      ping_interval=20, ping_timeout=30)

    from . import routes_auth, routes_chat, routes_meetings, routes_misc, routes_teams, sockets  # noqa: F401
    for mod in (routes_auth, routes_teams, routes_chat, routes_meetings, routes_misc):
        app.register_blueprint(mod.bp)

    @app.teardown_appcontext
    def _cleanup(exc=None):
        if exc:
            db.session.rollback()

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "app": app.config["APP_NAME"]})

    @app.errorhandler(413)
    def too_big(_e):
        return jsonify({"error": f"Files must be under {app.config['MAX_UPLOAD_MB']} MB."}), 413

    # Serve the built web app (single-server deploys). Nginx can do this instead.
    @app.get("/")
    @app.get("/<path:path>")
    def spa(path=""):
        if path.startswith("api/"):
            return jsonify({"error": "Not found"}), 404
        full = os.path.join(web_dist, path)
        if path and os.path.isfile(full):
            return send_from_directory(web_dist, path)
        if os.path.isfile(os.path.join(web_dist, "index.html")):
            return send_from_directory(web_dist, "index.html")
        return jsonify({"app": "Ackord API", "web": "not built"}), 200

    with app.app_context():
        db.create_all()  # additive only: creates missing tables, never drops data
    return app
