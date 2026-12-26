/**
 * CSS Beta — hotbar from Java widgets.png
 * Detect continuous vs separated slots, convert 9→10 for Bloxd, upload, write css/Hotbar.css
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";
  var pendingCss = null;
  var busy = false;

  function $(id) {
    return document.getElementById(id);
  }

  function getWorkerUrl() {
    try {
      var saved = localStorage.getItem("bloxd_css_worker_url");
      if (saved) return String(saved).replace(/\/$/, "");
    } catch (_) {}
    return WORKER_URL.replace(/\/$/, "");
  }

  function pathOf(name) {
    return String(name || "").replace(/\\/g, "/");
  }

  function setStatus(msg) {
    var el = $("css-hotbar-status");
    if (el) el.textContent = msg;
  }

  function showPreview(url, which) {
    var img = $(which === "selected" ? "css-hotbar-selected-preview" : "css-hotbar-preview");
    if (img) {
      img.src = url;
      img.hidden = false;
    }
  }

  function findWidgetsEntry(zip) {
    var names = Object.keys(zip.files || {});
    var ranked = [];
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/widgets\.png$/.test(n)) continue;
      var score = 2;
      if (/textures\/gui\/widgets\.png$/.test(n)) score = 0;
      else if (/\/gui\/widgets\.png$/.test(n)) score = 1;
      ranked.push({ raw: raw, score: score });
    }
    ranked.sort(function (a, b) {
      return a.score - b.score;
    });
    return ranked.length ? ranked[0].raw : null;
  }

  function loadImageFromBlob(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("image decode failed"));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (!b) reject(new Error("canvas toBlob failed"));
        else resolve(b);
      }, "image/png");
    });
  }

  /** Crop with nearest-neighbor, RGBA intact */
  function cropRegion(img, sx, sy, sw, sh) {
    sx = Math.max(0, Math.round(sx));
    sy = Math.max(0, Math.round(sy));
    sw = Math.max(1, Math.round(sw));
    sh = Math.max(1, Math.round(sh));
    if (sx + sw > img.width) sw = img.width - sx;
    if (sy + sh > img.height) sh = img.height - sy;
    sw = Math.max(1, sw);
    sh = Math.max(1, sh);

    var c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    var ctx = c.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return c;
  }

  /**
   * Column alpha check: if entire column is transparent → separated slots
   */
  function detectSeparated(img, scale) {
    var checkX = Math.round(21 * scale);
    var h = Math.round(22 * scale);
    if (checkX < 0 || checkX >= img.width || h < 1) return false;

    var c = document.createElement("canvas");
    c.width = 1;
    c.height = h;
    var ctx = c.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, checkX, 0, 1, h, 0, 0, 1, h);
    var data = ctx.getImageData(0, 0, 1, h).data;

    for (var y = 0; y < h; y++) {
      if (data[y * 4 + 3] > 0) return false; // opaque pixel → continuous
    }
    return true; // all transparent → separated
  }

  function buildContinuousHotbar(img, scale) {
    var leftW = Math.round(101 * scale);
    var midW = Math.round(20 * scale);
    var rightW = Math.round(81 * scale);
    var h = Math.round(22 * scale);
    var totalW = leftW + midW + rightW;

    var out = document.createElement("canvas");
    out.width = totalW;
    out.height = h;
    var ctx = out.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, totalW, h);

    // 1. Left: border + slots 1–5
    ctx.drawImage(img, 0, 0, leftW, h, 0, 0, leftW, h);
    // 2. Duplicate slot 5
    var slot5x = Math.round(81 * scale);
    ctx.drawImage(img, slot5x, 0, midW, h, leftW, 0, midW, h);
    // 3. Right: slots 6–9 + border
    var rightSrcX = Math.round(101 * scale);
    ctx.drawImage(img, rightSrcX, 0, rightW, h, leftW + midW, 0, rightW, h);

    return out;
  }

  async function uploadBlob(blob, filename) {
    var base = getWorkerUrl();
    if (!base) throw new Error("Worker URL missing");
    var fd = new FormData();
    fd.append("file", blob, filename || "hotbar.png");
    var res = await fetch(base + "/", { method: "POST", body: fd });
    var text = await res.text();
    var json;
    try {
      json = JSON.parse(text);
    } catch (_) {
      throw new Error("Worker bad JSON: " + text.slice(0, 80));
    }
    if (!json || !json.ok || !json.url) {
      throw new Error((json && json.error) || "upload failed");
    }
    return json.url;
  }

  function cssContinuous(hotbarUrl, selectedUrl) {
    return [
      ".HotBar .HotBarGameItemsContainer {",
      "    background-image: url('" + hotbarUrl + "') !important;",
      "    display: flex !important;",
      "    width: 42rem !important;",
      "    flex-wrap: wrap !important;",
      "    align-content: center !important;",
      "    align-items: center !important;",
      "    flex-direction: row !important;",
      "    justify-content: space-between !important;",
      "    background-size: 100% 100% !important;",
      "    background-repeat: no-repeat !important;",
      "    gap: 0rem !important;",
      "}",
      "",
      ".HotBarContainer .HotBar .HotBarGameItemsContainer .InvenItem {",
      "    content-visibility: auto;",
      "    align-items: center;",
      "    background-color: #00000006 !important;",
      "    border-color: #00000000 #00000000 !important;",
      "    outline: 0px solid #00000000 !important;",
      "    border-radius: 1rem;",
      "    border-style: solid;",
      "    border-width: .0rem;",
      "    contain: strict;",
      "    display: flex;",
      "    height: 4rem;",
      "    justify-content: center;",
      "    width: 3.8rem;",
      "}",
      "",
      ".HotBar .HotBarItem.ButtonHotBarItem {",
      "    align-items: center;",
      "    display: flex;",
      "    font-size: 2.25rem;",
      "    justify-content: center;",
      "    opacity: 1;",
      "    pointer-events: auto;",
      "    transition: opacity .15s;",
      "    background-color: #00000000 !important;",
      "    border: #00000000 !important;",
      "    outline: 0px solid #00000000 !important;",
      "}",
      "",
      ".HotBarContainer .HotBar .HotBarGameItemsContainer .InvenItem.Selected {",
      "    background-image: url('" + selectedUrl + "') !important;",
      "    background-size: cover !important;",
      "    background-repeat: no-repeat !important;",
      "    transform: scale(1.15) !important;",
      "}",
      "",
    ].join("\n");
  }

  function cssSeparated(slotUrl, selectedUrl) {
    return [
      ".HotBar {",
      "    display: flex !important;",
      "    align-items: center !important;",
      "}",
      "",
      ".InvenItem.Selected {",
      "    background-image: url(" + selectedUrl + ") !important;",
      "    background-repeat: no-repeat !important;",
      "    image-rendering: pixelated !important;",
      "    background-position: center !important;",
      "    background-size: cover !important;",
      "    background-color: #00000000 !important;",
      "    outline: 0px solid #00000000 !important;",
      "    border: 0px solid #00000000 !important;",
      "}",
      "",
      ".HotBarItem { /* Shop/Inventory */",
      "    background-image: url(" + slotUrl + ");",
      "    background-repeat: no-repeat !important;",
      "    background-position: center !important;",
      "    background-color: #00000000 !important;",
      "    border: 0.25rem solid #00000000 !important;",
      "    border-radius: 0 !important;",
      "    background-repeat: no-repeat !important;",
      "    image-rendering: pixelated !important;",
      "    background-size: cover !important;",
      "    outline: 0px solid #000 !important;",
      "    opacity: 0.75 !important;",
      "}",
      "",
      ".InvenItem {",
      "    background-image: url(" + slotUrl + ");",
      "    background-repeat: no-repeat !important;",
      "    background-position: center !important;",
      "    background-color: #00000000 !important;",
      "    border: 0rem solid #00000000 !important;",
      "    border-radius: 0 !important;",
      "    background-repeat: no-repeat !important;",
      "    image-rendering: pixelated !important;",
      "    background-size: cover !important;",
      "    outline: 0px solid #000 !important;",
      "    width: 3.7rem;",
      "    height: 3.7rem;",
      "}",
      "",
      ".HotbarItemNumber {",
      "    font-size: 0rem !important;",
      "    top: 0rem !important;",
      "    width: 0% !important;",
      "    height: 0% !important;",
      "}",
      "",
    ].join("\n");
  }

  async function processWidgets(img) {
    var scale = img.width / 256;
    if (!(scale > 0)) scale = 1;

    var isSeparated = detectSeparated(img, scale);
    setStatus(
      isSeparated
        ? "Detected: separated slots (scale " + scale.toFixed(2) + ")"
        : "Detected: continuous bar (scale " + scale.toFixed(2) + ")"
    );

    // Selected highlight — always
    var selCanvas = cropRegion(
      img,
      0,
      Math.round(22 * scale),
      Math.round(24 * scale),
      Math.round(24 * scale)
    );
    var selBlob = await canvasToBlob(selCanvas);
    setStatus("Uploading selected highlight…");
    var selectedUrl = await uploadBlob(selBlob, "hotbar_selected.png");
    showPreview(selectedUrl, "selected");

    if (isSeparated) {
      var slotCanvas = cropRegion(
        img,
        0,
        0,
        Math.round(22 * scale),
        Math.round(22 * scale)
      );
      var slotBlob = await canvasToBlob(slotCanvas);
      setStatus("Uploading slot texture…");
      var slotUrl = await uploadBlob(slotBlob, "hotbar_slot.png");
      showPreview(slotUrl, "main");
      pendingCss = cssSeparated(slotUrl, selectedUrl);
      setStatus("Hotbar ready (separated slots): " + slotUrl);
    } else {
      var barCanvas = buildContinuousHotbar(img, scale);
      var barBlob = await canvasToBlob(barCanvas);
      setStatus("Uploading 10-slot hotbar…");
      var hotbarUrl = await uploadBlob(barBlob, "hotbar.png");
      showPreview(hotbarUrl, "main");
      pendingCss = cssContinuous(hotbarUrl, selectedUrl);
      setStatus("Hotbar ready (continuous 10 slots): " + hotbarUrl);
    }
  }

  async function processZip(zip, label) {
    if (busy) return;
    busy = true;
    pendingCss = null;
    setStatus("Looking for widgets.png in " + (label || "pack") + "…");
    try {
      var entry = findWidgetsEntry(zip);
      if (!entry) {
        setStatus("No widgets.png — convert still works.");
        busy = false;
        return;
      }
      setStatus("Found " + entry + " — analyzing…");
      var blob = await zip.files[entry].async("blob");
      blob = new Blob([blob], { type: "image/png" });
      var img = await loadImageFromBlob(blob);
      await processWidgets(img);
    } catch (e) {
      setStatus(
        "Hotbar skipped: " +
          (e && e.message ? e.message : e) +
          " — convert still works."
      );
      pendingCss = null;
    }
    busy = false;
  }

  function installHooks() {
    if (!window.JSZip) return;

    // Shared CSS registry so crosshair + hotbar both inject safely
    window.__bloxdCssFiles = window.__bloxdCssFiles || {};

    if (JSZip.prototype && !JSZip.prototype.__bloxdCssGenHooked) {
      var origGen = JSZip.prototype.generateAsync;
      if (typeof origGen === "function") {
        JSZip.prototype.generateAsync = function (options) {
          try {
            var files = window.__bloxdCssFiles || {};
            var keys = Object.keys(files);
            for (var i = 0; i < keys.length; i++) {
              if (files[keys[i]]) this.file(keys[i], files[keys[i]]);
            }
          } catch (_) {}
          return origGen.apply(this, arguments);
        };
        JSZip.prototype.__bloxdCssGenHooked = true;
      }
    }

    // Sync pending into registry before each generate
    if (JSZip.prototype && !JSZip.prototype.__hotbarGenSync) {
      var prev = JSZip.prototype.generateAsync;
      JSZip.prototype.generateAsync = function (options) {
        try {
          if (pendingCss) {
            window.__bloxdCssFiles = window.__bloxdCssFiles || {};
            window.__bloxdCssFiles["css/Hotbar.css"] = pendingCss;
          }
        } catch (_) {}
        return prev.apply(this, arguments);
      };
      JSZip.prototype.__hotbarGenSync = true;
    }

    if (!JSZip.__hotbarLoadHooked) {
      var origLoad = JSZip.loadAsync.bind(JSZip);
      JSZip.loadAsync = function (data, options) {
        var p = origLoad(data, options);
        try {
          var isBlob =
            (typeof Blob !== "undefined" && data instanceof Blob) ||
            (typeof File !== "undefined" && data instanceof File);
          if (isBlob) {
            var label =
              (data && data.name) ||
              (data && data.size ? "pack-" + data.size : "pack");
            p.then(function (zip) {
              processZip(zip, label);
            }).catch(function () {});
          }
        } catch (_) {}
        return p;
      };
      JSZip.__hotbarLoadHooked = true;
    }
  }

  function init() {
    try {
      if (!localStorage.getItem("bloxd_css_worker_url")) {
        localStorage.setItem("bloxd_css_worker_url", WORKER_URL);
      }
    } catch (_) {}

    installHooks();
    setTimeout(installHooks, 0);
    setTimeout(installHooks, 300);
    setTimeout(installHooks, 1000);

    var drop = $("dropzone");
    if (drop) {
      drop.addEventListener(
        "drop",
        function (e) {
          try {
            var f =
              e.dataTransfer &&
              e.dataTransfer.files &&
              e.dataTransfer.files[0];
            if (f && typeof JSZip !== "undefined") {
              setStatus("Loading pack for hotbar…");
              JSZip.loadAsync(f).then(function (zip) {
                processZip(zip, f.name);
              });
            }
          } catch (_) {}
        },
        true
      );
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
