-- pick_wish: 가중치 랜덤으로 소원 하나를 선택하고 예약 잠금
-- SQL Editor에서 실행하세요
CREATE OR REPLACE FUNCTION pick_wish(
  p_device_id   text,
  p_my_wish_id  bigint
)
RETURNS TABLE(wish_id bigint, wish_text text)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  -- 가중치 상수 (여기서 조정)
  c_time_per_hour  CONSTANT float := 0.1;   -- 경과 1시간당 가중치 +0.1
  c_reply_bonus    CONSTANT float := 0.3;   -- 남에게 보낸 답장 1개당 +0.3
  c_max_replies    CONSTANT int   := 5;     -- 답장 보너스 상한
  c_reserve_mins   CONSTANT int   := 5;     -- 예약 유지 시간(분)

  v_id    bigint;
  v_text  text;
BEGIN
  -- Gumbel-max trick: -log(random()) / weight 로 정렬 → 가중치 랜덤 선택
  -- FOR UPDATE SKIP LOCKED: 다른 트랜잭션이 이미 잠근 행은 건너뜀
  SELECT w.id, w.text
  INTO v_id, v_text
  FROM wishes w
  WHERE w.status = 'active'
    AND w.reply_count < 3
    AND w.device_id != p_device_id
    AND (p_my_wish_id IS NULL OR w.id != p_my_wish_id)
    AND NOT EXISTS (
      SELECT 1 FROM seen s
      WHERE s.device_id = p_device_id AND s.wish_id = w.id
    )
    AND (w.reserved_until IS NULL OR w.reserved_until < NOW())
  ORDER BY
    -log(GREATEST(random(), 1e-10)) /
    (
      (1.0 + EXTRACT(EPOCH FROM (NOW() - w.created_at)) / 3600.0 * c_time_per_hour) *
      (1.0 + LEAST(w.replies_given, c_max_replies) * c_reply_bonus)
    )
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  -- 후보 없음
  IF v_id IS NULL THEN
    RETURN;
  END IF;

  -- 예약 등록
  UPDATE wishes
  SET reserved_until = NOW() + (c_reserve_mins * INTERVAL '1 minute'),
      reserved_by    = p_device_id
  WHERE id = v_id;

  -- seen 기록 (중복 무시)
  INSERT INTO seen(device_id, wish_id)
  VALUES (p_device_id, v_id)
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT v_id, v_text;
END;
$$;
