// app.js — kompletní integrovaný skript

// LocalStorage keys
const LS_WAITERS = "waiters_v1";
const LS_CURRENT = "currentWaiter_v1";
const LS_MAP_TABLES = 'map_tables_v1';
const LS_MAP_DIMS = 'map_dims_v1';
const LS_ROOM_SETTINGS_VISIBLE = 'room_settings_visible_v1';
const LS_PROD_CATS = 'prod_cats_v1';
const LS_RECEIPTS = 'receipts_v1';

// ===== Helpers & storage =====
function uid(prefix='id'){ return prefix + '_' + Math.random().toString(36).slice(2,9); }
function loadJSON(key, fallback){ try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch(e){ return fallback; } }
function saveJSON(key, val){ try { localStorage.setItem(key, JSON.stringify(val)); } catch(e){} }

function loadWaiters(){ return loadJSON(LS_WAITERS, []); }
function saveWaiters(list){ saveJSON(LS_WAITERS, list); }
function setCurrentWaiter(username){ localStorage.setItem(LS_CURRENT, username); const small = document.getElementById('currentUserSmall'); if (small) small.textContent = `Přihlášen: ${username}`; }
function getCurrentWaiter(){ return localStorage.getItem(LS_CURRENT); }
function clearCurrentWaiter(){ localStorage.removeItem(LS_CURRENT); const small = document.getElementById('currentUserSmall'); if (small) small.textContent = ''; }

function loadMapTables(){ return loadJSON(LS_MAP_TABLES, []); }
function saveMapTables(){ saveJSON(LS_MAP_TABLES, mapTables); }
function loadMapDims(){ return loadJSON(LS_MAP_DIMS, { width_m:10, height_m:6 }); }
function saveMapDims(){ saveJSON(LS_MAP_DIMS, mapDims); }
function loadProdCats(){ return loadJSON(LS_PROD_CATS, []); }
function saveProdCats(){ saveJSON(LS_PROD_CATS, prodCategories); }
function loadReceipts(){ return loadJSON(LS_RECEIPTS, []); }
function saveReceipts(list){ saveJSON(LS_RECEIPTS, list); }

// ===== UI switching / Auth =====
function showLogin(){ document.getElementById("registerForm").classList.add("hidden"); document.getElementById("loginForm").classList.remove("hidden"); }
function showRegister(){ document.getElementById("loginForm").classList.add("hidden"); document.getElementById("registerForm").classList.remove("hidden"); }
function showAuth(){ document.getElementById("authCard").classList.remove("hidden"); document.getElementById("appCard").classList.add("hidden"); const small = document.getElementById('currentUserSmall'); if (small) small.textContent = ''; }

function showApp(user){
  document.getElementById("authCard").classList.add("hidden");
  document.getElementById("appCard").classList.remove("hidden");
  document.getElementById("welcomeName").textContent = "Ahoj, " + user;
  document.getElementById("userInfo").textContent = "Přihlášen jako: " + user;
  const small = document.getElementById('currentUserSmall'); if (small) small.textContent = `Přihlášen: ${user}`;

  initMapIfNeeded();
  initProductsIfNeeded();
  renderMapTables();
  renderCategoriesUI();
  renderReceiptsList();
}

function handleRegister(){
  const user = document.getElementById("regUser").value.trim();
  const pass = document.getElementById("regPass").value;
  const pass2 = document.getElementById("regPass2").value;
  const msg = document.getElementById("regMsg");
  msg.textContent = '';
  if (!user) return msg.textContent = "Zadej jméno";
  if (!pass) return msg.textContent = "Zadej heslo";
  if (pass !== pass2) return msg.textContent = "Hesla se neshodují";
  const waiters = loadWaiters();
  if (waiters.some(w => w.username.toLowerCase() === user.toLowerCase())) return msg.textContent = "Uživatel už existuje";
  waiters.push({ username: user, password: pass });
  saveWaiters(waiters); setCurrentWaiter(user); showApp(user);
}
function handleLogin(){
  const user = document.getElementById("loginUser").value.trim();
  const pass = document.getElementById("loginPass").value;
  const msg = document.getElementById("loginMsg");
  msg.textContent = '';
  if (!user || !pass) return msg.textContent = "Zadej jméno i heslo";
  const waiters = loadWaiters();
  const found = waiters.find(w => w.username.toLowerCase() === user.toLowerCase());
  if (!found) return msg.textContent = "Uživatel neexistuje";
  if (found.password !== pass) return msg.textContent = "Špatné heslo";
  setCurrentWaiter(found.username); showApp(found.username);
}
function logout(){ clearCurrentWaiter(); showAuth(); }

// ===== Map/tables state =====
let mapTables = loadMapTables();
mapTables = (mapTables || []).map(t => ({ ...t, items: t.items || [], id: t.id || uid('table') }));
let mapDims = loadMapDims();

let tableArea=null, tableNameInput=null, addTableBtn=null, clearTablesBtn=null;
let roomWidthInput=null, roomHeightInput=null, applyRoomBtn=null, scaleInfo=null, toggleRoomBtn=null, roomSettingsBlock=null;
let tableEditorBlock=null, editName=null, editWidth=null, editHeight=null, saveTableBtn=null, deleteTableBtn=null;
let selectedIndex=null, mapInitialized=false;
let pxPerMeterX=1, pxPerMeterY=1;

let editMode = false;
const toggleEditBtnId = 'toggleEditTablesBtn';
let overlayOpenIndex = null; // current open order overlay table index

// compute scale
function computeScale(){
  if (!tableArea) return;
  const rect = tableArea.getBoundingClientRect();
  const innerW = Math.max(20, rect.width - 12);
  const innerH = Math.max(20, rect.height - 12);
  pxPerMeterX = innerW / Math.max(0.0001, mapDims.width_m);
  pxPerMeterY = innerH / Math.max(0.0001, mapDims.height_m);
  if (scaleInfo) scaleInfo.textContent = `Měřítko: ${pxPerMeterX.toFixed(1)} px/m × ${pxPerMeterY.toFixed(1)} px/m`;
}
function metersToPx(x_m,y_m){ return { pxX: Math.round(x_m * pxPerMeterX), pxY: Math.round(y_m * pxPerMeterY) }; }
function pxToMeters(pxX,pxY){ return { x_m: pxX / pxPerMeterX, y_m: pxY / pxPerMeterY }; }
function sizeMetersToPx(w_m,h_m){ return { w_px: Math.max(6, Math.round(w_m * pxPerMeterX)), h_px: Math.max(6, Math.round(h_m * pxPerMeterY)) }; }

function normalizeLoadedTables(){
  if (!tableArea) return;
  computeScale();
  mapTables = mapTables.map(t => {
    const items = (t.items||[]).map(it => { if (!it.itemId) it.itemId = uid('ti'); return it; });
    return {
      id: t.id || uid('table'),
      name: t.name || 'Stůl',
      x_m: typeof t.x_m === 'number' ? t.x_m : (t.x || 0),
      y_m: typeof t.y_m === 'number' ? t.y_m : (t.y || 0),
      w_m: typeof t.w_m === 'number' ? t.w_m : (t.w_m || 1.2),
      h_m: typeof t.h_m === 'number' ? t.h_m : (t.h_m || 0.6),
      items: items,
      split: t.split || null
    };
  });
  saveMapTables();
}

