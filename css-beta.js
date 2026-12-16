(function () {
  // UNOFFICIAL CSS BETA
  // Bloxd CSS needs a *direct image* URL (Content-Type: image/*).
  // OnlyFiles page links (onlyfiles.com/id/name.png) are HTML → broken in CSS.
  // Catbox returns https://files.catbox.moe/... which is a real image (permanent).

  function $(id) { return document.getElementById(id); }

  function safeName(name) {
    return String(name || "image.png").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "image.png";
  }

  /** Permanent direct image URL — works in Bloxd CSS */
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

  async function tryTmpfiles(file) {
    const fd = new FormData();
    fd.append("file", file, safeName(file.name));
    const res = await fetch("https://tmpfiles.org/api/v1/upload", { method: "POST", body: fd });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("tmpfiles: bad response");
    }
    if (!json || json.status !== "success" || !json.data || !json.data.url) {
      throw new Error("tmpfiles: " + (json && json.message ? json.message : text.slice(0, 120)));
    }
    let url = String(json.data.url).replace("http://", "https://");
    if (url.indexOf("tmpfiles.org/dl/") === -1) {
      url = url.replace("tmpfiles.org/", "tmpfiles.org/dl/");
    }
    return url;
  }

  async function uploadOne(file) {
    const errors = [];
    for (const fn of [tryCatbox, tryTmpfiles]) {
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
    status.textContent = "Uploading " + input.files.length + " file(s) to Catbox…";
    list.innerHTML = "";
    const lines = [];
    let ok = 0, fail = 0;
    for (const file of input.files) {
      try {
        const url = await uploadOne(file);
        ok++;
        const host = /catbox\.moe/i.test(url)
          ? " (Catbox · permanent · CSS-ready)"
          : " (temporary fallback)";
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
      "Done: " + ok + " ok, " + fail + " failed. Use files.catbox.moe links in Bloxd CSS." +
      (fail ? " If Catbox is blocked, upload on catbox.moe manually." : "");
  }

  function init() {
    const btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
