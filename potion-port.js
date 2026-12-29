/**
 * CSS Beta — splash potions from Java pack
 *
 * Uses potion_bottle_splash (+ potion_overlay if present) as template,
 * tints liquid with Bloxd-reference effect colors, writes splash_*.png.
 *
 * Palette sampled from official-style Bloxd splash textures (dominant liquid RGB).
 */
(function () {
  var busy = false;
  var pendingFiles = null;

  // Dominant liquid colors sampled from reference splash potions (16x16 Bloxd style)
  var SPLASH_COLORS = {
    splash_strength_potion: [158, 83, 162],
    splash_regen_potion: [246, 78, 78],
    splash_heal_potion: [223, 84, 144],
    splash_jump_potion: [104, 195, 128],
    splash_poison: [8, 94, 53],
    splash_instant_damage_potion: [51, 16, 19],
    splash_heat_resistance_potion: [216, 0, 7],
    splash_speed_potion: [70, 184, 190],
    splash_slowness_potion: [70, 56, 74],
    splash_invisibility_potion: [107, 107, 107],
    splash_weakness_potion: [107, 28, 28],
    splash_defense_potion: [185, 178, 42],
    splash_haste_potion: [75, 33, 116],
    splash_knockback_potion: [168, 76, 10],
    splash_shield_potion: [255, 185, 20],
    splash_double_jump_potion: [254, 234, 104],
    splash_mining_yield_potion: [110, 36, 52],
    splash_aura_xp_potion: [97, 244, 109],
    splash_milk_potion: [207, 198, 169],
    splash_brain_rot_potion: [102, 39, 63],
    splash_x_ray_vision_potion: [253, 112, 8],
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

  function findEntry(zip, patterns) {
    var names = Object.keys(zip.files || {});
    var best = null;
    var bestScore = 999;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/\.png$/i.test(n)) continue;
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

  function toCanvas(img) {
    var c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    var ctx = c.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return c;
  }

  /**
   * Tint like Bloxd splash potions: saturated liquid body, glass outline untouched.
   * Prefer potion_overlay mask when present; otherwise mid-tone opaque body.
   */
  function tintPotion(bottleImg, overlayImg, rgb) {
    var bottle = toCanvas(bottleImg);
    var w = bottle.width;
    var h = bottle.height;
    var bctx = bottle.getContext("2d", { alpha: true });
    var bd = bctx.getImageData(0, 0, w, h).data;

    var od = null;
    if (overlayImg) {
      var oc = document.createElement("canvas");
      oc.width = w;
      oc.height = h;
      var octx = oc.getContext("2d", { alpha: true });
      octx.imageSmoothingEnabled = false;
      octx.clearRect(0, 0, w, h);
      octx.drawImage(overlayImg, 0, 0, w, h);
      od = octx.getImageData(0, 0, w, h).data;
    }

    var out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    var ctx = out.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    var id = ctx.createImageData(w, h);
    var d = id.data;

    for (var i = 0; i < bd.length; i += 4) {
      var br = bd[i],
        bg = bd[i + 1],
        bb = bd[i + 2],
        ba = bd[i + 3];

      if (ba < 8) {
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
        continue;
      }

      var strength = 0;
      var lum = (br + bg + bb) / 3;

      if (od) {
        var oa = od[i + 3] / 255;
        var ol = (od[i] + od[i + 1] + od[i + 2]) / (3 * 255);
        // strong mask: overlay defines liquid almost fully
        strength = oa * Math.max(0.25, ol);
        strength = Math.min(1, strength * 1.15);
      } else {
        // liquid body: opaque mid tones; skip pure black outline & near-white glass
        if (ba > 180 && lum > 18 && lum < 230) {
          strength = 0.92;
          // soft edges near glass highlights
          if (lum > 190) strength = 0.25;
          else if (lum > 160) strength = 0.55;
          // gray-equal bright pixels = glass rim
          if (lum > 150 && Math.abs(br - bg) < 14 && Math.abs(bg - bb) < 14) {
            strength *= 0.12;
          }
          // very dark outline stays dark
          if (lum < 35) strength = 0.15;
        }
      }

      if (strength > 0.04) {
        // shade from bottle luminance so highlights stay brighter
        var shade = lum / 255;
        shade = 0.45 + shade * 0.85;
        var cr = Math.min(255, Math.round(rgb[0] * shade));
        var cg = Math.min(255, Math.round(rgb[1] * shade));
        var cb = Math.min(255, Math.round(rgb[2] * shade));
        // blend toward target color (more saturated than before)
        d[i] = Math.round(br * (1 - strength) + cr * strength);
        d[i + 1] = Math.round(bg * (1 - strength) + cg * strength);
        d[i + 2] = Math.round(bb * (1 - strength) + cb * strength);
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
    setStatus("Looking for splash potion bottle in " + (label || "pack") + "…");

    try {
      var bottleName = findEntry(zip, [
        /textures\/item\/potion_bottle_splash\.png$/,
        /\/item\/potion_bottle_splash\.png$/,
        /potion_bottle_splash\.png$/,
        /textures\/item\/splash_potion\.png$/,
        /splash_potion\.png$/,
      ]);

      if (!bottleName) {
        setStatus("No splash potion bottle — convert still works.");
        busy = false;
        return;
      }

      var overlayName = findEntry(zip, [
        /textures\/item\/potion_overlay\.png$/,
        /\/item\/potion_overlay\.png$/,
        /potion_overlay\.png$/,
      ]);

      setStatus("Found " + bottleName + (overlayName ? " + overlay" : "") + "…");

      var bottleBlob = await zip.files[bottleName].async("blob");
      bottleBlob = new Blob([bottleBlob], { type: "image/png" });
      var bottleImg = await loadImageFromBlob(bottleBlob);

      var overlayImg = null;
      if (overlayName) {
        var ob = await zip.files[overlayName].async("blob");
        overlayImg = await loadImageFromBlob(new Blob([ob], { type: "image/png" }));
      }

      var keys = Object.keys(SPLASH_COLORS);
      pendingFiles = {};
      var previews = [];

      for (var i = 0; i < keys.length; i++) {
        var stem = keys[i];
        var rgb = SPLASH_COLORS[stem];
        setStatus("Tinting " + stem + " (" + (i + 1) + "/" + keys.length + ")…");
        var canvas = tintPotion(bottleImg, overlayImg, rgb);
        var blob = await canvasToBlob(canvas);
        pendingFiles[stem + ".png"] = blob;
        if (previews.length < 6) {
          previews.push({ stem: stem, url: URL.createObjectURL(blob) });
        }
      }

      window.__bloxdPotionFiles = pendingFiles;

      setStatus(
        "Splash potions ready: " +
          keys.length +
          " (Bloxd palette) · " +
          (overlayName ? "overlay" : "heuristic")
      );

      var box = $("css-potion-previews");
      if (box) {
        box.innerHTML = "";
        for (var p = 0; p < previews.length; p++) {
          var img = document.createElement("img");
          img.src = previews[p].url;
          img.alt = previews[p].stem;
          img.title = previews[p].stem;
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
                this.file("textures/" + keys[i], files[keys[i]]);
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
