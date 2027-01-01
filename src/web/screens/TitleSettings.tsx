import { useState } from "react";
import { placementGamesOf } from "../../shared/stats";
import {
  bandRangeText,
  DEFAULT_TITLE_BANDS,
  MAX_TITLE_BANDS,
  MAX_TITLE_NAME_LENGTH,
  parseTitleBands,
  titleBandsOf,
  titleGrade,
} from "../../shared/titles";
import type { Settings, TitleBand } from "../../shared/types";
import { TitleBadge, TitleEmblem } from "../rankBadges";
import { Dialog, ErrorNote } from "../ui";

interface Row {
  name: string;
  minRate: string;
}

function toRows(bands: readonly TitleBand[]): Row[] {
  return [...bands]
    .sort((a, b) => b.minRate - a.minRate)
    .map((b) => ({ name: b.name, minRate: String(b.minRate) }));
}

/**
 * 모임 탭의 칭호 설정. 저장하면 설정 전체를 새 설정 버전으로 남긴다(수정하지 않고 새 행).
 * 가장 낮은 구간은 항상 0%부터라 배치 완료자는 모두 칭호를 하나 받는다.
 * "칭호 쓰지 않기"는 빈 목록으로 저장하며 기본값으로 되돌아가지 않는다. 모두의 칭호가 한 번에 사라져 확인 창을 거친다.
 */
