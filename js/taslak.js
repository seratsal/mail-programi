/* Outlook taslak dosyası üretici (.msg ve .eml). Tamamen tarayıcıda çalışır, hiçbir veri dışarı gitmez.
 *
 * mail = {
 *   konu: string, html: string,
 *   gonderen?: { ad?: string, mail: string },
 *   kime|cc|bcc: [{ ad?: string, mail: string }],
 *   ekler: [{ ad: string, tur?: string, veri: Uint8Array, cid?: string }]   // cid varsa gövdeye gömülü resim
 * }
 */
(function (global) {
  'use strict';

  const utf8 = (s) => new TextEncoder().encode(s);

  function utf16(s) {
    const b = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      b[i * 2] = c & 255;
      b[i * 2 + 1] = c >> 8;
    }
    return b;
  }

  function birlestir(parcalar) {
    const b = new Uint8Array(parcalar.reduce((t, p) => t + p.length, 0));
    let o = 0;
    for (const p of parcalar) { b.set(p, o); o += p.length; }
    return b;
  }

  function duzMetin(html) {
    const d = new DOMParser().parseFromString(
      html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n$&'), 'text/html');
    return d.body.textContent.replace(/\n{3,}/g, '\n\n').trim().replace(/\n/g, '\r\n');
  }

  function tamHtml(html) {
    return /<html[\s>]/i.test(html) ? html
      : '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head><body>' + html + '</body></html>';
  }

  // ---------- Bileşik dosya (MS-CFB, sürüm 3) ----------
  const SEKTOR = 512, MINI = 64, SINIR = 4096;
  const SON = 0xFFFFFFFE, BOS = 0xFFFFFFFF, FATSEK = 0xFFFFFFFD, DIFSEK = 0xFFFFFFFC;

  function cfbYaz(kok) {
    const girdiler = [];
    const karsilastir = (a, b) => {
      if (a.ad.length !== b.ad.length) return a.ad.length - b.ad.length;
      const x = a.ad.toUpperCase(), y = b.ad.toUpperCase();
      return x < y ? -1 : x > y ? 1 : 0;
    };
    function ekle(n) {
      n.no = girdiler.length;
      n.sol = n.sag = n.cocuk = BOS;
      n.bas = 0;
      n.boy = 0;
      girdiler.push(n);
      if (!n.icerik) return;
      const liste = n.icerik.slice().sort(karsilastir);
      liste.forEach(ekle);
      const agac = (a, b) => {
        if (a > b) return BOS;
        const m = (a + b) >> 1;
        liste[m].sol = agac(a, m - 1);
        liste[m].sag = agac(m + 1, b);
        return liste[m].no;
      };
      n.cocuk = agac(0, liste.length - 1);
    }
    ekle(kok);

    const fat = [], miniFat = [], sektorler = [], miniParcalar = [];
    function zincirYaz(veri) {
      const adet = Math.ceil(veri.length / SEKTOR);
      if (!adet) return SON;
      const bas = fat.length;
      for (let i = 0; i < adet; i++) fat.push(i === adet - 1 ? SON : bas + i + 1);
      const dolu = new Uint8Array(adet * SEKTOR);
      dolu.set(veri);
      sektorler.push(dolu);
      return bas;
    }

    for (const n of girdiler) {
      if (!n.veri) continue;
      n.boy = n.veri.length;
      if (!n.boy) { n.bas = SON; continue; }
      if (n.boy >= SINIR) { n.bas = zincirYaz(n.veri); continue; }
      const adet = Math.ceil(n.boy / MINI);
      n.bas = miniFat.length;
      for (let i = 0; i < adet; i++) miniFat.push(i === adet - 1 ? SON : n.bas + i + 1);
      const dolu = new Uint8Array(adet * MINI);
      dolu.set(n.veri);
      miniParcalar.push(dolu);
    }

    const miniAkis = birlestir(miniParcalar);
    kok.bas = zincirYaz(miniAkis);
    kok.boy = miniAkis.length;

    const sayilar = (dizi, uzunluk) => {
      const b = new Uint8Array(uzunluk * 4), v = new DataView(b.buffer);
      for (let i = 0; i < uzunluk; i++) v.setUint32(i * 4, i < dizi.length ? dizi[i] : BOS, true);
      return b;
    };
    const miniFatSek = Math.ceil(miniFat.length / 128);
    const miniFatBas = zincirYaz(sayilar(miniFat, miniFatSek * 128));

    const dizin = new Uint8Array(Math.ceil(girdiler.length / 4) * SEKTOR);
    const dv = new DataView(dizin.buffer);
    for (let i = 0; i < dizin.length / 128; i++) {
      const o = i * 128, n = girdiler[i];
      if (!n) { [68, 72, 76].forEach((k) => dv.setUint32(o + k, BOS, true)); continue; }
      dizin.set(utf16(n.ad), o);
      dv.setUint16(o + 64, (n.ad.length + 1) * 2, true);
      dizin[o + 66] = n === kok ? 5 : n.icerik ? 1 : 2;
      dizin[o + 67] = 1;
      dv.setUint32(o + 68, n.sol, true);
      dv.setUint32(o + 72, n.sag, true);
      dv.setUint32(o + 76, n.cocuk, true);
      if (n === kok) dizin.set([0x0B, 0x0D, 0x02, 0, 0, 0, 0, 0, 0xC0, 0, 0, 0, 0, 0, 0, 0x46], o + 80);
      dv.setUint32(o + 116, n.bas, true);
      dv.setUint32(o + 120, n.boy, true);
    }
    const dizinBas = zincirYaz(dizin);

    // FAT kendi sektörlerini ve DIFAT sektörlerini de kapsar
    const veriSek = fat.length;
    let fatSek = 0, difSek = 0;
    for (;;) {
      const f = Math.ceil((veriSek + fatSek + difSek) / 128);
      const d = f > 109 ? Math.ceil((f - 109) / 127) : 0;
      if (f === fatSek && d === difSek) break;
      fatSek = f; difSek = d;
    }
    const fatNolari = [];
    for (let i = 0; i < fatSek; i++) { fatNolari.push(fat.length); fat.push(FATSEK); }
    const difBas = difSek ? fat.length : SON;
    for (let i = 0; i < difSek; i++) fat.push(DIFSEK);
    sektorler.push(sayilar(fat, fatSek * 128));
    for (let i = 0; i < difSek; i++) {
      const p = fatNolari.slice(109 + i * 127, 109 + (i + 1) * 127);
      while (p.length < 127) p.push(BOS);
      p.push(i === difSek - 1 ? SON : difBas + i + 1);
      sektorler.push(sayilar(p, 128));
    }

    const bas = new Uint8Array(SEKTOR), h = new DataView(bas.buffer);
    bas.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
    h.setUint16(24, 0x3E, true);
    h.setUint16(26, 3, true);
    h.setUint16(28, 0xFFFE, true);
    h.setUint16(30, 9, true);
    h.setUint16(32, 6, true);
    h.setUint32(44, fatSek, true);
    h.setUint32(48, dizinBas, true);
    h.setUint32(56, SINIR, true);
    h.setUint32(60, miniFatBas, true);
    h.setUint32(64, miniFatSek, true);
    h.setUint32(68, difBas, true);
    h.setUint32(72, difSek, true);
    for (let i = 0; i < 109; i++) h.setUint32(76 + i * 4, i < fatSek ? fatNolari[i] : BOS, true);
    return birlestir([bas, ...sektorler]);
  }

  // ---------- MSG (MS-OXMSG) ----------
  const hex = (n, u) => n.toString(16).toUpperCase().padStart(u, '0');

  class Ozellikler {
    constructor() { this.sabit = []; this.akis = []; }
    _ekle(id, tur, yaz) {
      const b = new Uint8Array(16), v = new DataView(b.buffer);
      v.setUint32(0, ((id << 16) | tur) >>> 0, true);
      v.setUint32(4, 6, true);
      yaz(v);
      this.sabit.push(b);
    }
    sayi(id, n) { this._ekle(id, 0x0003, (v) => v.setInt32(8, n, true)); return this; }
    mantik(id, d) { this._ekle(id, 0x000B, (v) => v.setUint16(8, d ? 1 : 0, true)); return this; }
    zaman(id, t) {
      const ft = (BigInt(t.getTime()) + 11644473600000n) * 10000n;
      this._ekle(id, 0x0040, (v) => v.setBigUint64(8, ft, true));
      return this;
    }
    metin(id, s) {
      const veri = utf16(s || '');
      this._ekle(id, 0x001F, (v) => v.setUint32(8, veri.length + 2, true));
      this.akis.push({ ad: '__substg1.0_' + hex(id, 4) + '001F', veri });
      return this;
    }
    ikili(id, veri) {
      this._ekle(id, 0x0102, (v) => v.setUint32(8, veri.length, true));
      this.akis.push({ ad: '__substg1.0_' + hex(id, 4) + '0102', veri });
      return this;
    }
    icerik(baslik) {
      return [{ ad: '__properties_version1.0', veri: birlestir([baslik, ...this.sabit]) }, ...this.akis];
    }
  }

  const ONEOFF = [0, 0, 0, 0, 0x81, 0x2B, 0x1F, 0xA4, 0xBE, 0xA3, 0x10, 0x19, 0x9D, 0x6E, 0x00, 0xDD,
    0x01, 0x0F, 0x54, 0x02, 0, 0, 0x01, 0x90];

  // Outlook, .msg içindeki HTML gövdeyi ancak RTF sarmalıyla (MS-OXRTFEX) biçimli gösteriyor
  function rtfHtml(html) {
    const ic = html.replace(/[\u0080-\uFFFF]/gu, (c) => '&#' + c.codePointAt(0) + ';')
      .replace(/[\u{10000}-\u{10FFFF}]/gu, (c) => '&#' + c.codePointAt(0) + ';')
      .replace(/[\\{}]/g, '\\$&').replace(/\r?\n/g, '\\par ');
    const g = utf8('{\\rtf1\\ansi\\ansicpg1252\\fromhtml1 \\deff0{\\fonttbl{\\f0\\fswiss Arial;}}{\\*\\htmltag64 ' + ic + '}}');
    const b = new Uint8Array(16 + g.length), v = new DataView(b.buffer);
    v.setUint32(0, g.length + 12, true); v.setUint32(4, g.length, true); v.setUint32(8, 0x414C454D, true);
    b.set(g, 16);
    return b;
  }
  const tekilKimlik = (ad, mail) => birlestir([new Uint8Array(ONEOFF), utf16(ad + '\0SMTP\0' + mail + '\0')]);

  function msgOlustur(mail) {
    const alicilar = [
      ...(mail.kime || []).map((a) => ({ ...a, tip: 1 })),
      ...(mail.cc || []).map((a) => ({ ...a, tip: 2 })),
      ...(mail.bcc || []).map((a) => ({ ...a, tip: 3 }))
    ];
    const ekler = mail.ekler || [];
    const gorunenEk = ekler.some((e) => !e.cid);
    const simdi = new Date();
    const adlar = (tip) => alicilar.filter((a) => a.tip === tip).map((a) => a.ad || a.mail).join('; ');

    const p = new Ozellikler()
      .metin(0x001A, 'IPM.Note')
      .metin(0x0037, mail.konu)
      .metin(0x003D, '')
      .metin(0x0E1D, mail.konu)
      .metin(0x0E04, adlar(1))
      .metin(0x0E03, adlar(2))
      .metin(0x0E02, adlar(3))
      .metin(0x1000, duzMetin(mail.html))
      .ikili(0x1013, utf8(tamHtml(mail.html)))
      .ikili(0x1009, rtfHtml(tamHtml(mail.html)))
      .mantik(0x0E1F, true)
      .sayi(0x3FDE, 65001)
      .sayi(0x340D, 0x00040000)
      .sayi(0x0E07, 0x08 | 0x01 | (gorunenEk ? 0x10 : 0)) // 0x08 = gönderilmemiş (taslak)
      .mantik(0x0E1B, gorunenEk)
      .zaman(0x3007, simdi)
      .zaman(0x3008, simdi);
    if (mail.gonderen) {
      const g = mail.gonderen, ad = g.ad || g.mail;
      p.metin(0x0042, ad).metin(0x0064, 'SMTP').metin(0x0065, g.mail).metin(0x5D02, g.mail).ikili(0x0041, tekilKimlik(ad, g.mail));
    }

    const ust = new Uint8Array(32), uv = new DataView(ust.buffer);
    uv.setUint32(8, alicilar.length, true);
    uv.setUint32(12, ekler.length, true);
    uv.setUint32(16, alicilar.length, true);
    uv.setUint32(20, ekler.length, true);

    const kok = { ad: 'Root Entry', icerik: p.icerik(ust) };
    kok.icerik.push({
      ad: '__nameid_version1.0',
      icerik: ['00020102', '00030102', '00040102'].map((t) => ({ ad: '__substg1.0_' + t, veri: new Uint8Array(0) }))
    });

    alicilar.forEach((a, i) => {
      const ad = a.ad || a.mail;
      const o = new Ozellikler()
        .sayi(0x0C15, a.tip)
        .sayi(0x3000, i)
        .sayi(0x0FFE, 6)
        .sayi(0x3900, 0)
        .metin(0x3001, ad)
        .metin(0x3002, 'SMTP')
        .metin(0x3003, a.mail)
        .metin(0x39FE, a.mail)
        .ikili(0x300B, utf8('SMTP:' + a.mail.toUpperCase() + '\0'))
        .ikili(0x0FFF, tekilKimlik(ad, a.mail));
      kok.icerik.push({ ad: '__recip_version1.0_#' + hex(i, 8), icerik: o.icerik(new Uint8Array(8)) });
    });

    ekler.forEach((e, i) => {
      const nokta = e.ad.lastIndexOf('.');
      const o = new Ozellikler()
        .sayi(0x0E21, i)
        .sayi(0x0FFE, 7)
        .sayi(0x3705, 1)
        .sayi(0x370B, -1)
        .metin(0x3001, e.ad)
        .metin(0x3704, e.ad)
        .metin(0x3707, e.ad)
        .metin(0x3703, nokta > 0 ? e.ad.slice(nokta) : '')
        .metin(0x370E, e.tur || 'application/octet-stream')
        .ikili(0x3701, e.veri);
      if (e.cid) o.metin(0x3712, e.cid).sayi(0x3714, 4).mantik(0x7FFE, true);
      kok.icerik.push({ ad: '__attach_version1.0_#' + hex(i, 8), icerik: o.icerik(new Uint8Array(8)) });
    });
    return cfbYaz(kok);
  }

  // ---------- EML ----------
  function b64(veri) {
    let s = '';
    for (let i = 0; i < veri.length; i += 0x8000) s += String.fromCharCode.apply(null, veri.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const satirla = (s) => (s.match(/.{1,76}/g) || []).join('\r\n');

  function kodla(s) {
    s = (s || '').replace(/[\r\n]+/g, ' ');
    if (/^[\x20-\x7E]*$/.test(s)) return s;
    const parca = [];
    let p = '';
    for (const c of s) {
      if (utf8(p + c).length > 42) { parca.push(p); p = ''; }
      p += c;
    }
    parca.push(p);
    return parca.map((x) => '=?UTF-8?B?' + b64(utf8(x)) + '?=').join('\r\n ');
  }

  function emlOlustur(mail) {
    const ek = '_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const adresler = (l) => l.map((a) => {
      if (!a.ad) return a.mail;
      const ad = kodla(a.ad);
      return (ad.startsWith('=?') ? ad : '"' + ad.replace(/["\\]/g, '\\$&') + '"') + ' <' + a.mail + '>';
    }).join(',\r\n ');
    const parca = (e) => [
      'Content-Type: ' + (e.tur || 'application/octet-stream') + ';\r\n name="' + kodla(e.ad) + '"',
      'Content-Transfer-Encoding: base64',
      ...(e.cid ? ['Content-ID: <' + e.cid + '>'] : []),
      'Content-Disposition: ' + (e.cid ? 'inline' : 'attachment') + ';\r\n filename="' + kodla(e.ad) + '"',
      '', satirla(b64(e.veri))
    ].join('\r\n');
    const ekler = mail.ekler || [];
    const s = ['X-Unsent: 1'];
    if (mail.kime && mail.kime.length) s.push('To: ' + adresler(mail.kime));
    if (mail.cc && mail.cc.length) s.push('Cc: ' + adresler(mail.cc));
    if (mail.bcc && mail.bcc.length) s.push('Bcc: ' + adresler(mail.bcc));
    s.push('Subject: ' + kodla(mail.konu), 'MIME-Version: 1.0',
      'Content-Type: multipart/mixed;\r\n boundary="M' + ek + '"', '',
      '--M' + ek, 'Content-Type: multipart/related;\r\n boundary="R' + ek + '"', '',
      '--R' + ek, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '',
      satirla(b64(utf8(tamHtml(mail.html)))));
    ekler.filter((e) => e.cid).forEach((e) => s.push('--R' + ek, parca(e)));
    s.push('--R' + ek + '--');
    ekler.filter((e) => !e.cid).forEach((e) => s.push('--M' + ek, parca(e)));
    s.push('--M' + ek + '--', '');
    return utf8(s.join('\r\n'));
  }

  global.Taslak = { msgOlustur, emlOlustur, utf8 };
})(window);
