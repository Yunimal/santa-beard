-- reports: 신고
-- SQL Editor에서 실행하세요

CREATE TABLE IF NOT EXISTS reports (
  id          BIGSERIAL   PRIMARY KEY,
  target_type TEXT        NOT NULL CHECK (target_type IN ('wish', 'reply')),
  target_id   BIGINT      NOT NULL,
  device_id   TEXT        NOT NULL,
  reason      TEXT        NOT NULL CHECK (reason IN ('abusive', 'personal_info', 'etc')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (device_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;

GRANT ALL ON reports             TO service_role;
GRANT ALL ON SEQUENCE reports_id_seq TO service_role;

-- wishes에 IP 컬럼 추가 (IP 기준 하루 소원 제한용)
ALTER TABLE wishes ADD COLUMN IF NOT EXISTS ip TEXT;
CREATE INDEX IF NOT EXISTS idx_wishes_ip ON wishes(ip);
