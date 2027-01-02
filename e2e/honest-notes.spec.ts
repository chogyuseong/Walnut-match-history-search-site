import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// 화면의 안내가 사실과 맞는지: 끝난 모임의 분석(공동 1위·할 수 없는 일 권하지 않기), 진영 승률의 "자료 적음", 티어 6단계의 추천 칩,
// 포지션 수정 줄, 사이트 현황과 메뉴 표시, 검색·로그아웃 문구. 경기는 지금 시각으로 저장하고 브라우저 시계만 3주 뒤로 돌린다.

const POSITIONS = ["top", "jungle", "mid", "adc", "support"];
const THREE_WEEKS = 21 * 24 * 60 * 60 * 1000;
/** wrangler.jsonc SITE_ADMIN_ACCOUNT_IDS의 가짜 로그인 이름. */
const SITE_ADMIN = "e2e-site-admin";
const SHOTS = process.env.SHOTS_DIR;
const WIDTHS = [375, 390, 500, 768, 1366];

async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data: path.startsWith("/api/auth/") ? data : { requestId: crypto.randomUUID(), ...data } });
  expect(response.ok(), `${path} → ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

interface Setup {
  people: { id: string; name: string }[];
  matches: string[];
  viewToken: string;
}

/** 같은 열 명이 팀 그대로 다섯 경기를 한 모임(블루 1승 4패). 티어는 6단계이고 선수01이 1티어, 선수10이 6티어, 나머지는 2티어다. */
async function fiveGames(page: Page): Promise<Setup> {
  const request = page.request;
  await post(request, "/api/auth/fake-login", { subject: `e2e-notes-${crypto.randomUUID().slice(0, 8)}` });
  const group = await post(request, "/api/groups", { name: "안내 점검 모임" });
  const base = `/api/groups/${group.id}`;
  const names = Array.from({ length: 10 }, (_, i) => `선수${String(i + 1).padStart(2, "0")}`);
  const people = (await post(request, `${base}/participants`, { names })).participants;
  const snapshot = async () => (await request.get(`${base}/snapshot`)).json();
  const before = await snapshot();
  const settings = await request.put(`${base}/settings`, {
    data: {
      requestId: crypto.randomUUID(),
      baseSettingsVersionId: before.group.settingsVersionId,
      settings: { ...before.group.settings, rotationEnabled: false },
    },
  });
  expect(settings.ok(), await settings.text()).toBe(true);
  await post(request, `${base}/tiers`, { baseSettingsVersionId: (await snapshot()).group.settingsVersionId, change: "add" });
  await post(request, `${base}/participants/skill-groups`, {
    changes: people.map((p: { id: string }, i: number) => ({
      participantId: p.id,
      skillGroup: i === 0 ? 1 : i === 9 ? 6 : 2,
    })),
  });
  const matches: string[] = [];
  for (let game = 0; game < 5; game++) {
    const { match } = await post(request, `${base}/matches/start`, {
      baseLiveVersion: (await snapshot()).group.liveVersion,
      roster: people.map((p: { id: string }, i: number) => ({ participantId: p.id, team: i < 5 ? "A" : "B", position: POSITIONS[i % 5] })),
      teamASide: "blue",
    });
    const won = game === 0 ? { winnerTeam: "A", winnerSide: "blue" } : { winnerTeam: "B", winnerSide: "red" };
    await post(request, `${base}/matches/${match.id}/result`, { baseMatchVersion: match.version, ...won });
    matches.push(match.id);
  }
  return { people, matches, viewToken: (await snapshot()).group.viewToken };
}

async function expectFits(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${where} 가로 넘침`).toBeLessThanOrEqual(0);
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

const useTheme = (page: Page, theme: "dark" | "light") => page.addInitScript((t) => localStorage.setItem("naejeon.theme", t), theme);
const menu = (page: Page) => page.getByRole("navigation", { name: "주 메뉴" });

