-- wishes: 소원 (수염 번호 = id)
CREATE TABLE IF NOT EXISTS wishes (
  id             BIGSERIAL PRIMARY KEY,
  text           TEXT        NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  device_id      TEXT        NOT NULL,
  owner_token    UUID        NOT NULL DEFAULT gen_random_uuid(),
  status         TEXT        NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active', 'blocked', 'crisis')),
  reply_count    SMALLINT    NOT NULL DEFAULT 0,   -- 받은 답장 수
  replies_given  SMALLINT    NOT NULL DEFAULT 0,   -- 이 소원 주인이 남에게 보낸 답장 수
  thickness      NUMERIC(4,3) NOT NULL DEFAULT 0.5
                   CHECK (thickness >= 0 AND thickness <= 1),
  curl           NUMERIC(4,3) NOT NULL DEFAULT 0.5
                   CHECK (curl >= 0 AND curl <= 1),
  reply_color    TEXT        NOT NULL DEFAULT 'red'
                   CHECK (reply_color IN ('red', 'green')),
  reserved_until TIMESTAMPTZ,                      -- 매칭 예약 만료 시각
  reserved_by    TEXT                              -- 예약한 device_id
);

-- replies: 답장
CREATE TABLE IF NOT EXISTS replies (
  id           BIGSERIAL PRIMARY KEY,
  wish_id      BIGINT      NOT NULL REFERENCES wishes(id),  -- 받는 소원
  from_wish_id BIGINT      NOT NULL REFERENCES wishes(id),  -- 답장한 사람의 소원
  text         TEXT        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status       TEXT        NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'blocked'))
);

-- seen: 같은 사람에게 같은 소원을 다시 보여주지 않기 위해
CREATE TABLE IF NOT EXISTS seen (
  device_id  TEXT        NOT NULL,
  wish_id    BIGINT      NOT NULL REFERENCES wishes(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (device_id, wish_id)
);

-- 인덱스
CREATE INDEX IF NOT EXISTS idx_wishes_device_id      ON wishes(device_id);
CREATE INDEX IF NOT EXISTS idx_wishes_status         ON wishes(status);
CREATE INDEX IF NOT EXISTS idx_wishes_reserved_until ON wishes(reserved_until);
CREATE INDEX IF NOT EXISTS idx_replies_wish_id       ON replies(wish_id);
CREATE INDEX IF NOT EXISTS idx_replies_from_wish_id  ON replies(from_wish_id);
CREATE INDEX IF NOT EXISTS idx_seen_device_id        ON seen(device_id);

-- RLS (공개 정책 없음 — secret 키로만 접근)
ALTER TABLE wishes  ENABLE ROW LEVEL SECURITY;
ALTER TABLE replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE seen    ENABLE ROW LEVEL SECURITY;

-- service_role 전용 권한 (anon, authenticated 제외)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES    IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES    TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON FUNCTIONS TO service_role;
