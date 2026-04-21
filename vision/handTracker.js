export async function initHandTracking(video) {
  if (typeof Hands === "undefined" || typeof Camera === "undefined") {
    throw new Error("MediaPipe Hands is not available.");
  }

  const hands = new Hands({
    locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.68,
    minTrackingConfidence: 0.72
  });

  let sendingFrame = false;

  const camera = new Camera(video, {
    width: 1280,
    height: 720,
    onFrame: async () => {
      if (sendingFrame || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

      sendingFrame = true;
      try {
        await hands.send({ image: video });
      } finally {
        sendingFrame = false;
      }
    }
  });

  camera.start();
  return hands;
}
