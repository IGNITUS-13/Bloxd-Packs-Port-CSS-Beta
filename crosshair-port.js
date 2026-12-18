/**
 * CSS Beta — extract crosshair from Java pack → Worker upload → Crosshair.css in output ZIP.
 */
(function () {
  var WORKER_URL = "https://bloxd-css-upload.ztglitchh-yt4125.workers.dev";

  var CROSSHAIR_PATHS = [
    /assets\/minecraft\/textures\/gui\/sprites\/hud\/crosshair\.png$/i,
    /textures\/gui\/sprites\/hud\/crosshair\.png$/i,
    /gui\/sprites\/hud\/crosshair\.png$/i,
    /textures\/gui\/crosshair\.png$/i,
    /\/crosshair\.png$/i,
  ];

  function getWorkerUrl() {
    try {
      var saved = localStorage.getItem("bloxd_css_worker_url");
      if (saved) return saved.replace(/\/$/, "");
    } catch (_) {}
    return WORKER_URL.replace(/\/$/, "");
  }

  function pathOf(name) {
    return String(name || "").replace(/\\/g, "/");
  }

  function findCrosshairEntry(zip) {
    var names = Object.keys(zip.files || {});
    for (var p = 0; p < CROSSHAIR_PATHS.length; p++) {
      var re = CROSSHAIR_PATHS[p];
      for (var i = 0; i < names.length; i++) {
        var n = pathOf(names[i]);
        if (zip.files[names[i]].dir) continue;
        if (re.test(n)) return names[i];
      }
    }
    return null;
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
      throw new Error("Worker bad JSON");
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
      "  background-image: url(\"" + imageUrl + "\") !important;",
      "  background-size: contain !important;",
      "  background-repeat: no-repeat !important;",
      "  background-position: center !important;",
      "  image-rendering: pixelated !important;",
      "}",
      "",
    ].join("\n");
  }

  // Hook JSZip generateAsync to inject Crosshair.css when we have a pending URL
  var pendingCss = null;
  var pendingUrl = null;
  var pendingStatus = "";

  function setStatus(msg) {
    pendingStatus = msg;
    var el = document.getElementById("css-crosshair-status");
    if (el) el.textContent = msg;
    var status = document.getElementById("status");
    if (status && msg) {
      // soft note; don't overwrite main convert status aggressively
    }
  }

  async function prepareCrosshairFromJavaZip(file) {
    pendingCss = null;
    pendingUrl = null;
    setStatus("Looking for crosshair in Java pack…");
    try {
      var zip = await JSZip.loadAsync(file);
      var entryName = findCrosshairEntry(zip);
      if (!entryName) {
        setStatus("No crosshair.png found in this Java pack (sprites/hud/crosshair.png).");
        return;
      }
      setStatus("Found " + entryName + " — uploading…");
      var blob = await zip.files[entryName].async("blob");
      // ensure png type
      if (!blob.type || blob.type === "application/octet-stream") {
        blob = new Blob([blob], { type: "image/png" });
      }
      var url = await uploadBlob(blob, "crosshair.png");
      pendingUrl = url;
      pendingCss = buildCrosshairCss(url);
      setStatus("Crosshair ready: " + url);
      var preview = document.getElementById("css-crosshair-preview");
      if (preview) {
        preview.src = url;
        preview.hidden = false;
      }
      var linkEl = document.getElementById("css-crosshair-link");
      if (linkEl) {
        linkEl.href = url;
        linkEl.textContent = url;
        linkEl.hidden = false;
      }
    } catch (e) {
      setStatus("Crosshair failed: " + (e && e.message ? e.message : e));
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

  function onPackFileChange() {
    var input = document.getElementById("pack-file");
    if (!input || !input.files || !input.files[0]) return;
    installZipHook();
    prepareCrosshairFromJavaZip(input.files[0]);
  }

  function init() {
    installZipHook();
    var input = document.getElementById("pack-file");
    if (input) {
      input.addEventListener("change", onPackFileChange);
    }
    var drop = document.getElementById("dropzone");
    if (drop) {
      drop.addEventListener("drop", function () {
        setTimeout(onPackFileChange, 100);
      });
    }
    // persist worker url default
    try {
      if (!localStorage.getItem("bloxd_css_worker_url")) {
        localStorage.setItem("bloxd_css_worker_url", WORKER_URL);
      }
    } catch (_) {}
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
