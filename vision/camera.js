export async function initCamera() {
  const video = document.getElementById("camera");
  video.muted = true;

  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: "user",
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60, max: 60 }
    },
    audio: false
  });

  video.srcObject = stream;
  await video.play().catch(() => {});
  return video;
}
