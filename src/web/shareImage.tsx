import { useEffect, useState } from "react";
import type { Draft } from "../shared/draft";
import { dayRecords } from "../shared/insights";
import { awardTitle, awardWinnersText, type SeasonSummary } from "../shared/seasonAwards";
import type { SessionSummary } from "../shared/sessionSummary";
import { ratingDivisionOf, ratingTierOf } from "../shared/rating";
import { isCounted, latestDay, ratePercent, safeTimeZone } from "../shared/stats";
import type { TitleGrade } from "../shared/titles";
import { sideOfTeam, type MatchView, type Snapshot, type Team } from "../shared/types";
import { formatDate, formatRange, formatTime, nameMap, POSITION_LABEL, teamName, teamRoster, teamsBlueFirst, winnerText } from "./format";
import { TIER_EMBLEM_PARTS, TITLE_EMBLEMS } from "./rankBadges";
import { Dialog } from "./ui";

/**
 * 결과 이미지(PNG). 서버 없이 이 기기에서 canvas로 그린다.
 * 넣는 것: 모임 이름, 날짜, 경기 번호, 팀 명단·포지션, 승리 팀, 진영, 개인 승패. 편성 이미지에는 랭킹에 공개된 내전 티어와 칭호도 넣는다.
 * 넣지 않는 것: 운영자가 정한 1~5티어·가중치·모임 링크(토큰)·라이엇 로고와 게임 이미지.
 * 색은 지금 고른 테마의 토큰 값을 읽어 쓴다(새 색을 만들지 않는다).
 */

const WIDTH = 1080;
/**
 * 화면 1px에 해당하는 캔버스 굵기. 1080px 그림은 폰 화면 폭(약 360px)에 맞춰 보이므로 1:3이다.
 * 팀 상자 테두리를 화면처럼 1px로 보이게 할 때 쓴다. 1.5로 그리면 메신저 썸네일로 줄었을 때 0.5px쯤이 되어 흐려진다.
 */
const SCREEN_PX = WIDTH / 360;
const PAD = 56;

interface Palette {
  bg: string;
  surface: string;
  elevated: string;
  text: string;
  muted: string;
  line: string;
  winBg: string;
  winText: string;
  winAccent: string;
  lossBg: string;
  lossText: string;
  lossAccent: string;
  font: string;
}

function palette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string) => style.getPropertyValue(name).trim();
  return {
    bg: v("--ih-bg"),
    surface: v("--ih-panel"),
    elevated: v("--ih-subtle"),
    text: v("--ih-text"),
    muted: v("--ih-text-secondary"),
    line: v("--ih-line"),
    winBg: v("--ih-win-bg"),
    winText: v("--ih-win-text"),
    winAccent: v("--ih-win-accent"),
    lossBg: v("--ih-loss-bg"),
    lossText: v("--ih-loss-text"),
    lossAccent: v("--ih-loss-accent"),
    font: getComputedStyle(document.body).fontFamily,
  };
}

/**
 * 이미지에 쓰는 굵기(setFont에 넘기는 값). 지금 글꼴은 가변 글꼴이라 한 번만 받아도 모든 굵기가 되지만,
 * 글꼴을 굵기별 파일로 바꾸거나 기기에 깔린 정적 Pretendard가 쓰여도 맞도록 굵기마다 부른다(같은 파일은 한 번만 받는다).
 */
const IMAGE_WEIGHTS = ["400", "500", "600"];

/**
 * 첫 번째 그리기(글자 모으기) 중이면 캔버스에 쓰거나 잰 글자를 여기에 모은다. 아니면 null.
 * 화면 글꼴은 글자 범위별 조각(public/fonts/)이라, 화면에 아직 안 나온 글자(다른 사람 이름 등)는 조각을 받지 않은 상태다.
 * 캔버스는 받지 않은 조각의 글자를 기다려 주지 않고 기기 글꼴로 찍으므로, 그릴 글자를 먼저 알아내 그 조각을 받는다.
 */
let collectedText: string[] | null = null;

/**
 * 그리기를 두 번 한다. 처음엔 쓰는 글자만 모으고(그림은 버림), 그 글자의 글꼴 조각을 받은 뒤 다시 그린다.
 * paint는 같은 입력에 같은 그림을 그리는 동기 함수여야 한다(두 번 부르므로 밖의 상태를 바꾸지 않는다).
 * 글꼴을 못 받으면 기기 글꼴(한글 포함)로 그린다.
 */
