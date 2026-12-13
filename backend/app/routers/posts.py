from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..config import CATEGORIES, MODES
from ..database import db_cursor
from ..deps import get_current_user, get_optional_user
from ..schemas import PostIn, PostUpdate

router = APIRouter(prefix="/api/posts", tags=["posts"])

SELECT_COLUMNS = """
    SELECT p.id, p.user_id, u.name AS author_name, p.title, p.description,
           p.offering, p.seeking, p.category, p.mode, p.availability, p.status,
           p.created_at, p.updated_at,
           (SELECT COUNT(*) FROM swap_requests r WHERE r.post_id = p.id) AS request_count,
           (SELECT r.status FROM swap_requests r
             WHERE r.post_id = p.id AND r.requester_id = %(viewer)s::int) AS my_request_status
"""
FROM_JOIN = " FROM skill_posts p JOIN users u ON u.id = p.user_id "


def _fetch_post(cur, post_id: int, viewer_id: Optional[int]):
    cur.execute(SELECT_COLUMNS + FROM_JOIN + "WHERE p.id = %(id)s", {"id": post_id, "viewer": viewer_id})
    return cur.fetchone()


def _get_or_404(cur, post_id: int, viewer_id: Optional[int]):
    post = _fetch_post(cur, post_id, viewer_id)
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That post doesn't exist (it may have been deleted).")
    return post


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("")
def list_posts(
    q: Optional[str] = Query(None, max_length=80),
    category: Optional[str] = None,
    mode: Optional[str] = None,
    status_filter: str = Query("open", alias="status"),
    mine: bool = False,
    limit: int = Query(12, ge=1, le=50),
    offset: int = Query(0, ge=0),
    user=Depends(get_optional_user),
):
    if status_filter not in ("open", "closed", "all"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "status must be open, closed or all.")
    if category and category not in CATEGORIES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown category.")
    if mode and mode not in MODES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "mode must be online, in-person or either.")
    if mine and user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Log in to see your own posts.")

    where, params = [], {"viewer": user["id"] if user else None, "limit": limit, "offset": offset}
    if q and q.strip():
        params["q"] = f"%{_escape_like(q.strip())}%"
        where.append(
            "(p.title ILIKE %(q)s OR p.offering ILIKE %(q)s OR p.seeking ILIKE %(q)s "
            "OR p.description ILIKE %(q)s OR u.name ILIKE %(q)s)"
        )
    if category:
        params["category"] = category
        where.append("p.category = %(category)s")
    if mode:
        params["mode"] = mode
        where.append("(p.mode = %(mode)s OR p.mode = 'either')")
    if status_filter != "all":
        params["status"] = status_filter
        where.append("p.status = %(status)s")
    if mine:
        params["mine_id"] = user["id"]
        where.append("p.user_id = %(mine_id)s")
    where_sql = (" WHERE " + " AND ".join(where)) if where else ""

    with db_cursor() as cur:
        cur.execute("SELECT COUNT(*) AS total" + FROM_JOIN + where_sql, params)
        total = cur.fetchone()["total"]
        cur.execute(
            SELECT_COLUMNS + FROM_JOIN + where_sql + " ORDER BY p.created_at DESC, p.id DESC LIMIT %(limit)s OFFSET %(offset)s",
            params,
        )
        items = cur.fetchall()
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/{post_id}")
def get_post(post_id: int, user=Depends(get_optional_user)):
    with db_cursor() as cur:
        return _get_or_404(cur, post_id, user["id"] if user else None)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_post(payload: PostIn, user=Depends(get_current_user)):
    with db_cursor() as cur:
        cur.execute(
            """INSERT INTO skill_posts (user_id, title, description, offering, seeking, category, mode, availability)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            (user["id"], payload.title, payload.description, payload.offering, payload.seeking,
             payload.category, payload.mode, payload.availability),
        )
        new_id = cur.fetchone()["id"]
        return _fetch_post(cur, new_id, user["id"])


@router.put("/{post_id}")
def update_post(post_id: int, payload: PostUpdate, user=Depends(get_current_user)):
    with db_cursor() as cur:
        post = _get_or_404(cur, post_id, user["id"])
        if post["user_id"] != user["id"]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own posts.")
        cur.execute(
            """UPDATE skill_posts
                  SET title = %s, description = %s, offering = %s, seeking = %s, category = %s,
                      mode = %s, availability = %s, status = %s, updated_at = NOW()
                WHERE id = %s""",
            (payload.title, payload.description, payload.offering, payload.seeking, payload.category,
             payload.mode, payload.availability, payload.status, post_id),
        )
        return _fetch_post(cur, post_id, user["id"])


@router.delete("/{post_id}")
def delete_post(post_id: int, user=Depends(get_current_user)):
    with db_cursor() as cur:
        post = _get_or_404(cur, post_id, user["id"])
        if post["user_id"] != user["id"]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only delete your own posts.")
        cur.execute("DELETE FROM skill_posts WHERE id = %s", (post_id,))  # requests are removed by ON DELETE CASCADE
    return {"message": "Post deleted."}
