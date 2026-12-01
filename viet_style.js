/* Xưng hô kiểu Việt cho bản dịch sang tiếng Việt – chuyển từ app/viet_style.py của bản máy tính.
   Máy dịch dịch TỪNG CÂU nên hay sai xưng hô:
     "My grandmother is 80." + "She still goes to the market." -> "Cô vẫn đi chợ"  (đúng: "Bà vẫn đi chợ")
   1. PronounContext: nhớ người vừa được nhắc tới (bà, sếp, em trai…) để dịch he/she ở câu sau cho đúng.
   2. applyAddress(): đổi cặp "tôi – bạn" theo quan hệ thật (anh – em, chị – em, cháu – bác…).
   Ghi chú: \b của JavaScript không hiểu chữ có dấu, nên ranh giới từ tiếng Việt viết bằng \p{L} (cờ u). */
"use strict";
(function (root) {
  const W = "\\p{L}\\p{N}_";
  // (đầu chuỗi | ký tự không phải chữ) + TỪ + (không có chữ phía sau)
  const word = (alt, flags) => new RegExp(`(^|[^${W}])(${alt})(?![${W}])`, flags || "gu");
  const cap = (s, like) => (like && like[0] !== like[0].toLowerCase() ? s[0].toUpperCase() + s.slice(1) : s);
  const before = (str, off) => str.slice(Math.max(0, off - 12), off).toLowerCase();

  const KIN = [
    ["grand(?:mother|ma|mom|mum)|granny|nana", "f", "bà"],
    ["grand(?:father|pa|dad)|grandpa", "m", "ông"],
    ["old (?:lady|woman)|elderly (?:lady|woman)", "f", "bà ấy"],
    ["old man|elderly man", "m", "ông ấy"],
    ["mother|mom|mum|mommy|mummy", "f", "mẹ"],
    ["father|dad|daddy", "m", "bố"],
    ["(?:little|younger|baby) brother", "m", "em ấy"],
    ["(?:little|younger|baby) sister", "f", "em ấy"],
    ["(?:older|elder|big) brother", "m", "anh ấy"],
    ["(?:older|elder|big) sister", "f", "chị ấy"],
    ["son|boy|little boy", "m", "thằng bé"],
    ["daughter|girl|little girl", "f", "con bé"],
    ["baby|kid|child", "x", "bé"],
    ["uncle", "m", "chú ấy"],
    ["aunt|auntie", "f", "cô ấy"],
    ["boss|manager|director|supervisor", "x", "sếp"],
    ["(?:male )?teacher|professor", "x", "thầy"],
    ["doctor", "x", "bác sĩ"],
    ["husband", "m", "anh ấy"],
    ["wife", "f", "cô ấy"],
  ].map(([p, g, vi]) => [new RegExp(`\\b(?:my|our|his|her|their|the|a|an|your)\\s+(?:\\w+\\s+)?(?:${p})\\b`, "gi"), g, vi]);
  const HE = /\b(he|him|his|himself)\b/i;
  const SHE = /\b(she|her|hers|herself)\b/i;
  const VI_M = word("anh ấy|ông ấy|anh ta|ông ta|cậu ấy", "giu");
  const VI_F = word("cô ấy|chị ấy|bà ấy|cô ta|chị ta", "giu");
  const START_M = /^(Anh|Ông|Cậu)\s+(?!ấy)/u;
  const START_F = /^(Cô|Chị)\s+(?!ấy)/u;
  const BARE_M = new RegExp(`(^|[^${W}])(anh|ông)(?![${W}])(?!\\s+(?:ấy|ta|trai|em|bà|chị)(?![${W}]))`, "gu");
  const BARE_F = new RegExp(`(^|[^${W}])(cô|chị)(?![${W}])(?!\\s+(?:ấy|ta|gái|em|anh|giáo)(?![${W}]))`, "gu");

  class PronounContext {
    constructor() { this.ref = {}; }
    clear() { this.ref = {}; }
    remember(en) {
      let last = null;
      for (const [rx, g, vi] of KIN) {
        rx.lastIndex = 0;
        let m;
        while ((m = rx.exec(en || ""))) if (!last || m.index >= last[0]) last = [m.index, g, vi];
      }
      if (!last) return;
      let [, g, vi] = last;
      if (g === "x") {
        g = SHE.test(en) && !HE.test(en) ? "f" : HE.test(en) ? "m" : null;
        if (g) this.ref[g] = vi; else this.ref.m = this.ref.f = vi;
      } else this.ref[g] = vi;
    }
    adjust(en, vi) {
      if (!vi) return vi;
      if (KIN.some(([rx]) => { rx.lastIndex = 0; return rx.test(en || ""); })) return vi;
      let out = vi;
      if (SHE.test(en || "") && this.ref.f) {
        const t = this.ref.f;
        out = out.replace(VI_F, (m, p, w) => p + cap(t, w));
        out = out.replace(START_F, (m, w) => cap(t, w) + " ");
        if (t !== "cô ấy" && t !== "chị ấy") out = out.replace(BARE_F, (m, p, w) => p + t);
      }
      if (HE.test(en || "") && this.ref.m) {
        const t = this.ref.m;
        out = out.replace(VI_M, (m, p, w) => p + cap(t, w));
        out = out.replace(START_M, (m, w) => cap(t, w) + " ");
        if (t !== "anh ấy") {
          out = out.replace(BARE_M, (m, p, w, off, str) => (before(str, off + p.length).endsWith("tiếng ") ? m : p + t));
        }
      }
      return out;
    }
  }

  // Người nước ngoài xưng là gì – gọi tôi là gì
  const ADDRESS_STYLES = {
    "tôi – bạn (mặc định)": ["tôi", "bạn"],
    "anh – em (người nói là nam, lớn tuổi hơn)": ["anh", "em"],
    "chị – em (người nói là nữ, lớn tuổi hơn)": ["chị", "em"],
    "em – anh (người nói nhỏ tuổi hơn, tôi là nam)": ["em", "anh"],
    "em – chị (người nói nhỏ tuổi hơn, tôi là nữ)": ["em", "chị"],
    "cháu – bác (tôi lớn tuổi)": ["cháu", "bác"],
    "chú – cháu (người nói là chú, tôi nhỏ tuổi)": ["chú", "cháu"],
    "cô – cháu (người nói là cô, tôi nhỏ tuổi)": ["cô", "cháu"],
    "tôi – ông/bà (lịch sự, trang trọng)": ["tôi", "quý vị"],
    "mình – cậu (bạn bè thân)": ["mình", "cậu"],
  };
  const DEFAULT_STYLE = "tôi – bạn (mặc định)";
  const FRIEND_AFTER = `(?!\\s+(?:bè|trai|gái|học|thân|đời|cùng|đồng|hữu|cũ|tốt|thời|của tôi|của mình)(?![${W}]))`;
  const NOT_BEFORE_BAN = ["người ", "những ", "nhiều ", "vài ", "mấy ", "kết ", "làm "];
  const RX_CAC_BAN = new RegExp(`(^|[^${W}])([Cc])ác bạn(?![${W}])${FRIEND_AFTER}`, "gu");
  const RX_BAN = new RegExp(`(^|[^${W}])([Bb]ạn)(?![${W}])${FRIEND_AFTER}`, "gu");
  const RX_TOI = word("[Tt]ôi");

  function applyAddress(vi, style) {
    if (!vi || !ADDRESS_STYLES[style] || style === DEFAULT_STYLE) return vi;
    const [me, you] = ADDRESS_STYLES[style];
    let out = vi.replace(RX_CAC_BAN, (m, p, c) => `${p}${c}ác ${you}`);
    out = out.replace(RX_BAN, (m, p, w, off, str) => {
      const b = before(str, off + p.length);
      return NOT_BEFORE_BAN.some(x => b.endsWith(x)) ? m : p + cap(you, w);
    });
    out = out.replace(RX_TOI, (m, p, w, off, str) => (before(str, off + p.length).endsWith("chúng ") ? m : p + cap(me, w)));
    return out;
  }

  root.VietStyle = { PronounContext, applyAddress, ADDRESS_STYLES, DEFAULT_STYLE };
})(typeof window !== "undefined" ? window : globalThis);