for (const theme of ["dark", "light"] as const) {
  test(`끝난 모임의 분석·시즌 요약·개인 통계·비교(${theme})`, async ({ page }) => {
    await useTheme(page, theme);
    const { people, viewToken } = await fiveGames(page);
    await page.clock.setFixedTime(Date.now() + THREE_WEEKS);
    // 모임 링크도 같은 화면을 쓴다.
    for (const [who, base] of [["운영자", "/#"], ["모임 링크", `/#/v/${viewToken}`]] as const) {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto("about:blank");
        await page.goto(`${base}/graphs?scope=today`);
        const where = `${who} ${width}px`;
        const stories = page.getByRole("region", { name: "이번 범위 이야기" });
        await expect(stories).toContainText("외 4명 4연승");
        await expect(stories).toContainText("외 19쌍 같은 팀 5회");
        await expect(stories).not.toContainText("최다 출전");
        const fairness = page.getByRole("region", { name: "섞기 공정성(모임 전체)" });
        await expect(fairness).toContainText("섞기 판단을 하지 않아요(10개부터)");
        await expect(page.locator("main")).not.toContainText(/결과를 빠짐없이|쌓이면/);
        await expect(page.getByRole("region", { name: "분석 요약" }).getByText("자료 적음", { exact: true })).toBeVisible();
        const views = page.getByRole("group", { name: "분석 보기" });
        await views.getByRole("button", { name: "라인 모양" }).click();
        const shape = page.getByRole("region", { name: "라인 모양" });
        await expect(shape).toContainText("한 사람을 고르면 그 사람의 라인별 모양을 보여 줘요");
        await expect(shape.getByRole("img")).toHaveCount(0);
        await expectFits(page, `${where} 분석`);
        await shot(page, `${theme}-${who === "운영자" ? "op" : "link"}-graphs-${width}`);

        await page.goto(`${base}/p/${people[0]!.id}?scope=all`);
        const sides = page.getByRole("region", { name: "진영별" });
        // 블루로만 다섯 경기를 뛰었다. 경기가 없는 레드에는 붙지 않는다.
        await expect(sides.getByRole("listitem").filter({ hasText: "블루" })).toContainText("자료 적음");
        await expect(sides.getByRole("listitem").filter({ hasText: "레드" })).not.toContainText("자료 적음");
        await expectFits(page, `${where} 개인 통계`);
        if (who === "운영자") await shot(page, `${theme}-person-${width}`);

        await page.goto(`${base}/compare/${people[0]!.id}/${people[9]!.id}`);
        // 맞대결이 다섯 경기면 적은 표본이 아니다.
        await expect(page.getByRole("region", { name: "나란히 보기" })).toContainText("4연패 중");
        await expect(page.locator("main")).not.toContainText("우연일 수 있어요");
        await expectFits(page, `${where} 비교`);
      }
      await page.goto(`${base}/season/year/${new Date().getFullYear()}`);
      await expect(page.getByRole("region", { name: "요약", exact: true }).getByText("자료 적음", { exact: true })).toBeVisible();
      await shot(page, `${theme}-${who === "운영자" ? "op" : "link"}-season`);
    }
  });

  test(`추천 칩은 6티어, 포지션 수정은 누를 수 있는 줄(${theme})`, async ({ page }) => {
    await useTheme(page, theme);
    const { matches } = await fiveGames(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/");
    await page.getByRole("button", { name: "5경기에서 이어 다음 경기 준비" }).click();
    await page.getByRole("button", { name: "균형 팀 추천" }).click();
    const recommend = page.getByRole("dialog", { name: "팀 추천" });
    const chips = recommend.getByRole("list", { name: "균형 요약" }).first();
    await expect(chips).toContainText("1티어");
    await expect(chips).toContainText("6티어");
    await expect(chips).not.toContainText("5티어");
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await expectFits(page, `팀 추천 ${width}px`);
      await shot(page, `${theme}-recommend-${width}`);
    }

    await page.goto(`/#/m/${matches[4]}`);
    await page.getByRole("button", { name: "포지션 수정" }).click();
    const edit = page.getByRole("dialog", { name: "포지션 수정" });
    const rows = edit.getByRole("listitem").getByRole("button");
    await expect(rows).toHaveCount(10);
    const fill = (i: number) => rows.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor);
    const panel = await edit.evaluate((el) => getComputedStyle(el).backgroundColor);
    await rows.nth(0).click();
    await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(0, 0);
    // 바탕색은 120ms에 걸쳐 바뀐다.
    await expect.poll(async () => (await fill(0)) === (await fill(1)), "고른 줄과 다른 줄의 바탕").toBe(false);
    expect(await fill(1)).not.toBe(panel);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expectFits(page, `포지션 수정 ${width}px`);
      await shot(page, `${theme}-positions-${width}`);
    }
  });
}

