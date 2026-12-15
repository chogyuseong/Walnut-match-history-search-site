-- 오류 기록 건수 한도 정리(src/server/errorLog.ts recordError)가 출처별 최신 순서로 경계를 찾는다.
-- 이 색인이 없으면 기록을 하나 넣을 때마다 error_logs 전체를 읽어 D1 읽기 행 수(무료 한도)를 썼다.
CREATE INDEX idx_error_logs_source_id ON error_logs (source, id);