async function paintWithFonts(paint: (p: Palette) => HTMLCanvasElement): Promise<Blob> {
  const p = palette();
  if (document.fonts) {
    const text: string[] = [];
    collectedText = text;
    try {
      paint(p);
    } finally {
      collectedText = null;
    }
    // 글자를 한 번씩만 넘긴다(긴 시상 문구도 글자 종류는 수백 개를 넘지 않는다).
    const chars = [...new Set(text.join(""))].join("");
    try {
      await Promise.all(IMAGE_WEIGHTS.map((w) => document.fonts.load(`${w} 32px ${p.font}`, chars)));
    } catch {
      // 글꼴을 못 불러와도 기기 글꼴로 그린다.
    }
  }
  return toBlob(paint(p));
}

/** 너비를 넘으면 말줄임표로 자른다. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const chars = [...text];
  while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop();
  return `${chars.join("")}…`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setFont(ctx: CanvasRenderingContext2D, p: Palette, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${p.font}`;
}

function newCanvas(height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 기기에서는 이미지를 만들 수 없어요.");
  ctx.textBaseline = "middle";
  const collecting = collectedText;
  if (collecting) {
    // 잴 때도 모은다. 말줄임(fit)·줄바꿈은 글꼴 받기 전 기기 글꼴로 재므로 실제와 자르는 곳이 다를 수 있는데,
    // 자르기 전 전체 글을 먼저 재므로 잘려 나갈 글자까지 모인다.
    const fill = ctx.fillText.bind(ctx);
    const measure = ctx.measureText.bind(ctx);
    ctx.fillText = (...args: Parameters<CanvasRenderingContext2D["fillText"]>) => {
      collecting.push(args[0]);
      fill(...args);
    };
    ctx.measureText = (text: string) => {
      collecting.push(text);
      return measure(text);
    };
  }
  return { canvas, ctx };
}

function drawFooter(ctx: CanvasRenderingContext2D, p: Palette, height: number, group: string, date: string) {
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, height - 92);
  ctx.lineTo(WIDTH - PAD, height - 92);
  ctx.stroke();
  setFont(ctx, p, 600, 30);
  ctx.fillStyle = p.text;
  ctx.textAlign = "left";
  ctx.fillText(fit(ctx, group, WIDTH - PAD * 2 - 260), PAD, height - 48);
  setFont(ctx, p, 500, 26);
  ctx.fillStyle = p.muted;
  ctx.textAlign = "right";
  ctx.fillText(date, WIDTH - PAD, height - 48);
  ctx.textAlign = "left";
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했어요."))), "image/png"),
  );
}

/** 편성 이미지의 이름 옆에 그릴 것. 화면의 두 팀 칸(seatTier.tsx)과 같은 값이고, 칭호는 배치를 마친 사람만 있다. */
export interface DraftMark {
  rating: number;
  placed: boolean;
  title: string | null;
  grade: TitleGrade | null;
}

/** 휘장 도형(48 눈금)과 칭호 도형(24 눈금)의 그림 안 크기. */
const TIER_EMBLEM_SIZE = 56;
const TITLE_EMBLEM_SIZE = 26;

