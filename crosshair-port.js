/**
 * CSS Beta — crosshair from Java pack.
 * Crop icons.png top-left 16×16 (scaled), strip ONLY black/near-black background.
 * Keep every ink pixel (white, gray, colored) with original RGB+alpha — no clipping.
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var pendingCss = null;
  var pendingUrl = null;
  var busy = false;

  // Pixels darker than this (and near-neutral) become transparent background
  var BLACK_MAX = 48;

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
   * Strip only black / near-black background.
   * Keep ALL ink pixels (white, gray, colored) with original RGB + alpha.
   * This avoids "missing pieces" caused by a high white-only threshold.
   */
  function stripBlackBackground(imageData) {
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

      // Near-black, low chroma → background → transparent
      // (do NOT remove gray ink of the crosshair arms)
      if (lum <= BLACK_MAX && chroma < 25) {
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = 0;
        continue;
      }

      // Keep original pixel (no force-white, no clipping)
      kept++;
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

  /**
   * Top-left 16×16 UV cell of icons.png, scaled, nearest-neighbor.
   * Uses floor for scale so we never clip a half-pixel row of the crosshair.
   */
  async function cropCrosshairFromIcons(blob) {
    var img = await loadImageFromBlob(blob);
    var scale = img.width / 256;
    if (!(scale > 0)) scale = 1;

    // Prefer exact integer scale sizes (16, 32, 64…) when pack is clean 2^n
    var size = Math.round(16 * scale);
    if (size < 1) size = 1;
    // Never exceed atlas bounds
    size = Math.min(size, img.width, img.height);

    var out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    var ctx = out.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    // Source: exact top-left cell — full size×size, no inset
    ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);

    var id = ctx.getImageData(0, 0, size, size);
    var kept = stripBlackBackground(id);
    ctx.putImageData(id, 0, 0);

    setStatus(
      "icons.png (0,0) " + size + "×" + size + " · " + kept + " ink px"
    );

    return canvasToPngBlob(out);
  }

  /** Same black-strip for a standalone crosshair.png */
  async function stripBlackFromBlob(blob) {
    var img = await loadImageFromBlob(blob);
    var out = document.createElement("canvas");
    out.width = img.width;
    out.height = img.height;
    var ctx = out.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, out.width, out.height);
    ctx.drawImage(img, 0, 0);
    var id = ctx.getImageData(0, 0, out.width, out.height);
    stripBlackBackground(id);
    ctx.putImageData(id, 0, 0);
    return canvasToPngBlob(out);
  }

  async function uploadBlob(blob, filename) {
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
    return json.url;
  }

  function buildCrosshairCss(imageUrl) {
    return [
      ".Crosshair {",
      "    align-items: center !important;",
      '    background-image: url("' + imageUrl + '") !important;',
      "    font-size: 2rem !important;",
      "    width: 2rem !important;",
      "    height: 2rem !important;",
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
    if (busy) return;
    busy = true;
    pendingCss = null;
    pendingUrl = null;
    setStatus("Looking for crosshair in " + (label || "pack") + "…");
    try {
      var entryName = findCrosshairEntry(zip);
      var blob = null;

      if (entryName) {
        setStatus("Found " + entryName + " — stripping black bg…");
        blob = await zip.files[entryName].async("blob");
        blob = new Blob([blob], { type: "image/png" });
        blob = await stripBlackFromBlob(blob);
      } else {
        var iconsName = findIconsEntry(zip);
        if (iconsName) {
          setStatus("Cropping top-left of " + iconsName + "…");
          var iconsBlob = await zip.files[iconsName].async("blob");
          iconsBlob = new Blob([iconsBlob], { type: "image/png" });
          blob = await cropCrosshairFromIcons(iconsBlob);
        }
      }

      if (!blob) {
        setStatus("No crosshair.png or icons.png — convert still works.");
        busy = false;
        return;
      }

      setStatus("Uploading crosshair…");
      var url = await uploadBlob(blob, "crosshair.png");
      pendingUrl = url;
      pendingCss = buildCrosshairCss(url);
      window.__bloxdCssFiles = window.__bloxdCssFiles || {};
      window.__bloxdCssFiles["css/Crosshair.css"] = pendingCss;
      setStatus("Crosshair ready: " + url);
      showPreview(url);
    } catch (e) {
      setStatus(
        "Crosshair skipped: " +
          (e && e.message ? e.message : e) +
          " — convert still works."
      );
    }
    busy = false;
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
