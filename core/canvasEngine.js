const DEFAULTS = {
  color: "#48f5c7",
  brushSize: 10,
  tool: "brush"
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isDrawableGesture(gesture) {
  return gesture === "DRAW" || gesture === "ERASE";
}

function getCanvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: clamp(event.clientX - rect.left, 0, rect.width),
    y: clamp(event.clientY - rect.top, 0, rect.height)
  };
}

function pointDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
  };
}

export function initCanvas(options = {}) {
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d", { alpha: true });
  const state = {
    color: options.color || DEFAULTS.color,
    brushSize: Number(options.brushSize || DEFAULTS.brushSize),
    tool: options.tool || DEFAULTS.tool,
    dpr: 1,
    drawing: false,
    lastPoint: null,
    lastMidpoint: null,
    lastTool: null,
    pendingGestures: [],
    rafId: 0,
    pointerDrawing: false
  };

  function applyContextDefaults() {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
  }

  function resize() {
    const previous = document.createElement("canvas");
    const hadDrawing = canvas.width > 0 && canvas.height > 0;
    const previousDpr = state.dpr;

    if (hadDrawing) {
      previous.width = canvas.width;
      previous.height = canvas.height;
      previous.getContext("2d").drawImage(canvas, 0, 0);
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    state.dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    canvas.width = Math.floor(width * state.dpr);
    canvas.height = Math.floor(height * state.dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    applyContextDefaults();

    if (hadDrawing) {
      const previousCssWidth = previous.width / previousDpr;
      const previousCssHeight = previous.height / previousDpr;
      ctx.drawImage(previous, 0, 0, previousCssWidth, previousCssHeight);
    }
  }

  function clear() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    state.drawing = false;
    state.lastPoint = null;
    state.lastMidpoint = null;
    state.lastTool = null;
  }

  function getEffectiveTool(gesture) {
    return gesture === "ERASE" ? "eraser" : state.tool;
  }

  function drawDot(point, tool) {
    const erasing = tool === "eraser";
    const radius = (erasing ? state.brushSize * 1.45 : state.brushSize) / 2;

    ctx.save();
    ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
    ctx.fillStyle = state.color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSegment(from, to, tool) {
    const erasing = tool === "eraser";
    const lineWidth = erasing ? state.brushSize * 2.9 : state.brushSize;

    ctx.save();
    ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
    ctx.strokeStyle = state.color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawCurve(from, control, to, tool) {
    const erasing = tool === "eraser";
    const lineWidth = erasing ? state.brushSize * 2.9 : state.brushSize;

    ctx.save();
    ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
    ctx.strokeStyle = state.color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  function stopDrawing() {
    if (state.drawing && state.lastMidpoint && state.lastPoint) {
      drawSegment(state.lastMidpoint, state.lastPoint, state.lastTool);
    }

    state.drawing = false;
    state.lastPoint = null;
    state.lastMidpoint = null;
    state.lastTool = null;
  }

  function paintGesture(data) {
    if (data.gesture === "CLEAR" && data.oneShot) {
      clear();
      return;
    }

    if (
      !data.stable ||
      !isDrawableGesture(data.gesture) ||
      !Number.isFinite(data.x) ||
      !Number.isFinite(data.y)
    ) {
      stopDrawing();
      return;
    }

    const tool = getEffectiveTool(data.gesture);
    const point = { x: data.x, y: data.y };
    const minStep = Math.max(0.45, state.brushSize * 0.05);

    if (!state.drawing || !state.lastPoint || state.lastTool !== tool) {
      state.drawing = true;
      state.lastPoint = point;
      state.lastMidpoint = null;
      state.lastTool = tool;
      drawDot(point, tool);
      return;
    }

    if (pointDistance(state.lastPoint, point) < minStep) return;

    const mid = midpoint(state.lastPoint, point);

    if (!state.lastMidpoint) {
      drawSegment(state.lastPoint, mid, tool);
      state.lastMidpoint = mid;
      state.lastPoint = point;
      return;
    }

    drawCurve(state.lastMidpoint, state.lastPoint, mid, tool);
    state.lastMidpoint = mid;
    state.lastPoint = point;
  }

  function renderGesture() {
    state.rafId = 0;
    const batch = state.pendingGestures.splice(0);

    for (const data of batch) {
      paintGesture(data);
    }
  }

  function scheduleGesture(data) {
    state.pendingGestures.push(data);

    if (state.pendingGestures.length > 240) {
      state.pendingGestures.splice(0, state.pendingGestures.length - 240);
    }

    if (!state.rafId) {
      state.rafId = requestAnimationFrame(renderGesture);
    }
  }

  function handlePointerDraw(event) {
    const events = typeof event.getCoalescedEvents === "function"
      ? event.getCoalescedEvents()
      : [event];

    events.forEach((pointerEvent) => {
      const point = getCanvasPoint(canvas, pointerEvent);
      scheduleGesture({
        gesture: state.tool === "eraser" ? "ERASE" : "DRAW",
        stable: true,
        x: point.x,
        y: point.y
      });
    });
  }

  function handlePointerStart(event) {
    const point = getCanvasPoint(canvas, event);
    scheduleGesture({
      gesture: state.tool === "eraser" ? "ERASE" : "DRAW",
      stable: true,
      x: point.x,
      y: point.y
    });
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    state.pointerDrawing = true;
    canvas.setPointerCapture(event.pointerId);
    handlePointerStart(event);
    event.preventDefault();
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!state.pointerDrawing) return;
    handlePointerDraw(event);
    event.preventDefault();
  });

  function finishPointer(event) {
    if (!state.pointerDrawing) return;
    state.pointerDrawing = false;
    stopDrawing();
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  }

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);
  window.addEventListener("resize", resize);

  resize();

  return {
    handleGesture(data) {
      if (!data) {
        stopDrawing();
        return;
      }

      scheduleGesture(data);
    },

    setTool(tool) {
      if (!["brush", "eraser"].includes(tool)) return;
      state.tool = tool;
      stopDrawing();
    },

    getTool() {
      return state.tool;
    },

    setBrushSize(size) {
      state.brushSize = clamp(Number(size) || DEFAULTS.brushSize, 1, 80);
      stopDrawing();
    },

    setColor(color) {
      if (typeof color === "string" && color.startsWith("#")) {
        state.color = color;
      }
    },

    clear,

    getState() {
      return {
        tool: state.tool,
        color: state.color,
        brushSize: state.brushSize
      };
    }
  };
}