/** 티어 색. 색 토큰은 16-mmr-tier.css가 정하므로 같은 클래스를 잠깐 붙여 읽는다(여기에 따로 적으면 한쪽만 바뀐다). */
function tierColor(key: string): string {
  const probe = document.createElement("span");
  probe.className = `mmr-tier-tone-${key}`;
  document.body.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

/** 이름 앞 휘장. 배치 중이면 화면처럼 "배치"라고 적은 네모를 그린다. x·y는 가운데다. */
function drawTierMark(ctx: CanvasRenderingContext2D, p: Palette, mark: DraftMark, x: number, y: number) {
  const tier = ratingTierOf(mark.rating, mark.placed);
  const half = TIER_EMBLEM_SIZE / 2;
  if (!tier) {
    roundRect(ctx, x - half + 2, y - half + 2, TIER_EMBLEM_SIZE - 4, TIER_EMBLEM_SIZE - 4, 12);
    ctx.fillStyle = p.elevated;
    ctx.fill();
    setFont(ctx, p, 500, 22);
    ctx.fillStyle = p.muted;
    ctx.textAlign = "center";
    ctx.fillText("배치", x, y + 1);
    ctx.textAlign = "left";
    return;
  }
  ctx.save();
  ctx.translate(x - half, y - half);
  ctx.scale(TIER_EMBLEM_SIZE / 48, TIER_EMBLEM_SIZE / 48);
  const color = tierColor(tier.key);
  for (const [layer, d] of TIER_EMBLEM_PARTS[tier.key]) {
    ctx.fillStyle = layer === "inner" ? p.bg : color;
    ctx.globalAlpha = layer.startsWith("wing") ? WING_ALPHA : 1;
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
}
/** 화면의 휘장과 같은 날개 진하기(16-mmr-tier.css). */
const WING_ALPHA = 0.6;

/** 이름 아랫줄: 티어 이름(티어 색)과 칭호(도형 + 이름). 칭호는 목록 줄과 같이 보조 글자색이다(CLAUDE.md 5절). */
function drawTierLine(ctx: CanvasRenderingContext2D, p: Palette, mark: DraftMark, x: number, y: number, right: number) {
  const tier = ratingTierOf(mark.rating, mark.placed);
  if (!tier) return;
  setFont(ctx, p, 500, 22);
  const text = `${tier.short} ${ratingDivisionOf(mark.rating, mark.placed)}`;
  ctx.fillStyle = tierColor(tier.key);
  ctx.fillText(text, x, y);
  if (!mark.title || !mark.grade) return;
  const emblemX = x + ctx.measureText(text).width + 14;
  ctx.save();
  ctx.translate(emblemX, y - TITLE_EMBLEM_SIZE / 2);
  ctx.scale(TITLE_EMBLEM_SIZE / 24, TITLE_EMBLEM_SIZE / 24);
  ctx.lineWidth = 1.8;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = p.muted;
  ctx.stroke(new Path2D(TITLE_EMBLEMS[mark.grade]));
  ctx.restore();
  const titleX = emblemX + TITLE_EMBLEM_SIZE + 4;
  ctx.fillStyle = p.muted;
  ctx.fillText(fitSized(ctx, p, 400, mark.title, right - titleX, 22, 18), titleX, y);
}

/** 팀 상자 하나: 머리(팀·진영·승패)와 5명(포지션·이름). marks가 있으면 이름 앞에 휘장, 아래에 티어와 칭호를 그린다. */
function drawTeamBox(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  match: MatchView,
  team: Team,
  nameOf: (id: string) => string,
  x: number,
  y: number,
  w: number,
  rowH: number,
  marks: ReadonlyMap<string, DraftMark> | null,
) {
  const won = isCounted(match) ? match.winnerTeam === team : null;
  const side = sideOfTeam(team, match.teamASide);
  const h = 72 + rowH * 5 + 16;
  roundRect(ctx, x, y, w, h, 20);
  ctx.fillStyle = p.surface;
  ctx.fill();
  if (side === "blue" || side === "red") {
    ctx.fillStyle = side === "blue" ? p.winBg : p.lossBg;
    ctx.fill();
  }
  // 테두리는 두 팀 모두 같은 굵기의 진영 색(진영을 모르면 중립)이다. 이긴 팀을 강조색 굵은 테두리로 칠하지 않고
  // 머리의 "승리"·"패배" 글자와 이름 굵기로 가른다(CLAUDE.md 5절: 카드 테두리를 강조색으로 칠하지 않는다).
  ctx.lineWidth = SCREEN_PX;
  ctx.strokeStyle = side === "blue" ? p.winAccent : side === "red" ? p.lossAccent : p.line;
  ctx.stroke();

  setFont(ctx, p, 600, 32);
  ctx.fillStyle = side === "blue" ? p.winText : side === "red" ? p.lossText : p.text;
  ctx.fillText(`${team === "A" ? "●" : "■"} ${teamName(team, match.teamASide)}`, x + 24, y + 40);
  if (won !== null) {
    ctx.textAlign = "right";
    setFont(ctx, p, 600, 30);
    ctx.fillStyle = won ? p.text : p.muted;
    ctx.fillText(won ? "승리" : "패배", x + w - 24, y + 40);
    ctx.textAlign = "left";
  }
  let rowY = y + 72 + rowH / 2;
  for (const entry of teamRoster(match, team)) {
    setFont(ctx, p, 600, 24);
    ctx.fillStyle = p.muted;
    const position = entry.position ? POSITION_LABEL[entry.position] : "";
    if (position) ctx.fillText(position, x + 24, rowY);
    ctx.fillStyle = p.text;
    const mark = marks?.get(entry.participantId);
    const markX = position ? x + 84 : x + 24;
    const nameX = mark ? markX + TIER_EMBLEM_SIZE + 12 : position ? x + 104 : x + 24;
    const right = x + w - 24;
    if (mark) {
      drawTierMark(ctx, p, mark, markX + TIER_EMBLEM_SIZE / 2, rowY);
      if (mark.placed) drawTierLine(ctx, p, mark, nameX, rowY + 20, right);
    }
    ctx.fillStyle = p.text;
    const name = fitSized(ctx, p, won ? 600 : 500, nameOf(entry.participantId), right - nameX, 30, 22);
    ctx.fillText(name, nameX, mark?.placed ? rowY - 16 : rowY);
    rowY += rowH;
  }
  return h;
}

/** 팀 상자 한 줄(사람 한 명)의 높이. */
const TEAM_ROW_H = 58;
/** 이름 아래에 티어와 칭호 줄이 붙을 때의 높이. */
const MARKED_ROW_H = 88;
/** 두 팀 상자 사이 간격. */
const TEAM_GAP = 24;

/**
 * 제목·부제목 아래에 두 팀 상자를 나란히 두는 이미지(경기 한 건·오늘의 편성). 두 이미지는 글만 다르고 자리는 같다.
 * 높이: 위 여백 + 제목 줄 150 + 팀 상자(머리 72 + 다섯 줄 + 아래 16) + 사이 48 + 바닥글 110.
 */
function drawTeamsImage(
  p: Palette,
  content: { title: string; subtitle: string; match: MatchView; nameOf: (id: string) => string; group: string; date: string; marks?: ReadonlyMap<string, DraftMark> | null },
): HTMLCanvasElement {
  const marks = content.marks ?? null;
  const rowH = marks ? MARKED_ROW_H : TEAM_ROW_H;
  const boxH = 72 + rowH * 5 + 16;
  const height = PAD + 150 + boxH + 48 + 110;
  const { canvas, ctx } = newCanvas(height);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, WIDTH, height);

  setFont(ctx, p, 600, 56);
  ctx.fillStyle = p.text;
  ctx.fillText(content.title, PAD, PAD + 34);
  setFont(ctx, p, 600, 30);
  ctx.fillStyle = p.muted;
  ctx.fillText(content.subtitle, PAD, PAD + 98);

  const boxW = (WIDTH - PAD * 2 - TEAM_GAP) / 2;
  const top = PAD + 150;
  teamsBlueFirst(content.match.teamASide).forEach((team, i) => {
    drawTeamBox(ctx, p, content.match, team, content.nameOf, PAD + i * (boxW + TEAM_GAP), top, boxW, rowH, marks);
  });
  drawFooter(ctx, p, height, content.group, content.date);
  return canvas;
}

/** 경기 한 건 이미지: 양 팀 명단과 승리 팀. */
export function drawMatchImage(snapshot: Snapshot, match: MatchView): Promise<Blob> {
  return paintWithFonts((p) => {
    const tz = snapshot.group.timezone;
    const winner = match.winnerTeam;
    return drawTeamsImage(p, {
      title: `${match.matchNo}경기`,
      subtitle: winner ? winnerText(winner, match.teamASide, "승리") : "결과 미확정",
      match,
      nameOf: nameMap(snapshot),
      group: snapshot.group.name,
      date: `${formatDate(match.playedAt, tz)} ${formatTime(match.playedAt, tz)}`,
    });
  });
}

/**
 * 편성 이미지(준비 화면, 2026-11-07): 시작 전 편성의 블루팀·레드팀 5명(포지션별 이름), 모임 이름, 날짜.
 * 경기 이미지의 팀 상자(drawTeamBox)를 그대로 쓴다. 승패가 없는 경기 모양으로 넘기므로 승리·패배 표시는 없다.
 * marks(초안 키 → 내전 티어·칭호)는 랭킹에 이미 공개된 값이라 넣는다(2026-12-30 사용자 요청). 배치를 마친 사람이 없는 모임은 null이다.
 * 넣지 않는 것: 운영자가 정한 1~5티어·서포터 횟수·기피 라인·대기자·모임 링크(비공개 정보).
 */
export function drawDraftImage(
  draft: Draft,
  groupName: string,
  timeZone: string,
  marks: ReadonlyMap<string, DraftMark> | null,
): Promise<Blob> {
  return paintWithFonts((p) => {
    const names = new Map(draft.people.map((person) => [person.key, person.name]));
    const nameOf = (key: string) => names.get(key) ?? "";
    const now = new Date().toISOString();
    // 화면의 팀 상자 그리기를 다시 쓰기 위한 계산용 경기 모양. 참가자 ID 자리에 초안 키를 넣는다.
    const shape: MatchView = {
      id: "draft",
      matchNo: 0,
      sessionId: null,
      state: "in_progress",
      source: "live",
      startedAt: null,
      endedAt: null,
      playedAt: now,
      confirmedAt: null,
      winnerTeam: null,
      teamASide: draft.teamASide ?? "blue",
      version: 0,
      roster: draft.slots.map((s) => ({ participantId: s.key, team: s.team, position: s.position })),
    };
    return drawTeamsImage(p, {
      title: "오늘의 편성",
      subtitle: `아직 시작 전 · ${formatTime(now, timeZone)} 기준`,
      match: shape,
      nameOf,
      group: groupName,
      date: formatDate(now, timeZone),
      marks,
    });
  });
}

/** 이름 목록을 너비에 맞춰 여러 줄로 나눈다(이름 중간에서는 끊지 않는다. 한 이름이 너무 길면 자른다). */
function wrapNames(ctx: CanvasRenderingContext2D, names: readonly string[], max: number): string[] {
  const lines: string[] = [];
  let line = "";
  names.forEach((raw, i) => {
    const name = fit(ctx, raw, max - 20) + (i < names.length - 1 ? "," : "");
    const next = line === "" ? name : `${line} ${name}`;
    if (line !== "" && ctx.measureText(next).width > max) {
      lines.push(line);
      line = name;
    } else {
      line = next;
    }
  });
  if (line !== "") lines.push(line);
  return lines;
}

/** 칸에 맞게 글자 크기를 줄인다(최소 크기에서도 넘치면 말줄임표). */
function fitSized(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  weight: number,
  text: string,
  max: number,
  size: number,
  min: number,
): string {
  for (let s = size; s >= min; s -= 2) {
    setFont(ctx, p, weight, s);
    if (ctx.measureText(text).width <= max) return text;
  }
  return fit(ctx, text, max);
}

/** 오늘의 결과 이미지: 확정 경기 목록(경기별 승리 팀 명단)과 개인 승패. 긴 이름은 줄을 바꿔 다섯 명을 모두 싣는다. */
export function drawDayImage(snapshot: Snapshot, matches: readonly MatchView[]): Promise<Blob> {
  return paintWithFonts((p) => {
    const nameOf = nameMap(snapshot);
    const tz = snapshot.group.timezone;
    const confirmed = matches.filter(isCounted).sort((a, b) => a.matchNo - b.matchNo);
    const people = dayRecords(confirmed, nameOf);
    const innerW = WIDTH - PAD * 2;
    const namesW = innerW - 100 - 24;
    const lineH = 30;

    // 먼저 줄 수를 재서 높이를 정한다.
    const measure = newCanvas(1).ctx;
    const layout = confirmed.map((match) => {
      const winner = match.winnerTeam!;
      const loser: Team = winner === "A" ? "B" : "A";
      const names = (team: Team) => teamRoster(match, team).map((r) => nameOf(r.participantId));
      setFont(measure, p, 600, 24);
      const win = wrapNames(measure, names(winner), namesW);
      setFont(measure, p, 500, 24);
      const lose = wrapNames(measure, names(loser), namesW);
      return { match, winner, win, lose, h: 60 + (win.length + lose.length) * lineH + 14 };
    });
    const personRowH = 56;
    const personCols = 2;
    const personRows = Math.ceil(people.length / personCols);
    const height =
      PAD + 150 + 56 + layout.reduce((sum, l) => sum + l.h + 12, 0) + 40 + 56 + personRows * personRowH + 48 + 110;
    const { canvas, ctx } = newCanvas(height);
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, WIDTH, height);

    setFont(ctx, p, 600, 56);
    ctx.fillStyle = p.text;
    const meeting = latestDay(snapshot);
    const past = meeting?.isToday === false;
    ctx.fillText(past ? "지난 모임 결과" : "오늘의 결과", PAD, PAD + 34);
    setFont(ctx, p, 600, 30);
    ctx.fillStyle = p.muted;
    ctx.fillText(`${past ? `${meeting.date} · ` : ""}확정 ${confirmed.length}경기 · 참가 ${people.length}명`, PAD, PAD + 98);

    let y = PAD + 150;
    setFont(ctx, p, 600, 32);
    ctx.fillStyle = p.text;
    ctx.fillText("경기별 결과", PAD, y + 20);
    y += 56;
    for (const { match, winner, win, lose, h } of layout) {
      const side = sideOfTeam(winner, match.teamASide);
      roundRect(ctx, PAD, y, innerW, h, 16);
      ctx.fillStyle = p.surface;
      ctx.fill();
      if (side === "blue" || side === "red") {
        ctx.fillStyle = side === "blue" ? p.winBg : p.lossBg;
        ctx.fill();
      }
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.line;
      ctx.stroke();
      // 왼쪽 막대: 이긴 팀의 진영(미상이면 중립)
      ctx.fillStyle = side === "blue" ? p.winAccent : side === "red" ? p.lossAccent : p.line;
      ctx.fillRect(PAD, y + 8, 8, h - 16);

      setFont(ctx, p, 600, 30);
      ctx.fillStyle = p.text;
      ctx.fillText(`${match.matchNo}경기`, PAD + 28, y + 34);
      setFont(ctx, p, 600, 24);
      ctx.fillStyle = p.muted;
      ctx.fillText(winnerText(winner, match.teamASide), PAD + 160, y + 34);
      ctx.textAlign = "right";
      ctx.fillText(formatTime(match.playedAt, tz), PAD + innerW - 24, y + 34);
      ctx.textAlign = "left";

      let lineY = y + 76;
      setFont(ctx, p, 600, 24);
      ctx.fillStyle = p.text;
      ctx.fillText("승", PAD + 28, lineY);
      setFont(ctx, p, 600, 24);
      for (const text of win) {
        ctx.fillText(text, PAD + 72, lineY);
        lineY += lineH;
      }
      setFont(ctx, p, 600, 24);
      ctx.fillStyle = p.muted;
      ctx.fillText("패", PAD + 28, lineY);
      setFont(ctx, p, 500, 24);
      for (const text of lose) {
        ctx.fillText(text, PAD + 72, lineY);
        lineY += lineH;
      }
      y += h + 12;
    }

    y += 40;
    setFont(ctx, p, 600, 32);
    ctx.fillStyle = p.text;
    ctx.fillText("개인 승패", PAD, y);
    y += 40;
    const colW = (innerW - 24) / personCols;
    people.forEach((row, i) => {
      const col = i % personCols;
      const r = Math.floor(i / personCols);
      const x = PAD + col * (colW + 24);
      const rowY = y + r * personRowH + personRowH / 2;
      if (r % 2 === 0) {
        ctx.fillStyle = p.elevated;
        ctx.fillRect(x, rowY - personRowH / 2 + 4, colW, personRowH - 8);
      }
      drawRecordRow(ctx, p, x, rowY, colW, row.name, row.wins, row.losses);
    });

    const day = confirmed[0] ?? matches[0];
    drawFooter(ctx, p, height, snapshot.group.name, day ? formatDate(day.playedAt, tz) : "");
    return canvas;
  });
}

