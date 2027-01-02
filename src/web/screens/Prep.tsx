import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { historyOf, isCompleteDraft, type DraftPerson } from "../../shared/draft";
import { draftForecast, forecastBluePercent, FULL_PERCENT, isEvenForecast, type DraftForecast } from "../../shared/forecast";
import type { NightDraft } from "../../shared/nightPool";
import { draftDelta, type DeltaLine } from "../../shared/prepDelta";
import { draftBalance, draftSplitRanks, mmrSplits, splitIndexOf } from "../../shared/prepTools";
import { computeRatings, ratingOptionsOf, shownRating } from "../../shared/rating";
import { diversityFor, type SplitRank } from "../../shared/recommend";
import { resetCountsReady, rotationContext, supportCountOf } from "../../shared/rotation";
import { DEFAULT_SETTINGS } from "../../shared/types";
import { UNCALIBRATED } from "../../shared/upset";
import { josa } from "../../shared/names";
import { draftRosterText, nameMap, POSITION_LABEL, standingsOf } from "../format";
import { evenSwap, swapForecasts, type EvenSwap } from "../../shared/swapHints";
import { bestCombos } from "../../shared/bestCombos";
import { prefersStill, ROW_SLIDE } from "../motionParts";
import { BackLink, StickyAction, useMediaQuery } from "../screenKit";
import { CopyButton, ErrorNote } from "../ui";
import { go, useAppValue, type AppValue } from "../useApp";
import { LoginDialog } from "./Login";
import { BenchSection } from "./prep/BenchSection";
import { ConstraintsSection } from "./prep/ConstraintsSection";
import { DraftImageDialog } from "./prep/DraftImage";
import { DeltaNote } from "./prep/DeltaNote";
import { DrawSummary } from "./prep/DrawSummary";
import { ForecastSection } from "./prep/ForecastSection";
import { HANDOFF_KEPT_ON_SERVER, handoffOf } from "../draftHandoff";
import { HandoffNote } from "./prep/HandoffNote";
import { LateDialog, RecommendDialog, ReplaceDialog } from "./prep/EditDialogs";
import { RevealDialog } from "./prep/RevealDialog";
import { seatRatings } from "../seatTier";
import { SeriesSection } from "./prep/SeriesSection";
import { QUICK_BAR_NARROW_MAX, QuickShuffleButtons, ShuffleSection } from "./prep/ShuffleSection";
import { StartAskDialog } from "./prep/StartAskDialog";
import { supportCountLabel, SupportCountSection } from "./prep/SupportCountSection";
import { hardestLaneRivals } from "../../shared/headToHead";
import { SelectionBar, TeamBoards } from "./prep/TeamBoards";
import { useNightPool } from "./prep/useNightPool";
import { usePrepEditing } from "./prep/usePrepEditing";
import { usePrepStart, type PrepStatus } from "./prep/usePrepStart";

/**
 * 화면 3 — 다음 경기 준비. 주요 행동은 "이 팀으로 시작" 하나다. 결과 저장 버튼은 없다.
 * 구역별 화면은 ./prep/*, 편성 고치기는 usePrepEditing, 시작 흐름(검증·확인 창·저장·재시도)은 usePrepStart.
 */
export function Prep() {
  const app = useAppValue();
  if (!app.draft) {
    return (
      <div className="screen">
        <header className="screen-head">
          <BackLink label="← 오늘" fallback={() => go("/")} />
          <h1>다음 경기 준비</h1>
        </header>
        <p>작성 중인 편성이 없어요.</p>
        <button type="button" className="primary" onClick={() => go("/pick")}>
          참가자 고르기
        </button>
      </div>
    );
  }
  return <PrepEditor app={app} draft={app.draft} />;
}

