/*
 * 사용 안내(/guide)와 없는 주소 화면(404.html)을 사이트에서 고른 테마로 보여 준다.
 * 고른 값이 없거나 스크립트가 막히면 손대지 않아 기기 설정을 따른다.
 * 저장 이름과 값은 src/web/theme.ts의 THEME_KEY·THEMES와 같아야 한다. 빌드를 거치지 않는 파일이라 가져다 쓰지 못한다.
 * 색이 바뀌며 번쩍이지 않게 <head>에서 라이트 색 <link> 바로 뒤에 부른다(defer·async를 붙이지 않는다).
 */
(() => {
  let chosen = null;
  try {
    chosen = localStorage.getItem("naejeon.theme");
  } catch {
    // 보관소가 막힌 브라우저에서는 기기 설정을 따른다.
  }
  if (chosen === "light" || chosen === "dark") {
    document.getElementById("light-colors").media = chosen === "light" ? "all" : "not all";
  }
})();
