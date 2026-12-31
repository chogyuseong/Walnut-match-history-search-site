import { expect, test, type Locator, type Page } from "@playwright/test";
import { pickPerson } from "./pickPerson";

// 개인 기록의 상대 목록과 그래프 분석에 붙는 내전 티어. 누적 50경기를 넘는 사람이 있어야 나오는 목록이라 예시 모임(#/demo)으로 본다.

const TIER = /(브론즈|실버|골드|플래티넘|다이아) (IV|III|II|I)\b/;
const PLAYER = "구름빵";
const flat = (text: string) => text.replace(/\s+/g, " ");

/** 이름 칸마다 랭킹과 같은 티어인지. 배치 중인 사람은 "배치"이거나 티어가 없다. */
async function expectTiers(rows: Locator, ranked: ReadonlyMap<string, string>, where: string) {
  await expect(rows.first(), where).toBeVisible();
  let checked = 0;
  for (const text of await rows.allTextContents()) {
    const name = [...ranked.keys()].find((n) => text.includes(n));
    if (!name) continue;
    expect(flat(text), `${where} ${name}`).toContain(ranked.get(name)!);
    checked++;
  }
  expect(checked, `${where}: 티어를 견준 사람`).toBeGreaterThan(0);
}

async function shot(page: Page, name: string, at: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} 가로 넘침`).toBe(0);
  if (!process.env.SHOTS_DIR) return;
  await at.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
}

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 개인 기록의 상대와 분석의 이름에 랭킹과 같은 티어가 붙는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/#/demo/ranking");
    await expect(page.locator(".mmr-list [data-slide]").first()).toBeVisible();
    const ranked = new Map<string, string>();
    for (const row of await page.locator(".mmr-list [data-slide]").all()) {
      const tier = flat(await row.innerText()).match(/(브론즈|실버|골드|플래티넘|다이아)\S* (IV|III|II|I)\b/);
      if (tier) ranked.set(await row.locator(".name-link, .name").first().innerText(), `${tier[1]} ${tier[2]}`);
    }
    expect(ranked.get(PLAYER)).toMatch(TIER);

    await page.goto("/#/demo/search");
    await page.getByRole("searchbox").fill(PLAYER);
    await page.getByRole("region", { name: "검색 결과" }).locator(".list-row").click();
    await expect(page.getByRole("heading", { level: 1, name: PLAYER })).toBeVisible();
    for (const name of ["시너지", "상대 전적"]) {
      const region = page.getByRole("region", { name, exact: true });
      await expectTiers(region.locator(".name-line"), ranked, name);
      await shot(page, `person-${name}-${width}`, region);
    }
    const versus = page.getByRole("region", { name: "다른 플레이어와 비교" });
    const rival = [...ranked.keys()].find((n) => n !== PLAYER)!;
    await pickPerson(versus.getByLabel("상대 고르기"), rival);
    await expect(versus.locator("option:checked")).toHaveText(`${rival} · ${ranked.get(rival)}`);
    await expectTiers(versus.locator(".rival-who"), ranked, "비교");
    await shot(page, `person-비교-${width}`, versus);
    const lanes = page.getByRole("region", { name: "맞라인 상대" });
    await expectTiers(lanes.locator(".lane-chip"), ranked, "맞라인 칩");
    await lanes.getByText(/^전체 보기/).click();
    await expectTiers(lanes.locator(".name-line"), ranked, "맞라인 전체");
    await shot(page, `person-맞라인-${width}`, lanes);

    await page.goto("/#/demo/graphs");
    const bars = page.getByRole("region", { name: "개인별 승률", exact: true });
    await expectTiers(bars.locator(".bar-head .name"), ranked, "승률 막대");
    await shot(page, `graph-막대-${width}`, bars);
    await page.getByRole("button", { name: "플레이어 × 라인" }).click();
    const matrix = page.getByRole("region", { name: "플레이어 × 라인" });
    await expectTiers(matrix.locator(".matrix-name"), ranked, "라인 표");
    await shot(page, `graph-표-${width}`, matrix);
    await pickPerson(page.getByLabel("플레이어", { exact: true }), PLAYER);
    const head = page.getByRole("region", { name: "고른 플레이어" }).locator(".profile-head");
    await expectTiers(head, ranked, "고른 플레이어");
    await shot(page, `graph-고른-${width}`, head);
  });
}
