/**
 * CSS Beta — crosshair from Java pack.
 * Vanilla icons.png: crosshair is ALWAYS the top-left cell (0,0) scaled 16/256.
 * Only search other cells if (0,0) is empty or a solid block.
 * Explicitly reject ping/connection bar sprites (green vertical bars).
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var pendingCss = null;
  var pendingUrl = null;
  var lastKey = "";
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

  function analyzeCell(data, size) {
    var opaque = 0;
    var sumR = 0,
      sumG = 0,
      sumB = 0;
    var colCounts = new Array(size);
    for (var i = 0; i < size; i++) colCounts[i] = 0;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var idx = (y * size + x) * 4;
        var a = data[idx + 3];
        if (a < 30) continue;
        opaque++;
        sumR += data[idx];
        sumG += data[idx + 1];
        sumB += data[idx + 2];
        colCounts[x]++;
      }
    }
    var fill = opaque / (size * size);
    var avgR = opaque ? sumR / opaque : 0;
    var avgG = opaque ? sumG / opaque : 0;
    var avgB = opaque ? sumB / opaque : 0;
    // vertical bars (ping): several columns with similar height, sparse rows
    var activeCols = 0;
    for (var c = 0; c < size; c++) if (colCounts[c] >= size * 0.35) activeCols++;
    var looksLikeBars = activeCols >= 3 && fill > 0.08 && fill < 0.45;
    // strong green (vanilla ping is lime)
    var greenDominant = avgG > avgR + 30 && avgG > avgB + 20 && avgG > 120;
    return {
      opaque: opaque,
      fill: fill,
      avgR: avgR,
      avgG: avgG,
      avgB: avgB,
      looksLikeBars: looksLikeBars,
      greenDominant: greenDominant,
      empty: opaque < 3,
      solid: fill > 0.55,
    };
  }

  /**
   * Always try (0,0) first — that is the vanilla crosshair cell.
   * Only move if empty/solid/ping-like.
   */
  async function cropCrosshairFromIcons(blob) {
    var img = await loadImageFromBlob(blob);
    var scale = img.width / 256;
    if (!(scale > 0)) scale = 1;
    var size = Math.max(1, Math.round(16 * scale));
    size = Math.min(size, img.width, img.height);

    var canvas = document.createElement("canvas");
    var ctx = canvas.getContext("2d");
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);

    function cellAt(x, y) {
      return analyzeCell(ctx.getImageData(x, y, size, size).data, size);
    }

    var x0 = 0;
    var y0 = 0;
    var a0 = cellAt(0, 0);
    var useX = 0;
    var useY = 0;
    var reason = "vanilla (0,0)";

    if (a0.empty || a0.solid || a0.looksLikeBars || a0.greenDominant) {
      // search top strip for a sparse non-green non-bar cell
      var best = null;
      var maxY = Math.min(img.height, Math.round(48 * scale));
      var maxX = Math.min(img.width, Math.round(48 * scale));
      for (var y = 0; y + size <= maxY; y += size) {
        for (var x = 0; x + size <= maxX; x += size) {
          if (x === 0 && y === 0) continue;
          var a = cellAt(x, y);
          if (a.empty || a.solid || a.looksLikeBars || a.greenDominant) continue;
          // prefer white/light sparse
          var light = (a.avgR + a.avgG + a.avgB) / 3;
          var sc = 0;
          if (a.fill >= 0.03 && a.fill <= 0.3) sc += 3;
          if (light > 160) sc += 2;
          if (x < size * 2 && y < size * 2) sc += 1;
          if (!best || sc > best.sc) best = { sc: sc, x: x, y: y, a: a };
        }
      }
      if (best) {
        useX = best.x;
        useY = best.y;
        reason = "fallback (" + useX + "," + useY + ")";
      } else {
        // last resort: still use (0,0) even if imperfect
        useX = 0;
        useY = 0;
        reason = "forced (0,0)";
      }
    }

    var out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    var octx = out.getContext("2d");
    octx.imageSmoothingEnabled = false;
    octx.clearRect(0, 0, size, size);
    octx.drawImage(img, useX, useY, size, size, 0, 0, size, size);

    setStatus(
      "Cropping icons.png " + reason + " size " + size +
        " fill=" + a0.fill.toFixed(2)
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
      "/* Auto-ported crosshair from Java pack */",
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
    if (busy && key === lastKey) return;
    busy = true;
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
          setStatus("Cropping crosshair from icons.png…");
          var iconsBlob = await zip.files[iconsName].async("blob");
          iconsBlob = new Blob([iconsBlob], { type: "image/png" });
          blob = await cropCrosshairFromIcons(iconsBlob);
        }
      }

      if (!blob) {
        setStatus("No crosshair.png or icons.png — convert still works.");
        pendingCss = null;
        pendingUrl = null;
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
