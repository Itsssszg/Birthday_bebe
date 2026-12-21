"use strict";

// Edit the birthday text, camera geometry, frame setup, and board placement here.
const CONFIG = {
  name: "Erika",
  age: 21,
  text: {
    personalMessage:
      "Bebe, Happy 21st Birthday! I hope I made you celebrate your life today well, and made your day special. I really, really love you. Thank you for existing and bringing joy to the people you hold close. I'm thankful that you chose to celebrate it with me. I'm so honored that you are with me on your special day. Mwah",
    cameraHint: "tap the camera to start",
    cameraUnavailable:
      "The camera isn't available here. Upload a photo instead.",
    defaultCaption: "Happy Birthday Erika",
    storageQuota:
      "Your browser storage is full. Photos will stay in this tab, but may not survive a refresh.",
    saveHint:
      "Press and hold the opened image to save it to Photos."
  },
  camera: {
    src: "assets/camera.png",
    // cx and radii are fractions of image WIDTH, cy is a fraction of image HEIGHT (measured from camera.png)
    lensArea: { cx: 0.501, cy: 0.366, rGlass: 0.083, rRing: 0.107 },
    bodyBottom: 0.878,
    slotArea: { x: 0.278, y: 0.738, w: 0.448, h: 0.060 },
    shutterArea: { cx: 0.58, cy: 0.30, r: 0.045 },
    sounds: { shutter: "assets/sounds/shutter.mp3", eject: "assets/sounds/eject.mp3" },
    ejectDelay: 450,   // ms between the shutter click and the print motor starting
    soundEnabled: true
  },
  frames: [
    {
      id: "default",
      label: "Classic white",
      src: "assets/frames/default.png",
      photoArea: { x: 0.1038, y: 0.0761, w: 0.7923, h: 0.6813 },
      captionArea: { x: 0.1338, y: 0.7721, w: 0.7323, h: 0.1790 }
    }
  ],
  markerColors: [
    "#3B3A7A",
    "#A98BD9",
    "#8FA7E8",
    "#E8B400",
    "#000000",
    "#FFFFFF"
  ],
  boardPlacements: [
    { x: 0.24, y: 0.34 },
    { x: 0.70, y: 0.34 },
    { x: 0.38, y: 0.58 },
    { x: 0.64, y: 0.62 }
  ],
  maxCaptionLength: 40,
  printDuration: 1750,      // matches the real motor sound in assets/sounds/eject.mp3 (motor starts at 0, final clack at ~1.75 s)
  developDuration: 7500
};

const STORAGE_KEY = "erika-birthday-polaroids-v1";
const DEFAULT_CAPTION_KEY = "erika-birthday-default-caption";
const DEBUG_MODE = new URLSearchParams(location.search).get("debug") === "1";
const CALIBRATE_MODE = new URLSearchParams(location.search).get("calibrate") === "1";
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  photos: [],
  selectedFrameId: CONFIG.frames[0].id,
  defaultCaption: CONFIG.text.defaultCaption,
  selectedId: null,
  currentEditId: null,
  editRestore: null,
  stream: null,
  facingMode: "user",
  zIndex: 20,
  drag: null,
  resize: null,
  rotate: null,
  gesture: null,
  pointers: new Map(),
  calibration: null,
  toastTimer: null
};

const els = {
  personalMessage: document.querySelector("#personalMessage"),
  settingsMenu: document.querySelector("#settingsMenu"),
  clearAll: document.querySelector("#clearAllButton"),
  downloadAll: document.querySelector("#downloadAllButton"),
  downloadBoard: document.querySelector("#downloadBoardButton"),
  framePickerWrap: document.querySelector("#framePickerWrap"),
  framePicker: document.querySelector("#framePicker"),
  defaultCaptionInput: document.querySelector("#defaultCaptionInput"),
  saveDefaultCaption: document.querySelector("#saveDefaultCaptionButton"),
  cameraAssembly: document.querySelector("#cameraAssembly"),
  cameraImage: document.querySelector("#cameraImage"),
  cameraRimOverlay: document.querySelector("#cameraRimOverlay"),
  cameraPreview: document.querySelector("#cameraPreview"),
  cameraDebug: document.querySelector("#cameraDebug"),
  calibrationPanel: document.querySelector("#calibrationPanel"),
  calibrationReadout: document.querySelector("#calibrationReadout"),
  copyConfig: document.querySelector("#copyConfigButton"),
  lensCalibrate: document.querySelector("#lensCalibrate"),
  lensGlassHandle: document.querySelector("#lensGlassHandle"),
  lensRingHandle: document.querySelector("#lensRingHandle"),
  slotCalibrate: document.querySelector("#slotCalibrate"),
  slotHandle: document.querySelector("#slotHandle"),
  cameraLens: document.querySelector("#cameraLensButton"),
  cameraShutter: document.querySelector("#cameraShutterButton"),
  cameraHint: document.querySelector("#cameraHint"),
  cameraError: document.querySelector("#cameraError"),
  cameraErrorText: document.querySelector("#cameraErrorText"),
  uploadFallback: document.querySelector("#uploadFallbackButton"),
  uploadInput: document.querySelector("#uploadInput"),
  lensFlash: document.querySelector("#lensFlash"),
  whiteFlash: document.querySelector("#whiteFlash"),
  photoStage: document.querySelector("#photoStage"),
  captionPopover: document.querySelector("#captionPopover"),
  captionForm: document.querySelector("#captionForm"),
  captionInput: document.querySelector("#captionInput"),
  captionCounter: document.querySelector("#captionCounter"),
  colorSwatches: document.querySelector("#colorSwatches"),
  customColor: document.querySelector("#customColorInput"),
  closeCaption: document.querySelector("#closeCaptionButton"),
  cancelCaption: document.querySelector("#cancelCaptionButton"),
  saveCaption: document.querySelector("#saveCaptionButton"),
  toast: document.querySelector("#toast"),
  birthdayMusic: document.querySelector("#birthdayMusic")
};

const frameCache = new Map();
const imageCache = new Map();

