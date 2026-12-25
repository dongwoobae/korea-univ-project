const SEEN_KEY = "ku_guide_seen";

/** 가이드가 생기기 전에 다녀간 사람도 거른다. 언어·테마·즐겨찾기처럼 이 지도가 남긴 값(`ku_`)이 하나라도 있으면 처음이 아니다 */
export function readGuideSeen() {
  try {
    return Object.keys(localStorage).some((key) => key.startsWith("ku_"));
  } catch {
    // 읽지 못하면 남기지도 못해 올 때마다 뜬다
    return true;
  }
}

export function writeGuideSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "true");
  } catch {
    // 남기지 못해도 이번에는 닫힌다
  }
}
