import { Help, InfoTip } from "../../screenKit";
import { useState, type ReactNode } from "react";
import type { RotationContext } from "../../../shared/rotation";
import { TEAMS } from "../../../shared/types";
import { go } from "../../useApp";
import type { PrepEditing } from "./usePrepEditing";

/**
 * 버튼 설명. 버튼의 title 풍선은 터치 화면에서 뜨지 않아 같은 글을 섞기 구역 맨 아래 접힌 "버튼 설명"에 모아 둔다
 * (2026-11-10, 버튼마다 글을 늘리면 폰에서 섞기 버튼이 편성 판에서 멀어진다). 한 곳에서 고치면 둘 다 바뀐다.
 */
const TIP = {
  teamShuffle: "10명을 두 팀으로 새로 나누고 라인도 섞어요. 같은 티어끼리는 양 팀에 고르게 나뉘어요.",
  recommend: "티어 합이 비슷한 편성 3개를 보여 줘요. 골라서 적용해요.",
  lineShuffle: "팀원은 그대로 두고 팀 안에서 라인만 섞어요.",
  fairShuffle: "라인을 섞은 뒤, 팀마다 서포터를 아직 안 간 사람으로 정해요.",
  draw: "팀마다 서포터를 아직 안 간 사람과 맞바꿔요. 나머지 8명은 그대로예요.",
  swapSides: "블루팀 5명과 레드팀 5명을 통째로 맞바꿔요. 라인·고정·서포터는 사람을 따라가요.",
  priority: "사람마다 티어를 정해요(1티어가 가장 잘함). 팀·라인 모두 섞기와 균형 팀 추천이 티어를 봐요.",
  avoid: "사람마다 못 가는 라인을 정해요. 라인을 섞을 때 그 라인을 되도록 피해요.",
  supportCount: "이번 주기에 서포터로 간 횟수. 서폿 돌아가며·서포터만 바꾸기가 이 횟수를 봐요. 누르면 바로 아래에 펼쳐져요.",
  needsReset: "한 팀이 모두 서포터를 배정받았어요. 펼쳐서 초기화할 수 있어요.",
  randomSide: "반반 확률로 블루팀과 레드팀을 맞바꿔요.",
} as const;

/**
 * 휴대폰 아래 고정 줄("이 팀으로 시작" 옆)로 옮긴 섞기 버튼(2026-11-13 사용자 요청). 섞기 구역은 두 팀 상자 아래라
 * 버튼을 누르려고 내리면 팀 상자가 화면 위로 사라져, 누를 때마다 다시 올려 결과를 봐야 했다.
 * 고정 줄에는 설명 없이 눌러도 되는 단순 섞기 둘만 둔다(서포터 관련 버튼은 횟수 안내·초기화 확인이 구역 안에 떠서 구역에 남긴다).
 * 이름을 줄인 것은 360px 폭 한 줄에 시작 버튼까지 들어가게 하려는 것이다. 버튼 설명(TIP)은 구역과 같은 글을 쓴다.
 */
export const QUICK_LABEL = { teamShuffle: "다 섞기", lineShuffle: "라인 섞기" } as const;
/**
 * 이 폭(px) 이하인 폰은 고정 줄에 "다 섞기"와 시작 버튼만 둔다. 버튼 셋(다 섞기·라인 섞기·이 팀으로 시작)과
 * 사이 간격이 한 줄에 들어가려면 화면 폭이 이보다 넓어야 한다(390·360px에서 재어 정함, 바꾸면 그 폭에서 다시 잰다).
 */
export const QUICK_BAR_NARROW_MAX = 349;

export function QuickShuffleButtons(props: { edit: PrepEditing; lineShuffle: boolean }) {
  return (
    <div className="quick-shuffles" role="group" aria-label="빠른 섞기">
      <button type="button" className="secondary" title={TIP.teamShuffle} onClick={props.edit.runTeamShuffle}>
        {QUICK_LABEL.teamShuffle}
      </button>
      {props.lineShuffle && (
        <button type="button" className="secondary" title={TIP.lineShuffle} onClick={() => props.edit.runShuffle(false)}>
          {QUICK_LABEL.lineShuffle}
        </button>
      )}
    </div>
  );
}

/** 휴대폰에서 아래 고정 줄로 옮긴 버튼. 같은 버튼이 두 번 보이지 않게 구역에서는 뺀다. */
type QuickBarPlacement = { teamShuffle: boolean; lineShuffle: boolean };
const NOTHING_IN_QUICK_BAR: QuickBarPlacement = { teamShuffle: false, lineShuffle: false };

/** 서포터 횟수 버튼과 그 아래 펼쳐지는 판(서포터 돌아가며가 꺼져 있으면 없음). */
export type SupportCountToggle = { label: string; open: boolean; needsReset: boolean; onToggle: () => void; panel: ReactNode };

