/* Scoop Map — mark dog waste now, pick it up later.
   All data stays on the device (localStorage). */
(() => {
  'use strict';
  const KEY = 'scoopmap.v1';
  const OLD_MS = 2 * 24 * 3600e3;          // older than 2 days shows red
  const $ = (id) => document.getElementById(id);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------- state ----------
  let state = load();
  let mode = 'mark';
  let zoom = 1;
  let undoFn = null, toastTimer = null;
  let lastAddedId = null;

  function defaults() {
    const a = { id: uid(), name: 'Back yard', type: 'photo', image: null, created: Date.now() };
    return { areas: [a], spots: [], current: a.id, showPicked: false };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.areas) && s.areas.length) return s;
    } catch (e) { /* ignore */ }
    return defaults();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) { toast('Phone storage is full. Try a smaller photo or delete an area.'); return false; }
  }
  const area = () => state.areas.find(a => a.id === state.current) || state.areas[0];
  const spotsIn = (a) => state.spots.filter(s => s.areaId === a.id);
  const active = (a) => spotsIn(a).filter(s => !s.picked).sort((x, y) => x.created - y.created);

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
  function pinSvg(label) {
    return `<svg viewBox="0 0 34 42" aria-hidden="true"><rect x="15.5" y="18" width="3" height="24" rx="1.5" fill="#3b2f25"/>`
      + `<path class="head" d="M17 1C8.7 1 2 7.4 2 15.3c0 4.3 2 8.2 5.2 10.8L17 33l9.8-6.9C30 23.5 32 19.6 32 15.3 32 7.4 25.3 1 17 1z"/>`
      + `<text x="17" y="20">${label}</text></svg>`;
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
      h.textContent = n ? 'Tap a flag once it’s picked up.' : 'All clear here. Nice work.';
    } else if (a.type === 'photo' && !a.image && !spotsIn(a).length) {
      h.innerHTML = '';
      const t = document.createElement('span');
      t.textContent = 'Tap anywhere to mark a spot. For a real view, add a yard photo in ';
      const b = document.createElement('b'); b.textContent = '••• settings';
      h.append(t, b, document.createTextNode('.'));
    } else if (!n) {
      h.textContent = a.type === 'map' ? 'Tap the map, or pin where you’re standing.' : 'Tap where you saw it to drop a flag.';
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
      b.setAttribute('aria-label', `Spot ${labelFor(s, list)}, ${ago(s.created)}`);
      b.innerHTML = pinSvg(labelFor(s, list));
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
      const icon = L.divIcon({ className: 'pin-icon', html: `<div class="${pinClass(s)}">${pinSvg(labelFor(s, list))}</div>`, iconSize: [34, 42], iconAnchor: [17, 42] });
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
    const s = Object.assign({ id: uid(), areaId: a.id, created: Date.now(), picked: null, note: '' }, pos);
    state.spots.push(s);
    lastAddedId = s.id;
    if (!save()) { state.spots.pop(); return; }
    buzz();
    render();
    toast('Spot marked', () => { state.spots = state.spots.filter(x => x.id !== s.id); save(); render(); });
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
    const list = active(area());
    $('spotTitle').textContent = s.picked ? 'Picked up' : `Spot ${list.indexOf(s) + 1}`;
    let meta = `Marked ${ago(s.created)}`;
    if (s.picked) meta += ` · picked up ${ago(s.picked)}`;
    if (s.acc) meta += ` · GPS ±${s.acc} m`;
    if (s.lat != null && lastFix && Date.now() - lastFix.t < 60e3) {
      const d = metres(lastFix, s);
      meta += ` · ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} from you`;
    }
    $('spotMeta').textContent = meta;
    $('spotNote').value = s.note || '';
    const dir = $('spotDirections');
    if (s.lat != null) { dir.hidden = false; dir.href = `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`; }
    else dir.hidden = true;
    $('spotToggle').textContent = s.picked ? 'Not picked up yet' : 'Picked up';
    $('spotDlg').showModal();
  }
  $('spotNote').addEventListener('change', () => { if (openSpot) { openSpot.note = $('spotNote').value.trim(); save(); } });
  $('spotDlg').addEventListener('close', () => {
    if (openSpot) { openSpot.note = $('spotNote').value.trim(); save(); }
    openSpot = null;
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
    state.spots.splice(i, 1); save(); render();
    toast('Spot deleted', () => { state.spots.splice(i, 0, s); save(); render(); });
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
    const ok = await confirmBox(`Delete “${a.name}”${n ? ` and its ${n} spot${n === 1 ? '' : 's'}` : ''}? This can’t be undone.`);
    if (!ok) return;
    state.areas = state.areas.filter(x => x.id !== a.id);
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
  }
  $('modeMark').onclick = () => setMode('mark');
  $('modePick').onclick = () => setMode('pick');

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
  setInterval(() => { if (!document.hidden) renderTally(); }, 60e3);
  if (!state.current) state.current = state.areas[0].id;
  render();
  // Re-layout once fonts/bars settle
  requestAnimationFrame(() => { if (area().type === 'photo') layoutPhoto(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
