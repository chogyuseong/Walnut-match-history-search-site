import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// 움직이는 화면(2026-12-24, CLAUDE.md 6절 "움직임"). 다른 스펙은 playwright.config.ts의 reducedMotion: "reduce"로 도는데,
// 여기서는 움직임을 켜고 끝 상태가 맞는지와, "동작 줄이기"에서 정말 움직이지 않는지를 본다.

const demoMenu = (page: Page) => page.getByRole("navigation", { name: "예시 모임 메뉴" });
/**
 * 색 전환(CSSTransition)을 뺀, 지금 도는 움직임 수. 색 전환은 "동작 줄이기"에서도 허용한다.
 * 스크롤에 묶인 움직임(motion-settle)은 손을 떼면 멈추지만 playState는 늘 running이라 시계로 도는 것만 센다.
 */
const moving = (page: Page) =>
  page.evaluate(
    () => document.getAnimations().filter((a) => !(a instanceof CSSTransition) && a.timeline === document.timeline && a.playState === "running").length,
  );
/** 스크롤에 묶여 자리 잡는 줄의 수. */
const settling = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.timeline !== document.timeline).length);
/** 화면이 옆에서 들어온 기록: 누른 뒤 새로 돈 push의 출발점들. watchPushes를 먼저 부른다. */
const watchPushes = (page: Page) =>
  page.addInitScript(() => {
    const seen = window as unknown as { pushes: string[] };
    seen.pushes = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if ((options as KeyframeAnimationOptions).id === "push") seen.pushes.push((frames as Keyframe[])[0]!.transform as string);
      return animate.call(this, frames, options);
    };
  });
const takePushes = (page: Page) => page.evaluate(() => (window as unknown as { pushes: string[] }).pushes.splice(0));

async function noHorizontalOverflow(page: Page, where: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, where).toBeLessThanOrEqual(0);
}

