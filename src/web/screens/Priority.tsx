import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { MAX_AVOID } from "../../shared/avoid";
import { normalizePriority, priorityClasses, priorityLabel, type Priority } from "../../shared/priority";
import {
  balanceCheck,
  changedSuggestions,
  priorityMismatches,
  suggestPriorities,
  type SuggestResult,
  type SuggestRow,
} from "../../shared/priorityReview";
import { ratingOptionsOf } from "../../shared/rating";
import { placementGamesOf, SMALL_SAMPLE } from "../../shared/stats";
import {
  defaultGroupWeights,
  MAX_SKILL_GROUP,
  MIN_TIER_COUNT,
  POSITIONS,
  type ParticipantView,
  type Position,
  type Snapshot,
} from "../../shared/types";
import { changeTierCount, patchParticipant, saveSkillGroups } from "../api";
import { percentText, POSITION_LABEL } from "../format";
import { Help } from "../screenKit";
import { PosLabel } from "../roleIcon";
import { Dialog, ErrorNote, scrollBehavior } from "../ui";
import { go, useAppValue, type AppValue } from "../useApp";

/**
 * 티어 배정(#/priority)과 기피 라인(#/priority/avoid). 로그인한 운영자·공동 운영자만(App.tsx LOGIN_ONLY). 모임 링크에는 없다.
 * 티어: 1~N티어·미지정 칸에 활성 참가자를 보여 주고, 사람마다 버튼으로 칸을 바꾼다. N은 모임 티어 수(2~8)이고
 *   맨 아래 "티어 수" 구역에서 티어를 추가하거나 맨 아래 티어를 제거한다(TierCountSection, 2026-12-13).
 *   저장은 모임 탭과 같은 참가자 수정 API(PATCH …/participants/:id, skillGroup)다. 공개 설정(groupsPublic)은 모임 탭에 있다.
 *   연달아 눌러도 기다리지 않는다. 다시 읽기는 마지막 저장이 끝나고 잠깐 더 누르지 않을 때 한 번(useQueuedSaves).
 *   "기록으로 제안받기"의 여러 명 적용은 일괄 저장 API(POST …/participants/skill-groups) 한 번이다.
 *   "기록으로 제안받기"(MMR 순위로 티어 수만큼 나눈 참고값, 고른 사람만 적용)와 "티어 점검"(지금 티어를 지난 경기에 적용한 계산)이 함께 있다.
 * 기피 라인: 사람마다 탑·정글·미드·원딜·서폿 토글(0~4개). 같은 API의 avoidPositions로 바로 저장한다.
 */
