-- submit_reply: 답장 저장, reply_count/replies_given 갱신, 예약 해제를 한 트랜잭션으로 처리
-- SQL Editor에서 실행하세요

-- 반환 형식이 바뀌므로 DROP 후 재생성
DROP FUNCTION IF EXISTS submit_reply(text, bigint, bigint, text);

CREATE FUNCTION submit_reply(
  p_device_id      text,
  p_my_wish_id     bigint,
  p_target_wish_id bigint,
  p_text           text
)
RETURNS TABLE(
  ok               boolean,
  error_code       text,
  out_bonus_percent float,
  out_reply_color  text
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  c_reply_bonus  CONSTANT float := 0.3;
  c_max_replies  CONSTANT int   := 5;

  v_target_status         text;
  v_target_reply_count    smallint;
  v_target_device_id      text;
  v_target_reserved_by    text;
  v_target_reserved_until timestamptz;
  v_target_reply_color    text;
  v_my_device_id          text;
  v_old_replies_given     smallint;
  v_weight_before         float;
  v_weight_after          float;
  v_increase              float;
BEGIN
  -- target 소원 잠금 (동시 답장 방지). 별칭 w로 모든 컬럼 명시
  SELECT w.status, w.reply_count, w.device_id, w.reserved_by, w.reserved_until, w.reply_color
  INTO v_target_status, v_target_reply_count, v_target_device_id,
       v_target_reserved_by, v_target_reserved_until, v_target_reply_color
  FROM wishes w
  WHERE w.id = p_target_wish_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0.0::float, ''::text;
    RETURN;
  END IF;

  IF v_target_status != 'active' THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0.0::float, ''::text;
    RETURN;
  END IF;

  IF v_target_reply_count >= 3 THEN
    RETURN QUERY SELECT false, 'full'::text, 0.0::float, ''::text;
    RETURN;
  END IF;

  IF v_target_device_id = p_device_id THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0.0::float, ''::text;
    RETURN;
  END IF;

  -- 다른 사람이 아직 예약 중이면 거절 (만료됐거나 내 예약이면 통과)
  IF v_target_reserved_by IS NOT NULL
     AND v_target_reserved_by != p_device_id
     AND v_target_reserved_until IS NOT NULL
     AND v_target_reserved_until > NOW() THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0.0::float, ''::text;
    RETURN;
  END IF;

  -- 내 소원 확인. 별칭 m으로 명시
  SELECT m.device_id, m.replies_given
  INTO v_my_device_id, v_old_replies_given
  FROM wishes m
  WHERE m.id = p_my_wish_id
  FOR UPDATE;

  IF NOT FOUND OR v_my_device_id != p_device_id THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0.0::float, ''::text;
    RETURN;
  END IF;

  -- replies에 저장
  INSERT INTO replies(wish_id, from_wish_id, text)
  VALUES (p_target_wish_id, p_my_wish_id, p_text);

  -- target reply_count +1, 예약 해제
  UPDATE wishes
  SET reply_count    = reply_count + 1,
      reserved_until = NULL,
      reserved_by    = NULL
  WHERE id = p_target_wish_id;

  -- 내 소원 replies_given +1
  UPDATE wishes
  SET replies_given = replies_given + 1
  WHERE id = p_my_wish_id;

  -- 밝기 증가율 계산 (가중치 비율 기반, 상한 도달 시 0)
  IF v_old_replies_given >= c_max_replies THEN
    v_increase := 0.0;
  ELSE
    v_weight_before := 1.0 + LEAST(v_old_replies_given, c_max_replies)::float * c_reply_bonus;
    v_weight_after  := 1.0 + LEAST(v_old_replies_given + 1, c_max_replies)::float * c_reply_bonus;
    v_increase := ROUND(((v_weight_after - v_weight_before) / v_weight_before) * 100.0)::float;
  END IF;

  RETURN QUERY SELECT true, ''::text, v_increase, v_target_reply_color;
END;
$$;
