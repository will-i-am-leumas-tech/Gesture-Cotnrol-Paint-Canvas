# Gesture Control Paint Canvas

A no-framework, browser-based gesture drawing app. It uses the webcam, MediaPipe Hands, a reusable gesture engine, and an optimized canvas renderer to draw, erase, clear, and control brush settings with hand gestures.

## Get Started

Clone the repo:

```bash
git clone https://github.com/will-i-am-leumas-tech/Gesture-Cotnrol-Paint-Canvas.git
cd Gesture-Cotnrol-Paint-Canvas
```

Start a local static server from the project root:

```bash
python3 -m http.server 7413
```

Open the app:

```text
http://127.0.0.1:7413/
```

Allow camera access when the browser asks. The app should be run from `localhost` or HTTPS because browsers require a secure context for webcam access.

## Requirements

- A modern browser with webcam support
- Internet access for the MediaPipe CDN scripts
- Python 3 for the simple local server, or any equivalent static file server

No npm install is required.

## How To Use

Primary gestures:

- Draw: pinch or point with the index finger, then move
- Erase: hold index + middle fingers and sweep
- Clear: hold an open palm steady

Control gestures:

- Change color: raise only the pinky
- Increase brush size: hold index + middle + ring fingers
- Decrease brush size: hold ring + pinky
- Hide/show HUD: hold a fist

You can also use the HUD controls directly:

- Brush and eraser buttons
- Clear button
- Brush size slider
- Color picker and color swatches
- Gesture help tooltip

If camera or MediaPipe startup fails, mouse or pointer drawing still works as a fallback.

## Project Structure

```text
.
├── index.html              # App shell and HUD markup
├── style.css               # HUD, canvas, tooltip, and responsive styling
├── app.js                  # App wiring between UI, camera, gestures, and canvas
├── core/
│   └── canvasEngine.js     # Smooth canvas drawing, resize handling, pointer fallback
└── vision/
    ├── camera.js           # Webcam initialization
    ├── handTracker.js      # MediaPipe Hands setup
    └── gestureEngine.js    # Gesture classifier, stability state, smoothing
```

## Using The Code

The app is intentionally modular:

- `createGestureEngine()` in `vision/gestureEngine.js` processes MediaPipe hand results into stable gesture events.
- `gestureClassifier()` can be reused independently if you only need raw gesture classification.
- `createGestureState()` handles stability frames, one-shot actions, and cooldowns.
- `createVelocitySmoother()` smooths hand coordinates with damping and prediction.
- `initCanvas()` in `core/canvasEngine.js` owns all canvas drawing behavior and exposes methods like `handleGesture`, `setTool`, `setBrushSize`, `setColor`, and `clear`.

Example gesture pipeline:

```js
const gestureEngine = createGestureEngine({ mirrorX: true });

hands.onResults((results) => {
  const gesture = gestureEngine.process(
    results,
    window.innerWidth,
    window.innerHeight
  );

  canvas.handleGesture(gesture);
});
```

## Gesture Output Shape

`gestureEngine.process()` returns an object like:

```js
{
  gesture: "DRAW",
  rawGesture: "DRAW",
  stable: true,
  oneShot: false,
  confidence: 0.9,
  x: 420,
  y: 280,
  velocityX: 120,
  velocityY: -30,
  speed: 124,
  hasHand: true
}
```

Action gestures such as `CLEAR`, `COLOR_NEXT`, `SIZE_UP`, `SIZE_DOWN`, and `HUD_TOGGLE` use `oneShot: true` when the action should fire.

## Notes

- Keep the hand well lit and visible to the camera.
- Hold action gestures briefly so stability frames can confirm them.
- If a gesture is misdetected, tune thresholds in `vision/gestureEngine.js`.
- The app imports MediaPipe from `cdn.jsdelivr.net`, so offline use requires vendoring those scripts locally.