function applyConfigText() {
  document.title = `Happy Birthday ${CONFIG.name}`;
  els.personalMessage.textContent = CONFIG.text.personalMessage;
  els.cameraHint.textContent = CONFIG.text.cameraHint;
  els.cameraErrorText.textContent = CONFIG.text.cameraUnavailable;
  els.captionInput.maxLength = CONFIG.maxCaptionLength;
  els.defaultCaptionInput.value = state.defaultCaption;
  els.defaultCaptionInput.maxLength = CONFIG.maxCaptionLength;

  const camera = CONFIG.camera;
  els.cameraAssembly.style.setProperty("--lens-left", `${camera.lensArea.cx * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-top", `${camera.lensArea.cy * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-size", `${camera.lensArea.rGlass * 2 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-glass-radius", `${camera.lensArea.rGlass * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-ring-radius", `${camera.lensArea.rRing * 100}%`);
  els.cameraAssembly.style.setProperty("--shutter-left", `${camera.shutterArea.cx * 100}%`);
  els.cameraAssembly.style.setProperty("--shutter-top", `${camera.shutterArea.cy * 100}%`);
  els.cameraAssembly.style.setProperty("--shutter-size", `${camera.shutterArea.r * 2 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-size", `${camera.lensArea.rGlass * .56 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-height", `${camera.lensArea.rGlass * .30 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-left", `${(camera.lensArea.cx - camera.lensArea.rGlass * .19) * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-top", `${(camera.lensArea.cy - camera.lensArea.rGlass * .22) * 100}%`);

  els.cameraImage.src = camera.src;
  els.cameraRimOverlay.src = camera.src;
  els.cameraDebug.hidden = !DEBUG_MODE || CALIBRATE_MODE;
}

function getFrame(frameId) {
  return CONFIG.frames.find((frame) => frame.id === frameId) || CONFIG.frames[0];
}

function loadImage(src) {
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${src}`));
    image.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function loadFrame(frame) {
  if (frameCache.has(frame.src)) return frameCache.get(frame.src);
  const promise = loadImage(frame.src);
  frameCache.set(frame.src, promise);
  return promise;
}

function getArea(area, width, height) {
  return {
    x: area.x * width,
    y: area.y * height,
    w: area.w * width,
    h: area.h * height
  };
}

function drawCover(ctx, image, area) {
  const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height;
  const scale = Math.max(area.w / iw, area.h / ih);
  const width = iw * scale;
  const height = ih * scale;
  const x = area.x + (area.w - width) / 2;
  const y = area.y + (area.h - height) / 2;
  ctx.drawImage(image, x, y, width, height);
}

function wrapCaption(text, ctx, maxWidth, maxLines) {
  const words = text.trim().split(/\s+/);
  if (!words.length) return [""];
  const lines = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const joined = lines.slice(0, maxLines - 1).join(" ");
  const last = lines.slice(maxLines - 1).join(" ");
  return [joined, last.length > 0 ? `${last.slice(0, Math.max(1, last.length - 1))}…` : ""];
}

function fitCaption(ctx, text, area) {
  let fontSize = Math.min(area.h * .29, area.w * .09);
  let lines = [];
  while (fontSize >= 8) {
    ctx.font = `${fontSize}px "Permanent Marker"`;
    lines = wrapCaption(text, ctx, area.w, 2);
    const lineHeight = fontSize * 1.05;
    const totalHeight = lines.length * lineHeight;
    const fits = totalHeight <= area.h && lines.every((line) => ctx.measureText(line).width <= area.w);
    if (fits) break;
    fontSize -= 1;
  }
  return { fontSize, lines };
}

function drawCaption(ctx, photo, frame, canvas) {
  if (!frame.captionArea) return;
  const area = getArea(frame.captionArea, canvas.width, canvas.height);
  ctx.save();
  ctx.fillStyle = photo.captionColor || "#3B3A7A";
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = { thin: 1, medium: 2.2, thick: 4 }[photo.thickness] || 2.2;
  const { fontSize, lines } = fitCaption(ctx, photo.caption, area);
  ctx.font = `${fontSize}px "Permanent Marker"`;
  const lineHeight = fontSize * 1.05;
  const startY = area.y + area.h / 2 - ((lines.length - 1) * lineHeight) / 2;
  ctx.translate(area.x + area.w / 2, area.y + area.h / 2);
  ctx.rotate(photo.captionTilt || 0);
  ctx.translate(-(area.x + area.w / 2), -(area.y + area.h / 2));
  lines.forEach((line, index) => {
    const wobble = Math.sin(index * 1.7 + (photo.captionWobble || 0)) * 1.4;
    const x = area.x + area.w / 2;
    const y = startY + index * lineHeight + wobble;
    ctx.strokeText(line, x, y);
    ctx.fillText(line, x, y);
  });
  ctx.restore();
}

function drawFrameDebug(ctx, frame, canvas) {
  if (!DEBUG_MODE) return;
  const photoArea = getArea(frame.photoArea, canvas.width, canvas.height);
  ctx.save();
  ctx.fillStyle = "rgba(255, 0, 128, .16)";
  ctx.strokeStyle = "#FF0080";
  ctx.lineWidth = Math.max(2, canvas.width * .004);
  ctx.setLineDash([12, 8]);
  ctx.fillRect(photoArea.x, photoArea.y, photoArea.w, photoArea.h);
  ctx.strokeRect(photoArea.x, photoArea.y, photoArea.w, photoArea.h);
  if (frame.captionArea) {
    const captionArea = getArea(frame.captionArea, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(143,167,232,.20)";
    ctx.strokeStyle = "#8FA7E8";
    ctx.fillRect(captionArea.x, captionArea.y, captionArea.w, captionArea.h);
    ctx.strokeRect(captionArea.x, captionArea.y, captionArea.w, captionArea.h);
  }
  ctx.restore();
}

async function renderComposed(photo, canvas) {
  const frame = getFrame(photo.frameId);
  const [frameImage, photoImage] = await Promise.all([
    loadFrame(frame),
    photo.source ? Promise.resolve(photo.source) : loadImage(photo.dataUrl)
  ]);
  if (document.fonts?.ready) await document.fonts.ready;
  canvas.width = frameImage.naturalWidth;
  canvas.height = frameImage.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const photoArea = getArea(frame.photoArea, canvas.width, canvas.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(photoArea.x, photoArea.y, photoArea.w, photoArea.h);
  ctx.clip();
  drawCover(ctx, photoImage, photoArea);
  ctx.restore();
  ctx.drawImage(frameImage, 0, 0, canvas.width, canvas.height);
  drawCaption(ctx, photo, frame, canvas);
  drawFrameDebug(ctx, frame, canvas);
  return canvas;
}

function drawCameraDebug() {
  if (!DEBUG_MODE || !els.cameraImage.naturalWidth) return;
  const canvas = els.cameraDebug;
  canvas.width = els.cameraImage.naturalWidth;
  canvas.height = els.cameraImage.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const lens = CONFIG.camera.lensArea;
  const slot = CONFIG.camera.slotArea;
  ctx.save();
  ctx.strokeStyle = "#A98BD9";
  ctx.fillStyle = "rgba(169,139,217,.12)";
  ctx.lineWidth = Math.max(4, canvas.width * .008);
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(lens.cx * canvas.width, lens.cy * canvas.height, lens.rGlass * canvas.width, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lens.cx * canvas.width, lens.cy * canvas.height, lens.rRing * canvas.width, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#8FA7E8";
  ctx.fillStyle = "rgba(143,167,232,.18)";
  ctx.strokeRect(
    slot.x * canvas.width,
    slot.y * canvas.height,
    slot.w * canvas.width,
    slot.h * canvas.height
  );
  ctx.fillRect(
    slot.x * canvas.width,
    slot.y * canvas.height,
    slot.w * canvas.width,
    slot.h * canvas.height
  );
  ctx.restore();
}

function randomId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function getForbiddenZones() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const sc = Math.max(vw / 3780, vh / 1890);
  const ox = (vw - 3780 * sc) / 2, oy = (vh - 1890 * sc) / 2;
  const art = (x0, y0, x1, y1) => ({
    l: ox + x0 * 3780 * sc, t: oy + y0 * 1890 * sc, r: ox + x1 * 3780 * sc, b: oy + y1 * 1890 * sc
  });
  const zones = [art(.30, 0, .72, .47), art(.37, .62, .62, 1)];       // headline art, cake
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  zones.push(box(document.querySelector(".camera-wrap")));
  zones.push(box(els.cameraImage));
  const note = document.querySelector("#messageCard");
  if (note) zones.push(box(note));
  return zones;
}

function overlapArea(a, b) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 0 && h > 0 ? w * h : 0;
}

function chooseBoardPosition() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const baseWidth = vw < 820 ? Math.max(190, Math.min(vw * .58, 260)) : Math.max(220, Math.min(vw * .26, 310));
  const baseHeight = baseWidth * 1.2;
  const zones = getForbiddenZones();
  const others = state.photos.map((p) => ({ l: p.x, t: p.y, r: p.x + baseWidth * (p.scale || 1), b: p.y + baseHeight * (p.scale || 1) }));
  let best = null;
  for (let y = 12; y <= vh - baseHeight - 12; y += 24) {
    for (let x = 12; x <= vw - baseWidth - 12; x += 24) {
      const rect = { l: x, t: y, r: x + baseWidth, b: y + baseHeight };
      let score = 0;
      zones.forEach((z) => { score += overlapArea(rect, z) * 4; });
      others.forEach((o) => { score += overlapArea(rect, o) * 2; });
      score += Math.hypot(x + baseWidth / 2 - vw * .5, y + baseHeight / 2 - vh * .55) * .5;   // gentle pull to the centre band
      score += Math.random() * 40;
      if (!best || score < best.score) best = { x, y, score };
    }
  }
  return best || { x: 20, y: 20 };
}

function createPhoto(sourceCanvas) {
  const count = state.photos.length;
  const position = chooseBoardPosition(count);
  const photo = {
    id: randomId(),
    dataUrl: "",              // filled in during idle time (JPEG encoding is slow, so it is not done on the click)
    source: sourceCanvas,     // live canvas used for instant display; never saved
    caption: state.defaultCaption,
    captionColor: "#3B3A7A",
    thickness: "medium",
    frameId: state.selectedFrameId,
    x: position.x,
    y: position.y,
    xPct: position.x / window.innerWidth,
    yPct: position.y / window.innerHeight,
    scale: 1,
    rotation: Math.random() * 12 - 6,
    zIndex: ++state.zIndex,
    captionTilt: Math.random() * .05 - .025,
    captionWobble: Math.random() * Math.PI * 2,
    createdAt: Date.now()
  };
  positionPhoto(photo);
  state.photos.push(photo);
  createPrintElement(photo, true);
  const encode = () => { photo.dataUrl = sourceCanvas.toDataURL("image/jpeg", .88); saveState(); };
  if (window.requestIdleCallback) requestIdleCallback(encode, { timeout: 4000 }); else setTimeout(encode, 1500);
}

function positionPhoto(photo) {
  const baseWidth = window.innerWidth < 820
    ? Math.max(190, Math.min(window.innerWidth * .58, 260))
    : Math.max(220, Math.min(window.innerWidth * .26, 310));
  const width = baseWidth * (photo.scale || 1);
  const height = baseWidth * 1.2 * (photo.scale || 1);
  const maxX = window.innerWidth - 40;
  const maxY = window.innerHeight - 40;
  photo.x = Math.max(-width + 40, Math.min(photo.x, maxX));
  photo.y = Math.max(12, Math.min(photo.y, maxY));
  photo.xPct = photo.x / window.innerWidth;
  photo.yPct = photo.y / window.innerHeight;
}

function applyPhotoTransform(article, photo) {
  article.style.setProperty("--rotation", `${photo.rotation || 0}deg`);
  article.style.setProperty("--scale", photo.scale || 1);
}

function getCameraSlotRect() {
  const rect = els.cameraImage.getBoundingClientRect();
  const slot = CONFIG.camera.slotArea;
  return {
    left: rect.left + slot.x * rect.width,
    top: rect.top + slot.y * rect.height,
    width: slot.w * rect.width,
    height: slot.h * rect.height,
    bottom: rect.top + (slot.y + slot.h) * rect.height
  };
}

function createPrintElement(photo, animateIn = false) {
  positionPhoto(photo);
  const article = document.createElement("article");
  article.className = "polaroid";
  article.dataset.id = photo.id;
  article.style.left = `${photo.x}px`;
  article.style.top = `${photo.y}px`;
  article.style.zIndex = String(photo.zIndex || ++state.zIndex);
  article.setAttribute("aria-label", `Polaroid ${state.photos.indexOf(photo) + 1}`);
  applyPhotoTransform(article, photo);

  const canvas = document.createElement("canvas");
  canvas.className = "print-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Printed photo with caption ${photo.caption}`);

  const actions = document.createElement("div");
  actions.className = "print-actions";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.textContent = "✎ Edit";
  edit.setAttribute("aria-label", "Edit marker caption");
  const download = document.createElement("button");
  download.type = "button";
  download.textContent = "↓ Save";
  download.setAttribute("aria-label", "Save Polaroid");
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "↧";
  back.setAttribute("aria-label", "Send Polaroid to back");
  actions.append(edit, download, back);

  const selection = document.createElement("div");
  selection.className = "selection-controls";
  ["nw", "ne", "sw", "se"].forEach((corner) => {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = `resize-handle ${corner}`;
    handle.dataset.corner = corner;
    handle.setAttribute("aria-label", `Resize from ${corner} corner`);
    handle.addEventListener("pointerdown", (event) => startResize(event, article, photo, corner));
    handle.addEventListener("pointermove", moveResize);
    handle.addEventListener("pointerup", endResize);
    handle.addEventListener("pointercancel", endResize);
    selection.append(handle);
  });
  const rotateHandle = document.createElement("button");
  rotateHandle.type = "button";
  rotateHandle.className = "rotate-handle";
  rotateHandle.setAttribute("aria-label", "Rotate Polaroid");
  rotateHandle.addEventListener("pointerdown", (event) => startRotate(event, article, photo));
  rotateHandle.addEventListener("pointermove", moveRotate);
  rotateHandle.addEventListener("pointerup", endRotate);
  rotateHandle.addEventListener("pointercancel", endRotate);
  selection.append(rotateHandle);

  article.append(canvas, actions, selection);
  els.photoStage.append(article);

  renderComposed(photo, canvas).catch((error) => {
    console.error(error);
    showToast("This frame or photo could not be rendered.");
  });

  [edit, download, back].forEach((button) => {
    button.addEventListener("pointerdown", (event) => event.stopPropagation());
  });
  edit.addEventListener("click", (event) => {
    event.stopPropagation();
    openCaptionEditor(photo.id);
  });
  download.addEventListener("click", (event) => {
    event.stopPropagation();
    downloadPhoto(photo);
  });
  back.addEventListener("click", (event) => {
    event.stopPropagation();
    sendToBack(photo.id);
  });

  article.addEventListener("pointerdown", (event) => onPhotoPointerDown(event, article, photo));
  article.addEventListener("pointermove", onPhotoPointerMove);
  article.addEventListener("pointerup", onPhotoPointerUp);
  article.addEventListener("pointercancel", onPhotoPointerCancel);
  article.addEventListener("wheel", (event) => resizeWithWheel(event, article, photo), { passive: false });

  if (animateIn && !REDUCED_MOTION) {
    startPrintAnimation(article, canvas, photo);
  } else {
    article.style.pointerEvents = "auto";
  }
}

const printQueue = { busy: false, waiting: [] };
function startPrintAnimation(article, canvas, photo) {
  // The camera prints one photo at a time. If another is still sliding out, wait for it (the shot itself was already taken).
  article.style.visibility = "hidden";
  const run = () => { article.style.visibility = ""; runPrintAnimation(article, canvas, photo); };
  // First print after a shutter press waits ~0.45 s so the click is heard before the motor starts, like the real recording.
  if (printQueue.busy) printQueue.waiting.push(run); else { printQueue.busy = true; setTimeout(run, CONFIG.camera.ejectDelay ?? 450); }
}
function nextPrint() {
  const next = printQueue.waiting.shift();
  if (next) next(); else printQueue.busy = false;
}

function runPrintAnimation(article, canvas, photo) {
  article.classList.add("printing");
  article.style.pointerEvents = "none";
  const camRect = els.cameraImage.getBoundingClientRect();
  const slot = getCameraSlotRect();
  const slotCx = slot.left + slot.width / 2;
  const slotCy = slot.top + slot.height / 2;
  const bodyBottom = camRect.top + camRect.height * CONFIG.camera.bodyBottom;
  const baseW = article.offsetWidth;
  const baseH = article.offsetHeight;
  const available = window.innerHeight - slotCy - 14;      // room below the slot
  const s = Math.max(.5, Math.min(.85, available / baseH));
  const w = baseW * s, h = baseH * s;
  const finalScale = photo.scale || 1;
  const finalRotation = photo.rotation || 0;

  // Gate: a clipping box whose top edge is the slot's centre line, so nothing shows above the slot.
  const gate = document.createElement("div");
  gate.className = "print-gate";
  gate.style.left = `${camRect.left}px`;
  gate.style.top = `${slotCy}px`;
  gate.style.width = `${camRect.width}px`;
  gate.style.height = `${Math.max(0, window.innerHeight - slotCy)}px`;
  els.photoStage.append(gate);
  gate.append(article);
  article.style.left = `${slotCx - camRect.left - baseW / 2}px`;
  article.style.top = "0px";

  const pad = (baseH - h) / 2;                       // offset from scaling about the centre
  const yHidden = -h - 2 - pad;                      // visual top fully above the slot line
  const visEnd = Math.max(8, Math.min(bodyBottom - slotCy + 10, window.innerHeight - 14 - h - slotCy));
  const yEnd = visEnd - pad;                         // print stays fully on screen, partly over the camera front
  const frames = [];
  const N = 40;
  const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // gentle start, steady middle, soft stop
  const tf = (y, x = 0) => `translate(${x}px, ${y}px) rotate(0deg) scale(${s})`;
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    const jitter = (i === 0 || i === N) ? 0 : Math.sin(i * 2.9) * .45 * Math.sin(t * Math.PI);   // tiny motor shake
    frames.push({ transform: tf(yHidden + (yEnd - yHidden) * ease(t), jitter), offset: t, easing: "linear" });
  }

  const eject = article.animate(frames, { duration: CONFIG.printDuration, fill: "forwards" });
  playEjectWhirr(CONFIG.printDuration);
  const develop = canvas.animate([
    { filter: "saturate(.16) brightness(1.58) contrast(.72) blur(7px)", opacity: .42 },
    { filter: "saturate(.45) brightness(1.32) contrast(.82) blur(3px)", opacity: .72, offset: .48 },
    { filter: "saturate(1) brightness(1) contrast(1) blur(0)", opacity: 1 }
  ], { duration: CONFIG.developDuration, easing: "ease-out", fill: "both" });

  eject.finished.then(() => {
    // Phase B: hand the print over to the board and settle it into place.
    const startCx = slotCx;
    const startCy = slotCy + yEnd + pad + h / 2;
    eject.cancel();
    gate.remove();
    article.style.position = "";
    article.style.left = `${photo.x}px`;
    article.style.top = `${photo.y}px`;
    els.photoStage.append(article);
    const dx = startCx - (photo.x + baseW / 2);
    const dy = startCy - (photo.y + baseH / 2);
    const settle = article.animate([
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${s})` },
      { transform: `translate(0px, 0px) rotate(${finalRotation}deg) scale(${finalScale})` }
    ], { duration: 800, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" });
    nextPrint();                                     // camera is free for the next shot
    return settle.finished.then(() => settle.cancel());
  }).catch(() => { nextPrint(); }).then(() => {
    article.classList.remove("printing");
    article.style.pointerEvents = "auto";
    article.style.zIndex = String(photo.zIndex || ++state.zIndex);
    develop.finished.then(() => develop.cancel()).catch(() => {});
  });
}

function selectPhoto(photoId) {
  if (state.selectedId && state.selectedId !== photoId) {
    const previous = els.photoStage.querySelector(`[data-id="${state.selectedId}"]`);
    previous?.classList.remove("selected");
  }
  const photo = state.photos.find((item) => item.id === photoId);
  const article = els.photoStage.querySelector(`[data-id="${photoId}"]`);
  if (!photo || !article) return;
  state.selectedId = photoId;
  article.classList.add("selected");
  photo.zIndex = ++state.zIndex;
  article.style.zIndex = String(photo.zIndex);
  saveState();
}

function deselectPhoto() {
  if (!state.selectedId) return;
  const article = els.photoStage.querySelector(`[data-id="${state.selectedId}"]`);
  article?.classList.remove("selected");
  state.selectedId = null;
  if (!els.captionPopover.hidden) cancelCaptionEditor();
}

function normalizeStacking() {
  const sorted = [...state.photos].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
  sorted.forEach((photo, index) => {
    photo.zIndex = 10 + index;
  });
  state.zIndex = 10 + sorted.length;
  applyStacking();
}

function applyStacking() {
  state.photos.forEach((photo) => {
    const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
    if (article) article.style.zIndex = String(photo.zIndex || 10);
  });
}

function sendToBack(photoId) {
  const photo = state.photos.find((item) => item.id === photoId);
  if (!photo) return;
  photo.zIndex = 0;
  normalizeStacking();
  saveState();
}

function onPhotoPointerDown(event, article, photo) {
  if (event.button !== 0 || event.target.closest("button")) return;
  event.preventDefault();
  article.setPointerCapture(event.pointerId);
  state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (state.pointers.size === 1) {
    startDrag(event, article, photo);
  } else if (state.pointers.size === 2) {
    cancelDrag();
    startPinch(article, photo);
  }
}

function startDrag(event, article, photo) {
  selectPhoto(photo.id);
  article.classList.add("dragging");
  state.drag = {
    pointerId: event.pointerId,
    article,
    photo,
    startX: event.clientX,
    startY: event.clientY,
    originX: photo.x,
    originY: photo.y,
    moved: false
  };
}

function cancelDrag() {
  if (!state.drag) return;
  state.drag.article.classList.remove("dragging");
  state.drag = null;
}

function moveDrag(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) return;
  const { article, photo, startX, startY, originX, originY } = state.drag;
  const dx = event.clientX - startX;
  const dy = event.clientY - startY;
  if (Math.hypot(dx, dy) < 4 && !state.drag.moved) return;
  state.drag.moved = true;
  const rect = article.getBoundingClientRect();
  photo.x = Math.max(-rect.width + 40, Math.min(originX + dx, window.innerWidth - 40));
  photo.y = Math.max(12, Math.min(originY + dy, window.innerHeight - 40));
  positionPhoto(photo);
  article.style.left = `${photo.x}px`;
  article.style.top = `${photo.y}px`;
}

function endDrag(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) return;
  const drag = state.drag;
  drag.article.classList.remove("dragging");
  drag.article.releasePointerCapture?.(event.pointerId);
  state.drag = null;
  saveState();
}

function onPhotoPointerMove(event) {
  if (state.pointers.has(event.pointerId)) {
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }
  if (state.resize) {
    moveResize(event);
    return;
  }
  if (state.rotate) {
    moveRotate(event);
    return;
  }
  if (state.gesture) {
    updatePinch();
  } else {
    moveDrag(event);
  }
}

function onPhotoPointerUp(event) {
  state.pointers.delete(event.pointerId);
  if (state.resize) {
    endResize(event);
  } else if (state.rotate) {
    endRotate(event);
  } else if (state.gesture && state.pointers.size < 2) {
    endPinch();
  } else if (state.drag && event.pointerId === state.drag.pointerId) {
    endDrag(event);
  }
}

function onPhotoPointerCancel(event) {
  state.pointers.delete(event.pointerId);
  if (state.resize) {
    endResize(event);
  } else if (state.rotate) {
    endRotate(event);
  } else if (state.gesture && state.pointers.size < 2) {
    endPinch();
  } else if (state.drag && event.pointerId === state.drag.pointerId) {
    endDrag(event);
  }
}

function startPinch(article, photo) {
  const points = [...state.pointers.values()];
  if (points.length < 2) return;
  const [a, b] = points;
  const baseWidth = article.offsetWidth;
  const baseHeight = article.offsetHeight;
  state.gesture = {
    article,
    photo,
    originScale: photo.scale || 1,
    originRotation: photo.rotation || 0,
    originDistance: Math.hypot(b.x - a.x, b.y - a.y),
    originAngle: Math.atan2(b.y - a.y, b.x - a.x),
    originCenter: {
      x: photo.x + baseWidth / 2,
      y: photo.y + baseHeight / 2
    },
    baseWidth,
    baseHeight,
    moved: false
  };
}

function updatePinch() {
  if (!state.gesture || state.pointers.size < 2) return;
  const points = [...state.pointers.values()];
  const [a, b] = points;
  const gesture = state.gesture;
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const scale = clampScale(
    gesture.originScale * distance / gesture.originDistance,
    gesture.baseWidth
  );
  gesture.photo.scale = scale;
  gesture.photo.rotation = normalizeDegrees(
    gesture.originRotation + (angle - gesture.originAngle) * 180 / Math.PI
  );
  gesture.photo.x = gesture.originCenter.x - gesture.baseWidth / 2;
  gesture.photo.y = gesture.originCenter.y - gesture.baseHeight / 2;
  positionPhoto(gesture.photo);
  applyPhotoTransform(gesture.article, gesture.photo);
  gesture.article.style.left = `${gesture.photo.x}px`;
  gesture.article.style.top = `${gesture.photo.y}px`;
  gesture.moved = true;
}

function endPinch() {
  if (!state.gesture) return;
  state.gesture = null;
  saveState();
}

function rotatePoint(x, y, degrees) {
  const radians = degrees * Math.PI / 180;
  return {
    x: x * Math.cos(radians) - y * Math.sin(radians),
    y: x * Math.sin(radians) + y * Math.cos(radians)
  };
}

function startResize(event, article, photo, corner) {
  event.preventDefault();
  event.stopPropagation();
  article.setPointerCapture(event.pointerId);
  const baseWidth = article.offsetWidth;
  const baseHeight = article.offsetHeight;
  const scale = photo.scale || 1;
  const center = {
    x: photo.x + baseWidth / 2,
    y: photo.y + baseHeight / 2
  };
  const opposite = {
    nw: { x: baseWidth / 2, y: baseHeight / 2 },
    ne: { x: -baseWidth / 2, y: baseHeight / 2 },
    sw: { x: baseWidth / 2, y: -baseHeight / 2 },
    se: { x: -baseWidth / 2, y: -baseHeight / 2 }
  }[corner];
  const handleLocal = {
    nw: { x: -baseWidth / 2, y: -baseHeight / 2 },
    ne: { x: baseWidth / 2, y: -baseHeight / 2 },
    sw: { x: -baseWidth / 2, y: baseHeight / 2 },
    se: { x: baseWidth / 2, y: baseHeight / 2 }
  }[corner];
  const rotatedOpposite = rotatePoint(opposite.x * scale, opposite.y * scale, photo.rotation || 0);
  const rotatedHandle = rotatePoint(handleLocal.x * scale, handleLocal.y * scale, photo.rotation || 0);
  const anchor = { x: center.x + rotatedOpposite.x, y: center.y + rotatedOpposite.y };
  const handle = { x: center.x + rotatedHandle.x, y: center.y + rotatedHandle.y };
  const direction = {
    x: handle.x - anchor.x,
    y: handle.y - anchor.y
  };
  const length = Math.hypot(direction.x, direction.y) || 1;
  state.resize = {
    pointerId: event.pointerId,
    article,
    photo,
    corner,
    anchor,
    direction: { x: direction.x / length, y: direction.y / length },
    originDistance: length,
    originScale: scale,
    baseWidth,
    baseHeight,
    opposite
  };
}

function moveResize(event) {
  if (!state.resize || event.pointerId !== state.resize.pointerId) return;
  event.preventDefault();
  event.stopPropagation();
  const resize = state.resize;
  const dx = event.clientX - resize.anchor.x;
  const dy = event.clientY - resize.anchor.y;
  const projected = dx * resize.direction.x + dy * resize.direction.y;
  const scale = clampScale(
    resize.originScale * projected / resize.originDistance,
    resize.baseWidth
  );
  const rotatedOpposite = rotatePoint(
    resize.opposite.x * scale,
    resize.opposite.y * scale,
    resize.photo.rotation || 0
  );
  const center = {
    x: resize.anchor.x - rotatedOpposite.x,
    y: resize.anchor.y - rotatedOpposite.y
  };
  resize.photo.scale = scale;
  resize.photo.x = center.x - resize.baseWidth / 2;
  resize.photo.y = center.y - resize.baseHeight / 2;
  positionPhoto(resize.photo);
  applyPhotoTransform(resize.article, resize.photo);
  resize.article.style.left = `${resize.photo.x}px`;
  resize.article.style.top = `${resize.photo.y}px`;
}

function endResize(event) {
  if (!state.resize || event.pointerId !== state.resize.pointerId) return;
  event.stopPropagation();
  state.resize.article.releasePointerCapture?.(event.pointerId);
  state.resize = null;
  saveState();
}

function clampScale(scale, baseWidth) {
  const min = 80 / baseWidth;
  const max = 3 * window.innerWidth / baseWidth;
  return Math.max(min, Math.min(scale, max));
}

function startRotate(event, article, photo) {
  event.preventDefault();
  event.stopPropagation();
  article.setPointerCapture(event.pointerId);
  const baseWidth = article.offsetWidth;
  const baseHeight = article.offsetHeight;
  const center = {
    x: photo.x + baseWidth / 2,
    y: photo.y + baseHeight / 2
  };
  state.rotate = {
    pointerId: event.pointerId,
    article,
    photo,
    center,
    originAngle: Math.atan2(event.clientY - center.y, event.clientX - center.x),
    originRotation: photo.rotation || 0
  };
}

function moveRotate(event) {
  if (!state.rotate || event.pointerId !== state.rotate.pointerId) return;
  event.preventDefault();
  event.stopPropagation();
  const rotate = state.rotate;
  const angle = Math.atan2(event.clientY - rotate.center.y, event.clientX - rotate.center.x);
  let rotation = rotate.originRotation + (angle - rotate.originAngle) * 180 / Math.PI;
  rotation = normalizeDegrees(rotation);
  if (event.shiftKey) {
    rotation = Math.round(rotation / 15) * 15;
  }
  if (Math.abs(rotation) <= 3) rotation = 0;
  rotate.photo.rotation = rotation;
  applyPhotoTransform(rotate.article, rotate.photo);
}

function endRotate(event) {
  if (!state.rotate || event.pointerId !== state.rotate.pointerId) return;
  event.stopPropagation();
  state.rotate.article.releasePointerCapture?.(event.pointerId);
  state.rotate = null;
  saveState();
}

function normalizeDegrees(degrees) {
  let value = degrees % 360;
  if (value > 180) value -= 360;
  if (value < -180) value += 360;
  return value;
}

function resizeWithWheel(event, article, photo) {
  if (state.selectedId !== photo.id || (!event.altKey && !event.ctrlKey)) return;
  event.preventDefault();
  const scale = clampScale(photo.scale * Math.exp(-event.deltaY * .001), article.offsetWidth);
  photo.scale = scale;
  positionPhoto(photo);
  applyPhotoTransform(article, photo);
  saveState();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

function syncCalibrationOverlays() {
  if (!CALIBRATE_MODE) return;
  const camera = CONFIG.camera;
  const lens = camera.lensArea;
  const slot = camera.slotArea;
  els.lensCalibrate.style.setProperty("--cal-lens-left", `${lens.cx * 100}%`);
  els.lensCalibrate.style.setProperty("--cal-lens-top", `${lens.cy * 100}%`);
  els.lensCalibrate.style.setProperty("--cal-lens-size", `${lens.rRing * 2 * 100}%`);
  els.lensCalibrate.style.setProperty("--cal-glass-size", `${lens.rGlass / lens.rRing * 100}%`);
  els.slotCalibrate.style.setProperty("--cal-slot-left", `${slot.x * 100}%`);
  els.slotCalibrate.style.setProperty("--cal-slot-top", `${slot.y * 100}%`);
  els.slotCalibrate.style.setProperty("--cal-slot-width", `${slot.w * 100}%`);
  els.slotCalibrate.style.setProperty("--cal-slot-height", `${slot.h * 100}%`);
  els.calibrationReadout.textContent =
    `lensArea = { cx: ${lens.cx.toFixed(3)}, cy: ${lens.cy.toFixed(3)}, ` +
    `rGlass: ${lens.rGlass.toFixed(3)}, rRing: ${lens.rRing.toFixed(3)} }  ` +
    `slotArea = { x: ${slot.x.toFixed(3)}, y: ${slot.y.toFixed(3)}, ` +
    `w: ${slot.w.toFixed(3)}, h: ${slot.h.toFixed(3)} }`;
}

function startCalibration(event, type) {
  if (!CALIBRATE_MODE) return;
  event.preventDefault();
  event.stopPropagation();
  const rect = els.cameraAssembly.getBoundingClientRect();
  const lens = CONFIG.camera.lensArea;
  const slot = CONFIG.camera.slotArea;
  state.calibration = {
    type,
    pointerId: event.pointerId,
    captureTarget: event.currentTarget,
    rect,
    startX: event.clientX,
    startY: event.clientY,
    origin: type === "lensMove"
      ? { cx: lens.cx, cy: lens.cy }
      : type === "lensGlass"
        ? { radius: lens.rGlass }
        : type === "lensRing"
          ? { radius: lens.rRing }
          : type === "slotMove"
            ? { x: slot.x, y: slot.y }
            : { w: slot.w, h: slot.h }
  };
  event.currentTarget.setPointerCapture?.(event.pointerId);
}

function moveCalibration(event) {
  if (!state.calibration || event.pointerId !== state.calibration.pointerId) return;
  event.preventDefault();
  const calibration = state.calibration;
  const rect = calibration.rect;
  const lens = CONFIG.camera.lensArea;
  const slot = CONFIG.camera.slotArea;
  const dx = event.clientX - calibration.startX;
  const dy = event.clientY - calibration.startY;

  if (calibration.type === "lensMove") {
    lens.cx = clamp(calibration.origin.cx + dx / rect.width, 0.05, 0.95);
    lens.cy = clamp(calibration.origin.cy + dy / rect.height, 0.05, 0.95);
  } else if (calibration.type === "lensGlass" || calibration.type === "lensRing") {
    const centerX = rect.left + lens.cx * rect.width;
    const centerY = rect.top + lens.cy * rect.height;
    const radius = Math.hypot(event.clientX - centerX, event.clientY - centerY) / rect.width;
    if (calibration.type === "lensGlass") {
      lens.rGlass = clamp(radius, 0.03, lens.rRing - 0.005);
    } else {
      lens.rRing = clamp(radius, lens.rGlass + 0.005, 0.25);
    }
  } else if (calibration.type === "slotMove") {
    slot.x = clamp(calibration.origin.x + dx / rect.width, 0, 1 - slot.w);
    slot.y = clamp(calibration.origin.y + dy / rect.height, 0, 1 - slot.h);
  } else if (calibration.type === "slotResize") {
    slot.w = clamp(calibration.origin.w + dx / rect.width, 0.05, 1 - slot.x);
    slot.h = clamp(calibration.origin.h + dy / rect.height, 0.02, 1 - slot.y);
  }

  applyConfigText();
  syncCalibrationOverlays();
  drawCameraDebug();
}

function endCalibration(event) {
  if (!state.calibration || event.pointerId !== state.calibration.pointerId) return;
  state.calibration.captureTarget.releasePointerCapture?.(event.pointerId);
  state.calibration = null;
}

function setupCalibration() {
  if (!CALIBRATE_MODE) return;
  els.calibrationPanel.hidden = false;
  els.lensCalibrate.hidden = false;
  els.slotCalibrate.hidden = false;
  els.lensCalibrate.addEventListener("pointerdown", (event) => startCalibration(event, "lensMove"));
  els.lensGlassHandle.addEventListener("pointerdown", (event) => startCalibration(event, "lensGlass"));
  els.lensRingHandle.addEventListener("pointerdown", (event) => startCalibration(event, "lensRing"));
  els.slotCalibrate.addEventListener("pointerdown", (event) => startCalibration(event, "slotMove"));
  els.slotHandle.addEventListener("pointerdown", (event) => startCalibration(event, "slotResize"));
  window.addEventListener("pointermove", moveCalibration);
  window.addEventListener("pointerup", endCalibration);
  window.addEventListener("pointercancel", endCalibration);
  els.copyConfig.addEventListener("click", async () => {
    const lens = CONFIG.camera.lensArea;
    const slot = CONFIG.camera.slotArea;
    const text =
      `lensArea = { cx: ${lens.cx.toFixed(3)}, cy: ${lens.cy.toFixed(3)}, ` +
      `rGlass: ${lens.rGlass.toFixed(3)}, rRing: ${lens.rRing.toFixed(3)} }\n` +
      `slotArea = { x: ${slot.x.toFixed(3)}, y: ${slot.y.toFixed(3)}, ` +
      `w: ${slot.w.toFixed(3)}, h: ${slot.h.toFixed(3)} }`;
    try {
      await navigator.clipboard.writeText(text);
      showToast("Camera config copied.");
    } catch (error) {
      console.error(error);
      showToast("Clipboard unavailable.");
    }
  });
  syncCalibrationOverlays();
}

function setupSwatches() {
  els.colorSwatches.innerHTML = "";
  CONFIG.markerColors.forEach((color) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.dataset.color = color;
    button.style.background = color;
    button.setAttribute("aria-label", `Use marker color ${color}`);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => setEditorColor(color));
    els.colorSwatches.append(button);
  });
}

function setEditorColor(color) {
  els.customColor.value = color;
  els.colorSwatches.querySelectorAll(".swatch").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.color.toLowerCase() === color.toLowerCase()));
  });
  const photo = state.photos.find((item) => item.id === state.currentEditId);
  if (photo) {
    photo.captionColor = color;
    refreshPhoto(photo);
  }
}

function positionCaptionPopover(article) {
  const rect = article.getBoundingClientRect();
  const popoverRect = els.captionPopover.getBoundingClientRect();
  let left = rect.right + 14;
  if (left + popoverRect.width > window.innerWidth - 12) {
    left = rect.left - popoverRect.width - 14;
  }
  left = Math.max(12, Math.min(left, window.innerWidth - popoverRect.width - 12));
  let top = rect.top + rect.height / 2 - popoverRect.height / 2;
  top = Math.max(12, Math.min(top, window.innerHeight - popoverRect.height - 12));
  els.captionPopover.style.left = `${left}px`;
  els.captionPopover.style.top = `${top}px`;
}

function openCaptionEditor(photoId) {
  const photo = state.photos.find((item) => item.id === photoId);
  if (!photo || !getFrame(photo.frameId).captionArea) return;
  state.currentEditId = photoId;
  state.editRestore = {
    caption: photo.caption,
    captionColor: photo.captionColor,
    thickness: photo.thickness
  };
  els.captionInput.value = photo.caption;
  els.captionCounter.textContent = String(photo.caption.length);
  els.customColor.value = photo.captionColor;
  els.captionForm.querySelectorAll('input[name="thickness"]').forEach((radio) => {
    radio.checked = radio.value === photo.thickness;
  });
  setEditorColor(photo.captionColor);
  els.captionPopover.hidden = false;
  const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
  if (article) positionCaptionPopover(article);
  els.captionInput.focus();
}

function cancelCaptionEditor() {
  const photo = state.photos.find((item) => item.id === state.currentEditId);
  if (photo && state.editRestore) {
    Object.assign(photo, state.editRestore);
    refreshPhoto(photo);
  }
  els.captionPopover.hidden = true;
  state.currentEditId = null;
  state.editRestore = null;
}

function saveCaptionEditor() {
  const photo = state.photos.find((item) => item.id === state.currentEditId);
  if (!photo) return;
  photo.caption = els.captionInput.value.trim() || state.defaultCaption;
  photo.captionColor = els.customColor.value;
  photo.thickness = els.captionForm.querySelector('input[name="thickness"]:checked')?.value || "medium";
  saveState();
  refreshPhoto(photo);
  els.captionPopover.hidden = true;
  state.currentEditId = null;
  state.editRestore = null;
}

function refreshPhoto(photo) {
  const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
  const canvas = article?.querySelector("canvas");
  if (canvas) renderComposed(photo, canvas).catch((error) => console.error(error));
}

let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveStateNow, 1200);   // never block a click on a big localStorage write
}
window.addEventListener("pagehide", () => { if (saveTimer) { clearTimeout(saveTimer); saveStateNow(); } });

function saveStateNow() {
  saveTimer = null;
  try {
    const photos = state.photos.filter((photo) => photo.dataUrl).map(({ source, ...photo }) => ({
      ...photo,
      xPct: photo.x / window.innerWidth,
      yPct: photo.y / window.innerHeight
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      photos,
      selectedFrameId: state.selectedFrameId
    }));
  } catch (error) {
    console.error(error);
    showToast(CONFIG.text.storageQuota);
  }
}

function loadState() {
  try {
    const storedCaption = localStorage.getItem(DEFAULT_CAPTION_KEY);
    if (storedCaption) state.defaultCaption = storedCaption;
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (Array.isArray(stored.photos)) {
      state.photos = stored.photos.filter((photo) => photo.dataUrl && photo.id).map((photo) => {
        const restored = {
          ...photo,
          scale: photo.scale || 1,
          rotation: photo.rotation || 0,
          zIndex: photo.zIndex || 10
        };
        restored.x = photo.xPct != null ? photo.xPct * window.innerWidth : photo.x || 0;
        restored.y = photo.yPct != null ? photo.yPct * window.innerHeight : photo.y || 0;
        positionPhoto(restored);
        return restored;
      });
    }
    if (stored.selectedFrameId && getFrame(stored.selectedFrameId)) {
      state.selectedFrameId = stored.selectedFrameId;
    }
  } catch (error) {
    console.error(error);
    showToast("Saved photos could not be restored.");
  }
}

function showToast(message) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("visible");
  state.toastTimer = setTimeout(() => els.toast.classList.remove("visible"), 3200);
}

function stopCamera() {
  state.stream?.getTracks().forEach((track) => track.stop());
  state.stream = null;
  els.cameraPreview.srcObject = null;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startCamera() {
  els.cameraError.hidden = true;
  els.cameraHint.textContent = "starting camera...";
  stopCamera();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera API unavailable");
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: state.facingMode },
        width: { ideal: 1280 },
        height: { ideal: 960 }
      },
      audio: false
    });
    try {
      const label = state.stream.getVideoTracks()[0]?.label || "";
      if (/virtual/i.test(label)) {
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && !/virtual/i.test(d.label));
        if (devices.length) {
          const better = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: devices[0].deviceId }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
          state.stream.getTracks().forEach((t) => t.stop());
          state.stream = better;
        }
      }
    } catch (error) { console.warn("Could not switch away from the virtual camera", error); }
    els.cameraPreview.srcObject = state.stream;
    els.cameraPreview.style.transform =
      state.facingMode === "user"
        ? "translate(-50%, -50%) scaleX(-1)"
        : "translate(-50%, -50%)";
    await els.cameraPreview.play();
    await wait(300);
    els.cameraPreview.hidden = false;
    els.cameraHint.textContent = "tap the lens or shutter";
    return true;
  } catch (error) {
    console.error(error);
    stopCamera();
    els.cameraPreview.hidden = true;
    els.cameraError.hidden = false;
    els.cameraHint.textContent = "camera unavailable";
    return false;
  }
}

async function takePhoto() {
  if (!state.stream || els.cameraPreview.readyState < 2 || els.cameraPreview.videoWidth <= 0) {
    const started = await startCamera();
    if (!started) return;
  }
  await captureVideo();
}

// ---- Sound: one shared AudioContext (creating one per click was slow and caused lag) ----
let sharedAudio = null;
function getAudio() {
  if (!CONFIG.camera.soundEnabled) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudio) sharedAudio = new Ctx({ latencyHint: "interactive" });
    if (sharedAudio.state === "suspended") sharedAudio.resume();
    return sharedAudio;
  } catch (error) { return null; }
}

function noiseBuffer(audio, seconds) {
  const length = Math.max(1, Math.floor(audio.sampleRate * seconds));
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

// One mechanical click: a band-passed noise tick plus a short low "body" thump.
function mechClick(audio, when, { freq = 2200, q = 1.2, vol = .5, thump = 120, len = .03 } = {}) {
  const noise = audio.createBufferSource();
  noise.buffer = noiseBuffer(audio, len + .02);
  const band = audio.createBiquadFilter();
  band.type = "bandpass"; band.frequency.value = freq; band.Q.value = q;
  const env = audio.createGain();
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(vol, when + .002);
  env.gain.exponentialRampToValueAtTime(.001, when + len);
  noise.connect(band).connect(env).connect(audio.destination);
  noise.start(when); noise.stop(when + len + .02);

  const osc = audio.createOscillator();
  const og = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(thump * 1.6, when);
  osc.frequency.exponentialRampToValueAtTime(thump * .6, when + .05);
  og.gain.setValueAtTime(vol * .7, when);
  og.gain.exponentialRampToValueAtTime(.001, when + .06);
  osc.connect(og).connect(audio.destination);
  osc.start(when); osc.stop(when + .07);
}

// Shutter: a crisp two-part "ka-chk" like a real instant camera.
function playShutterSynth() {
  const audio = getAudio();
  if (!audio) return;
  const t = audio.currentTime + .005;
  mechClick(audio, t, { freq: 3200, q: 1.4, vol: .55, thump: 150, len: .022 });
  mechClick(audio, t + .07, { freq: 1500, q: .9, vol: .45, thump: 95, len: .04 });
}

// Motor whir for the print: filtered noise with gear "chatter" (no pitched tone, so it can't sound like a horn).
function playEjectWhirrSynth(durationMs) {
  const audio = getAudio();
  if (!audio) return;
  const dur = durationMs / 1000;
  const t0 = audio.currentTime + .02;
  const end = t0 + dur;

  const noise = audio.createBufferSource();
  noise.buffer = noiseBuffer(audio, dur + .4);
  const band = audio.createBiquadFilter();
  band.type = "bandpass"; band.Q.value = 1.6;
  band.frequency.setValueAtTime(650, t0);
  band.frequency.linearRampToValueAtTime(1500, t0 + dur * .35);
  band.frequency.linearRampToValueAtTime(1050, end);

  // gear chatter: amplitude wobble that speeds up then slows down with the motor
  const am = audio.createGain();
  am.gain.value = .55;
  const lfo = audio.createOscillator();
  const lfoDepth = audio.createGain();
  lfo.type = "square";
  lfo.frequency.setValueAtTime(24, t0);
  lfo.frequency.linearRampToValueAtTime(52, t0 + dur * .35);
  lfo.frequency.linearRampToValueAtTime(40, end);
  lfoDepth.gain.value = .45;
  lfo.connect(lfoDepth).connect(am.gain);

  const env = audio.createGain();
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(.2, t0 + .12);
  env.gain.setValueAtTime(.2, end - .25);
  env.gain.linearRampToValueAtTime(0, end + .04);

  noise.connect(band).connect(am).connect(env).connect(audio.destination);
  noise.start(t0); lfo.start(t0);
  noise.stop(end + .1); lfo.stop(end + .1);

  // soft low rumble underneath
  const rumble = audio.createBufferSource();
  rumble.buffer = noiseBuffer(audio, dur + .4);
  const low = audio.createBiquadFilter();
  low.type = "lowpass"; low.frequency.value = 220;
  const rg = audio.createGain();
  rg.gain.setValueAtTime(0, t0);
  rg.gain.linearRampToValueAtTime(.22, t0 + .15);
  rg.gain.setValueAtTime(.22, end - .25);
  rg.gain.linearRampToValueAtTime(0, end + .04);
  rumble.connect(low).connect(rg).connect(audio.destination);
  rumble.start(t0); rumble.stop(end + .1);

  mechClick(audio, t0, { freq: 1100, q: .8, vol: .25, thump: 90, len: .04 });          // motor engages
  mechClick(audio, end + .03, { freq: 900, q: .8, vol: .3, thump: 80, len: .05 });     // film clears the rollers
}

// ---- Real Polaroid sound (assets/sounds/*.mp3). Falls back to the synthesized sounds if a file is missing. ----
const soundBuffers = { shutter: null, eject: null };
async function preloadSounds() {
  if (!CONFIG.camera.soundEnabled) return;
  const files = CONFIG.camera.sounds || {};
  // Decode with an OfflineAudioContext so nothing starts (and no autoplay warning) before the first tap.
  const decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 44100);
  await Promise.all(Object.keys(files).map(async (name) => {
    try {
      const response = await fetch(files[name]);
      if (!response.ok) throw new Error(response.status);
      soundBuffers[name] = await decoder.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn(`Sound "${name}" not loaded, using the synthesized one instead.`, error);
    }
  }));
}

function playBuffer(name, volume = 1) {
  const audio = getAudio();
  const buffer = soundBuffers[name];
  if (!audio || !buffer) return false;
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(gain).connect(audio.destination);
  source.start(audio.currentTime + .005);
  return true;
}

function playShutter() { if (!playBuffer("shutter", 1)) playShutterSynth(); }
function playEjectWhirr(durationMs) { if (!playBuffer("eject", 1)) playEjectWhirrSynth(durationMs); }

function playWhirr() { /* replaced by playEjectWhirr, started in sync with the print animation */ }

function averageBrightness(ctx, width, height) {
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let total = 0;
  let count = 0;
  const step = Math.max(4, Math.floor(pixels.length / 18000 / 4) * 4);
  for (let i = 0; i < pixels.length; i += step) {
    total += (pixels[i] * .299 + pixels[i + 1] * .587 + pixels[i + 2] * .114);
    count += 1;
  }
  return count ? total / count : 0;
}

async function captureVideo() {
  const video = els.cameraPreview;
  // Normally the stream is already running, so capture instantly. Only wait if it is still warming up.
  if (video.readyState < 2 || video.videoWidth <= 0 || video.currentTime < .15) {
    for (let i = 0; i < 12 && (video.readyState < 2 || video.videoWidth <= 0 || video.currentTime < .15); i += 1) {
      await wait(50);
    }
    if (video.readyState < 2 || video.videoWidth <= 0) {
      showToast("Try again — camera is still warming up.");
      return;
    }
  }
  // Grab the frame NOW (this is the moment the person pressed the shutter).
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (state.facingMode === "user") {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  // Black-frame check on a tiny 32x24 copy (reading the full frame back was slow).
  const probe = document.createElement("canvas");
  probe.width = 32; probe.height = 24;
  const pctx = probe.getContext("2d", { willReadFrequently: true });
  pctx.drawImage(canvas, 0, 0, 32, 24);
  if (averageBrightness(pctx, 32, 24) < 12) {
    showToast("Try again — the camera frame was black.");
    return;
  }

  playShutter();
  els.lensFlash.classList.remove("flash");
  els.whiteFlash.classList.remove("flash");
  void els.lensFlash.offsetWidth;
  els.lensFlash.classList.add("flash");
  els.whiteFlash.classList.add("flash");
  createPhoto(canvas);
}

function handleUpload(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Please choose an image file.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => createPhoto(String(reader.result));
  reader.onerror = () => showToast("That image could not be read.");
  reader.readAsDataURL(file);
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png");
  });
}

function getFileName(photo) {
  const index = state.photos.findIndex((item) => item.id === photo.id) + 1;
  return `${CONFIG.name.toLowerCase()}-birthday-polaroid-${index}.png`;
}

async function downloadPhoto(photo, forceAnchor = false) {
  try {
    const canvas = await renderComposed(photo, document.createElement("canvas"));
    const blob = await canvasToBlob(canvas);
    const file = new File([blob], getFileName(photo), { type: "image/png" });
    const canShare = navigator.share && navigator.canShare?.({ files: [file] });
    if (!forceAnchor && canShare) {
      await navigator.share({ files: [file], title: `Birthday Polaroid for ${CONFIG.name}` });
      showToast("Polaroid saved!");
      return;
    }
    const url = URL.createObjectURL(blob);
    const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (iOS && !forceAnchor) {
      const tab = window.open("", "_blank");
      if (!tab) {
        showToast("Allow pop-ups, then try Save again.");
        URL.revokeObjectURL(url);
        return;
      }
      tab.location.href = url;
      showToast(CONFIG.text.saveHint);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(error);
    showToast("The Polaroid could not be saved.");
  }
}

async function downloadAll() {
  if (!state.photos.length) {
    showToast("No Polaroids to download yet.");
    return;
  }
  for (const photo of state.photos) {
    await downloadPhoto(photo, true);
    await wait(260);
  }
  showToast("Download started for every Polaroid.");
}

async function downloadBoard() {
  if (!state.photos.length) {
    showToast("No Polaroids to add to the board yet.");
    return;
  }
  try {
    const canvas = document.createElement("canvas");
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * pixelRatio;
    canvas.height = window.innerHeight * pixelRatio;
    const ctx = canvas.getContext("2d");
    ctx.scale(pixelRatio, pixelRatio);

    const background = await loadImage("assets/background.png");
    drawCover(ctx, background, { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight });

    const photos = [...state.photos].sort((a, b) => (a.zIndex || 10) - (b.zIndex || 10));
    for (const photo of photos) {
      const photoCanvas = await renderComposed(photo, document.createElement("canvas"));
      const baseWidth = window.innerWidth < 820
        ? Math.max(190, Math.min(window.innerWidth * .58, 260))
        : Math.max(220, Math.min(window.innerWidth * .26, 310));
      const scale = photo.scale || 1;
      const width = baseWidth * scale;
      const height = baseWidth * 1.2 * scale;
      ctx.save();
      ctx.translate(photo.x + width / 2, photo.y + height / 2);
      ctx.rotate((photo.rotation || 0) * Math.PI / 180);
      ctx.drawImage(photoCanvas, -width / 2, -height / 2, width, height);
      ctx.restore();
    }

    const blob = await canvasToBlob(canvas);
    const file = new File([blob], `${CONFIG.name.toLowerCase()}-birthday-board.png`, { type: "image/png" });
    const canShare = navigator.share && navigator.canShare?.({ files: [file] });
    if (canShare) {
      await navigator.share({ files: [file], title: `Birthday board for ${CONFIG.name}` });
      showToast("Board saved!");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Board download started.");
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(error);
    showToast("The board could not be saved.");
  }
}

function clearAll() {
  if (!state.photos.length) return;
  if (!confirm("Clear every Polaroid?")) return;
  state.photos = [];
  els.photoStage.innerHTML = "";
  state.selectedId = null;
  state.zIndex = 20;
  saveState();
  showToast("All Polaroids cleared.");
}

function setupFramePicker() {
  els.framePicker.innerHTML = "";
  CONFIG.frames.forEach((frame) => {
    const option = document.createElement("option");
    option.value = frame.id;
    option.textContent = frame.label;
    els.framePicker.append(option);
  });
  els.framePicker.value = state.selectedFrameId;
  els.framePickerWrap.hidden = CONFIG.frames.length <= 1;
  els.framePicker.addEventListener("change", () => {
    state.selectedFrameId = els.framePicker.value;
    saveState();
  });
}

function setupEvents() {
  els.cameraLens.addEventListener("click", takePhoto);
  els.cameraShutter.addEventListener("click", takePhoto);
  els.uploadFallback.addEventListener("click", () => els.uploadInput.click());
  els.uploadInput.addEventListener("change", () => {
    handleUpload(els.uploadInput.files?.[0]);
    els.uploadInput.value = "";
  });

  els.captionInput.addEventListener("input", () => {
    els.captionCounter.textContent = String(els.captionInput.value.length);
    const photo = state.photos.find((item) => item.id === state.currentEditId);
    if (photo) {
      photo.caption = els.captionInput.value;
      refreshPhoto(photo);
    }
  });
  els.captionInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      saveCaptionEditor();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelCaptionEditor();
    }
  });
  els.customColor.addEventListener("input", () => setEditorColor(els.customColor.value));
  els.captionForm.querySelectorAll('input[name="thickness"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const photo = state.photos.find((item) => item.id === state.currentEditId);
      if (photo) {
        photo.thickness = radio.value;
        refreshPhoto(photo);
      }
    });
  });
  els.captionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveCaptionEditor();
  });
  els.closeCaption.addEventListener("click", cancelCaptionEditor);
  els.cancelCaption.addEventListener("click", cancelCaptionEditor);

  els.saveDefaultCaption.addEventListener("click", () => {
    state.defaultCaption = els.defaultCaptionInput.value.trim() || CONFIG.text.defaultCaption;
    els.defaultCaptionInput.value = state.defaultCaption;
    try {
      localStorage.setItem(DEFAULT_CAPTION_KEY, state.defaultCaption);
      showToast("Default caption saved.");
    } catch (error) {
      console.error(error);
      showToast(CONFIG.text.storageQuota);
    }
  });
  els.clearAll.addEventListener("click", clearAll);
  els.downloadAll.addEventListener("click", downloadAll);
  els.downloadBoard.addEventListener("click", downloadBoard);

  document.addEventListener("pointerdown", (event) => {
    const target = event.target;
    if (
      target.closest(".polaroid") ||
      target.closest(".caption-popover") ||
      target.closest(".settings-menu") ||
      target.closest(".camera-wrap")
    ) return;
    deselectPhoto();
  });

  window.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;
    if (event.key === "Escape") {
      deselectPhoto();
      return;
    }
    if (typing) return;
    if (event.code === "Space" && els.captionPopover.hidden) {
      event.preventDefault();
      takePhoto();
      return;
    }
    const photo = state.photos.find((item) => item.id === state.selectedId);
    if (!photo) return;
    const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
    if (!article) return;
    if (event.key === "[") {
      event.preventDefault();
      photo.rotation = normalizeDegrees(photo.rotation + (event.shiftKey ? -15 : -2));
      applyPhotoTransform(article, photo);
      saveState();
    } else if (event.key === "]") {
      event.preventDefault();
      photo.rotation = normalizeDegrees(photo.rotation + (event.shiftKey ? 15 : 2));
      applyPhotoTransform(article, photo);
      saveState();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      photo.scale = clampScale(photo.scale * 1.08, article.offsetWidth);
      positionPhoto(photo);
      applyPhotoTransform(article, photo);
      saveState();
    } else if (event.key === "-") {
      event.preventDefault();
      photo.scale = clampScale(photo.scale * .92, article.offsetWidth);
      positionPhoto(photo);
      applyPhotoTransform(article, photo);
      saveState();
    } else if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 2;
      if (event.key === "ArrowLeft") photo.x -= step;
      if (event.key === "ArrowRight") photo.x += step;
      if (event.key === "ArrowUp") photo.y -= step;
      if (event.key === "ArrowDown") photo.y += step;
      positionPhoto(photo);
      article.style.left = `${photo.x}px`;
      article.style.top = `${photo.y}px`;
      saveState();
    }
  });

  window.addEventListener("resize", () => {
    state.photos.forEach((photo) => {
      photo.x = (photo.xPct || 0) * window.innerWidth;
      photo.y = (photo.yPct || 0) * window.innerHeight;
      positionPhoto(photo);
      const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
      if (article) {
        article.style.left = `${photo.x}px`;
        article.style.top = `${photo.y}px`;
      }
    });
    if (!els.captionPopover.hidden) {
      const photo = state.photos.find((item) => item.id === state.currentEditId);
      const article = photo && els.photoStage.querySelector(`[data-id="${photo.id}"]`);
      if (article) positionCaptionPopover(article);
    }
  });

  const syncLensPx = () => {
    const rect = els.cameraAssembly.getBoundingClientRect();
    const l = CONFIG.camera.lensArea;
    const set = (k, v) => els.cameraAssembly.style.setProperty(k, `${v}px`);
    set("--lens-x-px", l.cx * rect.width);
    set("--lens-y-px", l.cy * rect.height);
    set("--lens-glass-px", l.rGlass * rect.width);
    set("--lens-ring-px", l.rRing * rect.width);
  };
  new ResizeObserver(syncLensPx).observe(els.cameraAssembly);
  const syncCameraImage = () => {
    syncLensPx();
    const aspect = `${els.cameraImage.naturalWidth} / ${els.cameraImage.naturalHeight}`;
    els.cameraAssembly.style.aspectRatio = aspect;
    drawCameraDebug();
    syncCalibrationOverlays();
  };
  els.cameraImage.addEventListener("load", syncCameraImage);
  if (els.cameraImage.complete && els.cameraImage.naturalWidth) syncCameraImage();
}

function init() {
  preloadSounds();
  loadState();
  applyConfigText();
  setupFramePicker();
  setupSwatches();
  setupCalibration();
  setupEvents();
  normalizeStacking();
  state.photos.forEach((photo) => createPrintElement(photo, false));

  let musicReady;
  const loadBirthdayMusic = () => {
    if (!musicReady) {
      musicReady = fetch(els.birthdayMusic.dataset.src)
        .then((response) => {
          if (!response.ok) throw new Error(`Could not load birthday music: ${response.status}`);
          return response.blob();
        })
        .then((blob) => {
          els.birthdayMusic.src = URL.createObjectURL(blob);
          els.birthdayMusic.load();
        });
    }
    return musicReady;
  };
  const playBirthdayMusic = () => {
    loadBirthdayMusic()
      .then(() => els.birthdayMusic.play())
      .then(() => {
        document.removeEventListener("pointerdown", playBirthdayMusic);
        document.removeEventListener("keydown", playBirthdayMusic);
      })
      .catch((error) => {
        console.info("Birthday music will start after a page interaction.", error);
      });
  };

  playBirthdayMusic();
  document.addEventListener("pointerdown", playBirthdayMusic);
  document.addEventListener("keydown", playBirthdayMusic);
}

init();
