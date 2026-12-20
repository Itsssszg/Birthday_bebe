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
    lensArea: { cx: 0.504, cy: 0.400, r: 0.087 },
    slotArea: { x: 0.283, y: 0.744, width: 0.49 },
    shutterArea: { cx: 0.58, cy: 0.30, r: 0.045 },
    soundEnabled: true
  },
  frames: [
    {
      id: "default",
      label: "Classic white",
      src: "assets/frames/default.png",
      photoArea: { x: 0.06, y: 0.05, w: 0.88, h: 0.78 },
      captionArea: { x: 0.12, y: 0.86, w: 0.76, h: 0.10 }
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
    { x: 0.64, y: 0.62 },
    { x: 0.24, y: 0.72 },
    { x: 0.54, y: 0.68 }
  ],
  maxCaptionLength: 40,
  printDuration: 6500,
  developDuration: 7500
};

const STORAGE_KEY = "erika-birthday-polaroids-v1";
const DEFAULT_CAPTION_KEY = "erika-birthday-default-caption";
const DEBUG_MODE = new URLSearchParams(location.search).get("debug") === "1";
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
  toastTimer: null
};

const els = {
  personalMessage: document.querySelector("#personalMessage"),
  settingsMenu: document.querySelector("#settingsMenu"),
  clearAll: document.querySelector("#clearAllButton"),
  downloadAll: document.querySelector("#downloadAllButton"),
  framePickerWrap: document.querySelector("#framePickerWrap"),
  framePicker: document.querySelector("#framePicker"),
  defaultCaptionInput: document.querySelector("#defaultCaptionInput"),
  saveDefaultCaption: document.querySelector("#saveDefaultCaptionButton"),
  cameraAssembly: document.querySelector("#cameraAssembly"),
  cameraImage: document.querySelector("#cameraImage"),
  cameraPreview: document.querySelector("#cameraPreview"),
  cameraDebug: document.querySelector("#cameraDebug"),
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
  toast: document.querySelector("#toast")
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
  els.cameraAssembly.style.setProperty("--lens-size", `${camera.lensArea.r * 2 * 100}%`);
  els.cameraAssembly.style.setProperty("--shutter-left", `${camera.shutterArea.cx * 100}%`);
  els.cameraAssembly.style.setProperty("--shutter-top", `${camera.shutterArea.cy * 100}%`);
  els.cameraAssembly.style.setProperty("--shutter-size", `${camera.shutterArea.r * 2 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-size", `${camera.lensArea.r * .56 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-height", `${camera.lensArea.r * .30 * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-left", `${(camera.lensArea.cx - camera.lensArea.r * .19) * 100}%`);
  els.cameraAssembly.style.setProperty("--lens-reflect-top", `${(camera.lensArea.cy - camera.lensArea.r * .22) * 100}%`);

  els.cameraImage.src = camera.src;
  els.cameraDebug.hidden = !DEBUG_MODE;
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
  const scale = Math.max(area.w / image.naturalWidth, area.h / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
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
    loadImage(photo.dataUrl)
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
  ctx.arc(lens.cx * canvas.width, lens.cy * canvas.height, lens.r * canvas.width, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#8FA7E8";
  ctx.fillStyle = "rgba(143,167,232,.18)";
  ctx.strokeRect(
    slot.x * canvas.width,
    slot.y * canvas.height,
    slot.width * canvas.width,
    canvas.height * .045
  );
  ctx.fillRect(
    slot.x * canvas.width,
    slot.y * canvas.height,
    slot.width * canvas.width,
    canvas.height * .045
  );
  ctx.restore();
}

function randomId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function chooseBoardPosition(count) {
  const baseWidth = Math.min(window.innerWidth * .26, 310);
  const baseHeight = baseWidth * 1.2;
  const placements = window.innerWidth < 820
    ? [
        { x: 0.22, y: 0.38 },
        { x: 0.78, y: 0.38 },
        { x: 0.24, y: 0.42 },
        { x: 0.76, y: 0.42 }
      ]
    : CONFIG.boardPlacements;
  for (let attempt = 0; attempt < placements.length; attempt += 1) {
    const placement = placements[(count + attempt) % placements.length];
    const x = placement.x * window.innerWidth - baseWidth / 2;
    const y = placement.y * window.innerHeight - baseHeight / 2;
    const collision = state.photos.some((photo) => {
      const dx = Math.abs(photo.x - x);
      const dy = Math.abs(photo.y - y);
      return dx < baseWidth * .72 && dy < baseHeight * .72;
    });
    if (!collision) return { x, y };
  }
  const placement = placements[count % placements.length];
  return {
    x: placement.x * window.innerWidth - baseWidth / 2,
    y: placement.y * window.innerHeight - baseHeight / 2
  };
}

function createPhoto(dataUrl) {
  const count = state.photos.length;
  const position = chooseBoardPosition(count);
  const photo = {
    id: randomId(),
    dataUrl,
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
  saveState();
  playWhirr();
  createPrintElement(photo, true);
}

function positionPhoto(photo) {
  const baseWidth = Math.min(window.innerWidth * .26, 310);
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
    width: slot.width * rect.width,
    height: rect.height * .045,
    bottom: rect.top + (slot.y + .045) * rect.height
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

function startPrintAnimation(article, canvas, photo) {
  article.classList.add("printing");
  article.style.pointerEvents = "none";
  article.style.zIndex = "4";
  const rect = article.getBoundingClientRect();
  const slot = getCameraSlotRect();
  const cameraX = slot.left + slot.width / 2 - (photo.x + rect.width / 2);
  const cameraY = slot.bottom - (photo.y + rect.height / 2);

  const printAnimation = article.animate([
    {
      transform: `translate(${cameraX}px, ${cameraY}px) scale(.78) rotate(0deg)`,
      clipPath: "inset(0 0 100% 0)",
      opacity: .35
    },
    {
      transform: `translate(${cameraX * .82}px, ${cameraY * .82}px) scale(.82) rotate(0deg)`,
      clipPath: "inset(0 0 78% 0)",
      opacity: .68,
      offset: .18
    },
    {
      transform: `translate(0, 0) scale(${photo.scale || 1}) rotate(${photo.rotation || 0}deg)`,
      clipPath: "inset(0 0 0 0)",
      opacity: 1
    }
  ], {
    duration: CONFIG.printDuration,
    easing: "cubic-bezier(.18,.72,.25,1)",
    fill: "both"
  });

  const developAnimation = canvas.animate([
    {
      filter: "saturate(.16) brightness(1.58) contrast(.72) blur(7px)",
      opacity: .42
    },
    {
      filter: "saturate(.45) brightness(1.32) contrast(.82) blur(3px)",
      opacity: .72,
      offset: .48
    },
    {
      filter: "saturate(1) brightness(1) contrast(1) blur(0)",
      opacity: 1
    }
  ], {
    duration: CONFIG.developDuration,
    easing: "ease-out",
    fill: "both"
  });

  Promise.allSettled([printAnimation.finished, developAnimation.finished]).then(() => {
    printAnimation.cancel();
    developAnimation.cancel();
    article.classList.remove("printing");
    article.style.pointerEvents = "auto";
    article.style.zIndex = String(photo.zIndex || ++state.zIndex);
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

function saveState() {
  try {
    const photos = state.photos.map((photo) => ({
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

function playShutter() {
  if (!CONFIG.camera.soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    const length = audio.sampleRate * .09;
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    gain.gain.value = .22;
    source.buffer = buffer;
    source.connect(gain).connect(audio.destination);
    source.start();
    source.onended = () => audio.close();
  } catch (error) {
    console.error(error);
  }
}

function playWhirr() {
  if (!CONFIG.camera.soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(74, audio.currentTime);
    oscillator.frequency.linearRampToValueAtTime(48, audio.currentTime + 1.1);
    gain.gain.setValueAtTime(.035, audio.currentTime);
    gain.gain.linearRampToValueAtTime(0, audio.currentTime + 1.1);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 1.1);
    oscillator.onended = () => audio.close();
  } catch (error) {
    console.error(error);
  }
}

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
  if (els.cameraPreview.readyState < 2 || els.cameraPreview.videoWidth <= 0) {
    showToast("Try again — camera is still warming up.");
    return;
  }
  await wait(300);
  if (els.cameraPreview.readyState < 2 || els.cameraPreview.videoWidth <= 0) {
    showToast("Try again — camera is still warming up.");
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = els.cameraPreview.videoWidth;
  canvas.height = els.cameraPreview.videoHeight;
  const ctx = canvas.getContext("2d");
  if (state.facingMode === "user") {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(els.cameraPreview, 0, 0, canvas.width, canvas.height);
  if (averageBrightness(ctx, canvas.width, canvas.height) < 12) {
    showToast("Try again — the camera frame was black.");
    return;
  }
  playShutter();
  els.lensFlash.classList.remove("flash");
  els.whiteFlash.classList.remove("flash");
  void els.lensFlash.offsetWidth;
  void els.whiteFlash.offsetWidth;
  els.lensFlash.classList.add("flash");
  els.whiteFlash.classList.add("flash");
  setTimeout(() => {
    createPhoto(canvas.toDataURL("image/jpeg", .94));
  }, REDUCED_MOTION ? 0 : 180);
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

  els.cameraImage.addEventListener("load", () => {
    const aspect = `${els.cameraImage.naturalWidth} / ${els.cameraImage.naturalHeight}`;
    els.cameraAssembly.style.aspectRatio = aspect;
    drawCameraDebug();
  });
}

function init() {
  loadState();
  applyConfigText();
  setupFramePicker();
  setupSwatches();
  setupEvents();
  normalizeStacking();
  state.photos.forEach((photo) => createPrintElement(photo, false));
}

init();