// ===== Init map & UI wiring =====
function initMapIfNeeded(){
  if (mapInitialized) return;
  tableArea = document.getElementById('tableArea');
  tableNameInput = document.getElementById('tableName');
  addTableBtn = document.getElementById('addTableBtn');
  clearTablesBtn = document.getElementById('clearTablesBtn');

  roomWidthInput = document.getElementById('roomWidthM');
  roomHeightInput = document.getElementById('roomHeightM');
  applyRoomBtn = document.getElementById('applyRoomBtn');
  scaleInfo = document.getElementById('scaleInfo');
  toggleRoomBtn = document.getElementById('toggleRoomBtn');
  roomSettingsBlock = document.getElementById('roomSettingsBlock');

  tableEditorBlock = document.getElementById('tableEditorBlock');
  editName = document.getElementById('editName');
  editWidth = document.getElementById('editWidth');
  editHeight = document.getElementById('editHeight');
  saveTableBtn = document.getElementById('saveTableBtn');
  deleteTableBtn = document.getElementById('deleteTableBtn');

  if (!tableArea) { console.warn('Mapa stolů: #tableArea nenalezena.'); return; }
  if (roomWidthInput) roomWidthInput.value = mapDims.width_m;
  if (roomHeightInput) roomHeightInput.value = mapDims.height_m;

  if (addTableBtn) addTableBtn.addEventListener('click', addMapTable);
  if (clearTablesBtn) clearTablesBtn.addEventListener('click', clearAllMapTables);
  if (applyRoomBtn) applyRoomBtn.addEventListener('click', applyRoomDimensions);
  if (saveTableBtn) saveTableBtn.addEventListener('click', saveEditedTable);
  if (deleteTableBtn) deleteTableBtn.addEventListener('click', deleteSelectedTable);

  if (toggleRoomBtn) toggleRoomBtn.addEventListener('click', () => {
    const vis = roomSettingsBlock && roomSettingsBlock.style.display !== 'none';
    setRoomSettingsVisible(!vis);
  });

  const hideOthersBtn = document.getElementById('hideOthersBtn');
  const showAllBtn = document.getElementById('showAllBtn');
  if (hideOthersBtn) hideOthersBtn.addEventListener('click', hideAllExceptMapAndCategories);
  if (showAllBtn) showAllBtn.addEventListener('click', showAllPanels);

  const toggleCatsBtn = document.getElementById('toggleCatsBtn');
  if (toggleCatsBtn) toggleCatsBtn.addEventListener('click', () => {
    const block = document.getElementById('catsPanelContent');
    const visible = block && block.style.display !== 'none';
    block.style.display = visible ? 'none' : 'block';
    toggleCatsBtn.textContent = visible ? 'Zobrazit' : 'Skrýt';
  });

  const toggleEditBtn = document.getElementById(toggleEditBtnId);
  if (toggleEditBtn) toggleEditBtn.addEventListener('click', () => setEditMode(!editMode));

  // order overlay controls
  const overlayCloseBtn = document.getElementById('overlayCloseBtn');
  if (overlayCloseBtn) overlayCloseBtn.addEventListener('click', () => closeOrderOverlay());
  const overlayPayBtn = document.getElementById('overlayPayBtn');
  if (overlayPayBtn) overlayPayBtn.addEventListener('click', () => openPaymentOverlayFromOrder(false));
  const overlayPaySelectedBtn = document.getElementById('overlayPaySelectedBtn');
  if (overlayPaySelectedBtn) overlayPaySelectedBtn.addEventListener('click', () => openPaymentOverlayFromOrder(true));
  const overlaySplitBtn = document.getElementById('overlaySplitBtn');
  if (overlaySplitBtn) overlaySplitBtn.addEventListener('click', () => openSplitOverlay(overlayOpenIndex));
  const selectAllBtn = document.getElementById('selectAllBtn');
  if (selectAllBtn) selectAllBtn.addEventListener('click', selectAllOrderItems);
  const clearSelectionBtn = document.getElementById('clearSelectionBtn');
  if (clearSelectionBtn) clearSelectionBtn.addEventListener('click', clearSelectedOrderItems);

  // split overlay controls
  const closeSplitBtn = document.getElementById('closeSplitBtn');
  if (closeSplitBtn) closeSplitBtn.addEventListener('click', () => closeSplitOverlay());
  const addPayerBtn = document.getElementById('addPayerBtn');
  if (addPayerBtn) addPayerBtn.addEventListener('click', addPayerFromInput);
  const applySplitBtn = document.getElementById('applySplitBtn');
  if (applySplitBtn) applySplitBtn.addEventListener('click', applySplitAllocations);
  const paySelectedPersonBtn = document.getElementById('paySelectedPersonBtn');
  if (paySelectedPersonBtn) paySelectedPersonBtn.addEventListener('click', paySelectedPersonFromSplit);

  // table edit overlay
  const closeTableEditBtn = document.getElementById('closeTableEditBtn');
  if (closeTableEditBtn) closeTableEditBtn.addEventListener('click', closeTableEditOverlay);
  const overlaySaveTableBtn = document.getElementById('overlaySaveTableBtn');
  if (overlaySaveTableBtn) overlaySaveTableBtn.addEventListener('click', saveTableFromOverlay);
  const overlayDeleteTableBtn = document.getElementById('overlayDeleteTableBtn');
  if (overlayDeleteTableBtn) overlayDeleteTableBtn.addEventListener('click', deleteTableFromOverlay);

  // payment overlay
  const closePaymentBtn = document.getElementById('closePaymentBtn');
  if (closePaymentBtn) closePaymentBtn.addEventListener('click', closePaymentOverlay);
  const cancelPaymentBtn = document.getElementById('cancelPaymentBtn');
  if (cancelPaymentBtn) cancelPaymentBtn.addEventListener('click', closePaymentOverlay);
  const confirmPaymentBtn = document.getElementById('confirmPaymentBtn');
  if (confirmPaymentBtn) confirmPaymentBtn.addEventListener('click', confirmPayment);
  const payGivenInput = document.getElementById('payGiven');
  if (payGivenInput) payGivenInput.addEventListener('input', updatePaymentChange);

  const presetBtns = document.querySelectorAll('.preset-btn');
  presetBtns.forEach(btn => btn.addEventListener('click', onPresetClick));

  window.addEventListener('resize', ()=> { computeScale(); renderMapTables(); });

  computeScale();
  normalizeLoadedTables();

  const visible = loadRoomSettingsVisible();
  setRoomSettingsVisible(visible, true);

  mapInitialized = true;
  renderMapTables();
}

function loadRoomSettingsVisible(){ try { return localStorage.getItem(LS_ROOM_SETTINGS_VISIBLE) !== '0'; } catch(e){ return true; } }
function saveRoomSettingsVisible(v){ try { localStorage.setItem(LS_ROOM_SETTINGS_VISIBLE, v ? '1' : '0'); } catch(e){} }
function setRoomSettingsVisible(visible, skipSave){
  if (!roomSettingsBlock || !toggleRoomBtn) return;
  roomSettingsBlock.style.display = visible ? 'block' : 'none';
  toggleRoomBtn.textContent = visible ? 'Skrýt' : 'Zobrazit';
  if (!skipSave) saveRoomSettingsVisible(visible);
}

function hideAllExceptMapAndCategories(){
  const toHide = ['roomSettingsBlock','tableEditorBlock','dataBlock','categoryProductsPanel','historyPanel'];
  toHide.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
  const cats = document.getElementById('categoriesPanel');
  if (cats) cats.style.display = 'block';
  const hideBtn = document.getElementById('hideOthersBtn'); if (hideBtn) hideBtn.textContent = 'Ostatní skryty';
}
function showAllPanels(){
  const toShow = ['roomSettingsBlock','tableEditorBlock','dataBlock','categoriesPanel','categoryProductsPanel','historyPanel'];
  toShow.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'block'; });
  const hideBtn = document.getElementById('hideOthersBtn'); if (hideBtn) hideBtn.textContent = 'Skrýt ostatní';
}

// ===== Map rendering / drag / resize / table editor overlay =====
function renderMapTables(){
  if (!tableArea) return;
  tableArea.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'map-grid';
  const avg = Math.max(8, Math.round((pxPerMeterX + pxPerMeterY) / 2));
  grid.style.backgroundImage = `linear-gradient(#e6eefc 1px, transparent 1px), linear-gradient(90deg, #e6eefc 1px, transparent 1px)`;
  grid.style.backgroundSize = `${avg}px ${avg}px, ${avg}px ${avg}px`;
  tableArea.appendChild(grid);

  mapTables.forEach((t, idx) => {
    const el = document.createElement('div');
    el.className = 'table-box';
    el.setAttribute('data-idx', idx);

    const totalItems = (t.items || []).reduce((s,it)=> s + (it.qty||0), 0);
    const totalPrice = (t.items || []).reduce((s,it)=> s + ((it.price||0) * (it.qty||0)), 0);
    el.innerHTML = `<div style="text-align:center; width:100%;"><div style="font-weight:700">${t.name || ('Stůl ' + (idx+1))}</div><div style="font-size:12px;margin-top:6px">${totalItems} položek — ${totalPrice.toFixed(2)} Kč</div></div>`;

    const w_m = (typeof t.w_m === 'number') ? t.w_m : 1.2;
    const h_m = (typeof t.h_m === 'number') ? t.h_m : 0.6;
    const x_m = (typeof t.x_m === 'number') ? t.x_m : 0;
    const y_m = (typeof t.y_m === 'number') ? t.y_m : 0;

    const { pxX, pxY } = metersToPx(x_m, y_m);
    const { w_px, h_px } = sizeMetersToPx(w_m, h_m);

    el.style.left = pxX + 'px';
    el.style.top = pxY + 'px';
    el.style.width = w_px + 'px';
    el.style.height = h_px + 'px';

    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (editMode) openTableEditOverlay(idx);
      else openOrderOverlay(idx);
    });

    if (editMode) {
      el.addEventListener('mousedown', (e) => startDrag(e, idx));
      const res = document.createElement('div');
      res.className = 'table-resizer';
      res.addEventListener('mousedown', (ev) => startResize(ev, idx));
      el.appendChild(res);
    }

    tableArea.appendChild(el);
  });
}

function addMapTable(){
  if (!tableNameInput) tableNameInput = document.getElementById('tableName');
  if (!tableNameInput) return alert('Pole pro název stolu nenalezeno.');
  const name = tableNameInput.value.trim();
  if (!name) return alert('Zadej název stolu.');

  const rect = tableArea.getBoundingClientRect();
  computeScale();
  const centerPxX = Math.round((rect.width - 12) / 2);
  const centerPxY = Math.round((rect.height - 12) / 2);
  const centerMeters = pxToMeters(centerPxX, centerPxY);

  const newTable = { id: uid('table'), name, x_m: centerMeters.x_m, y_m: centerMeters.y_m, w_m: 1.2, h_m: 0.6, items: [], split: null };
  mapTables.push(newTable);
  saveMapTables();
  renderMapTables();
  tableNameInput.value = '';
}