export function PriorityScreen(props: { tab?: "priority" | "avoid" }) {
  const app = useAppValue();
  const snapshot = app.snapshot;
  const tab = props.tab ?? "priority";
  const title = tab === "avoid" ? "기피 라인" : "티어 배정";

  // 측면 요약 판의 "돌아가기" 버튼. 머리의 "← …" 링크와 이름을 다르게 두어 둘이 겹치지 않는다.
  const backTo = app.draft
    ? { path: "/prep", label: "다음 경기 준비로 돌아가기" }
    : { path: "/group", label: "모임으로 돌아가기" };

  const back = app.draft ? (
    <button type="button" className="link" onClick={() => go("/prep")}>
      ← 다음 경기 준비
    </button>
  ) : (
    <button type="button" className="link" onClick={() => go("/group")}>
      ← 모임
    </button>
  );

  const tabs = (
    <div className="segmented priority-tabs" role="tablist" aria-label="티어 또는 기피 라인">
      {(
        [
          ["priority", "티어", "/priority"],
          ["avoid", "기피 라인", "/priority/avoid"],
        ] as const
      ).map(([value, label, path]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={tab === value}
          onClick={() => {
            if (tab !== value) go(path);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (!snapshot) {
    return (
      <div className="screen priority-screen">
        <header className="screen-head sticky-head priority-head">
          {back}
          <h1>{title}</h1>
          {tabs}
        </header>
        <p>아직 참가자가 없어요. 경기를 한 번 시작하거나 참가자를 넣으면 여기서 정할 수 있어요.</p>
      </div>
    );
  }
  const people = snapshot.participants
    .filter((p) => p.status === "active" && !p.mergedInto)
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  // 이번 편성에 든 사람은 표시해 준다(준비 화면에서 들어온 경우 누구를 정해야 하는지 보이게).
  const inDraft = new Set((app.draft?.people ?? []).map((p) => p.participantId).filter((id) => id !== null));

  return (
    <div className="screen priority-screen">
      {/* 머리(뒤로·제목·탭)가 화면을 내려도 따라온다(2026-11-08). 배정한 뒤 위로 올라가지 않아도 되게. */}
      <header className="screen-head sticky-head priority-head">
        {back}
        <h1>{title}</h1>
        {tabs}
      </header>
      {tab === "avoid" ? (
        <AvoidPanel app={app} snapshot={snapshot} people={people} inDraft={inDraft} back={backTo} />
      ) : (
        <PriorityPanel app={app} snapshot={snapshot} people={people} inDraft={inDraft} back={backTo} />
      )}
    </div>
  );
}

interface PanelProps {
  app: AppValue;
  snapshot: Snapshot;
  people: ParticipantView[];
  inDraft: ReadonlySet<string | null>;
  /** 측면 요약 판의 돌아가기 버튼. */
  back: { path: string; label: string };
}

/** 티어 구역의 앵커 id(측면 판에서 누르면 그 구역으로). */
const tierId = (cls: Priority) => `tier-${cls ?? "none"}`;

/**
 * PC(1200px 이상)에서 오른쪽에 따라 내려오는 요약 판(CSS .priority-side, 좁은 화면에서는 숨김).
 * 줄마다 수를 보여 주고 id가 있으면 눌러서 그 구역으로 간다. 맨 아래는 돌아가기.
 */
function PrioritySide(props: {
  label: string;
  rows: { id?: string; label: string; count: number }[];
  back: { path: string; label: string };
}) {
  return (
    <aside className="priority-side" aria-label={props.label}>
      <ul className="priority-counts">
        {props.rows.map((row) => (
          <li key={row.label}>
            {row.id ? (
              <button
                type="button"
                className="priority-jump"
                onClick={() => document.getElementById(row.id!)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })}
              >
                <span>{row.label}</span>
                <strong>{row.count}명</strong>
              </button>
            ) : (
              <span className="priority-jump static">
                <span>{row.label}</span>
                <strong>{row.count}명</strong>
              </span>
            )}
          </li>
        ))}
      </ul>
      {/* 돌아가기는 이동 링크다(주 버튼이 아니다, 2026-11-08 화면 점검). */}
      <button type="button" className="link" onClick={() => go(props.back.path)}>
        {props.back.label}
      </button>
    </aside>
  );
}

/** 마지막 저장이 끝난 뒤 이만큼 더 누르지 않으면 모임 스냅숏을 다시 읽는다(useQueuedSaves). */
const REFRESH_DELAY_MS = 1200;

/**
 * 누른 값을 바로 화면에 보이고(pending) 저장은 뒤에서 보내는 사람별 저장 줄. 티어·기피 라인 패널이 같이 쓴다.
 * - 모임 스냅숏 다시 읽기는 저장이 하나도 남지 않고 REFRESH_DELAY_MS 동안 더 누르지 않았을 때 한 번만 한다.
 *   예전에는 누를 때마다 모임 전체를 다시 읽어 522경기 모임에서 한 명 바꿀 때마다 몇 초씩 기다렸고 D1 하루 읽기 한도도
 *   그만큼 썼다. 저장은 금방 끝나므로 기다림 없이 "남은 저장이 0"만 보면 사람 손 빠르기로는 거의 매번 다시 읽게 된다.
 * - 같은 사람의 저장은 차례로 보낸다. 저장마다 참가자 버전이 1 오르므로 겹쳐 보내면 뒤 요청이 409가 된다.
 *   앞 저장이 도는 동안 같은 사람을 여러 번 누르면 마지막 값만 이어서 보낸다.
 * - 아직 다시 읽지 않은 스냅숏의 버전은 낡았으므로, 이 화면이 저장해 올린 버전(savedVersion)과 큰 쪽을 baseVersion으로 쓴다.
 *   다른 기기가 먼저 고쳤으면 지금처럼 409로 거절되고, 오류를 보인 뒤 다시 읽는다.
 */
function useQueuedSaves<T>(app: AppValue, snapshot: Snapshot, field: "skillGroup" | "avoidPositions") {
  const [pending, setPending] = useState<Record<string, T>>({});
  const [error, setError] = useState<unknown>(null);
  // 저장 줄은 여러 번 그려지는 동안 이어서 돌므로 최신 스냅숏을 ref로 본다.
  const snapshotRef = useRef(snapshot);
  const appRef = useRef(app);
  useEffect(() => {
    snapshotRef.current = snapshot;
    appRef.current = app;
  }, [snapshot, app]);
  // 사람 ID → 그 사람의 저장 줄. 줄이 있으면 저장이 진행 중이고, next는 지금 저장이 끝난 뒤 보낼 값이다.
  const lines = useRef(new Map<string, SaveLine<T>>());
  const savedVersion = useRef(new Map<string, number>());
  const failed = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 다시 읽기를 기다리는 중에 다른 화면으로 가면 그 화면이 낡은 스냅숏을 보지 않게 바로 읽는다.
  useEffect(
    () => () => {
      if (refreshTimer.current === null) return;
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
      void appRef.current.refreshAfterOwnChange();
    },
    [],
  );

  async function refreshNow() {
    refreshTimer.current = null;
    const hadError = failed.current;
    failed.current = false;
    try {
      if (hadError) await appRef.current.refresh();
      else await appRef.current.refreshAfterOwnChange();
    } catch (e) {
      setError(e);
    }
    // 다시 읽는 사이 또 누른 사람이 있으면 지우지 않는다. 그 줄이 끝나면 다시 읽고 그때 지운다.
    if (lines.current.size === 0 && refreshTimer.current === null) setPending({});
  }

  async function drain(id: string, line: SaveLine<T>) {
    while (line.next) {
      const { value, notice } = line.next;
      line.next = undefined;
      const snap = snapshotRef.current;
      const seen = snap.participants.find((p) => p.id === id)?.version;
      const base = seen === undefined ? undefined : Math.max(seen, savedVersion.current.get(id) ?? seen);
      try {
        await patchParticipant(
          { group: snap.group, participants: base === undefined ? [] : [{ id, version: base }] },
          id,
          { [field]: value },
        );
        if (base !== undefined) savedVersion.current.set(id, base + 1);
        appRef.current.setNotice(notice);
      } catch (e) {
        setError(e);
        failed.current = true;
        // 실패한 사람은 다시 읽은 저장 값으로 돌려 보인다. 그 사이 더 누른 값도 버린다.
        line.next = undefined;
        setPending((prev) => {
          const { [id]: _failed, ...rest } = prev;
          return rest;
        });
      }
    }
    lines.current.delete(id);
    if (lines.current.size > 0) return;
    // 실패했으면 기다리지 않고 바로 다시 읽어 저장된 값을 보인다.
    if (failed.current) void refreshNow();
    else refreshTimer.current = setTimeout(() => void refreshNow(), REFRESH_DELAY_MS);
  }

  function save(id: string, value: T, notice: string) {
    setError(null);
    setPending((prev) => ({ ...prev, [id]: value }));
    if (refreshTimer.current !== null) {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    }
    const running = lines.current.get(id);
    if (running) {
      running.next = { value, notice };
      return;
    }
    const line: SaveLine<T> = { next: { value, notice } };
    lines.current.set(id, line);
    void drain(id, line);
  }

  // 저장 줄이 남았거나 마지막 다시 읽기 전이면 pending이 남아 있다("저장 중…" 표시). 저장 줄이 도는 중에 새로 고치면 보내지 못한 값이 사라진다.
  return { pending, error, save, saving: Object.keys(pending).length > 0 };
}

interface SaveLine<T> {
  next?: { value: T; notice: string };
}

/** 좁은 화면에서 티어 버튼이 한 줄에 44px 이상으로 들어가는 칸 수(390px 화면의 카드 안 약 326px 기준). */
const TIER_BUTTONS_ONE_ROW = 6;
/** 넓은 화면에서 칸이 많을 때(7~9칸) 버튼 한 칸 폭. 6칸일 때는 72px(CSS --priority-buttons-width 432px). */
const TIER_BUTTON_NARROW_PX = 56;

function PriorityPanel({ app, snapshot, people, inDraft, back }: PanelProps) {
  const { pending, error, save, saving } = useQueuedSaves<Priority>(app, snapshot, "skillGroup");
  const [suggesting, setSuggesting] = useState(false);
  // 티어를 누르면 그 사람 줄이 다른 티어 구역으로 옮겨 가며 버튼이 새로 그려져 초점이 문서 처음으로 날아간다.
  // 키보드로 여러 사람을 차례로 고치는 흐름이 끊기므로, 옮겨 간 줄의 같은 버튼(사람 ID·티어로 찾는다)에 다시 둔다.
  const refocus = useRef<{ id: string; tier: string } | null>(null);
  useLayoutEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    document
      .querySelector<HTMLButtonElement>(`button[data-pid="${CSS.escape(target.id)}"][data-tier="${CSS.escape(target.tier)}"]`)
      ?.focus();
  });

  const tierCount = snapshot.group.settings.groupWeights.length;
  const classes = priorityClasses(tierCount);
  const valueOf = (id: string, saved: number | null | undefined): Priority =>
    id in pending ? pending[id]! : normalizePriority(saved, tierCount);
  const buttonsText = `${classes.filter((c) => c !== null).join("·")}·${priorityLabel(null)}`;
  // 버튼이 6칸(5티어 + 미지정)을 넘으면 넓은 화면은 칸을 56px로 좁혀 줄 폭을 늘리고, 좁은 화면은 두 줄로 꺾는다(CSS .tier-many).
  const manyTiers = classes.length > TIER_BUTTONS_ONE_ROW;
  const buttonsWidth = manyTiers
    ? ({ "--priority-buttons-width": `${classes.length * TIER_BUTTON_NARROW_PX}px` } as CSSProperties)
    : undefined;

  return (
    <div className="priority-layout">
      <div className="priority-main">
        <p className="hint">1티어가 가장 잘하는 사람이에요. 사람 옆의 {buttonsText}을 누르면 바로 저장돼요.</p>
      <Help>
        <p>1티어가 가장 잘하는 사람이에요. 같은 티어끼리는 팀·라인 모두 섞기·팀 추천에서 양 팀에 나뉘어요. 미지정은 못하는 사람이 아니라 아직 안 정한 사람이에요.</p>
        <p>사람 옆의 {buttonsText} 중 하나를 누르면 바로 저장돼요. 공식 등급이 아니라 운영 기준이에요. {snapshot.group.settings.groupsPublic ? " 지금 조회자에게도 공개돼 있어요(모임 탭에서 바꿀 수 있어요)." : " 운영자만 봐요."}</p>
      </Help>
        <div className="button-row">
          <button type="button" className="secondary" onClick={() => setSuggesting(true)}>
            기록으로 제안받기
          </button>
        </div>
        <ErrorNote error={error} />
        {saving && <p className="hint priority-saving">저장 중…</p>}
        {people.length === 0 && <p>참가자가 없어요.</p>}
        {classes.map((cls) => {
          const members = people.filter((p) => valueOf(p.id, p.skillGroup) === cls);
          const label = priorityLabel(cls);
          return (
            <section key={label} id={tierId(cls)} className="prep-tools" aria-label={label}>
              <h2>
                {label} <span className="side">{members.length}명</span>
              </h2>
              {members.length === 0 ? (
                <p className="hint">아직 없어요.</p>
              ) : (
                <ul className="list">
                  {members.map((p) => (
                    <li key={p.id} className="list-row static priority-row" style={buttonsWidth}>
                      <span className="name">
                        {p.name}
                        {inDraft.has(p.id) && <span className="tag">이번 편성</span>}
                      </span>
                      <span
                        className={manyTiers ? "segmented tier-many" : "segmented"}
                        role="group"
                        aria-label={`${p.name}의 티어`}
                      >
                        {classes.map((value) => (
                          <button
                            key={priorityLabel(value)}
                            type="button"
                            aria-label={`${p.name} ${priorityLabel(value)}`}
                            aria-pressed={valueOf(p.id, p.skillGroup) === value}
                            data-pid={p.id}
                            data-tier={priorityLabel(value)}
                            onClick={() => {
                              if (valueOf(p.id, p.skillGroup) === value) return;
                              refocus.current = { id: p.id, tier: priorityLabel(value) };
                              save(p.id, value, `${p.name}: ${priorityLabel(value)}`);
                            }}
                          >
                            {value ?? priorityLabel(null)}
                          </button>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        <TierCountSection
          app={app}
          snapshot={snapshot}
          bottomCount={people.filter((p) => valueOf(p.id, p.skillGroup) === tierCount).length}
          saving={saving}
        />
        <PriorityCheck snapshot={snapshot} />
      </div>
      <PrioritySide
        label="티어 요약"
        rows={classes.map((cls) => ({
          id: tierId(cls),
          label: priorityLabel(cls),
          count: people.filter((p) => valueOf(p.id, p.skillGroup) === cls).length,
        }))}
        back={back}
      />
      {suggesting && <SuggestDialog app={app} snapshot={snapshot} onClose={() => setSuggesting(false)} />}
    </div>
  );
}


function rowFacts(row: SuggestRow): string {
  // 제안 기준(MMR)을 맨 앞에, 그 뒤는 다른 화면과 같은 꼴: "MMR 1520 · 승률 · N승 M패 (G경기)"
  return row.games === 0
    ? "경기 없음"
    : `MMR ${row.mmr} · ${percentText(row.wins, row.games)} · ${row.wins}승 ${row.games - row.wins}패 (${row.games}경기)`;
}

/** 기록으로 제안받기: 미리보기 → 고른 사람만 저장. 자동으로 덮어쓰지 않는다. */
function SuggestDialog(props: { app: AppValue; snapshot: Snapshot; onClose: () => void }) {
  const { app, snapshot } = props;
  const placementGames = placementGamesOf(snapshot.group.settings);
  // 창을 연 때의 기록으로 계산해 둔다(적용 중 다시 읽어도 목록이 흔들리지 않게).
  const [result] = useState<SuggestResult>(() =>
    suggestPriorities(
      snapshot.participants,
      snapshot.matches,
      placementGames,
      ratingOptionsOf(snapshot.group.settings).start,
      snapshot.group.settings.groupWeights.length,
    ),
  );
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(changedSuggestions(result).map((r) => r.participantId)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const suggested = result.rows.filter((r) => r.suggested !== null);
  const few = result.rows.filter((r) => r.status === "few-games");

  async function applyChecked() {
    setBusy(true);
    setError(null);
    const targets = suggested.filter((r) => checked.has(r.participantId));
    try {
      // 고른 사람 모두를 요청 한 번으로 저장한다(한 명이라도 그 사이 바뀌었으면 아무도 저장되지 않는다).
      await saveSkillGroups(
        snapshot,
        targets.map((row) => ({ participantId: row.participantId, skillGroup: row.suggested })),
      );
      await app.refreshAfterOwnChange();
      app.setNotice(`${targets.length}명의 티어를 바꿨어요.`);
      props.onClose();
    } catch (e) {
      setError(e);
      void app.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="기록으로 제안받기" onClose={props.onClose}>
      <p className="hint">
        누적 {placementGames}경기 이상인 사람을 MMR 순위로 줄 세워 {snapshot.group.settings.groupWeights.length}등분한 참고값이에요. MMR은 함께 뛴 팀원과
        상대의 세기를 감안해서, 팀을 고르게 짜느라 늘 약한 팀원과 묶인 사람도 승률 50%에 묻히지 않아요.
      </p>
      {!result.ready ? (
        <p className="note" role="status">
          누적 {placementGames}경기 이상인 사람이 {snapshot.group.settings.groupWeights.length}명 이상이어야 제안할 수 있어요. 지금{" "}
          {result.eligible}명이에요.
        </p>
      ) : (
        <>
          <p className="hint">달라지는 사람만 미리 골라 뒀어요. 적용을 눌러야 저장돼요.</p>
          <ul className="list" aria-label="제안 목록">
            {suggested.map((row) => {
              const same = row.suggested === row.current;
              return (
                <li key={row.participantId} className="list-row static">
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={checked.has(row.participantId)}
                      disabled={busy}
                      onChange={(e) =>
                        setChecked((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(row.participantId);
                          else next.delete(row.participantId);
                          return next;
                        })
                      }
                    />
                    <span>
                      <strong>{row.name}</strong> {priorityLabel(row.current)} → {priorityLabel(row.suggested)}
                      {same && <span className="tag">그대로</span>}
                      <br />
                      <span className="hint">{rowFacts(row)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {few.length > 0 && (
        <details>
          <summary>기록이 적어 제안 없음 {few.length}명</summary>
          <ul className="list" aria-label="기록이 적어 제안 없음">
            {few.map((row) => (
              <li key={row.participantId} className="list-row static">
                <span className="name">{row.name}</span>
                <span className="stat">
                  {row.games}경기 · {priorityLabel(row.current)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <ErrorNote error={error} />
      <div className="button-row">
        {result.ready && (
          <button
            type="button"
            className="primary"
            disabled={busy || checked.size === 0}
            onClick={() => void applyChecked()}
          >
            {busy ? "저장 중" : `선택한 ${checked.size}명 적용`}
          </button>
        )}
        <button type="button" className="secondary" onClick={props.onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}

/**
 * 티어 수 구역: "티어 추가"(맨 아래에 한 칸)와 "맨 아래 티어 제거"(그 칸 사람은 바로 위 티어로). 2~8개(사용자 결정).
 * 둘 다 확인 창을 거친다. 확인 창에는 옮겨질 인원과, 가중치를 기본값에서 바꿔 둔 모임이면 기본값으로 돌아간다는 말을 쓴다.
 * 저장은 설정 버전과 사람 옮기기를 한 번에 하는 서버 요청(changeTierCount)이다.
 */
function TierCountSection(props: {
  app: AppValue;
  snapshot: Snapshot;
  /** 맨 아래 티어 인원. 아직 저장 중인 누름까지 반영한 화면 값이다(스냅숏만 보면 방금 누른 사람이 빠진다). */
  bottomCount: number;
  /** 티어 저장이 남아 있으면 추가·제거를 막는다. 서버가 옮길 사람을 정하는 시점과 어긋나지 않게. */
  saving: boolean;
}) {
  const { app, snapshot, bottomCount } = props;
  const weights = snapshot.group.settings.groupWeights;
  const tierCount = weights.length;
  const [asking, setAsking] = useState<"add" | "remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // 비공개 모임의 조회 응답은 가중치가 0이지만 이 화면은 운영자만 오므로 실제 값이다.
  const customWeights = weights.some((w, i) => w !== defaultGroupWeights(tierCount)[i]);

  async function apply(change: "add" | "remove") {
    setBusy(true);
    setError(null);
    try {
      await changeTierCount(snapshot, change);
      await app.refreshAfterOwnChange();
      app.setNotice(
        change === "add"
          ? `${tierCount + 1}티어를 추가했어요.`
          : bottomCount > 0
            ? `${tierCount}티어를 제거하고 ${bottomCount}명을 ${tierCount - 1}티어로 옮겼어요.`
            : `${tierCount}티어를 제거했어요.`,
      );
      setAsking(null);
    } catch (e) {
      setError(e);
      void app.refresh();
    } finally {
      setBusy(false);
    }
  }

  const next = asking === "add" ? tierCount + 1 : tierCount - 1;
  return (
    <section className="prep-tools" aria-label="티어 수">
      <h2>
        티어 수 <span className="side">{tierCount}개</span>
      </h2>
      <p className="hint">
        {MIN_TIER_COUNT}~{MAX_SKILL_GROUP}개까지 둘 수 있어요. 제거는 맨 아래 티어만 하고, 그 티어 사람은 바로 위 티어로
        옮겨져요.
      </p>
      <div className="button-row">
        <button
          type="button"
          className="secondary"
          disabled={tierCount >= MAX_SKILL_GROUP || props.saving}
          onClick={() => setAsking("add")}
        >
          티어 추가
        </button>
        <button
          type="button"
          className="secondary"
          disabled={tierCount <= MIN_TIER_COUNT || props.saving}
          onClick={() => setAsking("remove")}
        >
          맨 아래 티어 제거
        </button>
      </div>
      {tierCount >= MAX_SKILL_GROUP && <p className="hint">티어는 {MAX_SKILL_GROUP}개까지예요.</p>}
      {tierCount <= MIN_TIER_COUNT && <p className="hint">티어는 {MIN_TIER_COUNT}개보다 줄일 수 없어요.</p>}
      {asking && (
        <Dialog title={asking === "add" ? "티어 추가" : "맨 아래 티어 제거"} onClose={() => !busy && setAsking(null)}>
          <p>
            {asking === "add"
              ? `맨 아래에 ${next}티어를 만들어요. 지금 티어에 있는 사람은 그대로예요.`
              : bottomCount > 0
                ? `${tierCount}티어 ${bottomCount}명은 ${next}티어로 옮겨져요.`
                : `${tierCount}티어에는 아무도 없어요.`}
          </p>
          <p className="hint">
            {customWeights
              ? `팀 균형에 쓰는 티어 가중치를 바꿔 둔 모임이에요. ${next}개 기본값(${defaultGroupWeights(next).join("·")})으로 돌아가요.`
              : `팀 균형에 쓰는 티어 가중치는 ${defaultGroupWeights(next).join("·")}(1티어부터)로 다시 매겨져요.`}
          </p>
          <ErrorNote error={error} />
          <div className="button-row">
            <button type="button" className="primary" disabled={busy} onClick={() => void apply(asking)}>
              {asking === "add" ? `${next}티어 추가` : `${tierCount}티어 제거`}
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setAsking(null)}>
              취소
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** 티어 점검: 지금 티어를 지난 확정 경기에 적용해 본 계산. 운영자만 보는 화면이다. */
function PriorityCheck(props: { snapshot: Snapshot }) {
  const { snapshot } = props;
  const balance = useMemo(
    () => balanceCheck(snapshot.participants, snapshot.matches, snapshot.group.settings.groupWeights),
    [snapshot],
  );
  const mismatches = useMemo(
    () =>
      priorityMismatches(
        suggestPriorities(
          snapshot.participants,
          snapshot.matches,
          placementGamesOf(snapshot.group.settings),
          ratingOptionsOf(snapshot.group.settings).start,
          snapshot.group.settings.groupWeights.length,
        ),
      ),
    [snapshot],
  );
  const far = mismatches.filter((m) => m.kind === "far");
  const unset = mismatches.filter((m) => m.kind === "unset");
  return (
    <section className="prep-tools" aria-label="티어 점검">
      <h2>티어 점검</h2>
      <p className="hint">경기 당시의 티어는 저장하지 않아요. 지금 티어를 지난 경기에 적용해 계산한 값이에요.</p>
      <h3>티어 점수 합이 높은 팀이 이긴 비율</h3>
      {balance.small ? (
        <p>
          자료 적음{" "}
          <span className="hint">
            (두 팀 티어 점수 합이 달랐던 경기 {balance.uneven}경기, {SMALL_SAMPLE}경기부터 보여 줘요)
          </span>
        </p>
      ) : (
        <p>
          두 팀 티어 점수 합이 달랐던 {balance.uneven}경기 중 합이 높은 팀이 {balance.higherWon}승 (
          {percentText(balance.higherWon, balance.uneven)})
        </p>
      )}
      <p className="hint">합이 같았던 경기 {balance.even}경기는 빼고 셌어요.</p>
      <h3>티어와 MMR이 어긋나는 사람</h3>
      {far.length === 0 ? (
        <p className="hint">지금 티어와 기록 제안이 2단계 이상 다른 사람은 없어요.</p>
      ) : (
        <ul className="list" aria-label="티어와 MMR이 어긋나는 사람">
          {far.map(({ row }) => (
            <li key={row.participantId} className="list-row static">
              <span className="name">{row.name}</span>
              <span className="stat">
                지금 {priorityLabel(row.current)} · 제안 {priorityLabel(row.suggested)} · {rowFacts(row)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {unset.length > 0 && (
        <>
          <h3>아직 안 정함</h3>
          <ul className="list" aria-label="아직 안 정함">
            {unset.map(({ row }) => (
              <li key={row.participantId} className="list-row static">
                <span className="name">{row.name}</span>
                <span className="stat">
                  제안 {priorityLabel(row.suggested)} · {rowFacts(row)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** 기피 라인: 사람마다 다섯 라인 토글. 누르면 바로 저장. 다섯 개 모두는 고를 수 없다. */
function AvoidPanel({ app, snapshot, people, inDraft, back }: PanelProps) {
  const { pending, error, save, saving } = useQueuedSaves<Position[]>(app, snapshot, "avoidPositions");
  const listOf = (p: ParticipantView): Position[] => pending[p.id] ?? p.avoidPositions ?? [];
  // 본인과 연결한 참가자가 직접 정한 기피 라인(migrations/0019). 운영자가 고치면 표시가 사라진다.
  const selfSet = new Set((snapshot.memberLinks ?? []).filter((l) => l.avoidBySelf).map((l) => l.participantId));

  function toggle(p: ParticipantView, position: Position) {
    const current = listOf(p);
    const on = current.includes(position);
    if (!on && current.length >= MAX_AVOID) {
      app.setNotice(`기피 라인은 ${MAX_AVOID}개까지예요. 한 라인은 갈 수 있어야 해요.`);
      return;
    }
    const next = on
      ? current.filter((x) => x !== position)
      : POSITIONS.filter((x) => x === position || current.includes(x));
    save(
      p.id,
      next,
      next.length === 0 ? `${p.name}: 기피 라인 없음` : `${p.name}: ${next.map((x) => POSITION_LABEL[x]).join("·")} 기피`,
    );
  }

  return (
    <div className="priority-layout">
      <div className="priority-main">
        <Help>
          고른 라인은 라인 섞기(라인만 섞기·팀·라인 모두 섞기·팀 추천 적용·처음 팀 짜기)에서 되도록 피해요. 모두 피할 수
          없으면 가장 적게 어기는 배정을 고르고 알려 줘요. 포지션 고정이 먼저이고, 손으로 자리를 바꾸는 것은 막지
          않아요.
        </Help>
        <p className="hint">
          서폿 돌아가며·서포터만 바꾸기는 서포터 횟수 규칙이 먼저예요. 한 사람에 {MAX_AVOID}개까지, 누르면 바로
          저장돼요. 운영자만 봐요.
        </p>
        <ErrorNote error={error} />
        {saving && <p className="hint priority-saving">저장 중…</p>}
        {people.length === 0 && <p>참가자가 없어요.</p>}
        <ul className="list" aria-label="기피 라인 목록">
          {people.map((p) => {
            const list = listOf(p);
            const full = list.length >= MAX_AVOID;
            return (
              <li key={p.id} className="list-row static priority-row avoid-row">
                <span className="name">
                  {p.name}
                  {inDraft.has(p.id) && <span className="tag">이번 편성</span>}
                  {full && <span className="tag">{MAX_AVOID}개 모두 고름</span>}
                  {selfSet.has(p.id) && <span className="tag">본인이 정함</span>}
                </span>
                <span className="segmented" role="group" aria-label={`${p.name}의 기피 라인`}>
                  {POSITIONS.map((position) => {
                    const on = list.includes(position);
                    const blocked = !on && full;
                    return (
                      <button
                        key={position}
                        type="button"
                        aria-label={`${p.name} ${POSITION_LABEL[position]} 기피`}
                        aria-pressed={on}
                        aria-disabled={blocked || undefined}
                        title={blocked ? `기피 라인은 ${MAX_AVOID}개까지예요.` : undefined}
                        onClick={() => toggle(p, position)}
                      >
                        <PosLabel position={position} />
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <PrioritySide
        label="기피 라인 요약"
        rows={[
          {
            label: "기피 라인 정한 사람",
            count: people.filter((p) => listOf(p).length > 0).length,
          },
          ...POSITIONS.map((position) => ({
            label: `${POSITION_LABEL[position]} 기피`,
            count: people.filter((p) => listOf(p).includes(position)).length,
          })),
        ]}
        back={back}
      />
    </div>
  );
}
