import { useState } from "react";
import { withJosa } from "../../../shared/commentary";
import type { Draft } from "../../../shared/draft";
import { draftRoster } from "../../../shared/prepTools";
import {
  sameComposition,
  SERIES_FORMAT_LABEL,
  SERIES_NAME_MAX,
  SERIES_WINS_NEEDED,
  seriesBlueFirst,
  seriesIndex,
  seriesLine,
  seriesScore,
  seriesTeamNames,
  seriesTitle,
} from "../../../shared/series";
import { SERIES_FORMATS, type SeriesFormat, type Snapshot } from "../../../shared/types";
import { nameMap } from "../../format";
import { saveSeriesFormat } from "../../seriesPanel";
import { ErrorNote } from "../../ui";
import type { AppValue } from "../../useApp";

/**
 * 시리즈로 이어가기: "다음 경기 준비"로 만든 초안이고 그 경기가 아직 기록에 살아 있을 때만 그린다.
 * 직전 경기와 두 팀 구성이 같아야 켤 수 있다.
 * 이어갈 시리즈가 지금 형식으로 이미 승부가 났으면(예: 3판 2선승에서 2승) 경고와 함께 형식을 바로 바꿀 버튼을 둔다.
 * 형식을 3판 2선승 그대로 두고 판을 더 하다가 기록 화면에 "끝난 뒤" 판이 쌓인 일(2026-12-13)을 막으려는 것이다.
 * 서버는 이미 있는 시리즈에 이어 붙일 때 형식을 바꾸지 않으므로, 버튼은 시작 전에 시리즈 수정(/update)을 따로 보낸다.
 */
export function SeriesSection(props: {
  draft: Draft;
  snapshot: Snapshot | null;
  update: (next: Draft) => void;
  app: AppValue;
}) {
  const { draft, snapshot, update } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seriesFrom = draft.sourceMatchId
    ? (snapshot?.matches.find((m) => m.id === draft.sourceMatchId) ?? null)
    : null;
  const seriesFromUsable = seriesFrom !== null && seriesFrom.state !== "canceled" && seriesFrom.state !== "excluded";
  if (!seriesFromUsable || !seriesFrom) return null;
  const seriesSameTeams = sameComposition(seriesFrom.roster, draftRoster(draft));
  const seriesNow = seriesIndex(snapshot?.series).get(seriesFrom.id) ?? null;
  const nowScore = seriesNow ? seriesScore(seriesNow, snapshot?.matches ?? []) : null;
  // 이어가기를 켰고 같은 팀인데, 지금 형식으로는 이미 끝난 시리즈.
  const finished = draft.series && seriesSameTeams && nowScore !== null && nowScore.winner !== null ? nowScore : null;
  const leadWins = finished ? Math.max(...finished.wins) : 0;
  // 바꿔 줄 형식: 지금까지의 승수로는 아직 승부가 안 나는 형식만(자유는 늘 된다).
  const roomier = finished
    ? SERIES_FORMATS.filter((f) => {
        const need = SERIES_WINS_NEEDED[f];
        return f !== finished.series.format && (need === null || leadWins < need);
      })
    : [];

  async function changeFormat(format: SeriesFormat) {
    setBusy(true);
    setError(null);
    try {
      await saveSeriesFormat(props.app, finished!.series, format);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="prep-tools" aria-label="시리즈">
      <h2>시리즈</h2>
      <label className="toggle">
        <input
          type="checkbox"
          checked={!!draft.series}
          disabled={!draft.series && !seriesSameTeams}
          onChange={(e) => update({ ...draft, series: e.target.checked ? { format: "bo3", name: "" } : null })}
        />{" "}
        시리즈로 이어가기
      </label>
      {!seriesSameTeams ? (
        <p className={draft.series ? "note warn" : "hint"} role={draft.series ? "alert" : undefined}>
          팀 구성이 {seriesFrom.matchNo}경기와 달라 시리즈로 이어갈 수 없어요(진영은 달라도 되지만 같은 사람들끼리여야
          해요).{draft.series ? " 이대로 시작하면 시리즈에 넣지 않아요." : ""}
        </p>
      ) : finished ? (
        <div className="note warn series-warn" role="alert">
          <p>
            {withJosa(seriesTitle(finished.series), "은", "는")}{" "}
            {withJosa(SERIES_FORMAT_LABEL[finished.series.format], "이라", "라")}{" "}
            {withJosa(seriesTeamNames(finished.teams, nameMap(snapshot))[finished.winner!], "이", "가")}{" "}
            {SERIES_WINS_NEEDED[finished.series.format]}승을 채워 이미 끝났어요({seriesBlueFirst(finished).map((i) => finished.wins[i]).join(":")}).
          </p>
          <p>판을 더 이어서 한다면 시작하기 전에 형식을 바꿔 주세요. 그대로 시작하면 기록에 "끝난 뒤" 판으로 남아요.</p>
          <div className="button-row">
            {roomier.map((f) => (
              <button key={f} type="button" className="secondary" disabled={busy} onClick={() => void changeFormat(f)}>
                {withJosa(SERIES_FORMAT_LABEL[f], "으로", "로")} 바꾸기
              </button>
            ))}
          </div>
          <ErrorNote error={error} />
        </div>
      ) : seriesNow ? (
        <p className="hint">
          {draft.series ? "다음 판으로 넣어요: " : "지금 시리즈: "}
          {seriesLine(nowScore!)}
        </p>
      ) : draft.series ? (
        <div className="filter-row">
          <label>
            형식
            <select
              aria-label="시리즈 형식"
              value={draft.series.format}
              onChange={(e) => update({ ...draft, series: { ...draft.series!, format: e.target.value as SeriesFormat } })}
            >
              {SERIES_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {SERIES_FORMAT_LABEL[f]}
                </option>
              ))}
            </select>
          </label>
          <label>
            이름(선택)
            <input
              type="text"
              aria-label="시리즈 이름"
              placeholder="예: 결승"
              maxLength={SERIES_NAME_MAX}
              value={draft.series.name}
              onChange={(e) => update({ ...draft, series: { ...draft.series!, name: e.target.value } })}
            />
          </label>
        </div>
      ) : (
        <p className="hint">{seriesFrom.matchNo}경기와 같은 팀이면 한 시리즈(예: 3판 2선승)로 묶어 점수를 보여 줘요.</p>
      )}
      {draft.series && seriesSameTeams && !seriesNow && (
        <p className="hint">{seriesFrom.matchNo}경기와 이번 경기를 새 시리즈로 묶어요.</p>
      )}
    </section>
  );
}
