/**
 * CSS Beta — Inventory CSS from README template
 *
 * 1. Extract accent/border color from widgets.png (hotbar) or inventory.png
 * 2. Fill {{BORDER_COLOR}} only — keep transparent bg, slot size, gap, fixed InvenItem URL
 * 3. Export as css/Inventory.css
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

  function findGuiImage(zip) {
    var names = Object.keys(zip.files || {});
    var widgets = null;
    var inventory = null;
    var wScore = 99;
    var iScore = 99;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/\.png$/i.test(n)) continue;

      if (/(^|\/)widgets\.png$/.test(n) && !/\/fonts\//.test(n)) {
        var ws = 5;
        if (/textures\/gui\/widgets\.png$/.test(n)) ws = 0;
        else if (/\/gui\/widgets\.png$/.test(n)) ws = 1;
        if (ws < wScore) {
          wScore = ws;
          widgets = raw;
        }
      }
      if (/(^|\/)inventory\.png$/.test(n)) {
        var is = 5;
        if (/textures\/gui\/container\/inventory\.png$/.test(n)) is = 0;
        else if (/\/gui\/container\/inventory\.png$/.test(n)) is = 1;
        else if (/\/gui\/inventory\.png$/.test(n)) is = 2;
        if (is < iScore) {
          iScore = is;
          inventory = raw;
        }
      }
    }
    // Prefer widgets hotbar frame, then inventory container
    return widgets || inventory;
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
   * Dominant accent from GUI texture.
   * Samples opaque pixels that are not near-black / near-white,
   * prefers edge pixels (typical frame/border color).
   */
  function extractAccentColor(img) {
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

    // Quantize to reduce noise
    var buckets = Object.create(null);
    var edgeBoost = 3;

    function consider(x, y, weight) {
      var i = (y * w + x) * 4;
      var a = data[i + 3];
      if (a < 200) return;
      var r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      var lum = (r + g + b) / 3;
      // skip pure black bg and pure white fill
      if (lum < 25 || lum > 245) return;
      // quantize
      var rq = Math.round(r / 16) * 16;
      var gq = Math.round(g / 16) * 16;
      var bq = Math.round(b / 16) * 16;
      var key = rq + "," + gq + "," + bq;
      buckets[key] = (buckets[key] || 0) + weight;
    }

    // Edges (frame) heavier
    var margin = Math.max(1, Math.floor(Math.min(w, h) * 0.04));
    for (var x = 0; x < w; x++) {
      for (var m = 0; m < margin; m++) {
        consider(x, m, edgeBoost);
        consider(x, h - 1 - m, edgeBoost);
      }
    }
    for (var y = 0; y < h; y++) {
      for (m = 0; m < margin; m++) {
        consider(m, y, edgeBoost);
        consider(w - 1 - m, y, edgeBoost);
      }
    }

    // Hotbar strip region on widgets.png (top ~22px of atlas at 1x)
    var scale = w / 256;
    if (scale > 0) {
      var barH = Math.min(h, Math.round(22 * scale));
      for (y = 0; y < barH; y++) {
        for (x = 0; x < w; x++) {
          consider(x, y, 2);
        }
      }
    }

    // Fallback: full image light sample
    if (Object.keys(buckets).length === 0) {
      var step = Math.max(1, Math.floor(Math.max(w, h) / 64));
      for (y = 0; y < h; y += step) {
        for (x = 0; x < w; x += step) {
          consider(x, y, 1);
        }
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
    setStatus("Looking for widgets.png / inventory.png in " + (label || "pack") + "…");
    try {
      var entry = findGuiImage(zip);
      if (!entry) {
        setStatus("No widgets/inventory GUI — Inventory.css skipped.");
        return;
      }
      setStatus("Found " + entry + " — extracting border color…");
      var blob = await zip.files[entry].async("blob");
      if (myRun !== runId) return;
      blob = new Blob([blob], { type: "image/png" });
      var img = await loadImageFromBlob(blob);
      if (myRun !== runId) return;

      var color = extractAccentColor(img);
      setColorSwatch(color);
      var css = buildInventoryCss(color);
      commitCss(css);
      setStatus("Inventory ready — border " + color + " · css/Inventory.css");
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
