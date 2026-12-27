"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FeatureCollection } from "geojson";
import { assignCampusesToBuildings } from "@/lib/campusGeometry";
import {
  reloadFacilityTypes,
  useFacilityTypes,
} from "@/lib/facilityTypesStore";
import type { Landmark, MapFacility, SlopeSegment } from "@/types/domain";

/** 개별 데이터 소스의 로드 상태. */
export type SourceStatus = "loading" | "error" | "ready";

export type MapDataSource =
  "buildings" | "facilities" | "slopes" | "landmarks" | "facilityTypes";

export type MapDataStatuses = Record<MapDataSource, SourceStatus>;
export type MapDataRetry = Record<MapDataSource, () => void>;

/**
 * 지도에 필요한 원격 데이터(건물 GeoJSON·시설·시설유형·경사·캠퍼스 경계)를
 * 로드하는 훅. 지도 상호작용 로직(refs/이벤트)과 분리하기 위해 추출.
 * 시설 유형은 관리자 화면과 같이 쓰는 facilityTypesStore에서 받는다.
 *
 * 소스별로 status(loading|error|ready)와 retry를 노출한다. 접근성 데이터
 * (facilities/slopes)의 실패는 빈 배열로 대체하지 않고 error 상태로 유지해
 * "정보 없음"과 구분한다.
 */
export function useMapData() {
  const [geoData, setGeoData] = useState<FeatureCollection | null>(null);
  // geoData가 교체될 때마다 증가 — 소비자가 GeoJSON 레이어 리마운트 key로
  // 사용한다(전체 데이터를 직렬화해 비교하는 비용 회피).
  const [geoDataVersion, setGeoDataVersion] = useState(0);
  const [loadingMap, setLoadingMap] = useState(true);
  const [allFacilities, setAllFacilities] = useState<MapFacility[]>([]);
  // 핀·목록·즐겨찾기는 지도에 자리가 있어야 한다
  const facilities = useMemo(
    () => allFacilities.filter(({ lat, lng }) => lat !== null && lng !== null),
    [allFacilities],
  );
  const facilityTypesSnapshot = useFacilityTypes();
  const [slopes, setSlopes] = useState<SlopeSegment[]>([]);
  const [campusBoundaries, setCampusBoundaries] =
    useState<FeatureCollection | null>(null);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);

  const [buildingsStatus, setBuildingsStatus] =
    useState<SourceStatus>("loading");
  const [facilitiesStatus, setFacilitiesStatus] =
    useState<SourceStatus>("loading");
  const [slopesStatus, setSlopesStatus] = useState<SourceStatus>("loading");
  const [landmarksStatus, setLandmarksStatus] =
    useState<SourceStatus>("loading");

  const loadBuildings = useCallback(() => {
    setBuildingsStatus("loading");
    setLoadingMap(true);
    Promise.all([
      fetch("/api/buildings").then((response) => {
        if (!response.ok) throw new Error(`buildings ${response.status}`);
        return response.json();
      }),
      fetch("/campus-boundaries.geojson").then((response) => {
        if (!response.ok) throw new Error(`boundaries ${response.status}`);
        return response.json();
      }),
    ])
      .then(([buildings, boundaries]) => {
        if (!buildings.features || !boundaries.features) {
          throw new Error("buildings/boundaries 응답 형식 오류");
        }
        setCampusBoundaries(boundaries);
        setGeoData(assignCampusesToBuildings(buildings, boundaries));
        setGeoDataVersion((version) => version + 1);
        setBuildingsStatus("ready");
      })
      .catch((err) => {
        console.error("buildings fetch 실패:", err);
        setBuildingsStatus("error");
      })
      .finally(() => setLoadingMap(false));
  }, []);

  const loadFacilities = useCallback(() => {
    setFacilitiesStatus("loading");
    fetch("/api/facilities")
      .then((r) => {
        if (!r.ok) throw new Error(`facilities ${r.status}`);
        return r.json();
      })
      .then((data) => {
        setAllFacilities(Array.isArray(data) ? data : []);
        setFacilitiesStatus("ready");
      })
      .catch((err) => {
        // 접근성 데이터: 실패를 빈 배열로 대체하지 않고 error로 유지.
        console.error("facilities fetch 실패:", err);
        setFacilitiesStatus("error");
      });
  }, []);

  const loadSlopes = useCallback(() => {
    setSlopesStatus("loading");
    fetch("/api/slopes")
      .then((r) => {
        if (!r.ok) throw new Error(`slopes ${r.status}`);
        return r.json();
      })
      .then((data) => {
        setSlopes(Array.isArray(data) ? data : []);
        setSlopesStatus("ready");
      })
      .catch((err) => {
        // 접근성 데이터: 실패를 빈 배열로 대체하지 않고 error로 유지.
        console.error("slopes fetch 실패:", err);
        setSlopesStatus("error");
      });
  }, []);

  const loadLandmarks = useCallback(() => {
    setLandmarksStatus("loading");
    fetch("/api/landmarks")
      .then((r) => {
        if (!r.ok) throw new Error(`landmarks ${r.status}`);
        return r.json();
      })
      .then((data) => {
        setLandmarks(Array.isArray(data) ? data : []);
        setLandmarksStatus("ready");
      })
      .catch((err) => {
        console.error("landmarks fetch 실패:", err);
        setLandmarksStatus("error");
      });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadBuildings();
      loadFacilities();
      loadSlopes();
      loadLandmarks();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadBuildings, loadFacilities, loadLandmarks, loadSlopes]);

  const statuses: MapDataStatuses = {
    buildings: buildingsStatus,
    facilities: facilitiesStatus,
    slopes: slopesStatus,
    landmarks: landmarksStatus,
    facilityTypes: facilityTypesSnapshot.status,
  };

  const retry: MapDataRetry = {
    buildings: loadBuildings,
    facilities: loadFacilities,
    slopes: loadSlopes,
    landmarks: loadLandmarks,
    facilityTypes: reloadFacilityTypes,
  };

  return {
    geoData,
    geoDataVersion,
    loadingMap,
    /** 좌표가 있는 시설 */
    facilities,
    /** 건물 상세에만 있고 좌표가 없는 시설까지 */
    allFacilities,
    facilityTypes: facilityTypesSnapshot.types,
    slopes,
    campusBoundaries,
    landmarks,
    statuses,
    retry,
  };
}