/**
 * 개인 승패 한 칸: 왼쪽 이름, 오른쪽 "승률% · N승 M패 (G경기)"(전적 표기 규칙). 전적 글 폭을 재고 남은 폭에 이름을 맞춘다.
 */
function drawRecordRow(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  x: number,
  rowY: number,
  colW: number,
  name: string,
  wins: number,
  losses: number,
): void {
  const games = wins + losses;
  const record = `${ratePercent(wins, games)}% · ${wins}승 ${losses}패 (${games}경기)`;
  setFont(ctx, p, 600, 22);
  const recordW = ctx.measureText(record).width;
  ctx.fillStyle = p.text;
  const shown = fitSized(ctx, p, 600, name, Math.max(80, colW - recordW - 48), 26, 18);
  ctx.fillText(shown, x + 16, rowY);
  ctx.textAlign = "right";
  setFont(ctx, p, 600, 22);
  ctx.fillText(record, x + colW - 16, rowY);
  ctx.textAlign = "left";
}

/**
 * 오늘 요약 이미지(2026-11-07): 경기 수·참가 수, 개인 승패(승 많은 순), 서포터를 간 사람, 연승 중인 사람.
 * 집계는 src/shared/sessionSummary.ts, 그리기는 오늘의 결과 이미지의 개인 승패 칸·여러 줄 글 나누기를 그대로 쓴다.
 * 넣지 않는 것: 티어·가중치·기피 라인·서포터 횟수 보정값·모임 링크.
 */
