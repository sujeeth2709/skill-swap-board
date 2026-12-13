import logging
from contextlib import asynccontextmanager

import psycopg2
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import AUTO_CREATE_SCHEMA, CATEGORIES, CORS_ORIGINS, MODES
from .database import close_pool, create_schema, init_pool
from .routers import auth, posts, swaps

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("skillswap")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_pool()
    if AUTO_CREATE_SCHEMA:
        create_schema()
    yield
    close_pool()


app = FastAPI(title="Peer Skill-Swap Board API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    """Return 400 (not FastAPI's default 422) with a short, readable list of problems."""
    errors = []
    for err in exc.errors():
        field = ".".join(str(p) for p in err["loc"] if p not in ("body", "query", "path"))
        message = err["msg"].removeprefix("Value error, ")
        errors.append({"field": field, "message": message})
    return JSONResponse(status_code=400, content={"detail": "Please fix the highlighted problems.", "errors": errors})


@app.exception_handler(psycopg2.Error)
async def database_error(_: Request, exc: psycopg2.Error):
    log.exception("Database error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please try again."})


@app.exception_handler(Exception)
async def unexpected_error(_: Request, exc: Exception):
    log.exception("Unexpected error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please try again."})


app.include_router(auth.router)
app.include_router(posts.router)
app.include_router(swaps.router)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok"}


@app.get("/api/categories", tags=["meta"])
def categories():
    return {"categories": CATEGORIES, "modes": MODES}
