/**
 * CSS Beta — crosshair from Java pack.
 *
 * Minecraft Java mapping for icons.png (InGameHud / Gui):
 *   atlas base = 256×256
 *   crosshair UV = (0, 0) size 16×16
 *   HD packs: scale = width/256, cell = 16*scale
 *
 * After crop we keep only near-white pixels (vanilla crosshair is white),
 * so colored “slot” blocks in the same cell are dropped.
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var pendingCss = null;
  var pendingUrl = null;
  var lastKey = "";
  var busy = false;

  // Same thresholds as typical “white” crosshair in resource packs
  var WHITE_MIN = 200; // R,G,B each must be >= this
  var WHITE_ALPHA = 30;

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
    var best = null;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/icons\.png$/.test(n)) continue;
      if (/gui/.test(n) || /textures/.test(n)) return raw;
      if (!best) best = raw;
    }
    return best;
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

  function isWhitePixel(r, g, b, a) {
    if (a < WHITE_ALPHA) return false;
    return r >= WHITE_MIN && g >= WHITE_MIN && b >= WHITE_MIN;
  }

  /** Keep only white pixels; everything else becomes transparent */
  function filterWhiteOnly(imageData) {
    var d = imageData.data;
    var kept = 0;
    for (var i = 0; i < d.length; i += 4) {
      if (isWhitePixel(d[i], d[i + 1], d[i + 2], d[i + 3])) {
        kept++;
        // force pure white for clean crosshair
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else {
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = 0;
      }
    }
    return kept;
  }

  /**
   * MC Java: crosshair = icons.png region (0,0)–(16,16) in 256-space.
   * Then keep only white pixels (as user requested).
   * If (0,0) has no white, scan top of atlas for a white sparse cell.
   */
  async function cropCrosshairFromIcons(blob) {
    var img = await loadImageFromBlob(blob);
    var scale = img.width / 256;
    if (!(scale > 0)) scale = 1;
    var size = Math.max(1, Math.round(16 * scale));
    size = Math.min(size, img.width, img.height);

    var full = document.createElement("canvas");
    full.width = img.width;
    full.height = img.height;
    var fctx = full.getContext("2d");
    fctx.imageSmoothingEnabled = false;
    fctx.drawImage(img, 0, 0);

    function extractWhiteCell(sx, sy) {
      var out = document.createElement("canvas");
      out.width = size;
      out.height = size;
      var octx = out.getContext("2d");
      octx.imageSmoothingEnabled = false;
      octx.clearRect(0, 0, size, size);
      octx.drawImage(img, sx, sy, size, size, 0, 0, size, size);
      var id = octx.getImageData(0, 0, size, size);
      var kept = filterWhiteOnly(id);
      octx.putImageData(id, 0, 0);
      return { canvas: out, kept: kept, x: sx, y: sy };
    }

    // 1) Vanilla UV (0,0)
    var primary = extractWhiteCell(0, 0);
    var chosen = primary;
    var reason = "MC Java UV (0,0)";

    // 2) If no white at (0,0), find another white sparse cell in top-left area
    if (primary.kept < 3) {
      var best = null;
      var maxY = Math.min(img.height, Math.round(64 * scale));
      var maxX = Math.min(img.width, Math.round(64 * scale));
      for (var y = 0; y + size <= maxY; y += size) {
        for (var x = 0; x + size <= maxX; x += size) {
          if (x === 0 && y === 0) continue;
          var cell = extractWhiteCell(x, y);
          if (cell.kept < 3) continue;
          // prefer modest count (cross, not a filled square of white)
          var fill = cell.kept / (size * size);
          if (fill > 0.5) continue;
          var sc = cell.kept;
          if (fill < 0.25) sc += 20;
          if (!best || sc > best.sc) best = { sc: sc, cell: cell };
        }
      }
      if (best) {
        chosen = best.cell;
        reason = "white cell (" + chosen.x + "," + chosen.y + ")";
      }
    }

    if (chosen.kept < 3) {
      throw new Error("No white crosshair pixels in icons.png (MC UV 0,0)");
    }

    setStatus(
      "icons.png " + reason + " · " + chosen.kept + " white px · size " + size
    );

    return new Promise(function (resolve, reject) {
      chosen.canvas.toBlob(function (b) {
        if (!b) reject(new Error("canvas toBlob failed"));
        else resolve(b);
      }, "image/png");
    });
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
      "/* Auto-ported crosshair — MC Java icons.png UV (0,0) white only */",
      ".CrossHair, .crosshair, .Crosshair, #crosshair, .hud-crosshair {",
      '  background-image: url("' + imageUrl + '") !important;',
      "  background-size: contain !important;",
      "  background-repeat: no-repeat !important;",
      "  background-position: center !important;",
      "  image-rendering: pixelated !important;",
      "}",
      "",
    ].join("\n");
  }

  async function processZip(zip, label) {
    var key = label || "zip";
    if (busy) return;
    busy = true;
    pendingCss = null;
    pendingUrl = null;
    setStatus("Looking for crosshair in " + key + "…");
    try {
      var entryName = findCrosshairEntry(zip);
      var blob = null;

      if (entryName) {
        setStatus("Found " + entryName + " — uploading…");
        blob = await zip.files[entryName].async("blob");
        blob = new Blob([blob], { type: "image/png" });
      } else {
        var iconsName = findIconsEntry(zip);
        if (iconsName) {
          setStatus("MC Java map: crop icons.png (0,0), white pixels only…");
          var iconsBlob = await zip.files[iconsName].async("blob");
          iconsBlob = new Blob([iconsBlob], { type: "image/png" });
          blob = await cropCrosshairFromIcons(iconsBlob);
        }
      }

      if (!blob) {
        setStatus("No crosshair.png or icons.png — convert still works.");
        lastKey = key;
        busy = false;
        return;
      }

      setStatus("Uploading crosshair…");
      var url = await uploadBlob(blob, "crosshair.png");
      pendingUrl = url;
      pendingCss = buildCrosshairCss(url);
      lastKey = key;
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

    if (JSZip.prototype && !JSZip.prototype.__crosshairGenHooked) {
      var origGen = JSZip.prototype.generateAsync;
      if (typeof origGen === "function") {
        JSZip.prototype.generateAsync = function (options) {
          try {
            if (pendingCss) {
              this.file("css/Crosshair.css", pendingCss);
              this.file("Crosshair.css", pendingCss);
            }
          } catch (_) {}
          return origGen.apply(this, arguments);
        };
        JSZip.prototype.__crosshairGenHooked = true;
      }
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
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
