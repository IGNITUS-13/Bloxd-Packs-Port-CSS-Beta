/**
 * CSS Beta — best-effort crosshair port. NEVER blocks pack conversion.
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var pendingCss = null;
  var pendingUrl = null;
  var lastFileKey = "";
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
    for (var i = 0; i < names.length; i++) {
      var raw = names[i];
      if (zip.files[raw].dir) continue;
      var n = pathOf(raw).toLowerCase();
      if (/textures\/gui\/icons\.png$/.test(n) || /\/gui\/icons\.png$/.test(n)) {
        return raw;
      }
    }
    return null;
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

  async function cropCrosshairFromIcons(blob) {
    var img = await loadImageFromBlob(blob);
    var size = Math.min(16, img.width, img.height);
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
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

  async function prepareCrosshairFromJavaZip(file) {
    if (!file) {
      setStatus("Waiting for a Java pack…");
      return false;
    }
    var key = file.name + ":" + file.size + ":" + (file.lastModified || 0);
    if (busy) return false;
    if (key === lastFileKey && pendingCss) {
      setStatus("Crosshair ready: " + pendingUrl);
      return true;
    }
    busy = true;
    pendingCss = null;
    pendingUrl = null;
    setStatus("Looking for crosshair in " + file.name + "…");
    try {
      if (typeof JSZip === "undefined") throw new Error("JSZip not loaded");
      var zip = await JSZip.loadAsync(file);
      var entryName = findCrosshairEntry(zip);
      var blob = null;
      var sourceLabel = "";

      if (entryName) {
        sourceLabel = entryName;
        setStatus("Found " + entryName + " — uploading…");
        blob = await zip.files[entryName].async("blob");
        blob = new Blob([blob], { type: "image/png" });
      } else {
        var iconsName = findIconsEntry(zip);
        if (iconsName) {
          sourceLabel = iconsName + " (crop)";
          setStatus("No crosshair.png — cropping icons.png…");
          var iconsBlob = await zip.files[iconsName].async("blob");
          iconsBlob = new Blob([iconsBlob], { type: "image/png" });
          blob = await cropCrosshairFromIcons(iconsBlob);
        }
      }

      if (!blob) {
        setStatus("No crosshair in this pack (optional). Convert still works.");
        lastFileKey = key;
        busy = false;
        return false;
      }

      setStatus("Uploading crosshair…");
      var url = await uploadBlob(blob, "crosshair.png");
      pendingUrl = url;
      pendingCss = buildCrosshairCss(url);
      lastFileKey = key;
      setStatus("Crosshair ready: " + url);
      showPreview(url);
      busy = false;
      return true;
    } catch (e) {
      setStatus(
        "Crosshair skipped: " +
          (e && e.message ? e.message : e) +
          " — convert still works."
      );
      busy = false;
      return false;
    }
  }

  function installZipHook() {
    if (!window.JSZip || !JSZip.prototype || JSZip.prototype.__crosshairHooked) return;
    var proto = JSZip.prototype;
    var orig = proto.generateAsync;
    if (typeof orig !== "function") return;
    proto.generateAsync = function (options) {
      try {
        if (pendingCss) {
          this.file("css/Crosshair.css", pendingCss);
          this.file("Crosshair.css", pendingCss);
        }
      } catch (_) {}
      return orig.apply(this, arguments);
    };
    proto.__crosshairHooked = true;
  }

  function currentPackFile() {
    var input = $("pack-file");
    if (input && input.files && input.files[0]) return input.files[0];
    return null;
  }

  function triggerFromInput() {
    installZipHook();
    var f = currentPackFile();
    if (f) prepareCrosshairFromJavaZip(f);
  }

  function init() {
    try {
      if (!localStorage.getItem("bloxd_css_worker_url")) {
        localStorage.setItem("bloxd_css_worker_url", WORKER_URL);
      }
    } catch (_) {}

    installZipHook();
    setTimeout(installZipHook, 0);
    setTimeout(installZipHook, 500);

    var input = $("pack-file");
    if (input) input.addEventListener("change", triggerFromInput);

    var drop = $("dropzone");
    if (drop) {
      drop.addEventListener(
        "drop",
        function () {
          setTimeout(triggerFromInput, 100);
          setTimeout(triggerFromInput, 400);
        },
        true
      );
    }

    // Do NOT preventDefault on convert — only kick off crosshair in background
    var form = $("porter-form");
    if (form) {
      form.addEventListener(
        "submit",
        function () {
          installZipHook();
          var f = currentPackFile();
          if (f && !pendingCss && !busy) prepareCrosshairFromJavaZip(f);
        },
        true
      );
    }

    var btn = $("convert-btn");
    if (btn) {
      btn.addEventListener("click", function () {
        installZipHook();
        var f = currentPackFile();
        if (f && !pendingCss && !busy) prepareCrosshairFromJavaZip(f);
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
