(function () {
  // UNOFFICIAL CSS BETA
  // Bloxd CSS needs direct image URLs. freeimage.host → https://iili.io/….png (same host Bloxd packs use).

  function $(id) { return document.getElementById(id); }

  function safeName(name) {
    return String(name || "image.png").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "image.png";
  }

  // Public freeimage.host API key (guest uploads → iili.io)
  const FREEIMAGE_KEY = "6d207e02198a847aa98d0a2a901485a5";

  /** Permanent iili.io direct image — preferred for Bloxd CSS */
  async function tryFreeimage(file) {
    const fd = new FormData();
    fd.append("key", FREEIMAGE_KEY);
    fd.append("action", "upload");
    fd.append("source", file, safeName(file.name));
    fd.append("format", "json");
    const res = await fetch("https://freeimage.host/api/1/upload", { method: "POST", body: fd });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("freeimage: bad JSON " + text.slice(0, 80));
    }
    if (!json || json.status_code !== 200) {
      const msg =
        (json && json.error && json.error.message) ||
        (json && json.status_txt) ||
        text.slice(0, 120);
      throw new Error("freeimage: " + msg);
    }
    const url =
      (json.image && json.image.url) ||
      (json.image && json.image.image && json.image.image.url) ||
      null;
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error("freeimage: no image url in response");
    }
    return url;
  }

  async function tryCatbox(file) {
    const fd = new FormData();
    fd.append("reqtype", "fileupload");
    fd.append("fileToUpload", file, safeName(file.name));
    const res = await fetch("https://catbox.moe/user/api.php", { method: "POST", body: fd });
    const text = (await res.text()).trim();
    if (!res.ok || !/^https?:\/\//i.test(text)) {
      throw new Error("catbox: " + (text || ("HTTP " + res.status)));
    }
    return text;
  }

  async function uploadOne(file) {
    const errors = [];
    for (const fn of [tryFreeimage, tryCatbox]) {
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
    status.textContent = "Uploading " + input.files.length + " file(s) to freeimage.host…";
    list.innerHTML = "";
    const lines = [];
    let ok = 0, fail = 0;
    for (const file of input.files) {
      try {
        const url = await uploadOne(file);
        ok++;
        const host = /iili\.io/i.test(url)
          ? " (iili.io · permanent · CSS-ready)"
          : /catbox\.moe/i.test(url)
            ? " (Catbox fallback)"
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
      "Done: " + ok + " ok, " + fail + " failed. Prefer https://iili.io/… links for Bloxd CSS." +
      (fail ? " If upload fails, check console or try again." : "");
  }

  function init() {
    const btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
