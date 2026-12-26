/* Tüm ekranların paylaştığı parçalar: sol menü, etiket çubuğu, sıralama, bilgi kutusu, Excel işlemleri. */
(function (global) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const kacis = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const kiyas = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' }).compare;
  const ATANMAMIS = '\u0000atanmamış';
  let cizici = () => {};

  const O = { $, kacis, kiyas, veri: Depo.oku() };

  // ---------- Sol menü ----------
  const SIMGE = {
    zarf: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    kisiler: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.1.8 3.5 2.7 3.5 5.5"/></svg>',
    kalem: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>',
    kitap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/></svg>',
    tablo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/></svg>',
    yukle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>',
    indir: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>',
    arti: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    tut: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01"/></svg>'
  };
  // data-simge="ad" yazan düğmelerin başına simge koyar
  const simgeKoy = () => document.querySelectorAll('[data-simge]').forEach((e) => {
    e.insertAdjacentHTML('afterbegin', SIMGE[e.dataset.simge]);
    e.removeAttribute('data-simge');
  });
  function menuCiz() {
    const burada = decodeURIComponent(location.pathname.split('/').pop()) || 'index.html';
    const oge = (dosya, simge, ad, sayi) => '<a href="' + dosya + '"' + (burada === dosya ? ' aria-current="page"' : '') + '>' +
      SIMGE[simge] + '<span>' + ad + '</span>' + (sayi == null ? '' : '<small>' + sayi + '</small>') + '</a>';
    $('menu').innerHTML = '<div class="marka">' + SIMGE.zarf + 'Mail Programı</div>' +
      oge('index.html', 'kisiler', 'Müşteriler', Object.keys(O.veri.cariler).length) +
      oge('mail-adresleri.html', 'zarf', 'Mail Adresleri', O.veri.adresler.length) +
      oge('mail-olustur.html', 'kalem', 'Mail Oluştur');
  }

  // ---------- Veri ----------
  const yenile = () => { menuCiz(); cizici(); };
  O.baslat = (ciz) => { cizici = ciz; simgeKoy(); yenile(); };

  /* Değişikliği hafızanın en güncel hali üzerinde yapar; kaydedilemezse ekrandaki veri değişmez. */
  O.degistir = (is) => {
    const yeni = Depo.oku();
    const sonuc = is(yeni);
    try { Depo.kaydet(yeni); }
    catch (e) { throw new Error('Kaydedilemedi. Tarayıcının hafızası dolu veya kapalı olabilir.'); }
    O.veri = yeni;
    yenile();
    return sonuc;
  };
  global.addEventListener('storage', (e) => {
    if (e.key === Depo.ANAHTAR || e.key === null) { O.veri = Depo.oku(); yenile(); }
  });

  // ---------- Görünüm parçaları ----------
  O.bilgi = (baslik, satirlar, hata) => {
    const k = $('bilgi');
    k.hidden = false;
    k.className = 'panel' + (hata ? ' hata' : '');
    k.innerHTML = '<div class="ustsatir"><b>' + kacis(baslik) + '</b><button type="button" class="kucuk">Kapat</button></div>' +
      (satirlar && satirlar.length ? '<ul>' + satirlar.map((s) => '<li>' + kacis(s) + '</li>').join('') + '</ul>' : '');
    k.querySelector('button').onclick = () => { k.hidden = true; };
  };

  O.secimKutulari = (f, secim, not) => '<fieldset><legend>' + kacis(f.ad) + (not || '') + '</legend>' + f.secenekler.map((s, i) =>
    '<label><input type="checkbox" data-f="' + kacis(f.id) + '" data-no="' + i + '"' + (secim.includes(s) ? ' checked' : '') + '> ' + kacis(s) + '</label>').join('') +
    (f.secenekler.length ? '' : '<span class="soluk">Henüz seçenek yok.</span>') + '</fieldset>';
  O.kutular = (kap, f) => [...kap.querySelectorAll('input[data-f="' + CSS.escape(f.id) + '"]')];
  O.secilenler = (kap, f) => O.kutular(kap, f).filter((k) => k.checked).map((k) => f.secenekler[+k.dataset.no]);

  // ---------- Etiketler ----------
  // Etiket = grup (Marka, Bölge...), seçenek = içindeki değer (ZF, TRW...). Hafızada "filtreler" adıyla durur.
  const AYRILMIS = ['Cari Kodu', 'Cari Adı', 'Mail Adresi'].map(Depo.sade);
  const kayitlar = (v) => [...Object.values(v.cariler), ...v.adresler];

  /* Etiket satırlarını çizer, etiket/seçenek ekleyip siler ve seçime göre süzer.
   * Aynı etikette seçilenlerden biri yeter, farklı etiketlerin hepsi tutmalıdır. */
  O.etiketCubugu = (kap, kapsam) => {
    const secili = {};
    let ekleme = null;  // 'yeni': etiket kutusu açık, etiket id: o etiketin seçenek kutusu açık
    let silme = null;   // silme modundaki etiketin id'si
    const etiket = (id) => O.veri.filtreler.find((x) => x.id === id);
    const odak = (secici) => { const e = kap.querySelector(secici); if (e) e.focus(); };
    const hataYaz = (m) => { kap.querySelector('form .hatayazi').textContent = m; odak('form input'); };

    const sirala = (idler) => O.degistir((v) => { v.filtreler.sort((a, b) => idler.indexOf(a.id) - idler.indexOf(b.id)); });
    const idler = () => [...kap.querySelectorAll('.etiket-satir')].map((x) => x.dataset.satir);

    const satir = (f) => {
      const id = ' data-f="' + kacis(f.id) + '"', sil = silme === f.id;
      return '<div class="etiket-satir" data-satir="' + kacis(f.id) + '"><div class="filtre" role="group" aria-label="' + kacis(f.ad) + '">' +
        '<button type="button" class="tut" data-tut title="Sürükleyerek sırala" aria-label="' + kacis(f.ad) + ' etiketini taşı (yukarı ve aşağı ok tuşları)">' + SIMGE.tut + '</button><b title="' + (f.kapsam === 'cari' ? 'Müşteriye bağlı etiket' : 'Mail adresine bağlı etiket') + '">' + kacis(f.ad) + '</b>' +
        f.secenekler.map((s, i) => sil
          ? '<button type="button" class="cikar" data-is="secenekSil"' + id + ' data-no="' + i + '" aria-label="' + kacis(s) + ' seçeneğini sil">' + kacis(s) + ' ✕</button>'
          : '<button type="button" data-is="sec"' + id + ' data-no="' + i + '" aria-pressed="' + !!(secili[f.id] && secili[f.id].has(s)) + '">' + kacis(s) + '</button>').join('') +
        (sil ? '<button type="button" class="arac-d sil" data-is="etiketSil"' + id + '>Etiketin tamamını sil</button><button type="button" class="arac-d" data-is="bitti">Bitti</button>'
          : (f.secenekler.length ? '<button type="button" data-is="sec"' + id + ' data-no="-1" aria-pressed="' + !!(secili[f.id] && secili[f.id].has(ATANMAMIS)) + '">Atanmamış</button>' : '<span class="soluk">Henüz seçenek yok.</span>') +
            '<button type="button" class="arac-d" data-is="secenekAc"' + id + ' aria-label="' + kacis(f.ad) + ' etiketine seçenek ekle">+ Ekle</button>' +
            '<button type="button" class="arac-d sil" data-is="silAc"' + id + ' aria-label="' + kacis(f.ad) + ' etiketinden sil">Sil</button>') + '</div>' +
        (ekleme === f.id ? '<form class="ekleme" novalidate><input type="text" aria-label="' + kacis(f.ad) + ' için yeni seçenek" placeholder="Yeni seçenek (birden fazlaysa virgülle ayır)" autocomplete="off">' +
          '<button class="ana">Ekle</button><button type="button" data-is="bitti">Bitti</button><p class="hatayazi" role="alert"></p></form>' : '') + '</div>';
    };

    kap.onclick = (e) => {
      const d = e.target.dataset, f = d.f && etiket(d.f);
      if (d.is === 'sec') {
        const s = +d.no < 0 ? ATANMAMIS : f.secenekler[+d.no];
        const k = secili[f.id] = secili[f.id] || new Set();
        if (!k.delete(s)) k.add(s);
        cizici();
        odak('[data-is=sec][data-f="' + CSS.escape(d.f) + '"][data-no="' + d.no + '"]');
      } else if (d.is === 'etiketAc' || d.is === 'secenekAc') {
        ekleme = f ? f.id : 'yeni';
        silme = null;
        cizici();
        odak('form input');
      } else if (d.is === 'silAc') {
        silme = f.id;
        ekleme = null;
        cizici();
        odak('[data-is=bitti]');
      } else if (d.is === 'bitti') {
        ekleme = silme = null;
        cizici();
        odak('[data-is=etiketAc]');
      } else if (d.is === 'secenekSil' || d.is === 'etiketSil') {
        const s = f.secenekler[+d.no], tek = d.is === 'secenekSil';
        const adet = kayitlar(O.veri).filter((k) => (k.secim[f.id] || []).some((x) => !tek || x === s)).length;
        if (!confirm((tek ? f.ad + ' etiketinden "' + s + '" seçeneği' : '"' + f.ad + '" etiketi ve tüm seçenekleri') + ' silinsin mi?' +
          (adet ? '\n\n' + adet + (f.kapsam === 'cari' ? ' müşteriden' : ' mail adresinden') + ' de kaldırılacak.' : '') + '\n\nMüşteriler ve mail adresleri silinmez.')) return;
        if (!tek) silme = null;
        try {
          O.degistir((v) => {
            const h = v.filtreler.find((x) => x.id === f.id);
            if (!h) return;
            if (tek) h.secenekler = h.secenekler.filter((x) => x !== s);
            else v.filtreler = v.filtreler.filter((x) => x !== h);
            for (const k of kayitlar(v)) {
              if (!k.secim[f.id]) continue;
              if (tek) k.secim[f.id] = k.secim[f.id].filter((x) => x !== s);
              else delete k.secim[f.id];
            }
          });
        } catch (x) { O.bilgi(x.message, [], true); }
      }
    };

    kap.onsubmit = (e) => {
      e.preventDefault();
      const yazi = e.target.querySelector('input').value.trim().replace(/\s+/g, ' ');
      const onceki = ekleme;
      try {
        if (ekleme === 'yeni') {
          if (!yazi) return hataYaz('Etiket adını yaz.');
          if (AYRILMIS.includes(Depo.sade(yazi))) return hataYaz('Bu ad programda bir sütun adı, başka bir ad yaz.');
          if (Depo.oku().filtreler.some((f) => Depo.sade(f.ad) === Depo.sade(yazi))) return hataYaz('Bu adda bir etiket zaten var.');
          const id = Depo.yeniId(), k = e.target.querySelector('select').value;
          ekleme = id; // etiket açılınca seçenek kutusu hazır gelir
          O.degistir((v) => { v.filtreler.push({ id, ad: yazi, kapsam: k, secenekler: [] }); });
        } else {
          const f = Depo.oku().filtreler.find((x) => x.id === ekleme);
          if (!f) return hataYaz('Bu etiket başka bir pencerede silinmiş.');
          const yeni = [];
          for (const s of yazi.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
            if (![...f.secenekler, ...yeni].some((x) => Depo.sade(x) === Depo.sade(s))) yeni.push(s);
          }
          if (!yeni.length) return hataYaz(yazi ? 'Bu seçenek zaten var.' : 'Seçenek adını yaz.');
          O.degistir((v) => { v.filtreler.find((x) => x.id === f.id).secenekler.push(...yeni); });
        }
        odak('form input');
      } catch (x) { ekleme = onceki; hataYaz(x.message); }
    };
    // Tutma yerinden sürükleyerek sıralama
    kap.onpointerdown = (e) => {
      const tut = e.target.closest('[data-tut]');
      if (!tut || e.button) return;
      const s = tut.closest('.etiket-satir'), onceki = idler().join();
      s.classList.add('tasiniyor');
      const tasi = (h) => {
        const sonraki = [...kap.querySelectorAll('.etiket-satir')].find((x) => {
          const r = x.getBoundingClientRect();
          return x !== s && h.clientY < r.top + r.height / 2;
        }) || null;
        if (sonraki !== s.nextElementSibling) kap.insertBefore(s, sonraki);
      };
      const bitir = (h) => {
        global.removeEventListener('pointermove', tasi);
        global.removeEventListener('pointerup', bitir);
        global.removeEventListener('pointercancel', bitir);
        s.classList.remove('tasiniyor');
        try {
          if (h.type === 'pointercancel') cizici();
          else if (idler().join() !== onceki) sirala(idler());
        } catch (x) { cizici(); O.bilgi(x.message, [], true); }
      };
      global.addEventListener('pointermove', tasi);
      global.addEventListener('pointerup', bitir);
      global.addEventListener('pointercancel', bitir);
    };

    kap.onkeydown = (e) => {
      const yon = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (yon && e.target.closest('[data-tut]')) {
        e.preventDefault();
        const id = e.target.closest('.etiket-satir').dataset.satir, l = idler(), i = l.indexOf(id);
        if (!l[i + yon]) return;
        [l[i], l[i + yon]] = [l[i + yon], l[i]];
        try { sirala(l); } catch (x) { O.bilgi(x.message, [], true); }
        odak('[data-satir="' + CSS.escape(id) + '"] [data-tut]');
      } else if (e.key === 'Escape' && (ekleme || silme)) {
        ekleme = silme = null;
        cizici();
        odak('[data-is=etiketAc]');
      }
    };

    return {
      ciz() {
        // Silinmiş seçenekler görünmeden süzmeye devam etmesin
        for (const id of Object.keys(secili)) {
          const f = etiket(id);
          if (!f) delete secili[id];
          else secili[id].forEach((s) => { if (!f.secenekler.includes(s) && (s !== ATANMAMIS || !f.secenekler.length)) secili[id].delete(s); });
        }
        kap.innerHTML = '<div class="etiket-ust">' + (ekleme === 'yeni'
          ? '<form class="ekleme" novalidate><input type="text" aria-label="Yeni etiketin adı" placeholder="Etiket adı, ör. Bölge" autocomplete="off">' +
            '<select aria-label="Etiket neye bağlı"><option value="mail"' + (kapsam === 'mail' ? ' selected' : '') + '>Mail adresine bağlı</option><option value="cari"' + (kapsam === 'cari' ? ' selected' : '') + '>Müşteriye bağlı</option></select>' +
            '<button class="ana">Etiketi aç</button><button type="button" data-is="bitti">Vazgeç</button><p class="hatayazi" role="alert"></p></form>'
          : '<button type="button" class="kucuk" data-is="etiketAc">+ Etiket ekle</button>') + '</div>' + O.veri.filtreler.map(satir).join('');
      },
      uyar: (secimAl) => O.veri.filtreler.every((f) => {
        const k = secili[f.id];
        if (!k || !k.size) return true;
        const s = secimAl(f);
        return s.length ? s.some((x) => k.has(x)) : k.has(ATANMAMIS);
      })
    };
  };
  O.siralama = (tablo, sutun) => {
    const s = { sutun, yon: 1 };
    s.baslik = (sutunlar) => {
      tablo.tHead.innerHTML = '<tr>' + sutunlar.map(([k, ad]) => '<th scope="col" aria-sort="' + (s.sutun !== k ? 'none' : s.yon > 0 ? 'ascending' : 'descending') +
        '"><button type="button" data-sira="' + kacis(k) + '">' + kacis(ad) + (s.sutun === k ? (s.yon > 0 ? ' ▲' : ' ▼') : '') + '</button></th>').join('') + '<th scope="col">İşlem</th></tr>';
    };
    s.tikla = (k) => {
      s.yon = s.sutun === k ? -s.yon : 1;
      s.sutun = k;
      cizici();
      tablo.querySelector('[data-sira="' + CSS.escape(k) + '"]').focus();
    };
    return s;
  };

  // ---------- Excel ----------
  O.excelYukle = async (tampon) => {
    try {
      const satirlar = await Excel.oku(tampon);
      const s = O.degistir((v) => Depo.birlestir(v, satirlar));
      O.bilgi(s.eklenenCari + ' müşteri ve ' + s.eklenen + ' adres eklendi, ' + s.guncellenen + ' kayıt güncellendi, ' + s.ayni + ' kayıt zaten aynıydı.' +
        (s.sorunlar.length ? ' ' + s.sorunlar.length + ' uyarı var:' : ''), s.sorunlar, s.sorunlar.length > 0);
    } catch (x) { O.bilgi('Excel yüklenemedi: ' + x.message, [], true); }
  };

  O.sablonYap = () => {
    const f = O.veri.filtreler;
    const baslik = ['Cari Kodu', 'Cari Adı', 'Mail Adresi', ...f.map((x) => x.ad)];
    const genislik = [16, 36, 36, ...f.map(() => 30)];
    return Excel.yaz([
      { ad: 'Mail Adresleri', genislik, satirlar: [baslik] },
      { ad: 'Örnek', genislik, satirlar: [baslik,
        ['120.01.001', 'Örnek Otomotiv A.Ş.', 'satis@example.com', ...f.map((x) => x.secenekler.slice(0, 2).join(', '))],
        ['120.01.001', 'Örnek Otomotiv A.Ş.', 'muhasebe@example.com', ...f.map((x) => x.secenekler.slice(0, 1).join(', '))]] },
      ...(f.length ? [{ ad: 'Seçenekler', genislik: f.map(() => 24), satirlar: [f.map((x) => x.ad),
        ...Array.from({ length: Math.max(...f.map((x) => x.secenekler.length)) }, (_, i) => f.map((x) => x.secenekler[i] || ''))] }] : [])
    ]);
  };

  const KILAVUZ = `<h2 id="kBaslik">Kullanma Kılavuzu</h2>
  <ol>
    <li><b>Boş Excel şablonu</b> düğmesine bas ve inen dosyayı aç.</li>
    <li>Her satıra <b>bir mail adresi</b> yaz. Aynı müşterinin üç adresi varsa cari kodu ve adını üç satırda tekrarla.</li>
    <li>Mail adresini boş bırakırsan yalnızca müşteri eklenir.</li>
    <li><b>Marka</b> ve eklediğin diğer etiketlerin her biri bir sütundur. Birden fazla seçeneği virgülle ayır: <i>ZF, TRW</i></li>
    <li>Yeni etiket eklediysen şablonu yeniden indir. Yazdığın seçenek programda önceden açılmış olmalı. Sütunlar, etiketlerin ekrandaki sırasıyla gelir; sırayı etiketin başındaki noktalardan sürükleyerek değiştir.</li>
    <li>Dosyayı kaydet, <b>Excel'den yükle</b> ile seç. Tek dosya hem müşterileri hem mail adreslerini doldurur.</li>
  </ol>
  <p><b>Aynı Excel'i tekrar yüklersen:</b> yeni bilgiler eklenir, aynı olanlar atlanır. Kayıtlı bir adres yeni bir markayla gelirse o marka da eklenir. Cari adı farklıysa Excel'deki geçerli olur. Yükleme hiçbir kaydı silmez.</p>
  <p>Bilgiler yalnızca bu bilgisayardaki tarayıcıda saklanır. Tarayıcı verilerini temizlersen silinir, bu yüzden Excel dosyanı sakla.</p>
  <div class="dugmeler"><button type="button" class="ana">Kapat</button></div>`;

  /* Sayfadaki #excel kutusuna Excel düğmelerini yerleştirir. */
  O.excelKur = () => {
    $('excel').outerHTML = '<button type="button" id="kilavuzAc" data-simge="kitap">Kullanma Kılavuzu</button><button type="button" id="sablon" data-simge="tablo">Boş Excel şablonu</button>' +
      '<button type="button" id="yukle" data-simge="yukle">Excel\'den yükle</button><input id="dosya" type="file" accept=".xlsx" hidden>';
    const d = document.createElement('dialog');
    d.setAttribute('aria-labelledby', 'kBaslik');
    d.innerHTML = KILAVUZ;
    document.body.append(d);
    d.querySelector('button').onclick = () => d.close();
    $('kilavuzAc').onclick = () => d.showModal();
    $('sablon').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(O.sablonYap());
      a.download = 'mail-adresleri-sablon.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
    $('yukle').onclick = () => $('dosya').click();
    $('dosya').onchange = async () => {
      const f = $('dosya').files[0];
      if (f) await O.excelYukle(await f.arrayBuffer());
      $('dosya').value = '';
    };
  };

  global.Ortak = O;
})(window);
