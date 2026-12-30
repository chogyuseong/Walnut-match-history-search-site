import { describe, expect, it } from "vitest";
import { TITLE_GRADES } from "../src/shared/titles";

// 스타일은 src/web/styles/ 아래 여러 파일이고(styles.css는 @import 목록뿐) 토큰 블록도 여러 파일에 있다(.viz-root 등).
// 파일 이름의 번호 순서가 @import 순서라 이름순으로 이어 붙이면 한 파일일 때와 같다.
const cssFiles = import.meta.glob<string>("../src/web/styles/*.css", { query: "?raw", import: "default", eager: true });
const css = Object.keys(cssFiles)
  .sort()
  .map((path) => cssFiles[path]!)
  .join("\n");

// 두 테마(dark·light)의 색 토큰이 WCAG 대비 기준을 지키는지 스타일 파일을 직접 읽어 검사한다.
// 기준은 저장소 맨 위 CLAUDE.md 5절: 글자 4.5:1, 컨트롤 경계와 승률 막대 3:1. 반투명(rgba) 틴트는 검사하지 않는다.
// MMR 티어는 랭킹 순위표에서만 칭호 색(--title-*)을 다시 써서 칭호 검사가 함께 맡는다. 순위는 본문·보조 글자 색이다. 칭호는 등급 색(--title-1~8)을 따로 검사한다.
// light는 dark 토큰(:root 블록)을 물려받고 바뀐 값만 덮어쓴다.

/** 선택자 묶음(예: `:root,\n[data-theme="dark"]`)으로 시작하는 블록 안의 `--이름: #hex;` 선언을 모두 모은다. */
function tokensOf(selectorPattern: RegExp): Map<string, string> {
  const out = new Map<string, string>();
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of css.matchAll(blockRe)) {
    const selector = match[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!selectorPattern.test(selector)) continue;
    for (const decl of match[2]!.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) out.set(decl[1]!, decl[2]!.toLowerCase());
  }
  return out;
}

// 테마 토큰과 라인·이야기 카드 색은 같은 선택자(`:root, [data-theme="dark"]`)의 두 블록에 나뉘어 있다. 둘 다 모인다.
const dark = tokensOf(/^:root,\s*\[data-theme="dark"\]$/);
const light = new Map([...dark, ...tokensOf(/^\[data-theme="light"\]$/)]);
// 막대 바탕: .viz-root(다크)과 [data-theme="light"] .viz-root.
const vizDark = tokensOf(/^\.viz-root$/);
const vizLight = new Map([...vizDark, ...tokensOf(/^\[data-theme="light"\] \.viz-root$/)]);

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** color-mix(in srgb, front percent%, back)과 같은 색. */
function mix(front: string, back: string, percent: number): string {
  const channels = [1, 3, 5].map((i) => {
    const [f, b] = [front, back].map((hex) => parseInt(hex.slice(i, i + 2), 16)) as [number, number];
    return Math.round((f * percent + b * (100 - percent)) / 100).toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

/** 승률 3단(CLAUDE.md 5절)이 가리키는 토큰: 높음 강조색 · 기준 주요 글자 · 낮음 보조 글자. */
const HEAT_TIERS = { high: "--ih-accent", mid: "--ih-text", low: "--ih-text-secondary" } as const;

/** `.heat-h1, .heat-h2 … { --heat: var(--토큰); }`처럼 선택자 묶음에 heat 클래스가 든 블록의 --heat 값을 클래스별로 모은다. */
function heatTokenOf(): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const value = /--heat\s*:\s*var\((--[\w-]+)\)/.exec(match[2]!)?.[1];
    if (!value) continue;
    for (const cls of match[1]!.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(heat-[\w]+)/g)) out.set(cls[1]!, value);
  }
  return out;
}
const heatTokens = heatTokenOf();
const THEMES = [
  { name: "dark", t: dark, viz: vizDark },
  { name: "light", t: light, viz: vizLight },
] as const;

