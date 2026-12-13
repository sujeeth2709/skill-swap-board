-- Peer Skill-Swap Board : PostgreSQL schema
-- Safe to run more than once (every statement is IF NOT EXISTS).

-- People who sign up
CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(80)  NOT NULL,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    bio           VARCHAR(300) NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- A post says: "I can teach <offering>, I want to learn <seeking>"
CREATE TABLE IF NOT EXISTS skill_posts (
    id           SERIAL PRIMARY KEY,
    user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        VARCHAR(120) NOT NULL,
    description  TEXT         NOT NULL DEFAULT '',
    offering     VARCHAR(80)  NOT NULL,
    seeking      VARCHAR(80)  NOT NULL,
    category     VARCHAR(40)  NOT NULL,
    mode         VARCHAR(12)  NOT NULL DEFAULT 'either'
                 CHECK (mode IN ('online', 'in-person', 'either')),
    availability VARCHAR(120) NOT NULL DEFAULT '',
    status       VARCHAR(10)  NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'closed')),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Someone asks to swap on a post. One request per person per post.
CREATE TABLE IF NOT EXISTS swap_requests (
    id           SERIAL PRIMARY KEY,
    post_id      INTEGER     NOT NULL REFERENCES skill_posts(id) ON DELETE CASCADE,
    requester_id INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message      TEXT        NOT NULL,
    status       VARCHAR(10) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'accepted', 'declined')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (post_id, requester_id)
);

CREATE INDEX IF NOT EXISTS idx_skill_posts_user     ON skill_posts (user_id);
CREATE INDEX IF NOT EXISTS idx_skill_posts_category ON skill_posts (category);
CREATE INDEX IF NOT EXISTS idx_skill_posts_status   ON skill_posts (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_swap_requests_post   ON swap_requests (post_id);
CREATE INDEX IF NOT EXISTS idx_swap_requests_user   ON swap_requests (requester_id);