test("사이트 현황 표는 좁은 폰에도 다 보이고, 메뉴에 없는 화면에서는 어느 탭도 켜지지 않는다", async ({ page }) => {
  await post(page.request, "/api/auth/fake-login", { subject: SITE_ADMIN });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/#/admin");
    await expect(page.getByRole("heading", { name: "사이트 현황" })).toBeVisible();
    const scrolls = page.locator(".table-scroll:has(.count-table)");
    await expect(scrolls.first()).toBeVisible();
    for (const box of await scrolls.all()) {
      expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), `${width}px 표 밀림`).toBeLessThanOrEqual(0);
    }
    await expectFits(page, `사이트 현황 ${width}px`);
    await shot(page, `admin-${width}`);
  }
  for (const path of ["admin", "privacy", "no-such-page"]) {
    await page.goto(`/#/${path}`);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(menu(page).locator("[aria-current]"), path).toHaveCount(0);
  }
  for (const path of ["", "pick", "prep", "match"]) {
    await page.goto(`/#/${path}`);
    await expect(menu(page).locator("[aria-current]"), path).toHaveText("오늘");
  }
  // 사이트 운영자가 아니면 오늘 화면이 나오므로 "오늘"이 켜진다.
  await post(page.request, "/api/auth/fake-login", { subject: `e2e-notes-${crypto.randomUUID().slice(0, 8)}` });
  await page.goto("about:blank");
  await page.goto("/#/admin");
  await expect(menu(page).locator("[aria-current]")).toHaveText("오늘");
});

test("기피 라인 제목, 티어 미지정 버튼, 검색 안내, 로그아웃 문구", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await fiveGames(page);
  await page.goto("/#/priority");
  await expect(page).toHaveTitle(/^티어 배정 · /);
  const none = page.getByRole("button", { name: "선수01 미지정", exact: true });
  await expect(none).toHaveText("미지정");
  const box = await none.evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, height: el.clientHeight }));
  expect(box.over).toBeLessThanOrEqual(0);
  expect(box.height, "두 줄로 꺾이지 않는다").toBeLessThan(50);
  await shot(page, "priority-375");
  await page.goto("/#/priority/avoid");
  await expect(page).toHaveTitle(/^기피 라인 · /);

  await page.goto("/#/search");
  await page.getByRole("searchbox").first().fill("527");
  await expect(page.getByText("일치하는 이름이 없어요.")).toContainText("경기는 날짜(11/7)나 메모 글자로 찾아요");
  await shot(page, "search-375");

  const logout = async () => {
    await page.getByRole("banner").getByRole("button", { name: "로그인됨" }).click();
    await page.getByRole("button", { name: "로그아웃", exact: true }).click();
  };
  await page.goto("/#/");
  await logout();
  await expect(page.locator(".toast")).toHaveText(/로그아웃했어요\./);
  await expect(page.locator(".toast")).not.toContainText("편성");
  await shot(page, "logged-out-375");
});
