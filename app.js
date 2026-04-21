import { initCanvas } from "./core/canvasEngine.js";
import { initCamera } from "./vision/camera.js";
import { initHandTracking } from "./vision/handTracker.js";
import { createGestureEngine } from "./vision/gestureEngine.js";

const ui = {
  status: document.getElementById("statusText"),
  gesture: document.getElementById("gestureText"),
  tool: document.getElementById("toolText"),
  brushSize: document.getElementById("brushSize"),
  brushSizeValue: document.getElementById("brushSizeValue"),
  color: document.getElementById("brushColor"),
  cursor: document.getElementById("gestureCursor"),
  hud: document.getElementById("hud"),
  hudReveal: document.getElementById("hudReveal"),
  toolButtons: document.querySelectorAll("[data-tool]"),
  swatches: document.querySelectorAll("[data-color]"),
  clearButton: document.getElementById("clearCanvas")
};

const palette = Array.from(ui.swatches, (button) => button.dataset.color);

const canvas = initCanvas({
  color: ui.color.value,
  brushSize: ui.brushSize.value,
  tool: "brush"
});
const gestureEngine = createGestureEngine({ mirrorX: true });

function labelForTool(tool) {
  return tool === "eraser" ? "Eraser" : "Brush";
}

function setStatus(text, mode = "ready") {
  ui.status.textContent = text;
  ui.status.dataset.mode = mode;
}

function setTool(tool) {
  canvas.setTool(tool);
  ui.tool.textContent = labelForTool(tool);

  ui.toolButtons.forEach((button) => {
    const active = button.dataset.tool === tool;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function setColor(color) {
  canvas.setColor(color);
  ui.color.value = color;
  document.documentElement.style.setProperty("--brush-color", color);

  ui.swatches.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.color.toLowerCase() === color.toLowerCase());
  });
}

function cycleColor() {
  const current = ui.color.value.toLowerCase();
  const currentIndex = palette.findIndex((color) => color.toLowerCase() === current);
  const nextColor = palette[(currentIndex + 1 + palette.length) % palette.length];

  setColor(nextColor);
}

function setBrushSize(size) {
  const nextSize = Math.max(
    Number(ui.brushSize.min),
    Math.min(Number(ui.brushSize.max), Number(size))
  );

  canvas.setBrushSize(nextSize);
  ui.brushSize.value = nextSize;
  ui.brushSizeValue.textContent = `${nextSize}px`;
  document.documentElement.style.setProperty("--brush-size", `${nextSize}px`);
}

function adjustBrushSize(delta) {
  setBrushSize(Number(ui.brushSize.value) + delta);
}

function setHudHidden(hidden) {
  document.body.classList.toggle("hud-hidden", hidden);
  ui.hud.setAttribute("aria-hidden", String(hidden));
  ui.hudReveal.hidden = !hidden;
}

function toggleHud() {
  setHudHidden(!document.body.classList.contains("hud-hidden"));
}

function handleGestureAction(data) {
  if (!data?.oneShot) return;

  if (data.gesture === "COLOR_NEXT") {
    cycleColor();
  } else if (data.gesture === "SIZE_UP") {
    adjustBrushSize(4);
  } else if (data.gesture === "SIZE_DOWN") {
    adjustBrushSize(-4);
  } else if (data.gesture === "HUD_TOGGLE") {
    toggleHud();
  }
}

function updateGestureReadout(data) {
  if (!data || !data.hasHand) {
    ui.gesture.textContent = "No hand";
    ui.tool.textContent = labelForTool(canvas.getTool());
    ui.cursor.classList.add("is-hidden");
    return;
  }

  ui.gesture.textContent = data.stable ? data.gesture : `${data.rawGesture}...`;
  ui.tool.textContent = data.stable && data.gesture === "ERASE"
    ? "Eraser"
    : labelForTool(canvas.getTool());

  if (Number.isFinite(data.x) && Number.isFinite(data.y)) {
    ui.cursor.classList.remove("is-hidden");
    ui.cursor.classList.toggle("is-drawing", data.stable && data.gesture === "DRAW");
    ui.cursor.classList.toggle("is-erasing", data.stable && data.gesture === "ERASE");
    ui.cursor.style.transform = `translate3d(${data.x}px, ${data.y}px, 0)`;
  }
}

ui.toolButtons.forEach((button) => {
  button.addEventListener("click", () => setTool(button.dataset.tool));
});

ui.swatches.forEach((button) => {
  button.style.setProperty("--swatch-color", button.dataset.color);
  button.addEventListener("click", () => setColor(button.dataset.color));
});

ui.brushSize.addEventListener("input", (event) => {
  setBrushSize(event.target.value);
});

ui.color.addEventListener("input", (event) => {
  setColor(event.target.value);
});

ui.clearButton.addEventListener("click", () => {
  canvas.clear();
});

ui.hudReveal.addEventListener("click", () => {
  setHudHidden(false);
});

setTool("brush");
setColor(ui.color.value);
setBrushSize(ui.brushSize.value);
setHudHidden(false);

async function main() {
  try {
    setStatus("Starting camera", "pending");
    const video = await initCamera();

    setStatus("Loading hand tracker", "pending");
    const hands = await initHandTracking(video);

    hands.onResults((results) => {
      const data = gestureEngine.process(results, window.innerWidth, window.innerHeight);
      handleGestureAction(data);
      canvas.handleGesture(data);
      updateGestureReadout(data);
      setStatus("Tracking", "ready");
    });
  } catch (error) {
    console.error(error);
    setStatus("Mouse fallback", "fallback");
    ui.gesture.textContent = "Pointer";
    ui.cursor.classList.add("is-hidden");
  }
}

main();
