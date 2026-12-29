/**
 * CSS Beta — hotbar from Java widgets.png
 * Detect continuous vs separated, 9→10 slots, upload, write css/Hotbar.css
 *
 * Reliability fixes:
 * - Write to __bloxdCssFiles as soon as CSS is ready (not only on generate)
 * - Generation token so overlapping loads don't drop work
 * - Broader widgets.png path matching
 * - File-input change + drop both trigger processing
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";
  var pendingCss = null;
  var runId = 0;
  var processing = false;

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

  function commitCss(css) {
    pendingCss = css;
    window.__bloxdCssFiles = window.__bloxdCssFiles || {};
    if (css) {
      window.__bloxdCssFiles["css/Hotbar.css"] = css;
    } else {
      delete window.__bloxdCssFiles["css/Hotbar.css"];
    }
  }

  function findWidgetsEntry(zip) {
    var names = Object.keys(zip.files || {});
    var ranked = [];
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      // accept widgets.png anywhere; prefer vanilla gui path
      if (!/(^|\/)widgets\.png$/.test(n)) continue;
      // skip obvious non-gui copies
      if (/\/fonts\//.test(n)) continue;
      var score = 5;
      if (/textures\/gui\/widgets\.png$/.test(n)) score = 0;
      else if (/\/gui\/widgets\.png$/.test(n)) score = 1;
      else if (/textures\/gui\//.test(n)) score = 2;
      else if (/\/gui\//.test(n)) score = 3;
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
      if (data[y * 4 + 3] > 0) return false;
    }
    return true;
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

    ctx.drawImage(img, 0, 0, leftW, h, 0, 0, leftW, h);
    var slot5x = Math.round(81 * scale);
    ctx.drawImage(img, slot5x, 0, midW, h, leftW, 0, midW, h);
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
      ".HotBarItem {",
      "    background-image: url(" + slotUrl + ");",
      "    background-repeat: no-repeat !important;",
      "    background-position: center !important;",
      "    background-color: #00000000 !important;",
      "    border: 0.25rem solid #00000000 !important;",
      "    border-radius: 0 !important;",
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

  async function processWidgets(img, myRun) {
    var scale = img.width / 256;
    if (!(scale > 0)) scale = 1;

    var isSeparated = detectSeparated(img, scale);
    setStatus(
      isSeparated
        ? "Detected: separated slots (scale " + scale.toFixed(2) + ")"
        : "Detected: continuous bar (scale " + scale.toFixed(2) + ")"
    );

    var selCanvas = cropRegion(
      img,
      0,
      Math.round(22 * scale),
      Math.round(24 * scale),
      Math.round(24 * scale)
    );
    var selBlob = await canvasToBlob(selCanvas);
    if (myRun !== runId) return;
    setStatus("Uploading selected highlight…");
    var selectedUrl = await uploadBlob(selBlob, "hotbar_selected.png");
    if (myRun !== runId) return;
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
      if (myRun !== runId) return;
      setStatus("Uploading slot texture…");
      var slotUrl = await uploadBlob(slotBlob, "hotbar_slot.png");
      if (myRun !== runId) return;
      showPreview(slotUrl, "main");
      commitCss(cssSeparated(slotUrl, selectedUrl));
      setStatus("Hotbar ready (separated) — css/Hotbar.css OK · " + slotUrl);
    } else {
      var barCanvas = buildContinuousHotbar(img, scale);
      var barBlob = await canvasToBlob(barCanvas);
      if (myRun !== runId) return;
      setStatus("Uploading 10-slot hotbar…");
      var hotbarUrl = await uploadBlob(barBlob, "hotbar.png");
      if (myRun !== runId) return;
      showPreview(hotbarUrl, "main");
      commitCss(cssContinuous(hotbarUrl, selectedUrl));
      setStatus("Hotbar ready (continuous) — css/Hotbar.css OK · " + hotbarUrl);
    }
  }

  async function processZip(zip, label) {
    var myRun = ++runId;
    processing = true;
    commitCss(null);
    setStatus("Looking for widgets.png in " + (label || "pack") + "…");
    try {
      var entry = findWidgetsEntry(zip);
      if (!entry) {
        setStatus("No widgets.png found — Hotbar.css will not be added.");
        processing = false;
        return;
      }
      setStatus("Found " + entry + " — analyzing…");
      var blob = await zip.files[entry].async("blob");
      if (myRun !== runId) return;
      blob = new Blob([blob], { type: "image/png" });
      var img = await loadImageFromBlob(blob);
      if (myRun !== runId) return;
      await processWidgets(img, myRun);
    } catch (e) {
      if (myRun === runId) {
        commitCss(null);
        setStatus(
          "Hotbar skipped: " +
            (e && e.message ? e.message : e) +
            " — convert still works, but no Hotbar.css."
        );
      }
    }
    if (myRun === runId) processing = false;
  }

  function installHooks() {
    if (!window.JSZip) return;

    window.__bloxdCssFiles = window.__bloxdCssFiles || {};

    if (JSZip.prototype && !JSZip.prototype.__bloxdCssGenHooked) {
      var origGen = JSZip.prototype.generateAsync;
      if (typeof origGen === "function") {
        JSZip.prototype.generateAsync = function (options) {
          try {
            // always re-sync from pendingCss if present
            if (pendingCss) {
              window.__bloxdCssFiles = window.__bloxdCssFiles || {};
              window.__bloxdCssFiles["css/Hotbar.css"] = pendingCss;
            }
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

    // Ensure Hotbar is re-committed even if another script wrapped generate first
    if (JSZip.prototype && !JSZip.prototype.__hotbarGenSync) {
      var prev = JSZip.prototype.generateAsync;
      JSZip.prototype.generateAsync = function (options) {
        try {
          if (pendingCss) {
            window.__bloxdCssFiles = window.__bloxdCssFiles || {};
            window.__bloxdCssFiles["css/Hotbar.css"] = pendingCss;
          }
          if (processing && !pendingCss) {
            console.warn(
              "[hotbar-port] Convert while hotbar still processing — Hotbar.css may be missing. Wait until status says ready."
            );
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

  function bindFileInput() {
    var input = $("pack-file");
    if (!input || input.__hotbarBound) return;
    input.__hotbarBound = true;
    input.addEventListener("change", function () {
      try {
        var f = input.files && input.files[0];
        if (f && typeof JSZip !== "undefined") {
          setStatus("Loading pack for hotbar…");
          JSZip.loadAsync(f).then(function (zip) {
            processZip(zip, f.name);
          });
        }
      } catch (_) {}
    });
  }

  function init() {
    try {
      if (!localStorage.getItem("bloxd_css_worker_url")) {
        localStorage.setItem("bloxd_css_worker_url", WORKER_URL);
      }
    } catch (_) {}

    installHooks();
    bindFileInput();
    setTimeout(installHooks, 0);
    setTimeout(bindFileInput, 0);
    setTimeout(installHooks, 300);
    setTimeout(bindFileInput, 300);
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