function clearAllMapTables(){ if (!confirm('Smazat všechny stoly?')) return; mapTables = []; saveMapTables(); renderMapTables(); }
function applyRoomDimensions(){ const w=parseFloat(roomWidthInput.value); const h=parseFloat(roomHeightInput.value); if (!w||!h||w<=0||h<=0) return alert('Zadej platné rozměry místnosti v metrech.'); mapDims.width_m=w; mapDims.height_m=h; saveMapDims(); computeScale(); normalizeLoadedTables(); renderMapTables(); }

function startDrag(e, index){
  if (!editMode) return;
  e.preventDefault();
  const startX = e.clientX, startY = e.clientY;
  const { pxX: startPxX, pxY: startPxPY } = metersToPx(mapTables[index].x_m, mapTables[index].y_m);

  function onMove(ev){
    const dx = ev.clientX - startX, dy = ev.clientY - startY;
    const newPxX = startPxX + dx, newPxY = startPxPY + dy;
    const rect = tableArea.getBoundingClientRect();
    const { w_px, h_px } = sizeMetersToPx(mapTables[index].w_m, mapTables[index].h_m);
    const halfW = Math.round(w_px / 2), halfH = Math.round(h_px / 2);
    let boundedX = Math.max(halfW, Math.min(rect.width - 12 - halfW, newPxX));
    let boundedY = Math.max(halfH, Math.min(rect.height - 12 - halfH, newPxY));
    const meters = pxToMeters(boundedX, boundedY);
    mapTables[index].x_m = meters.x_m; mapTables[index].y_m = meters.y_m;
    renderMapTables();
  }

  function onUp(){ window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); saveMapTables(); }
  window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
}

function startResize(e, index){
  if (!editMode) return;
  e.stopPropagation(); e.preventDefault();
  const startX = e.clientX, startY = e.clientY;
  const origW_m = (typeof mapTables[index].w_m === 'number') ? mapTables[index].w_m : 1.2;
  const origH_m = (typeof mapTables[index].h_m === 'number') ? mapTables[index].h_m : 0.6;

  function onMove(ev){
    const dx = ev.clientX - startX, dy = ev.clientY - startY;
    const dx_m = dx / pxPerMeterX, dy_m = dy / pxPerMeterY;
    let nw = Math.max(0.2, origW_m + dx_m), nh = Math.max(0.1, origH_m + dy_m);
    const rect = tableArea.getBoundingClientRect();
    const centerPx = metersToPx(mapTables[index].x_m, mapTables[index].y_m);
    const halfW_px = Math.round((nw * pxPerMeterX) / 2), halfH_px = Math.round((nh * pxPerMeterY) / 2);
    if (centerPx.pxX - halfW_px < 0) nw = ((centerPx.pxX) * 2) / pxPerMeterX;
    if (centerPx.pxY - halfH_px < 0) nh = ((centerPx.pxY) * 2) / pxPerMeterY;
    if (centerPx.pxX + halfW_px > rect.width - 12) nw = ((rect.width - 12 - centerPx.pxX) * 2) / pxPerMeterX;
    if (centerPx.pxY + halfH_px > rect.height - 12) nh = ((rect.height - 12 - centerPx.pxY) * 2) / pxPerMeterY;
    mapTables[index].w_m = Math.max(0.2, nw); mapTables[index].h_m = Math.max(0.1, nh);
    renderMapTables();
  }

  function onUp(){ window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); saveMapTables(); }
  window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
}

// Table edit overlay
let tableEditOpenIndex = null;
function openTableEditOverlay(idx){
  if (!editMode) return;
  tableEditOpenIndex = idx;
  const overlay = document.getElementById('tableEditOverlay');
  const t = mapTables[idx];
  document.getElementById('editOverlayTitle').textContent = `Úprava: ${t.name || ('Stůl ' + (idx+1))}`;
  document.getElementById('overlayEditName').value = t.name || '';
  document.getElementById('overlayEditWidth').value = t.w_m || 1.2;
  document.getElementById('overlayEditHeight').value = t.h_m || 0.6;
  overlay.classList.remove('hidden'); overlay.setAttribute('aria-hidden','false');
}
function closeTableEditOverlay(){ tableEditOpenIndex = null; const overlay = document.getElementById('tableEditOverlay'); if (!overlay) return; overlay.classList.add('hidden'); overlay.setAttribute('aria-hidden','true'); }
function saveTableFromOverlay(){
  if (tableEditOpenIndex === null) return;
  const t = mapTables[tableEditOpenIndex];
  t.name = document.getElementById('overlayEditName').value.trim() || t.name;
  const nw = parseFloat(document.getElementById('overlayEditWidth').value);
  const nh = parseFloat(document.getElementById('overlayEditHeight').value);
  if (!isNaN(nw) && nw >= 0.2) t.w_m = nw;
  if (!isNaN(nh) && nh >= 0.1) t.h_m = nh;
  saveMapTables(); renderMapTables(); closeTableEditOverlay();
}
function deleteTableFromOverlay(){
  if (tableEditOpenIndex === null) return;
  if (!confirm('Smazat tento stůl?')) return;
  mapTables.splice(tableEditOpenIndex,1);
  saveMapTables(); renderMapTables(); closeTableEditOverlay();
}
function saveEditedTable(){ saveTableFromOverlay(); }
function deleteSelectedTable(){ deleteTableFromOverlay(); }

// Edit mode toggling
function setEditMode(on){
  editMode = !!on;
  const btn = document.getElementById(toggleEditBtnId);
  if (btn) btn.textContent = editMode ? 'Upravuju stoly (ON)' : 'Upravit stoly';
  if (!editMode) closeTableEditOverlay();
  renderMapTables();
}

// ===== Products & Categories =====
let prodCategories = loadProdCats();
let prodUIInitialized = false;
let newCatNameInput=null, newCatColorInput=null, addCatBtn=null, catsList=null;
let prodNameInCat=null, prodPriceInCat=null, addProdToCatBtn=null, catProductsList=null, catPanelTitle=null, toggleAddProdBtn=null;

function initProductsIfNeeded(){
  if (prodUIInitialized) return;
  newCatNameInput = document.getElementById('newCatName');
  newCatColorInput = document.getElementById('newCatColor');
  addCatBtn = document.getElementById('addCatBtn');
  catsList = document.getElementById('catsList');

  prodNameInCat = document.getElementById('prodNameInCat');
  prodPriceInCat = document.getElementById('prodPriceInCat');
  addProdToCatBtn = document.getElementById('addProdToCatBtn');
  catProductsList = document.getElementById('catProductsList');
  catPanelTitle = document.getElementById('catPanelTitle');
  toggleAddProdBtn = document.getElementById('toggleAddProdBtn');

  if (!catsList) { console.warn('Kategorie UI nenalezena'); return; }

  if (addCatBtn) addCatBtn.addEventListener('click', addCategoryFromInput);
  if (addProdToCatBtn) addProdToCatBtn.addEventListener('click', addProductToOpenCategory);

  renderCategoriesUI();
  prodUIInitialized = true;
}

function addCategoryFromInput(){
  const name = newCatNameInput ? newCatNameInput.value.trim() : '';
  const color = newCatColorInput ? newCatColorInput.value : '#3b82f6';
  if (!name) return alert('Zadej název kategorie.');
  const exists = prodCategories.some(c => c.name.toLowerCase() === name.toLowerCase());
  if (exists) return alert('Kategorie s tímto názvem již existuje.');
  const cat = { id: uid('cat'), name, color, products: [] };
  prodCategories.push(cat);
  saveProdCats();
  renderCategoriesUI();
  if (newCatNameInput) newCatNameInput.value = '';
}

function deleteCategory(catId){
  if (!confirm('Smazat kategorii a všechny její produkty?')) return;
  prodCategories = prodCategories.filter(c => c.id !== catId);
  saveProdCats();
  renderCategoriesUI();
  const openPanel = document.getElementById('categoryProductsPanel');
  if (openPanel && openPanel.style.display !== 'none') {
    const openCatId = openPanel.dataset.openCat;
    if (openCatId === catId) openPanel.style.display = 'none';
  }
}

function renderCategoriesUI(){
  if (!catsList) catsList = document.getElementById('catsList');
  if (!catsList) return;
  catsList.innerHTML = '';
  prodCategories.forEach(cat => {
    const row = document.createElement('div'); row.className = 'cat-row';

    const left = document.createElement('div'); left.className = 'cat-left';
    const chip = document.createElement('div'); chip.className = 'color-chip'; chip.style.background = cat.color || '#ccc';
    const name = document.createElement('div'); name.textContent = cat.name;
    left.appendChild(chip); left.appendChild(name);

    const right = document.createElement('div');
    const btnOpen = document.createElement('button'); btnOpen.className = 'small-btn'; btnOpen.textContent = 'Otevřít';
    btnOpen.addEventListener('click', () => { openCategoryProductsPanel(cat.id); });
    const btnDel = document.createElement('button'); btnDel.className = 'small-btn'; btnDel.style.background = '#ffecec'; btnDel.textContent = 'Smazat';
    btnDel.addEventListener('click', () => deleteCategory(cat.id));

    right.appendChild(btnOpen); right.appendChild(btnDel);
    row.appendChild(left); row.appendChild(right);
    catsList.appendChild(row);
  });
}

