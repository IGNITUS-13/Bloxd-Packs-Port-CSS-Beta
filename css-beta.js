(function () {
  // UNOFFICIAL CSS BETA — temporary public hosts for test links only.
  // Not an owned server. Links expire.

  function $(id) { return document.getElementById(id); }

  function safeName(name) {
    return String(name || "image.png").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "image.png";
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
    // Page URL → direct download URL
    let url = String(json.data.url);
    url = url.replace("http://", "https://");
    if (url.indexOf("tmpfiles.org/dl/") === -1) {
      url = url.replace("tmpfiles.org/", "tmpfiles.org/dl/");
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

  async function tryLitterbox(file) {
    const fd = new FormData();
    fd.append("reqtype", "fileupload");
    fd.append("time", "1h");
    fd.append("fileToUpload", file, safeName(file.name));
    const res = await fetch("https://litterbox.catbox.moe/resources/internals/api.php", {
      method: "POST",
      body: fd
    });
    const text = (await res.text()).trim();
    if (!res.ok || !/^https?:\/\//i.test(text)) {
      throw new Error("litterbox: " + (text || ("HTTP " + res.status)));
    }
    return text;
  }

  async function uploadOne(file) {
    const errors = [];
    for (const fn of [tryTmpfiles, tryCatbox, tryLitterbox]) {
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
    status.textContent = "Uploading " + input.files.length + " file(s)…";
    list.innerHTML = "";
    const lines = [];
    let ok = 0, fail = 0;
    for (const file of input.files) {
      try {
        const url = await uploadOne(file);
        ok++;
        const li = document.createElement("li");
        li.innerHTML =
          "<code>" +
          file.name +
          "</code> → <a href=\"" +
          url +
          "\" target=\"_blank\" rel=\"noopener\">" +
          url +
          "</a>";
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
      "Done: " + ok + " ok, " + fail + " failed. Temp links only (beta)." +
      (fail ? " If all fail, the host blocked the browser (CORS). Upload manually on catbox.moe and paste the URL." : "");
  }

  function init() {
    const btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
