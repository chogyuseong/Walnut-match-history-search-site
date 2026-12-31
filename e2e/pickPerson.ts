import type { Locator } from "@playwright/test";

/** 사람 고르기 상자에서 이름으로 고른다. 배치를 마친 사람은 글 뒤에 "· 골드 III"가 붙어 글 전체로는 찾을 수 없다. */
export async function pickPerson(select: Locator, name: string) {
  await select.selectOption(await select.locator("option", { hasText: name }).getAttribute("value"));
}
