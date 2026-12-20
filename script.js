"use strict";

// Edit the birthday details and all display text in this one config object.
const CONFIG = {
  name: "Erika",
  age: 21,
  text: {
    eyebrow: "A little birthday magic for",
    headline: "Happy Birthday Erika",
    turning: "She's turning 21",
    takePhoto: "Take photo",
    clearAll: "Clear all",
    downloadAll: "Download all",
    personalMessage:
      "Bebe, Happy 21st Birthday! i hope i made i celebrated your life today well. and made you day special i really really love you \nThank you for existing and bringing joy to the people you hold close. I'm Thankfull that you chose it to celebrate it with me \nim so honored that you are with me on your special day. Mwah",
    defaultCaption: "Happy Birthday Erika",
    cameraUnavailable:
      "The camera isn't available here. You can upload a photo instead.",
    uploadFallback: "Upload a photo instead",
    storageQuota:
      "Your browser storage is full. Photos will stay in this tab, but may not survive a refresh.",
    saveHint:
      "Press and hold the opened image to save it to Photos."
  },
  frames: [
    {
      id: "default",
      label: "Classic white",
      src: "assets/frames/default.svg",
      photoArea: { x: 0.08, y: 0.06, w: 0.84, h: 0.72 },
      captionArea: { x: 0.09, y: 0.82, w: 0.82, h: 0.12 }
    }
    // Add custom frames here:
    // {
    //   id: "my-frame",
    //   label: "My frame",
    //   src: "assets/frames/my-frame.png",
    //   photoArea: { x: 0.06, y: 0.05, w: 0.88, h: 0.75 },
    //   captionArea: { x: 0.08, y: 0.82, w: 0.84, h: 0.14 }
    // }
  ],
  markerColors: [
    "#18123A",
    "#312E81",
    "#4F46E5",
    "#7C3AED",
    "#A78BFA",
    "#8E9FEA",
    "#CCCCFF",
    "#000000",
    "#FFFFFF"
  ],
  maxCaptionLength: 40
};

const STORAGE_KEY = "erika-birthday-polaroids-v1";
const DEFAULT_CAPTION_KEY = "erika-birthday-default-caption";
const DEBUG_MODE = new URLSearchParams(location.search).get("debug") === "1";
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  photos: [],
  selectedFrameId: CONFIG.frames[0].id,
  defaultCaption: CONFIG.text.defaultCaption,
  currentEditId: null,
  editRestore: null,
  stream: null,
  facingMode: "user",
  zIndex: 20,
  drag: null,
  toastTimer: null
};

const els = {
  headline: document.querySelector("#birthdayHeadline"),
  eyebrow: document.querySelector("#eyebrow"),
  turning: document.querySelector("#turningLine"),
  personalMessage: document.querySelector("#personalMessage"),
  takePhoto: document.querySelector("#takePhotoButton"),
  clearAll: document.querySelector("#clearAllButton"),
  downloadAll: document.querySelector("#downloadAllButton"),
  framePickerWrap: document.querySelector("#framePickerWrap"),
  framePicker: document.querySelector("#framePicker"),
  defaultCaptionInput: document.querySelector("#defaultCaptionInput"),
  saveDefaultCaption: document.querySelector("#saveDefaultCaptionButton"),
  cameraButton: document.querySelector("#cameraButton"),
  cameraDialog: document.querySelector("#cameraDialog"),
  cameraPreview: document.querySelector("#cameraPreview"),
  closeCamera: document.querySelector("#closeCameraButton"),
  flipCamera: document.querySelector("#flipCameraButton"),
  shutter: document.querySelector("#shutterButton"),
  uploadPhoto: document.querySelector("#uploadPhotoButton"),
  uploadFallback: document.querySelector("#uploadFallbackButton"),
  cameraError: document.querySelector("#cameraError"),
  cameraErrorText: document.querySelector("#cameraErrorText"),
  whiteFlash: document.querySelector("#whiteFlash"),
  uploadInput: document.querySelector("#uploadInput"),
  captionDialog: document.querySelector("#captionDialog"),
  captionForm: document.querySelector("#captionForm"),
  captionInput: document.querySelector("#captionInput"),
  captionCounter: document.querySelector("#captionCounter"),
  colorSwatches: document.querySelector("#colorSwatches"),
  customColor: document.querySelector("#customColorInput"),
  closeCaption: document.querySelector("#closeCaptionButton"),
  cancelCaption: document.querySelector("#cancelCaptionButton"),
  saveCaption: document.querySelector("#saveCaptionButton"),
  photoStage: document.querySelector("#photoStage"),
  toast: document.querySelector("#toast")
};

const frameCache = new Map();
const imageCache = new Map();

