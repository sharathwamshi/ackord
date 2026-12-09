"""Start the Ackord server.

Development:  python run.py
Production:   gunicorn -w 1 --threads 200 -b 0.0.0.0:5000 run:app
"""
import os

from app import create_app
from app.extensions import socketio

app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    socketio.run(app, host="0.0.0.0", port=port, debug=os.getenv("DEBUG") == "1",
                 allow_unsafe_werkzeug=True)
