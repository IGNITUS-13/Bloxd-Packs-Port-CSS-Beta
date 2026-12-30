/**
 * CSS Beta — splash potions (Java → Bloxd)
 *
 * Input:
 *   - potion_overlay.png  (grayscale liquid mask)
 *   - splash_potion.png   (bottle / glass)
 *
 * Each output uses the bottle's own pixel size (e.g. 16×16 or 32×32).
 * Overlay is nearest-neighbor scaled to that exact size — no global pack
 * resolution, no stretching to a different standard size.
 * Files at ZIP root as splash_*.png (no potions/ folder).
 */
(function () {
  var busy = false;
  var pendingFiles = null;

  var SPLASH_COLORS = {
    "splash_aura_xp_potion.png": [0x82, 0xe0, 0x4b],
    "splash_brain_rot_potion.png": [0x8b, 0x7e, 0x66],
    "splash_defense_potion.png": [0x4c, 0x6b, 0x8a],
    "splash_double_jump_potion.png": [0xb8, 0xe2, 0xf2],
    "splash_haste_potion.png": [0xd5, 0x86, 0x56],
    "splash_heal_potion.png": [0xc8, 0x5a, 0x77],
    "splash_heat_resistance_potion.png": [0xe0, 0x7a, 0x38],
    "splash_instant_damage_potion.png": [0x47, 0x1a, 0x27],
    "splash_invisibility_potion.png": [0x85, 0x9e, 0x8e],
    "splash_jump_potion.png": [0x58, 0xc4, 0x56],
    "splash_knockback_potion.png": [0x6d, 0x7a, 0x89],
    "splash_milk_potion.png": [0xea, 0xea, 0xea],
    "splash_mining_yield_potion.png": [0x52, 0x99, 0x7a],
    "splash_poison.png": [0x19, 0x44, 0x33],
    "splash_regen_potion.png": [0xd6, 0x68, 0x9b],
    "splash_shield_potion.png": [0x5f, 0xa8, 0xd3],
    "splash_slowness_potion.png": [0x82, 0x6d, 0x8c],
    "splash_speed_potion.png": [0x6c, 0xa5, 0xa6],
    "splash_strength_potion.png": [0xe0, 0xb4, 0x4b],
    "splash_weakness_potion.png": [0x3c, 0x41, 0x4e],
    "splash_x_ray_vision_potion.png": [0x4a, 0x1d, 0x2c],
  };

  function $(id) {
    return document.getElementById(id);
  }

  function pathOf(name) {
    return String(name || "").replace(/\\/g, "/");
  }

  function setStatus(msg) {
    var el = $("css-potion-status");
    if (el) el.textContent = msg;
  }

  /**
   * Exact size of this texture only (not the whole pack).
   * Square, same as bottle: if 16×16 → 16; if 32×32 → 32.
   * No snap to a different standard size.
   */
  function resolveTextureSize(bottleImg) {
    var w = bottleImg.width | 0;
    var h = bottleImg.height | 0;
    if (w < 1) w = 16;
    if (h < 1) h = 16;
    // Bloxd item icons are square — use the smaller side so we never stretch
    // a non-square source into a distorted rectangle.
    return Math.min(w, h);
  }

  function findEntry(zip, patterns) {
    var names = Object.keys(zip.files || {});
    var best = null;
    var bestScore = 999;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/\.png$/i.test(n)) continue;
      if (/\/potions\//.test(n)) continue;
      for (var p = 0; p < patterns.length; p++) {
        if (patterns[p].test(n)) {
          if (p < bestScore) {
            bestScore = p;
            best = raw;
          }
          break;
        }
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

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (!b) reject(new Error("toBlob failed"));
        else resolve(b);
      }, "image/png");
    });
  }

  /**
   * Draw source into size×size with nearest-neighbor.
   * If source is already size×size, pixels copy 1:1 (no blur, no stretch).
   * If overlay is a different resolution than bottle, it is scaled to match
   * bottle — never the other way around.
   */
  function toCanvas(img, size) {
    var c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    var ctx = c.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    // 1:1 crop from top-left if larger; scale if smaller / different
    if (img.width === size && img.height === size) {
      ctx.drawImage(img, 0, 0);
    } else if (img.width >= size && img.height >= size) {
      // take top-left size×size (no scale) when source is bigger
      ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);
    } else {
      // scale whole image to square size (nearest-neighbor)
      ctx.drawImage(img, 0, 0, size, size);
    }
    return c;
  }

  function getData(canvas) {
    return canvas
      .getContext("2d", { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height);
  }

  function multiplyTintOverlay(overlayImg, rgb, size) {
    var src = toCanvas(overlayImg, size);
    var id = getData(src);
    var d = id.data;
    var hr = rgb[0],
      hg = rgb[1],
      hb = rgb[2];
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 1) continue;
      d[i] = Math.round((d[i] * hr) / 255);
      d[i + 1] = Math.round((d[i + 1] * hg) / 255);
      d[i + 2] = Math.round((d[i + 2] * hb) / 255);
    }
    src.getContext("2d").putImageData(id, 0, 0);
    return src;
  }

  function composeWithOverlay(bottleImg, overlayImg, rgb, size) {
    var tinted = multiplyTintOverlay(overlayImg, rgb, size);
    var bottle = toCanvas(bottleImg, size);

    var tData = getData(tinted).data;
    var bData = getData(bottle).data;

    var out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    var ctx = out.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    var outId = ctx.createImageData(size, size);
    var o = outId.data;

    for (var i = 0; i < o.length; i += 4) {
      var tr = tData[i],
        tg = tData[i + 1],
        tb = tData[i + 2],
        ta = tData[i + 3];
      var br = bData[i],
        bg = bData[i + 1],
        bb = bData[i + 2],
        ba = bData[i + 3];

      var r = 0,
        g = 0,
        b = 0,
        a = 0;
      if (ta > 0) {
        r = tr;
        g = tg;
        b = tb;
        a = ta;
      }

      if (ba > 0) {
        var blum = (br + bg + bb) / 3;
        var maxc = Math.max(br, bg, bb);
        var minc = Math.min(br, bg, bb);
        var chroma = maxc - minc;
        var isHighlight = blum > 160 || (blum > 100 && chroma > 20);
        var isOutline = blum < 40 && ba > 200;
        var liquidHere = ta > 40;

        if (!liquidHere || isHighlight || isOutline) {
          var baN = ba / 255;
          var inv = 1 - baN;
          var a0 = a / 255;
          var aOut = baN + a0 * inv;
          if (aOut > 0.001) {
            r = Math.round((br * baN + r * a0 * inv) / aOut);
            g = Math.round((bg * baN + g * a0 * inv) / aOut);
            b = Math.round((bb * baN + b * a0 * inv) / aOut);
            a = Math.round(aOut * 255);
          }
        }
      }

      o[i] = r;
      o[i + 1] = g;
      o[i + 2] = b;
      o[i + 3] = a;
    }

    ctx.putImageData(outId, 0, 0);
    return out;
  }

  function fallbackComposite(bottleImg, rgb, size) {
    var bottle = toCanvas(bottleImg, size);
    var bd = getData(bottle).data;

    var out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    var ctx = out.getContext("2d", { alpha: true, willReadFrequently: true });
    var id = ctx.createImageData(size, size);
    var d = id.data;

    for (var i = 0; i < bd.length; i += 4) {
      var br = bd[i],
        bg = bd[i + 1],
        bb = bd[i + 2],
        ba = bd[i + 3];

      if (ba < 8) {
        d[i + 3] = 0;
        continue;
      }

      var lum = (br + bg + bb) / 3;
      var maxc = Math.max(br, bg, bb);
      var minc = Math.min(br, bg, bb);
      var chroma = maxc - minc;
      var isGlass = lum > 155 && chroma < 25;
      var isOutline = lum < 35;

      if (isGlass || isOutline) {
        d[i] = br;
        d[i + 1] = bg;
        d[i + 2] = bb;
        d[i + 3] = ba;
      } else if (ba > 120) {
        var g = lum;
        d[i] = Math.round((g * rgb[0]) / 255);
        d[i + 1] = Math.round((g * rgb[1]) / 255);
        d[i + 2] = Math.round((g * rgb[2]) / 255);
        d[i + 3] = ba;
      } else {
        d[i] = br;
        d[i + 1] = bg;
        d[i + 2] = bb;
        d[i + 3] = ba;
      }
    }

    ctx.putImageData(id, 0, 0);
    return out;
  }

  async function processZip(zip, label) {
    if (busy) return;
    busy = true;
    pendingFiles = null;
    setStatus("Looking for splash_potion + potion_overlay in " + (label || "pack") + "…");

    try {
      var bottleName = findEntry(zip, [
        /textures\/item\/splash_potion\.png$/,
        /\/item\/splash_potion\.png$/,
        /splash_potion\.png$/,
        /textures\/item\/potion_bottle_splash\.png$/,
        /\/item\/potion_bottle_splash\.png$/,
        /potion_bottle_splash\.png$/,
      ]);

      if (!bottleName) {
        setStatus("No splash_potion.png — convert still works.");
        busy = false;
        return;
      }

      var overlayName = findEntry(zip, [
        /textures\/item\/potion_overlay\.png$/,
        /\/item\/potion_overlay\.png$/,
        /potion_overlay\.png$/,
      ]);

      setStatus(
        "Found " +
          bottleName +
          (overlayName ? " + " + overlayName : " (no overlay → fallback)") +
          "…"
      );

      var bottleBlob = await zip.files[bottleName].async("blob");
      var bottleImg = await loadImageFromBlob(
        new Blob([bottleBlob], { type: "image/png" })
      );

      var overlayImg = null;
      if (overlayName) {
        var ob = await zip.files[overlayName].async("blob");
        overlayImg = await loadImageFromBlob(
          new Blob([ob], { type: "image/png" })
        );
      }

      // Size of THIS texture only (bottle), not the pack
      var size = resolveTextureSize(bottleImg);
      setStatus(
        "Texture size " +
          size +
          "×" +
          size +
          " (from bottle " +
          bottleImg.width +
          "×" +
          bottleImg.height +
          ")…"
      );

      var keys = Object.keys(SPLASH_COLORS);
      pendingFiles = {};
      var previews = [];

      for (var i = 0; i < keys.length; i++) {
        var outName = keys[i];
        var rgb = SPLASH_COLORS[outName];
        setStatus(
          "Building " + outName + " " + size + "×" + size + " (" + (i + 1) + "/" + keys.length + ")…"
        );

        var canvas = overlayImg
          ? composeWithOverlay(bottleImg, overlayImg, rgb, size)
          : fallbackComposite(bottleImg, rgb, size);

        var blob = await canvasToBlob(canvas);
        pendingFiles[outName] = blob;

        if (previews.length < 6) {
          previews.push({
            stem: outName,
            url: URL.createObjectURL(blob),
          });
        }
      }

      window.__bloxdPotionFiles = pendingFiles;

      setStatus(
        "Splash potions ready: " +
          keys.length +
          " × " +
          size +
          "px · " +
          (overlayImg ? "Multiply" : "fallback")
      );

      var box = $("css-potion-previews");
      if (box) {
        box.innerHTML = "";
        for (var p = 0; p < previews.length; p++) {
          var img = document.createElement("img");
          img.src = previews[p].url;
          img.alt = previews[p].stem;
          img.title = previews[p].stem + " " + size + "×" + size;
          img.style.cssText =
            "image-rendering:pixelated;width:32px;height:32px;background:#222;border-radius:4px;";
          box.appendChild(img);
        }
      }
    } catch (e) {
      setStatus(
        "Potions skipped: " +
          (e && e.message ? e.message : e) +
          " — convert still works."
      );
      pendingFiles = null;
      window.__bloxdPotionFiles = null;
    }
    busy = false;
  }

  function installHooks() {
    if (!window.JSZip) return;

    if (JSZip.prototype && !JSZip.prototype.__bloxdPotionGenHooked) {
      var origGen = JSZip.prototype.generateAsync;
      if (typeof origGen === "function") {
        JSZip.prototype.generateAsync = function (options) {
          try {
            var files = pendingFiles || window.__bloxdPotionFiles;
            if (files) {
              var keys = Object.keys(files);
              for (var i = 0; i < keys.length; i++) {
                this.file(keys[i], files[keys[i]]);
              }
            }
          } catch (_) {}
          return origGen.apply(this, arguments);
        };
        JSZip.prototype.__bloxdPotionGenHooked = true;
      }
    }

    if (!JSZip.__potionLoadHooked) {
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
      JSZip.__potionLoadHooked = true;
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
              setStatus("Loading pack for potions…");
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
    if (input && !input.__potionBound) {
      input.__potionBound = true;
      input.addEventListener("change", function () {
        try {
          var f = input.files && input.files[0];
          if (f && typeof JSZip !== "undefined") {
            setStatus("Loading pack for potions…");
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
