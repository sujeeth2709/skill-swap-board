from fastapi import APIRouter, Depends, HTTPException, status
from psycopg2 import errors

from ..database import db_cursor
from ..deps import get_current_user
from ..schemas import LoginIn, RegisterIn
from ..security import create_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

USER_COLUMNS = "id, name, email, bio, created_at"


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterIn):
    email = payload.email.lower()
    try:
        with db_cursor() as cur:
            cur.execute("SELECT 1 FROM users WHERE email = %s", (email,))
            if cur.fetchone():
                raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.")
            cur.execute(
                f"INSERT INTO users (name, email, password_hash, bio) VALUES (%s, %s, %s, %s) RETURNING {USER_COLUMNS}",
                (payload.name, email, hash_password(payload.password), payload.bio),
            )
            user = cur.fetchone()
    except errors.UniqueViolation:  # two sign-ups with the same email at the same moment
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.")
    return {"token": create_token(user["id"]), "user": user}


@router.post("/login")
def login(payload: LoginIn):
    with db_cursor() as cur:
        cur.execute(
            "SELECT id, name, email, bio, created_at, password_hash FROM users WHERE email = %s",
            (payload.email.lower(),),
        )
        row = cur.fetchone()
    if row is None or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")
    row.pop("password_hash")
    return {"token": create_token(row["id"]), "user": row}


@router.get("/me")
def me(user=Depends(get_current_user)):
    return user
