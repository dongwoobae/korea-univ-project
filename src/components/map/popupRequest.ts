/**
 * 목록·검색에서 고른 곳의 정보창을 여는 요청 하나. 지도 이동이 끝나는 때와 묶음이 풀려 그 마커가 그려지는 때가 달라, 둘 다 된 뒤
 * 한 번만 연다(docs/specs/2026-12-22-ux-improvements-design.md 5.1). Leaflet에 기대지 않게 마커의 모양만 받는다.
 */
export function createPopupRequests<Marker extends { openPopup(): unknown }>({
  isOnMap,
  onOpen,
  defer,
}: {
  isOnMap: (marker: Marker) => boolean;
  onOpen: (marker: Marker, label: string) => void;
  /** 마커가 놓이는 순간에는 열지 않는다. React가 효과를 정리했다 다시 돌리면(StrictMode) 방금 연 정보창이 마커와 함께 닫힌다 */
  defer: (run: () => void) => void;
}) {
  const markers = new Map<string, Marker>();
  let pending: { key: string; label: string; arrived: boolean } | null = null;

  function tryOpen() {
    if (!pending?.arrived) return;
    const marker = markers.get(pending.key);
    if (!marker || !isOnMap(marker)) return;
    const { label } = pending;
    pending = null;
    marker.openPopup();
    onOpen(marker, label);
  }

  return {
    /** 마커가 지도에 놓일 때마다 부른다. 빠진 마커는 `isOnMap`이 거른다 */
    register(key: string, marker: Marker) {
      markers.set(key, marker);
      if (pending?.key === key) defer(tryOpen);
    },
    start(key: string, label: string) {
      pending = { key, label, arrived: false };
    },
    arrive() {
      if (pending) pending.arrived = true;
      tryOpen();
    },
    cancel() {
      pending = null;
    },
    pendingKey: () => pending?.key ?? null,
  };
}
