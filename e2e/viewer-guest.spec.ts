import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { pickMyName } from "./pickPerson";

// 가입하지 않은 사람이 모임 링크로 보는 화면: 경기 중 → 경기 사이 → 내전이 끝난 뒤.
// 어느 때나 메뉴 여섯 칸이 있고, 그 경기에 없는 사람도 내 이름을 찾고, 경기가 없을 때 내 티어·최근 승패와 상위 3명이 보인다.

const POSITIONS = ["top", "jungle", "mid", "adc", "support"];
const NAMES = ["호두", "땅콩", "밤송이", "구름빵", "모래성", "징검다리", "단풍잎", "솔방울", "바람개비", "종이배", "눈송이", "주전자"];
/** 배치(10경기)를 넘겨야 티어가 나온다. 사람을 돌려 가며 뛰므로 앞쪽 열 명도 다 채우게 넉넉히 둔다. */
const PLAYED = 12;
const TIER = /(브론즈|실버|골드|플래티넘|다이아)\S* (IV|III|II|I)/;

async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data: { requestId: crypto.randomUUID(), ...data } });
  expect(response.ok(), `${path} → ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

async function openGroup(request: APIRequestContext) {
  await request.post("/api/auth/fake-login", { data: { subject: `e2e-guest-${crypto.randomUUID()}` } });
  const { id } = await post(request, "/api/groups", { name: "호두 내전" });
  const base = `/api/groups/${id}`;
  const { participants } = await post(request, `${base}/participants`, { names: NAMES });
  const snapshot = async () => (await request.get(`${base}/snapshot`)).json();
  const { group } = await snapshot();
  await request.put(`${base}/settings`, {
    data: { requestId: crypto.randomUUID(), baseSettingsVersionId: group.settingsVersionId, settings: { ...group.settings, rotationEnabled: false } },
  });
  /** 앞의 열 명이 뛴다. 눈송이와 주전자는 늘 쉰다. */
  const start = async () =>
    (
      await post(request, `${base}/matches/start`, {
        baseLiveVersion: (await snapshot()).group.liveVersion,
        roster: participants.slice(0, 10).map((p: { id: string }, i: number) => ({ participantId: p.id, team: i < 5 ? "A" : "B", position: POSITIONS[i % 5] })),
        teamASide: "blue",
      })
    ).match;
  const finish = (match: { id: string; version: number }) =>
    post(request, `${base}/matches/${match.id}/result`, { baseMatchVersion: match.version, winnerTeam: "A", winnerSide: "blue" });
  for (let i = 0; i < PLAYED; i++) await finish(await start());
  return { token: group.viewToken as string, start, finish, close: async () => post(request, `${base}/session/close`, { baseLiveVersion: (await snapshot()).group.liveVersion }) };
}

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 모임 링크는 경기 중·경기 사이·끝난 뒤 모두 메뉴와 내 이름 찾기가 있다`, async ({ page, browser }) => {
    const group = await openGroup(page.request);
    const live = await group.start();
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    const guest: Page = await context.newPage();
    const nav = guest.getByRole("navigation", { name: "조회 메뉴" });
    const mine = guest.getByRole("region", { name: "내 자리" });
    const top = guest.getByRole("region", { name: "승률 상위" });
    const look = async (state: string) => {
      await expect(nav.getByRole("button")).toHaveText(["현재 경기", "요약", "검색", "기록", "랭킹", "챔피언"]);
      await expect(nav.getByRole("button", { name: "현재 경기" })).toHaveAttribute("aria-current", "page");
      expect(await guest.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${state} 가로 넘침`).toBe(0);
      if (process.env.SHOTS_DIR) await guest.screenshot({ path: `${process.env.SHOTS_DIR}/guest-${state}-${width}.png`, fullPage: true });
    };

    await guest.goto(`/#/v/${group.token}/live`);
    await expect(guest.getByRole("heading", { name: `${PLAYED + 1}경기 편성` })).toBeVisible();
    await expect(top).toHaveCount(0);
    await look("playing");
    // 목록을 열어도 아래 명단이 밀리지 않는다.
    const teamsAt = async () => (await guest.locator(".teams").boundingBox())!.y;
    const before = await teamsAt();
    await guest.getByRole("combobox", { name: "내 이름 찾기" }).click();
    await expect(guest.getByRole("option")).toHaveCount(NAMES.length);
    expect(await teamsAt()).toBe(before);
    if (process.env.SHOTS_DIR) await guest.screenshot({ path: `${process.env.SHOTS_DIR}/guest-pick-${width}.png` });
    // 쉬는 사람도 자기 이름을 골라 전적으로 간다.
    await pickMyName(guest, "눈송이");
    await expect(mine).toContainText(`눈송이 님은 ${PLAYED + 1}경기 명단에 없어요.`);
    await expect(mine.getByRole("link", { name: "내 전적 보기 →" })).toBeVisible();
    await mine.getByRole("button", { name: "이름 바꾸기" }).click();
    await pickMyName(guest, "호두");
    await expect(mine).toContainText("블루팀 · 탑 · 호두");
    await expect(mine).not.toContainText("최근 승패");

    // 경기 사이: 메뉴의 "현재 경기"로 와도 저절로 바뀌는 편성 화면이다.
    await group.finish(live);
    await nav.getByRole("button", { name: "요약" }).click();
    await expect(guest).toHaveURL(/\/home$/);
    await nav.getByRole("button", { name: "현재 경기" }).click();
    await expect(guest).toHaveURL(/\/live$/);
    await expect(guest.getByRole("heading", { name: `최근 경기 · ${PLAYED + 1}경기 · 블루팀 승` })).toBeVisible();
    await expect(mine).toContainText(`호두 님 · ${PLAYED + 1}경기 블루팀 승 · 내 팀 승리`);
    await expect(mine).toContainText(TIER);
    await expect(mine.locator(".form-dots")).toBeVisible();
    await expect(top.getByRole("listitem")).toHaveCount(3);
    await look("waiting");

    // 내전이 끝난 뒤: 제목에 이긴 팀이 나온다.
    await group.close();
    await guest.reload();
    await expect(guest).toHaveURL(/\/now$/);
    await expect(guest.getByRole("heading", { name: `${PLAYED + 1}경기 · 블루팀 승` })).toBeVisible();
    await expect(mine).toContainText("호두 님 · 블루팀 · 탑 · 승리");
    await expect(mine).toContainText(TIER);
    await expect(top.getByRole("listitem")).toHaveCount(3);
    await look("closed");
    await top.getByRole("listitem").first().getByRole("button").click();
    await expect(guest).toHaveURL(/\/p\//);
    await context.close();
  });
}
