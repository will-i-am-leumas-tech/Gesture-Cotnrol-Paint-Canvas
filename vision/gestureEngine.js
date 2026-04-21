const DEFAULT_OPTIONS = {
  mirrorX: true,
  minConfidence: 0.5,
  stabilityFrames: {
    IDLE: 1,
    HOVER: 2,
    DRAW: 2,
    ERASE: 2,
    CLEAR: 7,
    COLOR_NEXT: 4,
    SIZE_UP: 4,
    SIZE_DOWN: 4,
    HUD_TOGGLE: 12
  },
  cooldownMs: {
    IDLE: 0,
    HOVER: 40,
    DRAW: 70,
    ERASE: 120,
    CLEAR: 1200,
    COLOR_NEXT: 900,
    SIZE_UP: 450,
    SIZE_DOWN: 450,
    HUD_TOGGLE: 1500
  },
  smoothing: {
    minAlpha: 0.2,
    maxAlpha: 0.72,
    velocityScale: 1500,
    damping: 0.62,
    jitterRadius: 2.8,
    predictionMs: 10,
    snapDistance: 170,
    resetAfterMs: 220
  }
};

const FINGER_JOINTS = {
  thumb: [4, 3, 2],
  index: [8, 6, 5],
  middle: [12, 10, 9],
  ring: [16, 14, 13],
  pinky: [20, 18, 17]
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function blendPoints(a, b, amount) {
  return {
    x: a.x + (b.x - a.x) * amount,
    y: a.y + (b.y - a.y) * amount,
    z: (a.z ?? 0) + ((b.z ?? 0) - (a.z ?? 0)) * amount
  };
}

function mergeOptions(options) {
  return {
    ...DEFAULT_OPTIONS,
    ...options,
    stabilityFrames: {
      ...DEFAULT_OPTIONS.stabilityFrames,
      ...options.stabilityFrames
    },
    cooldownMs: {
      ...DEFAULT_OPTIONS.cooldownMs,
      ...options.cooldownMs
    },
    smoothing: {
      ...DEFAULT_OPTIONS.smoothing,
      ...options.smoothing
    }
  };
}

function getHandMetrics(landmarks) {
  const palmWidth = distance(landmarks[5], landmarks[17]);
  const palmLength = distance(landmarks[0], landmarks[9]);
  const scale = Math.max(palmWidth, palmLength, 0.001);

  return {
    palmWidth,
    palmLength,
    scale
  };
}

function isFingerExtended(landmarks, name, metrics) {
  const [tipIndex, pipIndex, mcpIndex] = FINGER_JOINTS[name];
  const wrist = landmarks[0];
  const tip = landmarks[tipIndex];
  const pip = landmarks[pipIndex];
  const mcp = landmarks[mcpIndex];

  if (!wrist || !tip || !pip || !mcp) return false;

  if (name === "thumb") {
    const thumbReach = distance(tip, landmarks[5]);
    const thumbSpread = distance(tip, landmarks[9]);

    return thumbReach > metrics.scale * 0.42 && thumbSpread > metrics.scale * 0.34;
  }

  const straightness = distance(tip, mcp) / Math.max(distance(pip, mcp), 0.001);
  const reachesFromWrist = distance(wrist, tip) > distance(wrist, pip) + metrics.scale * 0.08;
  const pointsUp = tip.y < pip.y - metrics.scale * 0.09;

  return straightness > 1.18 && (reachesFromWrist || pointsUp);
}

function fingerSpread(landmarks) {
  return distance(landmarks[8], landmarks[12]) + distance(landmarks[12], landmarks[16]);
}

export function gestureClassifier(landmarks, handedness) {
  if (!landmarks || landmarks.length < 21) {
    return {
      gesture: "IDLE",
      confidence: 0,
      point: null,
      fingers: null
    };
  }

  const metrics = getHandMetrics(landmarks);
  const fingers = {
    thumb: isFingerExtended(landmarks, "thumb", metrics),
    index: isFingerExtended(landmarks, "index", metrics),
    middle: isFingerExtended(landmarks, "middle", metrics),
    ring: isFingerExtended(landmarks, "ring", metrics),
    pinky: isFingerExtended(landmarks, "pinky", metrics)
  };

  const thumbIndexDistance = distance(landmarks[4], landmarks[8]);
  const indexMiddleDistance = distance(landmarks[8], landmarks[12]);
  const extendedCount = Object.values(fingers).filter(Boolean).length;
  const coreExtendedCount = [fingers.index, fingers.middle, fingers.ring, fingers.pinky]
    .filter(Boolean).length;
  const pinchDistance = thumbIndexDistance / metrics.scale;
  const indexMiddleGap = indexMiddleDistance / metrics.scale;
  const palmSpread = distance(landmarks[8], landmarks[20]) / metrics.scale;
  const pinch = pinchDistance < 0.34;
  const openPalm =
    coreExtendedCount >= 4 &&
    palmSpread >= 0.78 &&
    fingerSpread(landmarks) / metrics.scale > 0.48;
  const pinkyOnly =
    fingers.pinky &&
    !fingers.index &&
    !fingers.middle &&
    !fingers.ring;
  const threeFinger =
    fingers.index &&
    fingers.middle &&
    fingers.ring &&
    !fingers.pinky;
  const ringPinky =
    fingers.ring &&
    fingers.pinky &&
    !fingers.index &&
    !fingers.middle;
  const closedFist = coreExtendedCount === 0 && !fingers.thumb;
  const twoFinger =
    fingers.index &&
    fingers.middle &&
    coreExtendedCount <= 3 &&
    !(fingers.ring && fingers.pinky) &&
    indexMiddleGap > 0.22;
  const indexOnly =
    fingers.index &&
    !fingers.middle &&
    !fingers.ring &&
    !fingers.pinky;
  const point = landmarks[8];

  function buildResult(gesture, confidence, resultPoint = point) {
    return {
      gesture,
      confidence,
      point: resultPoint,
      fingers,
      metrics: {
        ...metrics,
        thumbIndexDistance,
        indexMiddleDistance,
        pinchDistance,
        indexMiddleGap,
        palmSpread,
        extendedCount,
        coreExtendedCount
      }
    };
  }

  if (openPalm) {
    return buildResult("CLEAR", 0.88);
  }

  if (closedFist) {
    return buildResult("HUD_TOGGLE", 0.82, landmarks[9]);
  }

  if (threeFinger) {
    return buildResult("SIZE_UP", 0.82);
  }

  if (ringPinky) {
    return buildResult("SIZE_DOWN", 0.8, landmarks[16]);
  }

  if (pinkyOnly) {
    return buildResult("COLOR_NEXT", 0.78, landmarks[20]);
  }

  if (twoFinger) {
    return buildResult("ERASE", 0.84);
  }

  if (pinch || indexOnly) {
    const confidence = pinch ? 0.9 : 0.72;
    const drawPoint = pinch ? blendPoints(landmarks[8], landmarks[4], 0.35) : point;

    return buildResult("DRAW", confidence, drawPoint);
  }

  if (fingers.index || extendedCount > 0) {
    return buildResult("HOVER", 0.64);
  }

  return buildResult("IDLE", 0.5);
}

export function createGestureState(options = {}) {
  const config = mergeOptions(options);

  return {
    activeGesture: "IDLE",
    candidateGesture: "IDLE",
    candidateFrames: 0,
    cooldownUntil: 0,
    lastDrawableAt: 0,
    lastEmittedActionAt: {
      CLEAR: -Infinity,
      COLOR_NEXT: -Infinity,
      SIZE_UP: -Infinity,
      SIZE_DOWN: -Infinity,
      HUD_TOGGLE: -Infinity
    },

    update(classification, now = performance.now()) {
      let rawGesture =
        classification.confidence >= config.minConfidence ? classification.gesture : "IDLE";

      if (isDrawableGestureName(rawGesture)) {
        this.lastDrawableAt = now;
      } else if (
        !isActionGestureName(rawGesture) &&
        isDrawableGestureName(this.activeGesture) &&
        now - this.lastDrawableAt < 150
      ) {
        rawGesture = this.activeGesture;
      }

      if (rawGesture !== this.candidateGesture) {
        this.candidateGesture = rawGesture;
        this.candidateFrames = 1;
      } else {
        this.candidateFrames += 1;
      }

      const framesNeeded = config.stabilityFrames[rawGesture] ?? 2;
      const stable = this.candidateFrames >= framesNeeded;
      const cooldownReady =
        now >= this.cooldownUntil ||
        rawGesture === this.activeGesture ||
        isDrawableGestureName(rawGesture) ||
        rawGesture === "HOVER" ||
        rawGesture === "IDLE";
      let changed = false;

      if (stable && cooldownReady && rawGesture !== this.activeGesture) {
        this.activeGesture = rawGesture;
        this.cooldownUntil = now + (config.cooldownMs[rawGesture] ?? 80);
        changed = true;
      }

      let gesture = this.activeGesture;
      let oneShot = false;

      if (isActionGestureName(gesture)) {
        if (now - this.lastEmittedActionAt[gesture] >= config.cooldownMs[gesture]) {
          this.lastEmittedActionAt[gesture] = now;
          oneShot = true;
        } else {
          gesture = "HOVER";
        }
      }

      return {
        gesture,
        rawGesture,
        stable,
        changed,
        oneShot,
        activeGesture: this.activeGesture,
        candidateGesture: this.candidateGesture,
        candidateFrames: this.candidateFrames,
        cooldownUntil: this.cooldownUntil
      };
    }
  };
}

function isDrawableGestureName(gesture) {
  return gesture === "DRAW" || gesture === "ERASE";
}

function isActionGestureName(gesture) {
  return [
    "CLEAR",
    "COLOR_NEXT",
    "SIZE_UP",
    "SIZE_DOWN",
    "HUD_TOGGLE"
  ].includes(gesture);
}

export function createVelocitySmoother(options = {}) {
  const config = mergeOptions(options).smoothing;
  let position = null;
  let rawPosition = null;
  let velocity = { x: 0, y: 0 };
  let lastTime = 0;

  return {
    reset() {
      position = null;
      rawPosition = null;
      velocity = { x: 0, y: 0 };
      lastTime = 0;
    },

    update(point, now = performance.now()) {
      if (!point) {
        this.reset();
        return null;
      }

      const next = { x: point.x, y: point.y };
      const dtMs = lastTime ? Math.max(1, now - lastTime) : 16;
      const stale = lastTime && now - lastTime > config.resetAfterMs;

      if (!position || stale || distance(position, next) > config.snapDistance) {
        position = next;
        rawPosition = next;
        velocity = { x: 0, y: 0 };
        lastTime = now;
        return {
          x: position.x,
          y: position.y,
          velocityX: 0,
          velocityY: 0,
          speed: 0
        };
      }

      const dt = dtMs / 1000;
      const rawDistance = rawPosition ? distance(rawPosition, next) : 0;
      const instantVelocity = {
        x: rawPosition ? (next.x - rawPosition.x) / dt : 0,
        y: rawPosition ? (next.y - rawPosition.y) / dt : 0
      };

      velocity = {
        x: velocity.x * config.damping + instantVelocity.x * (1 - config.damping),
        y: velocity.y * config.damping + instantVelocity.y * (1 - config.damping)
      };

      const speed = Math.hypot(velocity.x, velocity.y);
      const speedFactor = clamp(speed / config.velocityScale, 0, 1);
      const jitterFactor = clamp(rawDistance / config.jitterRadius, 0, 1);
      const alpha =
        (config.minAlpha + (config.maxAlpha - config.minAlpha) * speedFactor) * jitterFactor;

      position = {
        x: position.x + (next.x - position.x) * alpha,
        y: position.y + (next.y - position.y) * alpha
      };
      rawPosition = next;
      lastTime = now;

      const prediction = config.predictionMs / 1000;
      const predicted = {
        x: position.x + velocity.x * prediction * speedFactor,
        y: position.y + velocity.y * prediction * speedFactor
      };

      return {
        x: predicted.x,
        y: predicted.y,
        velocityX: velocity.x,
        velocityY: velocity.y,
        speed
      };
    }
  };
}

export function createGestureEngine(options = {}) {
  const config = mergeOptions(options);
  const state = createGestureState(config);
  const smoother = createVelocitySmoother(config);

  function projectPoint(point, width, height) {
    if (!point) return null;

    const x = config.mirrorX ? 1 - point.x : point.x;
    return {
      x: clamp(x * width, 0, width),
      y: clamp(point.y * height, 0, height)
    };
  }

  return {
    classifier: gestureClassifier,
    state,
    smoother,

    process(results, width, height, now = performance.now()) {
      const landmarks = results?.multiHandLandmarks?.[0];
      const handedness = results?.multiHandedness?.[0];
      const classification = gestureClassifier(landmarks, handedness);
      const projected = projectPoint(classification.point, width, height);
      const smoothed = smoother.update(projected, now);
      const gestureState = state.update(classification, now);

      if (!landmarks) {
        smoother.reset();
      }

      return {
        gesture: gestureState.gesture,
        rawGesture: gestureState.rawGesture,
        stable: gestureState.stable,
        changed: gestureState.changed,
        oneShot: gestureState.oneShot,
        confidence: classification.confidence,
        fingers: classification.fingers,
        metrics: classification.metrics,
        x: smoothed ? clamp(smoothed.x, 0, width) : null,
        y: smoothed ? clamp(smoothed.y, 0, height) : null,
        velocityX: smoothed?.velocityX ?? 0,
        velocityY: smoothed?.velocityY ?? 0,
        speed: smoothed?.speed ?? 0,
        hasHand: Boolean(landmarks)
      };
    }
  };
}