describe("테마 색 대비", () => {
  it("토큰을 읽었다", () => {
    expect(dark.get("--ih-bg")).toBe("#131416");
    expect(light.get("--ih-bg")).toBe("#f7f7f5");
    expect(dark.get("--pos-top")).toMatch(/^#/);
    expect(vizDark.get("--viz-track")).toMatch(/^#/);
    expect(vizLight.get("--viz-track")).toMatch(/^#/);
  });

  it("바이올렛 테마는 없다", () => {
    expect(css).not.toMatch(/data-theme="violet"/);
  });

  it("승률 색은 3단뿐이다: 높음 h1~h4 강조색, 기준 0 주요 글자, 낮음 l1~l4 보조 글자", () => {
    for (const k of ["h1", "h2", "h3", "h4"]) expect(heatTokens.get(`heat-${k}`)).toBe(HEAT_TIERS.high);
    expect(heatTokens.get("heat-0")).toBe(HEAT_TIERS.mid);
    for (const k of ["l1", "l2", "l3", "l4"]) expect(heatTokens.get(`heat-${k}`)).toBe(HEAT_TIERS.low);
  });

  it("장식 그라데이션·금은동 토큰이 없다", () => {
    expect(css).not.toMatch(/gradient\(/);
    expect(css).not.toMatch(/--ih-accent-(medal-gold|silver|bronze)\s*:/);
  });

  it("저장됨·주의·신호 전용 색 토큰이 없다(중립색 + 아이콘·명도로 표시)", () => {
    expect(css).not.toMatch(/--(ih-)?(ok|warn)-(bg|text|line)\s*:/);
    expect(css).not.toMatch(/--(sig-[a-z]+|on-sig)\s*:/);
  });

  for (const { name, t, viz } of THEMES) {
    describe(name, () => {
      const get = (key: string) => {
        const v = t.get(key);
        if (!v) throw new Error(`${name}: ${key} 없음`);
        return v;
      };
      /** 대비가 기준 이상인지. 실패 메시지에 토큰 이름과 값을 남긴다. */
      const atLeast = (fg: string, bg: string, min: number) => {
        const ratio = contrast(get(fg), get(bg));
        expect(ratio, `${name}: ${fg} ${get(fg)} / ${bg} ${get(bg)} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
      };

      it("팀 짜기의 내전 티어 글자 vs 진영 칸·고른 칸·쉬는 사람 칸 4.5:1", () => {
        // 진영 칸의 바탕은 다크에서 반투명이라 화면 배경에 겹친 색으로 잰다.
        const seatBg = (key: string) => {
          const value = new RegExp(`${key}\\s*:\\s*rgba\\((\\d+), (\\d+), (\\d+), ([\\d.]+)\\)`).exec(css);
          if (name === "light" || !value) return get(key);
          const hex = `#${value.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
          return mix(hex, get("--ih-bg"), Number(value[4]) * 100);
        };
        for (const tier of ["--title-4", "--title-3", "--rate-hue-3", "--ih-text-secondary", "--rate-hue-2"])
          for (const bg of ["--ih-win-bg", "--ih-win-bg-hover", "--ih-loss-bg", "--ih-loss-bg-hover", "--ih-selected", "--ih-button"]) {
            const ratio = contrast(get(tier), seatBg(bg));
            expect(ratio, `${name}: ${tier} / ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
          }
      });

      it("본문·보조 글자 vs 화면 배경·패널·보조 면 4.5:1", () => {
        for (const fg of ["--ih-text", "--ih-text-secondary"])
          for (const bg of ["--ih-bg", "--ih-panel", "--ih-subtle"]) atLeast(fg, bg, 4.5);
      });

      it("강조 글자(고른 메뉴·칸, 올린 링크) vs 화면 배경·패널·선택 배경 4.5:1", () => {
        for (const bg of ["--ih-bg", "--ih-panel", "--ih-selected"]) atLeast("--ih-accent", bg, 4.5);
      });

      it("주 버튼 글자 vs 채움·호버 4.5:1", () => {
        atLeast("--ih-on-primary", "--ih-primary", 4.5);
        atLeast("--ih-on-primary", "--ih-primary-hover", 4.5);
      });

      // 보조 버튼은 테두리가 없고 면(--ih-button)만 있다. 글자가 버튼임을 알리므로 평소와 올렸을 때 모두 읽혀야 한다.
      it("보조 버튼 글자 vs 면·올린 면 4.5:1", () => {
        for (const fg of ["--ih-text", "--ih-text-secondary"])
          for (const bg of ["--ih-button", "--ih-button-hover"]) atLeast(fg, bg, 4.5);
      });

      // 전광판(.sb-score)의 진영 면 위 글자는 두 테마 모두 흰색이다. 진 쪽의 흐린 면에서도 점수와 "패배"가 읽혀야 한다.
      it("전광판 진영 면 넷 위 흰 글자 4.5:1", () => {
        for (const face of ["--side-blue", "--side-blue-off", "--side-red", "--side-red-off"]) {
          const ratio = contrast("#ffffff", get(face));
          expect(ratio, `${name}: 흰 글자 / ${face} ${get(face)} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
        }
      });

      // 이긴 팀 줄·두 팀 상자·편성 칸은 진영의 옅은 면이고, 그 위에 이름과 진영 글자가 놓인다.
      it("진영의 옅은 면 위 본문·보조·진영 글자 4.5:1", () => {
        for (const [face, accent, tone] of [
          ["--ih-win-bg", "--ih-win-accent", "--ih-win-text"],
          ["--ih-loss-bg", "--ih-loss-accent", "--ih-loss-text"],
        ] as const)
          for (const under of ["--ih-bg", "--ih-panel"]) {
            // 다크의 옅은 면은 진영 색을 12% 얹은 반투명이라 아래 바탕과 섞은 색으로 잰다. 라이트는 불투명한 값이다.
            const ground = t.get(face) ?? mix(get(accent), get(under), 12);
            for (const fg of ["--ih-text", "--ih-text-secondary", tone]) {
              const ratio = contrast(get(fg), ground);
              expect(ratio, `${name}: ${fg} / ${face} ${ground} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
            }
          }
      });

      // 선수 문양: 여섯 색을 패널에 섞은 옅은 면 위에 같은 색 글자. "배치" 네모(16-mmr-tier.css .placing)는 보조 글자색이라 일곱 번째다.
      // 가장 작은 글자는 "배치"의 12px이다.
      it("선수 문양 글자 vs 문양 면 4.5:1", () => {
        const percent = Number(/var\(--mark\) (\d+)%, var\(--ih-panel\)/.exec(css)?.[1]);
        expect(percent).toBeGreaterThan(0);
        const marks = [...css.matchAll(/--mark: var\((--[\w-]+)\)/g)].map((m) => m[1]!);
        expect(new Set(marks).size).toBe(7);
        for (const token of marks) {
          const face = mix(get(token), get("--ih-panel"), percent);
          const ratio = contrast(get(token), face);
          expect(ratio, `${name}: ${token} / 문양 면 ${face} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
        }
      });

      it("컨트롤 경계 vs 패널·화면 배경 3:1", () => {
        for (const bg of ["--ih-panel", "--ih-bg"]) atLeast("--ih-control-border", bg, 3);
      });

      // 저장됨·주의는 5단계부터 중립색 + 아이콘이라 따로 검사할 색이 없다(본문 글자 검사에 든다).
      it("승·패·오류 글자 vs 패널 4.5:1, 승패 색 칸 위 글자 4.5:1", () => {
        for (const fg of ["--ih-win-text", "--ih-loss-text", "--ih-danger"])
          atLeast(fg, "--ih-panel", 4.5);
        atLeast("--ih-on-win", "--ih-win-accent", 4.5);
        atLeast("--ih-on-loss", "--ih-loss-accent", 4.5);
      });

      // 승·패 수 막대(.wl-count-*, MMR 랭킹 "경기"·챔피언 티어 "판"): 채운 칸 안의 승·패 수는 --ih-on-win·--ih-on-loss 글자다.
      // 다크는 #131416(흰 글자는 승 채움 위 3.4:1이라 안 된다), 라이트는 흰색. 막대는 표 칸(패널·화면 배경) 위의 그래픽이라 3:1.
      it("승·패 수 막대: 채움 위 숫자 4.5:1, 채움 vs 패널·화면 배경 3:1", () => {
        atLeast("--ih-on-win", "--ih-win-accent", 4.5);
        atLeast("--ih-on-loss", "--ih-loss-accent", 4.5);
        for (const fill of ["--ih-win-accent", "--ih-loss-accent"])
          for (const bg of ["--ih-panel", "--ih-bg"]) atLeast(fill, bg, 3);
        expect(get("--ih-on-win")).toBe(name === "dark" ? "#131416" : "#ffffff");
      });

      // 기록이 적을 때의 예상 승률 막대(.forecast-bar.muted): 바탕만 진영 색 45% + 화면 배경으로 흐리고 글자는 본문색이다.
      it("흐린 예상 승률 막대 위 글자 4.5:1", () => {
        const percent = Number(/\.forecast-bar\.muted \.fc-seg \{[^}]*var\(--fc-tone\) (\d+)%, var\(--ih-bg\)/.exec(css)?.[1]);
        expect(percent).toBeGreaterThan(0);
        for (const tone of ["--ih-win-accent", "--ih-loss-accent"])
          expect(contrast(get("--ih-text"), mix(get(tone), get("--ih-bg"), percent)), `${name}: ${tone}`).toBeGreaterThanOrEqual(4.5);
      });

      it("라인 색 글자 vs 바탕·패널 4.5:1", () => {
        for (const pos of ["top", "jungle", "mid", "adc", "support"])
          for (const bg of ["--ih-bg", "--ih-panel"]) atLeast(`--pos-${pos}`, bg, 4.5);
      });

      it("섞기 공정성 띠: 채운 두 구간(본문·보조 글자색) 위 숫자(화면 배경색) 4.5:1", () => {
        for (const fill of ["--ih-text", "--ih-text-secondary"]) atLeast("--ih-bg", fill, 4.5);
      });

      it("승률 3단 글자 vs 패널·표 칸 바탕(보조 면)·고른 사람 줄 바탕(선택 배경) 4.5:1, 세 단이 서로 다른 색", () => {
        for (const token of Object.values(HEAT_TIERS))
          for (const bg of ["--ih-panel", "--ih-subtle", "--ih-selected"]) atLeast(token, bg, 4.5);
        expect(new Set(Object.values(HEAT_TIERS).map(get)).size).toBe(3);
      });

      it("승률 막대 세 색·속 빈 막대 테두리 vs 막대 바탕 3:1", () => {
        const track = viz.get("--viz-track")!;
        for (const token of Object.values(HEAT_TIERS)) {
          const bar = get(token);
          const ratio = contrast(bar, track);
          expect(ratio, `${name}: ${token} ${bar} / track ${track} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(3);
        }
      });

      it("이야기 카드 라벨 색 vs 카드 바탕·고른 카드 바탕 4.5:1", () => {
        for (const kind of ["streak", "upset", "pair", "attendance"])
          for (const bg of ["--ih-subtle", "--ih-selected"]) atLeast(`--story-${kind}`, bg, 4.5);
      });

      // 랭킹 요약 카드 제목이 이야기 카드 색 셋을 다시 쓴다(.mmr-cards). 그 카드 바탕은 패널이다.
      it("랭킹 요약 카드 제목 색 vs 카드 바탕(패널) 4.5:1", () => {
        for (const kind of ["streak", "upset", "attendance"]) atLeast(`--story-${kind}`, "--ih-panel", 4.5);
      });

      // 팀 짜기 콤비 배지(.combo-hue-1~4)는 이야기 카드 색 넷을 글자로 쓴다. 팀 줄 바탕은 패널, 호버 때 보조 면, 고른 줄은 선택 배경.
      it("콤비 배지 색 넷 vs 팀 줄 세 바탕 4.5:1", () => {
        for (const kind of ["streak", "upset", "pair", "attendance"])
          for (const bg of ["--ih-panel", "--ih-subtle", "--ih-selected"]) atLeast(`--story-${kind}`, bg, 4.5);
      });

      // 섞기 공정성 분포 띠(.fair-seg-*): 화면 배경 위의 색 띠라 3:1, 띠 안 경기 수는 --ih-bg 글자라 4.5:1.
      // 큰 숫자(.fair-pct, 균형 연두)는 패널 위 글자라 4.5:1.
      it("섞기 공정성 띠 세 색 vs 화면 배경 3:1, 띠 안 숫자 4.5:1, 큰 숫자 vs 패널 4.5:1", () => {
        for (const token of ["--story-streak", "--ih-accent", "--story-upset"]) {
          atLeast(token, "--ih-bg", 3);
          atLeast("--ih-bg", token, 4.5);
        }
        atLeast("--story-streak", "--ih-panel", 4.5);
      });

      // 칭호는 화면 배경·패널 위에, 목록 줄 호버(보조 면)와 고른 줄·내 줄(선택 배경) 위에도 놓인다. 12px 글자라 4.5:1.
      it("칭호 등급 색 여덟 개 vs 칭호가 놓이는 네 바탕 4.5:1, 서로 다른 값", () => {
        for (const grade of TITLE_GRADES)
          for (const bg of ["--ih-bg", "--ih-panel", "--ih-subtle", "--ih-selected"]) atLeast(`--title-${grade}`, bg, 4.5);
        expect(new Set(TITLE_GRADES.map((g) => get(`--title-${g}`))).size).toBe(TITLE_GRADES.length);
      });

      // 승률 여섯 색(rate-hue): 플레이어 × 라인 칸 숫자(보조 면 위)·라인별 승률 숫자(패널 위) 4.5:1,
      // 라인별 승률 막대는 막대 바탕 위 3:1. 여섯 색은 서로 다르다.
      it("승률 여섯 색 vs 표 칸 바탕·패널 4.5:1, 막대 바탕 3:1, 서로 다른 값", () => {
        const hues = [1, 2, 3, 4, 5, 6].map((n) => `--rate-hue-${n}`);
        for (const token of hues) {
          for (const bg of ["--ih-subtle", "--ih-panel"]) atLeast(token, bg, 4.5);
          const ratio = contrast(get(token), viz.get("--viz-track")!);
          expect(ratio, `${name}: ${token} / track`).toBeGreaterThanOrEqual(3);
        }
        expect(new Set(hues.map(get)).size).toBe(6);
      });

      // 챔피언 티어 칸(.ct-tier-mark)은 --champ-tier-1~5로 채운 육각형이고 숫자는 --ih-bg 글자다.
      // 표식은 패널 위의 그래픽이라 패널 대비 3:1, 다섯 색은 서로 다르다.
      it("챔피언 티어 칸 채움 다섯 색 위 숫자 4.5:1, 패널 대비 3:1, 서로 다른 값", () => {
        const tiers = [1, 2, 3, 4, 5].map((n) => `--champ-tier-${n}`);
        for (const token of tiers) {
          atLeast("--ih-bg", token, 4.5);
          atLeast(token, "--ih-panel", 3);
        }
        expect(new Set(tiers.map(get)).size).toBe(5);
      });

      // 높은 등급(1)일수록 밝다. 라이트는 흰 바탕 대비 때문에 폭이 좁지만 같은 방향으로 둔다.
      it("칭호 등급 색은 1등급에서 아래로 갈수록 휘도가 줄어든다", () => {
        const lums = TITLE_GRADES.map((g) => luminance(get(`--title-${g}`)));
        for (let i = 1; i < lums.length; i++)
          expect(lums[i], `${name}: --title-${i + 1}이 --title-${i}보다 밝다`).toBeLessThan(lums[i - 1]!);
      });
    });
  }
});