async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data });
  expect(response.ok(), `${path} → ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

/**
 * 앞 다섯 명이 늘 이긴 12경기를 넣은 모임. 배치가 끝나 예상 승률 막대가 나오고, 나누기를 바꾸면 승률도 바뀐다.
 * 같은 명단을 되풀이해 넣으려고 서포터 순환을 끈다.
 */
async function groupWithHistory(page: Page): Promise<string> {
  await post(page.request, "/api/auth/fake-login", { subject: `e2e-motion-${crypto.randomUUID()}` });
  const { id } = await post(page.request, "/api/groups", { requestId: crypto.randomUUID(), name: "움직임 모임" });
  const names = Array.from({ length: 10 }, (_, i) => `움직${String(i + 1).padStart(2, "0")}`);
  const { participants } = await post(page.request, `/api/groups/${id}/participants`, { requestId: crypto.randomUUID(), names });
  const { group } = await (await page.request.get(`/api/groups/${id}/snapshot`)).json();
  const saved = await page.request.put(`/api/groups/${id}/settings`, {
    data: { requestId: crypto.randomUUID(), baseSettingsVersionId: group.settingsVersionId, settings: { ...group.settings, rotationEnabled: false } },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const lanes = ["top", "jungle", "mid", "adc", "support"];
  for (let game = 0; game < 12; game++) {
    const snapshot = await (await page.request.get(`/api/groups/${id}/snapshot`)).json();
    const { match } = await post(page.request, `/api/groups/${id}/matches/start`, {
      requestId: crypto.randomUUID(),
      baseLiveVersion: snapshot.group.liveVersion,
      roster: participants.map((p: { id: string }, i: number) => ({ participantId: p.id, team: i < 5 ? "A" : "B", position: lanes[i % 5] })),
      teamASide: "blue",
    });
    await post(page.request, `/api/groups/${id}/matches/${match.id}/result`, { requestId: crypto.randomUUID(), baseMatchVersion: match.version, winnerTeam: "A", winnerSide: "blue" });
  }
  return id;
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
    await expect(page.locator(".rank-lead")).toHaveAttribute("data-seen", "done");
    await expect.poll(() => moving(page)).toBe(0);
    expect(await rate.textContent()).toBe(first);
    // 세는 동안 겹쳐 보이던 숫자(::after)는 끝나면 없어진다.
    expect(await rate.evaluate((el) => getComputedStyle(el, "::after").content)).toBe("none");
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

  // 정렬을 누른 바로 그 순간 줄마다 도는 미끄러짐(WAAPI)을 센다. 등장 효과(CSS)가 되풀이되면 그것도 함께 잡는다.
  const sortAndCatch = (page: Page, list: string, row: string, sort: string) =>
    page.evaluate(
      async ([listCss, rowCss, sortName]) => {
        const box = document.querySelector(listCss!)!;
        const order = () => [...box.querySelectorAll(rowCss!)].map((r) => r.textContent);
        const before = order();
        [...box.querySelectorAll("button")].find((b) => b.textContent?.startsWith(sortName!))!.click();
        await new Promise(requestAnimationFrame);
        const running = [...box.querySelectorAll(rowCss!)].flatMap((r) => r.getAnimations());
        return {
          moved: order().some((text, i) => text !== before[i]),
          slides: running.filter((a) => a.id === "row-slide").length,
          replays: running.filter((a) => a instanceof CSSAnimation && a.timeline === document.timeline).length,
        };
      },
      [list, row, sort],
    );

  for (const { path, title, list, row, sort } of [
    { path: "/#/demo/ranking", title: /MMR 랭킹/, list: ".mmr-table", row: ".mmr-item", sort: "승률" },
    { path: "/#/demo/records?scope=all", title: /기록/, list: ".rank-table", row: "[data-slide]", sort: "경기" },
    { path: "/#/demo/champions", title: /챔피언 티어/, list: ".ct-table", row: "[data-slide]", sort: "승률" },
  ]) {
    test(`정렬하면 줄이 앞자리에서 미끄러지고 등장 효과는 되풀이되지 않는다 ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.locator(list).first().locator(row).first()).toBeVisible();
      await page.locator(list).first().scrollIntoViewIfNeeded();
      await expect.poll(() => moving(page)).toBe(0);
      const first = await sortAndCatch(page, list, row, sort);
      expect(first.moved).toBe(true);
      expect(first.slides).toBeGreaterThan(0);
      expect(first.replays).toBe(0);
      await expect.poll(() => moving(page)).toBe(0);
    });
  }

  test("화면은 간 쪽에서 들어온다: 메뉴는 누른 쪽, 상세는 오른쪽, 뒤로 가기는 왼쪽", async ({ page }) => {
    await watchPushes(page);
    await page.goto("/#/demo/ranking");
    const lead = page.locator(".mmr-lead-card .stat-card-name");
    await expect(lead).toBeVisible();
    expect(await takePushes(page)).toEqual([]);
    // 사람 상세를 열면 메뉴 표시는 왼쪽(기록)으로 가지만 화면은 오른쪽에서 들어와야 한다.
    await lead.click();
    await expect.poll(() => takePushes(page)).toEqual(["translateX(48px)"]);
    await page.goBack();
    await expect.poll(() => takePushes(page)).toEqual(["translateX(-48px)"]);
    await demoMenu(page).getByRole("button", { name: "기록" }).click();
    await expect.poll(() => takePushes(page)).toEqual(["translateX(-48px)"]);
    await page.locator(".mc-main").first().click();
    await expect.poll(() => takePushes(page)).toEqual(["translateX(48px)"]);
    // 넘침을 자르던 것이 끝나면 풀린다.
    await expect.poll(() => page.locator("main").evaluate((main) => main.style.overflowX)).toBe("");
  });

  test("챔피언 라인 탭: 고른 표시가 옮겨 가고 표의 줄이 이어진다", async ({ page }) => {
    await page.goto("/#/demo/champions");
    await page.locator(".ct-table").first().scrollIntoViewIfNeeded();
    await expect.poll(() => moving(page)).toBe(0);
    const caught = await page.evaluate(async () => {
      const tab = [...document.querySelectorAll<HTMLElement>(".ct-lanes button")].find((b) => b.textContent?.includes("미드"))!;
      tab.click();
      await new Promise(requestAnimationFrame);
      const running = document.getAnimations().filter((a) => a.timeline === document.timeline && !(a instanceof CSSAnimation));
      const on = (css: string) => running.filter((a) => (a.effect as KeyframeEffect).target!.matches(css)).length;
      return { rows: on("tr"), pill: on(".ct-lanes button") };
    });
    expect(caught.rows).toBeGreaterThan(0);
    expect(caught.pill).toBeGreaterThan(0);
    await expect.poll(() => moving(page)).toBe(0);
  });

  for (const { path, rows } of [
    { path: "/#/demo/ranking", rows: ".mmr-item" },
    { path: "/#/demo/records?scope=all", rows: ".match-cards > li" },
    { path: "/#/demo/champions", rows: ".ct-table tbody > tr" },
    { path: "/#/demo/graphs", rows: ".people-bars > li" },
  ])
    test(`폰: 줄은 아래 끝에서 자라지만 다 보이는 줄은 언제나 또렷하다 ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await expect(page.locator(rows).first()).toBeAttached();
      await expect.poll(() => moving(page)).toBe(0);
      const report = await page.evaluate(async (css) => {
        const MENU = 72;
        const seen = { faint: 0, growing: 0 };
        const bottom = document.documentElement.scrollHeight;
        for (let y = 0; y <= bottom; y += Math.max(120, bottom / 30)) {
          scrollTo(0, y);
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          for (const row of document.querySelectorAll(css)) {
            const box = row.getBoundingClientRect();
            if (box.top < 0 || box.top > innerHeight - MENU || Number(getComputedStyle(row).opacity) > 0.99) continue;
            // 자라는 줄은 줄어든 상자로 재므로 원래 높이로 견준다.
            if (box.top + (row as HTMLElement).offsetHeight < innerHeight - MENU - 24) seen.faint++;
            else seen.growing++;
          }
        }
        return seen;
      }, rows);
      expect(report.faint).toBe(0);
      expect(report.growing).toBeGreaterThan(0);
      await noHorizontalOverflow(page, path);
    });

  test("분석: 아래쪽 그래프는 화면에 들어올 때 한 번만 그려진다", async ({ page }) => {
    await page.goto("/#/demo/graphs");
    const card = page.getByRole("region", { name: "개인별 승률" });
    await expect(card).toBeAttached();
    await expect.poll(() => moving(page)).toBe(0);
    await expect(card).not.toHaveAttribute("data-seen");
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveAttribute("data-seen", "done");
    await expect.poll(() => moving(page)).toBe(0);
    // 올라갔다 다시 내려와도 되풀이하지 않는다.
    await page.evaluate(() => window.scrollTo(0, 0));
    await card.scrollIntoViewIfNeeded();
    expect(await moving(page)).toBe(0);
  });

  test("팀 짜기: 스크롤한 뒤 섞어도 이름이 제자리에서 출발하고 승률 막대가 따라 움직인다. 경기 화면은 390px에서도 옆으로 넘치지 않는다", async ({ page }) => {
    await groupWithHistory(page);
    await page.goto("/#/");
    await page.getByRole("region", { name: "지금 할 일" }).getByRole("button", { name: /참가자 고르기|다음 경기 준비/ }).first().click();
    const same = page.getByRole("button", { name: /지난 내전 참가자 그대로/ });
    const heading = page.getByRole("heading", { level: 1, name: "다음 경기 준비" });
    await expect(same.or(heading)).toBeVisible();
    if (await same.isVisible()) {
      await same.click();
      await page.getByRole("button", { name: "팀 짜기 (10/10)" }).click();
    }
    await expect(heading).toBeVisible();
    await expect.poll(() => moving(page)).toBe(0);

    // 창을 작게 해 스크롤할 자리를 만들고, 섞은 순간 줄마다 출발점(translate)과 팀 상자 크기를 견준다.
    await page.setViewportSize({ width: 1440, height: 500 });
    const steps = await page.evaluate(async () => {
      const next = document.querySelector<HTMLButtonElement>('[aria-label="다음 추천"]')!;
      const box = document.querySelector(".prep-teams")!;
      const seen = { slides: 0, farthest: 0, bars: 0, height: box.getBoundingClientRect().height };
      for (let press = 0; press < 12; press++) {
        window.scrollTo(0, press % 2 ? 0 : 300);
        await new Promise(requestAnimationFrame);
        next.click();
        await new Promise(requestAnimationFrame);
        for (const slide of box.getAnimations({ subtree: true })) {
          if (slide.id !== "row-slide") continue;
          seen.slides++;
          const from = (slide.effect as KeyframeEffect).getKeyframes()[0]!.transform as string;
          seen.farthest = Math.max(seen.farthest, Math.abs(Number(from.match(/, (-?[\d.]+)px\)/)![1])));
        }
        seen.bars += document.querySelector(".bl-bar")!.getAnimations({ subtree: true }).filter((a) => a.id === "row-slide").length;
      }
      return seen;
    });
    expect(steps.slides).toBeGreaterThan(0);
    expect(steps.farthest).toBeLessThan(steps.height);
    expect(steps.bars).toBeGreaterThan(0);
    await expect.poll(() => moving(page)).toBe(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "이 팀으로 시작" }).click();
    const confirm = page.getByRole("dialog", { name: "시작 전에 확인해 주세요" });
    const live = page.getByRole("heading", { name: /경기 진행 중/ });
    await expect(confirm.or(live)).toBeVisible();
    if (await confirm.isVisible()) await confirm.getByRole("button", { name: /시작$/ }).click();
    await expect(live).toBeVisible();
    // 두 팀이 들어오기 시작하는 첫 장면으로 되돌려 놓고 넘침을 잰다.
    const entering = await page.evaluate(() => {
      const sides = [...document.querySelectorAll(".teams > .from-left, .teams > .from-right")].map((el) => el.className);
      document.body.insertAdjacentHTML("beforeend", `<div class="teams" id="probe"><section class="from-left">가</section><section class="from-right">나</section></div>`);
      document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 0; });
      return { sides: sides.length, over: document.documentElement.scrollWidth - innerWidth };
    });
    expect(entering.sides).toBe(2);
    expect(entering.over).toBeLessThanOrEqual(0);
  });

  test("개인 통계: 승률 고리와 막대가 그려지고, 목록 순서를 바꿔도 다시 그려지지 않는다", async ({ page }) => {
    await page.goto("/#/demo/ranking");
    await page.locator(".mmr-lead-card .stat-card-name").click();
    const summary = page.getByRole("region", { name: "요약", exact: true });
    await expect(summary).toHaveAttribute("data-seen", "done");
    const pairs = page.getByRole("region", { name: "시너지", exact: true });
    await pairs.scrollIntoViewIfNeeded();
    await expect(pairs).toHaveAttribute("data-seen", "done");
    await expect.poll(() => moving(page)).toBe(0);
    const sorted = await page.evaluate(async () => {
      const list = document.querySelector('[aria-label="시너지"] ul')!;
      const before = list.textContent;
      [...document.querySelectorAll("button")].find((b) => b.textContent === "승률순")!.click();
      await new Promise(requestAnimationFrame);
      const running = list.getAnimations({ subtree: true });
      return { moved: list.textContent !== before, slides: running.filter((a) => a.id === "row-slide").length, redraws: running.filter((a) => a instanceof CSSAnimation && a.timeline === document.timeline).length };
    });
    expect(sorted.moved).toBe(true);
    expect(sorted.slides).toBeGreaterThan(0);
    expect(sorted.redraws).toBe(0);
  });
});

test("개인 통계: 폰에서는 승률 고리가 하단 메뉴 위로 올라왔을 때 0에서 차오른다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/#/demo/ranking");
  await page.locator(".mmr-lead-card .stat-card-name").click();
  const ring = page.locator(".person-summary .ring");
  await expect(ring).toHaveAttribute("data-seen", "wait");
  const shown = await ring.evaluate(async (el) => {
    const arc = el.querySelector(".ring-fill")!;
    const hidden = () => parseFloat(getComputedStyle(arc).strokeDashoffset) / parseFloat(getComputedStyle(arc).strokeDasharray);
    const steps = [hidden()];
    el.scrollIntoView({ block: "center" });
    while (el.getAttribute("data-seen") !== "done") {
      await new Promise(requestAnimationFrame);
      steps.push(hidden());
    }
    return steps;
  });
  // 1이면 호가 하나도 안 보이고 0이면 다 찬 것이다. 중간에 되돌아가지 않는다.
  expect(shown[0]).toBeCloseTo(1, 1);
  expect(shown.at(-1)).toBeCloseTo(0, 1);
  expect(shown.some((left) => left > 0.05 && left < 0.95)).toBe(true);
  expect(shown.every((left, i) => i === 0 || left <= shown[i - 1]! + 0.001)).toBe(true);
});

test("개인 통계: 티어 휘장은 보일 때 방패부터 차례로 조립되고, 다른 사람으로 넘어가면 다시 조립된다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 360, height: 520 });
  await page.goto("/#/demo/ranking");
  await page.locator(".mmr-lead-card .stat-card-name").click();
  const emblem = page.locator(".tier-emblem").first();
  // 이렇게 낮은 화면에서는 휘장이 하단 메뉴 뒤에 있다(640px이면 처음부터 보여 바로 조립된다). 가려진 채 조립이 끝나면 안 된다.
  await expect(emblem).toHaveAttribute("data-seen", "wait");
  const order = await emblem.evaluate(async (el) => {
    const parts = [...el.querySelectorAll("path")];
    const appeared: string[] = [];
    el.scrollIntoView({ block: "center" });
    while (el.getAttribute("data-seen") !== "done") {
      await new Promise(requestAnimationFrame);
      for (const part of parts) {
        const name = part.getAttribute("class")!.replace("emblem-", "");
        if (Number(getComputedStyle(part).opacity) > 0 && !appeared.includes(name)) appeared.push(name);
      }
    }
    return { appeared, settled: parts.every((part) => getComputedStyle(part).transform === "none") };
  });
  expect(order.settled).toBe(true);
  expect(order.appeared[0]).toBe("shield");
  expect(order.appeared.at(-1)).toBe("core");
  expect(order.appeared).toEqual(expect.arrayContaining(["wing-left", "wing-right"]));

  const first = page.url();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => (location.hash = location.hash.replace(/p\/demo-p\d+/, (now) => (now === "p/demo-p01" ? "p/demo-p02" : "p/demo-p01"))));
  await expect.poll(() => page.url()).not.toBe(first);
  await expect(emblem).not.toHaveAttribute("data-seen", "done", { timeout: 500 });
  await expect(emblem).toHaveAttribute("data-seen", "done");
});

test.describe("동작 줄이기", () => {
  test("요약·첫 화면·메뉴 이동에서 아무것도 움직이지 않고 끝 모습이 바로 보인다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/demo");
    await expect(page.locator(".rank-lead .count-up")).toBeVisible();
    expect(await moving(page)).toBe(0);
    expect(await settling(page)).toBe(0);
    await demoMenu(page).getByRole("button", { name: "랭킹" }).click();
    await expect(page.getByRole("heading", { name: /MMR 랭킹/, level: 1 })).toBeVisible();
    expect(await moving(page)).toBe(0);
    await page.getByRole("group", { name: "순위표 정렬" }).getByRole("button", { name: "승률" }).click();
    expect(await moving(page)).toBe(0);
    await demoMenu(page).getByRole("button", { name: "분석" }).click();
    await page.getByRole("region", { name: "개인별 승률" }).scrollIntoViewIfNeeded();
    expect(await moving(page)).toBe(0);
    await page.goto("/");
    await page.getByRole("button", { name: "다시 섞기" }).click();
    expect(await moving(page)).toBe(0);
  });
});

test.describe("폰의 확인 창", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  for (const reducedMotion of ["no-preference", "reduce"] as const)
    test(`머리를 끌면 손가락을 따라오고, 조금 끌면 돌아오고 튕겨 내리면 닫힌다 (${reducedMotion})`, async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto("/");
      const open = page.getByRole("button", { name: "로그인하고 모임 만들기" });
      await open.click();
      const sheet = page.locator(".dialog[open]");
      await expect(sheet).toBeVisible();
      await expect.poll(() => moving(page)).toBe(0);
      const at = () => sheet.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
      const head = (await sheet.locator(".dialog-head").boundingBox())!;
      const finger = await context.newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", y = 0) =>
        finger.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: head.x + 80, y: head.y + 8 + y }] });

      await touch("touchStart");
      for (const y of [15, 30, 45, 60]) await touch("touchMove", y);
      // 처음 8px은 누른 것인지 끄는 것인지 가리는 데 쓴다.
      await expect.poll(at).toBeGreaterThan(35);
      await page.waitForTimeout(150);
      await touch("touchEnd");
      await expect.poll(at).toBe(0);
      await expect(sheet).toBeVisible();

      // 긴 창(운영의 로그인 창은 530px)도 짧게 튕기면 닫혀야 한다. 로컬에는 로그인 수단이 없어 창이 짧으므로 늘려 놓고 본다.
      await sheet.evaluate((el) => (el.style.minHeight = "600px"));
      head.y = (await sheet.locator(".dialog-head").boundingBox())!.y;
      await touch("touchStart");
      for (const y of [40, 80, 120]) await touch("touchMove", y);
      await touch("touchEnd");
      await expect(sheet).toHaveCount(0);
      await expect(open).toBeFocused();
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

test("랭킹 1위 칸: 긴 이름과 네 자리 점수가 세 폭에서 넘치지 않는다", async ({ page }) => {
  await page.goto("/#/demo/ranking");
  const lead = page.locator(".mmr-lead-card");
  await expect(lead).toBeVisible();
  await lead.locator(".stat-card-name").evaluate((el) => (el.textContent = "아주아주긴이름을가진참가자의스무글자이름"));
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await noHorizontalOverflow(page, `랭킹 ${width}`);
    const card = (await lead.boundingBox())!;
    const score = (await lead.locator(".stat-card-value").boundingBox())!;
    expect(score.x + score.width, `${width}px 점수`).toBeLessThanOrEqual(card.x + card.width);
  }
});

test("분석에서 고른 플레이어: 띄어쓰기 없는 스무 글자 이름도 360px에서 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/#/demo/ranking");
  await page.locator(".mmr-lead-card .stat-card-name").click();
  await page.getByRole("button", { name: "그래프 분석 보기" }).click();
  const name = page.locator(".profile-head h2");
  await name.evaluate((el) => (el.textContent = "아주아주긴이름을가진참가자의스무글자이름"));
  await noHorizontalOverflow(page, "고른 플레이어");
});

test("목록에서 누른 이름이 개인 기록 제목으로 이어지고, 키보드·동작 줄이기에서는 바로 열린다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const openFirst = async (how: "mouse" | "keyboard") => {
    await page.goto("/#/demo/ranking");
    const name = page.locator(".mmr-lead-card .stat-card-name");
    await expect(name).toBeVisible();
    // 개인 기록 코드를 먼저 받아 두어, 받는 시간 때문에 잇지 않는 경우를 뺀다.
    await page.evaluate(() => {
      const seen = window as unknown as { flights: string[] };
      seen.flights = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if ((options as KeyframeAnimationOptions).id === "name-flight") seen.flights.push(this.textContent!);
        return animate.call(this, frames, options);
      };
    });
    const who = (await name.textContent())!;
    if (how === "mouse") await name.click();
    else await name.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: who })).toBeVisible();
    await page.waitForTimeout(500);
    await noHorizontalOverflow(page, "이름이 옮겨 온 뒤");
    return { who, flights: await page.evaluate(() => (window as unknown as { flights: string[] }).flights) };
  };
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const mouse = await openFirst("mouse");
  expect(mouse.flights).toEqual([mouse.who]);
  await page.goto("about:blank");
  expect((await openFirst("keyboard")).flights).toEqual([]);
  await page.goto("about:blank");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await openFirst("mouse")).flights).toEqual([]);
});

for (const width of [360, 768, 1440]) {
  test(`개인 기록 바로가기 줄: 머리가 지나가면 나타나고 누른 구역으로 간다 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/#/demo/ranking");
    await page.locator(".mmr-lead-card .stat-card-name").click();
    const jump = page.getByRole("navigation", { name: "기록 안 바로가기" });
    await expect(page.getByRole("region", { name: "요약", exact: true })).toBeVisible();
    await expect(jump).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect(jump).toBeVisible();
    for (const [label, section] of [["동료·상대", "시너지"], ["맞대결", "다른 플레이어와 비교"], ["라인", "라인별"], ["경기", "참여 경기"]] as const) {
      await jump.getByRole("button", { name: label, exact: true }).click();
      await expect(jump.locator('[aria-current="true"]')).toHaveText(label);
      const region = page.getByRole("region", { name: section, exact: true });
      await expect(region).toBeFocused();
      // 구역 제목이 줄에 가려지지 않는다.
      const bar = (await jump.boundingBox())!;
      const title = (await region.getByRole("heading", { level: 2 }).boundingBox())!;
      expect(title.y, label).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(title.y, label).toBeLessThan(844);
    }
    for (const button of await jump.getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await noHorizontalOverflow(page, `바로가기 줄 ${width}`);
    await jump.getByRole("button", { name: "요약" }).click();
    await expect(page.getByRole("region", { name: "요약", exact: true })).toBeInViewport();
  });
}

