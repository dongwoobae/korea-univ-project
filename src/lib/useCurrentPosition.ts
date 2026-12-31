"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 현재 위치를 물어 핀을 찍을 때 쓴다. 응답은 몇 초 뒤에 온다. 기다리는 사이 `pin`이 바뀌었으면(직접 찍었으면) 성공도 실패도
 * 알리지 않고 버린다.
 */
export function useCurrentPosition(pin: string) {
  const [locating, setLocating] = useState(false);
  const pinRef = useRef(pin);
  useEffect(() => {
    pinRef.current = pin;
  }, [pin]);

  function locate(
    onLocated: (lat: number, lng: number) => void,
    onFailed?: () => void,
  ) {
    if (!navigator.geolocation) return;
    const asked = pinRef.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        if (pinRef.current === asked)
          onLocated(coords.latitude, coords.longitude);
      },
      () => {
        setLocating(false);
        if (pinRef.current === asked) onFailed?.();
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return { locating, locate };
}
