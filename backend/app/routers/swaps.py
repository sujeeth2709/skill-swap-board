from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from psycopg2 import errors

from ..database import db_cursor
from ..deps import get_current_user
from ..schemas import RequestIn, RequestUpdate

router = APIRouter(tags=["swap requests"])

# Contact emails are only revealed to both people once a request is accepted.
SELECT_REQUEST = """
    SELECT r.id, r.post_id, p.title AS post_title, p.offering, p.seeking, p.status AS post_status,
           r.requester_id, rq.name AS requester_name, p.user_id AS owner_id, ow.name AS owner_name,
           CASE WHEN r.status = 'accepted' THEN rq.email END AS requester_email,
           CASE WHEN r.status = 'accepted' THEN ow.email END AS owner_email,
           r.message, r.status, r.created_at, r.updated_at
      FROM swap_requests r
      JOIN skill_posts p ON p.id = r.post_id
      JOIN users rq ON rq.id = r.requester_id
      JOIN users ow ON ow.id = p.user_id
"""


def _fetch_request(cur, request_id: int):
    cur.execute(SELECT_REQUEST + " WHERE r.id = %s", (request_id,))
    return cur.fetchone()


@router.post("/api/posts/{post_id}/requests", status_code=status.HTTP_201_CREATED)
def create_request(post_id: int, payload: RequestIn, user=Depends(get_current_user)):
    try:
        with db_cursor() as cur:
            cur.execute("SELECT id, user_id, status FROM skill_posts WHERE id = %s", (post_id,))
            post = cur.fetchone()
            if post is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, "That post doesn't exist.")
            if post["user_id"] == user["id"]:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't send a swap request on your own post.")
            if post["status"] != "open":
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "This post is closed to new requests.")
            cur.execute(
                "INSERT INTO swap_requests (post_id, requester_id, message) VALUES (%s, %s, %s) RETURNING id",
                (post_id, user["id"], payload.message),
            )
            return _fetch_request(cur, cur.fetchone()["id"])
    except errors.UniqueViolation:
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already sent a request on this post.")


@router.get("/api/requests")
def list_requests(box: Literal["received", "sent"] = Query("received"), user=Depends(get_current_user)):
    column = "p.user_id" if box == "received" else "r.requester_id"  # fixed strings, never user input
    with db_cursor() as cur:
        cur.execute(SELECT_REQUEST + f" WHERE {column} = %s ORDER BY r.created_at DESC, r.id DESC", (user["id"],))
        return cur.fetchall()


@router.put("/api/requests/{request_id}")
def update_request(request_id: int, payload: RequestUpdate, user=Depends(get_current_user)):
    if payload.message is None and payload.status is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Send a new message or a status.")
    with db_cursor() as cur:
        req = _fetch_request(cur, request_id)
        if req is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "That request doesn't exist.")
        if req["status"] != "pending":
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only pending requests can be changed.")
        if payload.status is not None:
            if req["owner_id"] != user["id"]:
                raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person who made the post can accept or decline.")
            cur.execute("UPDATE swap_requests SET status = %s, updated_at = NOW() WHERE id = %s",
                        (payload.status, request_id))
        if payload.message is not None:
            if req["requester_id"] != user["id"]:
                raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person who sent the request can edit its message.")
            cur.execute("UPDATE swap_requests SET message = %s, updated_at = NOW() WHERE id = %s",
                        (payload.message, request_id))
        return _fetch_request(cur, request_id)


@router.delete("/api/requests/{request_id}")
def delete_request(request_id: int, user=Depends(get_current_user)):
    with db_cursor() as cur:
        req = _fetch_request(cur, request_id)
        if req is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "That request doesn't exist.")
        if req["requester_id"] != user["id"]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only withdraw requests you sent.")
        cur.execute("DELETE FROM swap_requests WHERE id = %s", (request_id,))
    return {"message": "Request withdrawn."}
