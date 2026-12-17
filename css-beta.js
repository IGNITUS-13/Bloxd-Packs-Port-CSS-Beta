(function () {
  // UNOFFICIAL CSS BETA
  // Browser CORS blocks freeimage.host + catbox from GitHub Pages (Failed to fetch).
  // ImgBB allows Access-Control-Allow-Origin: * → works from the page with a free API key.

  function $(id) { return document.getElementById(id); }

  function safeName(name) {
    return String(name || "image.png").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "image.png";
  }

  const KEY_STORAGE = "bloxd_css_beta_imgbb_key";

  function getImgbbKey() {
    const input = $("css-imgbb-key");
    let key = input && input.value ? String(input.value).trim() : "";
    if (!key) {
      try { key = localStorage.getItem(KEY_STORAGE) || ""; } catch (_) {}
    }
    if (key) {
      try { localStorage.setItem(KEY_STORAGE, key); } catch (_) {}
      if (input && !input.value) input.value = key;
    }
    return key;
  }

  /** ImgBB — CORS OK from browser; permanent direct image URL */
  async function tryImgbb(file) {
    const key = getImgbbKey();
    if (!key) {
      throw new Error("imgbb: paste your free API key above (api.imgbb.com)");
    }
    const fd = new FormData();
    fd.append("image", file, safeName(file.name));
    fd.append("name", safeName(file.name).replace(/\.png$/i, ""));
    const res = await fetch("https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key), {
      method: "POST",
      body: fd
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("imgbb: bad JSON");
    }
    if (!json || !json.success || !json.data) {
      const msg =
        (json && json.error && json.error.message) ||
        (json && json.status_txt) ||
        text.slice(0, 120);
      throw new Error("imgbb: " + msg);
    }
    const url = json.data.display_url || json.data.url || (json.data.image && json.data.image.url);
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error("imgbb: no image url");
    }
    return url;
  }

  // May fail in browser due to CORS — kept as optional attempt
  async function tryFreeimage(file) {
    const fd = new FormData();
    fd.append("key", "6d207e02198a847aa98d0a2a901485a5");
    fd.append("action", "upload");
    fd.append("source", file, safeName(file.name));
    fd.append("format", "json");
    const res = await fetch("https://freeimage.host/api/1/upload", { method: "POST", body: fd });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("freeimage: bad JSON");
    }
    if (!json || json.status_code !== 200) {
      throw new Error("freeimage: " + ((json && json.error && json.error.message) || "fail"));
    }
    const url = (json.image && json.image.url) || null;
    if (!url) throw new Error("freeimage: no url");
    return url;
  }

  async function uploadOne(file) {
    const errors = [];
    for (const fn of [tryImgbb, tryFreeimage]) {
      try {
        return await fn(file);
      } catch (e) {
        errors.push(e && e.message ? e.message : String(e));
      }
    }
    throw new Error(errors.join(" | "));
  }

  async function onUpload() {
    const input = $("css-images");
    const status = $("css-upload-status");
    const list = $("css-link-list");
    const dump = $("css-link-dump");
    if (!input || !input.files || !input.files.length) {
      status.textContent = "Choose one or more images first.";
      return;
    }
    if (!getImgbbKey()) {
      status.textContent = "Add a free ImgBB API key first (link above the field). Required because browsers block other hosts (CORS).";
      return;
    }
    status.textContent = "Uploading " + input.files.length + " file(s) to ImgBB…";
    list.innerHTML = "";
    const lines = [];
    let ok = 0, fail = 0;
    for (const file of input.files) {
      try {
        const url = await uploadOne(file);
        ok++;
        const host = /ibb\.co|imgbb/i.test(url)
          ? " (ImgBB · permanent · CSS-ready)"
          : /iili\.io/i.test(url)
            ? " (iili.io · permanent)"
            : "";
        const li = document.createElement("li");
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
        const li = document.createElement("li");
        li.textContent = file.name + " — failed: " + (e && e.message ? e.message : e);
        list.appendChild(li);
      }
    }
    dump.value = lines.join("\n");
    status.textContent =
      "Done: " + ok + " ok, " + fail + " failed." +
      (fail ? " Check API key at api.imgbb.com if ImgBB rejected it." : "");
  }

  function init() {
    const btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
    const keyInput = $("css-imgbb-key");
    if (keyInput) {
      try {
        const saved = localStorage.getItem(KEY_STORAGE);
        if (saved) keyInput.value = saved;
      } catch (_) {}
      keyInput.addEventListener("change", function () {
        try { localStorage.setItem(KEY_STORAGE, keyInput.value.trim()); } catch (_) {}
      });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
