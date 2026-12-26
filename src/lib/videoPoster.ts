import { POSTER_MAX_EDGE, posterSeekTime } from "@/lib/videoTranscode";

const POSTER_QUALITY = 0.8;
const POSTER_TIMEOUT_MS = 15_000;
const BLANK_RETRY_MS = 50;

type PosterOptions = {
  createVideo?: () => HTMLVideoElement;
  createCanvas?: () => HTMLCanvasElement;
  timeoutMs?: number;
};

export function posterSize(
  width: number,
  height: number,
): { width: number; height: number } {
  const scale = Math.min(1, POSTER_MAX_EDGE / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

// 투명한 canvas를 JPEG로 바꾸면 새까만 그림이 된다. 어두운 장면은 불투명해서 걸리지 않는다.
function isBlank(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  const center = context.getImageData(width >> 1, height >> 1, 1, 1);
  return center.data[3] === 0;
}

export function captureVideoPoster(
  file: Blob,
  {
    createVideo,
    createCanvas,
    timeoutMs = POSTER_TIMEOUT_MS,
  }: PosterOptions = {},
): Promise<Blob | null> {
  const video = createVideo ? createVideo() : document.createElement("video");
  const url = URL.createObjectURL(file);

  return new Promise<Blob | null>((resolve) => {
    let settled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const finish = (poster: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(retry);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(poster);
    };

    const onMetadata = () => {
      video.currentTime = posterSeekTime(video.duration);
    };
    const onSeeked = () => {
      if (!video.videoWidth || !video.videoHeight) return finish(null);
      const size = posterSize(video.videoWidth, video.videoHeight);
      const canvas = createCanvas
        ? createCanvas()
        : document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) return finish(null);
      // Chrome·Edge는 seeked 직후에도 그릴 프레임이 없을 때가 있다.
      const draw = () => {
        context.drawImage(video, 0, 0, size.width, size.height);
        if (isBlank(context, size.width, size.height)) {
          retry = setTimeout(draw, BLANK_RETRY_MS);
          return;
        }
        canvas.toBlob(finish, "image/jpeg", POSTER_QUALITY);
      };
      draw();
    };
    const onError = () => finish(null);
    const timer = setTimeout(() => finish(null), timeoutMs);

    video.preload = "auto";
    video.muted = true;
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.src = url;
    video.load();
  });
}
