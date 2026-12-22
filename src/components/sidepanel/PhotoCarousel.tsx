"use client";

import { scaledFontSize } from "@/lib/fontScale";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import PhotoLightbox from "@/components/sidepanel/PhotoLightbox";
import type { SidePanelPhoto } from "@/components/SidePanel";
import type { LangCode } from "@/lib/translations";

interface PhotoCarouselProps {
  photos: SidePanelPhoto[];
  photoIndex: number;
  setPhotoIndex: (updater: number | ((i: number) => number)) => void;
  buildingName: string;
  displayName: string;
  lang: LangCode;
  t: (key: string) => string;
}

export default function PhotoCarousel({
  photos,
  photoIndex,
  setPhotoIndex,
  buildingName,
  displayName,
  lang,
  t,
}: PhotoCarouselProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  return (
    <>
      {photos.length > 0 ? (
        <div
          className="ku-photo-carousel"
          style={{
            position: "relative",
            width: "calc(100% - 40px)",
            height: 150,
            margin: "16px 20px 0",
            background: "#000",
            borderRadius: "var(--ku-radius)",
            overflow: "hidden",
          }}
        >
          <button
            className="ku-photo-enlarge"
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={t("photoEnlarge")}
            style={{
              position: "absolute",
              inset: 0,
              padding: 0,
              border: 0,
              background: "none",
              cursor: "zoom-in",
            }}
          >
            <Image
              src={photos[photoIndex]?.url}
              alt={displayName}
              fill
              sizes="(max-width: 767px) calc(100vw - 40px), 380px"
              unoptimized
              style={{
                objectFit: "cover",
              }}
            />
          </button>
          {photos.length > 1 && (
            <>
              <button
                aria-label={t("photoPrev")}
                onClick={() =>
                  setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)
                }
                style={{
                  position: "absolute",
                  left: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "rgba(0,0,0,0.45)",
                  color: "#fff",
                  border: "none",
                  borderRadius: "50%",
                  width: 36,
                  height: 36,
                  cursor: "pointer",
                  fontSize: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button
                aria-label={t("photoNext")}
                onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)}
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "rgba(0,0,0,0.45)",
                  color: "#fff",
                  border: "none",
                  borderRadius: "50%",
                  width: 36,
                  height: 36,
                  cursor: "pointer",
                  fontSize: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  display: "flex",
                  justifyContent: "center",
                }}
              >
                {photos.map((_, i) => (
                  <button
                    key={i}
                    className="ku-photo-dot"
                    aria-label={t("photoNumber").replace("{n}", String(i + 1))}
                    aria-current={i === photoIndex ? "true" : undefined}
                    onClick={() => setPhotoIndex(i)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div
          style={{
            width: "calc(100% - 40px)",
            height: 150,
            margin: "16px 20px 0",
            borderRadius: "var(--ku-radius)",
            background: "var(--ku-bg)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--ku-text-3)",
            fontSize: scaledFontSize(13),
          }}
        >
          {t("noPhoto")}
        </div>
      )}
      {photos[photoIndex]?.caption && (
        <div
          style={{
            margin: "0 20px",
            padding: "7px 10px",
            fontSize: scaledFontSize(12),
            color: "var(--ku-text-2)",
            background: "var(--ku-bg)",
          }}
        >
          {lang === "ko"
            ? photos[photoIndex].caption
            : (photos[photoIndex][`caption_${lang}`] ??
              photos[photoIndex].caption)}
        </div>
      )}
      {lightboxOpen && photos.length > 0 && (
        <PhotoLightbox
          photos={photos.map((photo) => {
            const caption =
              lang === "ko"
                ? photo.caption
                : (photo[`caption_${lang}`] ?? photo.caption);
            return { url: photo.url, alt: caption ?? displayName, caption };
          })}
          index={photoIndex}
          onIndexChange={setPhotoIndex}
          onClose={() => setLightboxOpen(false)}
          title={displayName}
          downloadBaseName={buildingName}
          t={t}
        />
      )}
    </>
  );
}
