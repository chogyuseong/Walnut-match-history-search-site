import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { routePreload } from "./scripts/route-preload-plugin.mjs";
import { searchIndex } from "./scripts/search-index-plugin.mjs";
import { webAnalytics } from "./scripts/web-analytics-plugin.mjs";

// 화면은 정적 파일로 빌드해 Worker와 함께 배포한다. 서버 렌더링은 쓰지 않는다.
export default defineConfig({
  root: "src/web",
  // routePreload: 조회 링크·참가 신청·예시 모임 주소로 들어오면 그 화면 조각을 진입 JS와 함께 받게 한다(빌드 때만).
  // searchIndex: 운영 빌드(--mode deploy-production)만 검색엔진에 열고 나머지는 막는다(robots.txt·noindex, 빌드 때만).
  // webAnalytics: 운영 빌드이고 토큰이 있을 때만 방문자 수 비컨을 넣는다(빌드 때만).
  plugins: [react(), routePreload(), searchIndex(), webAnalytics()],
  // 저장소 맨 위 public/(정적 헤더 파일 _headers 등)을 빌드 결과(dist/web)에 그대로 복사한다.
  publicDir: "../../public",
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    // 지원하는 가장 오래된 브라우저. Vite 기본값과 같지만, 적어 두지 않으면 Vite를 올릴 때 조용히 높아진다.
    // 문법만 맞춰 준다. 새 메서드는 바꿔 주지 않으므로 tsconfig.web.json의 lib(ES2022)와 eslint.config.js가 막는다.
    target: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"],
    // 소스맵(.map)은 만들되 JS에 //# sourceMappingURL 주석을 넣지 않는다(브라우저가 찾지 않음). 오류 기록의 스택을
    // 원래 코드 위치로 되돌릴 때 dist/web/assets/*.map을 손으로 쓴다. 배포에는 올라가지 않는다(public/.assetsignore).
    sourcemap: "hidden",
    rolldownOptions: {
      output: {
        // 화면은 src/web/lazyScreens.ts에서 화면 단위로 나눈다. 여기서는 React를 따로 떼어
        // 화면 코드가 바뀌어도 브라우저 캐시에 남은 React 조각을 다시 받지 않게 한다.
        codeSplitting: {
          groups: [
            { name: "vendor-react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            // 화면 부품은 읽기 쉽게 여러 파일로 나눴지만 조각은 하나로 묶는다. 파일마다 부르는 화면 조합이 달라 따로 두면
            // 조각이 5개 늘고, 첫 화면의 주소 미리 받기 표(route-preload)가 커져 check:bundle 첫 화면 예산(17KB)을 넘었다.
            // 부품 파일을 새로 만들면 여기 이름도 더한다.
            // includeDependenciesRecursively를 끄지 않으면 부품이 부르는 ui.tsx·format.ts까지 이 조각으로 끌려 와 첫 화면이 이 조각을 받게 된다.
            {
              name: "screenKit",
              test: /[\\/]src[\\/]web[\\/](screenKit|roleIcon|routeScope|rankBadges|trendLines|rateMeters|motionParts)\.tsx$/,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
  server: {
    // 개발 중에는 API 요청을 로컬 Worker(wrangler dev)로 넘긴다.
    // 끝의 "/"를 빼면 소스 파일 /api.ts까지 Worker로 넘어가 화면이 하얗게 뜬다.
    proxy: { "/api/": "http://127.0.0.1:8787" },
  },
});
