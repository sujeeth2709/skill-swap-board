from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .database import db_cursor
from .security import decode_token

_bearer = HTTPBearer(auto_error=False)


def _load_user(user_id: int):
    with db_cursor() as cur:
        cur.execute("SELECT id, name, email, bio, created_at FROM users WHERE id = %s", (user_id,))
        return cur.fetchone()


def get_optional_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer)):
    """Returns the logged-in user, or None for visitors. A bad token is still a 401."""
    if creds is None:
        return None
    user_id = decode_token(creds.credentials)
    user = _load_user(user_id) if user_id else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session is invalid or has expired. Please log in again.")
    return user


def get_current_user(user=Depends(get_optional_user)):
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please log in to do that.")
    return user
