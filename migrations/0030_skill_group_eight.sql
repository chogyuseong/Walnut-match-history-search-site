-- 티어 수를 모임이 정한다(2026-12-13): participants.skill_group의 허용 범위를 1~5에서 1~8로 넓힌다. 이미 저장된 값은 그대로다.
-- 모임마다의 티어 수(2~8)는 설정 tierCount이고 서버(participants.ts assertWithinTierCount)가 본다. 여기 CHECK는 전체 상한이다.
-- 방법은 0020_skill_group_five.sql과 같다: SQLite는 CHECK를 고칠 수 없고 participants는 여러 표의 복합 외래 키 대상이라
-- 표를 새로 만들지 않고 열만 바꾼다(새 열 → 값 옮기기 → 옛 열 지우기 → 이름 바꾸기). 열 순서만 맨 뒤로 바뀐다.
ALTER TABLE participants ADD COLUMN skill_group_new INTEGER
  CHECK (skill_group_new IS NULL OR skill_group_new BETWEEN 1 AND 8);
UPDATE participants SET skill_group_new = skill_group;
ALTER TABLE participants DROP COLUMN skill_group;
ALTER TABLE participants RENAME COLUMN skill_group_new TO skill_group;