export function drawSessionSummaryImage(
  snapshot: Snapshot,
  summary: SessionSummary,
  dateLabel: string,
): Promise<Blob> {
  return paintWithFonts((p) => {
    const innerW = WIDTH - PAD * 2;
    const lineH = 36;
    const personRowH = 56;
    const personCols = 2;
    const personRows = Math.ceil(summary.people.length / personCols);

    const measure = newCanvas(1).ctx;
    setFont(measure, p, 600, 26);
    const supportText =
      summary.supporters.length > 0 ? summary.supporters.map((s) => `${s.name} ${s.count}번`).join(" · ") : "기록 없음";
    const streakText =
      summary.streaks.length > 0 ? summary.streaks.map((s) => `${s.name} ${s.wins}연승`).join(" · ") : "없음";
    const supportLines = wrapText(measure, supportText, innerW - 48);
    const streakLines = wrapText(measure, streakText, innerW - 48);
    const boxH = (lines: number) => 56 + lines * lineH;

    const height =
      PAD + 150 + 56 + personRows * personRowH + 40 + boxH(supportLines.length) + 12 + boxH(streakLines.length) + 48 + 110;
    const { canvas, ctx } = newCanvas(height);
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, WIDTH, height);

    setFont(ctx, p, 600, 56);
    ctx.fillStyle = p.text;
    ctx.fillText(latestDay(snapshot)?.isToday === false ? "지난 모임 요약" : "오늘 요약", PAD, PAD + 34);
    setFont(ctx, p, 600, 30);
    ctx.fillStyle = p.muted;
    ctx.fillText(
      fit(ctx, `${dateLabel} · 확정 ${summary.games}경기 · 참가 ${summary.people.length}명`, innerW),
      PAD,
      PAD + 98,
    );

    let y = PAD + 150;
    setFont(ctx, p, 600, 32);
    ctx.fillStyle = p.text;
    ctx.fillText("개인 승패 (승 많은 순)", PAD, y + 20);
    y += 56;
    const colW = (innerW - 24) / personCols;
    summary.people.forEach((row, i) => {
      // 승 많은 순서가 위에서 아래로 읽히도록 왼쪽 열을 먼저 채운다.
      const col = Math.floor(i / personRows);
      const r = i % personRows;
      const x = PAD + col * (colW + 24);
      const rowY = y + r * personRowH + personRowH / 2;
      if (r % 2 === 0) {
        ctx.fillStyle = p.elevated;
        ctx.fillRect(x, rowY - personRowH / 2 + 4, colW, personRowH - 8);
      }
      drawRecordRow(ctx, p, x, rowY, colW, row.name, row.wins, row.losses);
    });
    y += personRows * personRowH + 40;

    for (const [title, lines] of [
      ["서포터", supportLines],
      ["연승 중", streakLines],
    ] as const) {
      const h = boxH(lines.length);
      roundRect(ctx, PAD, y, innerW, h, 16);
      ctx.fillStyle = p.surface;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.line;
      ctx.stroke();
      setFont(ctx, p, 600, 26);
      ctx.fillStyle = p.text;
      ctx.fillText(title, PAD + 24, y + 30);
      setFont(ctx, p, 600, 26);
      let lineY = y + 30 + lineH;
      for (const line of lines) {
        ctx.fillText(line, PAD + 24, lineY);
        lineY += lineH;
      }
      y += h + 12;
    }

    drawFooter(ctx, p, height, snapshot.group.name, dateLabel);
    return canvas;
  });
}