export function TitleSettings(props: {
  settings: Settings;
  busy: boolean;
  /** 마지막 저장 오류. 창 안에서도 보여준다. */
  error: unknown;
  /** 성공하면 true. 실패하면 창과 입력을 그대로 둔다. */
  onSave: (next: Settings, done: string) => Promise<boolean>;
}) {
  const { settings } = props;
  const bands = titleBandsOf(settings);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState(false);

  function parsedRows(current: Row[]) {
    return parseTitleBands(
      current.map((row, i) => ({
        name: row.name,
        // 맨 아래 구간은 나머지 전부다.
        minRate: i === current.length - 1 ? 0 : Number(row.minRate === "" ? NaN : row.minRate),
      })),
    );
  }

  async function save(next: TitleBand[], done: string) {
    if (await props.onSave({ ...settings, titleBands: next }, done)) {
      setRows(null);
      setMessage(null);
      setTurningOff(false);
    }
  }

  return (
    <section aria-label="칭호">
      <h2>칭호</h2>
      <p className="hint">
        배치를 마친 사람(누적 {placementGamesOf(settings)}경기 이상)에게 누적 승률 구간에 따라 붙어요. 시즌·연도
        범위를 바꿔도 바뀌지 않아요.
        {settings.titleBands === undefined && " 지금 이름은 임시 기본값이에요."}
      </p>
      {bands.length === 0 ? (
        <p>칭호를 쓰지 않아요.</p>
      ) : (
        <ul className="list">
          {bands.map((band, i) => (
            <li key={band.minRate} className="list-row static">
              <TitleBadge name={band.name} grade={titleGrade(i, bands.length)} />
              <span className="hint">{bandRangeText(bands, i)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="button-row">
        <button
          type="button"
          className="secondary"
          disabled={props.busy}
          onClick={() => {
            setRows(toRows(bands.length > 0 ? bands : DEFAULT_TITLE_BANDS));
            setMessage(null);
          }}
        >
          칭호 바꾸기
        </button>
        {bands.length > 0 && (
          <button
            type="button"
            className="link"
            disabled={props.busy}
            onClick={() => setTurningOff(true)}
          >
            칭호 쓰지 않기
          </button>
        )}
      </div>

      {turningOff && (
        <Dialog title="칭호 쓰지 않기" onClose={() => setTurningOff(false)}>
          <p>
            모든 사람의 칭호가 모든 화면에서 사라져요.{" "}
            {settings.titleBands === undefined
              ? "'칭호 바꾸기'에서 저장하면 다시 쓸 수 있어요."
              : "직접 정한 이름과 구간도 지워져서, 다시 쓰려면 '칭호 바꾸기'에서 새로 적어야 해요."}
          </p>
          <ErrorNote error={props.error} />
          <div className="button-row">
            <button
              type="button"
              className="danger"
              disabled={props.busy}
              onClick={() => void save([], "칭호를 쓰지 않기로 했어요.")}
            >
              칭호 쓰지 않기
            </button>
            <button type="button" className="secondary" disabled={props.busy} onClick={() => setTurningOff(false)}>
              취소
            </button>
          </div>
        </Dialog>
      )}

      {rows && (
        <Dialog title="칭호 바꾸기" onClose={() => setRows(null)}>
          <p className="hint">
            줄마다 칭호 이름과 경계(% 이상)를 적어요. 위에서부터 높은 구간이에요. 경계는 "이상"이라 정확히 65%면 65% 이상 구간이에요. 이름은{" "}
            {MAX_TITLE_NAME_LENGTH}자까지 쓸 수 있어요. 색과 엠블럼은 구간 순서에 따라 정해져요.
          </p>
          <ul className="list title-rows">
            {rows.map((row, i) => {
              const last = i === rows.length - 1;
              const grade = titleGrade(i, rows.length);
              return (
                <li key={i} className="title-row">
                  {/* 색·엠블럼은 구간 순서로 정해진다(고를 수 없다). 미리보기만 보여준다. */}
                  {grade && (
                    <span className={`title-preview grade-${grade}`}>
                      <TitleEmblem grade={grade} />
                    </span>
                  )}
                  {/* 줄마다 보이는 라벨("이름"·"경계"). 읽히는 이름은 몇 번째 줄인지까지 담은 aria-label이고,
                      보이는 낱말이 그 안에 들어 있다(음성 명령으로 "이름"을 불러도 찾는다). */}
                  <label className="title-field title-name">
                    <span className="title-field-label">이름</span>
                    <input
                      aria-label={`${i + 1}번째 칭호 이름`}
                      value={row.name}
                      maxLength={MAX_TITLE_NAME_LENGTH + 4}
                      onChange={(e) =>
                        setRows(rows.map((r, k) => (k === i ? { ...r, name: e.target.value } : r)))
                      }
                    />
                  </label>
                  {last ? (
                    <span className="title-field">
                      <span className="title-field-label">경계</span>
                      <span className="hint title-rest">나머지</span>
                    </span>
                  ) : (
                    <label className="title-field">
                      <span className="title-field-label">경계</span>
                      <span className="title-min">
                        <input
                          aria-label={`${i + 1}번째 칭호 경계(% 이상)`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={100}
                          step={1}
                          value={row.minRate}
                          onChange={(e) =>
                            setRows(rows.map((r, k) => (k === i ? { ...r, minRate: e.target.value } : r)))
                          }
                        />
                        <span>% 이상</span>
                      </span>
                    </label>
                  )}
                  {rows.length > 1 && (
                    <button
                      type="button"
                      className="link"
                      aria-label={`${i + 1}번째 칭호 빼기`}
                      onClick={() => setRows(rows.filter((_, k) => k !== i))}
                    >
                      빼기
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="button-row">
            {rows.length < MAX_TITLE_BANDS && (
              <button
                type="button"
                className="secondary"
                onClick={() => setRows([{ name: "", minRate: "" }, ...rows])}
              >
                맨 위에 구간 더하기
              </button>
            )}
            <button
              type="button"
              className="link"
              onClick={() => setRows(toRows(DEFAULT_TITLE_BANDS))}
            >
              기본값으로 채우기
            </button>
          </div>
          {message && (
            <p className="note error" role="alert">
              {message}
            </p>
          )}
          <ErrorNote error={props.error} />
          <button
            type="button"
            className="primary wide"
            disabled={props.busy}
            onClick={() => {
              const parsed = parsedRows(rows);
              if (!parsed.ok) {
                setMessage(parsed.message);
                return;
              }
              void save(parsed.bands, "칭호를 바꿨어요. 모든 화면에 바로 적용돼요.");
            }}
          >
            {props.busy ? "저장 중" : "저장"}
          </button>
        </Dialog>
      )}
    </section>
  );
}
