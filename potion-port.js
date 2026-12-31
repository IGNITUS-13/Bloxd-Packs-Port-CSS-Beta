/**
 * CSS Beta — splash potions (Java → Bloxd)
 * README:
 *  - Output under textures/ (not pack root, not potions/)
 *  - After tinting, generate models/*.glb like other ported items
 *  - All pack PNGs must stay square (16×16 / 32×32 OK; not 16×120)
 */
(function () {
  var busy = false;
  var pendingFiles = null;

  var SPLASH_STEMS = {
    "splash_aura_xp_potion": [0x82, 0xe0, 0x4b],
    "splash_brain_rot_potion": [0x8b, 0x7e, 0x66],
    "splash_defense_potion": [0x4c, 0x6b, 0x8a],
    "splash_double_jump_potion": [0xb8, 0xe2, 0xf2],
    "splash_haste_potion": [0xd5, 0x86, 0x56],
    "splash_heal_potion": [0xc8, 0x5a, 0x77],
    "splash_heat_resistance_potion": [0xe0, 0x7a, 0x38],
    "splash_instant_damage_potion": [0x47, 0x1a, 0x27],
    "splash_invisibility_potion": [0x85, 0x9e, 0x8e],
    "splash_jump_potion": [0x58, 0xc4, 0x56],
    "splash_knockback_potion": [0x6d, 0x7a, 0x89],
    "splash_milk_potion": [0xea, 0xea, 0xea],
    "splash_mining_yield_potion": [0x52, 0x99, 0x7a],
    "splash_poison": [0x19, 0x44, 0x33],
    "splash_regen_potion": [0xd6, 0x68, 0x9b],
    "splash_shield_potion": [0x5f, 0xa8, 0xd3],
    "splash_slowness_potion": [0x82, 0x6d, 0x8c],
    "splash_speed_potion": [0x6c, 0xa5, 0xa6],
    "splash_strength_potion": [0xe0, 0xb4, 0x4b],
    "splash_weakness_potion": [0x3c, 0x41, 0x4e],
    "splash_x_ray_vision_potion": [0x4a, 0x1d, 0x2c],
  };

  function $(id) { return document.getElementById(id); }
  function pathOf(name) { return String(name || "").replace(/\\/g, "/"); }
  function setStatus(msg) {
    var el = $("css-potion-status");
    if (el) el.textContent = msg;
  }

  function resolveTextureSize(bottleImg) {
    var w = bottleImg.width | 0, h = bottleImg.height | 0;
    if (w < 1) w = 16;
    if (h < 1) h = 16;
    return Math.min(w, h);
  }

  function findEntry(zip, patterns) {
    var names = Object.keys(zip.files || {});
    var best = null, bestScore = 999;
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (!/\.png$/i.test(n)) continue;
      if (/\/potions\//.test(n)) continue;
      for (var p = 0; p < patterns.length; p++) {
        if (patterns[p].test(n)) {
          if (p < bestScore) { bestScore = p; best = raw; }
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
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image decode failed")); };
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

  function toCanvas(img, size) {
    var c = document.createElement("canvas");
    c.width = size; c.height = size;
    var ctx = c.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    if (img.width === size && img.height === size) {
      ctx.drawImage(img, 0, 0);
    } else if (img.width >= size && img.height >= size) {
      ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);
    } else {
      ctx.drawImage(img, 0, 0, size, size);
    }
    return c;
  }

  function getData(canvas) {
    return canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  }

  function multiplyTintOverlay(overlayImg, rgb, size) {
    var src = toCanvas(overlayImg, size);
    var id = getData(src);
    var d = id.data;
    var hr = rgb[0], hg = rgb[1], hb = rgb[2];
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
    out.width = size; out.height = size;
    var ctx = out.getContext("2d", { alpha: true, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    var outId = ctx.createImageData(size, size);
    var o = outId.data;
    for (var i = 0; i < o.length; i += 4) {
      var tr = tData[i], tg = tData[i + 1], tb = tData[i + 2], ta = tData[i + 3];
      var br = bData[i], bg = bData[i + 1], bb = bData[i + 2], ba = bData[i + 3];
      var r = 0, g = 0, b = 0, a = 0;
      if (ta > 0) { r = tr; g = tg; b = tb; a = ta; }
      if (ba > 0) {
        var blum = (br + bg + bb) / 3;
        var maxc = Math.max(br, bg, bb), minc = Math.min(br, bg, bb);
        var chroma = maxc - minc;
        var isHighlight = blum > 160 || (blum > 100 && chroma > 20);
        var isOutline = blum < 40 && ba > 200;
        var liquidHere = ta > 40;
        if (!liquidHere || isHighlight || isOutline) {
          var baN = ba / 255, inv = 1 - baN, a0 = a / 255;
          var aOut = baN + a0 * inv;
          if (aOut > 0.001) {
            r = Math.round((br * baN + r * a0 * inv) / aOut);
            g = Math.round((bg * baN + g * a0 * inv) / aOut);
            b = Math.round((bb * baN + b * a0 * inv) / aOut);
            a = Math.round(aOut * 255);
          }
        }
      }
      o[i] = r; o[i + 1] = g; o[i + 2] = b; o[i + 3] = a;
    }
    ctx.putImageData(outId, 0, 0);
    return out;
  }

  function fallbackComposite(bottleImg, rgb, size) {
    var bottle = toCanvas(bottleImg, size);
    var bd = getData(bottle).data;
    var out = document.createElement("canvas");
    out.width = size; out.height = size;
    var ctx = out.getContext("2d", { alpha: true, willReadFrequently: true });
    var id = ctx.createImageData(size, size);
    var d = id.data;
    for (var i = 0; i < bd.length; i += 4) {
      var br = bd[i], bg = bd[i + 1], bb = bd[i + 2], ba = bd[i + 3];
      if (ba < 8) { d[i + 3] = 0; continue; }
      var lum = (br + bg + bb) / 3;
      var maxc = Math.max(br, bg, bb), minc = Math.min(br, bg, bb);
      var chroma = maxc - minc;
      var isGlass = lum > 155 && chroma < 25;
      var isOutline = lum < 35;
      if (isGlass || isOutline) {
        d[i] = br; d[i + 1] = bg; d[i + 2] = bb; d[i + 3] = ba;
      } else if (ba > 120) {
        var g = lum;
        d[i] = Math.round((g * rgb[0]) / 255);
        d[i + 1] = Math.round((g * rgb[1]) / 255);
        d[i + 2] = Math.round((g * rgb[2]) / 255);
        d[i + 3] = ba;
      } else {
        d[i] = br; d[i + 1] = bg; d[i + 2] = bb; d[i + 3] = ba;
      }
    }
    ctx.putImageData(id, 0, 0);
    return out;
  }

  async function makeItemGlb(blob, label) {
    var bitmap = await createImageBitmap(blob);
    var srcW = bitmap.width, srcH = bitmap.height;
    if (!srcW || !srcH) { bitmap.close(); throw new Error("empty image"); }
    var meshMax = 32;
    var meshW = Math.min(srcW, meshMax);
    var meshH = Math.min(srcH, meshMax);
    var canvas = document.createElement("canvas");
    canvas.width = meshW; canvas.height = meshH;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, 0, 0, meshW, meshH);
    var data = ctx.getImageData(0, 0, meshW, meshH).data;
    bitmap.close();

    var px = 1 / Math.max(meshW, meshH);
    var thickness = 1 / 64;
    var positions = [], normals = [], uvs = [], indices = [];

    function addBox(x0, y0, x1, y1, z0, z1, u0, v0, u1, v1) {
      var faces = [
        { p: [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]], n: [0,0,1], uv: [[u0,v1],[u1,v1],[u1,v0],[u0,v0]] },
        { p: [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]], n: [0,0,-1], uv: [[u1,v1],[u0,v1],[u0,v0],[u1,v0]] },
        { p: [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]], n: [-1,0,0], uv: [[u0,v1],[u0,v1],[u0,v0],[u0,v0]] },
        { p: [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]], n: [1,0,0], uv: [[u1,v1],[u1,v1],[u1,v0],[u1,v0]] },
        { p: [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]], n: [0,1,0], uv: [[u0,v0],[u1,v0],[u1,v0],[u0,v0]] },
        { p: [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]], n: [0,-1,0], uv: [[u0,v1],[u1,v1],[u1,v1],[u0,v1]] },
      ];
      faces.forEach(function (f) {
        var base = positions.length / 3;
        f.p.forEach(function (v, ii) {
          positions.push(v[0], v[1], v[2]);
          normals.push(f.n[0], f.n[1], f.n[2]);
          uvs.push(f.uv[ii][0], f.uv[ii][1]);
        });
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
    }

    var opaque = 0;
    for (var py = 0; py < meshH; py++) {
      for (var pxi = 0; pxi < meshW; pxi++) {
        var ii = (py * meshW + pxi) * 4;
        if (data[ii + 3] < 16) continue;
        opaque++;
        addBox(pxi * px, (meshH - 1 - py) * px, (pxi + 1) * px, (meshH - py) * px, 0, thickness, pxi / meshW, py / meshH, (pxi + 1) / meshW, (py + 1) / meshH);
      }
    }
    if (!opaque) throw new Error("texture has no opaque pixels");
    if (positions.length / 3 > 65535) throw new Error("model exceeds vertex limit");

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var j = 0; j < positions.length; j += 3) {
      minX = Math.min(minX, positions[j]); maxX = Math.max(maxX, positions[j]);
      minY = Math.min(minY, positions[j + 1]); maxY = Math.max(maxY, positions[j + 1]);
    }
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    for (j = 0; j < positions.length; j += 3) {
      positions[j] -= cx; positions[j + 1] -= cy; positions[j + 2] -= thickness / 2;
    }

    var pos = new Float32Array(positions);
    var nor = new Float32Array(normals);
    var uv = new Float32Array(uvs);
    var use32 = indices.length > 65535;
    var idx = use32 ? new Uint32Array(indices) : new Uint16Array(indices);
    var imageBytes = new Uint8Array(await blob.arrayBuffer());

    var parts = [], views = [], byteLength = 0;
    function push(src, target) {
      var bytes = src instanceof Uint8Array ? src : new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
      var pad = (4 - (byteLength % 4)) % 4;
      if (pad) { parts.push(new Uint8Array(pad)); byteLength += pad; }
      var off = byteLength;
      parts.push(bytes); byteLength += bytes.length;
      var view = { buffer: 0, byteOffset: off, byteLength: bytes.length };
      if (target != null) view.target = target;
      views.push(view);
      return views.length - 1;
    }
    var pvi = push(pos, 34962), nvi = push(nor, 34962), uvi = push(uv, 34962);
    var ivi = push(idx, 34963), imi = push(imageBytes, null);
    var binary = new Uint8Array(byteLength);
    var cursor = 0;
    for (var p = 0; p < parts.length; p++) { binary.set(parts[p], cursor); cursor += parts[p].length; }

    var bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
    for (j = 0; j < pos.length; j += 3) {
      for (var k = 0; k < 3; k++) {
        bmin[k] = Math.min(bmin[k], pos[j + k]);
        bmax[k] = Math.max(bmax[k], pos[j + k]);
      }
    }

    var gltf = {
      asset: { version: "2.0", generator: "Bloxd Ports CSS Beta" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: label, mesh: 0, scale: [13.5, 13.5, 34.4] }],
      meshes: [{ name: label, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
      materials: [{ name: label + " texture", alphaMode: "MASK", alphaCutoff: 0.05, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
      textures: [{ sampler: 0, source: 0 }],
      samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
      images: [{ bufferView: imi, mimeType: "image/png" }],
      buffers: [{ byteLength: binary.length }],
      bufferViews: views,
      accessors: [
        { bufferView: pvi, componentType: 5126, count: pos.length / 3, type: "VEC3", min: bmin, max: bmax },
        { bufferView: nvi, componentType: 5126, count: nor.length / 3, type: "VEC3" },
        { bufferView: uvi, componentType: 5126, count: uv.length / 2, type: "VEC2" },
        { bufferView: ivi, componentType: use32 ? 5125 : 5123, count: idx.length, type: "SCALAR" },
      ],
    };

    var jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
    var jp = (4 - (jsonBytes.length % 4)) % 4;
    if (jp) {
      var n = new Uint8Array(jsonBytes.length + jp);
      n.set(jsonBytes);
      for (var t = 0; t < jp; t++) n[jsonBytes.length + t] = 0x20;
      jsonBytes = n;
    }
    var total = 12 + 8 + jsonBytes.length + 8 + binary.length;
    var out = new ArrayBuffer(total);
    var dv = new DataView(out);
    var u8 = new Uint8Array(out);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.length, true);
    dv.setUint32(16, 0x4e4f534a, true);
    u8.set(jsonBytes, 20);
    var bo = 20 + jsonBytes.length;
    dv.setUint32(bo, binary.length, true);
    dv.setUint32(bo + 4, 0x004e4942, true);
    u8.set(binary, bo + 8);
    return new Blob([out], { type: "model/gltf-binary" });
  }

  async function forceSquarePng(blob) {
    var img = await loadImageFromBlob(blob);
    if (img.width === img.height) return blob;
    var side = Math.min(img.width, img.height);
    if (side < 1) return blob;
    var sx = Math.floor((img.width - side) / 2);
    var sy = Math.floor((img.height - side) / 2);
    var c = document.createElement("canvas");
    c.width = side; c.height = side;
    var ctx = c.getContext("2d", { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, side, side);
    return canvasToBlob(c);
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

      setStatus("Found " + bottleName + (overlayName ? " + " + overlayName : " (no overlay → fallback)") + "…");

      var bottleBlob = await zip.files[bottleName].async("blob");
      var bottleImg = await loadImageFromBlob(new Blob([bottleBlob], { type: "image/png" }));

      var overlayImg = null;
      if (overlayName) {
        var ob = await zip.files[overlayName].async("blob");
        overlayImg = await loadImageFromBlob(new Blob([ob], { type: "image/png" }));
      }

      var size = resolveTextureSize(bottleImg);
      setStatus("Texture size " + size + "×" + size + "…");

      var stems = Object.keys(SPLASH_STEMS);
      pendingFiles = {};
      var previews = [];
      var modelCount = 0;

      for (var i = 0; i < stems.length; i++) {
        var stem = stems[i];
        var rgb = SPLASH_STEMS[stem];
        setStatus("Building " + stem + " (" + (i + 1) + "/" + stems.length + ")…");

        var canvas = overlayImg
          ? composeWithOverlay(bottleImg, overlayImg, rgb, size)
          : fallbackComposite(bottleImg, rgb, size);

        var blob = await canvasToBlob(canvas);
        pendingFiles["textures/" + stem + ".png"] = blob;

        try {
          var glb = await makeItemGlb(blob, stem);
          pendingFiles["models/" + stem + ".glb"] = glb;
          modelCount++;
        } catch (me) {
          console.warn("potion GLB", stem, me);
        }

        if (previews.length < 6) {
          previews.push({ stem: stem, url: URL.createObjectURL(blob) });
        }
      }

      window.__bloxdPotionFiles = pendingFiles;

      setStatus(
        "Splash potions ready: " + stems.length + " tex + " + modelCount +
        " models → textures/ · " + size + "px"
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
      setStatus("Potions skipped: " + (e && e.message ? e.message : e) + " — convert still works.");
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
          var zip = this;
          var files = pendingFiles || window.__bloxdPotionFiles;
          if (files) {
            try {
              var keys = Object.keys(files);
              for (var i = 0; i < keys.length; i++) {
                zip.file(keys[i], files[keys[i]]);
              }
            } catch (_) {}
          }

          var pngNames = Object.keys(zip.files || {}).filter(function (n) {
            return !zip.files[n].dir && /\.png$/i.test(n);
          });

          if (!pngNames.length) {
            return origGen.apply(zip, arguments);
          }

          return (async function () {
            for (var i = 0; i < pngNames.length; i++) {
              var name = pngNames[i];
              try {
                var b = await zip.files[name].async("blob");
                var fixed = await forceSquarePng(new Blob([b], { type: "image/png" }));
                if (fixed !== b) zip.file(name, fixed);
              } catch (_) {}
            }
            return origGen.apply(zip, arguments);
          })();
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
            var label = (data && data.name) || (data && data.size ? "pack-" + data.size : "pack");
            p.then(function (zip) { processZip(zip, label); }).catch(function () {});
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
      drop.addEventListener("drop", function (e) {
        try {
          var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (f && typeof JSZip !== "undefined") {
            setStatus("Loading pack for potions…");
            JSZip.loadAsync(f).then(function (zip) { processZip(zip, f.name); });
          }
        } catch (_) {}
      }, true);
    }

    var input = $("pack-file");
    if (input && !input.__potionBound) {
      input.__potionBound = true;
      input.addEventListener("change", function () {
        try {
          var f = input.files && input.files[0];
          if (f && typeof JSZip !== "undefined") {
            setStatus("Loading pack for potions…");
            JSZip.loadAsync(f).then(function (zip) { processZip(zip, f.name); });
          }
        } catch (_) {}
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
