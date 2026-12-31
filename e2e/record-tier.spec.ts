import { expect, test, type Locator, type Page } from "@playwright/test";
import { groupWithHistory, post } from "./historyGroup";

// 경기 명단이 보이는 곳마다 이름에 붙는 내전 티어: 랭킹 화면과 같은지, 폰에서 이름을 자르거나 화면을 옆으로 밀지 않는지.

const TIER = /^(브론즈|실버|골드|플래티넘|다이아) (IV|III|II|I)$/;
const NAME = /움직\d\d/;
const LONG = "이름이아주긴새참가자";

/** 명단 칸마다 이름과 티어를 모아 랭킹의 티어와 견준다. 칸 밖으로 넘친 티어가 없는지도 본다. */
async function expectTiers(seats: Locator, count: number, ranked: ReadonlyMap<string, string>, where: string) {
  await expect(seats, where).toHaveCount(count);
  for (const seat of await seats.all()) {
    const tier = seat.locator(".seat-tier");
    await expect(tier, where).toBeVisible();
    const name = (await seat.innerText()).match(NAME);
    if (!name) {
      await expect(tier, `${where}: 새 참가자`).toHaveText("배치 중");
      continue;
    }
    const text = (await tier.innerText()).replace(/\s+/g, " ");
    expect(text, where).toMatch(TIER);
    expect(text, `${where} ${name[0]}`).toBe(ranked.get(name[0]));
    const over = await tier.evaluate((el) => el.getBoundingClientRect().right - el.closest("button, li, .rm-cell")!.getBoundingClientRect().right);
    expect(over, `${where} ${name[0]}: 칸 밖으로 나간 폭`).toBeLessThanOrEqual(1);
  }
}

async function shot(page: Page, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} 가로 넘침`).toBe(0);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
}

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 요약·기록·상세·개인 기록·조회 링크의 명단에 랭킹과 같은 티어가 붙는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const id = await groupWithHistory(page, { resting: [LONG] });
    const { group, matches, participants } = await (await page.request.get(`/api/groups/${id}/snapshot`)).json();

    await page.goto("/#/ranking");
    const ranked = new Map<string, string>();
    for (let i = 1; i <= 10; i++) {
      const name = `움직${String(i).padStart(2, "0")}`;
      const tier = await page.locator(".mmr-list [data-slide]").filter({ hasText: name }).locator(".mmr-tier").innerText();
      ranked.set(name, tier.match(/(브론즈|실버|골드|플래티넘|다이아)\S* (IV|III|II|I)\b/)![0].replace("다이아몬드", "다이아"));
    }

    await page.goto("/#/records");
    await expectTiers(page.locator(".match-card").first().locator(".mc-name"), 10, ranked, "기록 카드");
    await page.locator(".match-card").first().scrollIntoViewIfNeeded();
    await shot(page, `records-${width}`);

    await page.goto(`/#/m/${matches[0].id}`);
    await expectTiers(page.locator(".lane-rows li.row"), 10, ranked, "경기 상세");
    await shot(page, `detail-${width}`);

    await page.goto(`/#/p/${participants.find((p: { name: string }) => p.name === "움직01").id}`);
    await expectTiers(page.locator(".match-card").first().locator(".mc-name"), 10, ranked, "개인 기록 카드");

    // 검색: 찾은 사람과(PC는 검색 전의 사람 판도), 오늘 화면의 전적 검색. 배치 중인 사람은 "배치 진행 중"이 이미 있어 티어 칸이 없다.
    await page.goto("/#/search");
    if (width >= 1200) await expectTiers(page.getByRole("region", { name: "많이 나온 사람" }).locator(".list-row"), 10, ranked, "사람 판");
    await page.getByRole("searchbox").fill("움직");
    const found = page.getByRole("region", { name: "검색 결과" }).locator(".list-row");
    await expectTiers(found, 10, ranked, "검색 결과");
    // 이름 첫 글자 네모 자리에 휘장이 온다. 기록 화면의 플레이어 랭킹도 같다.
    await expect(found.locator(":scope > .tier-emblem:first-child")).toHaveCount(10);
    await expect(found.locator(".player-mark")).toHaveCount(0);
    await shot(page, `search-${width}`);
    await page.getByRole("searchbox").fill(LONG);
    await expect(found).toHaveCount(1);
    await expect(found.locator(".seat-tier")).toHaveCount(0);
    await expect(found.locator(".player-mark.placing")).toHaveCount(1);
    await shot(page, `search-long-${width}`);
    await page.goto("/");
    const quick = page.getByRole("region", { name: "전적 검색" });
    await quick.getByRole("searchbox").fill("움직");
    await expectTiers(quick.locator(".list-row"), 8, ranked, "오늘 화면 검색");

    // 최근 검색: 예전에 쌓인 친 글자("직01")도 한 사람만 맞으면 그 사람의 이름과 티어로 보인다. 날짜는 친 그대로다.
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify(["직01", "움직01", "11/7"])), `naejeon.recentSearch.${id}`);
    await page.goto("/#/search");
    const chips = page.getByRole("list", { name: "최근 검색어" }).getByRole("button");
    await expect(chips).toHaveText([`움직01 ${ranked.get("움직01")}`, "11/7"]);
    await shot(page, `search-recent-${width}`);

    await page.goto("/#/records");
    const table = page.getByRole("region", { name: "플레이어 랭킹" });
    await expect(table.locator(".rank-line1 > .tier-emblem:first-child")).toHaveCount(10);
    await table.scrollIntoViewIfNeeded();
    await shot(page, `records-rank-${width}`);

    await page.goto(`/#/v/${group.viewToken}/home`);
    await expectTiers(page.locator(".sb-name"), 10, ranked, "요약 전광판");
    await shot(page, `board-${width}`);
    if (width >= 1200) {
      await expectTiers(page.locator(".recent-table tbody tr").first().locator(".rm-name"), 10, ranked, "이전 경기 표");
      await page.locator(".recent-table").scrollIntoViewIfNeeded();
      await shot(page, `table-${width}`);
    }

    // 진행 중 경기: 줄이 버튼인 명단. 배치 중인 긴 이름도 함께 본다.
    const latest = (await (await page.request.get(`/api/groups/${id}/snapshot`)).json()).group;
    const lanes = ["top", "jungle", "mid", "adc", "support"];
    const seated = [participants.find((p: { name: string }) => p.name === LONG), ...participants.filter((p: { name: string }) => p.name !== LONG).slice(0, 9)];
    const { match } = await post(page.request, `/api/groups/${id}/matches/start`, {
      requestId: crypto.randomUUID(),
      baseLiveVersion: latest.liveVersion,
      roster: seated.map((p: { id: string }, i: number) => ({ participantId: p.id, team: i < 5 ? "A" : "B", position: lanes[i % 5] })),
      teamASide: "blue",
    });
    await page.goto(`/#/m/${match.id}`);
    await page.reload();
    await expectTiers(page.locator(".lane-rows li"), 10, ranked, "진행 중");
    await shot(page, `playing-${width}`);
  });
}