/** 작성 중인 편성이 있을 때의 준비 화면. draft가 늘 있으므로 안쪽에서 null 확인을 반복하지 않는다. */
function PrepEditor(props: { app: AppValue; draft: NightDraft }) {
  const { app, draft } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  // 서포터 횟수 판: 섞기 "더 보기"의 버튼으로 여닫는다. 기본은 접어 둔다.
  // 한 팀이 모두 배정받아 초기화가 필요하면 접힌 버튼에 "초기화 필요" 배지로 알린다(2026-11-08 화면 점검).
  const [supportOpen, setSupportOpen] = useState(false);
  const [lateOpen, setLateOpen] = useState(false);
  const status: PrepStatus = { busy, setBusy, error, setError };

  const ctx = useMemo(
    () =>
      rotationContext(
        app.snapshot?.group.settings.rotationEnabled ?? true,
        app.snapshot?.rotation ?? null,
      ),
    [app.snapshot],
  );
  const edit = usePrepEditing(app, draft, ctx, setError);
  const start = usePrepStart(app, draft, status);
  const { update, nameOf, bench } = edit;
  const night = useNightPool(app, draft, update);

  const baseChanged =
    draft.baseLiveVersion !== null &&
    app.snapshot !== null &&
    draft.groupId === app.snapshot.group.id &&
    draft.baseLiveVersion !== app.snapshot.group.liveVersion;

  const sourceMatch =
    draft.origin === "same-teams"
      ? ([...(app.snapshot?.matches ?? [])]
          .filter((m) => m.state !== "canceled" && m.source === "live")
          .sort((a, b) => b.matchNo - a.matchNo)[0] ?? null)
      : null;

  // 쉬던 사람을 넣어 만든 초안의 원래 경기("같은 10명으로"가 다시 만들 10명).
  const rotatedFrom = app.snapshot?.matches.find((m) => m.id === draft.sourceMatchId) ?? null;

  // 다른 사람으로 교체 목록: 편성과 대기자에 없는 활성 참가자(대기자는 아래 "대기자" 구역에서 바로 바꾼다).
  const others: DraftPerson[] = (app.snapshot?.participants ?? [])
    .filter(
      (p) =>
        p.status === "active" &&
        !draft.people.some((d) => d.participantId === p.id) &&
        !bench.some((b) => b.participantId === p.id),
    )
    .map((p) => ({ key: `p:${p.id}`, name: p.name, participantId: p.id }));

  // 티어 점수(예상 승률 판 아래 접힘): 티어는 운영자만 보는 정보라 로그인했고 모임 참가자 정보(운영자 응답)가 있을 때만 보여 준다.
  const showBalance =
    !!app.me?.accountId &&
    app.snapshot !== null &&
    app.snapshot.role === "operator" &&
    app.snapshot.participants.length > 0 &&
    draft.people.some((p) => p.participantId !== null);
  const groupWeights = app.snapshot?.group.settings.groupWeights ?? DEFAULT_SETTINGS.groupWeights;
  const balance = showBalance ? draftBalance(draft, edit.priorityMap(), groupWeights) : null;
  // 직전 자리의 티어 점수: 예상 승률 판의 접힌 "티어 점수 보기" 안에만 쓴다(직전 편성 대비 줄에는 넣지 않는다).
  const previousBalance =
    // 되돌린 직후에는 previousSlots가 두 단계 전 자리라 "직전"이 아니다(DeltaNote도 이때는 줄을 숨긴다).
    balance && draft.previousSlots && !draft.redoSlots
      ? draftBalance({ ...draft, slots: draft.previousSlots }, edit.priorityMap(), groupWeights)
      : null;
  // 예상 승률 판: MMR은 스냅숏이 바뀔 때만 다시 계산하고(경기 전체를 훑는다), 편성 쪽은 매번 가볍게 계산한다.
  // MMR·라인 전적·맞대결은 공개 전적에서 나오므로 조회자에게도 보이고, 티어(balance)만 위 조건으로 숨긴다.
  const ratingOptions = ratingOptionsOf(app.snapshot?.group.settings ?? {});
  const ratings = useMemo(
    () => (app.snapshot ? computeRatings(app.snapshot.matches, ratingOptionsOf(app.snapshot.group.settings)) : null),
    [app.snapshot],
  );
  const tiers = ratings && seatRatings([...draft.people, ...edit.bench], ratings, ratingOptions);
  const forecast = app.snapshot && ratings ? draftForecast(draft, ratings, app.snapshot.matches, ratingOptions) : null;
  // 최고의 콤비(bestCombos.ts): 팀 상자에서 같은 팀이 된 두 사람 이름 옆에 표시한다. 편성 화면은 기간을 고르지 않아 누적 기준이다.
  // 사람마다 전체 경기를 훑으므로 자리를 바꿀 때가 아니라 스냅숏이 바뀔 때만 센다.
  const combos = useMemo(
    () => (app.snapshot ? bestCombos(app.snapshot.matches, standingsOf(app.snapshot), nameMap(app.snapshot)) : null),
    [app.snapshot],
  );
  // 어려운 상대(prep/rivalMarks.ts): 같은 라인 맞은편이 개인 통계의 그 라인 가장 어려운 상대면 지는 쪽에 표시한다.
  // 사람마다 전체 경기를 훑으므로 자리를 바꿀 때가 아니라 스냅숏이나 편성 인원이 바뀔 때만 센다.
  const draftIds = draft.people.flatMap((p) => (p.participantId ? [p.participantId] : [])).join(",");
  const laneRivalPicks = useMemo(
    () =>
      app.snapshot ? hardestLaneRivals(app.snapshot.matches, draftIds.split(",").filter(Boolean), standingsOf(app.snapshot)) : null,
    [app.snapshot, draftIds],
  );
  // 균형 순위(126가지 중 몇 위): 자리를 바꿀 때마다 다시 센다(126번 × 10명이라 가볍다). 티어 쪽은 티어 점수와 같은 조건.
  const splitRanks = ratings
    ? draftSplitRanks(draft, ratings, ratingOptions.start, balance ? { priorityOf: edit.priorityMap(), groupWeights } : null)
    : null;
  // 직전 편성 대비 줄의 "같은 팀 반복": 추천 창과 같은 최근 경기 수·같은 설정(꺼져 있으면 항목이 없다).
  const diversity = useMemo(
    () =>
      app.snapshot
        ? diversityFor({ matches: app.snapshot.matches, settings: app.snapshot.group.settings }, draft.people)
        : undefined,
    [app.snapshot, draft.people],
  );
  // MMR이 고른 순서의 나누기(Pick.tsx 팀 짜기가 첫째를 적용한다). 맨 위 줄의 "다음 추천"이 이 순서로 넘긴다.
  // 같은 팀·다른 팀 조건을 지키는 나누기만 센다. 기록이 없어 모두 같으면 빈 목록이라 줄이 없다.
  const splits = useMemo(
    () =>
      ratings
        ? mmrSplits(draft.people, ratings, ratingOptions.start, draft.seed, draft.constraints ?? [], diversity)
        : [],
    [ratings, ratingOptions.start, draft.people, draft.seed, draft.constraints, diversity],
  );
  let delta: DeltaLine[] = [];
  try {
    // 되돌린 직후(redoSlots 있음)에는 그리지 않는다. 그때 previousSlots는 한 단계 더 앞의 자리라 "방금 변경"이 아니다.
    if (!draft.redoSlots) {
      // 예상 승률 판과 같은 보정값을 써야 두 곳의 %가 같다. 스냅숏이 없으면 ratings도 없어 % 항목이 빠진다.
      const calibration = forecast?.calibration ?? UNCALIBRATED;
      delta = draftDelta(draft, { avoid: edit.avoidMap, ctx, diversity, ratings, calibration, ratingOptions });
    }
  } catch {
    // 참고용 한 줄이라 계산이 실패해도 편성 조작과 시작 버튼을 막지 않는다(설계 5절 실패 처리). 줄만 그리지 않는다.
  }
  const undoSteps = historyOf(draft).length;
  const complete = isCompleteDraft(draft);
  const needsReset = resetCountsReady(draft, ctx);
  // styles.css의 .prep-layout 두 단 기준과 같은 값이어야 한다.
  const twoColumns = useMediaQuery("(min-width: 1200px)");
  // 휴대폰(768px 미만)은 자주 쓰는 섞기 둘을 아래 고정 줄로 옮긴다(ShuffleSection.tsx QuickShuffleButtons).
  // 아주 좁은 폰은 한 줄에 버튼 셋이 들어가지 않아 "라인 섞기"는 섞기 구역에 남긴다.
  const phone = useMediaQuery("(max-width: 767px)");
  const narrowPhone = useMediaQuery(`(max-width: ${QUICK_BAR_NARROW_MAX}px)`);
  const inQuickBar = { teamShuffle: phone, lineShuffle: phone && !narrowPhone };
  const startButton = (
    <button
      type="button"
      className={phone ? "primary quick-start" : "primary wide"}
      disabled={busy || !complete}
      onClick={() => void start.beginStart()}
    >
      {busy ? "저장 중" : "이 팀으로 시작"}
    </button>
  );
  // 팀 매칭 복사·편성 이미지·되돌리기·다시 고르기 줄. 1200px 이상은 아래 고정 줄 왼쪽에 둔다(styles.css .prep-deskbar).
  // 본문 맨 아래에 두면 1440×900에서 처음 열었을 때 이 줄이 고정 줄 뒤에 반쯤 걸려 잘려 보였다.
  const draftTools = (
    <div className="button-row">
      <CopyButton label="팀 매칭 복사" text={() => draftRosterText(draft)} />
      <button
        type="button"
        className="secondary"
        title="블루팀·레드팀 명단을 이미지로 만들어 공유하거나 내려받아요. 티어·서포터 횟수는 넣지 않아요."
        onClick={() => setImageOpen(true)}
      >
        편성 이미지
      </button>
      <button
        type="button"
        className="secondary"
        title="탑부터 서폿까지 한 라인씩 화면 가득 공개해요. 화면을 같이 볼 때 써요."
        disabled={!complete}
        onClick={() => setRevealOpen(true)}
      >
        팀 발표
      </button>
      {undoSteps > 0 && (
        <button
          type="button"
          className="link"
          title={`최근 ${undoSteps}단계까지 되돌릴 수 있어요.`}
          onClick={() => edit.stepHistory("undo")}
        >
          직전 편성으로 ({undoSteps})
        </button>
      )}
      {draft.redoSlots && (
        <button
          type="button"
          className="link"
          title="방금 되돌린 편성으로 다시 가요."
          onClick={() => edit.stepHistory("redo")}
        >
          다시 앞으로
        </button>
      )}
      <button type="button" className="link" onClick={() => go("/pick")}>
        참가자 다시 고르기
      </button>
    </div>
  );
  const shuffle = (
    <ShuffleSection
      ctx={ctx}
      edit={edit}
      inQuickBar={inQuickBar}
      handoff={<HandoffNote app={app} where="prep-offer" />}
      support={
        ctx.enabled
          ? {
              label: supportCountLabel(ctx),
              open: supportOpen,
              needsReset,
              onToggle: () => setSupportOpen(!supportOpen),
              panel: (
                <SupportCountSection
                  app={app}
                  draft={draft}
                  ctx={ctx}
                  status={status}
                  clearDrawNote={() => edit.setDrawNote(null)}
                  open={supportOpen}
                />
              ),
            }
          : undefined
      }
    />
  );
  // 맨 위 두 팀 요약 판. 모든 나누기가 똑같으면(기록 없음) 순위도 막대도 말할 것이 없어 그리지 않는다.
  const summary = forecast && splitRanks?.mmr && splits.length > 1 ? { rank: splitRanks.mmr, forecast } : null;
  // 바꾸기 전에 미리 보는 예상 승률. 사람을 고른 동안에만, 조건을 거는 중이 아닐 때만 센다.
  const basis = ratings && forecast ? { ratings, calibration: forecast.calibration, ratingOptions } : null;
  const swapOdds =
    basis && edit.selectedKey && !edit.pairMode ? swapForecasts(draft, edit.selectedKey, basis) : undefined;
  const suggestion = summary && basis ? evenSwap(draft, basis, { avoid: edit.avoidMap, ctx }) : null;
  const forecastShift = delta.find((line) => line.kind === "forecast");

  return (
    <div className="screen prep-screen">
      <header className="screen-head">
        <button type="button" className="link" onClick={() => go("/")}>
          ← 오늘
        </button>
        <h1>다음 경기 준비</h1>
        {/* 넘긴·넘겨받을 편성이 있을 때의 안내(제목 아래 전체 폭). 처음 넘기는 버튼은 섞기 "더 보기"에 있다. */}
        <HandoffNote app={app} where="prep" />
      </header>

      {/* 넘겨받은 편성을 저장하지 못했으면 서버 사본이 남아 있다(draftHandoff.ts takeHandoff). 그때는 다시 이어받을 길을 적는다. */}
      {!app.storageOk && (
        <p className="note warn" role="alert">
          {handoffOf(app.snapshot)?.mine === false
            ? HANDOFF_KEPT_ON_SERVER
            : "이 기기에 편성을 보관할 수 없어요. 창을 닫으면 사라져요."}
        </p>
      )}
      {baseChanged && app.snapshot && (
        <p className="note warn" role="status">
          다른 기기에서 경기 상태가 바뀌었어요. 작성 내용은 그대로 두었어요.{" "}
          <button type="button" className="link" onClick={() => go("/")}>
            현재 상태 보기
          </button>{" "}
          <button
            type="button"
            className="link"
            onClick={() => update({ ...draft, baseLiveVersion: app.snapshot!.group.liveVersion })}
          >
            확인했어요
          </button>
        </p>
      )}
      {draft.night && draft.night.swaps.length > 0 && rotatedFrom ? (
        <p className="note" role="status">
          {nightLine(draft.night, night.pool?.people.length)}
          {nightExtra(draft)}{" "}
          <button type="button" className="link" onClick={() => night.sameTen(rotatedFrom)}>
            같은 10명으로
          </button>{" "}
          <button type="button" className="link" onClick={edit.showRecommendations}>
            팀 다시 짜기
          </button>
        </p>
      ) : (
        draft.origin === "same-teams" &&
        sourceMatch && (
          <p className="note" role="status">
            지난 경기와 같은 팀이에요. 포지션은 새로 뽑았어요.{nightExtra(draft)}{" "}
            <button type="button" className="link" onClick={() => edit.keepPositions(sourceMatch)}>
              포지션 유지
            </button>{" "}
            <button type="button" className="link" onClick={edit.showRecommendations}>
              팀 다시 짜기
            </button>
          </p>
        )
      )}

      {/* 누르는 것(두 팀·쉬는 사람)을 위에 붙여 두고, 누를 때마다 생겼다 사라지는 안내(SelectionBar·DeltaNote·DrawSummary)는
          모두 그 아래에 둔다. 사이에 끼우면 섞을 때마다 쉬는 사람이 폰에서 220px, PC에서 102px 밀렸다.
          섞기 구역은 폭에 따라 DOM에서 옮긴다(CSS order로 바꾸면 키보드·읽기 순서가 화면과 어긋난다).
          - 1200px 미만(한 단): 쉬는 사람 아래. 폰은 자주 쓰는 섞기 둘이 화면 아래 고정 줄에 있어 내려가지 않아도 된다.
          - 1200px 이상(두 단): 오른쪽 단 맨 위, 두 팀 옆. 왼쪽 단(두 팀·쉬는 사람)은 따라 내려와(sticky) 두 팀에서
            쉬는 사람으로 끌어다 놓을 수 있어야 하므로, 섞기를 왼쪽에 넣어 단을 화면보다 길게 만들지 않는다. */}
      {summary && (
        <BalanceLine
          {...summary}
          hint={
            <SwapRow
              forecast={summary.forecast}
              pickedName={swapOdds && swapOdds.size > 0 ? nameOf(edit.selectedKey!) : null}
              suggestion={suggestion}
              previousPercent={forecastShift?.from ?? null}
              nameOf={nameOf}
              onSwap={(swap) => edit.swapPair(swap.blueKey, swap.redKey)}
            />
          }
          onStep={(step) => {
            const at = splitIndexOf(splits, draft.slots);
            // 손으로 바꾼 편성(at = -1)이면 어느 쪽을 눌러도 1위부터 다시 시작한다.
            const next = at < 0 ? 0 : (at + step + splits.length) % splits.length;
            edit.applySplit(splits[next]!);
          }}
        />
      )}
      <div className="prep-layout">
        <div className="prep-boards">
          <TeamBoards
            draft={draft}
            ctx={ctx}
            edit={edit}
            combos={combos}
            laneRivals={laneRivalPicks}
            lanes={forecast?.lanes}
            swapOdds={swapOdds}
            tiers={tiers}
          />
          <BenchSection edit={edit} night={night} onAddLate={() => setLateOpen(true)} swapOdds={swapOdds} tiers={tiers} />
          <SelectionBar draft={draft} edit={edit} canReplace={others.length > 0} />
          {!twoColumns && shuffle}
          {/* 예상 승률의 변화는 맨 위 판이 말하므로 여기서는 뺀다. 그 판이 없을 때만 남긴다. */}
          <DeltaNote lines={summary ? delta.filter((line) => line !== forecastShift) : delta} onUndo={() => edit.stepHistory("undo")} />
          {edit.drawNote && (
            <DrawSummary
              result={edit.drawNote}
              nameOf={nameOf}
              supporterIsNew={(team) => {
                const key = draft.slots.find((s) => s.team === team && s.position === "support")?.key;
                return key !== undefined && supportCountOf(draft, key, ctx) === 0;
              }}
            />
          )}
        </div>
        <div className="prep-tools-col">
          {twoColumns && shuffle}
          {forecast && (
            <ForecastSection
              forecast={forecast}
              nameOf={nameOf}
              balance={balance}
              tiers={tiers}
              previousBalance={previousBalance}
              placementGames={ratingOptions.placementGames}
              start={ratingOptions.start}
              splitRanks={splitRanks}
              barShownAbove={summary !== null && forecast.reliable}
            />
          )}
          <ConstraintsSection draft={draft} edit={edit} />
          <SeriesSection draft={draft} snapshot={app.snapshot} update={update} app={app} />
        </div>
      </div>

      {!twoColumns && draftTools}

      <ErrorNote error={error} onCheck={start.retryLast} />

      <StickyAction>
        {phone ? (
          // 섞기 버튼은 왼쪽, 시작은 오른쪽에 떨어뜨린다(styles.css .prep-quickbar). 섞으려다 시작을 누르지 않게.
          <div className="prep-quickbar">
            <QuickShuffleButtons edit={edit} lineShuffle={inQuickBar.lineShuffle} />
            {startButton}
          </div>
        ) : twoColumns ? (
          <div className="prep-deskbar">
            {draftTools}
            {startButton}
          </div>
        ) : (
          startButton
        )}
      </StickyAction>

      {edit.candidates && <RecommendDialog draft={draft} candidates={edit.candidates} tierCount={groupWeights.length} edit={edit} />}
      {edit.replacing && edit.selectedKey && (
        <ReplaceDialog selectedKey={edit.selectedKey} others={others} edit={edit} />
      )}
      {lateOpen && (
        <LateDialog
          others={others}
          onClose={() => setLateOpen(false)}
          onPick={(person) => {
            night.addLate(person);
            setLateOpen(false);
            app.setNotice(`${person.name} 님을 쉬는 사람 끝에 넣었어요. 다음 판에 들어와요.`);
          }}
        />
      )}
      {revealOpen && (
        <RevealDialog
          draft={draft}
          nameOf={nameOf}
          forecast={forecast}
          onClose={() => setRevealOpen(false)}
          onStart={() => {
            // 시작 전 확인 창·로그인 창·오류가 준비 화면에 뜨므로 발표를 먼저 닫는다.
            setRevealOpen(false);
            void start.beginStart();
          }}
        />
      )}
      {imageOpen && <DraftImageDialog draft={draft} snapshot={app.snapshot} tiers={tiers} onClose={() => setImageOpen(false)} />}

      {start.needLogin && (
        <LoginDialog
          reason="경기를 저장하려면 로그인이 필요해요."
          onClose={() => start.setNeedLogin(false)}
          onDone={() => {
            start.setNeedLogin(false);
            void start.beginStart(true);
          }}
        />
      )}

      {start.ask && <StartAskDialog draft={draft} ask={start.ask} start={start} busy={busy} error={error} />}
    </div>
  );
}