function openCategoryProductsPanel(catId){
  const cat = prodCategories.find(c => c.id === catId);
  if (!cat) return alert('Kategorie nenalezena.');
  const panel = document.getElementById('categoryProductsPanel');
  if (panel) panel.style.display = 'block';
  if (catPanelTitle) catPanelTitle.textContent = cat.name;
  renderProductsInPanel(catId);
}

function renderProductsInPanel(catId){
  const cat = prodCategories.find(c => c.id === catId);
  if (!cat) return;
  if (!catProductsList) catProductsList = document.getElementById('catProductsList');
  catProductsList.innerHTML = '';
  if (!cat.products || cat.products.length === 0){
    const p = document.createElement('div'); p.className = 'muted'; p.textContent = 'Žádné produkty.';
    catProductsList.appendChild(p);
  } else {
    cat.products.forEach(prod => {
      const row = document.createElement('div'); row.className = 'prod-row';
      const left = document.createElement('div'); left.innerHTML = `<div style="font-weight:600">${prod.name}</div><div class="muted">${prod.price.toFixed(2)} Kč</div>`;
      const right = document.createElement('div');
      const addToTable = document.createElement('button'); addToTable.className = 'small-btn'; addToTable.textContent = 'Přidat na stůl';
      addToTable.addEventListener('click', () => {
        if (overlayOpenIndex !== null) {
          addProductToTableById(prod.id, 1, overlayOpenIndex);
        } else if (selectedIndex !== null) {
          addProductToTableById(prod.id, 1, selectedIndex);
        } else {
          const which = prompt('Zadej číslo stolu (1..):');
          const idx = parseInt(which) - 1;
          if (!isNaN(idx) && idx >= 0 && idx < mapTables.length) addProductToTableById(prod.id, 1, idx);
        }
      });

      const del = document.createElement('button'); del.className = 'small-btn'; del.style.background = '#ffecec'; del.textContent = 'Smazat';
      del.addEventListener('click', () => { deleteProduct(cat.id, prod.id); });

      right.appendChild(addToTable);
      right.appendChild(del);
      row.appendChild(left); row.appendChild(right);
      catProductsList.appendChild(row);
    });
  }
  const panel = document.getElementById('categoryProductsPanel');
  if (panel) panel.dataset.openCat = catId;
  const addForm = document.getElementById('catAddProductForm');
  const toggleBtn = document.getElementById('toggleAddProdBtn');
  if (addForm) addForm.style.display = 'none';
  if (toggleBtn) toggleBtn.textContent = '+';
}

function addProductToOpenCategory(){
  const panel = document.getElementById('categoryProductsPanel');
  if (!panel) return alert('Neotevřena žádná kategorie.');
  const catId = panel.dataset.openCat;
  if (!catId) return alert('Chyba: neznám ID kategorie.');
  const name = prodNameInCat ? prodNameInCat.value.trim() : '';
  const price = prodPriceInCat ? parseFloat(prodPriceInCat.value) : NaN;
  if (!name) return alert('Zadej název produktu.');
  if (isNaN(price) || price < 0) return alert('Zadej platnou cenu.');
  const cat = prodCategories.find(c => c.id === catId);
  if (!cat) return alert('Kategorie nenalezena.');
  const p = { id: uid('prod'), name, price: Math.round(price*100)/100 };
  cat.products.push(p);
  saveProdCats();
  if (prodNameInCat) prodNameInCat.value = ''; if (prodPriceInCat) prodPriceInCat.value = '';
  renderProductsInPanel(catId);
}

function deleteProduct(catId, prodId){
  const cat = prodCategories.find(c => c.id === catId);
  if (!cat) return;
  cat.products = cat.products.filter(p => p.id !== prodId);
  saveProdCats();
  renderProductsInPanel(catId);
}

function findProductById(prodId){
  for (const c of prodCategories) {
    for (const p of (c.products||[])) if (p.id === prodId) return p;
  }
  return null;
}

// ===== Order overlay & adding products to table =====
function openOrderOverlay(tableIndex){
  overlayOpenIndex = tableIndex;
  const overlay = document.getElementById('orderOverlay');
  const t = mapTables[tableIndex];
  document.getElementById('orderTableNameSmall').textContent = t.name || `Stůl ${tableIndex+1}`;
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden','false');
  renderOverlayCategories();
  renderOverlayProducts();
  renderOverlayOrderList();
}

function closeOrderOverlay(){
  overlayOpenIndex = null;
  const overlay = document.getElementById('orderOverlay');
  overlay.classList.add('hidden');
  overlay.setAttribute('aria-hidden','true');
}

function renderOverlayCategories(){
  const el = document.getElementById('overlayCategories');
  el.innerHTML = '';
  const all = document.createElement('div'); all.className='category-chip'; all.style.background='#6b7280'; all.style.color='white'; all.style.padding='6px 8px'; all.style.borderRadius='6px'; all.style.cursor='pointer'; all.textContent='Vše';
  all.addEventListener('click', () => { overlaySelectedCategory = null; renderOverlayProducts(); });
  el.appendChild(all);
  prodCategories.forEach(cat => {
    const chip = document.createElement('div'); chip.className='category-chip';
    chip.textContent = cat.name; chip.style.background = cat.color || '#444'; chip.style.color='white'; chip.style.padding='6px 8px'; chip.style.borderRadius='6px'; chip.style.cursor='pointer';
    chip.addEventListener('click', () => { overlaySelectedCategory = cat.id; renderOverlayProducts(); });
    el.appendChild(chip);
  });
}
let overlaySelectedCategory = null;

function renderOverlayProducts(){
  const grid = document.getElementById('overlayProducts');
  grid.innerHTML = '';
  let prods = [];
  if (overlaySelectedCategory) {
    const cat = prodCategories.find(c => c.id === overlaySelectedCategory);
    if (cat && cat.products) prods = cat.products.map(p => ({...p, _catName: cat.name}));
  } else {
    prodCategories.forEach(c => { if (c.products) prods.push(...c.products.map(p => ({...p, _catName: c.name}))); });
  }
  if (!prods.length) {
    const p = document.createElement('div'); p.className = 'muted'; p.textContent = 'Žádné produkty.';
    grid.appendChild(p);
    return;
  }
  prods.forEach(p => {
    const card = document.createElement('div'); card.className = 'product-card';
    card.style.border = '1px solid #f0f3fb'; card.style.padding = '8px'; card.style.borderRadius='8px'; card.style.background='#fff';
    const title = document.createElement('div'); title.className = 'title'; title.textContent = p.name;
    title.style.fontWeight = '700';
    const price = document.createElement('div'); price.className = 'price'; price.textContent = `${p.price.toFixed(2)} Kč`;
    price.style.marginTop = '6px';
    const row = document.createElement('div'); row.className = 'pc-row'; row.style.marginTop='8px'; row.style.display='flex'; row.style.justifyContent='space-between'; row.style.alignItems='center';
    const catName = document.createElement('div'); catName.className = 'muted'; catName.style.fontSize='12px'; catName.textContent = p._catName || '';
    const addBtn = document.createElement('button'); addBtn.className = 'btn small'; addBtn.textContent = '+';
    addBtn.addEventListener('click', (e) => { e.stopPropagation(); addProductToTableById(p.id, 1, overlayOpenIndex); });
    row.appendChild(catName); row.appendChild(addBtn);
    card.appendChild(title); card.appendChild(price); card.appendChild(row);
    card.addEventListener('click', (e) => e.stopPropagation());
    grid.appendChild(card);
  });
}

function addProductToTableById(prodId, qty, tableIndex){
  if (typeof tableIndex !== 'number' || tableIndex < 0 || tableIndex >= mapTables.length) return alert('Neznámý stůl.');
  const table = mapTables[tableIndex];
  const prod = findProductById(prodId);
  if (!prod) return alert('Produkt nenalezen.');
  table.items = table.items || [];
  const existing = table.items.find(it => it.prodId === prod.id && it.name === prod.name && it.price === prod.price);
  if (existing) existing.qty = (existing.qty || 0) + (qty || 1);
  else table.items.push({ itemId: uid('ti'), prodId: prod.id, name: prod.name, price: prod.price, qty: (qty||1) });
  // ensure allocations exist for every payer for this new item (if split exists)
  if (table.split && table.split.payers && table.split.payers.length) {
    table.split.allocations = table.split.allocations || {};
    table.split.payers.forEach(p => {
      if (!table.split.allocations[p.id]) table.split.allocations[p.id] = {};
      if (table.split.allocations[p.id][table.items[table.items.length-1].itemId] === undefined) {
        table.split.allocations[p.id][table.items[table.items.length-1].itemId] = 0;
      }
    });
  }
  saveMapTables(); renderOverlayOrderList(); renderMapTables();
}

