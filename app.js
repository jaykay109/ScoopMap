/* Scoop Map — mark dog waste now, pick it up later.
   All data stays on the device (localStorage). */
(() => {
  'use strict';
  const KEY = 'scoopmap.v1';
  const OLD_MS = 2 * 24 * 3600e3;          // older than 2 days shows red
  const $ = (id) => document.getElementById(id);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const HOUR = 3600e3, DAY = 24 * HOUR;
  const DOG_COLORS = ['#d9480f', '#1c7ed6', '#7048e8', '#2b8a3e', '#c2255c', '#0c8599'];
  // Standard 1-7 fecal score used by vets (2 is ideal).
  const SCORES = [null, 'Hard, dry pellets', 'Firm and segmented (ideal)', 'Log-shaped, moist', 'Soggy, loses shape', 'Very moist piles', 'No shape, some texture', 'Watery puddle'];
  const FLAGS = ['Blood', 'Mucus', 'Worms', 'Foreign object', 'Odd colour', 'Straining'];
  const esc = (v) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- state ----------
  let state = load();
  let mode = 'mark';
  let zoom = 1;
  let undoFn = null, toastTimer = null;
  let lastAddedId = null;

  function defaults() {
    const a = { id: uid(), name: 'Back yard', type: 'photo', image: null, created: Date.now() };
    return { areas: [a], spots: [], dogs: [], current: a.id, showPicked: false, lastDog: null };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.areas) && s.areas.length) { if (!Array.isArray(s.dogs)) s.dogs = []; return s; }
    } catch (e) { /* ignore */ }
    return defaults();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); updateBadge(); return true; }
    catch (e) { toast('Phone storage is full. Try a smaller photo or delete an area.'); return false; }
  }
  const area = () => state.areas.find(a => a.id === state.current) || state.areas[0];
  const spotsIn = (a) => state.spots.filter(s => s.areaId === a.id);
  const active = (a) => spotsIn(a).filter(s => !s.picked).sort((x, y) => x.created - y.created);
  const dogById = (id) => state.dogs.find(d => d.id === id);
  const dogColor = (d) => (d && /^#[0-9a-f]{6}$/i.test(d.color)) ? d.color : '#ffffff';
  const entriesFor = (d) => state.spots.filter(s => s.dogId === d.id).sort((x, y) => y.created - x.created);
  function currentDogId() {
    if (state.dogs.length === 1) return state.dogs[0].id;
    return dogById(state.lastDog) ? state.lastDog : null;
  }
  // Home-screen icon badge = spots waiting everywhere (where supported).
  function updateBadge() {
    try {
      const n = state.spots.filter(s => s.areaId && !s.picked).length;
      if (!navigator.setAppBadge) return;
      (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  // ---------- helpers ----------
  function ago(t) {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d === 1 ? '' : 's'} ago`;
  }
  function buzz() { try { navigator.vibrate && navigator.vibrate(12); } catch (e) { /* ignore */ } }
  function pinSvg(label, s) {
    const d = s && dogById(s.dogId);
    const ring = d ? ` style="--dog:${dogColor(d)}"` : '';
    return `<span class="poo" aria-hidden="true">\u{1F4A9}</span><span class="badge${d ? ' has-dog' : ''}"${ring}>${label}</span>`;
  }
  function pinClass(s) {
    if (s.picked) return 'pin done';
    return 'pin' + (Date.now() - s.created > OLD_MS ? ' old' : '') + (s.id === lastAddedId ? ' new' : '');
  }
  function labelFor(s, list) { return s.picked ? '✓' : String(list.indexOf(s) + 1); }

  // ---------- rendering ----------
  function render() {
    renderAreas();
    renderStage();
    renderTally();
    renderWho();
    $('dogsDot').hidden = !alerts().length;
    lastAddedId = null;
  }

  function renderAreas() {
    const nav = $('areas');
    nav.innerHTML = '';
    state.areas.forEach(a => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.setAttribute('aria-current', String(a.id === state.current));
      b.textContent = a.name;
      const n = active(a).length;
      if (n) { const s = document.createElement('span'); s.className = 'n'; s.textContent = n; b.append(s); }
      b.onclick = () => { state.current = a.id; zoom = 1; save(); render(); };
      nav.append(b);
    });
    const add = document.createElement('button');
    add.className = 'chip add';
    add.textContent = '+ Add area';
    add.onclick = () => openAreaDlg(null);
    nav.append(add);
    const cur = nav.querySelector('[aria-current=true]');
    if (cur) cur.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  function renderTally() {
    const a = area();
    const n = active(a).length;
    $('countNum').textContent = n;
    $('countLbl').textContent = n === 1 ? 'spot to pick up' : 'spots to pick up';
    const week = Date.now() - 7 * 24 * 3600e3;
    const done = state.spots.filter(s => s.picked && s.picked > week).length;
    $('weekLbl').textContent = done ? `${done} picked up in the last 7 days, all areas` : '';
  }

  function renderStage() {
    const a = area();
    const isMap = a.type === 'map';
    $('photoScroll').hidden = isMap;
    $('photoZoom').hidden = isMap;
    $('map').hidden = !isMap;
    $('locateBtn').hidden = !isMap;
    if (isMap) { renderMap(a); } else { stopWatch(); renderPhoto(a); }
    renderHint(a);
  }

  function renderHint(a) {
    const h = $('hint');
    const n = active(a).length;
    if (mode === 'pick') {
      h.textContent = n ? 'Tap a 💩 once it’s picked up.' : 'All clear here. Nice work.';
    } else if (a.type === 'photo' && !a.image && !spotsIn(a).length) {
      h.innerHTML = '';
      const t = document.createElement('span');
      t.textContent = 'Tap anywhere to mark a spot. For a real view, add a yard photo in ';
      const b = document.createElement('b'); b.textContent = '••• settings';
      h.append(t, b, document.createTextNode('.'));
    } else if (!n) {
      h.textContent = a.type === 'map' ? 'Tap the map, or pin where you’re standing.' : 'Tap where you saw it to mark it.';
    } else {
      h.textContent = '';
    }
  }

  // ----- photo areas -----
  const photoEl = $('photo'), wrap = $('photoWrap'), scroller = $('photoScroll');
  let naturalRatio = 4 / 3;

  function renderPhoto(a) {
    if (a.image) {
      $('lawn').style.display = 'none';
      photoEl.style.display = '';
      if (photoEl.dataset.areaId !== a.id || photoEl.getAttribute('src') !== a.image) {
        photoEl.dataset.areaId = a.id;
        photoEl.onload = () => { naturalRatio = photoEl.naturalWidth / photoEl.naturalHeight || 4 / 3; layoutPhoto(); };
        photoEl.src = a.image;
      } else if (photoEl.complete && photoEl.naturalWidth) {
        naturalRatio = photoEl.naturalWidth / photoEl.naturalHeight;
      }
    } else {
      photoEl.removeAttribute('src');
      photoEl.dataset.areaId = '';
      photoEl.style.display = 'none';
      $('lawn').style.display = '';
      naturalRatio = 4 / 3;
    }
    layoutPhoto();
    renderPhotoPins(a);
  }

  function layoutPhoto() {
    const W = scroller.clientWidth, H = scroller.clientHeight;
    if (!W || !H) return;
    let w = W, h = W / naturalRatio;
    if (h > H) { h = H; w = H * naturalRatio; }
    wrap.style.width = Math.round(w * zoom) + 'px';
    wrap.style.height = Math.round(h * zoom) + 'px';
  }

  function renderPhotoPins(a) {
    const box = $('pins');
    box.innerHTML = '';
    const list = active(a);
    const shown = spotsIn(a).filter(s => !s.picked || state.showPicked);
    shown.sort((x, y) => (x.picked ? 0 : 1) - (y.picked ? 0 : 1)); // active on top
    shown.forEach(s => {
      const b = document.createElement('button');
      b.className = pinClass(s);
      b.style.left = (s.x * 100) + '%';
      b.style.top = (s.y * 100) + '%';
      const dn = dogById(s.dogId);
      b.setAttribute('aria-label', `Spot ${labelFor(s, list)}${dn ? ', ' + dn.name : ''}, ${ago(s.created)}`);
      b.innerHTML = pinSvg(labelFor(s, list), s);
      b.onclick = (e) => { e.stopPropagation(); onPinTap(s); };
      box.append(b);
    });
  }

  wrap.addEventListener('click', (e) => {
    if (mode !== 'mark') return;
    const r = wrap.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    addSpot({ x, y });
  });

  document.querySelectorAll('#photoZoom button').forEach(b => {
    b.onclick = () => {
      const prev = zoom;
      zoom = Math.min(4, Math.max(1, zoom * (b.dataset.z === '1' ? 1.5 : 1 / 1.5)));
      if (zoom < 1.05) zoom = 1;
      // keep the centre of the view in place
      const cx = (scroller.scrollLeft + scroller.clientWidth / 2) / prev;
      const cy = (scroller.scrollTop + scroller.clientHeight / 2) / prev;
      layoutPhoto();
      scroller.scrollLeft = cx * zoom - scroller.clientWidth / 2;
      scroller.scrollTop = cy * zoom - scroller.clientHeight / 2;
    };
  });

  // ----- map areas -----
  let map = null, layer = null, meMarker = null, meAcc = null, watchId = null, lastFix = null;
  const markers = new Map();

  function ensureMap() {
    if (map || !window.L) return map;
    map = L.map('map', { zoomControl: false, maxZoom: 21 });
    L.control.zoom({ position: 'topright' }).addTo(map);
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 19, maxZoom: 21, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics'
    });
    const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: 19, maxZoom: 21, attribution: '© OpenStreetMap contributors'
    });
    sat.addTo(map);
    L.control.layers({ Satellite: sat, Street: street }, null, { position: 'topleft' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    map.on('click', (e) => { if (mode === 'mark') addSpot({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    map.on('dragstart zoomstart', (e) => { if (e.type === 'dragstart') map._provisional = false; });
    map.on('moveend', () => {
      const a = area();
      if (a.type !== 'map' || map._provisional) return;
      const c = map.getCenter();
      a.center = [c.lat, c.lng]; a.zoom = map.getZoom();
      save();
    });
    return map;
  }

  function renderMap(a) {
    if (!ensureMap()) {
      $('hint').textContent = 'Map needs an internet connection to load the first time.';
      return;
    }
    setTimeout(() => map.invalidateSize(), 0);
    if (map._areaId !== a.id) {
      map._areaId = a.id;
      if (a.center) map.setView(a.center, a.zoom || 19);
      else {
        const pts = spotsIn(a).map(s => [s.lat, s.lng]);
        if (pts.length) map.fitBounds(pts, { maxZoom: 19, padding: [40, 40] });
        else if (lastFix) map.setView([lastFix.lat, lastFix.lng], 19);
        else { map._provisional = true; map.setView([39.5, -98.35], 4); } // until we get a GPS fix
      }
    }
    layer.clearLayers(); markers.clear();
    const list = active(a);
    const shown = spotsIn(a).filter(s => !s.picked || state.showPicked);
    shown.forEach(s => {
      const icon = L.divIcon({ className: 'pin-icon', html: `<div class="${pinClass(s)}">${pinSvg(labelFor(s, list), s)}</div>`, iconSize: [44, 44], iconAnchor: [22, 22] });
      const m = L.marker([s.lat, s.lng], { icon, zIndexOffset: s.picked ? -100 : 0, keyboard: true, title: `Spot ${labelFor(s, list)}` });
      m.on('click', () => onPinTap(s));
      m.addTo(layer); markers.set(s.id, m);
    });
    startWatch();
  }

  function startWatch() {
    if (watchId !== null || !navigator.geolocation) return;
    watchId = navigator.geolocation.watchPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
  }
  function stopWatch() {
    if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  function onFix(p) {
    lastFix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    if (!map) return;
    const ll = [lastFix.lat, lastFix.lng];
    const a = area();
    // A brand-new map area starts wherever you are.
    if (a.type === 'map' && map._provisional) { map._provisional = false; map.setView(ll, 19); }
    if (!meMarker) {
      meAcc = L.circle(ll, { radius: lastFix.acc, color: '#2a7fff', weight: 1, fillOpacity: .12, interactive: false }).addTo(map);
      meMarker = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [16, 16] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
    } else { meMarker.setLatLng(ll); meAcc.setLatLng(ll).setRadius(lastFix.acc); }
  }

  $('locateBtn').onclick = () => {
    if (!navigator.geolocation) { toast('This device can’t share its location.'); return; }
    const btn = $('locateBtn');
    const pinAt = (lat, lng, acc) => {
      addSpot({ lat, lng, acc: Math.round(acc) });
      map && map.setView([lat, lng], Math.max(map.getZoom(), 19));
    };
    // The live location watch is usually fresher than a new one-off request.
    if (lastFix && Date.now() - lastFix.t < 4000) { pinAt(lastFix.lat, lastFix.lng, lastFix.acc); return; }
    btn.disabled = true; btn.lastChild.textContent = ' Finding you…';
    navigator.geolocation.getCurrentPosition((p) => {
      btn.disabled = false; btn.lastChild.textContent = ' Pin my spot';
      onFix(p);
      pinAt(p.coords.latitude, p.coords.longitude, p.coords.accuracy);
    }, (err) => {
      btn.disabled = false; btn.lastChild.textContent = ' Pin my spot';
      toast(err.code === 1 ? 'Location permission is off. Allow it in your browser settings.' : 'Couldn’t get a GPS fix. Try again outside.');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  function metres(a, b) {
    const R = 6371e3, t = Math.PI / 180;
    const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // ---------- actions ----------
  function addSpot(pos) {
    const a = area();
    const s = Object.assign({ id: uid(), areaId: a.id, dogId: currentDogId(), created: Date.now(), picked: null, note: '', score: null, flags: [] }, pos);
    state.spots.push(s);
    lastAddedId = s.id;
    if (!save()) { state.spots.pop(); return; }
    buzz();
    render();
    const d = dogById(s.dogId);
    toast(d ? `Marked for ${d.name}` : 'Spot marked', () => { state.spots = state.spots.filter(x => x.id !== s.id); save(); render(); });
  }

  function onPinTap(s) {
    if (mode === 'pick' && !s.picked) { pickUp(s); return; }
    openSpotDlg(s);
  }

  function pickUp(s) {
    s.picked = Date.now(); save(); buzz(); render();
    const left = active(area()).length;
    toast(left ? `Picked up. ${left} to go.` : 'All picked up!', () => { s.picked = null; save(); render(); });
  }

  // ---------- spot dialog ----------
  let openSpot = null;
  function openSpotDlg(s) {
    openSpot = s;
    const ar = state.areas.find(a => a.id === s.areaId);
    if (!ar) {
      $('spotTitle').textContent = 'Logged';
    } else {
      const list = active(ar);
      $('spotTitle').textContent = (s.picked ? 'Picked up' : `Spot ${list.indexOf(s) + 1}`) + (ar.id !== state.current ? ` · ${ar.name}` : '');
    }
    let meta = ar ? `Marked ${ago(s.created)}` : `Logged ${ago(s.created)}, no location`;
    if (s.picked) meta += ` · picked up ${ago(s.picked)}`;
    if (s.acc) meta += ` · GPS ±${s.acc} m`;
    if (s.lat != null && lastFix && Date.now() - lastFix.t < 60e3) {
      const d = metres(lastFix, s);
      meta += ` · ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} from you`;
    }
    $('spotMeta').textContent = meta;
    $('spotNote').value = s.note || '';
    $('spotWhen').value = toLocalInput(s.created);
    $('spotWhen').max = toLocalInput(Date.now());
    const dir = $('spotDirections');
    if (s.lat != null) { dir.hidden = false; dir.href = `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`; }
    else dir.hidden = true;
    $('spotToggle').hidden = !ar;
    $('spotToggle').textContent = s.picked ? 'Not picked up yet' : 'Picked up';
    renderSpotExtras(s);
    $('spotDlg').showModal();
  }
  function toLocalInput(t) {
    const d = new Date(t), z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
  }
  function renderSpotExtras(s) {
    $('dogPickRow').hidden = !state.dogs.length;
    const dp = $('dogPick');
    dp.innerHTML = state.dogs.map(d => `<button type="button" class="dog-chip" data-id="${esc(d.id)}" aria-pressed="${s.dogId === d.id}" style="--dog:${dogColor(d)}">${esc(d.name)}</button>`).join('');
    dp.querySelectorAll('button').forEach(b => b.onclick = () => {
      s.dogId = s.dogId === b.dataset.id ? null : b.dataset.id;
      if (s.dogId) state.lastDog = s.dogId;
      save(); renderSpotExtras(s);
    });
    $('scoreRow').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.s === s.score)));
    $('scoreLbl').textContent = s.score ? `${s.score} · ${SCORES[s.score]}` : 'Tap a number if you checked. 2 is ideal.';
    $('flagRow').querySelectorAll('input').forEach(i => { i.checked = (s.flags || []).includes(i.value); });
  }
  $('scoreRow').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(n => `<button type="button" data-s="${n}" class="sc${n}" aria-pressed="false" aria-label="${n}: ${SCORES[n]}">${n}</button>`).join('');
  $('scoreRow').querySelectorAll('button').forEach(b => b.onclick = () => {
    if (!openSpot) return;
    const n = +b.dataset.s;
    openSpot.score = openSpot.score === n ? null : n;
    save(); renderSpotExtras(openSpot);
  });
  $('flagRow').innerHTML = FLAGS.map(f => `<label class="flag"><input type="checkbox" value="${esc(f)}"><span>${esc(f)}</span></label>`).join('');
  $('flagRow').querySelectorAll('input').forEach(i => i.onchange = () => {
    if (!openSpot) return;
    openSpot.flags = [...$('flagRow').querySelectorAll('input:checked')].map(x => x.value);
    save();
  });
  $('spotWhen').addEventListener('change', () => {
    const t = new Date($('spotWhen').value).getTime();
    if (openSpot && !isNaN(t) && t <= Date.now() + 60e3) { openSpot.created = t; save(); }
  });
  $('spotNote').addEventListener('change', () => { if (openSpot) { openSpot.note = $('spotNote').value.trim(); save(); } });
  $('spotDlg').addEventListener('close', () => {
    if (openSpot) { openSpot.note = $('spotNote').value.trim(); save(); }
    openSpot = null;
    render(); renderDogs();
  });
  $('spotToggle').onclick = () => {
    const s = openSpot; $('spotDlg').close();
    if (!s) return;
    if (s.picked) { s.picked = null; save(); render(); } else pickUp(s);
  };
  $('spotDelete').onclick = () => {
    const s = openSpot; $('spotDlg').close();
    if (!s) return;
    const i = state.spots.indexOf(s);
    state.spots.splice(i, 1); save(); render(); renderDogs();
    toast(s.areaId ? 'Spot deleted' : 'Entry deleted', () => { state.spots.splice(i, 0, s); save(); render(); renderDogs(); });
  };

  // ---------- area dialog ----------
  let editing = null;
  function openAreaDlg(a) {
    editing = a;
    $('areaDlgTitle').textContent = a ? 'Area settings' : 'New area';
    $('areaName').value = a ? a.name : '';
    $('areaName').placeholder = state.areas.length ? 'Front yard' : 'Back yard';
    $('areaTypeSet').hidden = !!a;
    document.querySelector(`input[name=atype][value=${a ? a.type : 'photo'}]`).checked = true;
    $('areaPhoto').value = '';
    $('photoField').querySelector('label').firstChild.textContent = a && a.image ? 'Replace yard photo ' : 'Yard photo ';
    $('areaDelete').hidden = !a;
    $('showPickedRow').hidden = !a;
    $('showPicked').checked = !!state.showPicked;
    syncPhotoField();
    $('areaDlg').showModal();
  }
  function syncPhotoField() {
    const t = editing ? editing.type : document.querySelector('input[name=atype]:checked').value;
    $('photoField').hidden = t !== 'photo';
  }
  document.querySelectorAll('input[name=atype]').forEach(r => r.addEventListener('change', syncPhotoField));
  $('areaMenuBtn').onclick = () => openAreaDlg(area());
  $('areaCancel').onclick = () => $('areaDlg').close();

  $('areaForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('areaName').value.trim() || $('areaName').placeholder;
    const file = $('areaPhoto').files[0];
    let image;
    if (file) {
      try { image = await shrink(file); }
      catch (err) { toast('Couldn’t read that photo. Try another.'); return; }
    }
    if (editing) {
      editing.name = name;
      if (image) editing.image = image;
      state.showPicked = $('showPicked').checked;
    } else {
      const type = document.querySelector('input[name=atype]:checked').value;
      const a = { id: uid(), name, type, image: image || null, created: Date.now() };
      state.areas.push(a); state.current = a.id; zoom = 1;
    }
    save();
    $('areaDlg').close();
    render();
  });

  $('areaDelete').onclick = async () => {
    const a = editing;
    if (!a) return;
    const n = spotsIn(a).length;
    const ok = await confirmBox(`Delete “${a.name}”${n ? ` and its ${n} spot${n === 1 ? '' : 's'}` : ''}? Your dogs’ history is kept. This can’t be undone.`);
    if (!ok) return;
    state.areas = state.areas.filter(x => x.id !== a.id);
    state.spots.forEach(s => {
      if (s.areaId === a.id && s.dogId) { s.areaId = null; delete s.x; delete s.y; delete s.lat; delete s.lng; delete s.acc; }
    });
    state.spots = state.spots.filter(s => s.areaId !== a.id);
    if (!state.areas.length) { const d = defaults(); state.areas = d.areas; }
    state.current = state.areas[0].id;
    save(); $('areaDlg').close(); render();
  };

  function confirmBox(msg) {
    return new Promise(res => {
      const d = $('confirmDlg');
      $('confirmMsg').textContent = msg;
      d.returnValue = '';
      d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true });
      d.showModal();
    });
  }

  // Downscale photos so several yards fit in phone storage.
  function shrink(file, max = 1600, q = 0.78) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', q));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
      img.src = url;
    });
  }

  // ---------- mode ----------
  function setMode(m) {
    mode = m;
    $('modeMark').setAttribute('aria-checked', String(m === 'mark'));
    $('modePick').setAttribute('aria-checked', String(m === 'pick'));
    document.body.classList.toggle('pick', m === 'pick');
    wrap.style.cursor = m === 'mark' ? 'crosshair' : 'default';
    renderHint(area());
    renderWho();
  }
  $('modeMark').onclick = () => setMode('mark');
  $('modePick').onclick = () => setMode('pick');

  // ---------- dogs ----------
  function renderWho() {
    const row = $('whoRow');
    const show = state.dogs.length > 1 && mode === 'mark';
    row.hidden = !show;
    if (!show) return;
    const cur = currentDogId();
    row.innerHTML = '<span class="lbl">Who went?</span>' + state.dogs.map(d =>
      `<button type="button" class="dog-chip" data-id="${esc(d.id)}" aria-pressed="${d.id === cur}" style="--dog:${dogColor(d)}">${esc(d.name)}</button>`).join('');
    row.querySelectorAll('button').forEach(b => b.onclick = () => {
      state.lastDog = state.lastDog === b.dataset.id ? null : b.dataset.id;
      save(); renderWho();
    });
  }

  function fmtGap(ms) {
    if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60000))} min`;
    if (ms < 48 * HOUR) return `${Math.round(ms / HOUR)} h`;
    return `${Math.round(ms / DAY)} days`;
  }
  function fmtHour(h) { return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; }
  function fmtWhen(t) {
    const d = new Date(t), now = new Date();
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
    if (t >= day0.getTime()) return `Today ${time}`;
    if (t >= day0.getTime() - DAY) return `Yesterday ${time}`;
    if (t >= day0.getTime() - 6 * DAY) return `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  function dogStats(d) {
    const now = Date.now();
    const all = entriesFor(d);                       // newest first
    const day0 = new Date(); day0.setHours(0, 0, 0, 0);
    const recent = all.filter(s => s.created > now - 14 * DAY);
    const span = recent.length ? Math.min(14, Math.max(1, (now - recent[recent.length - 1].created) / DAY)) : 1;
    const asc = recent.slice().reverse();
    const gaps = [];
    for (let i = 1; i < asc.length; i++) gaps.push(asc[i].created - asc[i - 1].created);
    gaps.sort((x, y) => x - y);
    const median = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
    const p90 = gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * 0.9))] : null;
    const since = all.length ? now - all[0].created : null;
    const hours = new Array(24).fill(0);
    all.filter(s => s.created > now - 30 * DAY).forEach(s => { hours[new Date(s.created).getHours()]++; });
    return {
      last: all[0], since, median,
      today: all.filter(s => s.created >= day0.getTime()).length,
      perDay: recent.length / span,
      overdue: gaps.length >= 4 && since > Math.max(1.5 * p90, 12 * HOUR),
      hours,
      loose: all.filter(s => s.created > now - 2 * DAY && s.score >= 6).length,
      flagged: all.filter(s => s.created > now - 7 * DAY && s.flags && s.flags.length),
      recent: all.slice(0, 5)
    };
  }
  // Peak hours of the day, e.g. "7am and 6pm".
  function usualTimes(hours) {
    const max = Math.max(...hours);
    if (max < 2) return '';
    const peaks = [];
    for (let h = 0; h < 24; h++) {
      const c = hours[h];
      if (c >= Math.max(2, max * 0.5) && c >= hours[(h + 23) % 24] && c > hours[(h + 1) % 24]) peaks.push(h);
    }
    const list = peaks.slice(0, 4).map(fmtHour);
    return list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0] || '';
  }

  function alerts() {
    const out = [];
    state.dogs.forEach(d => {
      const st = dogStats(d);
      if (st.overdue) out.push({ kind: 'warn', text: `${d.name} hasn’t gone in ${fmtGap(st.since)}. Usually about every ${fmtGap(st.median)}.` });
      if (st.loose >= 2) out.push({ kind: 'health', text: `${d.name} has had ${st.loose} loose ones (score 6–7) in the last 2 days. If it keeps up, check with your vet.` });
      const fl = new Set();
      st.flagged.forEach(s => s.flags.forEach(f => fl.add(f.toLowerCase())));
      if (fl.size) out.push({ kind: 'health', text: `${d.name}: ${[...fl].join(', ')} noted in the last week.` });
    });
    const old = state.spots.filter(s => s.areaId && !s.picked && Date.now() - s.created > OLD_MS).length;
    if (old) out.push({ kind: 'warn', text: `${old} spot${old === 1 ? ' has' : 's have'} been waiting more than 2 days.` });
    return out;
  }

  function renderDogs() {
    if ($('dogsView').hidden) return;
    $('alerts').innerHTML = alerts().map(a => `<div class="alert ${a.kind}">${esc(a.text)}</div>`).join('');
    const list = $('dogList');
    if (!state.dogs.length) {
      list.innerHTML = `<div class="empty"><span class="big" aria-hidden="true">\u{1F415}</span><p><b>Add your dog</b> to tag each spot, learn their routine and keep health notes for the vet.</p></div>`;
      return;
    }
    list.innerHTML = state.dogs.map(d => {
      const st = dogStats(d);
      const max = Math.max(1, ...st.hours);
      const usual = usualTimes(st.hours);
      const rows = st.recent.map(s => {
        const ar = state.areas.find(a => a.id === s.areaId);
        const bits = [ar ? ar.name : 'No location'];
        if (s.flags && s.flags.length) bits.push(s.flags.join(', '));
        return `<li><button type="button" data-entry="${esc(s.id)}">
          <span class="when">${esc(fmtWhen(s.created))}</span>
          <span class="where">${esc(bits.join(' · '))}</span>
          ${s.score ? `<span class="sc sc${s.score}" title="${esc(SCORES[s.score])}">${s.score}</span>` : '<span class="sc none">–</span>'}
        </button></li>`;
      }).join('');
      return `<article class="dog-card" style="--dog:${dogColor(d)}">
        <header><span class="dog-dot"></span><h2>${esc(d.name)}</h2><button type="button" class="link-btn" data-edit="${esc(d.id)}">Edit</button></header>
        <div class="dog-stats">
          <div><b>${st.last ? esc(fmtGap(st.since)) : '–'}</b><small>${st.last ? 'since last' : 'nothing yet'}</small></div>
          <div><b>${st.today}</b><small>today</small></div>
          <div><b>${st.perDay ? st.perDay.toFixed(1) : '–'}</b><small>a day, 2 weeks</small></div>
        </div>
        <div class="hours" role="img" aria-label="When ${esc(d.name)} goes, by hour, last 30 days">${st.hours.map((c, h) => `<i style="--v:${(c / max).toFixed(2)}" title="${fmtHour(h)}: ${c}"></i>`).join('')}</div>
        <div class="hours-axis" aria-hidden="true"><span>12am</span><span>6am</span><span>noon</span><span>6pm</span><span>12am</span></div>
        <p class="usual">${usual ? `Usually around ${esc(usual)}` : 'Log a few more to see a routine.'}</p>
        <button type="button" class="btn primary wide" data-log="${esc(d.id)}">Log one now</button>
        ${rows ? `<ul class="entries">${rows}</ul>` : ''}
      </article>`;
    }).join('');
    list.querySelectorAll('[data-log]').forEach(b => b.onclick = () => logNow(b.dataset.log));
    list.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openDogDlg(dogById(b.dataset.edit)));
    list.querySelectorAll('[data-entry]').forEach(b => b.onclick = () => {
      const s = state.spots.find(x => x.id === b.dataset.entry);
      if (s) openSpotDlg(s);
    });
  }

  function logNow(dogId) {
    const s = { id: uid(), areaId: null, dogId, created: Date.now(), picked: null, note: '', score: null, flags: [] };
    state.spots.push(s);
    state.lastDog = dogId;
    if (!save()) { state.spots.pop(); return; }
    buzz(); renderDogs(); render();
    openSpotDlg(s);
  }

  // dogs view open/close (uses #dogs so the phone's back button works)
  let pushedDogs = false;
  function syncView() {
    const on = location.hash === '#dogs';
    $('dogsView').hidden = !on;
    if (on) renderDogs();
    else if (area().type === 'photo') layoutPhoto();
  }
  window.addEventListener('hashchange', syncView);
  $('dogsBtn').onclick = () => { pushedDogs = true; location.hash = 'dogs'; };
  $('dogsBack').onclick = () => {
    if (pushedDogs) { pushedDogs = false; history.back(); }
    else { history.replaceState(null, '', location.pathname + location.search); syncView(); }
  };
  $('addDogBtn').onclick = () => openDogDlg(null);

  // dog dialog
  let editingDog = null, pickedColor = DOG_COLORS[0];
  function openDogDlg(d) {
    editingDog = d;
    $('dogDlgTitle').textContent = d ? `Edit ${d.name}` : 'Add a dog';
    $('dogName').value = d ? d.name : '';
    const used = new Set(state.dogs.map(x => x.color));
    pickedColor = d ? dogColor(d) : (DOG_COLORS.find(c => !used.has(c)) || DOG_COLORS[0]);
    $('dogDelete').hidden = !d;
    renderSwatches();
    $('dogDlg').showModal();
  }
  function renderSwatches() {
    $('swatches').innerHTML = DOG_COLORS.map(c => `<button type="button" style="--dog:${c}" data-c="${c}" aria-pressed="${c === pickedColor}" aria-label="Colour ${c}"></button>`).join('');
    $('swatches').querySelectorAll('button').forEach(b => b.onclick = () => { pickedColor = b.dataset.c; renderSwatches(); });
  }
  $('dogCancel').onclick = () => $('dogDlg').close();
  $('dogForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('dogName').value.trim();
    if (!name) return;
    if (editingDog) { editingDog.name = name; editingDog.color = pickedColor; }
    else {
      const d = { id: uid(), name, color: pickedColor, created: Date.now() };
      state.dogs.push(d);
      if (!state.lastDog) state.lastDog = d.id;
    }
    save(); $('dogDlg').close(); render(); renderDogs();
  });
  $('dogDelete').onclick = async () => {
    const d = editingDog;
    if (!d) return;
    $('dogDlg').close();
    const n = entriesFor(d).length;
    const ok = await confirmBox(`Remove ${d.name}?${n ? ` Their ${n} entr${n === 1 ? 'y stays' : 'ies stay'} in the log without a dog.` : ''}`);
    if (!ok) return;
    state.dogs = state.dogs.filter(x => x.id !== d.id);
    state.spots.forEach(s => { if (s.dogId === d.id) s.dogId = null; });
    if (state.lastDog === d.id) state.lastDog = null;
    save(); render(); renderDogs();
  };

  // Export the whole log as CSV (share sheet on phones, download elsewhere).
  $('exportBtn').onclick = () => {
    const rows = [['Date', 'Time', 'Dog', 'Where', 'Consistency (1-7)', 'Description', 'Flags', 'Note', 'Picked up']];
    state.spots.slice().sort((x, y) => x.created - y.created).forEach(s => {
      const d = new Date(s.created), ar = state.areas.find(a => a.id === s.areaId), dog = dogById(s.dogId);
      rows.push([d.toLocaleDateString(), d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), dog ? dog.name : '',
        ar ? ar.name : 'No location', s.score || '', s.score ? SCORES[s.score] : '', (s.flags || []).join('; '), s.note || '',
        s.picked ? new Date(s.picked).toLocaleString() : '']);
    });
    const cell = (v) => {
      v = String(v);
      if (/^[=+\-@]/.test(v)) v = "'" + v;            // keep spreadsheets from running it as a formula
      return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    };
    const csv = rows.map(r => r.map(cell).join(',')).join('\n');
    const name = `dog-poop-log-${toLocalInput(Date.now()).slice(0, 10)}.csv`;
    const file = new File([csv], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Dog poop log' }).catch(() => {});
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };

  // ---------- toast ----------
  function toast(msg, undo) {
    $('toastMsg').textContent = msg;
    undoFn = undo || null;
    $('toastUndo').hidden = !undo;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; undoFn = null; }, 4000);
  }
  $('toastUndo').onclick = () => {
    const f = undoFn; undoFn = null; $('toast').hidden = true;
    if (f) f();
  };

  // ---------- boot ----------
  window.addEventListener('resize', () => { if (area().type === 'photo') layoutPhoto(); else if (map) map.invalidateSize(); });
  setInterval(() => { if (!document.hidden) { renderTally(); renderDogs(); $('dogsDot').hidden = !alerts().length; } }, 60e3);
  if (!state.current) state.current = state.areas[0].id;
  render();
  syncView();
  // Re-layout once fonts/bars settle
  requestAnimationFrame(() => { if (area().type === 'photo') layoutPhoto(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
