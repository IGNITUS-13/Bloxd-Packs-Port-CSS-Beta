(function () {
  // UNOFFICIAL CSS BETA — temporary public host for test links only.
  // Litterbox: files expire (~1 hour). Not an owned server.
  const LITTERBOX = "https://litterbox.catbox.moe/resources/internals/api.php";

  function $(id) { return document.getElementById(id); }

  async function uploadOne(file) {
    const fd = new FormData();
    fd.append("reqtype", "fileupload");
    fd.append("time", "1h");
    fd.append("fileToUpload", file, file.name);
    const res = await fetch(LITTERBOX, { method: "POST", body: fd });
    const text = (await res.text()).trim();
    if (!res.ok || !/^https?:\/\//i.test(text)) {
      throw new Error(text || ("HTTP " + res.status));
    }
    return text;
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
        li.innerHTML = "<code>" + file.name + "</code> → <a href=\"" + url + "\" target=\"_blank\" rel=\"noopener\">" + url + "</a>";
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
    status.textContent = "Done: " + ok + " ok, " + fail + " failed. Links expire (~1h). Beta only.";
  }

  function init() {
    const btn = $("css-upload-btn");
    if (btn) btn.addEventListener("click", onUpload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
