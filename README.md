# Skill Swap Board

A full-stack Peer Skill-Swap Board for the ACM Student Chapter Web SIG recruitment (Task 3).
Students post "I can teach X, I want to learn Y". Other students send swap requests, and the post owner accepts or declines.
When a request is accepted, both people see each other's email so they can plan the swap.

| Layer     | Technology                                              |
|-----------|---------------------------------------------------------|
| Database  | PostgreSQL (managed with pgAdmin)                       |
| Backend   | Python, FastAPI, psycopg2 (raw parameterized SQL)       |
| Auth      | bcrypt password hashing, JWT bearer tokens              |
| Frontend  | HTML, CSS, vanilla JavaScript (Fetch API, no framework) |

## Folder structure

```
skill-swap-board/
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── .env.example            copy to .env and fill in
│   ├── sql/
│   │   ├── schema.sql          tables, keys, constraints, indexes
│   │   └── seed.sql            optional demo data
│   └── app/
│       ├── main.py             app setup, CORS, error handlers
│       ├── config.py           reads environment variables
│       ├── database.py         connection pool + transaction helper
│       ├── security.py         password hashing, JWT
│       ├── deps.py             "who is logged in" dependencies
│       ├── schemas.py          request validation (Pydantic)
│       └── routers/
│           ├── auth.py         register, login, me
│           ├── posts.py        CRUD for skill posts
│           └── swaps.py        CRUD for swap requests
└── frontend/
    ├── index.html
    ├── css/styles.css
    └── js/
        ├── config.js           API address lives here
        └── app.js
```

## Run it on your Mac

### 1. Create the database in pgAdmin

1. Open pgAdmin and connect to your local server (usually host `localhost`, port `5432`, user `postgres`).
2. Right-click **Databases > Create > Database…**, name it `skillswap`, and save.
3. Right-click the new `skillswap` database > **Query Tool**.
4. Open `backend/sql/schema.sql` (the folder icon in the Query Tool), press the run button (▶), then do the same with `backend/sql/seed.sql` if you want demo data.

The backend also creates the tables on startup if they are missing (set `AUTO_CREATE_SCHEMA=false` to turn that off), so step 4 for `schema.sql` is optional. `seed.sql` is always optional.

Prefer the terminal? `psql -U postgres -d skillswap -f backend/sql/schema.sql` does the same.

### 2. Start the backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Open `.env` and set:

- `DATABASE_URL`: put your Postgres password in place of `YOUR_PG_PASSWORD`.
- `JWT_SECRET`: generate one with `python3 -c "import secrets; print(secrets.token_hex(32))"`.

Then run:

```bash
uvicorn app.main:app --reload
```

