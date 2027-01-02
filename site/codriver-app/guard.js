// Runs before CoDriver itself, only in this copy (the phone on the project page). The app gets its own memory, clock, place and sample answers,
// so nothing it does reaches the real CoDriver on this address, its settings, or the visitor's phone. The app starts only once that is in place.
(() => {
  const put = (on, name, value) => Object.defineProperty(on, name, { configurable: true, get: () => value, set() {} });
  const html = document.documentElement, style = document.createElement('style'), net = window.fetch.bind(window), wait = window.setTimeout.bind(window);

  /* ----- its own memory ----- */
  const memory = () => { const m = new Map(); return { getItem: (k) => m.get(String(k)) ?? null, setItem: (k, v) => void m.set(String(k), String(v)), removeItem: (k) => void m.delete(String(k)), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  const local = memory(), session = memory(), none = async () => undefined, shelf = { match: none, matchAll: async () => [], put: none, add: none, addAll: none, delete: async () => false, keys: async () => [] };
  put(window, 'localStorage', local); put(window, 'sessionStorage', session); put(window, 'indexedDB', undefined);
  const shelves = { open: async () => shelf, match: none, has: async () => false, delete: async () => false, keys: async () => [] }; put(window, 'caches', shelves);
  put(navigator, 'serviceWorker', undefined); put(navigator, 'storage', undefined); put(document, 'cookie', '');

  /* ----- its own clock: it starts at half past five and stands still while nobody looks ----- */
  const Real = Date, half = new Real().setHours(17, 30, 0, 0); let paused = false, shift = half - Real.now(), held = 0;
  const now = () => (held || Real.now()) + shift;
  window.Date = new Proxy(Real, { construct: (D, a) => (a.length ? new D(...a) : new D(now())), apply: () => new Real(now()).toString(), get: (D, k) => (k === 'now' ? now : D[k]) });

  /* ----- what would ask the visitor for something, or leave the page ----- */
  const here = { latitude: 39.2877, longitude: -76.6115, accuracy: 8, heading: null, speed: 0, altitude: null, altitudeAccuracy: null }, at = (ok) => void wait(() => ok({ coords: here, timestamp: now() }), 0);
  put(navigator, 'geolocation', { watchPosition: (ok) => (at(ok), 1), getCurrentPosition: at, clearWatch() {} });
  put(navigator, 'wakeLock', { request: async () => ({ released: false, release: none, addEventListener() {} }) });
  const ask0 = new URLSearchParams(location.search), sharp = (n) => put(window, 'devicePixelRatio', Math.round(Math.min(2, Math.max(1, n)) * 100) / 100); sharp(+(ask0.get('sharp') ?? 2));
  put(navigator, 'getBattery', undefined); put(navigator, 'share', undefined); put(navigator, 'mediaDevices', undefined);
  put(navigator, 'clipboard', { writeText: () => Promise.reject(new Error('Not in the demo')), readText: () => Promise.reject(new Error('Not in the demo')) });
  for (const k of ['Notification', 'SpeechRecognition', 'webkitSpeechRecognition', 'DeviceOrientationEvent', 'EventSource', 'WebSocket', 'BroadcastChannel']) { try { delete window[k]; } catch { /* stays */ } if (k in window) put(window, k, undefined); }
  addEventListener('deviceorientation', (e) => e.stopImmediatePropagation(), true);

  /* ----- it runs only while it can be seen ----- */
  const raf = window.requestAnimationFrame.bind(window), due = new Map(), every = window.setInterval.bind(window); let ids = 0, asked = 0;
  const frame = (t) => { asked = 0; if (paused) return; for (const id of [...due.keys()]) { const f = due.get(id); if (!f) continue; due.delete(id); try { f(t); } catch (e) { reportError(e); } } }, ask = () => { if (!asked && !paused && due.size) asked = raf(frame); };
  window.requestAnimationFrame = (f) => { due.set(++ids, f); ask(); return ids; };
  window.cancelAnimationFrame = (id) => void due.delete(id);
  window.setInterval = (f, ms, ...a) => every(() => { if (!paused) f(...a); }, ms);
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => paused }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (paused ? 'hidden' : 'visible') });
  document.addEventListener('visibilitychange', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true); // the page outside says when

  /* ----- answers: the sample trip's were kept (scripts/codriver-app.mjs), the rest of the map's free services are asked as the app does ----- */
  const LIVE = /^https:\/\/(?:tiles\.openfreemap\.org|photon\.komoot\.io|valhalla1\.openstreetmap\.de|routing\.openstreetmap\.de|overpass-api\.de|overpass\.openstreetmap\.fr|overpass\.private\.coffee|basemap\.nationalmap\.gov)\//;
  /** A short name for a question: cyrb53 of the address and what was sent. The same places are asked of whichever Overpass server is quickest. */
  const key = (method, url, body) => { url = url.replace(/^https:\/\/overpass.*$/, 'overpass'); let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of `${method} ${url} ${body ?? ''}`) { const n = c.charCodeAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
  /** A list of places is asked for in two circles, one around each half of the way. Wherever the car is by now, the places there are the same: the key of such a question without its circle. */
  const like = (body) => { const q = `${body}`, lat = /%28nwr.*?around%3A[\d.]+%2C([\d.]+)/.exec(q)?.[1]; return lat ? key('', +lat > 39.34 ? 'towson' : 'downtown', q.replace(/around%3A[\d.-]+(?:%2C[\d.-]+)*/g, '')) : null; };
  const kept = net('./data/index.json').then((r) => r.json()).catch(() => ({})), json = (x) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
  const day = (n, h, m) => { const d = new Real(half + n * 864e5), p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(h)}:${p(m)}`; };
  const weather = () => json({ current: { temperature_2m: 64, weather_code: 1, is_day: demo.night ? 0 : 1, apparent_temperature: 63, wind_speed_10m: 6, us_aqi: 38 }, daily: { temperature_2m_max: [67], temperature_2m_min: [49], precipitation_probability_max: [5, 0, 10, 5, 0, 40, 20, 0, 5, 10], sunrise: [day(0, 6, 24), day(1, 6, 23)], sunset: [day(0, 19, 41), day(1, 19, 42)] } });
  window.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href), method = (init.method ?? input.method ?? 'GET').toUpperCase();
    if (/^(?:blob|data):$/.test(url.protocol)) return net(input, init);
    if (url.origin === location.origin) return method === 'HEAD' ? new Response(null) : /\/cameras\.json$/.test(url.pathname) ? net(input, init) : new Response(null, { status: 404 }); // the app's big lists of places are left out
    if (/open-meteo\.com$/.test(url.host)) return weather();
    if (!LIVE.test(url.href)) throw new TypeError('Not in the demo');
    const files = await kept, file = files[key(method, url.href, init.body)] ?? files[like(init.body)], answer = file ? net(`./data/${file}.json`, { signal: init.signal }) : net(input, init);
    if (!trip && /^valhalla1/.test(url.host)) answer.then((r) => r.ok, (e) => e.name === 'AbortError').then((ok) => { if (!ok) broken = true; }); // no first plan, no first screen
    return answer;
  };

  /* ----- no other company's pictures: our own app icons, the font's plain symbols in the player, drawn covers ----- */
  const tile = (day, night, art) => [day, night].map(([a, b]) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h120v120H0z"/>${art}</svg>`)}`);
  const ICONS = {
    maps: ['./icon.svg', './icon.svg'],
    music: tile(['#ff8a5c', '#d9366f'], ['#8a2f4f', '#4a1638'], '<path fill="#fff" d="M85.500 28.300v47.200a13 11 0 1 1-7-9.700V46.300L50.500 52v31.500a13 11 0 1 1-7-9.700V38.600q0-3 3-3.700l35-7.400q4-.8 4 .8z"/>'),
    phone: tile(['#3fa7a0', '#1f7a7c'], ['#1d5557', '#0f3638'], '<path fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" d="M44 31l9 19-7 7q6 12 18 18l7-7 19 9q-1 16-15 15Q34 86 29 46q-1-14 15-15z"/>'),
    messages: tile(['#6b8cff', '#4059d6'], ['#2c3f97', '#1a2560'], '<path fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" d="M34 33h52q8 0 8 8v32q0 8-8 8H59L43 94V81h-9q-8 0-8-8V41q0-8 8-8z"/><path stroke="#fff" stroke-width="7" stroke-linecap="round" d="M44 51h32M44 64h20"/>'),
    podcasts: tile(['#b58cff', '#7a4fe0'], ['#4f3494', '#2c1b5c'], '<g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"><path d="M60 28a11 11 0 0 1 11 11v17a11 11 0 0 1-22 0V39a11 11 0 0 1 11-11z"/><path d="M35 56a25 25 0 0 0 50 0M60 81v12"/></g>'),
    calendar: tile(['#f2b84b', '#d98a1f'], ['#7c5416', '#4a310b'], '<g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M37 35h46q7 0 7 7v41q0 7-7 7H37q-7 0-7-7V42q0-7 7-7zM30 54h60M45 27v14M75 27v14"/></g>'),
  };
  const cover = (a, b, art) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x2=".6" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h300v300H0z"/>${art}</svg>`)}`;
  const song = (id, title, artist, secs, tint, art) => ({ id, title, artist, album: 'Demo Drive', art, uri: 'spotify:', ms: secs * 1000, tint });

  const PAINT = { light: { hex: '#a9cbe6', shade: 0.28, style: 'vapor' }, dark: { hex: '#1d3357', shade: 0.5, style: 'vapor' } }, stores = []; let short = false, broken = false, chart = null, trip = null; const find = (...k) => stores.find((s) => k.every((x) => x in s.get()));
  const demo = (window.codriverDemo = {
    key, like, now, find, night: false, tap: false, broke: 0, say: null, escape: null, fell: null, symbol: { play: 'play_fill', pause: 'pause_fill', next: 'forward_end_fill', previous: 'backward_end_fill', shuffle: 'shuffle', repeat: 'repeat', once: 'repeat_1', add: 'plus_circle', added: 'checkmark_circle_fill', device: 'hifispeaker', share: 'square_arrow_up', queue: 'list_bullet', down: 'chevron_down', more: 'ellipsis', phone: 'device_phone_portrait', laptop: 'device_laptop', tablet: 'device_tablet_portrait', tv: 'tv', speaker: 'hifispeaker', car: 'car_fill', quiet: 'speaker_1_fill', loud: 'speaker_3_fill', search: 'search', library: 'music_albums', drag: 'line_horizontal_3', note: 'music_note_2', timer: 'timer', close: 'xmark', radio: 'dot_radiowaves_left_right', jam: 'person_2_fill', logo: 'music_note_2' },
    songs: [
      song('d1', 'Coastline After Midnight', 'The Sample Tapes', 214, 'rgb(122, 52, 66)', cover('#ff7e5f', '#5b2a86', '<circle cx="205" cy="112" r="58" fill="#ffd08a"/><path d="M0 214q75-46 150 0t150 0v86H0z" fill="#5b2a86" opacity=".75"/><path d="M0 246q75-40 150 0t150 0v54H0z" opacity=".28"/>')),
      song('d2', 'Green Lights', 'Exit 14B', 187, 'rgb(18, 84, 92)', cover('#12343b', '#0b1f24', '<g fill="none" stroke="#2bc0a4" stroke-width="16"><path d="M150 -20v130M150 190v130" opacity=".35"/></g><circle cx="150" cy="150" r="74" fill="#39e0b4"/><circle cx="150" cy="150" r="104" fill="none" stroke="#39e0b4" stroke-width="5" opacity=".45"/><circle cx="150" cy="150" r="132" fill="none" stroke="#39e0b4" stroke-width="3" opacity=".22"/>')),
      song('d3', 'Long Way Home', 'Exit 14B', 243, 'rgb(46, 52, 130)', cover('#4a6cf7', '#1a1446', '<path d="M118 300 146 130h8l28 170z" fill="#0d0a2b"/><path d="M149 300v-34h2v34zm0-56v-26h2v26zm0-44v-20h2v20zm0-34v-14h2v14z" fill="#ffd9a0" stroke="#ffd9a0" stroke-width="3"/><path d="M0 130h300v6H0z" fill="#ff8fb1"/><circle cx="150" cy="118" r="44" fill="#ff8fb1"/><path d="M0 134h300v40H0z" fill="#1a1446" opacity=".55"/>')),
      song('d4', 'Windows Down', 'Night Ferry', 201, 'rgb(128, 74, 22)', cover('#ffb347', '#e0533d', '<g fill="#fff3d6"><path d="M-20 60h200v14H-20zM40 104h280v14H40zM-20 148h240v14H-20zM90 192h230v14H90zM-20 236h180v14H-20z" opacity=".9"/></g>')),
      song('d5', 'Harbor Fog', 'Night Ferry', 262, 'rgb(62, 78, 96)', cover('#c9d6df', '#52667a', '<path d="M0 190h300v110H0z" fill="#33475b"/><path d="M70 190l14-30h120l24 30z" fill="#1f2d3a"/><path d="M100 160v-40h16v-22h10v22h46v40z" fill="#24384a"/><path d="M0 206h300M30 230h240M70 254h160" stroke="#9db2c4" stroke-width="5" opacity=".5"/><circle cx="232" cy="78" r="26" fill="#f6fafc" opacity=".8"/>')),
      song('d6', 'Sunday Engine', 'The Sample Tapes', 178, 'rgb(104, 28, 44)', cover('#2a0f16', '#6e1b2d', '<g fill="none" stroke="#ff5a6e"><circle cx="150" cy="150" r="112" stroke-width="10" stroke-dasharray="470 300" transform="rotate(130 150 150)"/><circle cx="150" cy="150" r="86" stroke-width="2" opacity=".5"/></g><path d="M150 150 222 92" stroke="#fff" stroke-width="9" stroke-linecap="round"/><circle cx="150" cy="150" r="17" fill="#fff"/>')),
    ],
    store: (s) => {
      stores.push(s); if ('detent' in s.get()) s.sub((n, was) => {
        if (n.settings) { s.set({ settings: false }); demo.say?.('Not in this demo'); } // its pages are about keys, accounts and wallpapers that this copy does not have
        if (demo.tap && n.list && n.list !== was.list && n.detent === 1 && n.pages.at(-1) === 'search') s.set({ detent: 2 }); // a list opens all the way where a finger cannot pull it up
        if (n.routes !== was.routes && n.routes.length) trip = { start: n.start, stops: n.stops, when: n.when, mode: n.mode, routes: n.routes };
        if (trip && n.routeError && !was.routeError) { s.set({ ...trip, routeError: '' }); demo.say?.('That route is not available right now'); } // the route service does not answer: the trip stays as it was
      }); return s;
    },
    get map() { return chart; }, set map(m) { chart = m; m.on('error', () => { demo.broke++; }); },
    icon: (app, look) => ICONS[app]?.[look === 'night' ? 1 : 0] ?? '',
    /** The app would leave the page here, for another app or a website. */
    set away(to) { const song = demo.view === 'dash' && /spotify/.test(to) && document.querySelector('[aria-label^="Playing "]'); if (song) song.click(); else demo.say?.('That opens outside CoDriver'); }, // the cover on the dashboard opens the player
    /** Light or dark: the app, its map and a calm color behind its screens. */
    look(theme) {
      demo.night = theme === 'dark'; const s = find('theme', 'mapLook'), sky = find('w', 'spot'); s?.set({ theme, mapLook: theme, paint: PAINT[theme], wall: 1000 }); const w = sky?.get().w; if (w) sky.set({ w: { ...w, icon: demo.night ? 'moon_stars_fill' : 'sun_max_fill', words: demo.night ? 'Mostly Clear' : 'Mostly Sunny' } });
    },
    /** How the phone is held: its rounded corners, island and bar keep room, as on an iPhone. Upright without a frame the screen is shorter, so the directions open all the way: GO would lie below the edge. */
    hold({ side, bare }) {
      put(window, 'orientation', side ? 90 : 0); const [t, r, b, l] = bare ? [0, 0, 0, 0] : side ? [0, 59, 21, 59] : [59, 0, 34, 0]; for (const [k, v] of Object.entries({ t, r, b, l })) html.style.setProperty(`--in-${k}`, `${v}px`); html.toggleAttribute('data-bare', bare);
      const low = bare && !side, s = find('detent', 'pages'), is = s?.get(); if (low !== short) { short = low; if (is?.pages.at(-1) === 'trip' && is.detent) s.set({ detent: low ? 2 : 1 }); }
    },
    /** On a page that scrolls, a finger only taps here; the app gets the whole hand in full screen. */
    touch(all) { demo.tap = !all; html.toggleAttribute('data-tap', !all); },
    pause(on) {
      if (on === paused) return; if (on) held = Real.now(); else { shift -= Real.now() - held; held = 0; }
      paused = on; html.toggleAttribute('data-paused', on); if (on) window.speechSynthesis?.cancel(); document.dispatchEvent(new Event('visibilitychange')); ask();
    },
    /** After the phone has turned: the app looks whether its map is really there, as it does when an iPhone comes back to it. */
    wake() { if (!paused) document.dispatchEvent(new Event('visibilitychange')); },
    /** How many real pixels the map draws for one of its own: a phone shown small needs fewer. */
    sharp(n) { const was = devicePixelRatio; sharp(n); if (demo.map && Math.abs(devicePixelRatio - was) > 0.12) { demo.map.setPixelRatio(devicePixelRatio); demo.map.redraw(); } },
    get failed() { return broken || !!document.querySelector('.rescue'); },
    get view() { return find('view', 'stops')?.get().view; },
    /** Which song is on, and whether it plays: the page outside makes the sound. */
    get tune() { const s = find('track', 'tint') ?? find('track', 'playing'), { track, playing } = s?.get() ?? {}; return playing && track ? demo.songs.findIndex((x) => x.id === track.id) : null; },
    /** The first screen stands: the trip is planned and the streets of its map are drawn (only those come in layers of a tile). */
    get ready() { const m = demo.map, { clientWidth: w, clientHeight: h } = html; return !!m && !!document.querySelector('.go') && m.isStyleLoaded() && m.areTilesLoaded() && m.queryRenderedFeatures([[w / 2 - 90, h / 2 - 90], [w / 2 + 90, h / 2 + 90]]).some((f) => f.sourceLayer); },
    /** What lies behind the app's controls right now: the map's own picture, or a color. The phone shows it while it turns. */
    backdrop(to) {
      const v = demo.view, c = v === 'maps' && demo.map?.getCanvas(); if (!c) { to.width = 1; to.height = 1; return v === 'music' ? find('track', 'tint')?.get().tint || '#222' : demo.night ? '#16263f' : '#d5e5f1'; }
      demo.map.redraw(); [to.width, to.height] = c.width > c.height ? [88, 40] : [40, 88]; to.getContext('2d').drawImage(c, 0, 0, to.width, to.height); return demo.night ? '#39455d' : '#faf8f1';
    },
  });

  style.textContent = `html[data-paused] *, html[data-paused] *::before, html[data-paused] *::after { animation-play-state: paused !important; }