/**
 * 편성판 위 두 팀 요약 판(2026-12-13, docs/design-mockup/prep-walnut.html): 양 끝에 팀 평균 MMR, 가운데 "126가지 나누기 중
 * MMR 차 1위"와 이전·다음 추천 단추, 아래 예상 승률 막대. 예상 승률 판(오른쪽·아래)까지 내려가지 않고 지금 편성이
 * 얼마나 고른지 먼저 보게 한다. 예전에는 숫자 한 줄(BalanceLine)이었고 %를 쓰지 않았다. 막대를 올리면서도 기록이 적어
 * 보정 전인 예상(forecast.reliable 아님)은 막대를 빼고 숫자만 둔다. 예상이 동전보다 낫지 않던 때의 판단을 그대로 둔다.
 * 단추는 MMR 차 순서로 나누기 전체를 넘기고, 끝에서 처음으로 돌아간다. 화면 읽기 이름은 "이전 추천"·"다음 추천".
 * 폰 폭에서는 CSS(.balance-line)가 "126가지 나누기 중"과 팀 이름 줄을 줄여 편성판이 첫 화면에 더 들어오게 한다.
 */
function BalanceLine(props: {
  rank: SplitRank;
  forecast: DraftForecast;
  /** 막대 아래 한 줄(SwapRow). 막대가 없으면 같이 숨긴다. */
  hint: ReactNode;
  onStep: (step: 1 | -1) => void;
}) {
  const { rank, forecast } = props;
  const ties = rank.ties > 1 ? `(공동 ${rank.ties}개)` : "";
  const blue = forecastBluePercent(forecast);
  const red = FULL_PERCENT - blue;
  const bar = useShareSlide(blue);
  return (
    <section className="balance-line" aria-label="두 팀 요약">
      <div className="bl-row">
        <p className="bl-team side-A">
          <span className="bl-label">● 블루팀</span>
          <span className="bl-avg">
            {shownRating(forecast.teams.A.average)}
            <span className="bl-unit"> 평균 MMR</span>
          </span>
        </p>
        <div className="bl-step">
          <button type="button" className="secondary bl-arrow" aria-label="이전 추천" onClick={() => props.onStep(-1)}>
            <ArrowIcon direction="left" />
          </button>
          <p className="bl-rank" role="status">
            <span className="bl-total">{rank.total}가지 나누기 중</span> MMR 차 {rank.rank}위{ties}
          </p>
          <button type="button" className="secondary bl-arrow" aria-label="다음 추천" onClick={() => props.onStep(1)}>
            <ArrowIcon direction="right" />
          </button>
        </div>
        <p className="bl-team side-B">
          <span className="bl-label">레드팀 ■</span>
          <span className="bl-avg">
            <span className="bl-unit">평균 MMR </span>
            {shownRating(forecast.teams.B.average)}
          </span>
        </p>
      </div>
      {forecast.reliable && (
        <div className="bl-forecast">
          <span className="bl-pct side-A">블루 {blue}%</span>
          <span className="bl-bar" ref={bar} role="img" aria-label={`예상 승률 블루 ${blue}% : 레드 ${red}%`}>
            <span className="bl-fill side-A" style={{ flexGrow: blue }} />
            <span className="bl-fill side-B" style={{ flexGrow: red }} />
          </span>
          <span className="bl-pct side-B">{red}% 레드</span>
        </div>
      )}
      {forecast.reliable && props.hint}
    </section>
  );
}