The API is now at http://localhost:8000 and interactive docs are at http://localhost:8000/docs.

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
python3 -m http.server 5500
```

Open http://localhost:5500. (VS Code's Live Server on port 5500 works too.)

**Demo logins** (after running `seed.sql`), all with password `Password123`:
`aarav@example.com`, `meera@example.com`, `rohan@example.com`, `sneha@example.com`

## Database design

```
users 1 ──< skill_posts 1 ──< swap_requests >── 1 users (the requester)
```

- `users`: id (PK), name, email (unique), password_hash, bio, created_at
- `skill_posts`: id (PK), user_id (FK to users), title, description, offering, seeking, category, mode, availability, status, created_at, updated_at
- `swap_requests`: id (PK), post_id (FK to skill_posts), requester_id (FK to users), message, status, created_at, updated_at, UNIQUE (post_id, requester_id)

Foreign keys use `ON DELETE CASCADE`, so deleting a post removes its requests. `CHECK` constraints keep `mode`, `status` values valid.

## API reference

All paths start with `/api`. Protected routes need the header `Authorization: Bearer <token>`.

| Method | Path                       | Auth     | What it does                                                          |
|--------|----------------------------|----------|-----------------------------------------------------------------------|
| POST   | `/auth/register`           | no       | Create an account, returns token and user (201)                       |
| POST   | `/auth/login`              | no       | Log in, returns token and user                                        |
| GET    | `/auth/me`                 | yes      | The logged-in user                                                    |
| GET    | `/categories`              | no       | Category and format lists                                             |
| GET    | `/posts`                   | optional | List posts. Query: `q`, `category`, `mode`, `status` (open/closed/all), `mine`, `limit`, `offset` |
| GET    | `/posts/{id}`              | optional | One post                                                              |
| POST   | `/posts`                   | yes      | Create a post (201)                                                   |
| PUT    | `/posts/{id}`              | owner    | Update a post, including open/closed status                           |
| DELETE | `/posts/{id}`              | owner    | Delete a post                                                         |
| POST   | `/posts/{id}/requests`     | yes      | Send a swap request (201). Not on your own post, not on a closed post |
| GET    | `/requests?box=received`   | yes      | Requests on your posts (`box=sent` for requests you made)             |
| PUT    | `/requests/{id}`           | yes      | Post owner sets `status` to accepted/declined; requester edits `message` while pending |
| DELETE | `/requests/{id}`           | requester | Withdraw a request                                                   |
| GET    | `/health`                  | no       | Health check                                                          |

**Status codes used:** 200, 201, 400 (validation failed or action not allowed), 401 (not logged in or bad token), 403 (not yours), 404, 409 (duplicate email or duplicate request), 500.

## Security notes

- Every SQL query uses `%s` parameters. User text is never joined into a query string. The search box also escapes `%` and `_`.
- Passwords are hashed with bcrypt. Secrets (`DATABASE_URL`, `JWT_SECRET`) live in `.env`, which is git-ignored.
- Input is validated on the backend with Pydantic (lengths, email format, allowed values) and the frontend escapes all user text before showing it.
- Ownership is checked on the server: only the author can edit or delete a post, only the post owner can accept or decline, only the requester can edit or withdraw.
- CORS only allows the origins listed in `CORS_ORIGINS`.

## Deployment

Frontend on Vercel, backend on Render (or Railway), database on a hosted Postgres.

### Database
Create a Postgres database on Render, Neon, Supabase or Railway and copy its connection string. Use the **external** URL if you connect from your Mac and the **internal** one from the backend on the same provider. If the provider requires SSL, end the URL with `?sslmode=require`. Run `schema.sql` (and optionally `seed.sql`) in pgAdmin by registering the hosted database as a new server, or just let the backend create the tables on first start.

### Backend (Render)
1. Push this project to GitHub.
2. Render > New > **Web Service**, pick the repo, and set **Root Directory** to `backend`.
3. Build command: `pip install -r requirements.txt`
4. Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
5. Environment variables: `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS` (your Vercel URL, e.g. `https://skill-swap.vercel.app`), and `PYTHON_VERSION` = `3.12.8` (keeps the Postgres driver on a version with prebuilt wheels).
6. Check `https://<your-service>.onrender.com/api/health`.

### Frontend (Vercel)
1. Edit `frontend/js/config.js` and set `API_BASE` to `https://<your-service>.onrender.com/api`.
2. Vercel > Add New Project > import the repo, set **Root Directory** to `frontend`, framework preset **Other**, and deploy.
3. Add the Vercel URL to `CORS_ORIGINS` on Render, then redeploy the backend.

Free Render services sleep when idle, so the first request after a pause can take about a minute.

## Features checklist (from the task sheet)

- [x] PostgreSQL schema with three related tables, primary and foreign keys
- [x] FastAPI backend with GET (filter, search, single record), POST, PUT, DELETE
- [x] Frontend using the Fetch API with forms, loading indicators, error messages and success notifications
- [x] The page updates without a full reload
- [x] Status codes 200, 201, 400, 401, 403, 404 and 500
- [x] Backend validation, parameterized SQL, credentials in environment variables
- [x] Authentication (JWT) and authorization (ownership checks)
- [x] Delete confirmation dialogs
- [x] Responsive layout
- [ ] Deployment (follow the steps above, then paste your live URLs here)

Live frontend: https://skill-swap-board-frontend.vercel.app
Live API: https://skill-swap-board-production.up.railway.app