function applyConfigText() {
  document.title = `Happy Birthday ${CONFIG.name}`;
  els.eyebrow.textContent = CONFIG.text.eyebrow;
  els.headline.textContent = CONFIG.text.headline;
  els.turning.textContent = CONFIG.text.turning;
  els.personalMessage.textContent = CONFIG.text.personalMessage;
  els.takePhoto.textContent = CONFIG.text.takePhoto;
  els.clearAll.textContent = CONFIG.text.clearAll;
  els.downloadAll.textContent = CONFIG.text.downloadAll;
  els.defaultCaptionInput.value = state.defaultCaption;
  els.defaultCaptionInput.maxLength = CONFIG.maxCaptionLength;
  els.captionInput.maxLength = CONFIG.maxCaptionLength;
  els.cameraErrorText.textContent = CONFIG.text.cameraUnavailable;
  els.uploadFallback.textContent = CONFIG.text.uploadFallback;
  els.cameraButton.setAttribute("aria-label", `Open camera for ${CONFIG.name}`);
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
  ctx.fillStyle = photo.captionColor || "#312E81";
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

function drawDebug(ctx, frame, canvas) {
  if (!DEBUG_MODE) return;
  const photoArea = getArea(frame.photoArea, canvas.width, canvas.height);
  ctx.save();
  ctx.fillStyle = "rgba(255, 0, 128, .18)";
  ctx.strokeStyle = "#FF0080";
  ctx.lineWidth = Math.max(2, canvas.width * .004);
  ctx.setLineDash([12, 8]);
  ctx.fillRect(photoArea.x, photoArea.y, photoArea.w, photoArea.h);
  ctx.strokeRect(photoArea.x, photoArea.y, photoArea.w, photoArea.h);
  if (frame.captionArea) {
    const captionArea = getArea(frame.captionArea, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(142, 159, 234, .22)";
    ctx.strokeStyle = "#8E9FEA";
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
  drawDebug(ctx, frame, canvas);
  return canvas;
}

function randomId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function createPhoto(dataUrl) {
  const count = state.photos.length;
  const photo = {
    id: randomId(),
    dataUrl,
    caption: state.defaultCaption,
    captionColor: "#312E81",
    thickness: "medium",
    frameId: state.selectedFrameId,
    x: Math.max(16, window.innerWidth / 2 - 130 + (count % 4) * 34),
    y: Math.max(110, window.innerHeight / 2 - 190 + (count % 4) * 28),
    rotation: (Math.random() * 12 - 6),
    captionTilt: (Math.random() * .05 - .025),
    captionWobble: Math.random() * Math.PI * 2,
    createdAt: Date.now()
  };
  state.photos.push(photo);
  saveState();
  createPrintElement(photo, true);
  showToast("Your Polaroid is ready!");
}

function positionPhoto(photo) {
  const width = Math.min(window.innerWidth * .26, 310);
  const height = width * 1.2;
  const maxX = window.innerWidth - Math.min(width, 40);
  const maxY = window.innerHeight - Math.min(height, 40);
  photo.x = Math.max(-width + 40, Math.min(photo.x, maxX));
  photo.y = Math.max(12, Math.min(photo.y, maxY));
}

function createPrintElement(photo, animateIn = false) {
  positionPhoto(photo);
  const article = document.createElement("article");
  article.className = "polaroid";
  article.dataset.id = photo.id;
  article.style.left = `${photo.x}px`;
  article.style.top = `${photo.y}px`;
  article.style.setProperty("--rotation", `${photo.rotation}deg`);
  article.style.zIndex = String(++state.zIndex);
  article.setAttribute("aria-label", `Polaroid ${state.photos.indexOf(photo) + 1}`);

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
  actions.append(edit, download);
  article.append(canvas, actions);
  els.photoStage.append(article);

  renderComposed(photo, canvas).catch((error) => {
    console.error(error);
    showToast("This frame or photo could not be rendered.");
  });

  edit.addEventListener("pointerdown", (event) => event.stopPropagation());
  download.addEventListener("pointerdown", (event) => event.stopPropagation());
  edit.addEventListener("click", (event) => {
    event.stopPropagation();
    openCaptionEditor(photo.id);
  });
  download.addEventListener("click", (event) => {
    event.stopPropagation();
    downloadPhoto(photo);
  });

  article.addEventListener("pointerdown", (event) => startDrag(event, article, photo));
  article.addEventListener("pointermove", moveDrag);
  article.addEventListener("pointerup", endDrag);
  article.addEventListener("pointercancel", endDrag);

  if (animateIn && !REDUCED_MOTION) {
    const cameraRect = els.cameraButton.getBoundingClientRect();
    const cameraX = cameraRect.left + cameraRect.width / 2 - photo.x;
    const cameraY = cameraRect.bottom - photo.y;
    article.animate([
      {
        transform: `translate(${cameraX}px, ${cameraY}px) scale(.55) rotate(0deg)`,
        opacity: .2
      },
      { transform: `translateY(0) scale(1) rotate(${photo.rotation}deg)`, opacity: 1 }
    ], { duration: 1100, easing: "cubic-bezier(.2,.75,.25,1)" });
    canvas.animate([
      { filter: "saturate(.15) brightness(1.7) contrast(.65)", opacity: .35 },
      { filter: "saturate(1) brightness(1) contrast(1)", opacity: 1 }
    ], { duration: 4000, easing: "ease-out" });
  }
}

function startDrag(event, article, photo) {
  if (event.button !== 0 || event.target.closest("button")) return;
  event.preventDefault();
  article.setPointerCapture(event.pointerId);
  article.classList.add("dragging");
  article.style.zIndex = String(++state.zIndex);
  state.drag = {
    pointerId: event.pointerId,
    article,
    photo,
    startX: event.clientX,
    startY: event.clientY,
    originX: photo.x,
    originY: photo.y
  };
}

function moveDrag(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) return;
  const { article, photo, startX, startY, originX, originY } = state.drag;
  const rect = article.getBoundingClientRect();
  const nextX = originX + event.clientX - startX;
  const nextY = originY + event.clientY - startY;
  photo.x = Math.max(-rect.width + 40, Math.min(nextX, window.innerWidth - 40));
  photo.y = Math.max(12, Math.min(nextY, window.innerHeight - 40));
  article.style.left = `${photo.x}px`;
  article.style.top = `${photo.y}px`;
}

function endDrag(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) return;
  state.drag.article.classList.remove("dragging");
  state.drag.article.releasePointerCapture?.(event.pointerId);
  state.drag = null;
  saveState();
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
  els.captionDialog.showModal();
  els.captionInput.focus();
}

function cancelCaptionEditor() {
  const photo = state.photos.find((item) => item.id === state.currentEditId);
  if (photo && state.editRestore) {
    Object.assign(photo, state.editRestore);
    refreshPhoto(photo);
  }
  els.captionDialog.close();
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
  els.captionDialog.close();
  state.currentEditId = null;
  state.editRestore = null;
  showToast("Caption saved");
}

function refreshPhoto(photo) {
  const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
  const canvas = article?.querySelector("canvas");
  if (canvas) {
    renderComposed(photo, canvas).catch((error) => console.error(error));
  }
  if (article) {
    article.setAttribute("aria-label", `Polaroid ${state.photos.indexOf(photo) + 1}`);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      photos: state.photos,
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
      state.photos = stored.photos.filter((photo) => photo.dataUrl && photo.id);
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

async function startCamera() {
  els.cameraError.hidden = true;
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
    await els.cameraPreview.play();
  } catch (error) {
    console.error(error);
    els.cameraError.hidden = false;
  }
}

function openCamera() {
  els.cameraDialog.showModal();
  startCamera();
}

function closeCamera() {
  stopCamera();
  els.cameraDialog.close();
}

function playShutter() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    const length = audio.sampleRate * .09;
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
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

function captureVideo() {
  if (els.cameraPreview.readyState < 2) {
    showToast("The camera is still warming up.");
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
  playShutter();
  els.whiteFlash.classList.remove("flash");
  void els.whiteFlash.offsetWidth;
  els.whiteFlash.classList.add("flash");
  setTimeout(() => {
    createPhoto(canvas.toDataURL("image/jpeg", .94));
    closeCamera();
  }, REDUCED_MOTION ? 0 : 180);
}

function handleUpload(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Please choose an image file.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    createPhoto(String(reader.result));
    if (els.cameraDialog.open) closeCamera();
  };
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
      showToast("Polaroid shared!");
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
    await new Promise((resolve) => setTimeout(resolve, 260));
  }
  showToast("Download started for every Polaroid.");
}

function clearAll() {
  if (!state.photos.length) return;
  if (!confirm("Clear every Polaroid?")) return;
  state.photos = [];
  els.photoStage.innerHTML = "";
  saveState();
  showToast("All Polaroids cleared.");
}

function setupEvents() {
  els.takePhoto.addEventListener("click", openCamera);
  els.cameraButton.addEventListener("click", openCamera);
  els.closeCamera.addEventListener("click", closeCamera);
  els.cameraDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeCamera();
  });
  els.flipCamera.addEventListener("click", () => {
    state.facingMode = state.facingMode === "user" ? "environment" : "user";
    startCamera();
  });
  els.shutter.addEventListener("click", captureVideo);
  els.uploadPhoto.addEventListener("click", () => els.uploadInput.click());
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
  els.captionDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    cancelCaptionEditor();
  });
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
  window.addEventListener("resize", () => {
    state.photos.forEach((photo) => {
      positionPhoto(photo);
      const article = els.photoStage.querySelector(`[data-id="${photo.id}"]`);
      if (article) {
        article.style.left = `${photo.x}px`;
        article.style.top = `${photo.y}px`;
      }
    });
  });
}

function init() {
  loadState();
  applyConfigText();
  setupFramePicker();
  setupSwatches();
  setupEvents();
  state.photos.forEach((photo) => createPrintElement(photo, false));
}

init();