/**
 * 예상 승률 막대 아래의 한 줄. 무엇을 누르든 이 자리의 글만 바뀌고 높이는 그대로라 아래 편성판이 밀리지 않는다
 * (13-prep-board.css .swap-row의 고정 높이). 사람을 고른 동안은 칸마다 뜬 %가 무엇인지, 그 밖에는 두 사람만 바꿔
 * 비슷해지는 길을 알려 준다. 권하는 짝의 조건은 swapHints.ts evenSwap에 있다.
 */
function SwapRow(props: {
  forecast: DraftForecast;
  /** 고른 사람 이름. 고르지 않았으면 null. */
  pickedName: string | null;
  suggestion: EvenSwap | null;
  /** 직전 편성의 블루 예상 승률. 방금 바뀌지 않았으면 null. */
  previousPercent: number | null;
  nameOf: (key: string) => string;
  onSwap: (swap: EvenSwap) => void;
}) {
  const { pickedName, suggestion, previousPercent, nameOf } = props;
  const blue = forecastBluePercent(props.forecast);
  if (pickedName) {
    return (
      <p className="swap-row">
        <span className="swap-row-text">{pickedName} 님과 바꿨을 때 블루 승률이 칸마다 보여요.</span>
      </p>
    );
  }
  if (suggestion) {
    return (
      <div className="swap-row">
        <p className="swap-row-text">
          <span className="swap-pair">
            {nameOf(suggestion.blueKey)} ↔ {nameOf(suggestion.redKey)}
          </span>{" "}
          <span className="nowrap">
            블루 {blue}% → {suggestion.bluePercent}%
          </span>
        </p>
        <button
          type="button"
          className="secondary"
          aria-label={`${nameOf(suggestion.blueKey)} 님과 ${nameOf(suggestion.redKey)} 님 바꾸기`}
          onClick={() => props.onSwap(suggestion)}
        >
          바꾸기
        </button>
      </div>
    );
  }
  const verdict = isEvenForecast(props.forecast) ? "두 팀이 팽팽해요." : "두 사람만 바꿔서는 더 비슷해지지 않아요.";
  return (
    <p className="swap-row">
      <span className="swap-row-text">
        {verdict}
        {previousPercent !== null && (
          <span className="nowrap">
            {" "}
            직전 블루 {previousPercent}% → {blue}%
          </span>
        )}
      </span>
    </p>
  );
}

