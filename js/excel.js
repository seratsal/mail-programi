/* Küçük .xlsx okuyucu/yazıcı. Dış kütüphane kullanmaz, dosya tarayıcıdan çıkmaz. */
(function (global) {
  'use strict';

  // ---------- Okuma ----------
  async function zipOku(tampon) {
    const b = new Uint8Array(tampon), v = new DataView(tampon);
    let son = b.length - 22;
    while (son >= 0 && v.getUint32(son, true) !== 0x06054b50) son--;
    if (son < 0) throw new Error('Bu dosya .xlsx biçiminde değil. Excel\'de "Farklı Kaydet > Excel Çalışma Kitabı (.xlsx)" ile kaydedip tekrar dene.');
    const dosyalar = {};
    let o = v.getUint32(son + 16, true);
    for (let i = v.getUint16(son + 10, true); i > 0; i--) {
      const adU = v.getUint16(o + 28, true);
      const ad = new TextDecoder().decode(b.subarray(o + 46, o + 46 + adU));
      dosyalar[ad] = { yontem: v.getUint16(o + 10, true), boy: v.getUint32(o + 20, true), yer: v.getUint32(o + 42, true) };
      o += 46 + adU + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
    }
    return async (ad) => {
      const d = dosyalar[ad];
      if (!d) return null;
      const bas = d.yer + 30 + v.getUint16(d.yer + 26, true) + v.getUint16(d.yer + 28, true);
      const ham = new Blob([b.subarray(bas, bas + d.boy)]);
      const metin = d.yontem === 0 ? await ham.text()
        : await new Response(ham.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      return new DOMParser().parseFromString(metin, 'application/xml');
    };
  }

  const hepsi = (n, ad) => [...n.getElementsByTagNameNS('*', ad)];
  // Fonetik (rPh) parçaları hücre metnine dahil değildir
  const yazi = (n) => hepsi(n, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');

  /* İlk sayfanın satırlarını [[hücre, ...], ...] olarak döndürür. */
  async function oku(tampon) {
    const al = await zipOku(tampon);
    const kitap = await al('xl/workbook.xml');
    const iliski = await al('xl/_rels/workbook.xml.rels');
    if (!kitap || !iliski) throw new Error('Excel dosyası okunamadı.');
    const ilk = hepsi(kitap, 'sheet')[0];
    const rid = [...ilk.attributes].find((a) => a.localName === 'id' && a.name !== 'id').value;
    const hedef = hepsi(iliski, 'Relationship').find((r) => r.getAttribute('Id') === rid).getAttribute('Target');
    const sayfa = await al(hedef.startsWith('/') ? hedef.slice(1) : 'xl/' + hedef);
    const ortak = await al('xl/sharedStrings.xml');
    const metinler = ortak ? hepsi(ortak, 'si').map(yazi) : [];
    const satirlar = [];
    for (const r of hepsi(sayfa, 'row')) {
      const s = [];
      for (const c of hepsi(r, 'c')) {
        const harf = (c.getAttribute('r') || '').replace(/\d+/g, '');
        const no = harf ? [...harf].reduce((t, h) => t * 26 + h.charCodeAt(0) - 64, 0) - 1 : s.length;
        const deger = hepsi(c, 'v')[0];
        const tur = c.getAttribute('t');
        s[no] = tur === 'inlineStr' ? yazi(c) : !deger ? '' : tur === 's' ? metinler[+deger.textContent] : deger.textContent;
      }
      const satirNo = +r.getAttribute('r') || satirlar.length + 1;
      while (satirlar.length < satirNo - 1) satirlar.push([]);
      satirlar.push(Array.from(s, (x) => x == null ? '' : x));
    }
    return satirlar;
  }

  // ---------- Yazma ----------
  const TABLO = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc32(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = TABLO[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* Sıkıştırmasız ZIP. dosyalar = [[ad, Uint8Array], ...] */
  function zipYaz(dosyalar) {
    const parcalar = [], merkez = [];
    let yer = 0;
    for (const [ad, veri] of dosyalar) {
      const adB = new TextEncoder().encode(ad);
      const ortak = new Uint8Array(26), o = new DataView(ortak.buffer);
      o.setUint16(0, 20, true);
      o.setUint16(2, 0x0800, true); // UTF-8 dosya adı
      o.setUint16(8, 0x21, true);   // 1980-01-01
      o.setUint32(10, crc32(veri), true);
      o.setUint32(14, veri.length, true);
      o.setUint32(18, veri.length, true);
      o.setUint16(22, adB.length, true);
      parcalar.push(new Uint8Array([0x50, 0x4B, 3, 4]), ortak, adB, veri);
      const m = new Uint8Array(46);
      m.set([0x50, 0x4B, 1, 2, 20, 0]);
      m.set(ortak, 6);
      new DataView(m.buffer).setUint32(42, yer, true);
      merkez.push(m, adB);
      yer += 30 + adB.length + veri.length;
    }
    const boy = merkez.reduce((t, p) => t + p.length, 0);
    const son = new Uint8Array(22), s = new DataView(son.buffer);
    s.setUint32(0, 0x06054b50, true);
    s.setUint16(8, dosyalar.length, true);
    s.setUint16(10, dosyalar.length, true);
    s.setUint32(12, boy, true);
    s.setUint32(16, yer, true);
    return new Blob([...parcalar, ...merkez, son]);
  }

  const kacis = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function harf(i) {
    let s = '';
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;
    return s;
  }

  /* sayfalar = [{ ad, genislik: [sayı], satirlar: [[metin]] }]; her sayfanın ilk satırı başlıktır. */
  function yaz(sayfalar) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const P = 'http://schemas.openxmlformats.org/package/2006/';
    const T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const b = (s) => new TextEncoder().encode(X + s);
    const n = sayfalar.length;
    return zipYaz([
      ['[Content_Types].xml', b(`<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${sayfalar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`)],
      ['_rels/.rels', b(`<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)],
      ['xl/workbook.xml', b(`<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sayfalar.map((s, i) => `<sheet name="${kacis(s.ad)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)],
      ['xl/_rels/workbook.xml.rels', b(`<Relationships xmlns="${P}relationships">${sayfalar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`)],
      // Stil 1: başlık, stil 2: metin biçimi (cari kodundaki sıfırlar ve noktalar bozulmasın)
      ['xl/styles.xml', b(`<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B5CAB"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" numFmtId="49" fontId="1" fillId="2" applyFont="1" applyFill="1" applyNumberFormat="1"/><xf xfId="0" numFmtId="49" applyNumberFormat="1"/></cellXfs></styleSheet>`)],
      ...sayfalar.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, b(`<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.genislik.map((g, k) => `<col min="${k + 1}" max="${k + 1}" width="${g}" style="2" customWidth="1"/>`).join('')}</cols><sheetData>${s.satirlar.map((r, y) => `<row r="${y + 1}">${r.map((h, x) => `<c r="${harf(x)}${y + 1}" s="${y ? 2 : 1}" t="inlineStr"><is><t xml:space="preserve">${kacis(h)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`)])
    ]);
  }

  global.Excel = { oku, yaz, zipYaz };
})(window);
