(function () {
  // UNOFFICIAL CSS BETA
  // Prefer Cloudflare Worker proxy → freeimage → iili.io (no user API key).
  // Set WORKER_URL after: cd worker && wrangler deploy

  // ← paste your workers.dev URL here after deploy:
  var WORKER_URL = ""; // e.g. "https://bloxd-css-upload.YOUR_SUBDOMAIN.workers.dev"

  function $(id) { return document.getElementById(id); }

  function safeName(name) {
    return String(name || "image.png").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "image.png";
  }

  function getWorkerUrl() {
    var input = $("css-worker-url");
    var url = (input && input.value && input.value.trim()) || WORKER_URL || "";
    if (!url) {
      try { url = localStorage.getItem("bloxd_css_worker_url") || ""; } catch (_) {}
    }
    if (url) {
      try { localStorage.setItem("bloxd_css_worker_url", url); } catch (_) {}
      if (input && !input.value) input.value = url;
    }
    return url.replace(/\/$/, "");
  }

  async function tryWorker(file) {
    var base = getWorkerUrl();
    if (!base) throw new Error("worker: set Worker URL (deploy worker/ then paste workers.dev link)");
    var fd = new FormData();
    fd.append("file", file, safeName(file.name));
    var res = await fetch(base + "/", { method: "POST", body: fd });
    var text = await res.text();
    var json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("worker: bad JSON " + text.slice(0, 80));
    }
    if (!json || !json.ok || !json.url) {
      throw new Error("worker: " + (json && json.error ? json.error : text.slice(0, 120)));
    }
    return json.url;
  }

  var KEY_STORAGE = "bloxd_css_beta_imgbb_key";
  function getImgbbKey() {
    var input = $("css-imgbb-key");
    var key = input && input.value ? String(input.value).trim() : "";
    if (!key) {
      try { key = localStorage.getItem(KEY_STORAGE) || ""; } catch (_) {}
    }
    if (key) {
      try { localStorage.setItem(KEY_STORAGE, key); } catch (_) {}
      if (input && !input.value) input.value = key;
    }
    return key;
  }

  async function tryImgbb(file) {
    var key = getImgbbKey();
    if (!key) throw new Error("imgbb: no key");
    var fd = new FormData();
    fd.append("image", file, safeName(file.name));
    var res = await fetch("https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key), {
      method: "POST",
      body: fd
    });
    var text = await res.text();
    var json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("imgbb: bad JSON");
    }
    if (!json || !json.success || !json.data) {
      throw new Error("imgbb: " + ((json && json.error && json.error.message) || "fail"));
    }
    return json.data.display_url || json.data.url;
  }

  async function uploadOne(file) {
    var errors = [];
    var fns = [tryWorker];
    if (getImgbbKey()) fns.push(tryImgbb);
    for (var i = 0; i < fns.length; i++) {
      try {
        return await fns[i](file);
      } catch (e) {
        errors.push(e && e.message ? e.message : String(e));
      }
    }
    throw new Error(errors.join(" | "));
  }

  async function onUpload() {
    var input = $("css-images");
    var status = $("css-upload-status");
    var list = $("css-link-list");
    var dump = $("css-link-dump");
    if (!input || !input.files || !input.files.length) {
      status.textContent = "Choose one or more images first.";
      return;
    }
    if (!getWorkerUrl() && !getImgbbKey()) {
      status.textContent =
        "Deploy the Worker (see worker/README.md) and paste the workers.dev URL, or use an ImgBB key as fallback.";
      return;
    }
    status.textContent = "Uploading " + input.files.length + " file(s)…";
    list.innerHTML = "";
    var lines = [];
    var ok = 0, fail = 0;
    for (var j = 0; j < input.files.length; j++) {
      var file = input.files[j];
      try {
        var url = await uploadOne(file);
        ok++;
        var host = /iili\.io/i.test(url)
          ? " (iili.io · permanent)"
          : /ibb\.co|imgbb/i.test(url)
            ? " (ImgBB · permanent)"
            : "";
        var li = document.createElement("li");
        li.innerHTML =
          "<code>" +
          file.name +
          "</code> → <a href=\"" +
          url +
          "\" target=\"_blank\" rel=\"noopener\">" +
          url +
          "</a>" +
          host;
        list.appendChild(li);
        lines.push(file.name + " " + url);
      } catch (e) {
        fail++;
        var li2 = document.createElement("li");
        li2.textContent = file.name + " — failed: " + (e && e.message ? e.message : e);
        list.appendChild(li2);
      }
    }
    dump.value = lines.join("\n");
    status.textContent = "Done: " + ok + " ok, " + fail + " failed.";
  }

  function init() {
    var btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
    var keyInput = $("css-imgbb-key");
    if (keyInput) {
      try {
        var saved = localStorage.getItem(KEY_STORAGE);
        if (saved) keyInput.value = saved;
      } catch (_) {}
    }
    var wInput = $("css-worker-url");
    if (wInput) {
      try {
        var w = localStorage.getItem("bloxd_css_worker_url");
        if (w) wInput.value = w;
      } catch (_) {}
      wInput.addEventListener("change", function () {
        try {
          localStorage.setItem("bloxd_css_worker_url", wInput.value.trim());
        } catch (_) {}
      });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
