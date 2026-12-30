/**
 * CSS Beta — crosshair from Java pack.
 *
 * Reliability fixes for “sometimes bugged” crosshairs:
 * 1. Prefer icons.png top-left UV cell (standard MC layout) over random *crosshair*.png
 * 2. Adaptive black-strip: if too few pixels survive, retry softer / no strip
 * 3. Reject empty uploads (would look like a broken crosshair in-game)
 * 4. runId so overlapping pack loads don’t clobber each other
 * 5. Exact integer scale when atlas is 128/256/512/1024…
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var pendingCss = null;
  var pendingUrl = null;
  var runId = 0;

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
    var el = $("css-crosshair-status");
    if (el) el.textContent = msg;
  }

  function showPreview(url) {
    var preview = $("css-crosshair-preview");
    if (preview) {
      preview.src = url;
      preview.hidden = false;
    }
    var linkEl = $("css-crosshair-link");
    if (linkEl) {
      linkEl.href = url;
      linkEl.textContent = url;
      linkEl.hidden = false;
    }
  }

  function findCrosshairEntry(zip) {
    var names = Object.keys(zip.files || {});
    var candidates = [];
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/\.png$/i.test(n)) continue;
      if (n.indexOf("crosshair") === -1) continue;
      if (/attack_indicator|attack-indicator/.test(n)) continue;
      // skip huge atlases misnamed
      candidates.push(raw);
    }
    candidates.sort(function (a, b) {
      var na = pathOf(a).toLowerCase();
      var nb = pathOf(b).toLowerCase();
      function score(n) {
        if (/sprites\/hud\/crosshair\.png$/.test(n)) return 0;
        if (/\/hud\/crosshair\.png$/.test(n)) return 1;
        if (/\/crosshair\.png$/.test(n)) return 2;
        return 3;
      }
      return score(na) - score(nb);
    });
    return candidates.length ? candidates[0] : null;
  }

  function findIconsEntry(zip) {
    var names = Object.keys(zip.files || {});
    var ranked = [];
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/icons\.png$/.test(n)) continue;
      var score = 2;
      if (/textures\/gui\/icons\.png$/.test(n)) score = 0;
      else if (/\/gui\/icons\.png$/.test(n)) score = 1;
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

  /**
   * Strip near-black background. blackMax controls aggressiveness.
   * Returns count of kept (ink) pixels.
   */
  function stripBlackBackground(imageData, blackMax) {
    if (blackMax == null) blackMax = 40;
    var d = imageData.data;
    var kept = 0;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i],
        g = d[i + 1],
        b = d[i + 2],
        a = d[i + 3];

      if (a < 8) {
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
        continue;
      }

      var lum = (r + g + b) / 3;
      var maxc = Math.max(r, g, b);
      var minc = Math.min(r, g, b);
      var chroma = maxc - minc;

      // Only remove dark + near-neutral pixels (true background)
      if (lum <= blackMax && chroma < 20) {
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = 0;
        continue;
      }

      kept++;
    }
    return kept;
  }

  /** Only clear fully-transparent-ish; keep all opaque pixels as-is */
  function clearOnlyEmpty(imageData) {
    var d = imageData.data;
    var kept = 0;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) {
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
      } else {
        kept++;
      }
    }
    return kept;
  }

  function canvasToPngBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (!b) reject(new Error("canvas toBlob failed"));
        else resolve(b);
      }, "image/png");
    });
  }

  function cloneImageData(src) {
    var c = document.createElement("canvas");
    c.width = src.width;
    c.height = src.height;
    var ctx = c.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.putImageData(src, 0, 0);
    return ctx.getImageData(0, 0, src.width, src.height);
  }

  /**
   * Apply strip with fallbacks so we never upload an empty/broken crosshair.
   */
  function applyStripWithFallback(ctx, w, h) {
    var original = ctx.getImageData(0, 0, w, h);

    // Try normal strip
    var id = cloneImageData(original);
    var kept = stripBlackBackground(id, 40);
    if (kept >= 4) {
      ctx.putImageData(id, 0, 0);
      return kept;
    }

    // Softer strip (only very dark)
    id = cloneImageData(original);
    kept = stripBlackBackground(id, 20);
    if (kept >= 4) {
      ctx.putImageData(id, 0, 0);
      return kept;
    }

    // Keep everything opaque — better a black bg than a missing crosshair
    id = cloneImageData(original);
    kept = clearOnlyEmpty(id);
    ctx.putImageData(id, 0, 0);
    return kept;
  }

  /**
   * Atlas scale: classic icons.png is 256×256 base UV.
   * Also handles 128, 512, 1024 cleanly.
   */
  function atlasCellSize(imgWidth) {
    if (!(imgWidth > 0)) return 16;
    // Prefer exact division when possible
    var scale = imgWidth / 256;
    var size = Math.round(16 * scale);
    if (size < 1) size = 1;
    // Snap tiny float error: if width is multiple of 16, use width/16 * 1 cell
    if (imgWidth % 16 === 0) {
      var cells = imgWidth / 16;
      // icons atlas is 16 cells wide at 1x (256/16)
      if (cells >= 8) {
        size = imgWidth / 16; // one cell
      }
    }
    return Math.max(1, Math.round(size));
  }

  async function cropCrosshairFromIcons(blob) {
    var img = await loadImageFromBlob(blob);
    var size = atlasCellSize(img.width);
    size = Math.min(size, img.width, img.height);

    var out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    var ctx = out.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);

    var kept = applyStripWithFallback(ctx, size, size);
    setStatus("icons.png (0,0) " + size + "×" + size + " · " + kept + " ink px");

    if (kept < 1) {
      throw new Error("crosshair crop empty after strip");
    }
    return canvasToPngBlob(out);
  }

  async function stripBlackFromBlob(blob) {
    var img = await loadImageFromBlob(blob);
    var w = img.width;
    var h = img.height;

    // Standalone crosshair should be small; if huge, take top-left cell-like region
    var maxSide = Math.max(w, h);
    var outW = w;
    var outH = h;
    var sx = 0,
      sy = 0,
      sw = w,
      sh = h;
    if (maxSide > 128) {
      // likely mis-detected atlas — use top-left 16 scaled
      var cell = atlasCellSize(w);
      outW = outH = Math.min(cell, w, h);
      sw = sh = outW;
    }

    var out = document.createElement("canvas");
    out.width = outW;
    out.height = outH;
    var ctx = out.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, outW, outH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    var kept = applyStripWithFallback(ctx, outW, outH);
    if (kept < 1) {
      throw new Error("standalone crosshair empty after strip");
    }
    return canvasToPngBlob(out);
  }

  async function uploadBlob(blob, filename) {
    if (!blob || blob.size < 32) {
      throw new Error("crosshair blob too small / empty");
    }
    var base = getWorkerUrl();
    if (!base) throw new Error("Worker URL missing");
    var fd = new FormData();
    fd.append("file", blob, filename || "crosshair.png");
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
    // Prefer direct image URL (not viewer page)
    var url = json.url;
    if (json.display_url) url = json.display_url;
    if (json.image && json.image.url) url = json.image.url;
    return url;
  }

  function buildCrosshairCss(imageUrl) {
    return [
      ".Crosshair {",
      "    align-items: center !important;",
      '    background-image: url("' + imageUrl + '") !important;',
      "    font-size: 4rem !important;",
      "    width: 4rem !important;",
      "    height: 4rem !important;",
      "    background-size: contain !important;",
      "    background-position: center !important;",
      "    background-repeat: no-repeat !important;",
      "    image-rendering: pixelated !important;",
      "    color: #00000000 !important;",
      "    text-shadow: none !important;",
      "    translate: -50% -40% !important;",
      "}",
      "",
    ].join("\n");
  }

  async function processZip(zip, label) {
    var myRun = ++runId;
    pendingCss = null;
    pendingUrl = null;
    setStatus("Looking for crosshair in " + (label || "pack") + "…");
    try {
      // Prefer icons.png UV (reliable). Standalone crosshair.png only as fallback.
      var iconsName = findIconsEntry(zip);
      var entryName = findCrosshairEntry(zip);
      var blob = null;

      if (iconsName) {
        setStatus("Cropping top-left of " + iconsName + "…");
        var iconsBlob = await zip.files[iconsName].async("blob");
        if (myRun !== runId) return;
        iconsBlob = new Blob([iconsBlob], { type: "image/png" });
        blob = await cropCrosshairFromIcons(iconsBlob);
      } else if (entryName) {
        setStatus("Found " + entryName + " — stripping black bg…");
        blob = await zip.files[entryName].async("blob");
        if (myRun !== runId) return;
        blob = new Blob([blob], { type: "image/png" });
        blob = await stripBlackFromBlob(blob);
      }

      if (myRun !== runId) return;

      if (!blob) {
        setStatus("No crosshair.png or icons.png — convert still works.");
        return;
      }

      setStatus("Uploading crosshair…");
      var url = await uploadBlob(blob, "crosshair.png");
      if (myRun !== runId) return;

      pendingUrl = url;
      pendingCss = buildCrosshairCss(url);
      window.__bloxdCssFiles = window.__bloxdCssFiles || {};
      window.__bloxdCssFiles["css/Crosshair.css"] = pendingCss;
      setStatus("Crosshair ready: " + url);
      showPreview(url);
    } catch (e) {
      if (myRun === runId) {
        pendingCss = null;
        setStatus(
          "Crosshair skipped: " +
            (e && e.message ? e.message : e) +
            " — convert still works."
        );
      }
    }
  }

  function installZipHook() {
    if (!window.JSZip) return;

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

    if (JSZip.prototype && !JSZip.prototype.__crosshairGenSync) {
      var prev = JSZip.prototype.generateAsync;
      JSZip.prototype.generateAsync = function (options) {
        try {
          if (pendingCss) {
            window.__bloxdCssFiles = window.__bloxdCssFiles || {};
            window.__bloxdCssFiles["css/Crosshair.css"] = pendingCss;
          }
        } catch (_) {}
        return prev.apply(this, arguments);
      };
      JSZip.prototype.__crosshairGenSync = true;
    }

    if (!JSZip.__crosshairLoadHooked) {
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
      JSZip.__crosshairLoadHooked = true;
    }
  }

  function init() {
    try {
      if (!localStorage.getItem("bloxd_css_worker_url")) {
        localStorage.setItem("bloxd_css_worker_url", WORKER_URL);
      }
    } catch (_) {}

    installZipHook();
    setTimeout(installZipHook, 0);
    setTimeout(installZipHook, 300);
    setTimeout(installZipHook, 1000);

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
              setStatus("Loading pack for crosshair…");
              JSZip.loadAsync(f).then(function (zip) {
                processZip(zip, f.name);
              });
            }
          } catch (_) {}
        },
        true
      );
    }

    var input = $("pack-file");
    if (input && !input.__crosshairBound) {
      input.__crosshairBound = true;
      input.addEventListener("change", function () {
        try {
          var f = input.files && input.files[0];
          if (f && typeof JSZip !== "undefined") {
            setStatus("Loading pack for crosshair…");
            JSZip.loadAsync(f).then(function (zip) {
              processZip(zip, f.name);
            });
          }
        } catch (_) {}
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
