/**
 * Bloxd CSS Beta — upload proxy Worker
 * freeimage.host blocks many Cloudflare IPs → use ImgBB secret (set once).
 * Dashboard: Worker → Settings → Variables → IMGBB_KEY (Encrypt)
 */

const ALLOW_ORIGINS = [
  "https://ignitus-13.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
];

function corsHeaders(origin) {
  const allow =
    origin && ALLOW_ORIGINS.some((o) => origin === o || origin.startsWith(o))
      ? origin
      : ALLOW_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin),
    },
  });
}

async function uploadImgbb(file, key) {
  const fd = new FormData();
  fd.append("image", file, file.name || "image.png");
  const res = await fetch(
    "https://api.imgbb.com/1/upload?key=" + encodeURIComponent(key),
    { method: "POST", body: fd }
  );
  const data = await res.json();
  if (!data || !data.success || !data.data) {
    const msg =
      (data && data.error && data.error.message) ||
      (data && data.status_txt) ||
      "imgbb upload failed";
    throw new Error(msg);
  }
  const url = data.data.display_url || data.data.url;
  if (!url) throw new Error("imgbb: no url");
  return url;
}

async function uploadFreeimage(file) {
  const fd = new FormData();
  fd.append("key", "6d207e02198a847aa98d0a2a901485a5");
  fd.append("action", "upload");
  fd.append("source", file, file.name || "image.png");
  fd.append("format", "json");
  const res = await fetch("https://freeimage.host/api/1/upload", {
    method: "POST",
    body: fd,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("freeimage: " + text.slice(0, 120));
  }
  if (!data || data.status_code !== 200) {
    const msg =
      (data && data.error && data.error.message) ||
      (data && data.status_txt) ||
      text.slice(0, 120);
    throw new Error(String(msg));
  }
  const url =
    (data.image && data.image.url) ||
    (data.image && data.image.image && data.image.image.url);
  if (!url) throw new Error("freeimage: no url");
  return url;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method === "GET") {
      return json(
        {
          ok: true,
          service: "bloxd-css-upload-proxy",
          has_imgbb: !!(env && env.IMGBB_KEY),
          usage: "POST multipart field 'file' or 'image'",
        },
        200,
        origin
      );
    }

    if (request.method !== "POST") {
      return json({ ok: false, error: "POST only" }, 405, origin);
    }

    try {
      const form = await request.formData();
      const file = form.get("file") || form.get("image") || form.get("source");
      if (!file || typeof file === "string") {
        return json({ ok: false, error: "Missing file field" }, 400, origin);
      }
      if (file.size && file.size > 8 * 1024 * 1024) {
        return json({ ok: false, error: "File too large (max 8MB)" }, 400, origin);
      }

      const errors = [];
      if (env && env.IMGBB_KEY) {
        try {
          const url = await uploadImgbb(file, env.IMGBB_KEY);
          return json({ ok: true, url, host: "imgbb" }, 200, origin);
        } catch (e) {
          errors.push("imgbb: " + (e.message || e));
        }
      } else {
        errors.push("imgbb: IMGBB_KEY secret not set on Worker");
      }

      try {
        const url = await uploadFreeimage(file);
        return json({ ok: true, url, host: "freeimage" }, 200, origin);
      } catch (e) {
        errors.push("freeimage: " + (e.message || e));
      }

      return json({ ok: false, error: errors.join(" | ") }, 502, origin);
    } catch (e) {
      return json(
        { ok: false, error: e && e.message ? e.message : String(e) },
        502,
        origin
      );
    }
  },
};
