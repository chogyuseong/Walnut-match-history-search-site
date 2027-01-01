import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// 마지막 모임이 오늘일 때와 3주 전일 때 "오늘" 범위를 부르는 이름과 버튼 순서, 그 밖에 로그인해야 보이는 작은 약속들.
// 경기는 지금 시각으로 저장하고 브라우저 시계만 3주 뒤로 돌린다.

const POSITIONS = ["top", "jungle", "mid", "adc", "support"];
const THREE_WEEKS = 21 * 24 * 60 * 60 * 1000;
const SHOTS = process.env.SHOTS_DIR;

interface Setup {
  groupId: string;
  people: { id: string; name: string }[];
  matches: string[];
}

async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data: path.startsWith("/api/auth/") ? data : { requestId: crypto.randomUUID(), ...data } });
  expect(response.ok(), `${path} → ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

/** 선수01~11이 있고 두 경기를 끝낸 모임. 둘째 경기에 선수01 대신 선수11이 나오면(swapped) 그날 나온 사람이 열한 명이다. */
async function setup(page: Page, name: string, swapped = false): Promise<Setup> {
  const request = page.request;
  await post(request, "/api/auth/fake-login", { subject: `e2e-past-${crypto.randomUUID().slice(0, 8)}` });
  const group = await post(request, "/api/groups", { name });
  const names = Array.from({ length: 11 }, (_, i) => `선수${String(i + 1).padStart(2, "0")}`);
  const people = (await post(request, `/api/groups/${group.id}/participants`, { names })).participants;
  const before = await (await request.get(`/api/groups/${group.id}/snapshot`)).json();
  const settings = await request.put(`/api/groups/${group.id}/settings`, {
    data: {
      requestId: crypto.randomUUID(),
      baseSettingsVersionId: before.group.settingsVersionId,
      settings: { ...before.group.settings, rotationEnabled: false },
    },
  });
  expect(settings.ok()).toBe(true);
  const matches: string[] = [];
  for (const ten of [people.slice(0, 10), swapped ? [people[10], ...people.slice(1, 10)] : people.slice(0, 10)]) {
    const { group: live } = await (await request.get(`/api/groups/${group.id}/snapshot`)).json();
    const { match } = await post(request, `/api/groups/${group.id}/matches/start`, {
      baseLiveVersion: live.liveVersion,
      // 팀 A가 레드라서 저장된 순서대로 늘어놓으면 레드가 먼저 나온다.
      roster: ten.map((p: { id: string }, i: number) => ({ participantId: p.id, team: i < 5 ? "A" : "B", position: POSITIONS[i % 5] })),
      teamASide: "red",
    });
    await post(request, `/api/groups/${group.id}/matches/${match.id}/result`, { baseMatchVersion: match.version, winnerTeam: "A", winnerSide: "red" });
    matches.push(match.id);
  }
  return { groupId: group.id, people, matches };
}

/** 모임 날짜 글자. 해가 바뀌는 3주면 연도가 붙는다. */
function meetingDate(nowMs: number): string {
  const [year, month, day] = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).split("-").map(Number);
  const thisYear = new Date(nowMs).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 4);
  return `${String(year) === thisYear ? "" : `${year}년 `}${month}월 ${day}일`;
}

async function expectNoSideways(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${where} 가로 넘침`).toBeLessThanOrEqual(0);
}

