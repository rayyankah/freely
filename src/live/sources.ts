/** Where the signing comes from: the person's camera, or a signed sample played into the same call. */
export interface SigningSource {
  track: MediaStreamTrack;
  /** What the person sees of themselves (or of the sample). Shown only on their own screen. */
  preview: MediaStream;
  stop(): void;
}

export class CameraError extends Error {}

export async function cameraSource(): Promise<SigningSource> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('This browser cannot use a camera here. Use the signed sample, or type your answer.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
    });
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new CameraError('The camera was not allowed. You can allow it in the address bar and try again, use the signed sample, or type your answer.');
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      throw new CameraError('No camera was found. Use the signed sample, or type your answer.');
    }
    throw new CameraError('The camera could not start. Close other apps that use it and try again, or type your answer.');
  }
  const track = stream.getVideoTracks()[0];
  return { track, preview: stream, stop: () => stream.getTracks().forEach((t) => t.stop()) };
}

/**
 * Plays a signed sample clip into a 640 by 480 canvas and sends the canvas as the camera. The
 * call cannot tell the difference, so the sample goes through exactly the same reading as a person.
 */
export interface SampleSource extends SigningSource {
  play(): Promise<void>;
  ended: Promise<void>;
  duration(): number;
}

export async function sampleSource(src: string): Promise<SampleSource> {
  const video = document.createElement('video');
  video.src = src;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('The signed sample could not be loaded.'));
  });
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d')!;
  let running = true;
  const draw = () => {
    if (!running) return;
    ctx.fillStyle = '#1B2A6B';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const scale = Math.min(canvas.width / vw, canvas.height / vh);
    const w = vw * scale;
    const hgt = vh * scale;
    ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - hgt) / 2, w, hgt);
    requestAnimationFrame(draw);
  };
  draw();
  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0];
  const ended = new Promise<void>((resolve) => (video.onended = () => resolve()));
  return {
    track,
    preview: stream,
    duration: () => video.duration || 0,
    play: async () => {
      video.currentTime = 0;
      await video.play();
    },
    ended,
    stop: () => {
      running = false;
      video.pause();
      track.stop();
    },
  };
}
