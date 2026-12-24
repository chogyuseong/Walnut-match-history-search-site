import { expect, test, type Page } from "@playwright/test";

// 움직이는 화면(2026-12-24, CLAUDE.md 6절 "움직임"). 다른 스펙은 playwright.config.ts의 reducedMotion: "reduce"로 도는데,
// 여기서는 움직임을 켜고 끝 상태가 맞는지와, "동작 줄이기"에서 정말 움직이지 않는지를 본다.

const demoMenu = (page: Page) => page.getByRole("navigation", { name: "예시 모임 메뉴" });
/** 색 전환(CSSTransition)을 뺀, 지금 도는 움직임 수. 색 전환은 "동작 줄이기"에서도 허용한다. */
const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => !(a instanceof CSSTransition) && a.playState === "running").length);

async function noHorizontalOverflow(page: Page, where: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, where).toBeLessThanOrEqual(0);
}

test.describe("움직임 켬", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" }, viewport: { width: 1440, height: 900 } });
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "no-preference" }));

  test("메뉴를 누르면 고른 표시가 앞 칸에서 미끄러져 오고, 빠르게 눌러도 마지막 칸에 멈춘다", async ({ page }) => {
    await page.goto("/#/demo");
    await expect(page.getByRole("heading", { name: "예시 모임 요약", level: 1 })).toBeVisible();
    await expect.poll(() => moving(page)).toBe(0);
    // 표시(::before)의 이동을 누른 바로 그 순간에 잡는다. 240ms라 나중에 물으면 이미 끝나 있을 수 있다.
    const slid = await page.evaluate(async () => {
      const nav = document.querySelector('nav[aria-label="예시 모임 메뉴"]')!;
      const button = [...nav.querySelectorAll("button")].find((b) => b.textContent?.includes("랭킹"))!;
      button.click();
      for (let frame = 0; frame < 30; frame++) {
        await new Promise(requestAnimationFrame);
        const slide = button.getAnimations({ subtree: true }).find((a) => (a.effect as KeyframeEffect).pseudoElement === "::before");
        if (slide) return (slide.effect as KeyframeEffect).getKeyframes()[0]!.transform as string;
      }
      return null;
    });
    // 요약(왼쪽)에서 랭킹(오른쪽)으로 갔으니 왼쪽(-)에서 출발한다.
    expect(slid).toMatch(/translate\(-\d/);

    for (const name of ["검색", "기록", "챔피언", "분석", "요약"]) await demoMenu(page).getByRole("button", { name }).click();
    await expect(demoMenu(page).locator('[aria-current="page"]')).toHaveText("요약");
    await expect.poll(() => moving(page)).toBe(0);
  });

  test("숫자는 세어 올라가도 글자는 처음부터 끝값이고, 다 돌면 멈춘다", async ({ page }) => {
    await page.goto("/#/demo");
    const rate = page.locator(".rank-lead .count-up");
    await expect(rate).toHaveText(/^\d+%$/);
    const first = await rate.textContent();
    await expect.poll(() => moving(page)).toBe(0);
    expect(await rate.textContent()).toBe(first);
    // 세는 동안 겹쳐 보이던 숫자(::after)는 끝나면 보이지 않는다.
    expect(await rate.evaluate((el) => getComputedStyle(el, "::after").visibility)).toBe("hidden");
  });

  test("첫 화면: [다시 섞기]를 연달아 눌러도 열 명이 그대로 있고 자리만 바뀐다", async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      const people = page.locator(".team-split [data-person]");
      await expect(people).toHaveCount(10);
      const before = await people.allTextContents();
      const again = page.getByRole("button", { name: "다시 섞기" });
      for (let press = 0; press < 4; press++) await again.click();
      const after = await people.allTextContents();
      expect(after, `${width}px`).not.toEqual(before);
      expect(new Set(after).size, `${width}px`).toBe(10);
      expect([...after].sort()).toEqual([...before].sort());
      await noHorizontalOverflow(page, `첫 화면 ${width}`);
      await expect.poll(() => moving(page)).toBe(0);
    }
  });
});

test.describe("동작 줄이기", () => {
  test("요약·첫 화면·메뉴 이동에서 아무것도 움직이지 않고 끝 모습이 바로 보인다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/demo");
    await expect(page.locator(".rank-lead .count-up")).toBeVisible();
    expect(await moving(page)).toBe(0);
    await demoMenu(page).getByRole("button", { name: "랭킹" }).click();
    await expect(page.getByRole("heading", { name: /MMR 랭킹/, level: 1 })).toBeVisible();
    expect(await moving(page)).toBe(0);
    await page.goto("/");
    await page.getByRole("button", { name: "다시 섞기" }).click();
    expect(await moving(page)).toBe(0);
  });
});

test("요약 1위 칸: 아주 긴 이름도 390px에서 넘치지 않고 순위 차례가 그대로다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/demo");
  const names = page.locator(".dash-rank-list .rank-person");
  await expect(names).toHaveCount(5);
  expect(await page.locator(".dash-rank-list .rank").allTextContents()).toEqual(["1", "2", "3", "4", "5"]);
  await names.first().evaluate((el) => (el.textContent = "아주아주긴이름을가진참가자의스무글자이름"));
  await noHorizontalOverflow(page, "긴 1위 이름");
  const box = (await names.first().boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});
