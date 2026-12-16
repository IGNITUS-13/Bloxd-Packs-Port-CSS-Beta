(function () {
  // UNOFFICIAL CSS BETA — OnlyFiles first (expire=0 forever), then Catbox.

  function $(id) { return document.getElementById(id); }

  function safeName(name) {
    return String(name || "image.png").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "image.png";
  }

  /** OnlyFiles — expire=0 means Forever (best-effort permanent) */
  async function tryOnlyFiles(file) {
    const fd = new FormData();
    fd.append("file", file, safeName(file.name));
    fd.append("expire", "0");
    const res = await fetch("https://api.onlyfiles.com/v1/upload", { method: "POST", body: fd });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch (_) {
      throw new Error("onlyfiles: bad JSON");
    }
    if (!json || json.status !== true || !json.data || !json.data.file) {
      const msg = json && json.error && json.error.message ? json.error.message : text.slice(0, 120);
      throw new Error("onlyfiles: " + msg);
    }
    const full = json.data.file.url && json.data.file.url.full;
    const id = json.data.file.metadata && json.data.file.metadata.id;
    const name = (json.data.file.metadata && json.data.file.metadata.name) || safeName(file.name);
    if (!full) throw new Error("onlyfiles: no url in response");

    // Page URL is HTML; pull direct /dl/ image URL for CSS
    try {
      const page = await fetch(full);
      const html = await page.text();
      const m = html.match(/https?:\/\/onlyfiles\.com\/dl\/[^"'\s]+/i);
      if (m && m[0]) return m[0];
    } catch (_) {}

    // Fallback construct if page parse fails
    if (id) return "https://onlyfiles.com/" + id + "/" + encodeURIComponent(name);
    return full;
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
    for (const fn of [tryOnlyFiles, tryCatbox]) {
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
    status.textContent = "Uploading " + input.files.length + " file(s) to OnlyFiles…";
    list.innerHTML = "";
    const lines = [];
    let ok = 0, fail = 0;
    for (const file of input.files) {
      try {
        const url = await uploadOne(file);
        ok++;
        const host = /onlyfiles\.com/i.test(url)
          ? " (OnlyFiles · Forever)"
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
      "Done: " + ok + " ok, " + fail + " failed. OnlyFiles expire=0 (Forever)." +
      (fail ? " If blocked, try again or use Catbox fallback." : "");
  }

  function init() {
    const btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
