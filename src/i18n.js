export const LANG_KEY = 'archipelago-lang';

export const STRINGS = {
  en: {
    'doc.title': 'Archipelago Hatta — Five Paper-Cut Islands',
    'loader.cap': 'Charting five islands…',
    'logo.aria': 'archipelago.hatta, open the chart',
    'lang.switchAria': 'Switch language to Bahasa Indonesia',
    'lang.switchTitle': 'Switch to Bahasa Indonesia',
    'radio.label': 'Archipelago Radio',
    'theme.dayAria': 'Night',
    'theme.dayTitle': 'Daytime: press for night',
    'theme.nightAria': 'Day',
    'theme.nightTitle': 'Night time: press for day',

    'radio.stateReady': 'ARCHIPELAGO RADIO · READY',
    'radio.stateMuted': 'ARCHIPELAGO RADIO · MUTED',
    'radio.statePlaying': 'ARCHIPELAGO RADIO · ON AIR',
    'radio.statePaused': 'ARCHIPELAGO RADIO · PAUSED',
    'radio.close': 'Close',
    'radio.closeAria': 'Close radio',
    'radio.seekAria': 'Track progress',
    'radio.prev': 'Prev',
    'radio.prevAria': 'Previous track',
    'radio.play': 'Play',
    'radio.pause': 'Pause',
    'radio.next': 'Next',
    'radio.nextAria': 'Next track',
    'radio.shuffle': 'Shuf',
    'radio.shuffleTitle': 'Shuffle',
    'radio.mute': 'Mute',
    'radio.muted': 'Muted',
    'radio.muteTitle': 'Mute all',
    'radio.volume': 'Volume',
    'radio.sfx': 'Sea & SFX',
    'radio.playlistAria': 'Playlist',

    'marks.aria': 'The five islands',
    'hero.lead': 'This is the',
    'hero.accent': 'sea chart.',
    'hero.sub': 'Five paper-cut islands, each with a diorama of its own.',
    'hero.tourLong': 'Scroll for the tour',
    'hero.tourShort': 'Tour',
    'hero.listLong': 'See all five in a list',
    'hero.listShort': 'List',

    'isl.0.ey': '01 / 05 · Summer cove',
    'isl.0.from': 'paper sketch',
    'isl.0.to': 'craft workshop',
    'isl.0.line': 'A cozy coastal cottage with a spinning windmill, timber workshop, smoking chimney, harbor crane, and moored skiff.',
    'isl.0.inspect': 'Inspect · Theme Studio',
    'isl.0.next': 'Next: Beacon Point',

    'isl.1.ey': '02 / 05 · Autumn cliffs',
    'isl.1.from': 'dark horizon',
    'isl.1.to': 'guiding beam',
    'isl.1.line': 'A striped navy-and-paper lighthouse sweeping a night beam above a keeper’s house, bell tower, and autumn campfire.',
    'isl.1.inspect': 'Inspect · Morse Signal',
    'isl.1.next': 'Next: Cinema Bay',

    'isl.2.ey': '03 / 05 · Spring bay',
    'isl.2.from': 'sakura light',
    'isl.2.to': 'vintage lens',
    'isl.2.line': 'A photogenic photography pavilion crowned by a giant brass rangefinder camera, wooden tripod, Polaroid sakura arch, gallery prints, and arched bridge.',
    'isl.2.inspect': 'Inspect · Postcard Cam',
    'isl.2.next': 'Next: Frost Observatory',

    'isl.3.ey': '04 / 05 · Winter floes',
    'isl.3.from': 'starlit sky',
    'isl.3.to': 'charted orbit',
    'isl.3.line': 'A copper-domed observatory with a weather mast, library wing, glowing brazier, waddling penguins, and drifting ice floes.',
    'isl.3.inspect': 'Inspect · Sky & Weather',
    'isl.3.next': 'Next: Volcanic Pagoda',

    'isl.4.ey': '05 / 05 · Obsidian peak',
    'isl.4.from': 'ember & stone',
    'isl.4.to': 'sacred summit',
    'isl.4.line': 'A smoking basalt volcano beside a tiered crimson pagoda crowned by a coiled Asian dragon that takes flight across the islands.',
    'isl.4.inspect': 'Inspect · Dragon Cam',
    'isl.4.next': 'Overview: All five islands',

    'card.sail': 'Sail closer',

    'cr.k': 'Archipelago Index',
    'cr.h2': 'Five islands, display edition.',
    'cr.tally': 'Drawn live in Three.js with custom paper-cut GLSL shaders · Display-only preview',
    'cr.c0': 'Summer Coast',
    'cr.c1': 'Autumn Cliffs',
    'cr.c2': 'Spring Bay',
    'cr.c3': 'Winter Floes',
    'cr.c4': 'Obsidian Peak',
    'cr.colophon': 'Visual sea-chart showcase built with procedural contour islands, cel-shaded paper architecture, stepped bathymetry, and day/night lighting.',
    'cr.again': 'Sail again',
    'cr.openChart': 'Open the chart',
    'cr.takeHelm': 'Take the helm',

    'compass.n': 'N',
    'compass.dirs': 'N,NE,E,SE,S,SW,W,NW',
    'hint.kb': 'Drag or WASD / arrows · Hold Shift for turbo · Click an island to sail there',
    'hint.tc': 'Drag to steer, or tap an island to go there',
    'ui.shoot': 'Shoot',
    'ui.showUI': 'Show UI',
    'dock.aria': 'Ways to look',
    'dock.tour': 'Tour',
    'dock.chart': 'Chart',
    'dock.helm': 'Take the helm',
    'dock.list': 'List',

    'ins.aria': 'Island Inspector and Mini-Tool',
    'ins.exit': 'Exit',
    'ins.exitAria': 'Exit inspect mode',
    'ins.zoomOut': 'Zoom out',
    'ins.zoomIn': 'Zoom in',
    'ins.spin': 'Auto-orbit',
    'ins.resetCam': 'Reset cam',
    'ins.eyOrbit': '{num} / 05 · INSPECT 360°',
    'ins.hintOrbit': 'Drag anywhere on water to orbit 360° · Scroll to zoom · Esc to exit',
    'ins.hintOrbitTouch': 'Drag to orbit 360° · Pinch or +/− to zoom',
    'ins.eyFly': '03 / 05 · FREE-FLY PHOTO CAM',
    'ins.titleFly': 'Postcard Cam',
    'ins.hintFly': 'Drag to look · WASD / Scroll to fly · E/Q up/down · Shift turbo',
    'ins.hintFlyTouch': 'Drag to look · Pinch or +/− to fly · Tap island below',
    'ins.foldAria': 'Collapse panel',
    'ins.expandAria': 'Expand panel',

    'tool.atl.sec': 'Theme Studio · Paper Palette',
    'tool.atl.classic': 'Classic',
    'tool.atl.golden': 'Golden',
    'tool.atl.matcha': 'Matcha',
    'tool.atl.sepia': 'Vintage Map',
    'tool.atl.spin': 'Windmill Speed',
    'tool.atl.sun': 'Sun Angle',
    'tool.atl.amp': 'Wave Swell',
    'tool.atl.gust': 'Wind Gust',
    'tool.atl.gustOn': 'Gust Active!',
    'tool.atl.reset': 'Reset Theme Defaults',

    'tool.bcn.sec': 'Lighthouse Morse Signaler',
    'tool.bcn.ph': 'Type message (e.g. SOS)',
    'tool.bcn.start': 'Transmit Morse',
    'tool.bcn.stop': 'Stop Signal',
    'tool.bcn.audio': 'Audio Pip',

    'tool.cin.fly': 'Quick Fly-To',
    'tool.cin.skyMap': 'Sky Map',
    'tool.cin.filter': 'Color Grade Filter',
    'tool.cin.orig': 'Original',
    'tool.cin.warm': 'Warm Film',
    'tool.cin.blue': 'Blueprint',
    'tool.cin.noir': 'Nocturne',
    'tool.cin.frame': 'Cinema Frame',
    'tool.cin.full': 'Full',
    'tool.cin.hideUI': 'Hide UI',
    'tool.cin.aerial': 'Archipelago Aerial',
    'tool.cin.stamp': 'FIVE PAPER-CUT ISLANDS',

    'tool.obs.time': 'Sky Time (Day ↔ Night)',
    'tool.obs.amp': 'Sea Swell',
    'tool.obs.surprise': 'Surprise me',
    'tool.obs.auroraHide': 'Aurora Active · Hide',
    'tool.obs.rainbowHide': 'Rainbow Active · Hide',
    'tool.obs.mist': 'Sea Mist',
    'tool.obs.reset': 'Reset Weather',

    'tool.vol.perched': 'Perched on Pagoda',
    'tool.vol.soaring': 'Soaring Across Islands',
    'tool.vol.summon': 'Summon Dragon Flight',
    'tool.vol.follow': 'Follow Dragon Cam',
    'tool.vol.following': 'Following Dragon',
    'tool.vol.hint': 'Watch the Asian Dragon circle all 5 islands cleanly or lock camera to its flight path.',
  },

  id: {
    'doc.title': 'Archipelago Hatta — Lima Pulau Kertas',
    'loader.cap': 'Memetakan lima pulau…',
    'logo.aria': 'archipelago.hatta, buka peta',
    'lang.switchAria': 'Ganti bahasa ke English',
    'lang.switchTitle': 'Ganti ke English',
    'radio.label': 'Radio Kepulauan',
    'theme.dayAria': 'Malam',
    'theme.dayTitle': 'Siang hari: tekan untuk malam',
    'theme.nightAria': 'Siang',
    'theme.nightTitle': 'Malam hari: tekan untuk siang',

    'radio.stateReady': 'RADIO KEPULAUAN · SIAP',
    'radio.stateMuted': 'RADIO KEPULAUAN · BISU',
    'radio.statePlaying': 'RADIO KEPULAUAN · MENGUDARA',
    'radio.statePaused': 'RADIO KEPULAUAN · JEDA',
    'radio.close': 'Tutup',
    'radio.closeAria': 'Tutup radio',
    'radio.seekAria': 'Progres lagu',
    'radio.prev': 'Sblm',
    'radio.prevAria': 'Lagu sebelumnya',
    'radio.play': 'Putar',
    'radio.pause': 'Jeda',
    'radio.next': 'Lanjut',
    'radio.nextAria': 'Lagu berikutnya',
    'radio.shuffle': 'Acak',
    'radio.shuffleTitle': 'Putar acak',
    'radio.mute': 'Bisu',
    'radio.muted': 'Dibisukan',
    'radio.muteTitle': 'Bisukan semua',
    'radio.volume': 'Volume',
    'radio.sfx': 'Laut & SFX',
    'radio.playlistAria': 'Daftar Putar',

    'marks.aria': 'Lima pulau',
    'hero.lead': 'Inilah',
    'hero.accent': 'peta laut.',
    'hero.sub': 'Lima pulau kertas, masing-masing dengan dioramanya sendiri.',
    'hero.tourLong': 'Gulir untuk tur',
    'hero.tourShort': 'Tur',
    'hero.listLong': 'Lihat semua dalam daftar',
    'hero.listShort': 'Daftar',

    'isl.0.ey': '01 / 05 · Teluk musim panas',
    'isl.0.from': 'sketsa kertas',
    'isl.0.to': 'bengkel kriya',
    'isl.0.line': 'Pondok pesisir hangat dengan kincir angin berputar, bengkel kayu, cerobong berasap, derek pelabuhan, dan perahu tertambat.',
    'isl.0.inspect': 'Inspeksi · Studio Tema',
    'isl.0.next': 'Berikutnya: Beacon Point',

    'isl.1.ey': '02 / 05 · Tebing musim gugur',
    'isl.1.from': 'cakrawala gelap',
    'isl.1.to': 'cahaya penuntun',
    'isl.1.line': 'Mercusuar bergaris biru-kertas yang menyapu cahaya malam di atas rumah penjaga, menara lonceng, dan api unggun musim gugur.',
    'isl.1.inspect': 'Inspeksi · Sinyal Morse',
    'isl.1.next': 'Berikutnya: Cinema Bay',

    'isl.2.ey': '03 / 05 · Teluk musim semi',
    'isl.2.from': 'cahaya sakura',
    'isl.2.to': 'lensa klasik',
    'isl.2.line': 'Paviliun fotografi fotogenik dengan kamera rangefinder kuningan raksasa, tripod kayu, gerbang sakura Polaroid, galeri cetak, dan jembatan lengkung.',
    'isl.2.inspect': 'Inspeksi · Kamera Kartu Pos',
    'isl.2.next': 'Berikutnya: Frost Observatory',

    'isl.3.ey': '04 / 05 · Es musim dingin',
    'isl.3.from': 'langit berbintang',
    'isl.3.to': 'orbit terpeta',
    'isl.3.line': 'Observatorium berkubah tembaga dengan tiang cuaca, sayap perpustakaan, anglo menyala, penguin berjalan, dan bongkahan es mengapung.',
    'isl.3.inspect': 'Inspeksi · Langit & Cuaca',
    'isl.3.next': 'Berikutnya: Volcanic Pagoda',

    'isl.4.ey': '05 / 05 · Puncak obsidian',
    'isl.4.from': 'bara & batu',
    'isl.4.to': 'puncak sakral',
    'isl.4.line': 'Gunung api basal berasap di samping pagoda merah bertingkat yang dimahkotai naga Asia yang terbang mengitari kepulauan.',
    'isl.4.inspect': 'Inspeksi · Kamera Naga',
    'isl.4.next': 'Ringkasan: Semua lima pulau',

    'card.sail': 'Berlayar lebih dekat',

    'cr.k': 'Indeks Kepulauan',
    'cr.h2': 'Lima pulau, edisi pajangan.',
    'cr.tally': 'Digambar langsung di Three.js dengan shader GLSL potongan kertas · Pratinjau visual',
    'cr.c0': 'Pesisir Musim Panas',
    'cr.c1': 'Tebing Musim Gugur',
    'cr.c2': 'Teluk Musim Semi',
    'cr.c3': 'Es Musim Dingin',
    'cr.c4': 'Puncak Obsidian',
    'cr.colophon': 'Pameran peta laut visual dengan pulau kontur prosedural, arsitektur kertas cel-shaded, batimetri bertingkat, dan pencahayaan siang/malam.',
    'cr.again': 'Berlayar lagi',
    'cr.openChart': 'Buka peta',
    'cr.takeHelm': 'Pegang kemudi',

    'compass.n': 'U',
    'compass.dirs': 'U,TL,T,TG,S,BD,B,BL',
    'hint.kb': 'Seret atau WASD / panah · Tahan Shift untuk turbo · Klik pulau untuk berlayar ke sana',
    'hint.tc': 'Seret untuk mengemudi, atau ketuk pulau untuk menuju ke sana',
    'ui.shoot': 'Potret',
    'ui.showUI': 'Tampilkan UI',
    'dock.aria': 'Mode tampilan',
    'dock.tour': 'Tur',
    'dock.chart': 'Peta',
    'dock.helm': 'Pegang kemudi',
    'dock.list': 'Daftar',

    'ins.aria': 'Inspektor Pulau dan Mini-Alat',
    'ins.exit': 'Keluar',
    'ins.exitAria': 'Keluar dari mode inspeksi',
    'ins.zoomOut': 'Perkecil',
    'ins.zoomIn': 'Perbesar',
    'ins.spin': 'Orbit otomatis',
    'ins.resetCam': 'Reset kamera',
    'ins.eyOrbit': '{num} / 05 · INSPEKSI 360°',
    'ins.hintOrbit': 'Seret di mana saja untuk orbit 360° · Gulir untuk zoom · Esc untuk keluar',
    'ins.hintOrbitTouch': 'Seret untuk orbit 360° · Cubit atau +/− untuk zoom',
    'ins.eyFly': '03 / 05 · KAMERA TERBANG BEBAS',
    'ins.titleFly': 'Kamera Kartu Pos',
    'ins.hintFly': 'Seret untuk melihat · WASD / Gulir untuk terbang · E/Q naik/turun · Shift turbo',
    'ins.hintFlyTouch': 'Seret untuk melihat · Cubit atau +/− untuk terbang · Pilih pulau',
    'ins.foldAria': 'Lipat panel',
    'ins.expandAria': 'Buka panel',

    'tool.atl.sec': 'Studio Tema · Palet Kertas',
    'tool.atl.classic': 'Klasik',
    'tool.atl.golden': 'Keemasan',
    'tool.atl.matcha': 'Matcha',
    'tool.atl.sepia': 'Peta Klasik',
    'tool.atl.spin': 'Kecepatan Kincir',
    'tool.atl.sun': 'Sudut Matahari',
    'tool.atl.amp': 'Gelombang Laut',
    'tool.atl.gust': 'Hembusan Angin',
    'tool.atl.gustOn': 'Angin Aktif!',
    'tool.atl.reset': 'Reset Tema Awal',

    'tool.bcn.sec': 'Pemancar Morse Mercusuar',
    'tool.bcn.ph': 'Ketik pesan (mis. SOS)',
    'tool.bcn.start': 'Kirim Morse',
    'tool.bcn.stop': 'Hentikan Sinyal',
    'tool.bcn.audio': 'Bunyi Bip',

    'tool.cin.fly': 'Terbang Cepat',
    'tool.cin.skyMap': 'Peta Langit',
    'tool.cin.filter': 'Filter Warna',
    'tool.cin.orig': 'Asli',
    'tool.cin.warm': 'Film Hangat',
    'tool.cin.blue': 'Cetak Biru',
    'tool.cin.noir': 'Nokturnal',
    'tool.cin.frame': 'Bingkai Sinema',
    'tool.cin.full': 'Penuh',
    'tool.cin.hideUI': 'Sembunyikan UI',
    'tool.cin.aerial': 'Panorama Kepulauan',
    'tool.cin.stamp': 'LIMA PULAU KERTAS',

    'tool.obs.time': 'Waktu Langit (Siang ↔ Malam)',
    'tool.obs.amp': 'Gelombang Laut',
    'tool.obs.surprise': 'Kejutan',
    'tool.obs.auroraHide': 'Aurora Aktif · Sembunyikan',
    'tool.obs.rainbowHide': 'Pelangi Aktif · Sembunyikan',
    'tool.obs.mist': 'Kabut Laut',
    'tool.obs.reset': 'Reset Cuaca',

    'tool.vol.perched': 'Hinggap di Pagoda',
    'tool.vol.soaring': 'Terbang Mengitari Pulau',
    'tool.vol.summon': 'Panggil Naga Terbang',
    'tool.vol.follow': 'Ikuti Kamera Naga',
    'tool.vol.following': 'Mengikuti Naga',
    'tool.vol.hint': 'Saksikan Naga Asia terbang mengitari 5 pulau atau kunci kamera mengikuti jalur terbangnya.',
  },
};

let lang = 'en';
try {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'en' || saved === 'id') lang = saved;
} catch { /* ignore */ }

const listeners = new Set();

export function getLang() {
  return lang;
}

export function t(key, vars = {}) {
  const raw = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export function applyDomTranslations(root = document) {
  if (!root) return;
  if (root === document) {
    document.documentElement.lang = lang;
    document.title = t('doc.title');
    const btnLang = document.getElementById('btnLang');
    if (btnLang) {
      btnLang.setAttribute('aria-label', t('lang.switchAria'));
      btnLang.title = t('lang.switchTitle');
      btnLang.querySelectorAll('.lg').forEach((el) => {
        el.classList.toggle('on', el.dataset.lang === lang);
      });
    }
  }
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  });
}

export function setLang(next) {
  if (next !== 'en' && next !== 'id') return;
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch { /* ignore */ }
  applyDomTranslations(document);
  listeners.forEach((fn) => fn(lang));
}

export function toggleLang() {
  setLang(lang === 'en' ? 'id' : 'en');
}

export function subscribeLang(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
