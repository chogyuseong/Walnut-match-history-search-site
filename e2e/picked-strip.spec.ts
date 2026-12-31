import { expect, test, type Page } from "@playwright/test";
import { groupWithHistory } from "./historyGroup";

// 참가자 고르기에서 목록을 내려도 고른 사람 이름이 따라오는 머리 아래에 보이는지, 이름이 늘어도 누르던 목록이 밀리지 않는지.

const RESTING = Array.from({ length: 20 }, (_, i) => `긴이름참가자${String(i + 1).padStart(2, "0")}`);
const strip = (page: Page) => page.locator(".picked-strip");
const row = (page: Page, name: string) => page.locator("[data-pick]").filter({ hasText: name });

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 내려서 골라도 고른 이름이 위에 모두 보이고 목록이 밀리지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await groupWithHistory(page, { resting: RESTING });
    await page.goto("/#/pick");
    await row(page, "움직01").click();
    await page.evaluate(() => scrollTo(0, 0));
    await expect(strip(page)).toHaveCount(0);

    // 한 번에 맨 아래로 내려도 나타난다.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(strip(page).locator(".picked-name")).toHaveText(["움직01"]);

    // 화면 가운데의 줄을 기준으로, 열두 명까지 고르는 동안 그 줄이 제자리인지 본다.
    const anchor = row(page, RESTING[15]!);
    await anchor.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const topOf = () => anchor.evaluate((el) => el.getBoundingClientRect().top);
    const before = await topOf();
    for (const name of RESTING.slice(0, 11)) await row(page, name).evaluate((el: HTMLElement) => el.click());
    await expect(strip(page).locator(".picked-name")).toHaveText(["움직01", ...RESTING.slice(0, 9), `대기 ${RESTING[9]}`, RESTING[10]!]);
    await expect.poll(async () => Math.abs((await topOf()) - before)).toBeLessThanOrEqual(1);

    // 이름은 머리 바로 아래에 붙고, 모두 창 안에서 잘리지 않으며, 화면 절반을 넘게 가리지 않는다.
    const box = (await strip(page).boundingBox())!;
    const head = (await page.locator(".pick-screen .sticky-head").boundingBox())!;
    expect(Math.abs(box.y - (head.y + head.height))).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThan(height / 4);
    for (const name of await strip(page).locator(".picked-name").all()) {
      await expect(name).toBeInViewport({ ratio: 1 });
      expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/strip-${width}.png` });

    // 빼면 이름도 빠지고, 맨 위로 돌아가면 "선택됨"과 겹치지 않게 사라진다.
    await row(page, RESTING[0]!).evaluate((el: HTMLElement) => el.click());
    await expect(strip(page)).not.toContainText(RESTING[0]!);
    await page.evaluate(() => scrollTo(0, 0));
    await expect(strip(page)).toHaveCount(0);
  });
}
