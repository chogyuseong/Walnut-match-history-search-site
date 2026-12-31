import { expect, test } from "@playwright/test";

// 이름 앞 그림: 배치를 마친 사람은 이름 첫 글자 대신 내전 티어 휘장, 배치 중이면 "배치" 네모다. 예시 모임(#/demo)으로 본다.

const TIER = /(브론즈|실버|골드|플래티넘|다이아)\S* (IV|III|II|I)/;

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 요약·랭킹·개인 기록에 이름 첫 글자 네모가 없다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const letters = page.locator(".player-mark:not(.placing)");
    const settle = async (name: string) => {
      await expect(letters, name).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} 가로 넘침`).toBe(0);
      if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/marks-${name}-${width}.png`, fullPage: true });
    };
    await page.goto("/#/demo/home");
    const top = page.locator(".dash-rank-list > li");
    await expect(top).toHaveCount(5);
    for (const row of await top.all()) {
      await expect(row.locator(".seat-emblem")).toBeVisible();
      await expect(row.locator(".seat-tier")).toHaveText(TIER);
    }
    // 티어 때문에 이름이 말줄임되지 않는다.
    expect(await top.locator(".rank-person").evaluateAll((names) => names.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent))).toEqual([]);
    const flow = page.getByRole("region", { name: "요즘 흐름" }).locator(".list-row");
    expect(await flow.count()).toBeGreaterThan(0);
    await expect(flow.locator(".seat-emblem, .placing")).toHaveCount(await flow.count());
    await expect(page.locator(".sb-name .seat-emblem, .sb-name .champ-portrait, .sb-name .placing")).toHaveCount(10);
    await settle("요약");

    await page.goto("/#/demo/ranking");
    await expect(page.locator(".mmr-lead-card .seat-emblem")).toBeVisible();
    const rows = page.locator(".mmr-who");
    await expect(rows.first()).toBeVisible();
    await expect(page.locator(".mmr-who > :is(.seat-emblem, .placing)")).toHaveCount(await rows.count());
    await settle("랭킹");

    await page.locator(".mmr-lead-card .stat-card-name").click();
    await expect(page.getByRole("region", { name: "시너지", exact: true }).locator(".list-row > .seat-emblem").first()).toBeVisible();
    await settle("개인");
  });
}