html[data-tap]:not([data-in]), html[data-tap]:not([data-in]) * { overscroll-behavior: auto !important; } html[data-in] { overscroll-behavior: contain; } html[data-tap] *:not([role=slider]):not(input) { touch-action: pan-x pan-y !important; }
.tile-icon .art { border-radius: 23%; } .f7-icons.sp { display: block; line-height: 1; width: 1em; height: 1em; overflow: visible; text-align: center; }
.turn-cover, .avatar, html[data-bare] .map-wrap::after { display: none !important; }
:root { --glass: rgb(244 249 252 / .8); } :root[data-theme='dark'] { --glass: rgb(10 22 34 / .8); }`; document.head.append(style); // the phone outside covers its own turn; without a frame there is no clock to shade; cards a little less clear than in the app, so a small phone stays easy to read
  addEventListener('error', (e) => { if (/^ResizeObserver loop/.test(e.message)) e.preventDefault(); }); // Safari's note that a measurement comes one frame later, when the phone turns
  for (const t of ['pointermove', 'touchmove']) addEventListener(t, (e) => { if (demo.tap && (e.pointerType ?? 'touch') !== 'mouse' && !e.target.closest?.('[role=slider], input')) e.stopImmediatePropagation(); }, { capture: true, passive: true });
  let inside = false; const use = (on) => { if (on !== inside) html.toggleAttribute('data-in', (inside = on)); }; addEventListener('pointerdown', (e) => use(e.pointerType === 'mouse'), true); document.addEventListener('mouseleave', () => use(false));
  addEventListener('wheel', (e) => { if (demo.tap && !inside) e.stopImmediatePropagation(); }, { capture: true, passive: true }); // until the phone is clicked, a wheel over it scrolls the page; from then on it stays in the phone
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.menu, .settings')) demo.escape?.(); });
  addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && new URL(a.href, location.href).origin !== location.origin) { e.preventDefault(); demo.away = a.href; } }, true);
  window.open = (u) => { demo.away = u; return null; };

  /* ----- where it starts: downtown Baltimore, with the way to Towson University planned ----- */
  const theme = ask0.get('look') === 'dark' ? 'dark' : 'light', towson = { id: 'sample:towson', name: 'Towson University', lat: 39.39602, lng: -76.61766, kind: 'place', label: 'University', address: 'Towson, MD' };
  demo.night = theme === 'dark'; demo.hold({ side: innerWidth > innerHeight, bare: ask0.has('bare') });
  local.setItem('codriver', JSON.stringify({ demo: true, welcomed: true, sites: true, voice: false, borders: false, suggestWidgets: false, mine: ['phone', 'messages', 'podcasts', 'calendar'], homeApps: ['maps', 'music', 'phone', 'messages', 'podcasts', 'calendar'], dockApps: ['maps', 'music'], theme, mapLook: theme, wall: 1000, paint: PAINT[theme], recents: [{ ...towson, at: now() }] }));
  local.setItem('codriver.at', JSON.stringify({ lat: here.latitude, lng: here.longitude })); local.setItem('codriver.icons', JSON.stringify({ at: now() + 1e12, urls: {} }));
  local.setItem('codriver.trip', JSON.stringify({ start: null, stops: [{ id: 's1', place: towson }], routes: [], sel: 0, when: null, mode: 'car', at: now(), nav: null }));

  /* ----- the app, only if it cannot reach the real memory ----- */
  demo.safe = window.localStorage === local && window.sessionStorage === session && window.caches === shelves && window.indexedDB === undefined && navigator.serviceWorker === undefined && !document.cookie;
  if (!demo.safe) return; const app = document.createElement('script'); app.type = 'module'; app.src = document.currentScript.dataset.app; app.onerror = () => { broken = true; }; document.head.append(app);
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => { if (demo.failed) demo.fell?.(); }).observe(document.getElementById('root'), { childList: true })); // told before its "stopped" screen is ever painted
})();