function renderOverlayOrderList(){
  const list = document.getElementById('overlayOrderList');
  const totalCountElem = document.getElementById('overlayTotalCount');
  const totalPriceElem = document.getElementById('overlayTotalPrice');
  list.innerHTML = '';
  if (overlayOpenIndex === null){ if(totalCountElem) totalCountElem.textContent='0'; if(totalPriceElem) totalPriceElem.textContent='0.00'; return; }
  const t = mapTables[overlayOpenIndex];
  if (!t || !t.items || t.items.length === 0){
    const p = document.createElement('div'); p.className='muted'; p.textContent='Žádné položky.'; list.appendChild(p);
    if(totalCountElem) totalCountElem.textContent='0'; if(totalPriceElem) totalPriceElem.textContent='0.00';
    return;
  }
  let totalCount = 0, totalPrice = 0;
  t.items.forEach((it, i) => {
    const wrapper = document.createElement('div'); wrapper.className='order-item'; wrapper.style.padding='8px'; wrapper.style.borderBottom='1px solid #f3f4f6';
    const inner = document.createElement('div'); inner.style.display='flex'; inner.style.justifyContent='space-between'; inner.style.alignItems='center';

    const left = document.createElement('div'); left.style.display='flex'; left.style.alignItems='center'; left.style.gap='8px';
    const checkbox = document.createElement('input'); checkbox.type='checkbox'; checkbox.dataset.itemid = it.itemId; checkbox.className='order-item-checkbox';
    const nameBlock = document.createElement('div'); nameBlock.style.display='flex'; nameBlock.style.flexDirection='column';
    const title = document.createElement('div'); title.className='title'; title.textContent = it.name;
    const meta = document.createElement('div'); meta.className='muted'; meta.textContent = `${it.price.toFixed(2)} Kč / ks — na stole: ${it.qty}`;
    nameBlock.appendChild(title); nameBlock.appendChild(meta);

    left.appendChild(checkbox);
    left.appendChild(nameBlock);

    const controls = document.createElement('div'); controls.style.display='flex'; controls.style.alignItems='center'; controls.style.gap='8px';
    const minus = document.createElement('button'); minus.className='small-btn'; minus.textContent='-';
    minus.addEventListener('click', (e) => {
      e.stopPropagation();
      if (it.qty > 1) it.qty--; else { if (!confirm('Odebrat položku?')) return; t.items.splice(i,1); cleanupSplitAfterItemRemoval(t, it.itemId); }
      saveMapTables(); renderOverlayOrderList(); renderMapTables();
    });
    const qtyBadge = document.createElement('div'); qtyBadge.className='qty-badge'; qtyBadge.textContent = 'x' + (it.qty||1);
    const plus = document.createElement('button'); plus.className='small-btn'; plus.textContent='+';
    plus.addEventListener('click', (e) => {
      e.stopPropagation();
      it.qty = (it.qty||0) + 1; saveMapTables(); renderOverlayOrderList(); renderMapTables();
    });
    const del = document.createElement('button'); del.className='small-btn'; del.style.background='#ffecec'; del.textContent='Smazat';
    del.addEventListener('click', (e) => { e.stopPropagation(); t.items = t.items.filter((x,idx) => idx !== i); cleanupSplitAfterItemRemoval(t, it.itemId); saveMapTables(); renderOverlayOrderList(); renderMapTables(); });

    const splitInput = document.createElement('input'); splitInput.type='number'; splitInput.min='1'; splitInput.max = it.qty; splitInput.value = it.qty; splitInput.style.width='72px'; splitInput.dataset.itemid = it.itemId; splitInput.className = 'order-item-split'; splitInput.disabled = true;

    checkbox.addEventListener('change', (e) => {
      splitInput.disabled = !checkbox.checked;
      if (checkbox.checked) {
        if (parseInt(splitInput.value) > it.qty) splitInput.value = it.qty;
        if (parseInt(splitInput.value) < 1) splitInput.value = 1;
      }
    });

    controls.appendChild(minus); controls.appendChild(qtyBadge); controls.appendChild(plus); controls.appendChild(del); controls.appendChild(splitInput);

    const right = document.createElement('div'); right.style.display='flex'; right.style.flexDirection='column'; right.style.alignItems='flex-end';
    const lineTotal = ((it.price||0) * (it.qty||1));
    const priceDiv = document.createElement('div'); priceDiv.style.fontWeight='700'; priceDiv.textContent = lineTotal.toFixed(2) + ' Kč';
    right.appendChild(priceDiv);

    inner.appendChild(left); inner.appendChild(controls); inner.appendChild(right);
    wrapper.appendChild(inner);
    list.appendChild(wrapper);

    totalCount += (it.qty||0);
    totalPrice += lineTotal;
  });
  if(totalCountElem) totalCountElem.textContent = totalCount;
  if(totalPriceElem) totalPriceElem.textContent = totalPrice.toFixed(2);
}

// select/clear helpers
function selectAllOrderItems(){
  const checkboxes = document.querySelectorAll('.order-item-checkbox');
  const splits = document.querySelectorAll('.order-item-split');
  checkboxes.forEach(cb => cb.checked = true);
  splits.forEach(s => { s.disabled = false; const itemId = s.dataset.itemid; const t = mapTables[overlayOpenIndex]; if (t && t.items) { const it = t.items.find(x=>x.itemId===itemId); if (it) s.value = it.qty; } });
}
function clearSelectedOrderItems(){
  const checkboxes = document.querySelectorAll('.order-item-checkbox');
  const splits = document.querySelectorAll('.order-item-split');
  checkboxes.forEach(cb => cb.checked = false);
  splits.forEach(s => s.disabled = true);
}

// cleanup split allocations when item removed
function cleanupSplitAfterItemRemoval(table, removedItemId){
  if (!table) return;
  if (!table.split) return;
  if (!table.split.allocations) return;
  for (const payerId in table.split.allocations) {
    if (table.split.allocations[payerId] && table.split.allocations[payerId][removedItemId] !== undefined) {
      delete table.split.allocations[payerId][removedItemId];
    }
  }
  let anyAlloc=false;
  for (const p in table.split.allocations) {
    if (Object.keys(table.split.allocations[p]).length>0) { anyAlloc=true; break; }
  }
  if (!anyAlloc && (!table.split.payers || table.split.payers.length===0)) table.split = null;
  saveMapTables();
}

// ===== Receipts history =====
function renderReceiptsList(){
  const el = document.getElementById('receiptsList');
  if (!el) return;
  const list = loadReceipts();
  el.innerHTML = '';
  if (!list.length) { el.innerHTML = '<div class="muted">Žádné zaplacené účtenky.</div>'; return; }
  list.slice().reverse().forEach((r, i) => {
    const row = document.createElement('div'); row.className = 'receipt-row'; row.style.display='flex'; row.style.justifyContent='space-between'; row.style.alignItems='center'; row.style.padding='8px'; row.style.borderBottom='1px solid #f3f4f6';
    const left = document.createElement('div'); left.innerHTML = `<div style="font-weight:700">${r.tableName} — ${r.total.toFixed(2)} Kč</div><div class="muted">${new Date(r.ts).toLocaleString()}</div>`;
    const right = document.createElement('div');
    const view = document.createElement('button'); view.className='small-btn'; view.textContent='Zobrazit';
    view.addEventListener('click', ()=> { alert(formatReceiptText(r)); });
    const del = document.createElement('button'); del.className='small-btn'; del.style.background='#ffecec'; del.textContent='Smazat';
    del.addEventListener('click', ()=> { if (!confirm('Smazat tuto položku z historie?')) return; const idx = list.indexOf(r); list.splice(idx,1); saveReceipts(list); renderReceiptsList(); });
    right.appendChild(view); right.appendChild(del);
    row.appendChild(left); row.appendChild(right);
    el.appendChild(row);
  });
}

function formatReceiptText(r){
  let s = `Účtenka — ${r.tableName}\nČas: ${new Date(r.ts).toLocaleString()}\nČíšník: ${r.waiter||'-'}\n\nPoložky:\n`;
  (r.items||[]).forEach(it => {
    s += ` - ${it.name} x${it.qty} = ${(it.price*it.qty).toFixed(2)} Kč\n`;
  });
  s += `\nCelkem: ${r.total.toFixed(2)} Kč\nDostal: ${r.given.toFixed(2)} Kč\nVrátit: ${r.change.toFixed(2)} Kč\n`;
  return s;
}

function clearAllLocalData(){ if (!confirm('Opravdu smazat všechna lokální data? (účty, přihlášení, mapa stolů, produkty, historie)')) return; localStorage.removeItem(LS_WAITERS); localStorage.removeItem(LS_CURRENT); localStorage.removeItem(LS_MAP_TABLES); localStorage.removeItem(LS_MAP_DIMS); localStorage.removeItem(LS_ROOM_SETTINGS_VISIBLE); localStorage.removeItem(LS_PROD_CATS); localStorage.removeItem(LS_RECEIPTS); alert('Lokální data smazána. Stránka se nyní znovu načte.'); location.reload(); }

// ===== Split (persistent allocations) =====
let splitState = null;

