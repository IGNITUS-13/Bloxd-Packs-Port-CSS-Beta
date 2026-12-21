/**
 * CSS Beta — crosshair from Java pack.
 *
 * Minecraft Java icons.png UV: (0,0) size 16 on 256-base atlas.
 * If that cell is a solid block (some packs put UI color there),
 * scan the top of the atlas for a sparse cross-like cell (typical white +).
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var pendingCss = null;
  var pendingUrl = null;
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
      // Prefer classic GUI path
      var score = 0;
      if (/textures\/gui\/icons\.png$/.test(n)) score = 0;
      else if (/\/gui\/icons\.png$/.test(n)) score = 1;
      else score = 2;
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

  function analyze(data, size) {
    var opaque = 0;
    var sumR = 0,
      sumG = 0,
      sumB = 0;
    var white = 0;
    var colHit = new Array(size);
    var rowHit = new Array(size);
    for (var i = 0; i < size; i++) {
      colHit[i] = 0;
      rowHit[i] = 0;
    }
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var idx = (y * size + x) * 4;
        var a = data[idx + 3];
        if (a < 30) continue;
        opaque++;
        var r = data[idx],
          g = data[idx + 1],
          b = data[idx + 2];
        sumR += r;
        sumG += g;
        sumB += b;
        colHit[x]++;
        rowHit[y]++;
        if (r > 200 && g > 200 && b > 200) white++;
      }
    }
    var fill = opaque / (size * size);
    var avgR = opaque ? sumR / opaque : 0;
    var avgG = opaque ? sumG / opaque : 0;
    var avgB = opaque ? sumB / opaque : 0;
    // solid = mostly filled with similar color (slot / bar chunk)
    var solid = fill > 0.45;
    // ping bars: several strong vertical columns, often green
    var strongCols = 0;
    for (var c = 0; c < size; c++) if (colHit[c] >= size * 0.4) strongCols++;
    var bars = strongCols >= 3 && fill > 0.08 && fill < 0.5;
    var green = avgG > avgR + 25 && avgG > avgB + 15 && avgG > 100;
    return {
      opaque: opaque,
      fill: fill,
      white: white,
      solid: solid,
      bars: bars,
      green: green,
      avgR: avgR,
      avgG: avgG,
      avgB: avgB,
    };
  }

  function scoreAsCrosshair(a) {
    if (a.opaque < 3) return -100;
    if (a.solid) return -50;
    if (a.bars) return -40;
    if (a.green) return -30;
    var sc = 0;
    // sparse like a + shape
    if (a.fill >= 0.03 && a.fill <= 0.25) sc += 5;
    else if (a.fill <= 0.4) sc += 2;
    // white crosshair (vanilla + most packs)
    if (a.white >= 5) sc += 4;
    if (a.white > a.opaque * 0.5) sc += 3;
    return sc;
  }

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

    function sample(x, y) {
      return analyze(fctx.getImageData(x, y, size, size).data, size);
    }

    // 1) Vanilla MC Java UV (0,0)
    var a0 = sample(0, 0);
    var bestX = 0;
    var bestY = 0;
    var bestScore = scoreAsCrosshair(a0);
    var reason = "MC UV (0,0)";

    // 2) If (0,0) looks like a solid slot / not a cross, search top-left
    if (bestScore < 3) {
      var maxY = Math.min(img.height, Math.round(80 * scale));
      var maxX = Math.min(img.width, Math.round(128 * scale));
      for (var y = 0; y + size <= maxY; y += size) {
        for (var x = 0; x + size <= maxX; x += size) {
          var a = sample(x, y);
          var sc = scoreAsCrosshair(a);
          // tiny bonus for being close to origin (vanilla bias)
          if (x === 0 && y === 0) sc += 0.5;
          if (sc > bestScore) {
            bestScore = sc;
            bestX = x;
            bestY = y;
            reason = "cell (" + x + "," + y + ") score " + sc;
          }
        }
      }
    }

    if (bestScore < 0) {
      // still export vanilla cell so convert is not empty
      bestX = 0;
      bestY = 0;
      reason = "fallback (0,0) weak score";
    }

    var out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    var octx = out.getContext("2d");
    octx.imageSmoothingEnabled = false;
    octx.clearRect(0, 0, size, size);
    octx.drawImage(img, bestX, bestY, size, size, 0, 0, size, size);

    setStatus(
      "icons.png " +
        reason +
        " · size " +
        size +
        " · fill " +
        sample(bestX, bestY).fill.toFixed(2)
    );

    return new Promise(function (resolve, reject) {
      out.toBlob(function (b) {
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
      "/* Crosshair from icons.png (MC Java atlas cell) */",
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
    if (busy) return;
    busy = true;
    pendingCss = null;
    pendingUrl = null;
    setStatus("Looking for crosshair in " + (label || "pack") + "…");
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
          setStatus("Reading " + iconsName + "…");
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
