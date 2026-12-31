/**
 * CSS Beta — Inventory CSS
 *
 * Border color comes from the SELECTED SLOT image in widgets.png
 * (UV: x=0, y=22*scale, 24×24) — same region the hotbar uses for highlight.
 * Fallback: inventory.png edges if widgets is missing.
 */
(function () {
  var pendingCss = null;
  var runId = 0;
  var DEFAULT_BORDER = "#c6c6c6";

  function $(id) {
    return document.getElementById(id);
  }

  function pathOf(name) {
    return String(name || "").replace(/\\/g, "/");
  }

  function setStatus(msg) {
    var el = $("css-inventory-status");
    if (el) el.textContent = msg;
  }

  function setColorSwatch(hex) {
    var el = $("css-inventory-color");
    if (el) {
      el.style.background = hex;
      el.title = hex;
      el.hidden = false;
      el.textContent = hex;
    }
  }

  function commitCss(css) {
    pendingCss = css;
    window.__bloxdCssFiles = window.__bloxdCssFiles || {};
    if (css) {
      window.__bloxdCssFiles["css/Inventory.css"] = css;
    } else {
      delete window.__bloxdCssFiles["css/Inventory.css"];
    }
  }

  function findWidgets(zip) {
    var names = Object.keys(zip.files || {});
    var best = null;
    var bestScore = 99;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/(^|\/)widgets\.png$/.test(n)) continue;
      if (/\/fonts\//.test(n)) continue;
      var score = 5;
      if (/textures\/gui\/widgets\.png$/.test(n)) score = 0;
      else if (/\/gui\/widgets\.png$/.test(n)) score = 1;
      if (score < bestScore) {
        bestScore = score;
        best = raw;
      }
    }
    return best;
  }

  function findInventory(zip) {
    var names = Object.keys(zip.files || {});
    var best = null;
    var bestScore = 99;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/(^|\/)inventory\.png$/.test(n)) continue;
      var score = 5;
      if (/textures\/gui\/container\/inventory\.png$/.test(n)) score = 0;
      else if (/\/gui\/container\/inventory\.png$/.test(n)) score = 1;
      else if (/\/gui\/inventory\.png$/.test(n)) score = 2;
      if (score < bestScore) {
        bestScore = score;
        best = raw;
      }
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

  function rgbToHex(r, g, b) {
    function h(n) {
      var s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
      return s.length === 1 ? "0" + s : s;
    }
    return "#" + h(r) + h(g) + h(b);
  }

  /**
   * Crop selected-slot cell from widgets.png (same UV as hotbar-port).
   * scale = width / 256 · region (0, 22*s, 24*s, 24*s)
   */
  function cropSelectedSlot(img) {
    var scale = img.width / 256;
    if (!(scale > 0)) scale = 1;
    var sx = 0;
    var sy = Math.round(22 * scale);
    var sw = Math.round(24 * scale);
    var sh = Math.round(24 * scale);
    if (sx + sw > img.width) sw = img.width - sx;
    if (sy + sh > img.height) sh = img.height - sy;
    sw = Math.max(1, sw);
    sh = Math.max(1, sh);

    var c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    var ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return c;
  }

  /**
   * Dominant color from selected-slot pixels.
   * Prefers bright / saturated frame colors (the highlight outline).
   */
  function colorFromSelectedCanvas(canvas) {
    var w = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var data = ctx.getImageData(0, 0, w, h).data;

    var buckets = Object.create(null);

    for (var i = 0; i < data.length; i += 4) {
      var a = data[i + 3];
      if (a < 180) continue;
      var r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      var lum = (r + g + b) / 3;
      // skip near-black and fully transparent leftovers
      if (lum < 20) continue;

      var maxc = Math.max(r, g, b);
      var minc = Math.min(r, g, b);
      var chroma = maxc - minc;

      // Weight: edge-ish saturated pixels count more (selection border)
      var weight = 1;
      if (chroma > 20) weight += 2;
      if (lum > 100 && lum < 240) weight += 1;

      var rq = Math.round(r / 12) * 12;
      var gq = Math.round(g / 12) * 12;
      var bq = Math.round(b / 12) * 12;
      var key = rq + "," + gq + "," + bq;
      buckets[key] = (buckets[key] || 0) + weight;
    }

    var bestKey = null;
    var bestCount = 0;
    for (var k in buckets) {
      if (buckets[k] > bestCount) {
        bestCount = buckets[k];
        bestKey = k;
      }
    }
    if (!bestKey) return null;
    var parts = bestKey.split(",");
    return rgbToHex(+parts[0], +parts[1], +parts[2]);
  }

  /** Fallback: edges of inventory.png */
  function colorFromFullImage(img) {
    var w = img.width;
    var h = img.height;
    if (w < 2 || h < 2) return DEFAULT_BORDER;

    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    var data = ctx.getImageData(0, 0, w, h).data;
    var buckets = Object.create(null);

    function consider(x, y, weight) {
      var i = (y * w + x) * 4;
      if (data[i + 3] < 200) return;
      var r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      var lum = (r + g + b) / 3;
      if (lum < 25 || lum > 245) return;
      var key =
        Math.round(r / 16) * 16 +
        "," +
        Math.round(g / 16) * 16 +
        "," +
        Math.round(b / 16) * 16;
      buckets[key] = (buckets[key] || 0) + weight;
    }

    var margin = Math.max(1, Math.floor(Math.min(w, h) * 0.05));
    for (var x = 0; x < w; x++) {
      for (var m = 0; m < margin; m++) {
        consider(x, m, 3);
        consider(x, h - 1 - m, 3);
      }
    }
    for (var y = 0; y < h; y++) {
      for (m = 0; m < margin; m++) {
        consider(m, y, 3);
        consider(w - 1 - m, y, 3);
      }
    }

    var bestKey = null;
    var bestCount = 0;
    for (var k in buckets) {
      if (buckets[k] > bestCount) {
        bestCount = buckets[k];
        bestKey = k;
      }
    }
    if (!bestKey) return DEFAULT_BORDER;
    var parts = bestKey.split(",");
    return rgbToHex(+parts[0], +parts[1], +parts[2]);
  }

  function buildInventoryCss(borderColor) {
    return [
      ".InvenLeftSide,",
      ".InvenBodyRight,",
      ".InvenHoveredItemInfo {",
      "    background: transparent !important;",
      "    border: 0.15rem solid " + borderColor + " !important;",
      "    box-shadow: none !important;",
      "}",
      "",
      ".InvenBodyRight {",
      "    padding: 1.5rem !important;",
      "    justify-content: flex-start !important;",
      "}",
      "",
      ".InvenHoveredItemInfo {",
      "    padding: 0.5rem !important;",
      "}",
      "",
      ".InvenItem {",
      "    background-image: url(https://iili.io/FvlEXqP.png);",
      "    background-repeat: no-repeat !important;",
      "    background-position: center !important;",
      "    background-color: transparent !important;",
      "    background-size: cover !important;",
      "    image-rendering: pixelated !important;",
      "    border: none !important;",
      "    outline: none !important;",
      "    border-radius: 0 !important;",
      "    width: 3.7rem;",
      "    height: 3.7rem;",
      "}",
      "",
      ".CraftableItemNotEnoughIngredients {",
      "    opacity: 0.5;",
      "    filter: brightness(0.5);",
      "}",
      "",
      ".CreativeItemSlots {",
      "    width: auto !important;",
      "}",
      "",
      ".GridItemSlots,",
      ".CreativeItemSlotsInner,",
      ".CraftableItems {",
      "    gap: 0rem !important;",
      "}",
      "",
    ].join("\n");
  }

  async function processZip(zip, label) {
    var myRun = ++runId;
    commitCss(null);
    setStatus("Looking for selected slot in widgets.png…");
    try {
      var widgetsEntry = findWidgets(zip);
      var color = null;
      var sourceLabel = "";

      if (widgetsEntry) {
        setStatus("Found " + widgetsEntry + " — reading selected slot color…");
        var blob = await zip.files[widgetsEntry].async("blob");
        if (myRun !== runId) return;
        blob = new Blob([blob], { type: "image/png" });
        var img = await loadImageFromBlob(blob);
        if (myRun !== runId) return;

        var selCanvas = cropSelectedSlot(img);
        color = colorFromSelectedCanvas(selCanvas);
        sourceLabel = "selected slot";

        // preview the cropped selected slot if panel exists
        var prev = $("css-inventory-selected-preview");
        if (prev) {
          prev.src = selCanvas.toDataURL("image/png");
          prev.hidden = false;
        }
      }

      if (!color) {
        var invEntry = findInventory(zip);
        if (invEntry) {
          setStatus("Fallback: color from " + invEntry + "…");
          var ib = await zip.files[invEntry].async("blob");
          if (myRun !== runId) return;
          var iimg = await loadImageFromBlob(new Blob([ib], { type: "image/png" }));
          if (myRun !== runId) return;
          color = colorFromFullImage(iimg);
          sourceLabel = "inventory.png";
        }
      }

      if (!color) color = DEFAULT_BORDER;

      setColorSwatch(color);
      commitCss(buildInventoryCss(color));
      setStatus(
        "Inventory ready — border " +
          color +
          " (from " +
          (sourceLabel || "default") +
          ") · css/Inventory.css"
      );
    } catch (e) {
      if (myRun === runId) {
        commitCss(null);
        setStatus(
          "Inventory skipped: " +
            (e && e.message ? e.message : e) +
            " — convert still works."
        );
      }
    }
  }

  function installHooks() {
    if (!window.JSZip) return;
    window.__bloxdCssFiles = window.__bloxdCssFiles || {};

    if (JSZip.prototype && !JSZip.prototype.__inventoryGenSync) {
      var prev = JSZip.prototype.generateAsync;
      if (typeof prev === "function") {
        JSZip.prototype.generateAsync = function (options) {
          try {
            if (pendingCss) {
              window.__bloxdCssFiles = window.__bloxdCssFiles || {};
              window.__bloxdCssFiles["css/Inventory.css"] = pendingCss;
            }
          } catch (_) {}
          return prev.apply(this, arguments);
        };
        JSZip.prototype.__inventoryGenSync = true;
      }
    }

    if (!JSZip.__inventoryLoadHooked) {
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
      JSZip.__inventoryLoadHooked = true;
    }
  }

  function init() {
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
              setStatus("Loading pack for inventory CSS…");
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
    if (input && !input.__inventoryBound) {
      input.__inventoryBound = true;
      input.addEventListener("change", function () {
        try {
          var f = input.files && input.files[0];
          if (f && typeof JSZip !== "undefined") {
            setStatus("Loading pack for inventory CSS…");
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
