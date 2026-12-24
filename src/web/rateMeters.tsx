// 승패를 보여 주는 작은 그림: 최근 승패 글자(FormDots), 가로 막대(Meter·RateBar·WinLossBar), 승·패 수 막대(WinLossCount),
// 승률 고리(RateRing). 요약·랭킹·챔피언 티어·검색·개인 통계·비교·그래프가 쓴다.
import type { CSSProperties } from "react";
import { ratePercent, SMALL_SAMPLE } from "../shared/stats";
import { heatClass, rateHueClass, rateTier } from "./format";

/**
 * 최근 승패. 최근 경기가 왼쪽이고, 칸 없이 "승패승" 글자로 쓴다(승은 승리 글자색, 패는 패배 글자색).
 * 색만이 아니라 글자로도 구분하고, 읽는 사람에게는 "최근 5경기 승 패 승…"처럼 읽힌다.
 * 2026-11-17 전에는 색칸이었고 요약 화면 상위 5명만 글자였다. 칸이 줄마다 10개씩 쌓여 랭킹 화면에서 가장 시끄러워 글자로 통일했다.
 */
export function FormDots(props: { results: readonly boolean[]; label?: string }) {
  if (props.results.length === 0) return null;
  return (
    <span className="form-dots">
      <span className="sr-only">{props.label ?? `최근 ${props.results.length}경기`}</span>
      {props.results.map((won, i) => (
        <span key={i} className={won ? "form-dot win" : "form-dot loss"}>
          {won ? "승" : "패"}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// 개인 통계·검색의 작은 그림. 그림은 보조이고 정확한 값은 언제나 옆의 숫자·글자다.
// 그래서 그림은 화면 읽기 프로그램에 읽히지 않게 숨긴다(aria-hidden). 색은 그래프 화면의 .viz-root 값을 쓴다.

export type MeterTone = "rate" | "blue" | "red" | "share";

/**
 * 가로 막대 하나. value는 0~1.
 * tone: rate(승률) · blue/red(진영 색) · share(비중, 중립색). muted면 색 없이 속 빈 막대로 그린다.
 * heat: 승률 3단 클래스(heatClass). 승률 막대만 준다.
 * mid: 50% 기준선.
 */
export function Meter(props: {
  value: number;
  tone?: MeterTone;
  heat?: string;
  mid?: boolean;
  muted?: boolean;
  small?: boolean;
}) {
  const width = Math.max(0, Math.min(1, props.value)) * 100;
  const tone = props.muted ? "muted" : (props.tone ?? "rate");
  const heat = !props.muted && tone === "rate" && props.heat ? ` ${props.heat}` : "";
  return (
    <span className={props.small ? "meter meter-sm viz-root" : "meter viz-root"} aria-hidden="true">
      <span className={`meter-fill tone-${tone}${heat}`} style={{ width: `${width}%` }} />
      {props.mid && <span className="meter-mid" />}
    </span>
  );
}

/**
 * 승률 막대(50% 기준선 포함). 기록이 없으면 빈 막대다.
 * 승률 막대는 승률 3단(heatClass: 높음(55% 이상) 강조색 · 45~54% 주요 글자 · 낮음 보조 글자)을 따르고,
 * SMALL_SAMPLE경기 미만이면 속 빈 막대로 그린다(rateTier·"자료 적음"과 같은 규칙).
 * 진영 막대(blue·red)는 진영을 가리키는 색이라 표본·승률과 관계없이 진영 색을 쓴다.
 */
export function RateBar(props: {
  wins: number;
  games: number;
  tone?: MeterTone;
  small?: boolean;
  /** 승률 3단 대신 승률 여섯 색(rateHueClass, 그래프 분석·요약과 같다). 검색 결과가 쓴다. */
  hued?: boolean;
}) {
  const { wins, games } = props;
  const tone = props.tone ?? "rate";
  return (
    <Meter
      value={games === 0 ? 0 : wins / games}
      tone={tone}
      heat={tone === "rate" ? (props.hued ? rateHueClass(wins, games) : heatClass(wins, games)) : undefined}
      mid
      muted={tone === "rate" && games < SMALL_SAMPLE}
      small={props.small}
    />
  );
}

/** 승·패 비율 막대. 왼쪽이 승(승리 색 채움), 오른쪽이 패(패배 색 테두리만, 속 빈 막대). 가운데 50% 기준선. */
export function WinLossBar(props: { wins: number; losses: number }) {
  const { wins, losses } = props;
  if (wins + losses === 0) return <Meter value={0} mid />;
  return (
    <span className="wl-bar" aria-hidden="true">
      <span className="wl-win" style={{ flexGrow: wins }} />
      <span className="wl-loss" style={{ flexGrow: losses }} />
      <span className="meter-mid" />
    </span>
  );
}

/**
 * 승·패 수 막대의 폭(rem). 숫자가 칸 안에 들어가는지 가늠하는 데만 쓴다. CSS .wl-count-body의 width(7rem)와 같이 바꾼다.
 * 글자와 폭이 모두 rem이라 사용자가 글자를 키워도 비율은 그대로다.
 */
const COUNT_BAR_REM = 7;
/** 14px 숫자 한 자리 폭(rem, 고정폭 숫자 약 0.55em)과 칸 안 좌우 여백·여유의 합(rem). 넉넉하게 잡아야 숫자가 잘리지 않는다. */
const COUNT_DIGIT_REM = 0.5;
const COUNT_PAD_REM = 0.75;

/** 칸(승 또는 패) 안에 숫자를 쓸 만큼 넓은지. 0판이면 칸이 없으므로 밖에 쓴다. */
function countFitsInside(count: number, total: number): boolean {
  return count > 0 && (count / total) * COUNT_BAR_REM >= String(count).length * COUNT_DIGIT_REM + COUNT_PAD_REM;
}

/**
 * 승·패 수 막대(MMR 랭킹 "경기" 열, 챔피언 티어 "판" 열). 768px 이상에서는 승(승리 색)·패(패배 색)를 승패 비율로 나눈 막대에
 * 승 수·패 수를 넣고, 768px 미만에서는 막대 없이 "12승 8패" 글자다(CSS .wl-count-*가 바꾼다).
 * 판이 적어 한쪽 칸이 숫자보다 좁으면 그 숫자는 막대 바깥에 "1승"·"0패"처럼 글자로 둔다(색만으로 읽히지 않게).
 * 칸 안 숫자 색은 --ih-on-win·--ih-on-loss: 다크는 #0f172a(흰 글자는 3.4:1이라 안 됨), 라이트는 흰색이다(theme-contrast.test.ts).
 * 승률 숫자는 옆 열이 따로 보여 주므로 여기서는 수만 다룬다. 50% 기준선은 두지 않는다: 승·패 경계가 이미 비율을 보여 주고,
 * 한쪽만 있는 막대에서는 선이 숫자를 가로질러 지저분했다.
 * 모양은 styles/15-rank-table-extras.css에 있고 그 CSS는 쓰는 두 화면(Ranking·ChampionTier)이 불러온다. 다른 화면에 쓰려면 그 화면도 불러야 한다.
 */
export function WinLossCount(props: { wins: number; losses: number }) {
  const { wins, losses } = props;
  const total = wins + losses;
  const winInside = countFitsInside(wins, total);
  const lossInside = countFitsInside(losses, total);
  return (
    <span className="wl-count">
      <span className="wl-count-text">
        <span>{wins}승</span> <span>{losses}패</span>
      </span>
      <span className="wl-count-graphic">
        <span className="sr-only">
          {wins}승 {losses}패
        </span>
        <span className="wl-count-body" aria-hidden="true">
          {!winInside && <span className="form-dot win">{wins}승</span>}
          <span className="wl-count-bar">
            {wins > 0 && (
              <span className="wl-count-win" style={{ flexGrow: wins }}>
                {winInside && <span className="wl-count-num">{wins}</span>}
              </span>
            )}
            {losses > 0 && (
              <span className="wl-count-loss" style={{ flexGrow: losses }}>
                {lossInside && <span className="wl-count-num">{losses}</span>}
              </span>
            )}
          </span>
          {!lossInside && <span className="form-dot loss">{losses}패</span>}
        </span>
      </span>
    </span>
  );
}

/**
 * 승률 고리(도넛). 채운 호가 승률이고 아래쪽 눈금이 50%다. 가운데에 승률을 크게 적는다.
 * 호와 가운데 숫자는 승률 여섯 색(rateHueClass, 개인별 승률 막대와 같다). 5경기 미만은 색 없이.
 * 숫자는 바로 옆 요약 줄에도 그대로 있으므로 고리 전체를 화면 읽기에서 숨긴다.
 */
export function RateRing(props: { wins: number; games: number }) {
  const { wins, games } = props;
  if (games === 0) return null;
  const rate = wins / games;
  const R = 26;
  const C = 2 * Math.PI * R;
  const arc = (rate * C).toFixed(2);
  const muted = games < SMALL_SAMPLE;
  return (
    <div className="ring viz-root" aria-hidden="true">
      <svg viewBox="0 0 68 68">
        <circle className="ring-track" cx="34" cy="34" r={R} />
        <circle
          className={muted ? "ring-fill tone-muted" : `ring-fill ${rateHueClass(wins, games) || heatClass(wins, games)}`}
          cx="34"
          cy="34"
          r={R}
          strokeDasharray={`${arc} ${C.toFixed(2)}`}
          transform="rotate(-90 34 34)"
          // 호의 길이. 0에서 차오를 때 이만큼 밀어 숨긴 데서 출발한다(17-motion.css motion-fill-ring).
          style={{ "--arc": arc } as CSSProperties}
        />
        <line className="ring-mid" x1="34" x2="34" y1={34 + R - 7} y2={34 + R + 7} />
      </svg>
      <span className="ring-text">
        <strong className={muted ? rateTier(wins, games) : `rate ${rateHueClass(wins, games)}`}>{ratePercent(wins, games)}%</strong>
        <span>승률</span>
      </span>
    </div>
  );
}