for (const width of [375, 1366]) {
  test(`${width}px 마지막 모임이 3주 전이면 오늘이라고 부르지 않고 참가자 고르기가 먼저다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await setup(page, "지난 모임 이름");
    const now = page.getByRole("region", { name: "지금 할 일" });

    await page.goto("/#/");
    await expect(now.getByRole("heading")).toHaveText("오늘 2경기 확정");
    await expect(now.getByRole("button", { name: "2경기에서 이어 다음 경기 준비" })).toHaveClass(/primary/);
    await page.goto("/#/records");
    await expect(page.locator(".scope-basis")).toContainText("오늘 · 확정 2경기");
    await expect(page.getByRole("heading", { name: "오늘의 결과" })).toBeVisible();

    const later = Date.now() + THREE_WEEKS;
    const date = meetingDate(later);
    await page.clock.setFixedTime(later);
    await page.goto("/#/");
    await page.reload();
    await expect(now.getByRole("heading")).toHaveText("오늘은 아직 경기가 없어요");
    await expect(now).toContainText(`마지막 모임은 ${date}이에요.`);
    const buttons = now.getByRole("button");
    await expect(buttons).toHaveText(["참가자 고르기", `${date} 2경기에서 이어 준비`]);
    await expect(buttons.first()).toHaveClass(/primary/);
    await expect(buttons.last()).toHaveClass(/secondary/);
    for (const button of await buttons.all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const results = page.getByRole("region", { name: `지난 모임 · ${date} 결과` });
    await expect(results.getByRole("button", { name: "지난 모임 요약 공유" })).toBeVisible();
    await expect(results.locator(".match-cards > li").first()).toContainText(date);
    await expect(page.getByRole("button", { name: `${date} 내전 마치기` })).toBeVisible();
    await expectNoSideways(page, "오늘 화면");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/past-today-${width}.png` });

    await results.getByRole("button", { name: "결과 이미지", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "지난 모임 결과 이미지" }).getByRole("img")).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");

    // 범위를 적지 않고 열면 지난 모임이 아니라 전체 기록이다.
    await page.goto("/#/records");
    await expect(page.locator(".scope-basis")).toContainText("전체 누적 · 확정 2경기");

    await page.goto("/#/records?scope=today");
    await page.reload();
    const scope = page.getByRole("group", { name: "범위" }).getByRole("button", { name: /^지난 모임/ });
    await expect(scope).toHaveAttribute("aria-pressed", "true");
    await expect(scope).toHaveText(`지난 모임 · ${date}`);
    await expect(scope.locator(".scope-date")).toBeVisible({ visible: width >= 1200 });
    await expect(page.locator(".scope-basis")).toContainText(`지난 모임 · ${date} · 확정 2경기`);
    await expect(page.getByRole("heading", { name: `지난 모임 · ${date} 결과` })).toBeVisible();
    await expect(page.getByRole("region", { name: "경기 목록" }).locator(".match-cards > li").first()).toContainText(date);
    await expect(page.locator("main")).not.toContainText("오늘");
    await expectNoSideways(page, "기록 화면");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/past-records-${width}.png` });
  });
}

test("새 배열 메서드가 없는 브라우저에서도 오늘 화면과 참가자 고르기가 열린다", async ({ page }) => {
  await page.addInitScript(() => {
    const array = Array.prototype as unknown as Record<string, unknown>;
    for (const name of ["toSorted", "toReversed", "toSpliced", "findLast", "findLastIndex"]) delete array[name];
  });
  await setup(page, "옛 브라우저 모임");
  await page.goto("/#/");
  await expect(page.getByRole("region", { name: "오늘의 결과" }).locator(".match-cards > li")).toHaveCount(2);
  await page.goto("/#/pick");
  await expect(page.getByRole("button", { name: /선수01/ })).toBeVisible();
});

test("참가자 고르기: 마지막 경기 열 명이 그날 나온 사람 전부면 버튼이 하나, 다르면 무엇이 다른지 적는다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await setup(page, "같은 열 명");
  await page.goto("/#/pick");
  await expect(page.getByRole("button", { name: /지난 내전 참가자 그대로 · .+ 10명/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /지난 참가자 불러오기/ })).toHaveCount(0);
  await expect(page.getByText("이번 내전 참가").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("세션");

  await setup(page, "열한 명", true);
  await page.goto("/#/");
  await page.reload();
  await page.goto("/#/pick");
  await expect(page.getByRole("button", { name: /지난 참가자 불러오기 · .+ 마지막 경기 10명/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /지난 내전 참가자 그대로 · .+ 그날 나온 11명/ })).toBeVisible();
  await expectNoSideways(page, "참가자 고르기");
});

test("경기 수정: 교체 창은 블루 탑부터, 승리 팀 수정은 지금 기록을 보여 주고 미리 고르지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const { matches } = await setup(page, "수정 창 모임");
  await page.goto(`/#/m/${matches[0]}`);
  await page.getByRole("button", { name: /참가자 교체/ }).click();
  const swap = page.getByRole("dialog", { name: "참가자 교체" });
  const rows = swap.locator("button.pick-row");
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(0)).toHaveText("블루팀 · 탑 · 선수06");
  await expect(rows.nth(4)).toHaveText("블루팀 · 서폿 · 선수10");
  await expect(rows.nth(5)).toHaveText("레드팀 · 탑 · 선수01");
  for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/swap-375.png` });
  await page.keyboard.press("Escape");

  await page.getByRole("listitem").filter({ hasText: /^승리 팀: / }).getByRole("button", { name: "수정" }).click();
  const winner = page.getByRole("dialog");
  await expect(winner).toContainText("지금 기록: 레드팀 승");
  await expect(winner.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("순위 변동의 이름표가 잘리지 않고, 활동 달력은 최근 달부터 보이며 화면을 옆으로 밀지 않는다", async ({ page }) => {
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#/demo/graphs?scope=all");
    await page.getByRole("button", { name: "순위 변동", exact: true }).click();
    await expect(page.getByText("마지막 점은 지금 MMR 순위예요.")).toBeVisible();
    const cutNames = await page.locator("svg.race").evaluate((svg) => {
      const edge = svg.getBoundingClientRect().right;
      return [...svg.querySelectorAll(".race-name")].filter((t) => t.getBoundingClientRect().right > edge + 0.5).map((t) => t.textContent);
    });
    expect(cutNames).toEqual([]);
    await page.getByRole("button", { name: "활동", exact: true }).click();
    const box = page.locator(".cal-scroll");
    const left = await box.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft);
    expect(Math.abs(left)).toBeLessThanOrEqual(1);
    // 마지막 달 글자가 그림 밖으로 나가 잘리지 않는다.
    const cut = await box.evaluate((el) => {
      const edge = el.querySelector("svg")!.getBoundingClientRect().right;
      return [...el.querySelectorAll("text")].filter((t) => t.getBoundingClientRect().right > edge + 0.5).length;
    });
    expect(cut).toBe(0);
    await expectNoSideways(page, "그래프 분석");
  }
});