/** "더 보기"를 펼쳐 둔 채 다른 화면에 다녀와도 그대로 두려고 화면 밖에 둔다. 새로 고치면 다시 접힌다. */
let moreOpen = false;

/**
 * 섞기 구역. 매 판 누르는 셋(팀·라인 모두 섞기, 라인만 섞기, 균형 팀 추천)만 앞에 두고 서포터·진영·섞기 기준·넘기기는
 * "더 보기"에 묶는다. 모양이 같은 버튼 열 개가 늘어서 있어 무엇을 눌러야 할지 바로 보이지 않았다.
 * 안내(기피 라인·티어 없음)는 버튼 아래에 띄운다. 위에 두면 연달아 누르던 버튼이 손 밑에서 밀려난다.
 */
export function ShuffleSection(props: {
  ctx: RotationContext;
  edit: PrepEditing;
  inQuickBar?: QuickBarPlacement;
  support?: SupportCountToggle;
  /** 다른 기기로 넘기기 줄(HandoffNote "prep-offer"). */
  handoff: ReactNode;
}) {
  const { ctx, edit, support } = props;
  const quick = props.inQuickBar ?? NOTHING_IN_QUICK_BAR;
  const [open, setOpen] = useState(moreOpen);
  return (
    <section className="prep-tools" aria-label="섞기">
      <h2>섞기</h2>
      <div className="shuffle-main">
        {!quick.teamShuffle && (
          <button type="button" className="secondary shuffle-all" title={TIP.teamShuffle} onClick={edit.runTeamShuffle}>
            팀·라인 모두 섞기
          </button>
        )}
        {!quick.lineShuffle && (
          <button type="button" className="secondary" title={TIP.lineShuffle} onClick={() => edit.runShuffle(false)}>
            라인만 섞기
          </button>
        )}
        <button type="button" className="secondary" title={TIP.recommend} onClick={edit.showRecommendations}>
          균형 팀 추천
        </button>
      </div>
      {edit.avoidNote && (
        <p className="note" role="status">
          {edit.avoidNote}
        </p>
      )}
      {edit.noPriorityNote && (
        <p className="note" role="status">
          티어를 정한 사람이 없어 무작위로 나눴어요.{" "}
          <button type="button" className="link" onClick={() => go("/priority")}>
            티어 배정하기
          </button>
        </p>
      )}
      <details
        className="shuffle-more"
        open={open}
        onToggle={(e) => {
          moreOpen = e.currentTarget.open;
          setOpen(moreOpen);
        }}
      >
        <summary>
          <span>
            더 보기 <span className="shuffle-more-list">{ctx.enabled && "서포터 · "}진영 · 티어 · 기피 라인</span>
            {/* 접혀 있으면 안쪽 버튼의 배지가 보이지 않아 밖에도 알린다. */}
            {!open && support?.needsReset && <span className="badge warn-badge">초기화 필요</span>}
          </span>
        </summary>
        <div className="shuffle-more-body">
          {ctx.enabled && (
            <section className="prep-tools" aria-label="서포터">
              <h3>서포터</h3>
              <div className="button-row">
                <button type="button" className="secondary" title={TIP.fairShuffle} onClick={() => edit.runShuffle(true)}>
                  라인 섞기 + 서폿 돌아가며
                </button>
                <button type="button" className="secondary" title={TIP.draw} onClick={() => edit.runDraw(TEAMS)}>
                  서포터만 바꾸기
                </button>
                {support && (
                  <button
                    type="button"
                    className="secondary"
                    aria-expanded={support.open}
                    aria-controls="support-count-panel"
                    title={TIP.supportCount}
                    onClick={support.onToggle}
                  >
                    {support.label}
                    {support.needsReset && (
                      <span className="badge warn-badge" data-tip={TIP.needsReset}>
                        초기화 필요
                      </span>
                    )}
                  </button>
                )}
              </div>
              {support?.panel}
            </section>
          )}
          <SideSection edit={edit} />
          <ShuffleRules ctx={ctx} edit={edit} support={support} inQuickBar={quick} />
          {props.handoff}
        </div>
      </details>
    </section>
  );
}

