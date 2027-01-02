import { expect, test, type Page } from "@playwright/test";

// 첫 화면 소개(처음 온 방문자)와 예시 모임(#/demo). 로컬 가짜 로그인(AUTH_MODE=fake)을 쓴다.

function uniqueUser(prefix = "e2e-intro"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`;
}

async function noHorizontalOverflow(page: Page, where: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, where).toBeLessThanOrEqual(0);
}

const intro = (page: Page) => page.getByRole("region", { name: "이 사이트 소개" });

test.describe("처음 온 방문자 (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("소개 → 예시 모임(요약·기록·랭킹·개인 통계·그래프·시즌 요약) → 로그인하고 모임 만들기", async ({ page }) => {
    // 첫 화면이 불러오는 스크립트에는 예시 데이터 코드가 없다(예시 모임을 열 때만 불러온다).
    const scripts: string[] = [];
    page.on("response", async (response) => {
      if (response.url().endsWith(".js")) scripts.push(await response.text().catch(() => ""));
    });

    await page.goto("/");
    await expect(intro(page)).toBeVisible();
    await expect(intro(page)).toContainText("라이엇 전적에 남지 않아요");
    await expect(intro(page).getByRole("listitem")).toHaveCount(4);
    // 스크롤하지 않은 첫 화면(390×844)에 로그인 없이 팀 짜기 버튼이 다 보인다. 하단 탭에 가려도 안 된다.
    const tryNow = intro(page).getByRole("button", { name: "로그인 없이 팀 짜기" });
    const tryBox = (await tryNow.boundingBox())!;
    const tabsTop = (await page.getByRole("navigation", { name: "주 메뉴" }).boundingBox())!.y;
    expect(tryBox.y + tryBox.height).toBeLessThanOrEqual(Math.min(844, tabsTop));
    // 소개가 첫 화면 전체다. 기록이 없는 사람에게 빈 안내(아직 경기가 없어요·빈 검색·빈 요약)를 겹쳐 보이지 않는다.
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByText("아직 경기가 없어요.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "이름 넣고 팀 짜기" })).toHaveCount(0);
    // 라이엇 게임즈와 무관 고지도 그대로다.
    await expect(page.getByRole("contentinfo")).toContainText("라이엇 게임즈의 공식 서비스가 아니며");
    await noHorizontalOverflow(page, "소개");
    expect(scripts.some((s) => s.includes("빨간우체통"))).toBe(false);

    // 예시 모임
    await intro(page).getByRole("button", { name: "예시 기록 보기" }).click();
    await expect(page).toHaveURL(/#\/demo$/);
    const note = page.getByRole("note", { name: "예시 데이터 안내" });
    await expect(note).toContainText("예시 데이터예요");
    await expect(note.getByRole("button", { name: "내 모임 만들기" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "예시 모임 요약", level: 1 })).toBeVisible();
    expect(scripts.some((s) => s.includes("빨간우체통"))).toBe(true);
    await noHorizontalOverflow(page, "예시 요약");

    // 기록과 랭킹
    await page.getByRole("navigation", { name: "예시 모임 메뉴" }).getByRole("button", { name: "기록" }).click();
    await expect(page.getByRole("heading", { name: "기록", level: 1 })).toBeVisible();
    const ranking = page.getByRole("region", { name: "플레이어 랭킹" });
    await expect(ranking.getByRole("listitem").first()).toBeVisible();
    expect(await ranking.getByRole("listitem").count()).toBeGreaterThanOrEqual(5);
    await expect(page.getByRole("region", { name: "경기 목록" })).toBeVisible();
    await noHorizontalOverflow(page, "예시 기록");

    // 예시 모임의 마지막 모임은 지난 날짜라 기록은 전체로 열린다. 지난 모임을 고르고 랭킹 1위를 누른다.
    await expect(page.locator(".scope-basis")).toContainText("전체 누적");
    await page.getByRole("group", { name: "범위" }).getByRole("button", { name: /^지난 모임/ }).click();
    await expect(page.locator(".scope-basis")).toContainText("지난 모임");
    const firstName = (await ranking.getByRole("listitem").first().innerText()).trim().split(/\s+/)[1]!;
    await ranking.getByRole("listitem").first().getByRole("button").first().click();
    // 기록 화면에서 고른 범위를 개인 통계로 넘긴다(2026-11-18).
    await expect(page).toHaveURL(/#\/demo\/p\/demo-p\d\d\?scope=today$/);
    await expect(page.getByRole("heading", { name: firstName, level: 1 })).toBeVisible();
    await noHorizontalOverflow(page, "예시 개인 통계");

    // 그래프
    await page.goto("/#/demo/graphs");
    await expect(page.getByRole("heading", { name: "그래프 분석", level: 1 })).toBeVisible();
    await noHorizontalOverflow(page, "예시 그래프");
    // 분석 코멘트의 편성 균형 문장: "근거 경기"를 펴면 판정 경기 수와 같은 수가 나오고, 줄을 누르면 그 경기 상세로 간다.
    const fairRemark = page.getByRole("region", { name: "분석 코멘트" }).getByRole("listitem").filter({ hasText: "MMR 차 35점 이내" });
    const judged = (await fairRemark.innerText()).match(/판정 (\d+)경기/)![1];
    await fairRemark.getByText(`근거 경기 ${judged}`).click();
    await expect(fairRemark.getByText(`MMR 차가 큰 경기부터 · ${judged}경기`)).toBeVisible();
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/evidence-390.png`, fullPage: true });
    await noHorizontalOverflow(page, "예시 그래프 근거 경기");
    await fairRemark.locator(".evidence-rows button").first().click();
    await expect(page).toHaveURL(/#\/demo\/d\/[^/]+$/);
    await expect(page.getByRole("heading", { name: /^\d+경기 · (블루|레드)팀 승$/, level: 1 })).toBeVisible();

    // 시즌 요약
    await page.goto("/#/demo/season/demo-season1");
    await expect(page.getByRole("heading", { name: "예시 시즌 1 요약", level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "시상" }).getByRole("listitem").first()).toBeVisible();
    await noHorizontalOverflow(page, "예시 시즌 요약");

    // 예시에는 티어가 없다(조회 화면과 같은 모양).
    await expect(page.getByText(/티어/)).toHaveCount(0);

    // "내 모임 만들기"는 로그인 안내가 있는 모임 화면으로 간다.
    await page.getByRole("note", { name: "예시 데이터 안내" }).getByRole("button", { name: "내 모임 만들기" }).click();
    await expect(page).toHaveURL(/#\/group$/);
    await expect(page.getByRole("button", { name: "로그인하고 계속" })).toBeVisible();

    // 소개의 "로그인 없이 팀 짜기"는 참가자 고르기로 간다.
    await page.goto("/#/");
    await intro(page).getByRole("button", { name: "로그인 없이 팀 짜기" }).click();
    await expect(page).toHaveURL(/#\/pick$/);

    // "로그인하고 모임 만들기"는 로그인(가입) 창을 연다. 로그인하면 소개가 사라지고 원래 첫 화면이다.
    await page.goto("/#/");
    await intro(page).getByRole("button", { name: "로그인하고 모임 만들기" }).click();
    const dialog = page.getByRole("dialog", { name: "로그인" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "회원가입" })).toBeVisible();
    await dialog.getByLabel("계정 이름").fill(uniqueUser());
    await dialog.getByRole("button", { name: "개발용 로그인" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("banner").getByRole("button", { name: "로그인됨" })).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
    await expect(page.getByText("아직 경기가 없어요.")).toBeVisible();
  });

  test("로그인한 사람·기기에 기억이 있는 사람의 첫 화면에는 소개가 없다", async ({ page }) => {
    await page.request.post("/api/auth/fake-login", { data: { subject: uniqueUser() } });
    await page.goto("/");
    await expect(page.getByRole("banner").getByRole("button", { name: "로그인됨" })).toBeVisible();
    await expect(page.getByText("아직 경기가 없어요.")).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
    // 저장한 경기가 없으면 빈 안내는 "지금 할 일" 하나다. 빈 전적 검색·빈 요약 패널을 겹쳐 두지 않는다(CLAUDE.md 8절).
    await expect(page.getByRole("region", { name: "전적 검색" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "기록 요약 안내" })).toHaveCount(0);

    // 로그아웃해도 이 기기에 기억한 모임이 있으면 소개를 다시 보여주지 않는다.
    await page.request.post("/api/groups", { data: { requestId: crypto.randomUUID() } });
    await page.reload();
    await expect(page.getByRole("banner").getByRole("button", { name: "로그인됨" })).toBeVisible();
    await page.request.post("/api/auth/logout");
    await page.reload();
    await expect(page.getByRole("banner").getByRole("button", { name: "로그인", exact: true })).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
    // 로그인 전에는 기록이 없다고 하지 않는다. 팀 짜기는 그대로 바로 된다.
    const now = page.getByRole("region", { name: "지금 할 일" });
    await expect(now).toContainText("로그인하면 모임 기록이 보여요");
    await expect(now.getByRole("button", { name: "이름 넣고 팀 짜기" })).toBeVisible();
    await expect(page.getByText("아직 경기가 없어요.")).toHaveCount(0);
  });
});

