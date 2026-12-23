const SEEN_KEY = "ku_filter_tip_seen";

export function readFilterTipSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === "true";
  } catch {
    // 읽지 못하면 남기지도 못해 올 때마다 뜬다
    return true;
  }
}

export function writeFilterTipSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "true");
  } catch {
    // 남기지 못해도 이번에는 닫힌다
  }
}