/**
 * 시즌 요약 이미지: 요약 숫자와 시상 목록(근거 숫자 포함). 티어·기피 라인·모임 링크는 넣지 않는다.
 * 수상자 글이 길면 줄을 바꿔 모두 싣는다.
 */
export function drawSeasonImage(snapshot: Snapshot, summary: SeasonSummary): Promise<Blob> {
  return paintWithFonts((p) => {
    const nameOf = nameMap(snapshot);
    const innerW = WIDTH - PAD * 2;
    const textW = innerW - 48;
    const lineH = 34;

    const measure = newCanvas(1).ctx;
    setFont(measure, p, 600, 26);
    const rows = summary.awards.map((award) => {
      const text = award.winners.length === 0 ? "해당 없음" : awardWinnersText(award, nameOf);
      return { title: awardTitle(award), lines: wrapText(measure, text, textW), none: award.winners.length === 0 };
    });
    const rowsH = rows.reduce((sum, r) => sum + 56 + r.lines.length * lineH + 12, 0);
    const height = PAD + 150 + 130 + 56 + rowsH + 48 + 110;
    const { canvas, ctx } = newCanvas(height);
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, WIDTH, height);

    setFont(ctx, p, 600, 56);
    ctx.fillStyle = p.text;
    ctx.fillText(fit(ctx, `${summary.label} 요약`, innerW), PAD, PAD + 34);
    setFont(ctx, p, 600, 30);
    ctx.fillStyle = p.muted;
    ctx.fillText(
      `${formatRange(summary.startsOn, summary.endsOn, snapshot.group.timezone)}${summary.ongoing ? " · 진행 중" : ""}`,
      PAD,
      PAD + 98,
    );

    let y = PAD + 150;
    roundRect(ctx, PAD, y, innerW, 110, 16);
    ctx.fillStyle = p.surface;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = p.line;
    ctx.stroke();
    setFont(ctx, p, 600, 30);
    ctx.fillStyle = p.text;
    ctx.fillText(`${summary.games}경기 · 참가 ${summary.participants}명 · 내전 ${summary.days}일`, PAD + 24, y + 36);
    setFont(ctx, p, 600, 24);
    ctx.fillStyle = p.muted;
    const blue = summary.sides.known > 0 ? ratePercent(summary.sides.blueWins, summary.sides.known) : null;
    const busiest = summary.busiestDays[0];
    ctx.fillText(
      fit(
        ctx,
        [
          blue !== null ? `블루 : 레드 승률 ${blue}% : ${100 - blue}%` : "진영 기록 없음",
          busiest ? `가장 많이 한 날 ${busiest.date} (${busiest.games}경기)` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        innerW - 48,
      ),
      PAD + 24,
      y + 78,
    );
    y += 130;

    setFont(ctx, p, 600, 32);
    ctx.fillStyle = p.text;
    ctx.fillText("시상", PAD, y + 20);
    y += 56;
    for (const row of rows) {
      const h = 56 + row.lines.length * lineH;
      roundRect(ctx, PAD, y, innerW, h, 16);
      ctx.fillStyle = p.surface;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.line;
      ctx.stroke();
      setFont(ctx, p, 600, 26);
      ctx.fillStyle = p.text;
      ctx.fillText(row.title, PAD + 24, y + 30);
      setFont(ctx, p, 600, 26);
      ctx.fillStyle = row.none ? p.muted : p.text;
      let lineY = y + 30 + lineH;
      for (const line of row.lines) {
        ctx.fillText(line, PAD + 24, lineY);
        lineY += lineH;
      }
      y += h + 12;
    }

    drawFooter(ctx, p, height, snapshot.group.name, summary.label);
    return canvas;
  });
}