function openSplitOverlay(tableIndex){
  if (typeof tableIndex !== 'number' || tableIndex < 0 || tableIndex >= mapTables.length) return alert('Neznámý stůl pro rozdělení.');
  const table = mapTables[tableIndex];
  if (table.split) splitState = JSON.parse(JSON.stringify(table.split));
  else splitState = { payers: [], allocations: {} };
  splitState.tableIndex = tableIndex;
  ensureAllocationsInitialized(splitState, table);
  document.getElementById('splitOverlay').classList.remove('hidden');
  document.getElementById('splitOverlay').setAttribute('aria-hidden','false');
  document.getElementById('splitTitle').textContent = `Rozdělení: ${table.name || ('Stůl ' + (tableIndex+1))}`;
  renderPayersList();
  renderSplitAssignArea();
}

function ensureAllocationsInitialized(state, table){
  if (!state) return;
  state.allocations = state.allocations || {};
  (state.payers||[]).forEach(p => {
    if (!state.allocations[p.id]) state.allocations[p.id] = {};
  });
  (table.items||[]).forEach(it => {
    (state.payers||[]).forEach(p => {
      if (!state.allocations[p.id]) state.allocations[p.id] = {};
      if (state.allocations[p.id][it.itemId] === undefined) state.allocations[p.id][it.itemId] = 0;
    });
  });
}

function closeSplitOverlay(){
  if (splitState && typeof splitState.tableIndex === 'number') {
    const table = mapTables[splitState.tableIndex];
    if (table) {
      const store = { payers: splitState.payers || [], allocations: splitState.allocations || {} };
      let anyAlloc=false;
      for (const p of store.payers) {
        if (store.allocations[p.id] && Object.keys(store.allocations[p.id]).length>0) { anyAlloc=true; break; }
      }
      if (!store.payers.length && !anyAlloc) table.split = null;
      else table.split = store;
      saveMapTables();
    }
  }
  splitState = null;
  document.getElementById('splitOverlay').classList.add('hidden');
  document.getElementById('splitOverlay').setAttribute('aria-hidden','true');
}

function addPayerFromInput(){
  const input = document.getElementById('newPayerName');
  if (!input) return;
  const name = input.value.trim();
  if (!name) return alert('Zadej jméno osoby.');
  const id = uid('p');
  if (!splitState) splitState = { payers: [], allocations: {} };
  splitState.payers.push({ id, name });
  if (!splitState.allocations) splitState.allocations = {};
  splitState.allocations[id] = splitState.allocations[id] || {};
  const table = mapTables[splitState.tableIndex];
  (table.items||[]).forEach(it => {
    if (splitState.allocations[id][it.itemId] === undefined) splitState.allocations[id][it.itemId] = 0;
  });
  input.value = '';
  // persist immediately
  const tableRef = mapTables[splitState.tableIndex];
  tableRef.split = { payers: splitState.payers.slice(), allocations: JSON.parse(JSON.stringify(splitState.allocations)) };
  saveMapTables();
  renderPayersList();
  renderSplitAssignArea();
}

function renderPayersList(){
  const el = document.getElementById('payersList');
  el.innerHTML = '';
  if (!splitState) return;
  splitState.payers.forEach(p => {
    const row = document.createElement('div');
    row.style.display='flex'; row.style.flexDirection='column';
    row.style.padding='6px'; row.style.borderBottom='1px solid #f3f4f6';

    const top = document.createElement('div');
    top.style.display='flex'; top.style.justifyContent='space-between'; top.style.alignItems='center';
    const left = document.createElement('div'); left.textContent = p.name;
    const right = document.createElement('div');

    const payBtn = document.createElement('button'); payBtn.className='small-btn'; payBtn.textContent='Platba';
    payBtn.addEventListener('click', ()=> openPaymentForPayer(p.id));
    const addProdBtn = document.createElement('button'); addProdBtn.className='small-btn'; addProdBtn.textContent='Přidat produkt';
    addProdBtn.addEventListener('click', ()=> toggleAddProductFormForPayer(p.id));
    const delBtn = document.createElement('button'); delBtn.className='small-btn'; delBtn.style.background='#ffecec'; delBtn.textContent='Smazat';
    delBtn.addEventListener('click', ()=> { if (!confirm('Smazat tohoto plátce?')) return; removePayer(p.id); });

    right.appendChild(payBtn); right.appendChild(addProdBtn); right.appendChild(delBtn);
    top.appendChild(left); top.appendChild(right);
    row.appendChild(top);

    // add-product form container (hidden by default)
    const formWrap = document.createElement('div');
    formWrap.id = 'addProdForm_' + p.id;
    formWrap.style.display = 'none';
    formWrap.style.marginTop = '8px';
    formWrap.style.paddingTop = '8px';
    formWrap.style.borderTop = '1px dashed #eee';

    const tableIndex = splitState.tableIndex;
    const t = mapTables[tableIndex];
    const sel = document.createElement('select');
    sel.style.width = '100%';
    sel.innerHTML = '';
    const optNew = document.createElement('option'); optNew.value = '__NEW__'; optNew.textContent = '--- Přidat nový produkt na stůl ---';
    sel.appendChild(optNew);
    (t.items||[]).forEach(it => {
      const opt = document.createElement('option');
      opt.value = it.itemId;
      opt.textContent = `${it.name} (na stole: ${it.qty}) — ${it.price.toFixed(2)} Kč`;
      sel.appendChild(opt);
    });

    const qtyInput = document.createElement('input');
    qtyInput.type = 'number'; qtyInput.min='1'; qtyInput.value='1';
    qtyInput.style.width = '100px'; qtyInput.style.marginTop='6px';

    const addBtn = document.createElement('button');
    addBtn.className = 'btn small'; addBtn.textContent = 'Přidat';
    addBtn.style.marginTop = '6px';
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const chosen = sel.value;
      let qty = parseInt(qtyInput.value) || 0;
      if (qty <= 0) return alert('Zadej množství >= 1');
      if (chosen === '__NEW__') {
        const name = prompt('Název nového produktu:');
        if (!name) return;
        const priceStr = prompt('Cena (Kč):', '0.00');
        const price = parseFloat((priceStr || '0').replace(',', '.')) || 0;
        const qtyStr = prompt('Počet kusů na stůl (celkem):', String(qty));
        const totalQty = parseInt(qtyStr) || qty;
        const newItem = { itemId: uid('ti'), prodId: uid('prod'), name: name, price: Math.round(price*100)/100, qty: totalQty };
        t.items.push(newItem);
        if (!splitState.allocations[p.id]) splitState.allocations[p.id] = {};
        if (splitState.allocations[p.id][newItem.itemId] === undefined) splitState.allocations[p.id][newItem.itemId] = 0;
        const assign = Math.min(qty, totalQty);
        splitState.allocations[p.id][newItem.itemId] += assign;
        splitState.payers.forEach(pp => {
          if (!splitState.allocations[pp.id]) splitState.allocations[pp.id] = {};
          if (splitState.allocations[pp.id][newItem.itemId] === undefined) splitState.allocations[pp.id][newItem.itemId] = 0;
        });
        saveMapTables();
        t.split = { payers: splitState.payers.slice(), allocations: JSON.parse(JSON.stringify(splitState.allocations)) };
        saveMapTables();
        renderPayersList();
        renderSplitAssignArea();
        return;
      } else {
        addProductToPayer(p.id, chosen, qty);
      }
    });

    formWrap.appendChild(sel);
    formWrap.appendChild(qtyInput);
    formWrap.appendChild(addBtn);

    row.appendChild(formWrap);
    el.appendChild(row);
  });
  if (splitState.payers.length === 0) el.innerHTML = '<div class="muted">Žádní plátci — přidej osoby.</div>';
}

function toggleAddProductFormForPayer(payerId){
  const el = document.getElementById('addProdForm_' + payerId);
  if (!el) return;
  el.style.display = (el.style.display === 'none' || el.style.display === '') ? 'block' : 'none';
  const sel = el.querySelector('select');
  if (sel) {
    const tableIndex = splitState.tableIndex;
    const t = mapTables[tableIndex];
    sel.innerHTML = '';
    const optNew = document.createElement('option'); optNew.value = '__NEW__'; optNew.textContent = '--- Přidat nový produkt na stůl ---';
    sel.appendChild(optNew);
    (t.items||[]).forEach(it => {
      const opt = document.createElement('option');
      opt.value = it.itemId;
      opt.textContent = `${it.name} (na stole: ${it.qty}) — ${it.price.toFixed(2)} Kč`;
      sel.appendChild(opt);
    });
  }
}

function addProductToPayer(payerId, itemId, qty){
  if (!splitState) return alert('Rozdělení není otevřené.');
  const t = mapTables[splitState.tableIndex];
  if (!t) return alert('Chyba: stůl nenalezen.');
  const it = (t.items||[]).find(x=>x.itemId === itemId);
  if (!it) return alert('Položka nenalezena na stole.');
  qty = parseInt(qty) || 0;
  if (qty <= 0) return alert('Zadej kladné množství.');

  splitState.allocations = splitState.allocations || {};
  splitState.payers.forEach(p => { if (!splitState.allocations[p.id]) splitState.allocations[p.id] = {}; if (splitState.allocations[p.id][it.itemId] === undefined) splitState.allocations[p.id][it.itemId] = 0; });

  let sumAssigned = 0;
  splitState.payers.forEach(p => {
    const v = splitState.allocations[p.id] && splitState.allocations[p.id][it.itemId] ? parseInt(splitState.allocations[p.id][it.itemId]) : 0;
    sumAssigned += v;
  });

  if (sumAssigned + qty > it.qty) return alert(`Nelze přiřadit ${qty} ks — na stole je jen ${it.qty} ks (již přiřazeno ${sumAssigned} ks).`);

  splitState.allocations[payerId][it.itemId] = (splitState.allocations[payerId][it.itemId] || 0) + qty;

  t.split = { payers: splitState.payers.slice(), allocations: JSON.parse(JSON.stringify(splitState.allocations)) };
  saveMapTables();

  renderPayersList();
  renderSplitAssignArea();
}