test("1440px: 소개와 예시 모임이 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(intro(page)).toBeVisible();
  await noHorizontalOverflow(page, "소개 1440");
  await page.goto("/#/demo/records");
  await expect(page.getByRole("heading", { name: "기록", level: 1 })).toBeVisible();
  await noHorizontalOverflow(page, "예시 기록 1440");
});

test("경기 상세는 첫 화면에서 이긴 팀을 글자로 알려 준다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/demo/d/demo-m0110");
  await expect(page.getByRole("heading", { name: "110경기 · 블루팀 승", level: 1 })).toBeInViewport();
  await expect(page.getByRole("region", { name: "블루팀" }).getByRole("heading")).toContainText("승리");
  await expect(page.getByRole("region", { name: "레드팀" }).getByRole("heading")).toContainText("패배");
  await expect(page.getByText("승리 팀: 블루팀")).toBeVisible();
  await noHorizontalOverflow(page, "예시 경기 상세 390");
});

test("예시 요약의 '승률 순위 전체'는 전체 범위로 열리고, 없는 사람·경기는 제목과 돌아갈 버튼을 보인다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/demo");
  const topFive = page.locator(".dash-rank-list .rank-person");
  const firstOnSummary = await topFive.first().textContent();
  await page.getByRole("button", { name: "승률 순위 전체" }).click();
  // 예시 모임에는 "오늘" 경기가 있어 범위를 적지 않으면 오늘로 열렸다(2026-11-26 QA-10).
  await expect(page).toHaveURL(/#\/demo\/records\?scope=all/);
  await expect(page.locator(".scope-basis")).toContainText("전체 누적");
  await expect(page.locator(".rank-person").first()).toHaveText(firstOnSummary ?? "");

  for (const [path, title] of [
    ["/#/demo/p/nope", "참가자를 찾을 수 없어요"],
    ["/#/demo/d/nope", "경기를 찾을 수 없어요"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.getByRole("button", { name: "기록으로" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "기록" })).toBeVisible();
  }
});

