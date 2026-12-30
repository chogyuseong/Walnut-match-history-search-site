// 팀 발표(준비 화면의 "팀 발표" 버튼): 짠 팀을 탑부터 서폿까지 한 라인씩 화면 가득 공개한다. 디스코드 화면 공유나 모니터 하나를
// 같이 볼 때 쓴다. 편성을 읽기만 하고 바꾸거나 저장하지 않는다. 여럿이 보는 화면이라 운영자만 아는 티어는 넣지 않는다.
import { useEffect, useRef, useState } from "react";
import type { Draft } from "../../../shared/draft";
import type { DraftForecast } from "../../../shared/forecast";
import { POSITIONS, type Position, type Team } from "../../../shared/types";
import { POSITION_LABEL } from "../../format";
import { rise } from "../../motionParts";
import { RoleIcon } from "../../roleIcon";
import { Dialog } from "../../ui";
import { prepTeamName } from "./common";
import { ForecastBar } from "./ForecastSection";
import "../../styles/29-team-reveal.css";

/** 몇 라인까지 공개했는지(0~5)를 넘어선 마지막 장면: 두 팀 전체와 예상 승률. */
const FINALE = POSITIONS.length + 1;

export function RevealDialog(props: {
  draft: Draft;
  nameOf: (key: string) => string;
  /** 믿을 수 있을 때만 마지막 장면에 막대를 그린다. */
  forecast: DraftForecast | null;
  onStart: () => void;
  onClose: () => void;
}) {
  const { draft, nameOf, forecast } = props;
  const [step, setStep] = useState(0);
  const next = () => setStep((s) => Math.min(FINALE, s + 1));
  const finale = step === FINALE;

  // 여는 순간과 마지막 장면에서 초점을 아래쪽 버튼에 둔다. 스페이스·엔터만 눌러도 이어진다.
  // 마지막 장면의 그 자리는 "처음부터 다시"다. 연달아 누르다 경기가 시작되면 안 된다.
  const bottomButton = useRef<HTMLButtonElement>(null);
  useEffect(() => bottomButton.current?.focus({ preventScroll: true }), [finale]);
  // 화살표는 창 전체에서 받는다. 빈 곳을 한 번 누르면 초점이 버튼에서 빠져, 안쪽 요소에 달면 그 뒤로 듣지 않는다.
  useEffect(() => {
    const onArrow = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") setStep((s) => Math.min(FINALE, s + 1));
      if (event.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    };
    addEventListener("keydown", onArrow);
    return () => removeEventListener("keydown", onArrow);
  }, []);

  const nameAt = (team: Team, position: Position) => {
    const slot = draft.slots.find((s) => s.team === team && s.position === position);
    return slot ? nameOf(slot.key) : "";
  };
  const lane = POSITIONS[Math.max(0, Math.min(step, POSITIONS.length) - 1)]!;

  return (
    <Dialog title="팀 발표" className="reveal" onClose={props.onClose}>
      <div className="reveal-body">
        {!finale && (
          // 무대 어디를 눌러도 넘어간다. 키보드와 화면 읽기는 아래 버튼을 쓴다. mousedown을 막아야 초점이 그 버튼에 남아
          // 마우스로 누른 다음에도 엔터·스페이스가 이어진다.
          <div className="reveal-stage" onClick={next} onMouseDown={(event) => event.preventDefault()}>
            <Face key={`A${step}`} team="A" name={step > 0 ? nameAt("A", lane) : null} />
            <p className="reveal-lane">
              <RoleIcon position={lane} />
              <span>{POSITION_LABEL[lane]}</span>
            </p>
            <Face key={`B${step}`} team="B" name={step > 0 ? nameAt("B", lane) : null} />
          </div>
        )}
        <p className="sr-only" role="status">
          {step > 0 && !finale && `${POSITION_LABEL[lane]}, ${prepTeamName("A")} ${nameAt("A", lane)}, ${prepTeamName("B")} ${nameAt("B", lane)}`}
          {finale && "두 팀을 모두 공개했어요."}
        </p>

        <div className={finale ? "reveal-sheet full" : "reveal-sheet"}>
          {finale && (
            <p className="reveal-teams" aria-hidden="true">
              <span>● {prepTeamName("A")}</span>
              <span>{prepTeamName("B")} ■</span>
            </p>
          )}
          <ol aria-label="공개한 라인">
            {POSITIONS.map((position, i) => (
              // 마지막 장면으로 바뀔 때 줄을 새로 만들어 위에서부터 차례로 올라오게 한다.
              <li key={finale ? `full-${position}` : position} className={finale ? "rise" : undefined} style={finale ? rise(i) : undefined}>
                <SheetName team="A" name={i < step ? nameAt("A", position) : null} />
                <span className="reveal-sheet-lane">{POSITION_LABEL[position]}</span>
                <SheetName team="B" name={i < step ? nameAt("B", position) : null} />
              </li>
            ))}
          </ol>
          {finale && forecast?.reliable && (
            <div className="reveal-forecast">
              <p>예상 승률</p>
              <ForecastBar forecast={forecast} />
            </div>
          )}
        </div>

        <div className="reveal-actions">
          {finale && (
            <button type="button" className="primary" onClick={props.onStart}>
              이 팀으로 시작
            </button>
          )}
          <button
            ref={bottomButton}
            type="button"
            className={finale ? "secondary" : "primary"}
            onClick={finale ? () => setStep(0) : next}
          >
            {finale ? "처음부터 다시" : step < POSITIONS.length ? `${POSITION_LABEL[POSITIONS[step]!]} 공개` : "두 팀 모두 보기"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** 무대의 한쪽 면. 공개 전 이름은 문서에도 넣지 않는다(화면을 공유하는 동안 새어 나갈 길을 두지 않는다). */
function Face(props: { team: Team; name: string | null }) {
  const blue = props.team === "A";
  return (
    <div className={`reveal-face ${blue ? "blue" : "red"}${props.name === null ? " hidden-name" : ""}`}>
      <span className="reveal-team">{blue ? `● ${prepTeamName("A")}` : `${prepTeamName("B")} ■`}</span>
      {props.name === null ? (
        <span className="reveal-name" aria-label="아직 공개하지 않음">
          ?
        </span>
      ) : (
        <span className={`reveal-name ${blue ? "from-left" : "from-right"}`}>{props.name}</span>
      )}
    </div>
  );
}

function SheetName(props: { team: Team; name: string | null }) {
  return (
    <span className="reveal-sheet-name">
      <span className="sr-only">{prepTeamName(props.team)} </span>
      {props.name ?? <span aria-label="아직 공개하지 않음">?</span>}
    </span>
  );
}