test("PC 전광판: 긴 이름도 점수에 닿지 않고, 두 테마 모두 진영 면 위 이름이 흰색이다", async ({ page }) => {
  await page.goto("/#/demo");
  const board = page.locator(".scoreboard");
  await expect(board).toBeVisible();
  await board.locator(".sb-name-text").evaluateAll((names) => names.forEach((el) => (el.textContent = "아주아주긴이름을가진참가자의스무글자이름")));
  for (const width of [1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => moving(page)).toBe(0);
    await noHorizontalOverflow(page, `전광판 ${width}`);
    const [left, right] = await board.locator(".sb-series-num").all();
    const blue = (await board.locator(".sb-team.left").boundingBox())!;
    const red = (await board.locator(".sb-team.right").boundingBox())!;
    const leftScore = (await left!.boundingBox())!;
    expect(leftScore.x + leftScore.width, `${width}px 왼쪽 점수`).toBeLessThanOrEqual(blue.x);
    expect((await right!.boundingBox())!.x, `${width}px 오른쪽 점수`).toBeGreaterThanOrEqual(red.x + red.width);
  }
  for (const theme of ["dark", "light"]) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    const colors = await board.locator(".sb-name").evaluateAll((names) => [...new Set(names.map((el) => getComputedStyle(el).color))]);
    expect(colors, theme).toEqual(["rgb(255, 255, 255)"]);
  }
});