test("기록 화면이 열린 채 조건 붙은 주소로 바뀌면 그 조건을 따르고, 메뉴 '기록'은 보던 조건을 지킨다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/demo/records?scope=today");
  await expect(page.locator(".scope-basis")).toContainText("지난 모임");
  // 같은 탭 주소창에 공유 링크를 붙여 넣은 경우. 고치기 전에는 주소가 ?scope=today로 되돌아갔다(2026-11-27 QA-13).
  await page.evaluate(() => {
    location.hash = "#/demo/records?scope=all&who=demo-p02";
  });
  await expect(page).toHaveURL(/scope=all/);
  await expect(page).toHaveURL(/who=demo-p02/);
  await expect(page.locator(".scope-basis")).toContainText("전체 누적");
  // 메뉴의 "기록"은 조건 없는 주소로 가지만 화면은 보던 조건 그대로이고 주소도 그 조건으로 다시 적힌다.
  await page.getByRole("navigation").getByRole("button", { name: "기록", exact: true }).first().click();
  await expect(page).toHaveURL(/scope=all/);
  await expect(page).toHaveURL(/who=demo-p02/);
  await expect(page.locator(".scope-basis")).toContainText("전체 누적");
});

test("예시 모임 상단 [피드백]을 키보드로 누르면 초점이 본문으로 간다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/demo");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.locator(".topbar").getByRole("link", { name: "피드백" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/feedback/);
  // 누른 버튼이 상단 바와 함께 바뀌어 초점이 body로 떨어지던 것(QA-12). 이제 main이 받는다.
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("MAIN");
});

test("기록: 390px 첫 화면에 순위가 보이고, 기간 고르기는 네 화면에서 같은 모양이다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/demo/records?scope=today");
  // 제목·필터·기준 줄이 길어지면 첫 순위가 하단 메뉴(약 780px) 뒤로 밀린다.
  const first = page.locator(".rank-person").first();
  await expect(first).toBeVisible();
  const box = (await first.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(780);

  const shapes = [];
  for (const path of ["records?scope=all", "graphs", "p/demo-p03", "compare/demo-p03/demo-p01"]) {
    await page.goto(`/#/demo/${path}`);
    const all = page.getByRole("group", { name: "범위" }).getByRole("button", { name: "전체", exact: true });
    await expect(all).toHaveAttribute("aria-pressed", "true");
    // 고른 칸의 색이 바뀌는 중(120ms)에 재면 화면마다 값이 달라진다.
    await all.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    shapes.push(await all.evaluate((el) => {
      const own = getComputedStyle(el);
      return [Math.round(el.getBoundingClientRect().height), own.borderRadius, own.outlineWidth, own.backgroundColor].join(" ");
    }));
  }
  expect(new Set(shapes).size, shapes.join(" | ")).toBe(1);
});

test("개인 기록: 티어·승률이 한 카드에 있고, 적힌 MMR과 추이 끝 숫자가 같다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/demo/p/demo-p03?scope=all");
  const profile = page.getByRole("region", { name: "요약", exact: true });
  const tier = profile.getByRole("group", { name: "내전 티어" });
  const now = /MMR (\d+)/.exec(await tier.innerText())![1]!;
  await expect(profile.getByRole("img", { name: /^MMR 추이/ })).toHaveAttribute("aria-label", new RegExp(`지금 ${now},`));

  // 넓은 화면에서는 휘장과 고리가 같은 줄에 나란히 있다.
  const emblem = (await tier.locator(".tier-frame").boundingBox())!;
  const ring = (await profile.locator(".ring").boundingBox())!;
  expect(Math.abs(emblem.y - ring.y)).toBeLessThanOrEqual(1);
  expect(ring.x).toBeGreaterThan(emblem.x + emblem.width);
});