/** 섞기 기준 묶음: 티어 배정·기피 라인과 섞기 도움말. 섞기 버튼보다 덜 누르므로 "더 보기" 안에 있다. */
function ShuffleRules(props: { ctx: RotationContext; edit: PrepEditing; support?: SupportCountToggle; inQuickBar: QuickBarPlacement }) {
  const { ctx, edit, support, inQuickBar: quick } = props;
  const hasAvoid = Object.keys(edit.avoidMap).length > 0;
  return (
    <section className="prep-tools" aria-label="섞기 기준">
      <h3>
        섞기 기준{" "}
        <InfoTip label="섞기 기준">
          팀은 MMR이 아니라 티어로 나눠요. 같은 티어끼리 양 팀에 갈라지고, 균형 팀 추천은 티어 점수 합이 가장 비슷한
          편성을 골라요. 티어 미지정인 사람은 정한 사람들의 중간 티어로 쳐요. MMR은 예상 승률에만 써요.
        </InfoTip>
      </h3>
      <div className="button-row">
        <button type="button" className="secondary" title={TIP.priority} onClick={() => go("/priority")}>
          티어 배정
        </button>
        <button type="button" className="secondary" title={TIP.avoid} onClick={() => go("/priority/avoid")}>
          기피 라인
        </button>
      </div>
      {hasAvoid && (
        <p className="hint">
          기피 라인을 정한 사람은 라인을 섞을 때 그 라인을 되도록 피해요. 서폿 돌아가며·서포터만 바꾸기는 서포터 횟수 규칙이
          먼저예요.
        </p>
      )}
      {/* 한 화면에 "도움말"이 여럿이면 낭독기에서 구별되지 않아 구역 이름을 붙이고, 원리·버튼 설명을 하나로 합쳤다.
          묶음은 화면 버튼 줄의 이름(팀을 새로 짜기·팀은 그대로)을 그대로 써서 읽은 버튼을 바로 찾게 한다.
          버튼은 이름(dt, 본문 글자) 아래 설명(dd, 보조 글자)으로 둔다. 모양은 13-prep-board.css .help-groups. */}
      <Help label="섞기 도움말">
        <div className="help-groups">
          <div>
            <h3>기본 규칙</h3>
            <ul>
              <li>고정한 포지션은 어떤 섞기에서도 지켜요.</li>
              <li>잘못 눌렀으면 "직전 편성으로"로 최근 5단계까지 되돌릴 수 있어요.</li>
              <li>티어·기피 라인·서포터 횟수를 정해 두면 섞기가 그에 맞춰요.</li>
            </ul>
          </div>
          <div>
            <h3>섞기</h3>
            <dl>
              <dt>팀·라인 모두 섞기{quick.teamShuffle && ` (아래 '${QUICK_LABEL.teamShuffle}')`}</dt>
              <dd>{TIP.teamShuffle}</dd>
              <dt>라인만 섞기{quick.lineShuffle && ` (아래 '${QUICK_LABEL.lineShuffle}')`}</dt>
              <dd>{TIP.lineShuffle}</dd>
              <dt>균형 팀 추천</dt>
              <dd>{TIP.recommend}</dd>
            </dl>
          </div>
          {ctx.enabled && (
            <div>
              <h3>서포터</h3>
              <dl>
                <dt>라인 섞기 + 서폿 돌아가며</dt>
                <dd>{TIP.fairShuffle}</dd>
                <dt>서포터만 바꾸기</dt>
                <dd>{TIP.draw}</dd>
                {support && (
                  <>
                    <dt>서포터 횟수</dt>
                    <dd>{TIP.supportCount}</dd>
                  </>
                )}
                {support?.needsReset && (
                  <>
                    <dt>초기화 필요</dt>
                    <dd>{TIP.needsReset}</dd>
                  </>
                )}
              </dl>
            </div>
          )}
          <div>
            <h3>진영</h3>
            <dl>
              <dt>진영 바꾸기</dt>
              <dd>{TIP.swapSides}</dd>
              <dt>진영 랜덤</dt>
              <dd>{TIP.randomSide}</dd>
            </dl>
          </div>
          <div>
            <h3>섞기 기준 정하기</h3>
            <dl>
              <dt>티어 배정</dt>
              <dd>{TIP.priority}</dd>
              <dt>기피 라인</dt>
              <dd>{TIP.avoid}</dd>
            </dl>
          </div>
        </div>
      </Help>
    </section>
  );
}

/** 진영 묶음: 통째로 맞바꾸기와 반반 뽑기. 둘 다 두 팀을 맞바꾸는 일이라 한곳에 둔다. */
function SideSection(props: { edit: PrepEditing }) {
  return (
    <section className="prep-tools" aria-label="진영">
      <h3>진영</h3>
      <div className="button-row">
        <button type="button" className="secondary" title={TIP.swapSides} onClick={props.edit.swapTeamSides}>
          진영 바꾸기
        </button>
        <button type="button" className="secondary" title={TIP.randomSide} onClick={props.edit.randomSide}>
          진영 랜덤
        </button>
      </div>
      <Help label="진영 도움말">
        왼쪽이 블루팀, 오른쪽이 레드팀이에요. 결과를 입력할 때 이 진영으로 미리 골라 두고, 실제와 다르면 그때 바꿀 수
        있어요.
      </Help>
    </section>
  );
}
