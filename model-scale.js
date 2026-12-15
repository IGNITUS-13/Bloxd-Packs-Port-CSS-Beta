(function () {
  function getScale() {
    var el = document.getElementById("model-scale");
    var v = el ? parseInt(el.value, 10) : 2;
    if (!v || v < 1) v = 2;
    if (v > 4) v = 4;
    return v;
  }

  async function rescaleGlb(blob) {
    try {
      if (!(blob instanceof Blob)) blob = new Blob([blob]);
      var buf = await blob.arrayBuffer();
      var dv = new DataView(buf);
      if (dv.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) return blob;
      var o = 12;
      var jsonLen = dv.getUint32(o, true); o += 4;
      var jsonType = dv.getUint32(o, true); o += 4;
      if (jsonType !== 0x4e4f534a) return blob;
      if (o + jsonLen > buf.byteLength) return blob;
      var jsonBytes = new Uint8Array(buf, o, jsonLen); o += jsonLen;
      var jsonText = new TextDecoder().decode(jsonBytes).replace(/\0+$/, "");
      var gltf;
      try { gltf = JSON.parse(jsonText); } catch (e) { return blob; }
      if (!gltf.nodes || !gltf.nodes[0]) return blob;

      var ms = getScale();
      var base = [13.5, 13.5, 34.4];
      gltf.nodes[0].scale = [base[0] / ms, base[1] / ms, base[2] / ms];

      var jsonOut = new TextEncoder().encode(JSON.stringify(gltf));
      var jp = (4 - (jsonOut.length % 4)) % 4;
      if (jp) {
        var n = new Uint8Array(jsonOut.length + jp);
        n.fill(0x20);
        n.set(jsonOut);
        jsonOut = n;
      }

      var binData = new Uint8Array(0);
      if (o + 8 <= buf.byteLength) {
        var binLen = dv.getUint32(o, true); o += 4;
        var binType = dv.getUint32(o, true); o += 4;
        if (binType === 0x004e4942 && o + binLen <= buf.byteLength) {
          binData = new Uint8Array(buf, o, binLen);
        }
      }
      var bp = (4 - (binData.length % 4)) % 4;
      var binPadded = new Uint8Array(binData.length + bp);
      binPadded.set(binData);

      var total = 12 + 8 + jsonOut.length + 8 + binPadded.length;
      var out = new ArrayBuffer(total);
      var odv = new DataView(out);
      var p = 0;
      odv.setUint32(p, 0x46546c67, true); p += 4;
      odv.setUint32(p, 2, true); p += 4;
      odv.setUint32(p, total, true); p += 4;
      odv.setUint32(p, jsonOut.length, true); p += 4;
      odv.setUint32(p, 0x4e4f534a, true); p += 4;
      new Uint8Array(out, p, jsonOut.length).set(jsonOut); p += jsonOut.length;
      odv.setUint32(p, binPadded.length, true); p += 4;
      odv.setUint32(p, 0x004e4942, true); p += 4;
      new Uint8Array(out, p, binPadded.length).set(binPadded);

      return new Blob([out], { type: "model/gltf-binary" });
    } catch (e) {
      console.warn("model-scale", e);
      return blob instanceof Blob ? blob : new Blob([blob]);
    }
  }

  function hook() {
    if (!window.JSZip) {
      setTimeout(hook, 25);
      return;
    }
    var proto = JSZip.prototype;
    if (proto.__scaleHooked) return;
    proto.__scaleHooked = true;
    var orig = proto.file;
    proto.file = function (name, data, opts) {
      if (typeof name === "string" && name.indexOf("models/") === 0 && /\.glb$/i.test(name) && data != null) {
        var promise = Promise.resolve(data).then(function (d) {
          var b = d instanceof Blob ? d : new Blob([d]);
          return rescaleGlb(b);
        });
        return orig.call(this, name, promise, opts);
      }
      return orig.apply(this, arguments);
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hook);
  } else {
    hook();
  }
})();