/**
 * 편성이 바뀌면 예상 승률 막대의 경계가 앞 비율에서 새 비율로 옮겨 간다. 폭은 바로 새 값이고 두 칸을 양 끝에서 scaleX로만
 * 늘이고 줄인다(13-prep-board.css .bl-fill의 transform-origin). 두 칸의 합이 늘 100이라 움직이는 동안에도 틈이 없다.
 */
function useShareSlide(blue: number) {
  const bar = useRef<HTMLSpanElement>(null);
  const shown = useRef(blue);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = blue;
    if (before === blue || !bar.current || prefersStill()) return;
    const stretch = (side: string, from: number, to: number) => {
      // 0%인 칸은 폭이 없어 늘일 것도 없다.
      if (to > 0) bar.current!.querySelector(side)!.animate([{ transform: `scaleX(${from / to})` }, { transform: "none" }], ROW_SLIDE);
    };
    stretch(".side-A", before, blue);
    stretch(".side-B", FULL_PERCENT - before, FULL_PERCENT - blue);
  }, [blue]);
  return bar;
}

/** 요약 판 단추의 화살표(16px, 선 1.5px). 글자 ◀▶는 기기에 따라 그림 문자로 그려져 쓰지 않는다. */
function ArrowIcon(props: { direction: "left" | "right" }) {
  return (
    <svg className="bl-arrow-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={props.direction === "left" ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} />
    </svg>
  );
}

