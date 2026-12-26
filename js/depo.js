/* Programın hafızası. Veriler yalnızca bu tarayıcıda (localStorage) saklanır.
 *
 * veri = {
 *   filtreler: [{ id, ad, kapsam: 'mail'|'cari', secenekler: [string] }],
 *   cariler:   { [kod]: { ad, secim: { [filtreId]: [string] } } },
 *   adresler:  [{ id, kod, mail, secim: { [filtreId]: [string] } }],
 *   gondericiler: [{ id, ad, mail }], gonderici: seçili göndericinin id'si
 * }
 */
(function (global) {
  'use strict';
  const ANAHTAR = 'mail-programi';

  const bos = () => ({
    surum: 1,
    filtreler: [{
      id: 'marka', ad: 'Marka', kapsam: 'mail',
      secenekler: ['ZF', 'SACHS Crossdock', 'SACHS Lokal', 'TRW', 'Lemfoerder', 'Boge', 'WABCO', 'ProVia']
    }],
    cariler: {},
    adresler: [],
    gondericiler: [],
    gonderici: ''
  });

  function oku() {
    const s = localStorage.getItem(ANAHTAR);
    if (!s) return bos();
    const v = Object.assign({ gondericiler: [], gonderici: '' }, JSON.parse(s));
    v.adresler.forEach((a) => { delete a.alan; }); // eski sürümden kalan alan bilgisi
    return v;
  }
  const kaydet = (veri) => localStorage.setItem(ANAHTAR, JSON.stringify(veri));

  const sade = (s) => String(s == null ? '' : s).trim().toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/\s+/g, ' ');
  const mailSade = (s) => String(s || '').trim().toLowerCase();
  const mailGecerli = (s) => /^[^\s@<>;,"]+@[^\s@<>;,"]+\.[^\s@<>;,".]{2,}$/.test(s);
  const bul = (veri, kod, mail) => veri.adresler.find((a) => a.kod === kod && mailSade(a.mail) === mailSade(mail));
  const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

  /* Excel satırlarını hafızayla birleştirir: yeni olan eklenir, aynı olan atlanır, hiçbir şey silinmez. */
  function birlestir(veri, satirlar) {
    const sonuc = { eklenenCari: 0, eklenen: 0, guncellenen: 0, ayni: 0, sorunlar: [] };
    const basNo = satirlar.findIndex((s) => s.some((h) => /mail|posta/.test(sade(h))) && s.some((h) => /kod/.test(sade(h))));
    if (basNo < 0) throw new Error('Başlık satırı bulunamadı. "Cari Kodu", "Cari Adı" ve "Mail Adresi" sütunları olmalı.');
    const bas = satirlar[basNo].map(sade);
    // Etiket adı "Posta grubu" gibi olsa da ana sütunlarla karışmasın
    const etiketler = veri.filtreler.map((f) => sade(f.ad));
    const sutun = (re) => bas.findIndex((b) => re.test(b) && !etiketler.includes(b));
    const kodS = sutun(/kod/), mailS = sutun(/mail|posta/);
    const adS = bas.findIndex((b, i) => i !== kodS && i !== mailS && !etiketler.includes(b) && /^(cari|müşteri|firma|unvan|ünvan)/.test(b));
    if (adS < 0) throw new Error('"Cari Adı" sütunu bulunamadı.');
    const filtreS = veri.filtreler.map((f) => ({ f, i: bas.indexOf(sade(f.ad)) })).filter((x) => x.i >= 0);

    satirlar.slice(basNo + 1).forEach((s, n) => {
      const satir = basNo + n + 2;
      const h = (i) => (i >= 0 && s[i] != null ? String(s[i]).trim() : '');
      if (!s.some((x) => String(x == null ? '' : x).trim())) return;
      const kod = h(kodS), ad = h(adS);
      const mailler = h(mailS).split(/[;,\s]+/).filter(Boolean);
      if (!kod) { sonuc.sorunlar.push(satir + '. satır: cari kodu boş, atlandı.'); return; }

      const secilen = {};
      for (const { f, i } of filtreS) {
        for (const p of h(i).split(/[;,\n]+/).map((x) => x.trim()).filter(Boolean)) {
          const sec = f.secenekler.find((x) => sade(x) === sade(p));
          if (sec) (secilen[f.id] = secilen[f.id] || []).push(sec);
          else sonuc.sorunlar.push(satir + '. satır: "' + p + '" adında bir ' + f.ad + ' seçeneği yok, bu seçenek atanmadı.');
        }
      }
      const ekle = (hedef, kapsam) => {
        let degisti = false;
        for (const { f } of filtreS) {
          if (f.kapsam !== kapsam) continue;
          for (const x of secilen[f.id] || []) {
            const l = hedef.secim[f.id] = hedef.secim[f.id] || [];
            if (!l.includes(x)) { l.push(x); degisti = true; }
          }
        }
        return degisti;
      };

      const gecerli = mailler.filter((m) => {
        if (mailGecerli(m)) return true;
        sonuc.sorunlar.push(satir + '. satır: "' + m + '" geçerli bir mail adresi değil, atlandı.');
        return false;
      });
      if (mailler.length && !gecerli.length) return;

      let cariDegisti = false;
      const cari = veri.cariler[kod];
      if (!cari) { veri.cariler[kod] = { ad: ad || kod, secim: {} }; sonuc.eklenenCari++; }
      else if (ad && cari.ad !== ad) { cari.ad = ad; cariDegisti = true; }
      if (ekle(veri.cariler[kod], 'cari')) cariDegisti = true;

      if (!mailler.length && cari) { if (cariDegisti) sonuc.guncellenen++; else sonuc.ayni++; }
      for (const mail of gecerli) {
        let a = bul(veri, kod, mail);
        if (!a) {
          a = { id: yeniId(), kod, mail, secim: {} };
          ekle(a, 'mail');
          veri.adresler.push(a);
          sonuc.eklenen++;
          continue;
        }
        if (ekle(a, 'mail') || cariDegisti) sonuc.guncellenen++; else sonuc.ayni++;
      }
    });
    return sonuc;
  }

  global.Depo = { ANAHTAR, oku, kaydet, bul, birlestir, sade, mailSade, mailGecerli, yeniId };
})(window);
