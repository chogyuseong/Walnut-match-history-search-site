import { expect, test, type Page } from "@playwright/test";

// 예시 모임(#/demo)에서 보는 표시 약속: 블루가 먼저이고 ●는 늘 블루, 비교의 티어 이름, 검색 중 사람 수, 탭 제목, 이름 누르기.
// 110경기는 저장된 팀 A가 레드라서, 팀 순서와 진영 순서가 섞이면 여기서 드러난다.

const SIDES_FLIPPED = "/#/demo/d/demo-m0110";

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const width of [360, 390, 768, 1440]) {
  test(`${width}px 경기 상세: 블루가 왼쪽이고 ●는 블루, 이름을 누르면 개인 통계로 간다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(SIDES_FLIPPED);
    await expect(page).toHaveTitle(/^경기 상세/);
    const blue = page.getByRole("region", { name: "블루팀" });
    const red = page.getByRole("region", { name: "레드팀" });
    await expect(blue.getByRole("heading")).toHaveText("● 블루팀 · 승리");
    await expect(red.getByRole("heading")).toHaveText("■ 레드팀 · 패배");
    expect((await blue.boundingBox())!.x).toBeLessThan((await red.boundingBox())!.x);

    const people = page.locator(".lane-rows").getByRole("button");
    await expect(people).toHaveCount(10);
    for (const person of await people.all()) expect((await person.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // 누르는 줄로 바뀌어도 이름이 잘리거나 마주 선 줄이 어긋나지 않는다.
    expect(await page.locator(".lane-rows .name").evaluateAll((names) => names.filter((n) => n.scrollWidth > n.clientWidth + 1).length)).toBe(0);
    expect(await page.locator(".lane-rows .name").first().evaluate((name) => getComputedStyle(name).fontSize)).toBe("16px");
    const nameTops = (team: typeof blue) => team.locator(".name").evaluateAll((names) => names.map((n) => Math.round(n.getBoundingClientRect().top)));
    expect(await nameTops(blue)).toEqual(await nameTops(red));
    await noHorizontalOverflow(page);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/detail2-${width}.png` });

    await blue.getByRole("button", { name: /물방울/ }).click();
    await expect(page).toHaveURL(/#\/demo\/p\/demo-p\d\d/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("물방울");
  });
}

test("경기 카드: 팀 A가 레드인 경기도 블루 줄이 위라 시리즈 점수 순서와 맞는다", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/#/demo/records?scope=all");
  const cards = page.getByRole("region", { name: "경기 목록" }).locator(".match-cards > li");
  await expect(cards.first()).toContainText("111경기");
  const firstTeams = await cards.evaluateAll((items) => items.map((li) => li.querySelector(".mc-team-name")?.textContent));
  expect(firstTeams.length).toBeGreaterThan(5);
  expect(new Set(firstTeams)).toEqual(new Set(["블루"]));
});

test("두 사람 비교: MMR 옆은 예전 점수 구간이 아니라 티어 이름이다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/demo/compare/demo-p01/demo-p03");
  await expect(page.getByRole("article", { name: "도토리 요약" })).toContainText(/MMR \d+ · 브론즈 IV · 누적/);
  await expect(page.getByRole("article", { name: "밤송이 요약" })).toContainText(/MMR \d+ · 골드 III · 누적/);
  await expect(page.getByRole("main")).not.toContainText(/\d{3,4}(대| 미만| 이상) ·/);
  await noHorizontalOverflow(page);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/compare2-390.png`, fullPage: true });
});

test("MMR 랭킹 검색: 찾은 사람 수를 보이고, 없으면 순위 변화 설명을 숨긴다", async ({ page }) => {
  await page.goto("/#/demo/ranking");
  const count = page.locator(".filter-meta");
  const shiftNote = page.locator(".mmr-shift-note");
  await expect(count).toHaveText("24명");
  await expect(shiftNote).toBeVisible();
  await page.getByRole("searchbox", { name: "이름 검색" }).fill("밤송이");
  await expect(count).toHaveText("찾은 사람 1명");
  await expect(shiftNote).toBeVisible();
  await page.getByRole("searchbox", { name: "이름 검색" }).fill("없는사람");
  await expect(page.getByText("일치하는 이름이 없어요.")).toBeVisible();
  await expect(count).toHaveText("찾은 사람 0명");
  await expect(shiftNote).toHaveCount(0);
});

test("전적 검색: 단축키 안내는 넓은 화면에만, 초성·날짜 안내는 늘 보인다", async ({ page }) => {
  for (const [width, shown] of [[390, false], [767, false], [768, true], [1440, true]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/#/demo/search");
    await expect(page.getByText("초성(ㄱㅅ)으로도 찾고")).toBeVisible();
    await expect(page.getByText("단축키:")).toBeVisible({ visible: shown });
  }
});

test("예시 모임의 '오늘' 범위는 지난 날짜라 제목이 '지난 모임'과 날짜다", async ({ page }) => {
  await page.goto("/#/demo/records?scope=today");
  await expect(page.getByRole("heading", { name: /^지난 모임 · (2026년 )?10월 30일 결과/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "오늘의 결과" })).toHaveCount(0);
});

for (const width of [768, 1199, 1200, 1440]) {
  test(`${width}px 기록: 다섯 글자 이름이 경기 카드에서 잘리지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/#/demo/records?scope=all");
    await expect(page.locator(".mc-name-text", { hasText: "빨간우체통" }).first()).toBeVisible();
    const cut = await page
      .locator(".mc-name-text")
      .evaluateAll((names) => names.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent));
    expect(cut).toEqual([]);
  });
}