function removePayer(payerId){
  splitState.payers = splitState.payers.filter(p => p.id !== payerId);
  delete splitState.allocations[payerId];
  const t = mapTables[splitState.tableIndex];
  if (t) {
    t.split = { payers: splitState.payers.slice(), allocations: JSON.parse(JSON.stringify(splitState.allocations)) };
    saveMapTables();
  }
  renderPayersList();
  renderSplitAssignArea();
}

function renderSplitAssignArea(){
  const el = document.getElementById('splitAssignArea');
  el.innerHTML = '';
  if (!splitState) return;
  const tableIndex = splitState.tableIndex;
  const t = mapTables[tableIndex];
  if (!t || !t.items || t.items.length === 0) {
    el.innerHTML = '<div class="muted">Žádné položky na stole.</div>';
    return;
  }
  ensureAllocationsInitialized(splitState, t);

  const tbl = document.createElement('table'); tbl.className='split-table'; tbl.style.width='100%'; tbl.style.borderCollapse='collapse';
  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  trh.appendChild(createTH('Položka')); trh.appendChild(createTH('Cena')); trh.appendChild(createTH('Na stole'));
  splitState.payers.forEach(p => trh.appendChild(createTH(escapeHtml(p.name))));
  thead.appendChild(trh); tbl.appendChild(thead);

  const tbody = document.createElement('tbody');
  t.items.forEach((it) => {
    const tr = document.createElement('tr');
    tr.appendChild(createTD(it.name));
    tr.appendChild(createTD(it.price.toFixed(2) + ' Kč'));
    tr.appendChild(createTD(String(it.qty)));
    splitState.payers.forEach(p => {
      const td = document.createElement('td');
      const inp = document.createElement('input');
      inp.type='number'; inp.min='0'; inp.max = it.qty;
      const curVal = (splitState.allocations[p.id] && splitState.allocations[p.id][it.itemId]) ? splitState.allocations[p.id][it.itemId] : 0;
      inp.value = curVal;
      inp.style.width = '64px';
      inp.dataset.payer = p.id; inp.dataset.itemid = it.itemId;
      inp.addEventListener('input', onSplitQtyChangedByItemId);
      td.appendChild(inp);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tbl.appendChild(tbody);
  el.appendChild(tbl);

  const totalsDiv = document.createElement('div'); totalsDiv.style.marginTop = '8px'; totalsDiv.id = 'splitTotals';
  el.appendChild(totalsDiv);
  recomputeSplitTotals();
}

function onSplitQtyChangedByItemId(e){
  const inp = e.target;
  const payerId = inp.dataset.payer;
  const itemId = inp.dataset.itemid;
  let v = parseInt(inp.value) || 0;
  const t = mapTables[splitState.tableIndex];
  const item = (t.items||[]).find(x => x.itemId === itemId);
  const max = item ? item.qty : 0;
  if (v < 0) v = 0;
  if (v > max) v = max;
  inp.value = v;
  if (!splitState.allocations[payerId]) splitState.allocations[payerId] = {};
  splitState.allocations[payerId][itemId] = v;
  let sum = 0;
  splitState.payers.forEach(p => {
    const val = (splitState.allocations[p.id] && splitState.allocations[p.id][itemId]) ? parseInt(splitState.allocations[p.id][itemId]) : 0;
    sum += val;
  });
  if (sum > max) {
    alert('Součet přiřazených množství přesahuje dostupné množství na stole. Oprav hodnoty.');
    splitState.allocations[payerId][itemId] = 0;
    inp.value = 0;
  }
  const table = mapTables[splitState.tableIndex];
  table.split = { payers: splitState.payers.slice(), allocations: JSON.parse(JSON.stringify(splitState.allocations)) };
  saveMapTables();
  recomputeSplitTotals();
}

function recomputeSplitTotals(){
  const totalsDiv = document.getElementById('splitTotals');
  totalsDiv.innerHTML = '';
  if (!splitState) return;
  const t = mapTables[splitState.tableIndex];
  const ul = document.createElement('div');
  splitState.payers.forEach(p => {
    let sum = 0;
    (t.items||[]).forEach(it => {
      const qty = (splitState.allocations[p.id] && splitState.allocations[p.id][it.itemId]) ? parseInt(splitState.allocations[p.id][it.itemId]) : 0;
      sum += qty * it.price;
    });
    const row = document.createElement('div');
    row.innerHTML = `<span class="split-person">${escapeHtml(p.name)}</span> — <strong>${sum.toFixed(2)} Kč</strong>`;
    ul.appendChild(row);
  });
  totalsDiv.appendChild(ul);
}

function applySplitAllocations(){
  if (!splitState) return;
  const t = mapTables[splitState.tableIndex];
  for (let it of (t.items||[])){
    let sum = 0;
    splitState.payers.forEach(p => {
      sum += (splitState.allocations[p.id] && splitState.allocations[p.id][it.itemId]) ? parseInt(splitState.allocations[p.id][it.itemId]) : 0;
    });
    if (sum > it.qty) return alert('Kontrola selhala: pro položku "' + it.name + '" je přiděleno více kusů než je na stole.');
  }
  t.split = { payers: splitState.payers.slice(), allocations: JSON.parse(JSON.stringify(splitState.allocations)) };
  saveMapTables();
  alert('Rozdělení uloženo.');
  renderPayersList();
  recomputeSplitTotals();
}

function paySelectedPersonFromSplit(){
  if (!splitState) return alert('Neotevřeno rozdělení.');
  if (splitState.payers.length === 0) return alert('Žádní plátci.');
  let payerId = null;
  if (splitState.payers.length === 1) payerId = splitState.payers[0].id;
  else {
    const names = splitState.payers.map(p => p.name).join(', ');
    const which = prompt('Zadej jméno osoby k úhradě (přesně):\n' + names);
    if (!which) return;
    const p = splitState.payers.find(x => x.name === which);
    if (!p) return alert('Osoba nenalezena.');
    payerId = p.id;
  }
  if (!payerId) return;
  openPaymentForPayer(payerId);
}

function openPaymentForPayer(payerId){
  if (!splitState) return alert('Neotevřeno rozdělení.');
  const payer = splitState.payers.find(p => p.id === payerId);
  if (!payer) return alert('Plátce nenalezen.');
  const t = mapTables[splitState.tableIndex];
  const allocations = splitState.allocations[payerId] || {};
  const selectedItems = [];
  for (let it of (t.items||[])){
    const q = allocations[it.itemId] ? parseInt(allocations[it.itemId]) : 0;
    if (q > 0) {
      selectedItems.push({ ...it, origItemId: it.itemId, payQty: q });
    }
  }
  if (selectedItems.length === 0) return alert('Tento plátce nemá přiřazeny žádné položky.');
  const paymentOverlay = document.getElementById('paymentOverlay');
  paymentOverlay.dataset.tableIndex = splitState.tableIndex;
  paymentOverlay.dataset.selected = JSON.stringify(selectedItems);
  paymentOverlay.dataset.payerName = payer.name || '';
  document.getElementById('payForTableInfo').textContent = `Stůl: ${t.name || ('Stůl ' + (splitState.tableIndex+1))} — Plátce: ${payer.name}`;
  openPaymentOverlay(splitState.tableIndex, selectedItems.reduce((s,it)=> s + it.price*it.payQty,0));
}

// ===== Payment overlay & handlers =====
function renderPaymentDetailsFromOverlay() {
  const paymentOverlay = document.getElementById('paymentOverlay');
  if (!paymentOverlay) return;
  let selected = [];
  try { selected = JSON.parse(paymentOverlay.dataset.selected || '[]'); } catch(e){ selected = []; }
  const listEl = document.getElementById('paymentItemsList');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (!selected || selected.length === 0) {
    const p = document.createElement('div'); p.className='muted'; p.textContent = 'Žádné položky k zaplacení.';
    listEl.appendChild(p);
    const totalEl = document.getElementById('payTotal'); if (totalEl) totalEl.value = '0.00';
    return;
  }

  selected.forEach(it => {
    const row = document.createElement('div'); row.className = 'payment-item';
    const left = document.createElement('div'); left.style.display='flex'; left.style.flexDirection='column';
    const name = document.createElement('div'); name.textContent = it.name; name.style.fontWeight = '700';
    const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = `${(it.payQty||1)} × ${(it.price||0).toFixed(2)} Kč`;
    left.appendChild(name); left.appendChild(meta);

    const right = document.createElement('div'); right.style.textAlign='right';
    const sum = (it.payQty||1) * (it.price||0);
    const sumDiv = document.createElement('div'); sumDiv.className = 'sum'; sumDiv.textContent = sum.toFixed(2) + ' Kč';
    right.appendChild(sumDiv);

    row.appendChild(left); row.appendChild(right);
    listEl.appendChild(row);
  });

  const total = selected.reduce((s,it) => s + ((it.price||0)*(it.payQty||0)), 0);
  const totalEl = document.getElementById('payTotal');
  if (totalEl) totalEl.value = total.toFixed(2);

  const givenEl = document.getElementById('payGiven');
  const changeEl = document.getElementById('payChange');
  if (givenEl) givenEl.value = '';
  if (changeEl) changeEl.value = '';
}

function openPaymentOverlayFromOrder(onlySelected){
  if (overlayOpenIndex === null) return alert('Neotevřena žádná objednávka.');
  const t = mapTables[overlayOpenIndex];
  const items = t.items || [];
  let selectedItems = [];
  if (onlySelected) {
    const checkboxes = document.querySelectorAll('.order-item-checkbox');
    const splits = document.querySelectorAll('.order-item-split');
    checkboxes.forEach(cb => {
      if (cb.checked) {
        const itemId = cb.dataset.itemid;
        const idxItem = items.findIndex(x => x.itemId === itemId);
        if (idxItem === -1) return;
        const splitEl = Array.from(splits).find(s => s.dataset.itemid === itemId);
        let qtyToPay = items[idxItem].qty;
        if (splitEl) {
          const v = parseInt(splitEl.value);
          if (!isNaN(v) && v >= 1) qtyToPay = Math.min(v, items[idxItem].qty);
        }
        selectedItems.push({ ...items[idxItem], origItemId: itemId, payQty: qtyToPay });
      }
    });
    if (!selectedItems.length) return alert('Nejsou označeny žádné položky. Označ vybrané položky nebo zvol "Zaplatit" pro celý účet.');
  } else {
    selectedItems = items.map(it => ({ ...it, origItemId: it.itemId, payQty: it.qty }));
  }

  const paymentOverlay = document.getElementById('paymentOverlay');
  paymentOverlay.dataset.tableIndex = overlayOpenIndex;
  paymentOverlay.dataset.selected = JSON.stringify(selectedItems);
  paymentOverlay.dataset.payerName = '';
  document.getElementById('payForTableInfo').textContent = `Stůl: ${mapTables[overlayOpenIndex].name || ('Stůl ' + (overlayOpenIndex+1))}`;
  openPaymentOverlay(overlayOpenIndex, selectedItems.reduce((s,it)=> s + it.price*it.payQty, 0));
}

function openPaymentOverlay(tableIndex, total){
  const overlay = document.getElementById('paymentOverlay');
  if (!overlay) return;
  renderPaymentDetailsFromOverlay();
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden','false');
  setTimeout(()=> { const g = document.getElementById('payGiven'); if (g) g.focus(); }, 50);
}

function closePaymentOverlay(){
  const overlay = document.getElementById('paymentOverlay');
  overlay.classList.add('hidden');
  overlay.setAttribute('aria-hidden','true');
  overlay.dataset.selected = '';
  overlay.dataset.tableIndex = '';
  overlay.dataset.payerName = '';
}

function onPresetClick(e){
  const btn = e.currentTarget;
  const amount = parseFloat(btn.dataset.amount);
  if (isNaN(amount)) return;
  const givenEl = document.getElementById('payGiven');
  if (!givenEl) return;
  givenEl.value = amount.toFixed(2);
  updatePaymentChange();
}

function updatePaymentChange(){
  const total = parseFloat((document.getElementById('payTotal').value || '0').replace(',', '.')) || 0;
  const given = parseFloat((document.getElementById('payGiven').value || '0').replace(',', '.')) || 0;
  const change = Math.max(0, given - total);
  document.getElementById('payChange').value = change.toFixed(2);
}

function confirmPayment(){
  const paymentOverlay = document.getElementById('paymentOverlay');
  if (!paymentOverlay) return;
  const selectedJson = paymentOverlay.dataset.selected || '[]';
  let selectedItems = [];
  try { selectedItems = JSON.parse(selectedJson); } catch(e){ selectedItems = []; }

  if (!Array.isArray(selectedItems) || selectedItems.length === 0) {
    alert('Nebyly nalezeny položky k platbě.');
    return;
  }

  const total = selectedItems.reduce((s,it) => s + ((it.price||0)*(it.payQty||0)), 0);
  const given = parseFloat((document.getElementById('payGiven').value || '0').replace(',', '.')) || 0;
  if (given < total) {
    return alert('Zadaná částka je menší než celková cena.');
  }
  const change = given - total;

  if (!confirm(`Potvrdit platbu ${total.toFixed(2)} Kč. Host dal: ${given.toFixed(2)} Kč. Vrátit: ${change.toFixed(2)} Kč ?`)) return;

  const payerName = paymentOverlay.dataset.payerName || '';
  const receipts = loadReceipts();
  const tableIndex = parseInt(paymentOverlay.dataset.tableIndex);
  const receipt = {
    id: uid('rcpt'),
    ts: Date.now(),
    tableIndex,
    tableName: mapTables[tableIndex].name || `Stůl ${tableIndex+1}`,
    waiter: getCurrentWaiter() || '-',
    payer: payerName || '',
    items: selectedItems.map(it => ({ name: it.name, price: it.price, qty: it.payQty })),
    total: Math.round(total*100)/100,
    given: Math.round(given*100)/100,
    change: Math.round(change*100)/100
  };
  receipts.push(receipt);
  saveReceipts(receipts);
  renderReceiptsList();

  // decrement or remove paid quantities from table
  const table = mapTables[tableIndex];
  const paidByItemId = {};
  selectedItems.forEach(si => {
    const itemId = si.origItemId;
    if (!itemId) return;
    paidByItemId[itemId] = (paidByItemId[itemId] || 0) + (si.payQty || 0);
  });

  for (let i = table.items.length - 1; i >= 0; i--){
    const it = table.items[i];
    const paid = paidByItemId[it.itemId] || 0;
    if (paid <= 0) continue;
    if (paid >= it.qty) {
      cleanupSplitAfterItemRemoval(table, it.itemId);
      table.items.splice(i,1);
    } else {
      it.qty = it.qty - paid;
      if (table.split && table.split.allocations) {
        for (const payerId in table.split.allocations) {
          if (table.split.allocations[payerId] && table.split.allocations[payerId][it.itemId]) {
            if (paymentOverlay.dataset.payerName) {
              const payer = (table.split.payers||[]).find(p=>p.name===paymentOverlay.dataset.payerName);
              if (payer && payer.id && payer.id in table.split.allocations) {
                const cur = table.split.allocations[payer.id][it.itemId] || 0;
                const reduceBy = Math.min(cur, paid);
                table.split.allocations[payer.id][it.itemId] = Math.max(0, cur - reduceBy);
                paidByItemId[it.itemId] -= reduceBy;
              }
            }
            if (paidByItemId[it.itemId] > 0) {
              let remainingToConsume = paidByItemId[it.itemId];
              for (const pid of (table.split.payers||[]).map(x=>x.id)) {
                const cur = table.split.allocations[pid] && table.split.allocations[pid][it.itemId] ? table.split.allocations[pid][it.itemId] : 0;
                if (cur > 0 && remainingToConsume > 0) {
                  const dec = Math.min(cur, remainingToConsume);
                  table.split.allocations[pid][it.itemId] = cur - dec;
                  remainingToConsume -= dec;
                }
              }
            }
          }
        }
      }
    }
  }

  if (table.split) {
    for (const pid in table.split.allocations) {
      if (!table.split.allocations[pid] || Object.keys(table.split.allocations[pid]).length === 0) {
        delete table.split.allocations[pid];
      }
    }
    table.split.payers = (table.split.payers||[]).filter(p => table.split.allocations[p.id] && Object.keys(table.split.allocations[p.id]).length>0);
    if ((!table.split.payers || table.split.payers.length===0) && (!table.split.allocations || Object.keys(table.split.allocations).length===0)) {
      table.split = null;
    }
  }

  saveMapTables();
  renderOverlayOrderList();
  renderMapTables();
  closePaymentOverlay();
  closeOrderOverlay();
  closeSplitOverlay();
  alert(`Platba hotova. Vrátit: ${change.toFixed(2)} Kč.`);
}

// ===== Utilities =====
function createTH(txt){ const th = document.createElement('th'); th.style.textAlign='left'; th.style.padding='6px'; th.textContent = txt; return th; }
function createTD(txt){ const td = document.createElement('td'); td.style.padding='6px'; if (typeof txt === 'string') td.textContent = txt; else td.appendChild(txt); return td; }
function escapeHtml(s){ if (!s) return ''; return String(s).replace(/[&<>"']/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]; }); }

// ===== Auto-login & init =====
window.addEventListener("DOMContentLoaded", () => {
  const cur = getCurrentWaiter();
  if (cur) showApp(cur);
  else showLogin();

  // small deferred init
  setTimeout(() => { initProductsIfNeeded(); initMapIfNeeded(); }, 40);
});