test("랭킹 1위 추이는 1200px부터 카드 안에 보인다", async ({ page }) => {
  const trend = page.locator(".mmr-lead-card").getByRole("img", { name: /^MMR 추이/ });
  await page.setViewportSize({ width: 1199, height: 900 });
  await page.goto("/#/demo/ranking");
  await expect(page.locator(".mmr-lead-card")).toBeVisible();
  await expect(trend).toHaveCount(0);
  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(trend).toBeVisible();
  await noHorizontalOverflow(page, "랭킹 1200");
});

test("PC 분석·챔피언·개인 기록: 1200px부터 배치가 바뀌고 그 아래는 그대로다", async ({ page }) => {
  // 분석: 이야기 카드가 긴 코멘트보다 먼저 온다(1199px에서는 코멘트 다음).
  const storyFirst = () =>
    page.evaluate(() => {
      const story = document.querySelector(".story-strip")!;
      const notes = document.querySelector(".commentary")!;
      return Boolean(story.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/#/demo/graphs");
  await expect(page.locator(".story-card .player-mark")).toHaveCount(4);
  expect(await storyFirst()).toBe(true);
  await page.setViewportSize({ width: 1199, height: 900 });
  await expect(page.locator(".story-card .player-mark")).toHaveCount(0);
  expect(await storyFirst()).toBe(false);

  // 챔피언: 점수 1위의 초상화.
  await page.goto("/#/demo/champions");
  const lead = page.locator(".ct-lead-card .champ-portrait");
  await expect(lead).toHaveCSS("width", "24px");
  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(lead).toHaveCSS("width", "120px");

  // 개인 기록: 최근 경기 다섯이 한 줄에 선다.
  await page.goto("/#/demo/p/demo-p03");
  const recent = page.locator(".recent-strip > li");
  await expect(recent).toHaveCount(5);
  const rowsOf = () => recent.evaluateAll((items) => new Set(items.map((item) => (item as HTMLElement).offsetTop)).size);
  expect(await rowsOf()).toBe(1);
  await page.setViewportSize({ width: 1199, height: 900 });
  expect(await rowsOf()).toBe(5);
});

test("PC 검색: 1200px부터 글자를 치지 않아도 사람을 고르고, 결과는 두 단이다", async ({ page }) => {
  await page.setViewportSize({ width: 1199, height: 900 });
  await page.goto("/#/demo/search");
  const board = page.getByRole("region", { name: "많이 나온 사람" });
  await expect(page.getByText("명 중에서 찾아요")).toBeVisible();
  await expect(board).toHaveCount(0);

  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(board.getByRole("button")).toHaveCount(24);
  const games = await board.locator(".hint").allTextContents();
  expect(games.map(parseFloat)).toEqual(games.map(parseFloat).sort((a, b) => b - a));

  // 띄어쓰기 없는 스무 글자 이름도 제 칸 안에서 꺾인다. 줄이 칸보다 넓어지면 옆 사람을 덮는다.
  const spill = await board.getByRole("listitem").first().evaluate((cell) => {
    const name = cell.querySelector(".name")!;
    const before = name.textContent;
    name.textContent = "가나다라마바사아자차카타파하가나다라마바";
    const over = cell.querySelector(".list-row")!.getBoundingClientRect().right - cell.getBoundingClientRect().right;
    name.textContent = before;
    return over;
  });
  expect(spill).toBeLessThanOrEqual(0.5);

  // 비교: 판에서 고른 사람은 눌린 채로 남고, 둘째를 누르면 비교 화면으로 간다.
  await page.getByRole("button", { name: "두 사람 비교" }).click();
  await board.getByRole("button").nth(0).click();
  await expect(board.getByRole("button").nth(0)).toHaveAttribute("aria-pressed", "true");
  await board.getByRole("button").nth(1).click();
  await expect(page).toHaveURL(/compare/);

  await page.goto("/#/demo/search?q=이");
  const found = page.getByRole("region", { name: "검색 결과" }).getByRole("listitem");
  await expect(found.first()).toBeVisible();
  const tops = () => found.evaluateAll((items) => items.slice(0, 2).map((item) => (item as HTMLElement).offsetTop));
  const [left, right] = await tops();
  expect(left).toBe(right);
  await page.setViewportSize({ width: 1199, height: 900 });
  const [first, second] = await tops();
  expect(second).toBeGreaterThan(first!);
});