/**
 * 쉬던 사람이 들어간 초안의 안내 줄 첫 문장.
 * "3경기 · 오늘 온 12명 중 10명이에요. 쉬던 호두알·잣송이가 들어갔어요: 호두알은 도토리 대신 블루 미드, 잣송이는 …."
 * 자리(블루 미드)는 들어온 사람이 새로 맡은 자리다. 예전 "도토리(블루 미드) 자리에"는 도토리가 원래 미드였던 것처럼 읽혔다.
 */
function nightLine(note: NonNullable<NightDraft["night"]>, poolSize: number | undefined): string {
  const ins = note.swaps.map((s) => s.inName).join("·");
  const seats = note.swaps
    .map(
      (s) =>
        `${s.inName}${josa(s.inName, ["은", "는"])} ${s.outName} 대신 ${s.team === "A" ? "블루" : "레드"} ${POSITION_LABEL[s.position]}`,
    )
    .join(", ");
  const last = note.swaps[note.swaps.length - 1]!.inName;
  return `${note.matchNo}경기 · 오늘 온 ${poolSize ?? note.poolSize}명 중 10명이에요. 쉬던 ${ins}${josa(last, ["이", "가"])} 들어갔어요: ${seats}.`;
}

/** 안내 줄 끝에 붙는 문장: 다른 기기에서 넣은 사람을 명단에 더한 것, 지난 경기의 팀 조건을 이어 온 것. */
function nightExtra(draft: NightDraft): string {
  const note = draft.night;
  if (!note) return "";
  let text = "";
  if (note.addedNames.length > 0) text += ` 다른 기기에서 넣은 ${note.addedNames.join("·")} 님을 오늘 명단에 더했어요.`;
  if (note.carried > 0) text += ` 지난 경기의 팀 조건 ${note.carried}개를 이어 왔어요.`;
  return text;
}