/** 글을 너비에 맞춰 여러 줄로 나눈다(공백에서 끊고, 한 낱말이 너무 길면 글자에서 끊는다). */
function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line === "" ? word : `${line} ${word}`;
    if (ctx.measureText(next).width <= max) {
      line = next;
      continue;
    }
    if (line !== "") lines.push(line);
    let piece = "";
    for (const ch of word) {
      if (ctx.measureText(piece + ch).width > max && piece !== "") {
        lines.push(piece);
        piece = "";
      }
      piece += ch;
    }
    line = piece;
  }
  if (line !== "") lines.push(line);
  return lines.length > 0 ? lines : [""];
}

type ShareState =
  | { kind: "making" }
  | { kind: "ready"; blob: Blob; url: string; canShare: boolean }
  | { kind: "failed"; message: string };

function canShareFile(file: File): boolean {
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * 결과 이미지 창. 만든 이미지를 먼저 보여주고,
 * 파일 공유가 되는 기기는 [공유], 안 되면 [내려받기]를 주요 버튼으로 둔다.
 * 둘 다 안 되면 이미지를 길게 눌러 저장하라고 안내한다(이미지는 항상 보인다).
 */
export function ShareImageDialog(props: {
  title: string;
  fileName: string;
  make: () => Promise<Blob>;
  onClose: () => void;
}) {
  const [state, setState] = useState<ShareState>({ kind: "making" });
  const [message, setMessage] = useState<string | null>(null);
  const { make, fileName } = props;

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    make()
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], fileName, { type: "image/png" });
        setState({ kind: "ready", blob, url, canShare: canShareFile(file) });
      })
      .catch((error: unknown) => {
        if (alive) {
          setState({
            kind: "failed",
            message: error instanceof Error ? error.message : "이미지를 만들지 못했어요.",
          });
        }
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
    // 창을 열 때 한 번만 만든다. 부르는 쪽이 make를 렌더마다 새 함수로 넘기므로 의존성에 넣으면 이미지를 계속 다시 만든다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const downloadable = typeof document !== "undefined" && "download" in document.createElement("a");

  async function share(blob: Blob) {
    const file = new File([blob], fileName, { type: "image/png" });
    try {
      await navigator.share({ files: [file], title: props.title });
      setMessage("공유했어요.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("공유하지 못했어요. 내려받기나 길게 눌러 저장을 써 주세요.");
    }
  }

  function download(url: string) {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setMessage("내려받기를 시작했어요. 안 되면 이미지를 길게 눌러 저장해 주세요.");
  }

  return (
    <Dialog title={props.title} onClose={props.onClose}>
      {state.kind === "making" && <p role="status">이미지를 만드는 중…</p>}
      {state.kind === "failed" && (
        <p className="note error" role="alert">
          {state.message}
        </p>
      )}
      {state.kind === "ready" && (
        <>
          <img className="share-preview" src={state.url} alt={`${props.title} 미리보기`} />
          <p className="hint">
            운영자가 정한 티어와 모임 링크는 이미지에 넣지 않았어요. 버튼이 안 되면 이미지를 길게 눌러(컴퓨터는
            오른쪽 클릭) 저장해 주세요.
          </p>
          <div className="button-row">
            {state.canShare && (
              <button type="button" className="primary" onClick={() => void share(state.blob)}>
                공유
              </button>
            )}
            {downloadable && (
              <button
                type="button"
                className={state.canShare ? "secondary" : "primary"}
                onClick={() => download(state.url)}
              >
                내려받기
              </button>
            )}
          </div>
          {message && (
            <p className="hint" role="status">
              {message}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

/** 파일 이름에 쓸 날짜(모임 시간대). */
export function fileDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: safeTimeZone(timeZone), year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
}
