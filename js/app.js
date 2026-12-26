window.__simguruBooted = true;
/* ============================================================
   SIMGURU — Frontend Logic — V5
   Arsitektur SPA murni: doGet() hanya sekali, seluruh navigasi
   berikutnya ditangani di sini tanpa reload / tanpa mengubah URL.

   Tambahan v1.2:
   - Logo sekolah bisa diunggah dari menu Pengaturan Sekolah.
   - Guru melapor Sakit/Izin dengan lampiran surat (foto/PDF).
   - Ceklis manual murid: Hadir / Sakit / Izin / Alpa.
   - Dashboard: kehadiran setiap guru (Hadir/Terlambat/Sakit/Izin/Alpa).
   - Laporan: Hadir, hari efektif & % kehadiran (Excel & PDF).
   ============================================================ */

// ── State Global Aplikasi ──
const AppState = {
  token: null, nama: '', peran: [], peranUtama: '', labelPeran: [], menu: [],
  currentPage: 'dashboard', mediaStream: null, capturedPhoto: null, geo: null,
  chartInstances: {}, dashboardData: null, logoSrc: '', previewUrl: null
};

const MENU_DEFS = {
  dashboard:      { label: 'Dashboard Analitik', icon: 'bi-speedometer2', section: 'Utama' },
  dataGuru:       { label: 'Data Guru', icon: 'bi-person-badge', section: 'Data Master' },
  dataMurid:      { label: 'Data Murid', icon: 'bi-people', section: 'Data Master' },
  dataMuridKelas: { label: 'Murid Kelas Saya', icon: 'bi-people', section: 'Data Master' },
  kelasMapel:     { label: 'Kelas & Mapel', icon: 'bi-collection', section: 'Data Master' },
  jadwal:         { label: 'Jadwal & Piket', icon: 'bi-calendar3', section: 'Akademik' },
  laporan:        { label: 'Laporan Kehadiran', icon: 'bi-file-earmark-bar-graph', section: 'Akademik' },
  pelanggaran:    { label: 'Pelanggaran Siswa', icon: 'bi-exclamation-octagon', section: 'Kesiswaan' },
  prestasi:       { label: 'Prestasi Siswa', icon: 'bi-award', section: 'Kesiswaan' },
  laporanPelanggaran: { label: 'Laporan Pelanggaran', icon: 'bi-file-earmark-ruled', section: 'Kesiswaan' },
  piketSiswa: { label: 'Absen Piket Siswa', icon: 'bi-calendar-check', section: 'Kesiswaan' },
  laporanPiketSiswa: { label: 'Laporan Piket Siswa', icon: 'bi-file-earmark-spreadsheet', section: 'Kesiswaan' },
  absensiGuru:    { label: 'Absensi Guru (GPS)', icon: 'bi-camera-fill', section: 'Akademik' },
  scanGerbang:    { label: 'Absen Siswa', icon: 'bi-upc-scan', section: 'Akademik' },
  absenSiswa:     { label: 'Absen Siswa', icon: 'bi-upc-scan', section: 'Akademik' },
  barcodeSiswa:   { label: 'Barcode Siswa', icon: 'bi-qr-code', section: 'Data Master' },
  jurnal:         { label: 'Jurnal Pembelajaran', icon: 'bi-journal-text', section: 'Akademik' },
  berandaMurid:   { label: 'Beranda Saya', icon: 'bi-house-door', section: 'Utama' },
  pengaturan:     { label: 'Pengaturan Sekolah', icon: 'bi-gear', section: 'Administrasi' },
  manajemenUser:  { label: 'Manajemen Pengguna', icon: 'bi-shield-lock', section: 'Administrasi' },
  logAktivitas:   { label: 'Log Aktivitas', icon: 'bi-clock-history', section: 'Administrasi' },
  supervisi:      { label: 'Supervisi Kepala Sekolah', icon: 'bi-clipboard-check', section: 'Akademik' },
  kirimLaporan:   { label: 'Kirim Laporan ke Ortu', icon: 'bi-send', section: 'Kesiswaan' },
  tahunAjaran:    { label: 'Tahun Pelajaran', icon: 'bi-calendar-range', section: 'Administrasi' },
  backupDb:       { label: 'Backup Database', icon: 'bi-database-down', section: 'Administrasi' },
  profil:         { label: 'Profil Saya', icon: 'bi-person-circle', section: 'Akun' }
};
const BOTTOM_NAV_PRIORITY = ['dashboard', 'berandaMurid', 'absensiGuru', 'jurnal', 'absenSiswa', 'scanGerbang', 'pelanggaran', 'laporan', 'jadwal', 'profil'];
const SERVER_TIMEOUT_MS = 20000;

// ============================================================
// JEMBATAN SERVER — DIJAMIN SELESAI (anti hang)
// ============================================================
function callServer(fnName, args, timeoutMs) {
  args = args || [];
  const batas = timeoutMs || SERVER_TIMEOUT_MS;
  return new Promise(resolve => {
    if (typeof GAS_URL!=='string' || !GAS_URL || GAS_URL.indexOf('GANTI_') !== -1) {
      resolve({ success: false, data: null, message: 'GAS_URL belum diisi di js/config.js.' });
      return;
    }
    const ctrl = typeof AbortController==='function' ? new AbortController() : null;
    const timeoutResult={success:false,data:null,message:'Waktu permintaan ke server habis ('+Math.round(batas/1000)+' detik). Periksa koneksi internet Anda.'};
    // Resolusi eksplisit, bukan mengandalkan abort/fetch reject saja.
    const timer = setTimeout(() => {resolve(timeoutResult);if(ctrl)ctrl.abort();}, batas);
    Promise.resolve().then(()=>fetch(GAS_URL, {
      method: 'POST',
      // WAJIB text/plain agar tidak memicu CORS preflight (GAS menolak OPTIONS)
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: fnName, args: args }),
      signal: ctrl ? ctrl.signal : undefined,
      redirect: 'follow'
    }))
      .then(r => r.json())
      .then(res => {
        clearTimeout(timer);
        resolve(res && typeof res === 'object' && 'success' in res ? res : { success: true, data: res, message: 'OK' });
      })
      .catch(err => {
        clearTimeout(timer);
        console.error('[SIMGURU] Gagal memanggil ' + fnName + ':', err);
        const timeout = err && err.name === 'AbortError';
        resolve({ success: false, data: null, message: timeout
          ? 'Waktu permintaan ke server habis (>' + Math.round(batas / 1000) + ' detik). Periksa koneksi internet Anda.'
          : 'Tidak dapat terhubung ke server. Periksa koneksi internet dan GAS_URL.' });
      });
  });
}

function safeRun(targetElId, fn) {
  try {
    fn();
  } catch (e) {
    console.error('[SIMGURU] Render error:', e);
    const el = document.getElementById(targetElId);
    if (el) el.innerHTML = emptyState('Terjadi kesalahan saat menampilkan halaman: ' + e.message);
    showToast('Error', 'Terjadi kesalahan: ' + e.message, 'danger');
  }
}

// ============================================================
// INISIALISASI
// ============================================================
// Penyimpanan aman: browser (mode pribadi / cookie pihak ketiga diblokir) bisa melempar
// SecurityError saat mengakses localStorage/sessionStorage. Jatuh ke memori jika gagal.
const Store = (function () {
  const mem = { s: {}, l: {} };
  function pick(kind) { try { const st = window[kind === 's' ? 'sessionStorage' : 'localStorage']; st.getItem('__t'); return st; } catch (e) { return null; } }
  return {
    get(kind, k) { const st = pick(kind); try { if (st) { const v = st.getItem(k); return v === null ? (mem[kind][k] || null) : v; } } catch (e) {} return mem[kind][k] || null; },
    set(kind, k, v) { mem[kind][k] = String(v); const st = pick(kind); try { if (st) st.setItem(k, String(v)); } catch (e) {} },
    remove(kind, k) { delete mem[kind][k]; const st = pick(kind); try { if (st) st.removeItem(k); } catch (e) {} },
    clear(kind) { mem[kind] = {}; const st = pick(kind); try { if (st) st.clear(); } catch (e) {} }
  };
})();

// Jaring pengaman: apa pun yang terjadi, layar "Memuat" tidak boleh menutupi halaman selamanya
function forceShowLogin() {
  const ov = document.getElementById('loadingOverlay');
  if (ov && ov.style.display !== 'none') {
    ov.style.display = 'none';
    const app = document.getElementById('appShell');
    if (!app || app.style.display === 'none') { const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'flex'; }
  }
}
setTimeout(forceShowLogin, 6000);
window.addEventListener('error', () => setTimeout(forceShowLogin, 1500));
window.addEventListener('unhandledrejection', () => setTimeout(forceShowLogin, 1500));

function setText(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }
function setDisplay(id, value) { const el = document.getElementById(id); if (el) el.style.display = value; }

function initApp() {
  if (!document.getElementById('loginScreen') || !document.getElementById('loadingOverlay')) {
    console.error('[SIMGURU] Elemen dasar (loginScreen/loadingOverlay) tidak ditemukan. Index.html yang ter-deploy tidak cocok. Deploy ulang sebagai versi baru.');
    document.body.insertAdjacentHTML('afterbegin', '<div style="position:fixed;z-index:99999;left:0;right:0;top:0;padding:24px;background:#fff;font-family:sans-serif;color:#b3261e">Gagal memuat aplikasi: file Index.html tidak sesuai. Deploy ulang sebagai versi baru.</div>');
    return;
  }
  try { applyStoredTheme(); } catch (e) { console.warn('[SIMGURU] tema:', e); }
  try { terapkanLogo(Store.get('l', 'simguru_logo') || ''); } catch (e) { console.warn('[SIMGURU] logo:', e); }
  try { loadPublicSchoolInfo(); } catch (e) { console.warn('[SIMGURU] info sekolah:', e); }

  setTimeout(() => {
    setDisplay('loadingOverlay', 'none');
    try {
      const savedToken = Store.get('s', 'simguru_token');
      const savedProfile = Store.get('s', 'simguru_profile');
      if (savedToken && savedProfile) {
        Object.assign(AppState, JSON.parse(savedProfile), { token: savedToken });
        showApp();
      } else {
        setDisplay('loginScreen', 'flex');
      }
    } catch (e) {
      console.warn('[SIMGURU] sesi tersimpan tidak valid:', e);
      Store.clear('s');
      setDisplay('appShell', 'none');
      setDisplay('loginScreen', 'flex');
    }
  }, 0);

  try { setInterval(updateClock, 1000); updateClock(); } catch (e) {}
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();

async function loadPublicSchoolInfo() {
  try {
    const res = await callServer('getPengaturanPublik');
    if (res && res.success && res.data) {
      setText('loginSchoolName', res.data.nama_sekolah || 'SIMGURU');
      setText('appTitleSidebar', res.data.nama_sekolah || 'SIMGURU');
      if (res.data.warna_primer) document.documentElement.style.setProperty('--primary', res.data.warna_primer);
      simpanLogoLokal(res.data.logo_src || '');
      terapkanLogo(res.data.logo_src || '');
    }
  } catch (e) {
    console.warn('[SIMGURU] Gagal memuat info sekolah:', e);
  }
}

// ── Logo sekolah: tampil di halaman login, sidebar, dan kop PDF ──
function terapkanLogo(src) {
  AppState.logoSrc = src || '';
  document.querySelectorAll('.login-logo, .app-logo').forEach(el => {
    if (src) { el.classList.add('has-img'); el.innerHTML = `<img src="${esc(src)}" alt="Logo sekolah">`; }
    else { el.classList.remove('has-img'); el.innerHTML = el.classList.contains('login-logo') ? '<img src="icons/icon-192.png?v=5.3" alt="Logo ELANG" width="72" height="72">' : '<i class="bi bi-mortarboard-fill"></i>'; }
  });
}
function simpanLogoLokal(src) {
  if (src && src.length < 200000) Store.set('l', 'simguru_logo', src);
  else Store.remove('l', 'simguru_logo');
}

function updateClock() {
  const el = document.getElementById('clockText');
  if (!el) return;
  const now = new Date();
  el.textContent = now.toLocaleDateString('id-ID', { timeZone:'Asia/Jakarta', weekday: 'long', day: '2-digit', month: 'short' }) + ' · ' +
    now.toLocaleTimeString('id-ID', { timeZone:'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }) + ' WIB';
}

// ============================================================
// TEMA GELAP/TERANG
// ============================================================
function applyStoredTheme() {
  const theme = Store.get('l', 'simguru_theme') || 'light';
  document.documentElement.setAttribute('data-theme', theme);
  const toggle = document.getElementById('darkModeToggle');
  if (toggle) toggle.checked = theme === 'dark';
}
function toggleDarkMode() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  Store.set('l', 'simguru_theme', next);
  // Diagram canvas perlu digambar ulang agar warna teks/garis mengikuti tema baru.
  if (document.getElementById('chartGuruHadir')) renderGuruChart();
  if (AppState.dashboardData) {
    renderTrenChart(AppState.dashboardData.trend);
    renderPieMurid(AppState.dashboardData.murid);
  }
}

// ============================================================
// AUTENTIKASI
// ============================================================
function togglePasswordVisibility() {
  const input = document.getElementById('loginPassword');
  const icon = document.getElementById('pwToggleIcon');
  input.type = input.type === 'password' ? 'text' : 'password';
  icon.className = input.type === 'password' ? 'bi bi-eye' : 'bi bi-eye-slash';
  const toggle = icon.closest('button');
  if (toggle) { const label=input.type==='password'?'Tampilkan password':'Sembunyikan password'; toggle.setAttribute('aria-label',label); toggle.title=label; }
}

async function handleLogin(event) {
  event.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const btn = document.getElementById('loginSubmitBtn');
  const errBox = document.getElementById('loginError');
  errBox.style.display = 'none';
  btn.disabled = true;
  btn.querySelector('.btn-label').innerHTML = '<span class="spinner-inline"></span> Memeriksa...';

  const res = await callServer('doLogin', [username, password]);
  btn.disabled = false;
  btn.querySelector('.btn-label').textContent = 'Masuk';

  if (!res.success) {
    errBox.textContent = res.message;
    errBox.style.display = 'block';
    return;
  }
  Object.assign(AppState, {
    token: res.data.token, nama: res.data.nama, peran: res.data.peran,
    peranUtama: res.data.peranUtama, labelPeran: res.data.labelPeran, menu: res.data.menu
  });
  Store.set('s', 'simguru_token', res.data.token);
  Store.set('s', 'simguru_profile', JSON.stringify({
    nama: res.data.nama, peran: res.data.peran, peranUtama: res.data.peranUtama,
    labelPeran: res.data.labelPeran, menu: res.data.menu
  }));
  if (res.data.wajibGantiPassword) {
    new bootstrap.Modal(document.getElementById('forceChangePwModal')).show();
  }
  showApp();
}

async function submitForceChangePassword() {
  const p1 = document.getElementById('newPw1').value;
  const p2 = document.getElementById('newPw2').value;
  if (p1.length < 6) return showToast('Peringatan', 'Password minimal 6 karakter.', 'warning');
  if (p1 !== p2) return showToast('Peringatan', 'Konfirmasi password tidak sama.', 'warning');
  const res = await callServer('gantiPassword', [AppState.token, null, p1]);
  if (res.success) {
    showToast('Berhasil', res.message, 'success');
    bootstrap.Modal.getInstance(document.getElementById('forceChangePwModal')).hide();
  } else showToast('Gagal', res.message, 'danger');
}

function handleLogout() {
  callServer('doLogout', [AppState.token]);
  Store.remove('s', 'simguru_token');
  Store.remove('s', 'simguru_profile');
  renderLogoutReset();
}
function renderLogoutReset() {
  if(typeof ImportDbUIV5833!=='undefined')ImportDbUIV5833.clear();
  // Jangan gunakan atau tampilkan cache daftar siswa setelah sesi berakhir.
  navToken++;
  PageStateV5831.clear();
  clearCrudRemoteV5832();
  PiketV5.request++;
  PiketV5.roster=null;PiketV5.rosterToken=null;PiketV5.rosterTime=0;
  PiketV5.rows=[];PiketV5.data=null;PiketV5.edits.clear();PiketV5.kelas='';PiketV5.saving=false;
  document.getElementById('appShell').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'flex';
  document.getElementById('loginForm').reset();
  Object.assign(AppState, { token: null, nama: '', peran: [], menu: [] });
}

function showApp() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('appShell').style.display = 'block';
  document.getElementById('userNameChip').textContent = AppState.nama;
  document.getElementById('userRoleChip').textContent = AppState.labelPeran.join(' / ');
  document.getElementById('userAvatarInitial').textContent = (AppState.nama || '?').charAt(0).toUpperCase();
  renderNavigation();
  const initialPage = AppState.menu.includes('dashboard') ? 'dashboard' :
    (AppState.menu.includes('berandaMurid') ? 'berandaMurid' : AppState.menu[0]);
  navigateTo(initialPage);
}

// ============================================================
// NAVIGASI SPA (tanpa reload, tanpa mengubah URL)
// ============================================================
function sesuaikanMenuV54(menu, peran) {
  const list = [...new Set(Array.isArray(menu) ? menu : [])];
  const roles = Array.isArray(peran) ? peran : [];
  if (roles.includes('GR')) ['kelasMapel','jadwal'].forEach(k=>{if(!list.includes(k))list.push(k);});
  return roles.includes('KS') && !roles.includes('ADM')
    ? list.filter(key => MENU_DEFS[key] && MENU_DEFS[key].section !== 'Administrasi')
    : list;
}
// Segarkan menu dari server tanpa menambah permintaan saat membuka Dashboard.
function perbaruiMenuV56(menu) {
  if(!Array.isArray(menu)||!AppState.token)return;
  const next=sesuaikanMenuV54(menu,AppState.peran);
  if(JSON.stringify(next)===JSON.stringify(AppState.menu))return;
  AppState.menu=next;
  Store.set('s','simguru_profile',JSON.stringify({
    nama:AppState.nama, peran:AppState.peran, peranUtama:AppState.peranUtama,
    labelPeran:AppState.labelPeran, menu:next
  }));
  renderNavigation();
}
function renderNavigation() {
  AppState.menu = sesuaikanMenuV54(AppState.menu, AppState.peran);
  const sections = {};
  AppState.menu.forEach(key => {
    const def = MENU_DEFS[key];
    if (!def) return;
    (sections[def.section] = sections[def.section] || []).push(key);
  });
  let html = '';
  Object.keys(sections).forEach(sec => {
    html += `<li class="nav-section-label">${sec}</li>`;
    sections[sec].forEach(key => {
      const def = MENU_DEFS[key];
      html += `<li><a class="nav-item-link${AppState.currentPage===key?' active':''}" data-page="${key}" onclick="navigateTo('${key}')"><i class="bi ${def.icon}"></i><span>${def.label}</span></a></li>`;
    });
  });
  document.getElementById('sidebarNav').innerHTML = html;

  const bottomKeys = BOTTOM_NAV_PRIORITY.filter(k => AppState.menu.includes(k)).slice(0, 5);
  document.getElementById('bottomNav').innerHTML = bottomKeys.map(key => {
    const def = MENU_DEFS[key];
    return `<a class="bn-item${AppState.currentPage===key?' active':''}" data-page="${key}" onclick="navigateTo('${key}')"><i class="bi ${def.icon}"></i><span>${def.label.split(' ')[0]}</span></a>`;
  }).join('');
}

let navToken = 0;

// V5.8.3.1: pagination is presentation-only. Keep complete source/selection data.
const PAGE_SIZE_V5831 = 50;
const PageStateV5831 = new Map();
// Only Guru/Murid lists are server-paged. Other menus keep V5.8.3.1 local pagination.
const CrudRemoteV5832 = new Map();
function clearCrudRemoteV5832(){
  CrudRemoteV5832.forEach(st=>{if(st.timer)clearTimeout(st.timer);});
  CrudRemoteV5832.clear();
}
function remoteCrudV5832(sheetName){
  const st=CrudRemoteV5832.get(sheetName);
  return st&&st.nav===navToken&&st.token===AppState.token?st:null;
}
function crudSearchV5832(sheetName){
  const panel=document.getElementById('crudTablePanel-'+sheetName);
  const input=panel&&panel.querySelector('.crud-search');
  return input?input.value.trim().toLowerCase():'';
}
function crudLoadingV5832(sheetName){
  const tbody=document.querySelector(`#crudTable-${sheetName} tbody`);
  if(tbody)tbody.innerHTML='<tr><td colspan="99"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div><span class="small ms-2">Memuat data...</span></div></td></tr>';
  const pager=document.getElementById('pagerCrud-'+sheetName);
  if(pager)pager.innerHTML='';
}
async function loadCrudPageV5832(sheetName,requested){
  const st=remoteCrudV5832(sheetName);
  if(!st||st.mode==='legacy'||st.mutating)return;
  if(st.timer){clearTimeout(st.timer);st.timer=null;}
  const q=crudSearchV5832(sheetName);
  const page=q===st.q?(requested||st.page||1):1;
  st.q=q;st.page=page;
  const req=++st.request;
  st.busy=true;
  PageStateV5831.delete('crud-'+sheetName);
  crudLoadingV5832(sheetName);
  const res=await callServer('getAllData',[st.token,sheetName,{pagination:true,page,q}]);
  if(remoteCrudV5832(sheetName)!==st||st.request!==req)return;
  st.busy=false;
  const tbody=document.querySelector(`#crudTable-${sheetName} tbody`);
  if(!tbody)return;
  if(res.success&&Array.isArray(res.data)){
    // Old GAS ignores optional pagination. Keep V5.8.3.1 client paging as a safe fallback.
    st.mode='legacy';CrudCache[sheetName]=res.data;drawCrudRows(sheetName);return;
  }
  const d=res.data;
  if(!res.success||!d||d.pagination!==true||!Array.isArray(d.rows)||d.rows.length>50||
     !Number.isSafeInteger(d.page)||!Number.isSafeInteger(d.pages)||!Number.isSafeInteger(d.total)||
     d.page<1||d.pages!==Math.max(1,Math.ceil(d.total/50))||d.page>d.pages||
     d.total<0||d.rows.length!==Math.min(50,Math.max(0,d.total-(d.page-1)*50))){
    CrudCache[sheetName]=[];
    tbody.innerHTML=`<tr><td colspan="99">${emptyState(res.success?'Respons data tidak valid.':res.message)}<div class="text-center mb-2"><button type="button" class="btn btn-ghost btn-sm" onclick="loadCrudData('${sheetName}')"><i class="bi bi-arrow-clockwise"></i> Coba lagi</button></div></td></tr>`;
    return;
  }
  st.page=d.page;st.pages=d.pages;st.total=d.total;
  CrudCache[sheetName]=d.rows;
  drawCrudRows(sheetName);
}

function pageSliceV5831(key, list, signature, redraw) {
  const previous = PageStateV5831.get(key);
  const total = list.length, pages = Math.max(1, Math.ceil(total / PAGE_SIZE_V5831));
  const page = previous && previous.nav === navToken && previous.signature === signature
    ? Math.min(pages, Math.max(1, previous.page)) : 1;
  const offset = (page - 1) * PAGE_SIZE_V5831;
  PageStateV5831.set(key, {page, pages, signature, redraw, nav: navToken});
  return {key, total, pages, page, offset, rows:list.slice(offset, offset + PAGE_SIZE_V5831)};
}
function pageNavV5831(p) {
  if (!p.total) return '';
  const btn = (target, label, text, disabled) => `<button type="button" class="btn btn-ghost btn-sm page-nav-btn" aria-label="${label}" title="${label}" onclick="pageGoV5831('${p.key}',${target})" ${disabled?'disabled':''}>${text}</button>`;
  return `<div class="page-nav no-print"><span class="page-nav-info" aria-live="polite">${p.offset+1}–${p.offset+p.rows.length} dari <b>${p.total}</b> data</span>${p.pages>1?`<div class="page-nav-actions" role="group" aria-label="Navigasi halaman">${btn(1,'Halaman pertama','«',p.page===1)}${btn(p.page-1,'Halaman sebelumnya','‹',p.page===1)}<span class="page-nav-number">Hal. <b>${p.page}</b> / ${p.pages}</span>${btn(p.page+1,'Halaman berikutnya','›',p.page===p.pages)}${btn(p.pages,'Halaman terakhir','»',p.page===p.pages)}<label for="pageJump-${p.key}" class="page-jump-label">Ke halaman</label><input id="pageJump-${p.key}" class="form-control form-control-sm page-jump" type="number" min="1" max="${p.pages}" step="1" inputmode="numeric" value="${p.page}" aria-label="Lompat ke nomor halaman" onkeydown="if(event.key==='Enter'){event.preventDefault();pageJumpV5831('${p.key}')}"><button type="button" class="btn btn-primary btn-sm" onclick="pageJumpV5831('${p.key}')">Lompat</button></div>`:'<span class="page-nav-number">Hal. 1 / 1</span>'}</div>`;
}
function pageGoV5831(key, page) {
  const st = PageStateV5831.get(key);
  if (!st || st.nav !== navToken || !Number.isInteger(page)) return;
  const target = Math.min(st.pages, Math.max(1, page));
  if (target === st.page) return;
  st.page = target;
  st.redraw();
}
function pageJumpV5831(key) {
  const st = PageStateV5831.get(key), input = document.getElementById('pageJump-'+key);
  if (!st || !input || st.nav !== navToken) return;
  const n = Number(input.value);
  if (!input.value || !Number.isInteger(n) || n < 1 || n > st.pages) {
    showToast('Nomor halaman', 'Masukkan angka 1 sampai '+st.pages+'.', 'warning');
    input.value = st.page;
    return;
  }
  pageGoV5831(key,n);
  const next = document.getElementById('pageJump-'+key);
  if (next && next.focus) next.focus({preventScroll:true});
}
function pageMountV5831(id,p) {
  const mount = document.getElementById(id);
  if (mount) mount.innerHTML = pageNavV5831(p);
}
function pageValueV5831(id) {
  const el = document.getElementById(id);
  return el ? String(el.value||'').trim().toLowerCase() : '';
}


function navigateTo(pageKey) {
  if(pageKey!=='backupDb'&&typeof ImportDbUIV5833!=='undefined')ImportDbUIV5833.clear();
  if (!MENU_DEFS[pageKey]) return;
  if(pageKey==='jurnal'&&!AppState.menu.includes('jurnal'))return showToast('Jurnal','Menu Jurnal Pembelajaran tidak tersedia.','warning');
  if (MENU_DEFS[pageKey].section === 'Administrasi' && punyaPeran(['KS']) && !punyaPeran(['ADM'])) return;
  navToken++;
  PageStateV5831.clear();
  clearCrudRemoteV5832();
  AppState.currentPage = pageKey;
  const dashboard = pageKey === 'dashboard' || pageKey === 'berandaMurid';
  const shell = document.getElementById('appShell');
  if (shell) shell.classList.toggle('glassy-dashboard', dashboard);
  Object.values(AppState.chartInstances).forEach(c => { if (c && c.destroy) c.destroy(); });
  AppState.chartInstances = {};
  AppState.dashboardData = null;
  document.getElementById('pageTitle').textContent = MENU_DEFS[pageKey].label;
  document.querySelectorAll('.nav-item-link, .bn-item').forEach(el => el.classList.toggle('active', el.dataset.page === pageKey));
  toggleSidebar(true);
  stopCamera();
  stopBarcodeScanner();

  const container = document.getElementById('app-container');
  container.innerHTML = '<div class="page-loading"><div class="spinner-border text-primary"></div><p class="mt-3">Memuat halaman...</p></div>';

  const renderers = {
    dashboard: renderDashboard, berandaMurid: renderDashboardMurid,
    dataGuru: renderCrudGuru, dataMurid: renderCrudMurid, dataMuridKelas: renderCrudMurid,
    kelasMapel: renderKelasMapel, jadwal: renderJadwal, laporan: renderLaporan,
    pelanggaran: renderPelanggaran, prestasi: renderPrestasi, laporanPelanggaran: renderLaporanPelanggaran,
    absensiGuru: renderAbsensiGuru, scanGerbang: renderAbsenSiswa, absenSiswa: renderAbsenSiswa, barcodeSiswa: renderBarcodeSiswa,
    jurnal: renderJurnal, pengaturan: renderPengaturan,
    manajemenUser: renderManajemenUser, logAktivitas: renderLogAktivitas, profil: renderProfil,
    tahunAjaran: renderTahunAjaran, backupDb: renderBackupDb,
    supervisi: renderSupervisi, kirimLaporan: renderKirimLaporan,
    piketSiswa: renderPiketSiswaV5, laporanPiketSiswa: renderLaporanPiketV5
  };
  safeRun('app-container', () => {
    (renderers[pageKey] || (() => { container.innerHTML = '<div class="empty-state"><i class="bi bi-tools"></i>Modul ini akan tersedia pada Fase 2.</div>'; }))();
  });
}

function toggleSidebar(forceClose) {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (forceClose === true) { sidebar.classList.remove('show'); overlay.classList.remove('show'); return; }
  sidebar.classList.toggle('show');
  overlay.classList.toggle('show');
}

// ============================================================
// UI UTILITIES
// ============================================================
function showToast(title, body, variant) {
  const toastEl = document.getElementById('appToast');
  document.getElementById('toastTitle').textContent = title;
  document.getElementById('toastBody').textContent = body;
  toastEl.className = 'toast text-bg-' + (variant === 'danger' ? 'danger' : variant === 'success' ? 'success' : variant === 'warning' ? 'warning' : 'primary');
  new bootstrap.Toast(toastEl, { delay: 4000 }).show();
}
function statusChipHtml(status) {
  const map = { 'Hadir': 'hadir', 'Terlambat': 'terlambat', 'Izin': 'izin', 'Sakit': 'sakit', 'Alpa': 'alpa', 'Tidak Hadir': 'tidakhadir', 'Tanpa Keterangan': 'tidakhadir', 'Belum Presensi': 'netral', 'Pulang': 'netral' };
  const cls = map[status] || 'izin';
  return `<span class="chip-status chip-${cls}"><span class="dot-lead"></span>${esc(status)}</span>`;
}
function esc(s) { return (s === undefined || s === null) ? '' : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function emptyState(msg) { return `<div class="empty-state"><i class="bi bi-exclamation-circle"></i>${esc(msg)}</div>`; }
function spinnerHtml() { return '<div class="page-loading py-4"><div class="spinner-border text-primary"></div></div>'; }

// ============================================================
// UNGGAH FILE (gambar diperkecil di browser agar cepat & hemat kuota)
// ============================================================
function bacaFileSebagaiDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('File tidak dapat dibaca.'));
    fr.readAsDataURL(file);
  });
}
function muatGambar(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gambar tidak dapat dibuka. Gunakan file JPG atau PNG.'));
    img.src = src;
  });
}
async function kecilkanGambar(file, maxSisi, mime, kualitas, latarPutih) {
  const url = URL.createObjectURL(file);
  try {
    const img = await muatGambar(url);
    const r = Math.min(1, maxSisi / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * r));
    c.height = Math.max(1, Math.round(img.height * r));
    const ctx = c.getContext('2d');
    if (latarPutih) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL(mime, kualitas);
  } finally { URL.revokeObjectURL(url); }
}
/** Siapkan lampiran surat: foto → JPEG maks 1600 px; PDF → apa adanya (maks 5 MB). */
async function siapkanLampiran(file) {
  if (!file) return null;
  if (/^image\//.test(file.type)) {
    const dataUrl = await kecilkanGambar(file, 1600, 'image/jpeg', 0.8, true);
    return { base64: dataUrl, mimeType: 'image/jpeg', name: file.name };
  }
  if (file.type === 'application/pdf') {
    if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran PDF maksimal 5 MB.');
    return { base64: await bacaFileSebagaiDataUrl(file), mimeType: 'application/pdf', name: file.name };
  }
  throw new Error('Format lampiran harus JPG, PNG, atau PDF.');
}

// ── Pratinjau lampiran surat guru (modal dengan tombol Unduh & Tutup) ──
function bolehLihatSemuaLampiran() { return punyaPeran(['ADM', 'KS', 'WKS', 'PKT']); }
function bukaLampiranGuru(idAbsensi) { return bukaPratinjauServer('getLampiranAbsensiGuru', idAbsensi, 'Lampiran Surat Sakit / Izin'); }
function bukaFotoPelanggaran(id) { return bukaPratinjauServer('getFotoPelanggaran', id, 'Foto Bukti Pelanggaran'); }
async function bukaPratinjauServer(fnName, idRec, judul) {
  const modalEl = document.getElementById('previewModal');
  const box = document.getElementById('previewContent');
  const dl = document.getElementById('previewDownloadBtn');
  document.getElementById('previewTitle').textContent = judul;
  dl.style.display = 'none';
  if (AppState.previewUrl) { URL.revokeObjectURL(AppState.previewUrl); AppState.previewUrl = null; }
  box.innerHTML = spinnerHtml();
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
  const res = await callServer(fnName, [AppState.token, idRec], 60000);
  if (!res.success) { box.innerHTML = emptyState(res.message); return; }
  try {
    const d = res.data;
    const biner = atob(d.base64);
    const bytes = new Uint8Array(biner.length);
    for (let i = 0; i < biner.length; i++) bytes[i] = biner.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: d.mimeType }));
    AppState.previewUrl = url;
    if (/^image\//.test(d.mimeType)) {
      box.innerHTML = `<img src="${url}" class="img-fluid rounded" alt="Lampiran surat">`;
    } else if (d.mimeType === 'application/pdf') {
      box.innerHTML = `<object data="${url}" type="application/pdf" style="width:100%;height:70vh;border:0;"><div class="text-muted small py-4">Pratinjau PDF tidak didukung di perangkat ini. Gunakan tombol Unduh.</div></object>`;
    } else {
      box.innerHTML = emptyState('Pratinjau tidak tersedia untuk jenis file ini. Gunakan tombol Unduh.');
    }
    dl.href = url;
    dl.setAttribute('download', d.nama || 'lampiran');
    dl.style.display = '';
  } catch (e) {
    box.innerHTML = emptyState('Gagal menampilkan lampiran: ' + e.message);
  }
}

// ============================================================
// DASHBOARD ANALITIK
// ============================================================

// Presentasi dashboard V5.1: nilai asli dari API, tanpa data atau tren buatan.
function dashNumberV51(v) { return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v).toLocaleString('id-ID',{maximumFractionDigits:20}) : '—'; }
function dashPercentV51(v) { const n = dashNumberV51(v); return n === '—' ? n : n + '%'; }
function dashMeterV51(v, label) {
  const n = Math.max(0, Math.min(100, Number(v) || 0));
  return `<div class="dash-meter" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="100"><span style="--dash-progress:${n}%"></span></div>`;
}
function dashKpiHeaderV51(icon, label) {
  return `<div class="dash-kpi-head"><span class="dash-kpi-icon" aria-hidden="true"><i class="bi ${icon}"></i></span><div class="kpi-label">${esc(label)}</div></div>`;
}
function dashStatV51(label, val, color) {
  return `<span class="dash-stat"><span class="dash-status-dot" style="background:${color}"></span><span>${esc(label)}</span><b>${dashNumberV51(val)}</b></span>`;
}
function dashHeaderV51(title, subtitle, page, actions = '') {
  const date = new Date().toLocaleDateString('id-ID', {timeZone:'Asia/Jakarta',weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return `<section class="dash-hero" aria-label="${esc(title)}">
    <div class="dash-hero-copy">
      <div class="dash-hero-date"><i class="bi bi-calendar3" aria-hidden="true"></i> ${esc(date)}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(subtitle)}</p>
    </div>
    <div class="dash-hero-actions">
      <span class="dash-refresh-time">Dimuat ${esc(nowHHmmWIB())} WIB</span>
      <div class="dash-hero-buttons">${actions}<button type="button" class="btn dash-refresh" onclick="navigateTo('${page}')"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Muat ulang</button></div>
    </div>
  </section>`;
}
function dashAttendanceCardV51(label, icon, data, kind) {
  const d = data || {}, isGuru = kind === 'guru';
  return `<article class="kpi-card dash-kpi dash-kpi-${kind}">
    ${dashKpiHeaderV51(icon,label)}
    <div class="kpi-value">${dashPercentV51(d.persen)}</div>
    <div class="dash-kpi-context">${dashNumberV51(d.total)} ${isGuru ? 'guru &amp; staf' : 'siswa'}</div>
    ${dashMeterV51(d.persen,label)}
    <div class="dash-stat-grid">
      ${dashStatV51('Hadir',d.hadir,'#10b981')}
      ${dashStatV51('Terlambat',d.terlambat,'#d97706')}
      ${dashStatV51('Sakit',d.sakit,'#0284c7')}
      ${dashStatV51('Izin',d.izin,'#7c3aed')}
      ${dashStatV51('Alpa',d.alpa || 0,'#dc2626')}
      ${dashStatV51('Belum tercatat',isGuru ? d.belum : d.belumScan,'#94a3b8')}
    </div>
  </article>`;
}
function dashSimpleKpiV51({label,icon,kind,value,detail,meter=null}) {
  return `<article class="kpi-card dash-kpi dash-kpi-${kind}">
    ${dashKpiHeaderV51(icon,label)}
    <div class="kpi-value">${esc(value)}</div>
    <div class="dash-kpi-context">${esc(detail)}</div>
    ${meter === null ? '' : dashMeterV51(meter,label)}
  </article>`;
}

async function renderDashboardMurid() {
  const container = document.getElementById('app-container'), myToken = navToken;
  container.innerHTML = `<div class="card-panel">${spinnerHtml()}</div>`;
  const res = await callServer('getDashboardMurid', [AppState.token]);
  if (myToken !== navToken) return;
  if (!res.success) { container.innerHTML = emptyState(res.message); return; }
  const d=res.data, m=d.murid;
  const attendance=d.absensi||[], pel=d.pelanggaran||[], pres=d.prestasi||[];
  const totalPel=pel.reduce((s,x)=>s+(Number(x.poin)||0),0), totalPres=pres.reduce((s,x)=>s+(Number(x.poin)||0),0);
  // Gunakan nilai POIN PEMBINAAN dari backend, yang mengikuti rumus menu Pelanggaran Siswa.
  const poinPembinaan=Number.isFinite(Number(d.poinPembinaan)) ? Number(d.poinPembinaan) : Math.max(0,totalPel-totalPres);
  const saldoPoin=Number.isFinite(Number(d.saldoPoin)) ? Number(d.saldoPoin) : Math.max(0,totalPres-totalPel);
  const hadir=attendance.filter(x=>['Hadir','Terlambat'].includes(x.status)).length;
  const draw=()=>{
  const pHadir=pageSliceV5831('murid-hadir',attendance,'',draw);
  const pPel=pageSliceV5831('murid-pel',pel,'',draw);
  const pPres=pageSliceV5831('murid-pres',pres,'',draw);
  container.innerHTML=`
    ${dashHeaderV51('Laporan saya', `${m.nama || ''} · NIS ${m.NIS || '—'} · Kelas ${m.kelas || '—'}`, 'berandaMurid')}
    <div class="dash-kpi-grid dash-student-kpis">
      ${dashSimpleKpiV51({label:'Catatan kehadiran',icon:'bi-calendar-check',kind:'guru',value:dashNumberV51(attendance.length),detail:'Hadir / terlambat: '+dashNumberV51(hadir)})}
      ${dashSimpleKpiV51({label:'Poin pelanggaran (−)',icon:'bi-exclamation-circle',kind:'violation',value:dashNumberV51(totalPel),detail:dashNumberV51(pel.length)+' catatan pelanggaran'})}
      ${dashSimpleKpiV51({label:'Poin prestasi (+)',icon:'bi-award',kind:'murid',value:dashNumberV51(totalPres),detail:dashNumberV51(pres.length)+' catatan prestasi'})}
      ${dashSimpleKpiV51({label:'Saldo poin',icon:'bi-wallet2',kind:'saldo',value:dashNumberV51(saldoPoin),detail:'Sisa poin prestasi'})}
    </div>
    <div class="card-panel dash-coaching ${poinPembinaan > 0 ? 'dash-coaching-attention' : ''} mb-3">
      <div class="dash-coaching-main"><span class="dash-coaching-icon" aria-hidden="true"><i class="bi bi-clipboard-check"></i></span>
        <div><h6>Poin Pembinaan</h6><p>Sesuai perhitungan pada menu Pelanggaran Siswa</p></div>
      </div>
      <strong>${dashNumberV51(poinPembinaan)}</strong>
    </div>
    <div class="card-panel mb-3"><div class="panel-header"><h6 class="mb-0"><i class="bi bi-calendar-check"></i> Laporan Kehadiran Saya</h6></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal</th><th>Status</th><th>Jam Masuk</th><th>Jam Pulang</th><th>Keterangan</th></tr></thead><tbody>
      ${attendance.length?pHadir.rows.map(x=>`<tr><td>${esc(x.tanggal)}</td><td>${statusChipHtml(x.status)}</td><td>${esc(x.waktu||'-')}</td><td>${esc(x.jam_pulang||'-')}</td><td>${esc(x.keterangan||'-')}</td></tr>`).join(''):'<tr><td colspan="5" class="text-center text-muted">Belum ada data kehadiran.</td></tr>'}
      </tbody></table></div>${pageNavV5831(pHadir)}</div>
    <div class="row g-3">
      <div class="col-lg-6"><div class="card-panel"><div class="panel-header"><h6 class="mb-0"><i class="bi bi-exclamation-triangle text-danger"></i> Pelanggaran Saya</h6></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal</th><th>Pelanggaran</th><th>Poin (-)</th></tr></thead><tbody>${pel.length?pPel.rows.map(x=>`<tr><td>${esc(x.tanggal)}</td><td>${esc(x.nama)}</td><td class="text-danger fw-bold">${x.poin}</td></tr>`).join(''):'<tr><td colspan="3" class="text-center text-muted">Tidak ada catatan pelanggaran.</td></tr>'}</tbody></table></div>${pageNavV5831(pPel)}</div></div>
      <div class="col-lg-6"><div class="card-panel"><div class="panel-header"><h6 class="mb-0"><i class="bi bi-award text-success"></i> Prestasi Saya</h6></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal</th><th>Prestasi</th><th>Poin (+)</th></tr></thead><tbody>${pres.length?pPres.rows.map(x=>`<tr><td>${esc(x.tanggal)}</td><td>${esc(x.nama)}</td><td class="text-success fw-bold">${x.poin}</td></tr>`).join(''):'<tr><td colspan="3" class="text-center text-muted">Belum ada catatan prestasi.</td></tr>'}</tbody></table></div>${pageNavV5831(pPres)}</div></div>
    </div>`;
  };
  draw();
}

async function renderDashboard() {
  const myToken = navToken;
  const container = document.getElementById('app-container');
  const res = await callServer('getDashboardData', [AppState.token]);
  if (myToken !== navToken) return;
  safeRun('app-container', () => {
    if (!res.success) { container.innerHTML = emptyState(res.message); return; }
    const d = res.data;
    perbaruiMenuV56(d.menu);
    if (d.dashboardPiket) {
      const actions = `<button class="btn dash-primary-action" onclick="navigateTo('absenSiswa')"><i class="bi bi-qr-code-scan"></i> Absen siswa</button><button class="btn dash-refresh" onclick="navigateTo('piketSiswa')"><i class="bi bi-calendar-check"></i> Absen piket siswa</button>`;
      container.innerHTML = dashHeaderV51('Dashboard petugas piket','Kehadiran siswa dan peringkat saldo poin.', 'dashboard',actions) + topSaldoHtmlV5(d.topSaldo);
      return;
    }
    AppState.dashboardData = d;
    // Nilai default tetap aktif untuk respons backend yang lebih lama.
    const jurnalAktif = d.jurnal_pembelajaran_aktif !== false;
    const insights = (d.insights || []).filter(i => jurnalAktif || !/\bjurnal\b/i.test(String(i)));
    const aksi = AppState.menu.includes('laporan') ? `<button class="btn dash-primary-action" onclick="navigateTo('laporan')"><i class="bi bi-file-earmark-bar-graph"></i> Laporan kehadiran</button>` : '';
    container.innerHTML = `
      ${dashHeaderV51('Ringkasan sekolah hari ini',jurnalAktif?'Kehadiran, jurnal pembelajaran, dan aktivitas sekolah.':'Kehadiran dan aktivitas sekolah.', 'dashboard',aksi)}
      <section class="dash-kpi-grid${jurnalAktif ? '' : ' dash-kpi-grid--three'}" aria-label="Statistik sekolah hari ini">
        ${dashAttendanceCardV51('Kehadiran guru','bi-person-video3',d.guru,'guru')}
        ${dashAttendanceCardV51('Kehadiran siswa','bi-people',d.murid,'murid')}
        ${jurnalAktif ? dashSimpleKpiV51({label:'Kelengkapan jurnal',icon:'bi-journal-check',kind:'jurnal',value:dashPercentV51(d.jurnal.persen),detail:`${dashNumberV51(d.jurnal.terisi)} dari ${dashNumberV51(d.jurnal.total)} sesi terisi`,meter:d.jurnal.persen}) : ''}
        <article class="kpi-card dash-kpi dash-kpi-total">
          ${dashKpiHeaderV51('bi-buildings','Warga sekolah')}
          <div class="kpi-value">${dashNumberV51(Number(d.guru.total)+Number(d.murid.total))}</div>
          <dl class="dash-population"><div><dt>Guru &amp; staf</dt><dd>${dashNumberV51(d.guru.total)}</dd></div><div><dt>Siswa</dt><dd>${dashNumberV51(d.murid.total)}</dd></div></dl>
        </article>
      </section>
      <section class="dash-charts-grid" aria-label="Grafik kehadiran">
        <div class="card-panel dash-chart-card">
          <div class="panel-header dash-panel-heading"><h6><i class="bi bi-graph-up text-primary" aria-hidden="true"></i> Tren kehadiran mingguan</h6></div>
          <div class="dash-trend-canvas"><canvas id="chartTren" role="img" aria-label="Persentase kehadiran guru dan siswa per hari"></canvas></div>
          <div id="dashTrenFallback" class="dash-chart-fallback" hidden></div>
        </div>
        <div class="card-panel dash-chart-card">
          <div class="panel-header dash-panel-heading"><h6><i class="bi bi-pie-chart text-primary" aria-hidden="true"></i> Kehadiran siswa hari ini</h6></div>
          <div class="dash-donut-layout">
            <div class="dash-donut-canvas">
              <canvas id="chartPieMurid" role="img" aria-label="Diagram donat status kehadiran siswa hari ini"></canvas>
              <div id="dashDonutCenter" class="dash-donut-center" aria-hidden="true"><strong>${dashPercentV51(d.murid.persen)}</strong><span>Hadir / terlambat</span></div>
            </div>
            <div id="pieMuridKeys" class="dash-donut-legend"></div>
          </div>
        </div>
      </section>
      ${guruHadirCardHtml(d.guruDetail)}
      ${topSaldoHtmlV5(d.topSaldo)}
      ${piketCardHtml(d.piket)}
      <div id="supMount"></div>
      <div id="jdMount"></div>
      <div class="card-panel dash-summary">
        <div class="panel-header dash-panel-heading"><h6><i class="bi bi-lightbulb" aria-hidden="true"></i> Ringkasan otomatis</h6></div>
        ${insights.length ? `<ul class="dash-insight-list">${insights.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="text-muted small mb-0">Belum ada ringkasan untuk hari ini.</p>'}
      </div>
    `;
    drawGuruDetail();
    renderTrenChart(d.trend);
    renderPieMurid(d.murid);
    if(typeof Chart==='undefined')pastikanVendorV55('chart').then(()=>{
      if(myToken===navToken&&AppState.dashboardData===d){renderGuruChart();renderTrenChart(d.trend);renderPieMurid(d.murid);}
    }).catch(()=>{});
    initJadwalKelas(d.jadwal);
    muatKartuSupervisi();
  });
}

// ── Kartu "Kehadiran Guru Hari Ini": diagram batang, nama guru muncul saat batang diklik ──
// Warna status sudah diuji (pemisahan buta warna & kontras) — tiap batang juga berlabel teks.
const GD_STATUS = [
  { key: 'Hadir', label: 'Hadir', light: '#059669', dark: '#10B981' },
  { key: 'Terlambat', label: 'Terlambat', light: '#D97706', dark: '#F59E0B' },
  { key: 'Sakit', label: 'Sakit', light: '#0284C7', dark: '#0EA5E9' },
  { key: 'Izin', label: 'Izin', light: '#7C3AED', dark: '#8B5CF6' },
  { key: 'Alpa', label: 'Alpa', light: '#DC2626', dark: '#EF4444' },
  { key: 'Belum Presensi', label: 'Belum Presensi', light: '#94A3B8', dark: '#64748B' }
];
function guruHadirCardHtml(list) {
  AppState.gd = { list: list || [], filter: '' };
  return `<div class="card-panel mb-3 dash-guru-chart">
      <div class="panel-header d-flex flex-wrap justify-content-between align-items-center">
        <h6 class="mb-0"><i class="bi bi-bar-chart-fill text-primary"></i> Kehadiran Guru Hari Ini</h6>
        <span class="text-muted small ms-auto">${(list || []).length} guru aktif · klik batang untuk melihat nama</span>
      </div>
      <div class="gd-chart-wrap"><canvas id="chartGuruHadir" role="img" aria-label="Diagram batang jumlah guru per status kehadiran hari ini"></canvas></div>
      <div class="gd-keys" id="gdKeys"></div>
      <div id="gdList" class="mt-3"></div>
    </div>`;
}
function filterGuruDetail(key) {
  if (!AppState.gd) return;
  AppState.gd.filter = AppState.gd.filter === key ? '' : key;
  drawGuruDetail();
}
function gdWarna(s, isDark, redup) {
  const hex = isDark ? s.dark : s.light;
  return redup ? hex + '40' : hex; // batang yang tidak dipilih dibuat transparan
}
function renderGuruChart() {
  const st = AppState.gd, ctx = document.getElementById('chartGuruHadir');
  if (!st || !ctx || typeof Chart === 'undefined') return;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#C3C5D9' : '#434656';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const counts = GD_STATUS.map(s => st.list.filter(g => g.status === s.key).length);
  const warna = GD_STATUS.map(s => gdWarna(s, isDark, st.filter && st.filter !== s.key));
  if (AppState.chartInstances.guruHadir) AppState.chartInstances.guruHadir.destroy();
  // Plugin kecil: angka di atas setiap batang (warna teks netral, bukan warna batang)
  const labelAngka = {
    id: 'gdLabelAngka',
    afterDatasetsDraw(chart) {
      const c = chart.ctx, meta = chart.getDatasetMeta(0);
      c.save(); c.fillStyle = textColor; c.font = '700 12px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
      meta.data.forEach((bar, i) => c.fillText(String(counts[i]), bar.x, bar.y - 4));
      c.restore();
    }
  };
  AppState.chartInstances.guruHadir = new Chart(ctx, {
    type: 'bar',
    data: { labels: GD_STATUS.map(s => s.label), datasets: [{ data: counts, backgroundColor: warna, hoverBackgroundColor: GD_STATUS.map(s => gdWarna(s, isDark, false)),
      borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 56, categoryPercentage: 0.7 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: st.sudahDigambar ? false : dashChartMotionV51(),
      layout: { padding: { top: 18 } },
      plugins: {
        legend: { display: false },
        tooltip: { displayColors: false, callbacks: {
          title: items => items[0].label,
          label: item => item.raw + ' guru',
          footer: () => 'Klik untuk menampilkan nama'
        } }
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: textColor }, grid: { color: gridColor }, border: { display: false } },
        x: { ticks: { color: textColor, font: { weight: 600 } }, grid: { display: false } }
      },
      onClick: (evt, els, chart) => {
        let i = els.length ? els[0].index : -1;
        if (i === -1) { // klik di kolom kosong di atas batang tetap memilih status tsb
          const hit = chart.getElementsAtEventForMode(evt, 'index', { intersect: false }, false);
          if (hit.length) i = hit[0].index;
        }
        if (i >= 0) filterGuruDetail(GD_STATUS[i].key);
      },
      onHover: (evt, els) => { if (evt.native && evt.native.target) evt.native.target.style.cursor = 'pointer'; }
    },
    plugins: [labelAngka]
  });
  st.sudahDigambar = true;
}
function drawGuruDetail() {
  const st = AppState.gd, keys = document.getElementById('gdKeys'), box = document.getElementById('gdList');
  if (!st || !keys || !box) return;
  renderGuruChart();
  // Tombol cadangan (bisa dipakai dengan keyboard / bila diagram gagal dimuat)
  keys.innerHTML = GD_STATUS.map(s => {
    const n = st.list.filter(g => g.status === s.key).length;
    return `<button type="button" class="gd-key ${st.filter === s.key ? 'active' : ''}" onclick="filterGuruDetail('${s.key}')" aria-pressed="${st.filter === s.key}">
      <span class="gd-sw" style="background:${s.light}"></span>${esc(s.label)} <b>${n}</b></button>`;
  }).join('');
  if (!st.list.length) { box.innerHTML = '<div class="text-muted small">Belum ada data guru aktif. Tambahkan lewat menu Data Guru.</div>'; return; }
  if (!st.filter) {
    box.innerHTML = '<div class="gd-hint"><i class="bi bi-hand-index"></i> Nama guru disembunyikan. Klik salah satu batang diagram untuk menampilkannya.</div>';
    return;
  }
  const judul = `<div class="d-flex justify-content-between align-items-center mb-2">
      <div class="fw-semibold small">${statusChipHtml(st.filter)} <span class="ms-1">${st.list.filter(g => g.status === st.filter).length} guru</span></div>
      <button class="btn btn-ghost btn-sm" onclick="filterGuruDetail('${st.filter}')"><i class="bi bi-eye-slash"></i> Sembunyikan</button></div>`;
  const list = st.filter ? st.list.filter(g => g.status === st.filter) : st.list;
  if (!list.length) { box.innerHTML = judul + `<div class="text-muted small">Tidak ada guru berstatus ${esc(st.filter)} hari ini.</div>`; return; }
  const bisaLampiran = bolehLihatSemuaLampiran();
  box.innerHTML = judul + `<div class="piket-grid">${list.map(g => {
    const meta = [];
    if (g.jam && (g.status === 'Hadir' || g.status === 'Terlambat')) meta.push(`<span class="text-muted">Masuk ${esc(g.jam)}${g.pulang ? ' · Pulang ' + esc(g.pulang) : ''}</span>`);
    if (g.keterangan && g.status !== 'Hadir' && g.status !== 'Terlambat') meta.push(`<span class="text-muted">${esc(g.keterangan)}</span>`);
    if (g.absensiId && bisaLampiran) meta.push(`<button class="btn btn-link btn-sm p-0" onclick="bukaLampiranGuru('${esc(g.absensiId)}')"><i class="bi bi-paperclip"></i> Surat</button>`);
    return `<div class="piket-item">
        <div class="piket-avatar">${esc(String(g.nama || '?').charAt(0).toUpperCase())}</div>
        <div style="min-width:0">
          <div class="piket-name">${esc(g.nama)}</div>
          <div class="piket-meta d-flex flex-wrap align-items-center gap-1">${statusChipHtml(g.status)} ${meta.join(' · ')}</div>
        </div>
      </div>`;
  }).join('')}</div>`;
}

function renderPieMurid(m) {
  const ctx = document.getElementById('chartPieMurid'), leg = document.getElementById('pieMuridKeys');
  if (!ctx || !leg) return;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const items = [['Hadir', m.hadir], ['Terlambat', m.terlambat], ['Sakit', m.sakit], ['Izin', m.izin], ['Alpa', m.alpa], ['Belum Presensi', m.belumScan]].map(([k, n]) => {
    const st = GD_STATUS.find(x => x.key === k);
    return { label: k === 'Belum Presensi' ? 'Belum tercatat' : k, n: Number(n) || 0, warna: isDark ? st.dark : st.light };
  });
  const total = items.reduce((a, x) => a + x.n, 0);
  const pct = n => (total ? Math.round(n / total * 1000) / 10 : 0).toLocaleString('id-ID');
  leg.innerHTML = items.map(x => `<div class="dash-donut-legend-row"><span class="dash-donut-label"><span class="gd-sw" style="background:${x.warna}"></span>${esc(x.label)}</span><b>${dashNumberV51(x.n)}</b><span class="dash-donut-percent">${pct(x.n)}%</span></div>`).join('') +
    `<div class="dash-donut-total"><span>Total siswa aktif</span><b>${dashNumberV51(total)}</b></div>`;
  if (AppState.chartInstances.pieMurid) { AppState.chartInstances.pieMurid.destroy(); AppState.chartInstances.pieMurid = null; }
  const wrap = ctx.parentElement;
  if (!total || typeof Chart === 'undefined') {
    ctx.style.display = 'none';
    if (wrap) wrap.classList.add('dash-donut-no-canvas');
    return;
  }
  ctx.style.display = '';
  if (wrap) wrap.classList.remove('dash-donut-no-canvas');
  AppState.chartInstances.pieMurid = new Chart(ctx, {
    type: 'doughnut',
    data: { labels: items.map(x => x.label), datasets: [{ data: items.map(x => x.n), backgroundColor: items.map(x => x.warna), borderColor: isDark ? '#1a2a3d' : '#f6faff', borderWidth: 3, borderRadius: 4, hoverOffset: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '75%', animation: dashChartMotionV51(), plugins: { legend: { display: false },
      tooltip: { callbacks: { label: c => ' ' + c.label + ': ' + c.raw + ' siswa (' + pct(c.raw) + '%)' } } } }
  });
}

function dashChartMotionV51() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : {duration: 350};
}
function renderTrenChart(trend) {
  const ctx = document.getElementById('chartTren'), fallback = document.getElementById('dashTrenFallback');
  if (!ctx) return;
  if (AppState.chartInstances.tren) { AppState.chartInstances.tren.destroy(); AppState.chartInstances.tren = null; }
  trend = trend || {labels:[],guru:[],murid:[]};
  const labels = Array.isArray(trend.labels) ? trend.labels : [];
  if (!labels.length || typeof Chart === 'undefined') {
    if (ctx.parentElement) ctx.parentElement.hidden = true;
    if (fallback) {
      fallback.hidden = false;
      fallback.innerHTML = labels.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Hari</th><th>Guru</th><th>Siswa</th></tr></thead><tbody>${labels.map((l,i)=>`<tr><td>${esc(l)}</td><td>${dashPercentV51((trend.guru||[])[i])}</td><td>${dashPercentV51((trend.murid||[])[i])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small text-muted">Belum ada data tren.</p>';
    }
    return;
  }
  if (ctx.parentElement) ctx.parentElement.hidden = false;
  if (fallback) fallback.hidden = true;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const textColor = isDark ? '#C3C5D9' : '#434656';
  AppState.chartInstances.tren = new Chart(ctx, {
    type: 'line',
    data: {
      labels: trend.labels,
      datasets: [
        { label: 'Guru', data: trend.guru, borderColor: isDark ? '#81a8ff' : '#355dcc', backgroundColor: isDark ? 'rgba(129,168,255,.10)' : 'rgba(53,93,204,.08)', borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5, tension: .3, fill: true },
        { label: 'Siswa', data: trend.murid, borderColor: isDark ? '#5ee3bc' : '#15957e', backgroundColor: isDark ? 'rgba(94,227,188,.07)' : 'rgba(21,149,126,.07)', borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5, tension: .3, fill: true }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: dashChartMotionV51(),
      interaction: {mode:'index',intersect:false},
      plugins: { legend: { position: 'top', align:'start', labels: { color: textColor, usePointStyle:true, boxWidth:8, padding:16 } },
        tooltip:{callbacks:{label: c => c.dataset.label + ': ' + c.raw + '%'}} },
      scales: {
        y: { min: 0, max: 100, ticks: { color: textColor, stepSize:25, callback: v => v + '%' }, grid: { color: gridColor }, border:{display:false} },
        x: { ticks: { color: textColor, maxRotation:0 }, grid: { display: false }, border:{display:false} }
      }
    }
  });
}

// ============================================================
// DASHBOARD — JADWAL MENGAJAR PER KELAS (Jam ke-1 s.d. terakhir)
// ============================================================
const HARI_URUT = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function hueFromText(s) { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function padHHmm(t) { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; }
function nowHHmmWIB() { return new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }); }

function initJadwalKelas(jadwal) {
  const mount = document.getElementById('jdMount');
  if (!mount) return;
  const rows = ((jadwal && jadwal.rows) || []).map(r => Object.assign({}, r, {
    jam_ke: Number(r.jam_ke) || 0, waktu_mulai: padHHmm(r.waktu_mulai), waktu_selesai: padHHmm(r.waktu_selesai)
  }));
  AppState.jd = { rows, hariIni: (jadwal && jadwal.hariIni) || '' };
  mount.innerHTML = `
    <div class="card-panel mb-3" id="jdPanel">
      <div class="panel-header flex-wrap">
        <h6 class="mb-0"><i class="bi bi-broadcast text-primary"></i> Guru yang Sedang Mengajar</h6>
        <span class="text-muted small ms-auto" id="jdClock"></span>
      </div>
      <div class="jd-toolbar"><div class="jd-stats" id="jdStats"></div></div>
      <div id="jdBody"></div>
    </div>`;
  drawJadwalGrid();
  if (AppState.jdTimer) clearInterval(AppState.jdTimer);
  AppState.jdTimer = setInterval(() => {
    if (!document.getElementById('jdBody')) { clearInterval(AppState.jdTimer); AppState.jdTimer = null; return; }
    drawJadwalGrid();
  }, 30000);
}

function drawJadwalGrid() {
  const st = AppState.jd, box = document.getElementById('jdBody');
  if (!st || !box) return;
  const now = nowHHmmWIB();
  const clock = document.getElementById('jdClock');
  if (clock) clock.textContent = st.hariIni + ' · diperbarui ' + now + ' WIB';
  const hariIni = st.rows.filter(r => r.hari === st.hariIni && r.waktu_mulai && r.waktu_selesai);
  const aktif = hariIni.filter(r => now >= r.waktu_mulai && now < r.waktu_selesai)
    .sort((a, b) => String(a.nama_kelas).localeCompare(String(b.nama_kelas), 'id', { numeric: true }));
  const stats = document.getElementById('jdStats');
  if (stats) stats.innerHTML = `<span class="chip-status chip-hadir"><span class="dot-lead"></span>${aktif.length} kelas sedang belajar</span>`;
  if (!aktif.length) {
    const next = hariIni.filter(r => r.waktu_mulai > now).sort((a, b) => a.waktu_mulai.localeCompare(b.waktu_mulai))[0];
    box.innerHTML = `<div class="empty-state"><i class="bi bi-cup-hot"></i>Tidak ada jam pelajaran yang sedang berlangsung.` +
      (next ? `<br><span class="small">Jam pelajaran berikutnya pukul ${esc(next.waktu_mulai)} WIB.</span>` : (st.hariIni ? `<br><span class="small">Tidak ada jadwal lagi untuk hari ${esc(st.hariIni)}.</span>` : '')) + `</div>`;
    return;
  }
  const page=pageSliceV5831('jadwal-aktif',aktif,st.hariIni,drawJadwalGrid);
  box.innerHTML = `<div class="table-wrap"><table class="data-table" style="min-width:520px">
    <thead><tr><th>Kelas</th><th>Guru Pengampu</th><th>Mata Pelajaran</th><th>Jam</th></tr></thead>
    <tbody>${page.rows.map(r => `<tr>
      <td class="fw-semibold">${esc(r.nama_kelas)}</td>
      <td><i class="bi bi-person-fill text-muted"></i> ${esc(r.nama_guru)}${r.guruHadir === false ? ' <span class="chip-status chip-alpa" title="Guru belum presensi hari ini"><span class="dot-lead"></span>Belum presensi</span>' : ''}</td>
      <td>${esc(r.nama_mapel)}</td>
      <td class="text-nowrap">Jam ke-${r.jam_ke || '?'} · ${esc(r.waktu_mulai)}–${esc(r.waktu_selesai)}</td></tr>`).join('')}</tbody></table></div>`+pageNavV5831(page);
}

// ============================================================
// ABSENSI GURU — SELFIE + GPS (+ lapor Sakit/Izin dengan lampiran)
// ============================================================
function renderAbsensiGuru() {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="row g-3">
      <div class="col-lg-6">
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-camera-fill"></i> Presensi Masuk / Pulang</h6></div>
          <div class="selfie-frame mb-2" id="selfieFrame">
            <video id="cameraVideo" autoplay playsinline muted style="display:none;"></video>
            <img id="capturedImg" style="display:none;">
            <div id="cameraPlaceholder" class="d-flex align-items-center justify-content-center h-100 text-white-50 flex-column">
              <i class="bi bi-camera fs-1 mb-2"></i><span class="small">Kamera belum aktif</span>
            </div>
            <span class="selfie-badge" id="selfieBadge" style="display:none;"><i class="bi bi-camera-video"></i> Kamera aktif</span>
            <span class="gps-badge" id="gpsBadge" style="display:none;"></span>
          </div>
          <canvas id="captureCanvas" style="display:none;"></canvas>
          <input type="file" id="selfieFile" accept="image/\x2a" capture="user" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;" onchange="selfieFromFile(this)">
          <div id="statusAbsenGuruBox"><div class="page-loading py-3"><div class="spinner-border spinner-border-sm text-primary"></div></div></div>
        </div>
      </div>
      <div class="col-lg-6">
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-calendar-check"></i> Jadwal Mengajar Hari Ini</h6></div>
          <div id="jadwalHariIniBox"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div></div></div>
        </div>
      </div>
    </div>
  `;
  loadStatusAbsenGuru();
  loadJadwalHariIni();
  startCamera();
  getGeo(true);
}

function formTidakHadirHtml(d) {
  return `
      <hr class="my-3">
      <div class="small fw-semibold mb-2"><i class="bi bi-person-x"></i> ${d.tidakHadir ? 'Ubah laporan / kirim ulang surat' : 'Tidak dapat hadir hari ini?'}</div>
      <div class="d-flex gap-2 flex-wrap mb-2">
        <select id="selfStatus" class="form-select form-select-sm" style="max-width:110px;">
          <option ${d.status === 'Sakit' ? 'selected' : ''}>Sakit</option><option ${d.status === 'Izin' ? 'selected' : ''}>Izin</option>
        </select>
        <input id="selfKet" class="form-control form-control-sm" style="flex:1;min-width:150px;" maxlength="200" placeholder="Keterangan (opsional)" value="${esc(d.tidakHadir ? d.keterangan : '')}">
      </div>
      <div class="upload-box mb-2">
        <label class="form-label small mb-1" for="selfLampiran"><i class="bi bi-paperclip"></i> Lampiran surat dokter / surat izin <span class="text-muted fw-normal">(opsional · JPG, PNG, atau PDF · maks 5 MB)</span></label>
        <input type="file" id="selfLampiran" class="form-control form-control-sm" accept="image/\x2a,application/pdf">
        <div class="text-muted mt-1" style="font-size:.72rem;">Bisa difoto langsung dari HP. Foto akan diperkecil otomatis sebelum dikirim.</div>
      </div>
      <button class="btn btn-primary btn-sm w-100" id="selfKirimBtn" onclick="laporTidakHadirSaya()"><i class="bi bi-send"></i> Kirim Laporan</button>`;
}

async function loadStatusAbsenGuru() {
  const res = await callServer('getStatusAbsensiGuruHariIni', [AppState.token]);
  const box = document.getElementById('statusAbsenGuruBox');
  if (!box) return;
  safeRun('statusAbsenGuruBox', () => {
    if (!res.success) { box.innerHTML = emptyState(res.message); return; }
    const d = res.data;
    if (d.tidakHadir) {
      const lampiranHtml = d.lampiran
        ? `<button class="btn btn-link btn-sm p-0 align-baseline" onclick="bukaLampiranGuru('${esc(d.idAbsensi)}')"><i class="bi bi-paperclip"></i> Lihat lampiran surat</button>`
        : '<span class="text-muted">Belum ada lampiran surat.</span>';
      box.innerHTML = `<div class="alert alert-info py-2 small mb-0">Hari ini Anda tercatat ${statusChipHtml(d.status)}${d.keterangan ? ' — ' + esc(d.keterangan) : ''}.<br>${lampiranHtml}<br><span class="text-muted">Jika ternyata hadir, hubungi Admin untuk membatalkan.</span></div>` + formTidakHadirHtml(d);
    } else if (!d.sudahMasuk) {
      box.innerHTML = `<button class="btn btn-primary w-100" onclick="submitAbsenMasuk()"><i class="bi bi-box-arrow-in-right"></i> Presensi Masuk Sekarang</button>` + formTidakHadirHtml(d);
    } else if (!d.sudahPulang) {
      box.innerHTML = `
        <div class="alert alert-success py-2 small mb-2">Masuk pukul <strong>${esc(d.jamMasuk)}</strong> — ${statusChipHtml(d.status)}</div>
        <button class="btn btn-outline-secondary w-100" onclick="submitAbsenPulang()"><i class="bi bi-box-arrow-left"></i> Presensi Pulang</button>`;
    } else {
      box.innerHTML = `<div class="alert alert-success py-2 small mb-0">Presensi hari ini lengkap: Masuk ${esc(d.jamMasuk)} · Pulang ${esc(d.jamPulang)}</div>`;
    }
  });
}

async function loadJadwalHariIni() {
  const token=AppState.token, nav=navToken;
  const res = await callServer('getJadwalHariIniUntukGuru', [token]);
  if(token!==AppState.token||nav!==navToken)return;
  if(res.success)perbaruiMenuV56(res.menu);
  const box = document.getElementById('jadwalHariIniBox');
  if (!box) return;
  safeRun('jadwalHariIniBox', () => {
    if (!res.success || !res.data.length) { box.innerHTML = emptyState(res.success ? 'Tidak ada jadwal mengajar hari ini.' : res.message); return; }
    box.innerHTML = res.data.map(j => `
      <div class="d-flex justify-content-between align-items-center py-2" style="border-bottom:1px solid var(--border-color);">
        <div>
          <div class="fw-semibold small">${esc(j.nama_mapel)} · ${esc(j.nama_kelas)}</div>
          <div class="text-muted" style="font-size:0.75rem;">${esc(j.waktu_mulai)}–${esc(j.waktu_selesai)} · ${esc(j.ruang)}</div>
        </div>
        ${AppState.menu.includes('jurnal')?`<button class="btn btn-soft-primary btn-sm" onclick="navigateTo('jurnal')">Isi Jurnal</button>`:''}
      </div>`).join('');
  });
}

// ============================================================
// BANTUAN KAMERA (izin ditolak / diblokir)
// ============================================================
function cameraErrorText(e) {
  const m = String((e && (e.name || e.message)) || e || '');
  if (/NotAllowed|Permission|denied/i.test(m)) return 'Izin kamera ditolak/diblokir browser.';
  if (/NotFound|Devices/i.test(m)) return 'Kamera tidak ditemukan di perangkat ini.';
  if (/NotReadable|TrackStart|in use/i.test(m)) return 'Kamera sedang dipakai aplikasi lain.';
  return 'Kamera tidak bisa diakses.';
}
function bukaDiTabBaru() {
  // Frontend kini di GitHub Pages: cukup buka alamat halaman ini sendiri.
  window.open(location.origin + location.pathname, '_blank');
}
function cameraHelpHtml(e, fileHandlerId) {
  return `<div class="p-3 text-center" style="color:#E2E8F0;">
      <i class="bi bi-camera-video-off fs-1"></i>
      <div class="fw-semibold mt-1">${esc(cameraErrorText(e))}</div>
      <ol class="small text-start mx-auto mt-2" style="max-width:420px;color:#CBD5E1;">
        <li>Klik ikon <b>gembok / pengaturan situs</b> di kiri bilah alamat → <b>Kamera: Izinkan</b>, lalu muat ulang halaman.</li>
        <li><b>iPhone:</b> ketuk <b>aA</b> di bilah alamat Safari → <b>Pengaturan Situs Web</b> → <b>Kamera: Izinkan</b>. Jangan buka dari dalam WhatsApp, buka lewat Safari/Chrome.</li>
        <li>Jika aplikasi dibuka dari editor Apps Script, Google Sites, atau Blogger, klik <b>Buka di Tab Baru</b>.</li>
      </ol>
      <div class="d-flex gap-2 justify-content-center flex-wrap">
        <button class="btn btn-light btn-sm" onclick="bukaDiTabBaru()"><i class="bi bi-box-arrow-up-right"></i> Buka di Tab Baru</button>
        <button class="btn btn-outline-light btn-sm" onclick="document.getElementById('${fileHandlerId}').click()"><i class="bi bi-camera"></i> Pakai Kamera HP (foto)</button>
      </div>
    </div>`;
}
async function decodeBarcodeFromFile(file) {
  await pastikanVendorV55('scanner');
  const holder = new Html5Qrcode('qrFileHolder', { formatsToSupport: [Html5QrcodeSupportedFormats.CODE_128, Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.CODE_39, Html5QrcodeSupportedFormats.EAN_13], verbose: false });
  try { return await holder.scanFile(file, false); } finally { try { holder.clear(); } catch (e) {} }
}
async function scanFromPhoto(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await decodeBarcodeFromFile(file);
    await kirimScan(text);
  } catch (e) {
    showToast('Scan', 'Barcode tidak terbaca. Foto lebih dekat & terang, pastikan barcode utuh.', 'warning');
  }
}
function selfieFromFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) { AppState.pendingAbsenMasuk = false; return; }
  const img = new Image();
  img.onload = () => {
    const canvas = document.getElementById('captureCanvas');
    canvas.width = 480; canvas.height = 360;
    const ctx = canvas.getContext('2d');
    const r = Math.max(480 / img.width, 360 / img.height);
    const w = img.width * r, h = img.height * r;
    ctx.drawImage(img, (480 - w) / 2, (360 - h) / 2, w, h);
    AppState.capturedPhoto = canvas.toDataURL('image/jpeg', 0.7);
    const shown = document.getElementById('capturedImg');
    shown.src = AppState.capturedPhoto; shown.style.display = 'block';
    const ph = document.getElementById('cameraPlaceholder'); if (ph) ph.style.display = 'none';
    URL.revokeObjectURL(img.src);
    if (AppState.pendingAbsenMasuk) { AppState.pendingAbsenMasuk = false; submitAbsenMasuk(); }
    else showToast('Selfie', 'Foto siap dipakai untuk presensi.', 'success');
  };
  img.src = URL.createObjectURL(file);
}

async function startCamera() {
  const myNav = navToken;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Browser tidak mendukung kamera.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    const video = document.getElementById('cameraVideo');
    if (myNav !== navToken || !video) { stream.getTracks().forEach(t => t.stop()); return; }
    stopCamera();
    AppState.mediaStream = stream;
    video.srcObject = stream;
    video.style.display = 'block';
    const ph = document.getElementById('cameraPlaceholder'); if (ph) ph.style.display = 'none';
    const badge = document.getElementById('selfieBadge'); if (badge) badge.style.display = 'inline-flex';
  } catch (e) {
    const ph = document.getElementById('cameraPlaceholder');
    if (ph) { ph.style.display = 'flex'; ph.innerHTML = cameraHelpHtml(e, 'selfieFile') + '<button class="btn btn-link btn-sm text-white-50" onclick="startCamera()">Coba nyalakan lagi</button>'; }
  }
}
function stopCamera() {
  if (AppState.mediaStream) { AppState.mediaStream.getTracks().forEach(t => t.stop()); AppState.mediaStream = null; }
}
function grabFrame() {
  const video = document.getElementById('cameraVideo');
  if (!video || !AppState.mediaStream || !video.videoWidth) return null;
  const canvas = document.getElementById('captureCanvas');
  canvas.width = 480; canvas.height = 360;
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}
function getGeo(silent) {
  return new Promise(resolve => {
    if (!navigator.geolocation) { if (!silent) showToast('GPS', 'Perangkat tidak mendukung GPS.', 'danger'); return resolve(null); }
    navigator.geolocation.getCurrentPosition(pos => {
      AppState.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
      const badge = document.getElementById('gpsBadge');
      if (badge) {
        badge.style.display = 'flex';
        badge.innerHTML = `<span>Lat: ${AppState.geo.lat.toFixed(5)}, Lng: ${AppState.geo.lng.toFixed(5)}</span><span>Akurasi: ${Math.round(AppState.geo.acc)}m</span>`;
      }
      resolve(AppState.geo);
    }, err => { if (!silent) showToast('GPS', 'Gagal mengambil lokasi: ' + err.message, 'danger'); resolve(null); },
    { enableHighAccuracy: true, timeout: 10000 });
  });
}
function requestGeoLocation() { return getGeo(false); }
async function submitAbsenMasuk() {
  const foto = grabFrame() || AppState.capturedPhoto;
  if (!foto) {
    const fileInput = document.getElementById('selfieFile');
    if (fileInput) { AppState.pendingAbsenMasuk = true; fileInput.click(); return; }
    return showToast('Kamera', 'Kamera belum siap. Izinkan akses kamera lalu coba lagi.', 'warning');
  }
  const geo = (await getGeo(true)) || AppState.geo;
  if (!geo) return showToast('GPS', 'Lokasi belum tersedia. Aktifkan GPS dan izinkan akses lokasi.', 'warning');
  AppState.capturedPhoto = foto;
  const res = await callServer('absenGuruMasuk', [AppState.token, foto, geo.lat, geo.lng]);
  if (res.success) { showToast('Berhasil', res.message, 'success'); loadStatusAbsenGuru(); }
  else showToast('Ditolak', res.message, 'danger');
}
async function submitAbsenPulang() {
  const geo = (await getGeo(true)) || AppState.geo;
  if (!geo) return showToast('GPS', 'Lokasi belum tersedia. Aktifkan GPS dan izinkan akses lokasi.', 'warning');
  const res = await callServer('absenGuruPulang', [AppState.token, geo.lat, geo.lng]);
  if (res.success) { showToast('Berhasil', res.message, 'success'); loadStatusAbsenGuru(); }
  else showToast('Gagal', res.message, 'danger');
}

// ============================================================
// ABSENSI MURID — SCAN QR / BARCODE GERBANG
// ============================================================
let qrScanner = null, lastScanCode = '', lastScanAt = 0, scanBusy = false;
const scanRecent = [];

function renderAbsenSiswa() {
  scanRecent.length = 0;
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="row g-3">
      <div class="col-lg-7">
        <div class="card-panel">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <h6 class="mb-0"><i class="bi bi-upc-scan"></i> Absen Siswa — Scan Barcode</h6>
            <span id="progresText" class="chip-status chip-hadir">Memuat...</span>
          </div>
          <div class="btn-group w-100 mb-2" role="group" aria-label="Jenis absen">
            <button type="button" class="btn btn-sm" id="modeMasukBtn" onclick="setScanMode('masuk')"><i class="bi bi-box-arrow-in-right"></i> Absen Masuk</button>
            <button type="button" class="btn btn-sm" id="modePulangBtn" onclick="setScanMode('pulang')"><i class="bi bi-box-arrow-left"></i> Absen Pulang</button>
          </div>
          <div class="small text-muted mb-2" id="scanModeInfo"></div>
          <div class="scan-progress-bar mb-3"><div class="scan-progress-fill" id="progresFill" style="width:0%"></div></div>
          <div class="row g-2 text-center mb-3">
            <div class="col-4"><div class="p-2 rounded" style="background:var(--status-hadir-bg);"><div class="fw-bold" id="statHadir" style="color:var(--status-hadir-text);">0</div><small>Hadir Tepat</small></div></div>
            <div class="col-4"><div class="p-2 rounded" style="background:var(--status-terlambat-bg);"><div class="fw-bold" id="statTerlambat" style="color:var(--status-terlambat-text);">0</div><small>Terlambat</small></div></div>
            <div class="col-4"><div class="p-2 rounded" style="background:var(--status-alpa-bg);"><div class="fw-bold" id="statBelum" style="color:var(--status-alpa-text);">0</div><small>Belum Tercatat</small></div></div>
          </div>
          <div class="row g-2 text-center mb-3">
            <div class="col-4"><div class="p-2 rounded" style="background:var(--status-izin-bg);"><div class="fw-bold" id="statSakit" style="color:var(--status-izin-text);">0</div><small>Sakit</small></div></div>
            <div class="col-4"><div class="p-2 rounded" style="background:var(--status-izin-bg);"><div class="fw-bold" id="statIzin" style="color:var(--status-izin-text);">0</div><small>Izin</small></div></div>
            <div class="col-4"><div class="p-2 rounded" style="background:var(--status-alpa-bg);"><div class="fw-bold" id="statAlpa" style="color:var(--status-alpa-text);">0</div><small>Alpa</small></div></div>
          </div>
          <div class="small text-secondary mb-3"><i class="bi bi-box-arrow-left"></i> Sudah absen pulang: <b id="statPulang">0</b> dari <b id="statMasuk">0</b> siswa yang masuk</div>
          <div id="scannerView" class="mb-2"></div>
          <div class="d-flex gap-2 mb-3 flex-wrap">
            <button class="btn btn-ghost btn-sm" onclick="startBarcodeScanner()"><i class="bi bi-camera"></i> Nyalakan Ulang Kamera</button>
            <button class="btn btn-ghost btn-sm" onclick="switchScannerCamera()"><i class="bi bi-arrow-repeat"></i> Ganti Kamera</button>
            <button class="btn btn-ghost btn-sm" onclick="document.getElementById('scanFile').click()"><i class="bi bi-image"></i> Scan dari Foto</button>
            <button class="btn btn-ghost btn-sm" onclick="bukaDiTabBaru()"><i class="bi bi-box-arrow-up-right"></i> Buka di Tab Baru</button>
            <input type="file" id="scanFile" accept="image/\x2a" capture="environment" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;" onchange="scanFromPhoto(this)">
            <div id="qrFileHolder" style="display:none;"></div>
          </div>
          <div class="scan-input-row">
            <input type="text" id="scanInput" class="form-control" placeholder="Atau ketik / scan dengan alat USB di sini..." onkeydown="if(event.key==='Enter'){processScan();}">
            <button class="btn btn-primary" onclick="processScan()"><i class="bi bi-check2"></i> Proses</button>
          </div>
        </div>
      </div>
      <div class="col-lg-5">
        <div class="scan-result-card mb-3" id="scanResultCard"></div>
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-clock-history"></i> Scan Terakhir</h6></div>
          <div id="scanRecentBox"><div class="text-muted small">Belum ada scan pada sesi ini.</div></div>
        </div>
      </div>
      ${manualPanelHtml()}
    </div>`;
  setScanMode(AppState.scanMode || 'masuk');
  loadProgresGerbang();
  loadManualData();
  startBarcodeScanner();
}
function setScanMode(mode) {
  AppState.scanMode = mode === 'pulang' ? 'pulang' : 'masuk';
  lastScanCode = '';
  const m = document.getElementById('modeMasukBtn'), p = document.getElementById('modePulangBtn');
  if (!m || !p) return;
  m.className = 'btn btn-sm ' + (AppState.scanMode === 'masuk' ? 'btn-primary' : 'btn-outline-primary');
  p.className = 'btn btn-sm ' + (AppState.scanMode === 'pulang' ? 'btn-primary' : 'btn-outline-primary');
  setText('scanModeInfo', AppState.scanMode === 'masuk'
    ? 'Mode ABSEN MASUK — setiap siswa hanya bisa absen masuk sekali per hari.'
    : 'Mode ABSEN PULANG — siswa harus sudah absen masuk, dan hanya bisa absen pulang sekali per hari.');
}

let scannerCamIdx = 0;
async function startBarcodeScanner() {
  const myNav = navToken;
  await stopBarcodeScanner();
  try {
    await pastikanVendorV55('scanner');
    if(myNav!==navToken||!document.getElementById('scannerView'))return;
    const cams = await Html5Qrcode.getCameras();
    if (myNav !== navToken || !document.getElementById('scannerView')) return;
    if (!cams || !cams.length) throw new Error('Kamera tidak ditemukan.');
    const back = cams.findIndex(c => /back|rear|belakang|environment/i.test(c.label));
    if (scannerCamIdx >= cams.length) scannerCamIdx = 0;
    const cameraId = (scannerCamIdx === 0 && back >= 0) ? cams[back].id : cams[scannerCamIdx].id;
    const F = Html5QrcodeSupportedFormats;
    qrScanner = new Html5Qrcode('scannerView', { formatsToSupport: [F.CODE_128, F.QR_CODE, F.CODE_39, F.EAN_13], verbose: false });
    await qrScanner.start(cameraId, { fps: 10, qrbox: (w) => ({ width: Math.max(180, Math.min(w - 20, 340)), height: 170 }) },
      text => onBarcodeDetected(text), () => {});
  } catch (e) {
    const view = document.getElementById('scannerView');
    if (view && myNav === navToken) view.innerHTML = cameraHelpHtml(e, 'scanFile');
  }
}
async function stopBarcodeScanner() {
  const sc = qrScanner; qrScanner = null;
  if (!sc) return;
  try { if (sc.isScanning) await sc.stop(); sc.clear(); } catch (e) { /* abaikan */ }
}
async function switchScannerCamera() { scannerCamIdx++; await startBarcodeScanner(); }

function beep(ok) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = ok ? 880 : 220; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (ok ? 0.12 : 0.3));
  } catch (e) { /* audio tidak wajib */ }
}
function onBarcodeDetected(text) {
  const now = Date.now();
  if (scanBusy || (text === lastScanCode && now - lastScanAt < 4000)) return;
  lastScanCode = text; lastScanAt = now;
  kirimScan(text);
}
async function processScan() {
  const input = document.getElementById('scanInput');
  const kode = input.value.trim();
  if (!kode) return;
  input.value = '';
  await kirimScan(kode);
  input.focus();
}
async function kirimScan(kode) {
  scanBusy = true;
  const myNav = navToken;
  const res = await callServer('scanAbsensiMurid', [AppState.token, kode, AppState.scanMode || 'masuk']);
  scanBusy = false;
  if (myNav !== navToken) return;
  const card = document.getElementById('scanResultCard');
  if (!card) return;
  const jam = nowHHmmWIB();
  if (res.success) {
    const d = res.data;
    beep(true);
    card.className = 'scan-result-card show';
    card.style.background = ''; card.style.borderColor = '';
    card.innerHTML = `<div class="d-flex justify-content-between align-items-start">
        <div><div class="small fw-semibold text-uppercase text-secondary">${d.mode === 'pulang' ? 'Absen Pulang' : 'Absen Masuk'}</div>
          <h5 class="mb-1">${esc(d.nama)}</h5><div class="small text-secondary">Kelas ${esc(d.kelas)} · ${esc(d.waktu)} WIB${d.mode === 'pulang' && d.jamMasuk ? ' (masuk ' + esc(d.jamMasuk) + ')' : ''}</div></div>
        ${statusChipHtml(d.status)}
      </div>${d.peringatan ? '<div class="small text-warning mt-2">' + esc(d.peringatan) + '</div>' : ''}`;
    scanRecent.unshift({ nama: d.nama, kelas: d.kelas, status: d.status, jam: d.waktu, ok: true });
    loadProgresGerbang();
    if (ManualState.data.length) loadManualData(true);
  } else {
    beep(false);
    card.className = 'scan-result-card show';
    card.style.background = 'var(--status-alpa-bg)'; card.style.borderColor = 'var(--status-alpa-border)';
    card.innerHTML = `<div class="text-danger fw-semibold"><i class="bi bi-x-circle"></i> ${esc(res.message)}</div>`;
    scanRecent.unshift({ nama: res.message, kelas: '', status: '', jam, ok: false });
  }
  if (scanRecent.length > 10) scanRecent.length = 10;
  const box = document.getElementById('scanRecentBox');
  if (box) box.innerHTML = scanRecent.map(r => `<div class="scan-recent-item"><div><div class="fw-semibold">${esc(r.nama)}</div><div class="text-muted" style="font-size:.75rem;">${esc(r.kelas)} ${esc(r.jam)}</div></div>${r.ok ? statusChipHtml(r.status) : '<i class="bi bi-x-circle text-danger"></i>'}</div>`).join('');
}
async function loadProgresGerbang() {
  const myNav = navToken;
  const res = await callServer('getProgresAbsensiMuridHariIni', [AppState.token]);
  if (myNav !== navToken) return;
  const pt = document.getElementById('progresText');
  if (!pt) return;
  if (!res.success) { pt.textContent = 'Gagal memuat'; showToast('Error', res.message, 'danger'); return; }
  const d = res.data;
  pt.textContent = `${d.sudahScan} / ${d.totalMurid} Murid`;
  document.getElementById('progresFill').style.width = d.totalMurid ? Math.round(d.sudahScan / d.totalMurid * 100) + '%' : '0%';
  document.getElementById('statHadir').textContent = d.hadir;
  document.getElementById('statTerlambat').textContent = d.terlambat;
  document.getElementById('statBelum').textContent = d.belumScan;
  const setStat = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v || 0; };
  setStat('statSakit', d.sakit); setStat('statIzin', d.izin); setStat('statAlpa', d.alpa);
  setStat('statPulang', d.pulang); setStat('statMasuk', (d.hadir || 0) + (d.terlambat || 0));
}

// ============================================================
// BARCODE SISWA — dibuat otomatis, siap cetak kartu
// ============================================================
let barcodeData = [];
async function renderBarcodeSiswa() {
  const myNav = navToken;
  const container = document.getElementById('app-container');
  let res = await callServer('getDataBarcodeSiswa', [AppState.token]);
  if (myNav !== navToken) return;
  if (!res.success) { container.innerHTML = emptyState(res.message); return; }
  if (res.data.some(m => !m.kode_qr)) {
    const gen = await callServer('generateBarcodeMassal', [AppState.token]);
    if (myNav !== navToken) return;
    if (gen.success) {
      if (gen.data && gen.data.dibuat) showToast('Barcode', gen.message, 'success');
      res = await callServer('getDataBarcodeSiswa', [AppState.token]);
      if (myNav !== navToken) return;
      if (!res.success) { container.innerHTML = emptyState(res.message); return; }
    } else showToast('Gagal', gen.message, 'danger');
  }
  try{await pastikanVendorV55('barcode');}catch(e){if(myNav===navToken)container.innerHTML=emptyState('Pustaka barcode gagal dimuat. Periksa koneksi dan buka kembali menu.');return;}
  if(myNav!==navToken)return;
  barcodeData = res.data || [];
  const kelasList = [...new Set(barcodeData.map(m => m.id_kelas).filter(Boolean))].sort();
  container.innerHTML = `
    <div class="card-panel">
      <div class="panel-header no-print d-flex flex-wrap gap-2 justify-content-between align-items-center">
        <h6 class="mb-0"><i class="bi bi-qr-code"></i> Barcode Siswa <span class="text-muted small" id="bcCount"></span></h6>
        <div class="d-flex gap-2 flex-wrap">
          <input type="text" class="form-control form-control-sm" style="width:180px" id="bcSearch" placeholder="Cari nama / NIS..." oninput="drawBarcodeGrid()">
          <select class="form-select form-select-sm" style="width:150px" id="bcKelas" onchange="drawBarcodeGrid()">
            <option value="">Semua kelas</option>${kelasList.map(k => `<option>${esc(k)}</option>`).join('')}
          </select>
          <button class="btn btn-primary btn-sm" onclick="window.print()"><i class="bi bi-printer"></i> Cetak Semua Hasil Filter</button>
        </div>
      </div>
      <div id="barcodeGrid" class="barcode-grid"></div><div id="barcodePager"></div>
    </div>`;
  drawBarcodeGrid();
}
function drawBarcodeGrid(printAll=false) {
  const grid = document.getElementById('barcodeGrid');
  if (!grid) return;
  const q = (document.getElementById('bcSearch').value || '').toLowerCase();
  const kelas = document.getElementById('bcKelas').value;
  const school = (document.getElementById('appTitleSidebar').textContent || 'SIMGURU');
  const list = barcodeData.filter(m => (!kelas || m.id_kelas === kelas) &&
    (!q || String(m.nama).toLowerCase().includes(q) || String(m.NIS).includes(q)));
  document.getElementById('bcCount').textContent = `(${list.length} siswa)`;
  const page=pageSliceV5831('barcode',list,JSON.stringify([kelas,q]),drawBarcodeGrid);
  pageMountV5831('barcodePager',page);
  if (!list.length) { grid.innerHTML = emptyState('Tidak ada siswa yang cocok.'); return; }
  grid.innerHTML = (printAll===true?list:page.rows).map(m => `
    <div class="bc-card">
      <div class="bc-school">${esc(school)}</div>
      <div class="bc-name">${esc(m.nama)}</div>
      <div class="bc-meta">Kelas ${esc(m.id_kelas)} · NIS ${esc(m.NIS)}</div>
      ${m.kode_qr ? `<svg class="bc" data-kode="${esc(m.kode_qr)}"></svg>` : '<div class="text-danger small">Belum ada barcode</div>'}
    </div>`).join('');
  grid.querySelectorAll('svg.bc').forEach(svg => {
    try { JsBarcode(svg, svg.dataset.kode, { format: 'CODE128', height: 50, width: 2, fontSize: 14, margin: 0, displayValue: true }); }
    catch (e) { svg.outerHTML = '<div class="text-danger small">Barcode gagal dibuat</div>'; }
  });
}

window.addEventListener('beforeprint',()=>{if(document.getElementById('barcodeGrid')) drawBarcodeGrid(true);});
window.addEventListener('afterprint',()=>{if(document.getElementById('barcodeGrid')) drawBarcodeGrid();});

// ============================================================
// JURNAL PEMBELAJARAN
// ============================================================
async function renderJurnal() {
  const container = document.getElementById('app-container'),token=AppState.token,nav=navToken;
  container.innerHTML=spinnerHtml();
  const res=await callServer('getMenuAktifV56',[token]);
  if(token!==AppState.token||nav!==navToken)return;
  if(!res.success){container.innerHTML=emptyState(res.message);return;}
  perbaruiMenuV56(res.data.menu);
  if(!AppState.menu.includes('jurnal')){
    container.innerHTML=emptyState('Jurnal Pembelajaran sedang tidak tersedia. Hubungi Admin.');
    return;
  }
  container.innerHTML = `
    <div class="card-panel">
      <div class="panel-header"><h6 class="mb-0"><i class="bi bi-journal-text"></i> Isi Jurnal Pembelajaran</h6></div>
      <form id="jurnalForm" onsubmit="handleSimpanJurnal(event)">
        <div class="form-grid mb-3">
          <div><label class="form-label">Mata Pelajaran</label><input class="form-control" name="nama_mapel" required></div>
          <div><label class="form-label">Kelas</label><input class="form-control" name="nama_kelas" required></div>
          <div><label class="form-label">Jumlah Hadir</label><input type="number" class="form-control" name="jml_hadir" min="0"></div>
          <div><label class="form-label">Jumlah Tidak Hadir</label><input type="number" class="form-control" name="jml_tidak_hadir" min="0"></div>
          <div class="field-full"><label class="form-label">Materi</label><input class="form-control" name="materi" required></div>
          <div class="field-full"><label class="form-label">Tujuan Pembelajaran</label><textarea class="form-control" name="tujuan_pembelajaran" rows="2"></textarea></div>
          <div class="field-full"><label class="form-label">Aktivitas</label><textarea class="form-control" name="aktivitas" rows="2"></textarea></div>
          <div class="field-full"><label class="form-label">Catatan / Refleksi</label><textarea class="form-control" name="catatan_refleksi" rows="2"></textarea></div>
        </div>
        <button type="submit" class="btn btn-primary"><i class="bi bi-save"></i> Simpan Jurnal</button>
      </form>
    </div>
  `;
}
async function handleSimpanJurnal(event) {
  event.preventDefault();
  const form = event.target;
  const obj = {};
  new FormData(form).forEach((v, k) => obj[k] = v);
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const token=AppState.token;
  const res = await callServer('simpanJurnal', [token, obj]);
  if(token!==AppState.token)return;
  btn.disabled = false; btn.innerHTML = '<i class="bi bi-save"></i> Simpan Jurnal';
  if (res.success) { showToast('Berhasil', res.message, 'success'); form.reset(); }
  else {
    showToast('Gagal',res.message,'danger');
    if(/Jurnal Pembelajaran sedang dinonaktifkan/i.test(res.message||'')){
      perbaruiMenuV56(AppState.menu.filter(k=>k!=='jurnal'));
      // Pertahankan isi form yang belum disimpan, tetapi jangan izinkan kirim ulang.
      btn.disabled=true;
    }
  }
}

// ============================================================
// DATA MASTER — CRUD GENERIK (aman: tanpa JSON mentah di onclick)
// ============================================================
const CrudRegistry = {};
const CrudCache = {};

function defineCrud(sheetName, cfg) { CrudRegistry[sheetName] = Object.assign({ sheetName }, cfg); }

defineCrud('Guru', {
  title: 'Data Guru & Staf', icon: 'bi-person-badge',
  columns: [
    { key: 'NIP', label: 'NIP' }, { key: 'nama', label: 'Nama' }, { key: 'mapel_utama', label: 'Mapel' },
    { key: 'no_hp', label: 'No. HP' }, { key: 'status_aktif', label: 'Status' }
  ],
  formFields: [
    { key: 'NIP', label: 'NIP' }, { key: 'NUPTK', label: 'NUPTK' }, { key: 'nama', label: 'Nama Lengkap', required: true },
    { key: 'jenis_kelamin', label: 'Jenis Kelamin', type: 'select', options: ['L', 'P'] },
    { key: 'no_hp', label: 'No. HP' }, { key: 'email', label: 'Email' }, { key: 'mapel_utama', label: 'Mapel Utama' },
    { key: 'status_kepegawaian', label: 'Status Kepegawaian', type: 'select', options: ['PNS', 'PPPK', 'Honorer'] },
    { key: 'status_aktif', label: 'Status', type: 'select', options: ['Aktif', 'Nonaktif'] }
  ]
});
defineCrud('Murid', {
  title: 'Data Murid', icon: 'bi-people',
  columns: [
    { key: 'NIS', label: 'NIS' }, { key: 'nama', label: 'Nama' }, { key: 'id_kelas', label: 'Kelas' },
    { key: 'email_ortu', label: 'Email Ortu' }, { key: 'status_keaktifan', label: 'Status' }
  ],
  formFields: [
    { key: 'NIS', label: 'NIS', required: true }, { key: 'NISN', label: 'NISN' }, { key: 'nama', label: 'Nama Lengkap', required: true },
    { key: 'jenis_kelamin', label: 'Jenis Kelamin', type: 'select', options: ['L', 'P'] },
    { key: 'id_kelas', label: 'Kelas (Rombel)', required: true }, { key: 'no_hp', label: 'No. HP Ortu/Wali' },
    { key: 'nama_ortu', label: 'Nama Orang Tua/Wali' }, { key: 'email_ortu', label: 'Email Orang Tua/Wali (untuk kirim laporan)' },
    { key: 'kode_qr', label: 'Kode Barcode (kosongkan = otomatis)' },
    { key: 'status_keaktifan', label: 'Status', type: 'select', options: ['Aktif', 'Nonaktif'] }
  ]
});
function namaGuruDariId(id) { const g = cariDi(window.__guruList, 'id_guru', id); return g ? g.nama : ''; }
defineCrud('Kelas', {
  title: 'Kelas / Rombel', icon: 'bi-door-open',
  columns: [
    { key: 'nama_rombel', label: 'Rombel' }, { key: 'tingkat', label: 'Tingkat' }, { key: 'ruang', label: 'Ruang' },
    { key: 'nama_wali_kelas', label: 'Wali Kelas', render: r => esc(r.nama_wali_kelas || namaGuruDariId(r.id_wali_kelas) || '-') }
  ],
  formFields: [
    { key: 'nama_rombel', label: 'Nama Rombel', required: true }, { key: 'tingkat', label: 'Tingkat' }, { key: 'ruang', label: 'Ruang' },
    { key: 'nama_wali_kelas', label: 'Wali Kelas', type: 'select', pilih: true, optionsFn: () => unikUrut((window.__guruList || []).map(g => g.nama)), kosongMsg: 'Belum ada data guru. Tambahkan di menu Data Guru.' }
  ]
});
defineCrud('Mapel', {
  title: 'Mata Pelajaran', icon: 'bi-book',
  columns: [{ key: 'nama_mapel', label: 'Mapel' }, { key: 'kelompok', label: 'Kelompok' }, { key: 'KKM_KKTP', label: 'KKM' }],
  formFields: [{ key: 'nama_mapel', label: 'Nama Mapel', required: true }, { key: 'kelompok', label: 'Kelompok' }, { key: 'KKM_KKTP', label: 'KKM/KKTP' }]
});
function unikUrut(arr) { return Array.from(new Set(arr.map(x => String(x || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })); }
function cariDi(list, key, nilai) { return (list || []).find(x => String(x[key]) === String(nilai)); }
const HARI_OPSI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

defineCrud('Jadwal', {
  title: 'Jadwal Pelajaran', icon: 'bi-calendar3',
  columns: [{ key: 'hari', label: 'Hari' }, { key: 'jam_ke', label: 'Jam Ke' }, { key: 'nama_mapel', label: 'Mapel' }, { key: 'nama_guru', label: 'Guru' }, { key: 'nama_kelas', label: 'Kelas' }, { key: 'ruang', label: 'Ruang' }],
  formFields: [
    { key: 'hari', label: 'Hari', type: 'select', options: HARI_OPSI, required: true },
    { key: 'jam_ke', label: 'Jam Ke-' }, { key: 'waktu_mulai', label: 'Waktu Mulai (HH:MM)' }, { key: 'waktu_selesai', label: 'Waktu Selesai (HH:MM)' },
    { key: 'nama_mapel', label: 'Mata Pelajaran', type: 'select', pilih: true, required: true, optionsFn: () => unikUrut((window.__mapelList || []).map(x => x.nama_mapel)), kosongMsg: 'Belum ada mata pelajaran. Tambahkan di menu Kelas & Mapel.' },
    { key: 'nama_guru', label: 'Guru Pengampu', type: 'select', pilih: true, required: true, optionsFn: () => unikUrut((window.__guruList || []).map(x => x.nama)), kosongMsg: 'Belum ada data guru. Tambahkan di menu Data Guru.' },
    { key: 'nama_kelas', label: 'Kelas', type: 'select', pilih: true, required: true, optionsFn: () => unikUrut((window.__kelasList || []).map(x => x.nama_rombel)), kosongMsg: 'Belum ada kelas. Tambahkan di menu Kelas & Mapel.' },
    { key: 'ruang', label: 'Ruang', type: 'select', pilih: true, optionsFn: () => unikUrut((window.__kelasList || []).map(x => x.ruang)), kosongMsg: 'Belum ada ruang. Isi kolom Ruang pada data Kelas.' }
  ],
  beforeSave(o) {
    const g = cariDi(window.__guruList, 'nama', o.nama_guru), k = cariDi(window.__kelasList, 'nama_rombel', o.nama_kelas), m = cariDi(window.__mapelList, 'nama_mapel', o.nama_mapel);
    o.id_guru = g ? g.id_guru : ''; o.id_kelas = k ? k.id_kelas : ''; o.id_mapel = m ? m.id_mapel : '';
  },
  onFieldChange(el, form) {
    if (el.name !== 'nama_kelas') return;
    const k = cariDi(window.__kelasList, 'nama_rombel', el.value), r = form.elements['ruang'];
    if (k && k.ruang && r && Array.from(r.options).some(o => o.value === String(k.ruang))) r.value = String(k.ruang);
  }
});

defineCrud('JadwalPiket', {
  title: 'Jadwal Guru Piket', icon: 'bi-shield-check',
  columns: [{ key: 'hari', label: 'Hari' }, { key: 'nama_guru', label: 'Guru Piket' }],
  formFields: [
    { key: 'hari', label: 'Hari', type: 'select', options: HARI_OPSI, required: true },
    { key: 'nama_guru', label: 'Guru Piket', type: 'select', pilih: true, required: true, optionsFn: () => unikUrut((window.__guruList || []).map(g => g.nama)), kosongMsg: 'Belum ada data guru. Tambahkan di menu Data Guru.' }
  ],
  beforeSave(o) { const g = cariDi(window.__guruList, 'nama', o.nama_guru); o.id_guru = g ? g.id_guru : ''; }
});

// ── Tahun Pelajaran & Semester ──
defineCrud('TahunAjaran', {
  title: 'Tahun Pelajaran & Semester', icon: 'bi-calendar-range',
  columns: [
    { key: 'tahun_ajaran', label: 'Tahun Pelajaran' }, { key: 'semester', label: 'Semester' },
    { key: 'tanggal_mulai', label: 'Mulai', fmt: v => fmtTgl(v) }, { key: 'tanggal_selesai', label: 'Selesai', fmt: v => fmtTgl(v) },
    { key: 'status_aktif', label: 'Status', render: r => r.status_aktif === 'Aktif'
      ? '<span class="chip-status chip-hadir"><span class="dot-lead"></span>Berjalan</span>' : '<span class="chip-status chip-netral">Tidak berjalan</span>' }
  ],
  formFields: [
    { key: 'tahun_ajaran', label: 'Tahun Pelajaran', required: true, placeholder: '2026/2027' },
    { key: 'semester', label: 'Semester', type: 'select', options: ['Ganjil', 'Genap'], required: true },
    { key: 'tanggal_mulai', label: 'Tanggal Mulai', type: 'date', required: true },
    { key: 'tanggal_selesai', label: 'Tanggal Selesai', type: 'date', required: true },
    { key: 'status_aktif', label: 'Status', type: 'select', options: ['Nonaktif', 'Aktif'] }
  ],
  rowActions: row => row.status_aktif === 'Aktif' ? '' :
    `<button class="btn btn-ghost btn-sm text-success" data-action="aktifkan" data-sheet="TahunAjaran" data-idx="${(CrudCache.TahunAjaran || []).indexOf(row)}" title="Jadikan semester berjalan"><i class="bi bi-check2-circle"></i> Jadikan berjalan</button>`,
  afterDraw(list) {
    const el = document.getElementById('taBanner');
    if (!el) return;
    const a = list.find(t => t.status_aktif === 'Aktif');
    el.innerHTML = a
      ? `<div class="alert alert-success py-2 mb-3"><i class="bi bi-check-circle-fill"></i> Semester berjalan: <b>${esc(a.tahun_ajaran)} — ${esc(a.semester)}</b> (${esc(fmtTgl(a.tanggal_mulai))} s.d. ${esc(fmtTgl(a.tanggal_selesai))})</div>`
      : '<div class="alert alert-warning py-2 mb-3"><i class="bi bi-exclamation-triangle-fill"></i> Belum ada semester berjalan. Klik <b>Jadikan berjalan</b> pada salah satu semester.</div>';
  }
});
function renderTahunAjaran() {
  document.getElementById('app-container').innerHTML = `<div id="taBanner"></div>
    <div class="text-secondary small mb-2">Setiap tahun pelajaran punya dua semester (Ganjil dan Genap). Tambahkan masing-masing sebagai satu baris, lalu pilih semester yang sedang berjalan.</div>
    <div id="crudPanel-TahunAjaran"></div>`;
  renderGenericCrud('TahunAjaran', 'crudPanel-TahunAjaran');
}
async function aktifkanSemester(rec) {
  const list = CrudCache.TahunAjaran || [];
  const sebelum = list.map(t => t.status_aktif);
  list.forEach(t => { t.status_aktif = t.id_ta === rec.id_ta ? 'Aktif' : 'Nonaktif'; });
  drawCrudRows('TahunAjaran');
  const res = await callServer('aktifkanTahunAjaran', [AppState.token, rec.id_ta]);
  if (res.success) return showToast('Berhasil', res.message, 'success');
  list.forEach((t, i) => { t.status_aktif = sebelum[i]; });
  drawCrudRows('TahunAjaran');
  showToast('Gagal', res.message, 'danger');
}

function renderCrudGuru() { renderGenericCrud('Guru'); }
function renderCrudMurid() { renderGenericCrud('Murid'); }
async function renderKelasMapel() {
  const myNav = navToken;
  const container = document.getElementById('app-container');
  const g = await callServer('getDataMasterV55', [AppState.token, 'kelasMapel']);
  if (myNav !== navToken) return;
  if(!g.success){container.innerHTML=emptyState(g.message);return;}
  window.__guruList = g.data.guru.filter(x => x.nama && x.status_aktif !== 'Nonaktif');
  container.innerHTML = `<div class="row g-3">
    <div class="col-lg-7"><div id="crudPanel-Kelas"></div></div>
    <div class="col-lg-5"><div id="crudPanel-Mapel"></div></div>
  </div>`;
  renderGenericCrud('Kelas', 'crudPanel-Kelas',g.data.kelas);
  renderGenericCrud('Mapel', 'crudPanel-Mapel',g.data.mapel);
}

function crudReadOnlyV54(sheetName) {
  return ['Kelas','Mapel'].includes(sheetName) && !punyaPeran(['ADM','KS','WKS']);
}
function crudBolehHapusV55(sheetName) {
  return !['Jadwal','JadwalPiket'].includes(sheetName)||punyaPeran(['ADM','KS','WKS']);
}
function renderGenericCrud(sheetName, targetId, rows) {
  targetId = targetId || 'app-container';
  const cfg = CrudRegistry[sheetName];
  const container = document.getElementById(targetId);
  const panelId = 'crudTablePanel-' + sheetName;
  const readOnly = crudReadOnlyV54(sheetName);
  container.innerHTML = `
    <div class="card-panel" id="${panelId}">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 panel-header">
        <h6 class="mb-0"><i class="bi ${cfg.icon}"></i> ${esc(cfg.title)}</h6>
        ${crudToolbarHtml(sheetName)}
      </div>
      <div class="mb-2"><input type="text" class="form-control form-control-sm crud-search" style="max-width:260px;" placeholder="Cari..." data-sheet="${sheetName}" oninput="filterCrudTable(this)"></div>
      <div class="table-wrap"><table class="data-table" id="crudTable-${sheetName}">
        <thead><tr>${cfg.columns.map(c => `<th>${esc(c.label)}</th>`).join('')}${readOnly ? '' : '<th>Aksi</th>'}</tr></thead>
        <tbody><tr><td colspan="${cfg.columns.length + (readOnly ? 0 : 1)}"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div></div></td></tr></tbody>
      </table></div><div id="pagerCrud-${sheetName}"></div>
    </div>
  `;
  if(Array.isArray(rows)){CrudCache[sheetName]=rows;drawCrudRows(sheetName);}
  else {
    if(['Guru','Murid'].includes(sheetName)){
      CrudRemoteV5832.set(sheetName,{nav:navToken,token:AppState.token,mode:'remote',q:'',page:1,pages:1,total:0,request:0,timer:null,busy:false,mutating:false});
      CrudCache[sheetName]=[];
    }
    loadCrudData(sheetName);
  }
}

async function loadCrudData(sheetName) {
  const remote=remoteCrudV5832(sheetName);
  if(remote&&remote.mode==='remote')return loadCrudPageV5832(sheetName,remote.page);
  const myToken = navToken;
  const res = await callServer('getAllData', [AppState.token, sheetName]);
  if (myToken !== navToken) return;
  const tbody = document.querySelector(`#crudTable-${sheetName} tbody`);
  if (!tbody) return;
  safeRun('app-container', () => {
    if (!res.success) { tbody.innerHTML = `<tr><td colspan="99">${emptyState(res.message)}</td></tr>`; const pager=document.getElementById('pagerCrud-'+sheetName);if(pager)pager.innerHTML=''; return; }
    CrudCache[sheetName] = res.data || [];
    drawCrudRows(sheetName);
  });
}

function drawCrudRows(sheetName) {
  const cfg = CrudRegistry[sheetName];
  const tbody = document.querySelector(`#crudTable-${sheetName} tbody`);
  if (!tbody) return;
  const list = CrudCache[sheetName] || [];
  const readOnly = crudReadOnlyV54(sheetName);
  const panel = tbody.closest('.card-panel');
  const inp = panel && panel.querySelector('.crud-search');
  const q = inp ? inp.value.trim().toLowerCase() : '';
  const remote=remoteCrudV5832(sheetName);
  if(remote&&remote.mode==='remote'&&remote.busy)return;
  const serverPaged=remote&&remote.mode==='remote';
  const matches = list.map((row,i)=>({row,i})).filter(x=>serverPaged || !q || Object.values(x.row).join(' ').toLowerCase().includes(q));
  let page;
  if(serverPaged){
    const key='crud-'+sheetName;
    page={key,page:remote.page,pages:remote.pages,total:remote.total,offset:(remote.page-1)*50,rows:matches};
    PageStateV5831.set(key,{page:page.page,pages:page.pages,nav:navToken,signature:remote.q,redraw:()=>{
      const st=PageStateV5831.get(key);if(st)loadCrudPageV5832(sheetName,st.page);
    }});
  }else page=pageSliceV5831('crud-'+sheetName,matches,q,()=>drawCrudRows(sheetName));
  if (!matches.length) tbody.innerHTML = `<tr><td colspan="99">${emptyState(q ? 'Tidak ada hasil pencarian.' : readOnly ? 'Belum ada data.' : 'Belum ada data. Klik "Tambah" untuk menambahkan.')}</td></tr>`;
  else tbody.innerHTML = page.rows.map(({row,i}) => `
      <tr>
        ${cfg.columns.map(c => `<td>${c.render ? c.render(row) : esc(c.fmt ? c.fmt(row[c.key]) : row[c.key])}</td>`).join('')}
        ${readOnly ? '' : `<td class="text-nowrap">
          ${cfg.rowActions ? cfg.rowActions(row, i) : ''}
          <button class="btn btn-ghost btn-sm" data-action="edit" data-sheet="${sheetName}" data-idx="${i}" title="Ubah"><i class="bi bi-pencil"></i></button>
          ${crudBolehHapusV55(sheetName)?`<button class="btn btn-ghost btn-sm text-danger" data-action="delete" data-sheet="${sheetName}" data-idx="${i}" title="Hapus"><i class="bi bi-trash"></i></button>`:''}
        </td>`}
      </tr>`).join('');
  pageMountV5831('pagerCrud-'+sheetName,page);
  if (cfg.afterDraw) cfg.afterDraw(list);
}

document.addEventListener('click', event => {
  const btn = event.target.closest('[data-action][data-sheet]');
  if (!btn) return;
  const sheetName = btn.dataset.sheet;
  if (crudReadOnlyV54(sheetName)) return;
  const idx = Number(btn.dataset.idx);
  const record = (CrudCache[sheetName] || [])[idx];
  if (!record) return;
  if (btn.dataset.action === 'edit') openCrudForm(sheetName, record);
  else if (btn.dataset.action === 'delete') confirmDeleteCrud(sheetName, record);
  else if (btn.dataset.action === 'aktifkan') aktifkanSemester(record);
});

let currentCrudSheet = null, currentCrudRecord = null;
function openCrudForm(sheetName, record) {
  const cfg = CrudRegistry[sheetName];
  currentCrudSheet = sheetName; currentCrudRecord = record || null;

  let modalEl = document.getElementById('crudFormModal');
  if (!modalEl) {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="crudFormModal"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title" id="crudFormTitle">Form</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><form id="crudForm" class="form-grid"></form></div>
        <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary" onclick="submitCrudForm()">Simpan</button></div>
      </div></div></div>`);
    modalEl = document.getElementById('crudFormModal');
  }
  document.getElementById('crudFormTitle').textContent = record ? 'Ubah Data' : 'Tambah Data';
  const form = document.getElementById('crudForm');
  form.innerHTML = cfg.formFields.map(f => {
    const val = record ? esc(record[f.key]) : '';
    if (f.type === 'select') {
      const opts = optsOf(f, record);
      const kosong = f.pilih ? `<option value="">— Pilih ${esc(f.label)} —</option>` : '';
      const bantu = (f.pilih && !opts.length) ? `<div class="form-text text-danger">${esc(f.kosongMsg || 'Belum ada data pilihan.')}</div>` : '';
      return `<div><label class="form-label">${esc(f.label)}</label><select class="form-control" name="${f.key}" ${f.required ? 'required' : ''}>${kosong}${opts.map(o => `<option value="${esc(o)}" ${record && record[f.key] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${bantu}</div>`;
    }
    const tipe = f.type === 'date' ? 'date' : 'text';
    return `<div><label class="form-label">${esc(f.label)}</label><input type="${tipe}" class="form-control" name="${f.key}" value="${val}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.required ? 'required' : ''}></div>`;
  }).join('');
  form.onchange = cfg.onFieldChange ? (e => cfg.onFieldChange(e.target, form)) : null;
  new bootstrap.Modal(modalEl).show();
}
async function submitCrudForm() {
  const form = document.getElementById('crudForm');
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const obj = currentCrudRecord ? Object.assign({}, currentCrudRecord) : {};
  new FormData(form).forEach((v, k) => obj[k] = v);
  if (CrudRegistry[currentCrudSheet].beforeSave) CrudRegistry[currentCrudSheet].beforeSave(obj);
  const action = currentCrudRecord ? 'updateRecord' : 'addRecord';
  const saveBtn = document.querySelector('#crudFormModal .btn-primary');
  const originalLabel = saveBtn.innerHTML;
  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const res = await callServer(action, [AppState.token, currentCrudSheet, obj]);
  saveBtn.disabled = false; saveBtn.innerHTML = originalLabel;
  if (res.success) {
    showToast('Berhasil', res.message, 'success');
    bootstrap.Modal.getInstance(document.getElementById('crudFormModal')).hide();
    loadCrudData(currentCrudSheet);
    if (currentCrudSheet === 'JenisPelanggaran' && typeof loadPelanggaranData === 'function') loadPelanggaranData(true);
    if (currentCrudSheet === 'JenisPrestasi' && typeof loadPrestasiData === 'function') loadPrestasiData(true);
  } else showToast('Gagal', res.message, 'danger');
}
function confirmDeleteCrud(sheetName, record) {
  if(!crudBolehHapusV55(sheetName))return;
  const idKey = Object.keys(record)[0];
  const id = record[idKey];
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = 'Data yang dihapus tidak dapat dikembalikan. Lanjutkan?';
  document.getElementById('confirmDeleteBtn').onclick = () => { modal.hide(); hapusRecordInstan(sheetName, idKey, id); };
  modal.show();
}
/** Panggil fungsi hapus di server; coba ulang sekali bila kunci sibuk / waktu habis. "Sudah tidak ada" dianggap berhasil. */
async function serverHapus(fnName, args) {
  let res = await callServer(fnName, args, 45000);
  if (!res.success && /lock|kunci|waktu permintaan|habis/i.test(res.message || '')) {
    await new Promise(r => setTimeout(r, 1500));
    res = await callServer(fnName, args, 45000);
  }
  if (!res.success && /^(Data|Catatan [a-z]+|Pengguna) tidak ditemukan/i.test(res.message || '')) return { success: true, data: null, message: 'Data sudah terhapus.' };
  return res;
}
/** Baris langsung hilang saat Hapus ditekan; lalu server menghapus data di sheet, dan tampilan disinkronkan ulang. Bila gagal, baris dikembalikan. */
async function hapusRecordInstan(sheetName, idKey, id) {
  const remote=remoteCrudV5832(sheetName);
  if(remote&&remote.mode==='remote'){
    if(remote.mutating||remote.busy||!String(id||'').trim())return;
    remote.mutating=true;remote.request++;
    PageStateV5831.delete('crud-'+sheetName);crudLoadingV5832(sheetName);
    const res=await serverHapus('deleteRecord',[remote.token,sheetName,id]);
    if(remoteCrudV5832(sheetName)!==remote)return;
    remote.mutating=false;
    showToast(res.success?'Berhasil':'Gagal menghapus',res.message,res.success?'success':'danger');
    await loadCrudPageV5832(sheetName,remote.page);
    return;
  }
  const daftar = CrudCache[sheetName] || [];
  const pos = daftar.findIndex(r => String(r[idKey]) === String(id));
  if (pos === -1) return;
  if (!String(id || '').trim()) { showToast('Peringatan', 'Data ini belum punya ID. Memuat ulang agar ID dibuat otomatis, lalu coba hapus lagi.', 'warning'); loadCrudData(sheetName); return; }
  const dihapus = daftar.splice(pos, 1)[0];
  drawCrudRows(sheetName);
  const res = await serverHapus('deleteRecord', [AppState.token, sheetName, id]);
  if (!res.success) {
    showToast('Gagal menghapus', res.message, 'danger');
    if (CrudCache[sheetName] === daftar) { daftar.splice(Math.min(pos, daftar.length), 0, dihapus); drawCrudRows(sheetName); }
    else loadCrudData(sheetName);
    return;
  }
  showToast('Berhasil', res.message, 'success');
  await loadCrudData(sheetName);
  if ((CrudCache[sheetName] || []).some(r => String(r[idKey]) === String(id))) {
    showToast('Peringatan', 'Data masih terbaca di server. Muat ulang halaman lalu coba hapus lagi.', 'danger');
  }
}
function filterCrudTable(inputEl) {
  if(!inputEl||!CrudRegistry[inputEl.dataset.sheet])return;
  const sheetName=inputEl.dataset.sheet,remote=remoteCrudV5832(sheetName);
  if(!remote||remote.mode==='legacy'){drawCrudRows(sheetName);return;}
  if(remote.timer)clearTimeout(remote.timer);
  remote.request++;remote.page=1;remote.busy=true;
  PageStateV5831.delete('crud-'+sheetName);
  crudLoadingV5832(sheetName);
  // One query after the user pauses typing, no request for every keystroke.
  remote.timer=setTimeout(()=>{remote.timer=null;if(remoteCrudV5832(sheetName)===remote&&!remote.mutating)loadCrudPageV5832(sheetName,1);},350);
}

// ============================================================
// PENGATURAN SEKOLAH (+ LOGO)
// ============================================================
let logoPending = null;
function logoPreviewInner(src) {
  return src ? `<img src="${esc(src)}" alt="Logo sekolah">` : '<i class="bi bi-mortarboard-fill"></i>';
}
async function renderPengaturan() {
  const container = document.getElementById('app-container');
  container.innerHTML = `<div class="card-panel">${spinnerHtml()}</div>`;
  const myToken = navToken;
  const res = await callServer('getAllPengaturan', [AppState.token]);
  if (myToken !== navToken) return;
  logoPending = null;
  const isAdmin = punyaPeran(['ADM']);
  safeRun('app-container', () => {
    if (!res.success) { container.innerHTML = emptyState(res.message); return; }
    const c = res.data;
    container.innerHTML = `
      <div class="card-panel mb-3">
        <div class="panel-header"><h6 class="mb-0"><i class="bi bi-image"></i> Logo Sekolah</h6></div>
        <div class="d-flex flex-wrap align-items-center gap-3">
          <div class="logo-preview" id="logoPreview">${logoPreviewInner(AppState.logoSrc)}</div>
          <div class="flex-grow-1" style="min-width:220px;">
            <div class="small text-secondary mb-2">Logo tampil di halaman login, menu samping, dan kop laporan PDF. Gunakan PNG/JPG, sebaiknya persegi dengan latar transparan. Gambar otomatis diperkecil ke 256 px.</div>
            ${isAdmin ? `
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('logoFile').click()"><i class="bi bi-folder2-open"></i> Pilih Gambar</button>
              <button type="button" class="btn btn-primary btn-sm" id="logoSimpanBtn" onclick="simpanLogo()" disabled><i class="bi bi-upload"></i> Unggah Logo</button>
              <button type="button" class="btn btn-ghost btn-sm text-danger" id="logoHapusBtn" onclick="hapusLogo()" ${AppState.logoSrc ? '' : 'disabled'}><i class="bi bi-trash"></i> Hapus Logo</button>
            </div>
            <input type="file" id="logoFile" accept="image/png,image/jpeg,image/webp" hidden onchange="pilihLogo(this)">
            <div class="small text-muted mt-1" id="logoInfo"></div>` : '<div class="small text-muted">Hanya Admin yang dapat mengubah logo.</div>'}
          </div>
        </div>
      </div>
      <div class="card-panel">
        <div class="panel-header"><h6 class="mb-0"><i class="bi bi-gear"></i> Pengaturan Sekolah</h6></div>
        <form id="pengaturanForm" onsubmit="handleSimpanPengaturan(event)">
          <div class="form-grid mb-3">
            <div><label class="form-label">Nama Sekolah</label><input class="form-control" name="nama_sekolah" value="${esc(c.nama_sekolah)}"></div>
            <div><label class="form-label">Alamat Sekolah</label><input class="form-control" name="alamat_sekolah" value="${esc(c.alamat_sekolah)}"></div>
            <div><label class="form-label">Warna Primer</label><input type="color" class="form-control form-control-color" name="warna_primer" value="${esc(c.warna_primer || '#1E5EFF')}"></div>
            <div><label class="form-label">Warna Sekunder</label><input type="color" class="form-control form-control-color" name="warna_sekunder" value="${esc(c.warna_sekunder || '#10B981')}"></div>
            <div><label class="form-label">Latitude Sekolah</label><input class="form-control" name="lat_sekolah" value="${esc(c.lat_sekolah)}"></div>
            <div><label class="form-label">Longitude Sekolah</label><input class="form-control" name="lng_sekolah" value="${esc(c.lng_sekolah)}"></div>
            <div><label class="form-label">Pengaturan Hari Kerja</label><select class="form-select" name="hari_kerja"><option value="senin_jumat" ${String(c.hari_kerja || 'senin_jumat') === 'senin_jumat' ? 'selected' : ''}>Senin sampai Jumat</option><option value="senin_sabtu" ${String(c.hari_kerja || 'senin_jumat') === 'senin_sabtu' ? 'selected' : ''}>Senin sampai Sabtu</option></select><div class="form-text">Digunakan untuk menghitung hari efektif sekolah.</div></div>
            <div><label class="form-label">Radius Absensi (meter)</label><input type="number" class="form-control" name="radius_absensi_meter" value="${esc(c.radius_absensi_meter)}"></div>
            <div><label class="form-label">Jam Masuk Guru</label><input class="form-control" name="jam_masuk_guru" value="${esc(c.jam_masuk_guru)}" placeholder="HH:MM"></div>
            <div><label class="form-label">Jam Pulang Guru</label><input class="form-control" name="jam_pulang_guru" value="${esc(c.jam_pulang_guru)}" placeholder="HH:MM"></div>
            <div><label class="form-label">Batas Alpa Guru</label><input class="form-control" name="batas_alpa_guru" value="${esc(c.batas_alpa_guru)}" placeholder="HH:MM"></div>
            <div><label class="form-label">Batas Masuk Murid</label><input class="form-control" name="batas_masuk_murid" value="${esc(c.batas_masuk_murid)}" placeholder="HH:MM"></div>
            <div><label class="form-label">Batas Alpa Murid</label><input class="form-control" name="batas_alpa_murid" value="${esc(c.batas_alpa_murid)}" placeholder="HH:MM"></div>
          </div>
          ${isAdmin?`<div class="border rounded-3 p-3 mb-3">
            <h6 class="mb-2"><i class="bi bi-sliders me-1"></i> Pengaturan Menu</h6>
            <div class="form-check">
              <input class="form-check-input" type="checkbox" id="jurnalAktifV56" name="jurnal_pembelajaran_aktif" value="TRUE" ${String(c.jurnal_pembelajaran_aktif??'TRUE').trim().toUpperCase()!=='FALSE'?'checked':''} aria-describedby="jurnalAktifBantuV56">
              <label class="form-check-label fw-semibold" for="jurnalAktifV56">Aktifkan Jurnal Pembelajaran</label>
            </div>
            <div class="form-text ms-4" id="jurnalAktifBantuV56">Centang untuk menampilkan dan mengizinkan pengisian jurnal pada akun yang berhak. Hilangkan centang untuk menonaktifkan. Data jurnal lama tidak dihapus.</div>
          </div>`:''}
          <button type="submit" class="btn btn-primary"><i class="bi bi-save"></i> Simpan Pengaturan</button>
        </form>
      </div>
      <div class="card-panel mt-3">
        <div class="panel-header"><h6 class="mb-0"><i class="bi bi-calendar2-x"></i> Pengaturan Hari Libur Tahunan</h6></div>
        ${isAdmin ? `<div class="row g-2 align-items-end mb-3">
          <div class="col-md-3"><label class="form-label">Dari Tanggal</label><input type="date" class="form-control" id="hariLiburMulai"></div>
          <div class="col-md-3"><label class="form-label">Sampai Tanggal</label><input type="date" class="form-control" id="hariLiburSelesai"></div>
          <div class="col-md-4"><label class="form-label">Nama / Keterangan</label><input class="form-control" id="hariLiburNama" placeholder="Contoh: Libur Semester / Idulfitri"></div>
          <div class="col-md-2"><button class="btn btn-primary w-100" onclick="tambahHariLiburUI()"><i class="bi bi-plus-lg"></i> Tambah</button></div>
        </div>` : '<div class="small text-muted mb-2">Hanya Admin yang dapat mengatur hari libur.</div>'}
        <div class="small text-secondary mb-2">Tanggal dalam rentang libur tidak dihitung sebagai hari efektif dan pemindaian absensi siswa akan ditolak. Hari efektif mengikuti pilihan Senin–Jumat atau Senin–Sabtu di atas.</div>
        <div id="hariLiburList">${renderHariLiburList(c.hari_libur_list || [], isAdmin)}</div>
      </div>`;
  });
}
function renderHariLiburList(list, isAdmin) {
  if (!list || !list.length) return '<div class="text-muted small">Belum ada rentang hari libur yang diatur.</div>';
  const sorted=list.slice().sort((a,b)=>(a.tanggal_mulai||a.tanggal).localeCompare(b.tanggal_mulai||b.tanggal));
  const page=pageSliceV5831('hari-libur',sorted,'',()=>{const el=document.getElementById('hariLiburList');if(el)el.innerHTML=renderHariLiburList(list,isAdmin);});
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Rentang Tanggal</th><th>Keterangan</th>${isAdmin?'<th>Aksi</th>':''}</tr></thead><tbody>${page.rows.map(x=>{const a=x.tanggal_mulai||x.tanggal,b=x.tanggal_selesai||x.tanggal||a;return `<tr><td>${esc(a)} s.d. ${esc(b)}</td><td>${esc(x.nama||'Hari Libur')}</td>${isAdmin?`<td><button class="btn btn-ghost btn-sm text-danger" onclick="hapusHariLiburUI('${esc(a)}','${esc(b)}')"><i class="bi bi-trash"></i> Hapus</button></td>`:''}</tr>`}).join('')}</tbody></table></div>`+pageNavV5831(page);
}
async function tambahHariLiburUI() {
  const tanggal_mulai=document.getElementById('hariLiburMulai')?.value, tanggal_selesai=document.getElementById('hariLiburSelesai')?.value, nama=document.getElementById('hariLiburNama')?.value||'Hari Libur';
  if(!tanggal_mulai || !tanggal_selesai) return showToast('Peringatan','Pilih tanggal mulai dan tanggal selesai hari libur.','warning');
  if(tanggal_mulai > tanggal_selesai) return showToast('Peringatan','Tanggal mulai tidak boleh melewati tanggal selesai.','warning');
  const res=await callServer('simpanHariLibur',[AppState.token,{tanggal_mulai,tanggal_selesai,nama}]);
  if(!res.success) return showToast('Gagal',res.message,'danger');
  document.getElementById('hariLiburMulai').value=''; document.getElementById('hariLiburSelesai').value=''; document.getElementById('hariLiburNama').value='';
  document.getElementById('hariLiburList').innerHTML=renderHariLiburList(res.data,true);
  showToast('Berhasil',res.message,'success');
}
async function hapusHariLiburUI(mulai, selesai) {
  if(!confirm('Hapus rentang hari libur '+mulai+' s.d. '+selesai+'?')) return;
  const res=await callServer('hapusHariLibur',[AppState.token,mulai,selesai]);
  if(!res.success) return showToast('Gagal',res.message,'danger');
  document.getElementById('hariLiburList').innerHTML=renderHariLiburList(res.data,true);
  showToast('Berhasil',res.message,'success');
}
async function handleSimpanPengaturan(event) {
  event.preventDefault();
  const obj = {};
  new FormData(event.target).forEach((v, k) => obj[k] = v);
  const jurnal=event.target.querySelector('#jurnalAktifV56');
  if(jurnal&&punyaPeran(['ADM']))obj.jurnal_pembelajaran_aktif=jurnal.checked?'TRUE':'FALSE';
  const btn = event.target.querySelector('[type="submit"]');
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const token=AppState.token;
  const res = await callServer('simpanPengaturan', [token, obj]);
  if(token!==AppState.token)return;
  btn.disabled = false; btn.innerHTML = '<i class="bi bi-save"></i> Simpan Pengaturan';
  if (res.success) {
    showToast('Berhasil', res.message, 'success');
    if(res.data)perbaruiMenuV56(res.data.menu);
    document.documentElement.style.setProperty('--primary', obj.warna_primer);
    setText('appTitleSidebar', obj.nama_sekolah || 'SIMGURU');
    setText('loginSchoolName', obj.nama_sekolah || 'SIMGURU');
  }
  else showToast('Gagal', res.message, 'danger');
}
async function pilihLogo(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return showToast('Logo', 'Gunakan file PNG atau JPG.', 'warning');
  try {
    let data = await kecilkanGambar(file, 256, 'image/png', undefined, false);
    let mime = 'image/png';
    if (data.length > 90000) { data = await kecilkanGambar(file, 256, 'image/jpeg', 0.85, true); mime = 'image/jpeg'; }
    if (data.length > 90000) { data = await kecilkanGambar(file, 180, 'image/jpeg', 0.8, true); mime = 'image/jpeg'; }
    logoPending = { base64: data, mimeType: mime, name: file.name };
    document.getElementById('logoPreview').innerHTML = logoPreviewInner(data);
    document.getElementById('logoSimpanBtn').disabled = false;
    setText('logoInfo', 'Pratinjau: ' + file.name + ' — klik "Unggah Logo" untuk menyimpan.');
  } catch (e) { showToast('Logo', e.message, 'danger'); }
}
async function simpanLogo() {
  if (!logoPending) return showToast('Logo', 'Pilih gambar terlebih dahulu.', 'warning');
  const btn = document.getElementById('logoSimpanBtn');
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Mengunggah...';
  const res = await callServer('uploadLogoSekolah', [AppState.token, logoPending], 60000);
  btn.innerHTML = '<i class="bi bi-upload"></i> Unggah Logo';
  if (!res.success) { btn.disabled = false; return showToast('Gagal', res.message, 'danger'); }
  const src = (res.data && res.data.logo_src) || logoPending.base64;
  logoPending = null;
  terapkanLogo(src);
  simpanLogoLokal(src);
  const hapusBtn = document.getElementById('logoHapusBtn'); if (hapusBtn) hapusBtn.disabled = false;
  setText('logoInfo', '');
  showToast('Berhasil', res.message, 'success');
}
function hapusLogo() {
  const modal = new bootstrap.Modal(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = 'Hapus logo sekolah? Aplikasi akan kembali memakai ikon bawaan.';
  document.getElementById('confirmDeleteBtn').onclick = async () => {
    modal.hide();
    const res = await callServer('hapusLogoSekolah', [AppState.token]);
    if (!res.success) return showToast('Gagal', res.message, 'danger');
    terapkanLogo(''); simpanLogoLokal('');
    const pv = document.getElementById('logoPreview'); if (pv) pv.innerHTML = logoPreviewInner('');
    const hapusBtn = document.getElementById('logoHapusBtn'); if (hapusBtn) hapusBtn.disabled = true;
    showToast('Berhasil', res.message, 'success');
  };
  modal.show();
}

// ============================================================
// MANAJEMEN PENGGUNA
// ============================================================
const USER_PERAN = [['ADM', 'Admin'], ['KS', 'Kepala Sekolah'], ['WKS', 'Wakil Kepala Sekolah'], ['GR', 'Guru'], ['WK', 'Wali Kelas'], ['BK', 'Guru BK'], ['PKT', 'Petugas Piket'], ['MRD', 'Murid']];
const UserState = { guru: [], murid: [], edit: null };
function slugUser(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').substring(0, 30) || 'guru'; }
function userGuruOptions(selectedId, kosongLabel) {
  const pakai = {};
  (CrudCache['Pengguna'] || []).forEach(u => { if (u.id_referensi) pakai[String(u.id_referensi)] = true; });
  return `<option value="">${esc(kosongLabel)}</option>` + UserState.guru.map(g => {
    const sama = String(g.id_guru) === String(selectedId);
    return `<option value="${esc(g.id_guru)}" ${sama ? 'selected' : ''}>${esc(g.nama)}${g.NIP ? ' — ' + esc(g.NIP) : ''}${(pakai[String(g.id_guru)] && !sama) ? ' (sudah punya akun)' : ''}</option>`;
  }).join('');
}

function renderManajemenUser() {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="card-panel">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 panel-header">
        <h6 class="mb-0"><i class="bi bi-shield-lock"></i> Manajemen Pengguna</h6>
        <div class="d-flex flex-wrap gap-2">
          <button class="btn btn-ghost btn-sm" id="btnSinkronGuru" onclick="sinkronAkunGuruUI(false)" title="Sinkron akun guru"><i class="bi bi-arrow-repeat"></i> Sinkron Data Guru</button>
          <button class="btn btn-ghost btn-sm" id="btnSinkronMurid" onclick="sinkronAkunMuridUI()"><i class="bi bi-people"></i> Sinkron Data Siswa</button>
          <button class="btn btn-primary btn-sm" onclick="openTambahUserForm()"><i class="bi bi-plus-lg"></i> Tambah Pengguna</button>
        </div>
      </div>
      <div class="small text-muted mb-2"><i class="bi bi-info-circle"></i> Akun guru dan siswa dapat disinkronkan dari data master. Username siswa menggunakan NIS; password awal akun baru <b>sekolah123</b>.</div>
      <div class="mb-3"><label class="form-label" for="searchAkunUser">Cari akun pengguna</label><input class="form-control" id="searchAkunUser" placeholder="Cari username, nama, peran, atau status..." oninput="filterAkunUser(this.value)"></div>
      <div class="table-wrap"><table class="data-table" id="tableUser">
        <thead><tr><th>Username</th><th>Nama</th><th>Peran</th><th>Tertaut ke Guru</th><th>Status</th><th>Password</th><th>Aksi</th></tr></thead>
        <tbody><tr><td colspan="7"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div></div></td></tr></tbody>
      </table></div><div id="pagerUser"></div>
    </div>
    <div class="modal fade" id="userFormModal"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Tambah Pengguna</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <div class="mb-2"><label class="form-label">Ambil dari Data Guru (opsional)</label><select class="form-control" id="userGuru" onchange="userPilihGuru(this)"></select></div>
        <div class="mb-2"><label class="form-label">Ambil dari Data Siswa (opsional)</label><select class="form-control" id="userMurid" onchange="userPilihMurid(this)"></select></div>
        <div class="mb-2"><label class="form-label">Username (NIS/NIP)</label><input class="form-control" id="userUsername"></div>
        <div class="mb-2"><label class="form-label">Nama Lengkap</label><input class="form-control" id="userNama"></div>
        <div class="mb-2"><label class="form-label">Peran</label>
          <select class="form-control" id="userPeran">${USER_PERAN.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        <div class="mb-2"><label class="form-label">Password awal <span class="text-muted small">(kosongkan = sekolah123)</span></label><input class="form-control" id="userPassword"></div>
      </div>
      <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary" onclick="submitTambahUser()">Simpan</button></div>
    </div></div></div>
    <div class="modal fade" id="userEditModal"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Ubah Pengguna</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <div class="mb-2"><label class="form-label">Username</label><input class="form-control" id="euUsername"></div>
        <div class="mb-2"><label class="form-label">Nama Lengkap</label><input class="form-control" id="euNama"></div>
        <div class="mb-2"><label class="form-label">Peran <span class="text-muted small">(boleh lebih dari satu)</span></label><div id="euPeran"></div></div>
        <div class="mb-2"><label class="form-label">Tautkan ke Data Guru</label><select class="form-control" id="euGuru"></select></div>
        <div class="mb-2"><label class="form-label">Status</label><select class="form-control" id="euStatus"><option value="Aktif">Aktif</option><option value="Nonaktif">Nonaktif</option></select></div>
        <div class="mb-2"><label class="form-label">Password baru <span class="text-muted small">(kosongkan = tidak diubah, min. 6 karakter)</span></label><input class="form-control" id="euPassword" autocomplete="off"></div>
        <div class="small text-muted">Perubahan peran berlaku saat pengguna login ulang.</div>
      </div>
      <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary" id="euSimpanBtn" onclick="submitEditUser()">Simpan</button></div>
    </div></div></div>
  `;
  const nav=navToken,token=AppState.token;
  loadUserTable().then(()=>{if(nav===navToken&&token===AppState.token)sinkronAkunGuruUI(true);});
}

async function loadUserTable() {
  const myToken = navToken;
  const token=AppState.token;
  let res,g,m;
  const bundle=await callServer('getManajemenPenggunaV5832',[token]);
  if(myToken!==navToken||token!==AppState.token)return;
  if(bundle.success&&bundle.data&&Array.isArray(bundle.data.users)&&Array.isArray(bundle.data.guru)&&Array.isArray(bundle.data.murid)){
    res={success:true,data:bundle.data.users};g={success:true,data:bundle.data.guru};m={success:true,data:bundle.data.murid};
  }else if(!bundle.success&&/aksi tidak dikenal/i.test(bundle.message||'')){
    [res,g,m]=await Promise.all([callServer('getDaftarPengguna',[token]),callServer('getAllData',[token,'Guru']),callServer('getAllData',[token,'Murid'])]);
  }else {
    res={success:false,message:bundle.success?'Respons manajemen pengguna tidak valid.':bundle.message};g={success:false};m={success:false};
  }
  if (myToken !== navToken || token!==AppState.token) return;
  UserState.guru = (g.success ? g.data : []).filter(x => x.nama && x.id_guru && x.status_aktif !== 'Nonaktif')
    .sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
  UserState.murid = (m.success ? m.data : []).filter(x => x.nama && x.id_murid && x.status_keaktifan !== 'Nonaktif')
    .sort((a,b) => String(a.nama).localeCompare(String(b.nama)));
  const tbody = document.querySelector('#tableUser tbody');
  if (!tbody) return;
  safeRun('app-container', () => {
    if (!res.success) { tbody.innerHTML = `<tr><td colspan="7">${emptyState(res.message)}</td></tr>`; const pager=document.getElementById('pagerUser');if(pager)pager.innerHTML=''; return; }
    CrudCache['Pengguna'] = res.data || [];
    drawUserTable();
  });
}
function drawUserTable() {
  const tbody = document.querySelector('#tableUser tbody');
  if (!tbody) return;
  const list = CrudCache['Pengguna'] || [];
  const namaGuru = {};
  UserState.guru.forEach(x => { namaGuru[String(x.id_guru)] = x.nama; });
  const q=pageValueV5831('searchAkunUser');
  const matches=list.map((u,i)=>({u,i})).filter(({u})=>!q||[u.username,u.nama,u.peran,u.status_aktif,namaGuru[String(u.id_referensi)]].join(' ').toLowerCase().includes(q));
  const page=pageSliceV5831('user',matches,q,drawUserTable);
  tbody.innerHTML = matches.length ? page.rows.map(({u,i}) => `
    <tr><td>${esc(u.username)}</td><td>${esc(u.nama)}</td><td>${esc(u.peran)}</td>
    <td>${u.id_referensi ? esc(namaGuru[String(u.id_referensi)] || 'Guru tidak ditemukan') : '<span class="text-muted">-</span>'}</td>
    <td>${esc(u.status_aktif)}</td>
    <td class="text-nowrap">${u.password_tampil
      ? `<span class="pw-cell" data-pw="${esc(u.password_tampil)}" data-shown="0">••••••••</span> <button class="btn btn-ghost btn-sm" data-action="togglepw" title="Tampilkan / sembunyikan"><i class="bi bi-eye"></i></button>`
      : '<span class="text-muted small" title="Klik Reset Password untuk membuat password yang bisa ditampilkan">belum tersimpan</span>'}</td>
    <td class="text-nowrap">
      <button class="btn btn-ghost btn-sm" data-action="edituser" data-idx="${i}" title="Ubah pengguna"><i class="bi bi-pencil"></i> Ubah</button>
      <button class="btn btn-ghost btn-sm" data-action="resetpw" data-idx="${i}"><i class="bi bi-key"></i> Reset</button>
      <button class="btn btn-ghost btn-sm text-danger" data-action="hapususer" data-idx="${i}"><i class="bi bi-trash"></i> Hapus</button>
    </td></tr>`).join('') : `<tr><td colspan="7">${emptyState(q?'Tidak ada hasil pencarian.':'Belum ada pengguna.')}</td></tr>`;
  pageMountV5831('pagerUser',page);
}
function filterAkunUser(q) { drawUserTable(); }

async function sinkronAkunMuridUI() {
  const btn = document.getElementById('btnSinkronMurid');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Sinkron...'; }
  const res = await callServer('sinkronAkunMurid', [AppState.token], 60000);
  if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-people"></i> Sinkron Data Siswa'; }
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  showToast('Sinkron Data Siswa', res.message, 'success');
  await loadUserTable();
}
async function sinkronAkunGuruUI(senyap) {
  const myToken = navToken;
  const btn = document.getElementById('btnSinkronGuru');
  if (btn) btn.disabled = true;
  const res = await callServer('sinkronAkunGuru', [AppState.token], 60000);
  if (btn) btn.disabled = false;
  if (!res.success) { if (!senyap) showToast('Gagal', res.message, 'danger'); return; }
  const h = res.data || {};
  const berubah = (h.dibuat || 0) + (h.ditautkan || 0) + (h.diperbarui || 0);
  if (!senyap || berubah) showToast('Sinkron Akun Guru', res.message, 'success');
  if (berubah && myToken === navToken) loadUserTable();
}

document.addEventListener('click', event => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const act = btn.dataset.action;
  if (act === 'togglepw') {
    const span = btn.parentElement.querySelector('.pw-cell');
    const show = span.dataset.shown !== '1';
    span.textContent = show ? span.dataset.pw : '••••••••';
    span.dataset.shown = show ? '1' : '0';
    btn.querySelector('i').className = show ? 'bi bi-eye-slash' : 'bi bi-eye';
    return;
  }
  if (['resetpw', 'hapususer', 'edituser'].indexOf(act) === -1) return;
  const record = (CrudCache['Pengguna'] || [])[Number(btn.dataset.idx)];
  if (!record) return;
  if (act === 'resetpw') handleResetPassword(record.id_user);
  else if (act === 'edituser') openEditUser(record);
  else handleHapusPengguna(record);
});

function openTambahUserForm() {
  ['userUsername', 'userNama', 'userPassword'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('userPeran').value = 'GR';
  document.getElementById('userGuru').innerHTML = userGuruOptions('', '— Tidak ditautkan (akun non-guru) —');
  document.getElementById('userMurid').innerHTML = '<option value="">— Pilih siswa —</option>' + UserState.murid.map(m => `<option value="${esc(m.id_murid)}">${esc(m.nama)} · ${esc(m.id_kelas||'')} · NIS ${esc(m.NIS||'')}</option>`).join('');
  bootstrap.Modal.getOrCreateInstance(document.getElementById('userFormModal')).show();
}
function userPilihGuru(sel) {
  const g = UserState.guru.find(x => String(x.id_guru) === String(sel.value));
  if (!g) return;
  document.getElementById('userNama').value = g.nama;
  document.getElementById('userUsername').value = g.NIP ? String(g.NIP) : slugUser(g.nama);
}
function userPilihMurid(sel) {
  const m = UserState.murid.find(x => String(x.id_murid) === String(sel.value));
  if (!m) return;
  document.getElementById('userNama').value = m.nama;
  document.getElementById('userUsername').value = m.NIS ? String(m.NIS) : slugUser(m.nama);
  document.getElementById('userPeran').value = 'MRD';
  document.getElementById('userGuru').value = '';
}
async function submitTambahUser() {
  const obj = {
    username: document.getElementById('userUsername').value.trim(),
    nama: document.getElementById('userNama').value.trim(),
    peran: document.getElementById('userPeran').value,
    password: document.getElementById('userPassword').value.trim(),
    id_referensi: document.getElementById('userPeran').value === 'MRD' ? document.getElementById('userMurid').value : document.getElementById('userGuru').value
  };
  if (!obj.username || !obj.nama) return showToast('Peringatan', 'Lengkapi username dan nama.', 'warning');
  const res = await callServer('tambahPengguna', [AppState.token, obj]);
  if (res.success) {
    showToast('Berhasil', res.message, 'success');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('userFormModal')).hide();
    loadUserTable();
  } else showToast('Gagal', res.message, 'danger');
}

function openEditUser(u) {
  UserState.edit = u;
  const peran = String(u.peran || '').split(',').map(x => x.trim());
  document.getElementById('euUsername').value = u.username || '';
  document.getElementById('euNama').value = u.nama || '';
  document.getElementById('euPeran').innerHTML = USER_PERAN.map(([k, l]) =>
    `<div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="euP_${k}" ${peran.indexOf(k) !== -1 ? 'checked' : ''}><label class="form-check-label" for="euP_${k}">${esc(l)}</label></div>`).join('');
  document.getElementById('euGuru').innerHTML = userGuruOptions(u.id_referensi || '', '— Tidak ditautkan —');
  document.getElementById('euStatus').value = u.status_aktif === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
  document.getElementById('euPassword').value = '';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('userEditModal')).show();
}
async function submitEditUser() {
  const u = UserState.edit;
  if (!u) return;
  const peran = USER_PERAN.map(x => x[0]).filter(k => document.getElementById('euP_' + k).checked);
  const obj = {
    id_user: u.id_user, username: document.getElementById('euUsername').value.trim(), nama: document.getElementById('euNama').value.trim(),
    peran: peran.join(','), id_referensi: document.getElementById('euGuru').value, status_aktif: document.getElementById('euStatus').value,
    password: document.getElementById('euPassword').value.trim()
  };
  if (!obj.username || !obj.nama) return showToast('Peringatan', 'Username dan nama wajib diisi.', 'warning');
  if (!peran.length) return showToast('Peringatan', 'Pilih minimal satu peran.', 'warning');
  if (obj.password && obj.password.length < 6) return showToast('Peringatan', 'Password baru minimal 6 karakter.', 'warning');
  const btn = document.getElementById('euSimpanBtn');
  const label = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const res = await callServer('updatePengguna', [AppState.token, obj]);
  btn.disabled = false; btn.innerHTML = label;
  if (res.success) {
    showToast('Berhasil', res.message, 'success');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('userEditModal')).hide();
    loadUserTable();
  } else showToast('Gagal', res.message, 'danger');
}
async function handleResetPassword(idUser) {
  const res = await callServer('resetPasswordPengguna', [AppState.token, idUser]);
  if (res.success) { showToast('Password Direset', res.message, 'success'); loadUserTable(); }
  else showToast('Gagal', res.message, 'danger');
}
function handleHapusPengguna(record) {
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = `Hapus pengguna "${record.username}" (${record.nama})? Tindakan ini tidak dapat dibatalkan.` +
    (record.id_referensi ? ' Catatan: akun guru yang masih aktif di Data Guru akan dibuat ulang otomatis; gunakan Ubah → Status Nonaktif untuk menutup akses.' : '');
  document.getElementById('confirmDeleteBtn').onclick = async () => {
    modal.hide();
    const list = CrudCache['Pengguna'] || [];
    const pos = list.findIndex(u => u.id_user === record.id_user);
    if (pos !== -1) list.splice(pos, 1);
    drawUserTable();
    const res = await serverHapus('hapusPengguna', [AppState.token, record.id_user]);
    if (res.success) showToast('Berhasil', res.message, 'success');
    else { showToast('Gagal', res.message, 'danger'); loadUserTable(); }
  };
  modal.show();
}

// ============================================================
// BACKUP DATABASE
// ============================================================
const BackupState = { daftar: [], maks: 14 };
function renderBackupDb() {
  document.getElementById('app-container').innerHTML = `
    <div class="card-panel">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 panel-header">
        <h6 class="mb-0"><i class="bi bi-database-down"></i> Backup Database</h6>
        <div class="d-flex gap-2">
          <button class="btn btn-ghost btn-sm" onclick="loadBackup()"><i class="bi bi-arrow-clockwise"></i> Muat Ulang</button>
          <button class="btn btn-primary btn-sm" id="btnBuatBackup" onclick="buatBackup()"><i class="bi bi-plus-lg"></i> Buat Backup Sekarang</button>
        </div>
      </div>
      <div class="alert alert-info py-2 small"><i class="bi bi-info-circle"></i> Backup berupa salinan Google Sheets di Drive (folder <b>SIMGURU_Files/Backup_Database</b>). Sistem menyimpan paling banyak <b id="bkMaks">14</b> backup terbaru. Untuk backup otomatis harian pukul 01.00, jalankan <code>setupBackupOtomatis()</code> sekali dari editor Apps Script.</div>
      <div class="table-wrap"><table class="data-table" id="tableBackup">
        <thead><tr><th>Nama File</th><th>Dibuat (WIB)</th><th>Aksi</th></tr></thead>
        <tbody><tr><td colspan="3"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div></div></td></tr></tbody>
      </table></div>
    </div>` + (typeof ImportDbUIV5833!=='undefined'?ImportDbUIV5833.markup():'');
  loadBackup();
  if(typeof ImportDbUIV5833!=='undefined')ImportDbUIV5833.mount();
}
async function loadBackup() {
  const myToken = navToken;
  const res = await callServer('getDaftarBackup', [AppState.token], 40000);
  if (myToken !== navToken) return;
  const tbody = document.querySelector('#tableBackup tbody');
  if (!tbody) return;
  if (!res.success) { tbody.innerHTML = `<tr><td colspan="3">${emptyState(res.message)}</td></tr>`; return; }
  BackupState.daftar = res.data.daftar || []; BackupState.maks = res.data.maks || 14;
  setText('bkMaks', String(BackupState.maks));
  drawBackup();
}
function drawBackup() {
  const tbody = document.querySelector('#tableBackup tbody');
  if (!tbody) return;
  if (!BackupState.daftar.length) { tbody.innerHTML = `<tr><td colspan="3">${emptyState('Belum ada backup. Klik "Buat Backup Sekarang".')}</td></tr>`; return; }
  tbody.innerHTML = BackupState.daftar.map(b => `<tr>
    <td>${esc(b.nama)}</td><td class="text-nowrap">${esc(b.tanggal)}</td>
    <td class="text-nowrap">
      <a class="btn btn-ghost btn-sm" href="${esc(b.url)}" target="_blank" rel="noopener" title="Buka di Google Sheets"><i class="bi bi-box-arrow-up-right"></i> Buka</a>
      <a class="btn btn-ghost btn-sm" href="${esc(b.unduh)}" target="_blank" rel="noopener" title="Unduh sebagai Excel"><i class="bi bi-download"></i> Unduh</a>
      <button class="btn btn-ghost btn-sm text-warning" onclick="pulihkanBackupUI('${esc(b.id)}')"><i class="bi bi-arrow-counterclockwise"></i> Pulihkan</button>
      <button class="btn btn-ghost btn-sm text-danger" onclick="hapusBackupUI('${esc(b.id)}')"><i class="bi bi-trash"></i> Hapus</button>
    </td></tr>`).join('');
}
async function buatBackup() {
  const btn = document.getElementById('btnBuatBackup');
  const label = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Membuat backup...';
  const res = await callServer('buatBackupDatabase', [AppState.token], 90000);
  const b2 = document.getElementById('btnBuatBackup');
  if (b2) { b2.disabled = false; b2.innerHTML = label; }
  showToast(res.success ? 'Berhasil' : 'Gagal', res.message, res.success ? 'success' : 'danger');
  if (res.success) loadBackup();
}
function hapusBackupUI(id) {
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = 'Hapus file backup ini? Tindakan ini tidak dapat dibatalkan.';
  document.getElementById('confirmDeleteBtn').onclick = async () => {
    modal.hide();
    const pos = BackupState.daftar.findIndex(b => b.id === id);
    const item = pos !== -1 ? BackupState.daftar.splice(pos, 1)[0] : null;
    drawBackup();
    const res = await serverHapus('hapusBackup', [AppState.token, id]);
    if (res.success) return showToast('Berhasil', res.message, 'success');
    showToast('Gagal', res.message, 'danger');
    if (item) { BackupState.daftar.splice(pos, 0, item); drawBackup(); }
  };
  modal.show();
}
function pulihkanBackupUI(id) {
  const b = BackupState.daftar.find(x => x.id === id);
  if (!b) return;
  if (!document.getElementById('restoreModal')) {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="restoreModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-exclamation-triangle text-warning"></i> Pulihkan Database</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><p id="restoreText" class="mb-0"></p></div>
        <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button><button class="btn btn-warning" id="restoreBtn">Pulihkan</button></div>
      </div></div></div>`);
  }
  document.getElementById('restoreText').innerHTML = `Seluruh data saat ini akan <b>diganti</b> dengan isi backup <b>${esc(b.nama)}</b>. Sebuah cadangan pengaman kondisi sekarang dibuat otomatis lebih dulu. Lanjutkan?`;
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('restoreModal'));
  const btn = document.getElementById('restoreBtn');
  btn.disabled = false; btn.innerHTML = 'Pulihkan';
  btn.onclick = async () => {
    btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Memulihkan...';
    const res = await callServer('pulihkanDatabase', [AppState.token, id], 180000);
    modal.hide();
    showToast(res.success ? 'Berhasil' : 'Gagal', res.message, res.success ? 'success' : 'danger');
    if (res.success) loadBackup();
  };
  modal.show();
}

// ============================================================
// LOG AKTIVITAS
// ============================================================
async function renderLogAktivitas() {
  const container = document.getElementById('app-container');
  container.innerHTML = `<div class="card-panel">
    <div class="panel-header"><h6 class="mb-0"><i class="bi bi-clock-history"></i> Log Aktivitas Sistem</h6></div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Modul</th><th>Keterangan</th></tr></thead>
    <tbody id="logBody"><tr><td colspan="5"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div></div></td></tr></tbody></table></div><div id="pagerLog"></div>
  </div>`;
  const myToken = navToken;
  const res = await callServer('getLogAktivitas', [AppState.token]);
  if (myToken !== navToken) return;
  const tbody = document.getElementById('logBody');
  if (!tbody) return;
  safeRun('app-container', () => {
    if (!res.success) { tbody.innerHTML = `<tr><td colspan="5">${emptyState(res.message)}</td></tr>`; return; }
    if (!res.data.length) { tbody.innerHTML = `<tr><td colspan="5">${emptyState('Belum ada aktivitas tercatat.')}</td></tr>`; return; }
    const draw = () => {
      const page=pageSliceV5831('log',res.data,'',draw);
      tbody.innerHTML = page.rows.map(l => `<tr><td class="text-nowrap">${esc(l.waktu)}</td><td>${esc(l.nama_user)}</td><td>${esc(l.aksi)}</td><td>${esc(l.modul)}</td><td>${esc(l.keterangan)}</td></tr>`).join('');
      pageMountV5831('pagerLog',page);
    };
    draw();
  });
}

// ============================================================
// PROFIL SAYA
// ============================================================
function renderProfil() {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="row g-3">
      <div class="col-md-5">
        <div class="card-panel text-center">
          <div class="user-avatar mx-auto mb-2" style="width:64px;height:64px;font-size:1.5rem;">${esc((AppState.nama || '?').charAt(0).toUpperCase())}</div>
          <h6 class="mb-0">${esc(AppState.nama)}</h6>
          <div class="text-muted small">${esc(AppState.labelPeran.join(' / '))}</div>
        </div>
      </div>
      <div class="col-md-7">
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-key"></i> Ganti Password</h6></div>
          <form onsubmit="handleGantiPasswordProfil(event)">
            <div class="mb-2"><input type="password" class="form-control" id="pwLama" placeholder="Password lama" required></div>
            <div class="mb-2"><input type="password" class="form-control" id="pwBaru1" placeholder="Password baru" minlength="6" required></div>
            <div class="mb-3"><input type="password" class="form-control" id="pwBaru2" placeholder="Ulangi password baru" minlength="6" required></div>
            <button class="btn btn-primary" type="submit"><i class="bi bi-save"></i> Simpan</button>
          </form>
        </div>
      </div>
    </div>`;
}
async function handleGantiPasswordProfil(event) {
  event.preventDefault();
  const lama = document.getElementById('pwLama').value, b1 = document.getElementById('pwBaru1').value, b2 = document.getElementById('pwBaru2').value;
  if (b1 !== b2) return showToast('Peringatan', 'Konfirmasi password tidak sama.', 'warning');
  const res = await callServer('gantiPassword', [AppState.token, lama, b1]);
  if (res.success) { showToast('Berhasil', res.message, 'success'); event.target.reset(); }
  else showToast('Gagal', res.message, 'danger');
}
// ============================================================
// EXPORT & IMPORT EXCEL (Data Guru & Data Murid) — SheetJS
// ============================================================
const EXCEL_CONFIG = {
  Guru: {
    file: 'Data_Guru', sheetLabel: 'Data Guru', label: 'guru',
    required: ['nama'],
    columns: [
      { key: 'NIP', header: 'NIP', width: 22 },
      { key: 'NUPTK', header: 'NUPTK', width: 20 },
      { key: 'nama', header: 'Nama Lengkap', width: 30 },
      { key: 'jenis_kelamin', header: 'Jenis Kelamin (L/P)', aliases: ['jk'], width: 18 },
      { key: 'no_hp', header: 'No. HP', width: 16 },
      { key: 'email', header: 'Email', width: 28 },
      { key: 'mapel_utama', header: 'Mapel Utama', aliases: ['mapel'], width: 20 },
      { key: 'status_kepegawaian', header: 'Status Kepegawaian (PNS/PPPK/Honorer)', width: 24 },
      { key: 'status_aktif', header: 'Status (Aktif/Nonaktif)', aliases: ['status'], width: 18 }
    ],
    samples: [
      ['198403152008011004', '', 'Budi Santoso, S.Pd', 'L', '081234567890', 'budi@sekolah.sch.id', 'Matematika', 'PNS', 'Aktif'],
      ['', '', 'Siti Aminah, S.Pd', 'P', '081298765432', '', 'Bahasa Indonesia', 'Honorer', 'Aktif']
    ],
    notes: [
      'Kolom "Nama Lengkap" wajib diisi. Kolom lain boleh kosong.',
      'Pencocokan data lama memakai NIP (jika NIP kosong, memakai nama). Jika cocok → data DIPERBARUI, jika tidak → data BARU ditambahkan.',
      'Sel yang dikosongkan tidak akan menghapus data yang sudah ada.',
      'Jenis Kelamin: L / P. Status: Aktif / Nonaktif (default Aktif).',
      'Format kolom NIP, NUPTK, No. HP sebagai TEKS di Excel agar angka panjang tidak berubah.'
    ]
  },
  Murid: {
    file: 'Data_Murid', sheetLabel: 'Data Murid', label: 'murid',
    required: ['nama', 'NIS'],
    columns: [
      { key: 'NIS', header: 'NIS', width: 14 },
      { key: 'NISN', header: 'NISN', width: 16 },
      { key: 'nama', header: 'Nama Lengkap', width: 30 },
      { key: 'jenis_kelamin', header: 'Jenis Kelamin (L/P)', aliases: ['jk'], width: 18 },
      { key: 'tanggal_lahir', header: 'Tanggal Lahir (YYYY-MM-DD)', width: 22 },
      { key: 'alamat', header: 'Alamat', width: 32 },
      { key: 'id_kelas', header: 'Kelas / Rombel', aliases: ['kelas', 'rombel'], width: 14 },
      { key: 'no_hp', header: 'No. HP Ortu/Wali', aliases: ['nohp'], width: 18 },
      { key: 'nama_ortu', header: 'Nama Orang Tua/Wali', aliases: ['namaortu', 'ortu'], width: 24 },
      { key: 'email_ortu', header: 'Email Orang Tua/Wali', aliases: ['emailortu', 'emailwali'], width: 28 },
      { key: 'kode_qr', header: 'Kode Kartu (kosongkan = otomatis)', aliases: ['kodekartu', 'kodeqr'], width: 20 },
      { key: 'status_keaktifan', header: 'Status (Aktif/Nonaktif)', aliases: ['status'], width: 18 }
    ],
    samples: [
      ['2024001', '1234567890', 'Ahmad Fauzan', 'L', '2011-05-12', 'Pringsewu', 'VIII-A', '081234567890', 'Bapak Ahmad', 'ortu.ahmad@gmail.com', '', 'Aktif'],
      ['2024002', '', 'Nur Aisyah', 'P', '2011-08-03', '', 'VIII-A', '', '', '', '', 'Aktif']
    ],
    notes: [
      'Kolom "NIS" dan "Nama Lengkap" wajib diisi.',
      'Pencocokan data lama memakai NIS. Jika cocok → data DIPERBARUI, jika tidak → murid BARU ditambahkan.',
      'Kode Kartu dibuat otomatis untuk murid baru bila dikosongkan. Kode tidak boleh sama antar murid.',
      'Sel yang dikosongkan tidak akan menghapus data yang sudah ada.',
      'Tanggal Lahir gunakan format YYYY-MM-DD (contoh 2011-05-12).',
      'Format kolom NIS, NISN, No. HP sebagai TEKS di Excel agar angka panjang tidak berubah.'
    ]
  }
};

function canImportExcel() { return (AppState.peran || []).some(p => ['ADM', 'KS', 'WKS'].indexOf(p) !== -1); }
async function excelReady() {
  try { await pastikanVendorV55('excel');return true; }
  catch(e){showToast('Excel','Pustaka Excel gagal dimuat. Periksa koneksi internet lalu coba lagi.','danger');return false;}
}
function normHeader(s) { return String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, ''); }
function todayStamp() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); }

function crudToolbarHtml(sheetName) {
  const ex = EXCEL_CONFIG[sheetName];
  const readOnly = crudReadOnlyV54(sheetName);
  let excelBtns = '';
  if (ex) {
    excelBtns = `
      <button class="btn btn-ghost btn-sm" onclick="exportCrudExcel('${sheetName}')" title="Unduh semua data sebagai file Excel"><i class="bi bi-file-earmark-excel text-success"></i> Export</button>
      ${!readOnly && canImportExcel() ? `
      <button class="btn btn-ghost btn-sm" onclick="downloadExcelTemplate('${sheetName}')" title="Unduh format Excel kosong untuk impor"><i class="bi bi-download"></i> Template</button>
      <button class="btn btn-ghost btn-sm" onclick="pickExcelFile('${sheetName}')" title="Unggah file Excel"><i class="bi bi-upload"></i> Import</button>
      <input type="file" id="excelFile-${sheetName}" accept=".xlsx,.xls,.csv" hidden onchange="handleExcelFile(this,'${sheetName}')">` : ''}`;
  }
  return `<div class="d-flex flex-wrap gap-2 align-items-center">${excelBtns}
    ${readOnly ? '<span class="small text-muted">Hanya lihat</span>' : `<button class="btn btn-primary btn-sm" onclick="openCrudForm('${sheetName}')"><i class="bi bi-plus-lg"></i> Tambah</button>`}</div>`;
}

async function exportCrudExcel(sheetName) {
  const nav=navToken,token=AppState.token;
  if (!(await excelReady())||nav!==navToken||token!==AppState.token) return;
  const ex = EXCEL_CONFIG[sheetName];
  const remote=remoteCrudV5832(sheetName);
  let data=CrudCache[sheetName]||[];
  if(remote&&remote.mode==='remote'){
    const result=await callServer('getAllData',[remote.token,sheetName],60000);
    if(remoteCrudV5832(sheetName)!==remote)return;
    if(!result.success||!Array.isArray(result.data))return showToast('Export',result.message||'Gagal mengambil seluruh data.','danger');
    data=result.data;
  }
  if (!data.length) return showToast('Export', 'Belum ada data untuk diekspor.', 'warning');
  const cell = v => (v === undefined || v === null) ? '' : String(v);
  const aoa = [ex.columns.map(c => c.header)].concat(data.map(r => ex.columns.map(c => cell(r[c.key]))));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = ex.columns.map(c => ({ wch: c.width }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, ex.sheetLabel);
  XLSX.writeFile(wb, `${ex.file}_${todayStamp()}.xlsx`);
  showToast('Export', `${data.length} data ${ex.label} berhasil diekspor.`, 'success');
}

async function downloadExcelTemplate(sheetName) {
  if (!(await excelReady())) return;
  const ex = EXCEL_CONFIG[sheetName];
  const ws = XLSX.utils.aoa_to_sheet([ex.columns.map(c => c.header)].concat(ex.samples));
  ws['!cols'] = ex.columns.map(c => ({ wch: c.width }));
  const info = XLSX.utils.aoa_to_sheet([['Petunjuk Pengisian — ' + ex.sheetLabel]].concat(ex.notes.map((n, i) => [(i + 1) + '. ' + n])));
  info['!cols'] = [{ wch: 110 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, ex.sheetLabel);
  XLSX.utils.book_append_sheet(wb, info, 'Petunjuk');
  XLSX.writeFile(wb, `Template_${ex.file}.xlsx`);
}

function pickExcelFile(sheetName) {
  const inp = document.getElementById('excelFile-' + sheetName);
  if (!inp) return;
  inp.value = '';
  inp.click();
}

async function handleExcelFile(inp, sheetName) {
  const file = inp.files && inp.files[0];
  if (!file || !(await excelReady())) return;
  if (file.size > 5 * 1024 * 1024) return showToast('Import', 'Ukuran file maksimal 5 MB.', 'warning');
  const ex = EXCEL_CONFIG[sheetName];
  const reader = new FileReader();
  reader.onerror = () => showToast('Import', 'File tidak dapat dibaca.', 'danger');
  reader.onload = e => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
      if (!raw.length) return showToast('Import', 'File kosong atau tidak ada baris data.', 'warning');

      const lookup = {};
      ex.columns.forEach(c => {
        [c.key, c.header].concat(c.aliases || []).forEach(a => { lookup[normHeader(a)] = c.key; });
      });
      const foundKeys = {};
      const valid = [], invalid = [];
      raw.forEach((rowObj, i) => {
        const obj = { _row: i + 2 };
        let anyValue = false;
        Object.keys(rowObj).forEach(h => {
          const key = lookup[normHeader(h)];
          if (!key) return;
          foundKeys[key] = true;
          const v = String(rowObj[h] === undefined || rowObj[h] === null ? '' : rowObj[h]).trim();
          obj[key] = v;
          if (v) anyValue = true;
        });
        if (!anyValue) return;
        const kurang = ex.required.filter(f => !obj[f]);
        if (kurang.length) invalid.push({ row: obj._row, msg: 'kolom ' + kurang.map(f => ex.columns.find(c => c.key === f).header).join(', ') + ' kosong' });
        else valid.push(obj);
      });

      const missingCols = ex.required.filter(f => !foundKeys[f]);
      if (missingCols.length) {
        return showToast('Import', 'Kolom wajib tidak ditemukan: ' + missingCols.map(f => ex.columns.find(c => c.key === f).header).join(', ') + '. Gunakan tombol Template.', 'danger');
      }
      if (!valid.length) return showToast('Import', 'Tidak ada baris valid untuk diimpor.', 'warning');
      if (valid.length > 1500) return showToast('Import', 'Maksimal 1.500 baris per sekali impor.', 'warning');
      showExcelImportModal(sheetName, file.name, valid, invalid);
    } catch (err) {
      console.error('[SIMGURU] Gagal membaca Excel:', err);
      showToast('Import', 'Gagal membaca file Excel: ' + err.message, 'danger');
    }
  };
  reader.readAsArrayBuffer(file);
}

let excelPending = null;
function showExcelImportModal(sheetName, fileName, valid, invalid) {
  const ex = EXCEL_CONFIG[sheetName];
  excelPending = { sheetName, rows: valid };
  let modalEl = document.getElementById('excelImportModal');
  if (!modalEl) {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="excelImportModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title" id="excelImportTitle">Impor Excel</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body" id="excelImportBody"></div>
        <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal" id="excelImportCancel">Batal</button><button class="btn btn-primary" id="excelImportRun" onclick="runExcelImport()"><i class="bi bi-check2-circle"></i> Proses Impor</button></div>
      </div></div></div>`);
    modalEl = document.getElementById('excelImportModal');
  }
  document.getElementById('excelImportTitle').textContent = 'Impor ' + ex.sheetLabel;
  const previewCols = ex.columns.slice(0, 5);
  document.getElementById('excelImportBody').innerHTML = `
    <div class="small text-secondary mb-2"><i class="bi bi-file-earmark-excel text-success"></i> ${esc(fileName)}</div>
    <div class="d-flex gap-2 flex-wrap mb-3">
      <span class="chip-status chip-hadir"><span class="dot-lead"></span>${valid.length} baris siap diimpor</span>
      ${invalid.length ? `<span class="chip-status chip-alpa"><span class="dot-lead"></span>${invalid.length} baris dilewati</span>` : ''}
    </div>
    <div class="small text-secondary mb-2">Pratinjau ${Math.min(5, valid.length)} baris pertama. Data yang cocok dengan ${ex.required.indexOf('NIS') !== -1 ? 'NIS' : 'NIP/nama'} yang sudah ada akan <strong>diperbarui</strong>, sisanya <strong>ditambahkan</strong>.</div>
    <div class="table-wrap mb-3"><table class="data-table"><thead><tr>${previewCols.map(c => `<th>${esc(c.header.replace(/\s*\(.*?\)/, ''))}</th>`).join('')}</tr></thead>
      <tbody>${valid.slice(0, 5).map(r => `<tr>${previewCols.map(c => `<td>${esc(r[c.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${invalid.length ? `<div class="alert alert-warning py-2 small mb-0"><strong>Baris dilewati:</strong><ul class="mb-0 ps-3">${invalid.slice(0, 8).map(x => `<li>Baris ${x.row}: ${esc(x.msg)}</li>`).join('')}${invalid.length > 8 ? `<li>…dan ${invalid.length - 8} baris lainnya</li>` : ''}</ul></div>` : ''}`;
  const runBtn = document.getElementById('excelImportRun');
  runBtn.style.display = ''; runBtn.disabled = false;
  runBtn.innerHTML = '<i class="bi bi-check2-circle"></i> Proses Impor';
  document.getElementById('excelImportCancel').textContent = 'Batal';
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

async function runExcelImport() {
  if (!excelPending) return;
  const { sheetName, rows } = excelPending;
  const runBtn = document.getElementById('excelImportRun');
  runBtn.disabled = true; runBtn.innerHTML = '<span class="spinner-inline"></span> Memproses...';
  const res = await callServer('importDataMassal', [AppState.token, sheetName, rows], 90000);
  const body = document.getElementById('excelImportBody');
  runBtn.style.display = 'none';
  document.getElementById('excelImportCancel').textContent = 'Tutup';
  excelPending = null;
  if (!res.success) {
    body.innerHTML = `<div class="alert alert-danger mb-0"><i class="bi bi-x-circle"></i> ${esc(res.message)}</div>`;
    return;
  }
  const d = res.data;
  body.innerHTML = `
    <div class="row g-2 text-center mb-3">
      <div class="col-4"><div class="p-2 rounded" style="background:var(--status-hadir-bg);"><div class="fw-bold fs-4" style="color:var(--status-hadir-text);">${d.tambah}</div><small>Ditambahkan</small></div></div>
      <div class="col-4"><div class="p-2 rounded" style="background:var(--status-izin-bg);"><div class="fw-bold fs-4" style="color:var(--status-izin-text);">${d.ubah}</div><small>Diperbarui</small></div></div>
      <div class="col-4"><div class="p-2 rounded" style="background:var(--status-terlambat-bg);"><div class="fw-bold fs-4" style="color:var(--status-terlambat-text);">${d.lewati}</div><small>Dilewati</small></div></div>
    </div>
    ${d.errors && d.errors.length ? `<div class="alert alert-warning py-2 small mb-0"><ul class="mb-0 ps-3">${d.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}`;
  showToast('Impor selesai', res.message, 'success');
  loadCrudData(sheetName);
}

// ============================================================
// GURU PIKET (Dashboard), CATAT GURU TIDAK HADIR, JADWAL & PIKET
// ============================================================
const BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
function fmtTgl(iso) { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || ''); }
function punyaPeran(daftar) { return (AppState.peran || []).some(p => daftar.indexOf(p) !== -1); }

function piketStatusHtml(p) {
  if (p.status === 'Belum Presensi') return '<span class="chip-status chip-netral"><span class="dot-lead"></span>Belum presensi</span>';
  return statusChipHtml(p.status) + (p.jam ? ` <span class="text-muted">${esc(p.jam)}</span>` : '');
}
function piketCardHtml(pk) {
  pk = pk || { hari: '-', rows: [] };
  const bisaAtur = (AppState.menu || []).indexOf('jadwal') !== -1;
  const body = pk.rows.length
    ? `<div class="piket-grid">${pk.rows.map(p => `
        <div class="piket-item">
          <div class="piket-avatar">${esc(String(p.nama || '?').charAt(0).toUpperCase())}</div>
          <div><div class="piket-name">${esc(p.nama)}</div><div class="piket-meta">${piketStatusHtml(p)}</div></div>
        </div>`).join('')}</div>`
    : `<div class="text-muted small">Belum ada jadwal piket untuk hari ${esc(pk.hari)}.${bisaAtur ? ' Atur di menu <b>Jadwal &amp; Piket</b>.' : ''}</div>`;
  return `<div class="card-panel mb-3">
      <div class="panel-header d-flex justify-content-between align-items-center">
        <h6 class="mb-0"><i class="bi bi-shield-check text-primary"></i> Guru Piket Hari Ini</h6>
        <span class="chip-status chip-netral">${esc(pk.hari)}</span>
      </div>${body}</div>`;
}

async function renderJadwal() {
  const myNav = navToken;
  const container = document.getElementById('app-container');
  const res=await callServer('getDataMasterV55',[AppState.token,'jadwal']);
  if (myNav !== navToken) return;
  if(!res.success){container.innerHTML=emptyState(res.message);return;}
  const {guru,kelas,mapel,jadwal,piket}=res.data;
  window.__guruList = guru.filter(x => x.nama && x.status_aktif !== 'Nonaktif');
  window.__kelasList = kelas.filter(x => x.nama_rombel);
  window.__mapelList = mapel.filter(x => x.nama_mapel);
  const kurang = [];
  if (!window.__guruList.length) kurang.push('Data Guru');
  if (!window.__kelasList.length) kurang.push('Kelas');
  if (!window.__mapelList.length) kurang.push('Mata Pelajaran');
  container.innerHTML = (kurang.length ? `<div class="alert alert-warning py-2 small"><i class="bi bi-info-circle"></i> Pilihan jadwal diambil dari data master. Lengkapi dulu: <b>${kurang.join(', ')}</b> (menu Data Guru / Kelas &amp; Mapel).</div>` : '') + `<div class="row g-3">
    <div class="col-12"><div id="crudPanel-Jadwal"></div></div>
    <div class="col-12 col-xl-6"><div id="crudPanel-JadwalPiket"></div></div>
  </div>`;
  renderGenericCrud('Jadwal', 'crudPanel-Jadwal',jadwal);
  renderGenericCrud('JadwalPiket', 'crudPanel-JadwalPiket',piket);
}
function optsOf(f, record) {
  let opts = f.optionsFn ? f.optionsFn() : (f.options || []);
  if (record && record[f.key] && opts.indexOf(record[f.key]) === -1) opts = [record[f.key]].concat(opts);
  return opts;
}

// ── Absensi Guru: lapor Sakit / Izin sendiri (dengan lampiran) ──
async function laporTidakHadirSaya() {
  const st = document.getElementById('selfStatus').value;
  const ket = document.getElementById('selfKet').value.trim();
  const inp = document.getElementById('selfLampiran');
  const btn = document.getElementById('selfKirimBtn');
  const label = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Mengirim...';
  let lampiran = null;
  try { lampiran = await siapkanLampiran(inp && inp.files && inp.files[0]); }
  catch (e) { btn.disabled = false; btn.innerHTML = label; return showToast('Lampiran', e.message, 'warning'); }
  const res = await callServer('laporKetidakhadiranSaya', [AppState.token, st, ket, lampiran], 90000);
  const b2 = document.getElementById('selfKirimBtn');
  if (b2) { b2.disabled = false; b2.innerHTML = label; }
  showToast(res.success ? 'Berhasil' : 'Gagal', res.message, res.success ? 'success' : 'danger');
  if (res.success) loadStatusAbsenGuru();
}

// ── Catat guru tidak hadir (Admin / Kepsek / Wakasek / Piket), lampiran opsional ──
async function openCatatGuruModal() {
  let modalEl = document.getElementById('catatGuruModal');
  if (!modalEl) {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="catatGuruModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-person-x"></i> Catat Guru Tidak Hadir</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body form-grid">
          <div><label class="form-label">Guru</label><select class="form-select" id="cgGuru"></select></div>
          <div><label class="form-label">Tanggal</label><input type="date" class="form-control" id="cgTanggal"></div>
          <div><label class="form-label">Status</label>
            <select class="form-select" id="cgStatus"><option>Sakit</option><option>Izin</option><option>Tanpa Keterangan</option></select></div>
          <div><label class="form-label">Keterangan (opsional)</label><input class="form-control" id="cgKet" maxlength="200" placeholder="mis. surat dokter, dinas luar, dll."></div>
          <div class="field-full"><label class="form-label"><i class="bi bi-paperclip"></i> Lampiran surat (opsional · JPG/PNG/PDF · maks 5 MB)</label>
            <input type="file" class="form-control" id="cgLampiran" accept="image/\x2a,application/pdf"></div>
        </div>
        <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary" id="cgSimpanBtn" onclick="submitCatatGuru()">Simpan</button></div>
      </div></div></div>`);
    modalEl = document.getElementById('catatGuruModal');
  }
  document.getElementById('cgTanggal').value = todayStamp();
  document.getElementById('cgKet').value = '';
  document.getElementById('cgLampiran').value = '';
  const sel = document.getElementById('cgGuru');
  sel.innerHTML = '<option value="">Memuat daftar guru...</option>';
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
  const res = await callServer('getAllData', [AppState.token, 'Guru']);
  const list = (res.success ? res.data : []).filter(g => g.nama && g.status_aktif !== 'Nonaktif')
    .sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
  sel.innerHTML = list.length ? list.map(g => `<option value="${esc(g.id_guru)}">${esc(g.nama)}</option>`).join('') : '<option value="">(Belum ada data guru)</option>';
}
async function submitCatatGuru() {
  const obj = {
    id_guru: document.getElementById('cgGuru').value, tanggal: document.getElementById('cgTanggal').value,
    status: document.getElementById('cgStatus').value, keterangan: document.getElementById('cgKet').value.trim()
  };
  if (!obj.id_guru) return showToast('Peringatan', 'Pilih guru terlebih dahulu.', 'warning');
  const btn = document.getElementById('cgSimpanBtn');
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  try {
    const f = document.getElementById('cgLampiran').files[0];
    obj.lampiran = await siapkanLampiran(f);
  } catch (e) { btn.disabled = false; btn.innerHTML = 'Simpan'; return showToast('Lampiran', e.message, 'warning'); }
  const res = await callServer('simpanKetidakhadiranGuru', [AppState.token, obj], 90000);
  btn.disabled = false; btn.innerHTML = 'Simpan';
  if (res.success) {
    bootstrap.Modal.getInstance(document.getElementById('catatGuruModal')).hide();
    showToast('Berhasil', res.message, 'success');
    if (AppState.currentPage === 'laporan' && LapState.data) tampilkanLaporan();
  } else showToast('Gagal', res.message, 'danger');
}

// ============================================================
// ABSEN MANUAL SISWA — ceklis Hadir / Sakit / Izin / Alpa
// ============================================================
const ManualState = { data: [], edits: {} };
const MANUAL_STATUS = ['Hadir', 'Terlambat', 'Sakit', 'Izin', 'Alpa'];

function manualPanelHtml() {
  const bisaCatatGuru = punyaPeran(['ADM', 'KS', 'WKS', 'PKT']);
  return `
      <div class="col-12">
        <div class="card-panel">
          <div class="panel-header d-flex flex-wrap gap-2 justify-content-between align-items-center">
            <h6 class="mb-0"><i class="bi bi-clipboard2-check"></i> Absen Manual — Ceklis Hadir / Terlambat / Sakit / Izin / Alpa</h6>
            ${bisaCatatGuru ? `<button class="btn btn-ghost btn-sm" onclick="openCatatGuruModal()"><i class="bi bi-person-x"></i> Catat Guru Tidak Hadir</button>` : ''}
          </div>
          <div class="row g-2 mb-2">
            <div class="col-md-3"><select id="manualKelas" class="form-select form-select-sm" onchange="drawManualList()"><option value="">— Pilih kelas —</option></select></div>
            <div class="col-md-4"><input id="manualSearch" class="form-control form-control-sm" placeholder="Cari nama / NIS..." oninput="drawManualList()"></div>
            <div class="col-6 col-md-2 d-grid"><button class="btn btn-ghost btn-sm" onclick="manualHadirSemua()" title="Ceklis Hadir untuk semua murid di kelas terpilih yang belum tercatat"><i class="bi bi-check2-all text-success"></i> Hadir Semua</button></div>
            <div class="col-6 col-md-3 d-grid"><button class="btn btn-primary btn-sm" id="manualSaveBtn" onclick="simpanAbsenManual()"><i class="bi bi-save"></i> Simpan Ceklis</button></div>
          </div>
          <div id="manualSummary" class="small text-muted mb-2"></div>
          <div id="manualList"><div class="page-loading py-3"><div class="spinner-border spinner-border-sm text-primary"></div></div></div>
          <div class="small text-muted mt-2">Murid yang sudah <b>scan barcode</b> (Hadir/Terlambat) terkunci. Gunakan ceklis <b>Hadir</b> atau <b>Terlambat</b> untuk murid yang datang tetapi tidak membawa kartu. Hilangkan centang lalu simpan untuk membatalkan.</div>
        </div>
      </div>`;
}

async function loadManualData(pertahankanEdit) {
  const myNav = navToken;
  const res = await callServer('getDaftarAbsenManual', [AppState.token]);
  if (myNav !== navToken) return;
  const box = document.getElementById('manualList');
  if (!box) return;
  if (!res.success) { box.innerHTML = emptyState(res.message); return; }
  ManualState.data = res.data || [];
  if (!pertahankanEdit) ManualState.edits = {};
  const sel = document.getElementById('manualKelas');
  const cur = sel.value;
  const kelas = [...new Set(ManualState.data.map(m => m.kelas).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  sel.innerHTML = '<option value="">— Pilih kelas —</option>' + kelas.map(k => `<option ${k === cur ? 'selected' : ''}>${esc(k)}</option>`).join('');
  drawManualList();
}

function manualTerkunci(m) { return (m.status === 'Hadir' || m.status === 'Terlambat') && m.sumber !== 'manual'; }
function manualAsli(m) { return (!manualTerkunci(m) && MANUAL_STATUS.indexOf(m.status) !== -1) ? m.status : ''; }
function manualEfektif(m) {
  const e = ManualState.edits[m.id_murid];
  if (e) return e;
  return { status: manualAsli(m), keterangan: m.keterangan || '' };
}
function manualToggle(id, status, checked) {
  const m = ManualState.data.find(x => x.id_murid === id);
  if (!m || manualTerkunci(m)) return;
  ManualState.edits[id] = { status: checked ? status : '', keterangan: manualEfektif(m).keterangan };
  drawManualList();
}
function manualKet(id, val) {
  const m = ManualState.data.find(x => x.id_murid === id);
  if (!m) return;
  ManualState.edits[id] = { status: manualEfektif(m).status, keterangan: val };
}
function manualHadirSemua() {
  const kelas = document.getElementById('manualKelas').value;
  if (!kelas) return showToast('Absen Manual', 'Pilih kelas terlebih dahulu.', 'warning');
  let n = 0;
  ManualState.data.filter(m => m.kelas === kelas && !manualTerkunci(m)).forEach(m => {
    if (manualEfektif(m).status) return; // sudah punya status (termasuk Sakit/Izin/Alpa) → tidak diubah
    ManualState.edits[m.id_murid] = { status: 'Hadir', keterangan: '' };
    n++;
  });
  drawManualList();
  showToast('Absen Manual', n ? `${n} murid diceklis Hadir. Klik "Simpan Ceklis" untuk menyimpan.` : 'Semua murid di kelas ini sudah tercatat.', n ? 'success' : 'warning');
}
function manualItemsBerubah() {
  const items = [];
  const byId = new Map(ManualState.data.map(m=>[m.id_murid,m]));
  Object.keys(ManualState.edits).forEach(id => {
    const m = byId.get(id);
    if (!m || manualTerkunci(m)) return;
    const e = ManualState.edits[id];
    const asli = manualAsli(m);
    if (e.status !== asli || (e.status && e.keterangan !== (m.keterangan || ''))) items.push({ id_murid: id, status: e.status, keterangan: e.keterangan });
  });
  return items;
}

function drawManualList() {
  const box = document.getElementById('manualList');
  if (!box) return;
  const kelas = document.getElementById('manualKelas').value;
  const q = (document.getElementById('manualSearch').value || '').trim().toLowerCase();
  const sum = document.getElementById('manualSummary');
  if (!kelas && !q) {
    box.innerHTML = '<div class="text-muted small py-3 text-center">Pilih kelas (atau cari nama) untuk menampilkan daftar murid.</div>';
    sum.textContent = '';
    PageStateV5831.delete('manual');
    return;
  }
  const semuaKelas = ManualState.data.filter(m => !kelas || m.kelas === kelas);
  const c = { Hadir: 0, Terlambat: 0, Sakit: 0, Izin: 0, Alpa: 0, scan: 0, belum: 0 };
  semuaKelas.forEach(m => {
    if (manualTerkunci(m)) { c.scan++; return; }
    const s = manualEfektif(m).status;
    if (s) c[s]++; else c.belum++;
  });
  const nUbah = manualItemsBerubah().length;
  sum.innerHTML = `Scan <b>${c.scan}</b> · Hadir (ceklis) <b>${c.Hadir}</b> · Terlambat <b>${c.Terlambat}</b> · Sakit <b>${c.Sakit}</b> · Izin <b>${c.Izin}</b> · Alpa <b>${c.Alpa}</b> · Belum tercatat <b>${c.belum}</b>` + (nUbah ? ` · <span class="text-warning fw-semibold">${nUbah} perubahan belum disimpan</span>` : '');

  const matches = semuaKelas.filter(m => !q || String(m.nama).toLowerCase().includes(q) || String(m.NIS).includes(q));
  const page = pageSliceV5831('manual',matches,JSON.stringify([kelas,q]),drawManualList);
  const list = page.rows;
  if (!list.length) { box.innerHTML = emptyState('Tidak ada murid yang cocok.'); return; }
  const cell = (m, s, ef, locked) =>
    `<td class="text-center"><input type="checkbox" class="chk-status chk-${s.toLowerCase()}" ${(locked ? (s === m.status) : ef.status === s) ? 'checked' : ''} ${locked ? 'disabled' : ''} onchange="manualToggle('${esc(m.id_murid)}','${s}',this.checked)" aria-label="${s} ${esc(m.nama)}"></td>`;
  box.innerHTML = `<div class="table-wrap"><table class="data-table manual-table" style="min-width:720px">
    <thead><tr><th style="width:36px">No</th><th>Murid</th><th>Status Saat Ini</th>
      <th class="text-center th-hadir">Hadir</th><th class="text-center th-terlambat">Terlambat</th><th class="text-center th-sakit">Sakit</th><th class="text-center th-izin">Izin</th><th class="text-center th-alpa">Alpa</th><th>Keterangan</th></tr></thead>
    <tbody>${list.map((m, i) => {
      const locked = manualTerkunci(m);
      const ef = manualEfektif(m);
      const statusHtml = m.status
        ? statusChipHtml(m.status) + ` <span class="text-muted" style="font-size:.7rem;">${locked ? 'scan' : m.sumber === 'otomatis_v5' ? 'otomatis' : 'manual'}${m.jam ? ' ' + esc(m.jam) : ''}</span>`
        : '<span class="text-muted small">Belum tercatat</span>';
      const rowCls = locked || ef.status === 'Hadir' || ef.status === 'Terlambat' ? 'row-hadir' : (ef.status ? 'row-manual' : '');
      return `<tr class="${rowCls}">
        <td>${page.offset+i+1}</td>
        <td><div class="fw-semibold">${esc(m.nama)}</div><div class="text-muted" style="font-size:.72rem;">NIS ${esc(m.NIS)} · ${esc(m.kelas)}</div></td>
        <td>${statusHtml}</td>
        ${cell(m, 'Hadir', ef, locked)}${cell(m, 'Terlambat', ef, locked)}${cell(m, 'Sakit', ef, locked)}${cell(m, 'Izin', ef, locked)}${cell(m, 'Alpa', ef, locked)}
        <td><input class="form-control form-control-sm" style="min-width:140px" maxlength="200" placeholder="Keterangan" value="${esc(locked ? '' : ef.keterangan)}" ${(!ef.status || locked) ? 'disabled' : ''} oninput="manualKet('${esc(m.id_murid)}',this.value)"></td>
      </tr>`;
    }).join('')}</tbody></table></div>` + pageNavV5831(page);
}

async function simpanAbsenManual() {
  const items = manualItemsBerubah();
  if (!items.length) return showToast('Absen Manual', 'Belum ada perubahan untuk disimpan.', 'warning');
  const btn = document.getElementById('manualSaveBtn');
  const label = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const res = await callServer('simpanAbsensiManualMurid', [AppState.token, items], 60000);
  btn.disabled = false; btn.innerHTML = label;
  if (res.success) {
    showToast('Berhasil', res.message, 'success');
    await loadManualData();
    loadProgresGerbang();
  } else showToast('Gagal', res.message, 'danger');
}

// ============================================================
// LAPORAN KEHADIRAN — Siswa & Guru (Harian / Bulanan / Tahunan) → Excel & PDF
// ============================================================
const LapState = { data: null, kelasList: [], detailGuru: false };
const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';
const AUTOTABLE_URL = 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js';

const _skripSedangDimuat = Object.create(null);
function muatSkripSekali(url) {
  if (url.includes('jspdf.umd.min.js') && window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
  if (url.includes('jspdf.plugin.autotable.min.js') && window.jspdf && window.jspdf.jsPDF && typeof new window.jspdf.jsPDF().autoTable === 'function') return Promise.resolve();
  if (_skripSedangDimuat[url]) return _skripSedangDimuat[url];
  _skripSedangDimuat[url] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url; s.async = true;
    const gagal=()=>{clearTimeout(timer);delete _skripSedangDimuat[url];s.remove();reject(new Error('Gagal memuat '+url));};
    const timer=setTimeout(gagal,20000);
    s.onload=()=>{clearTimeout(timer);resolve();};
    s.onerror=gagal;
    document.head.appendChild(s);
  });
  return _skripSedangDimuat[url];
}
const VENDOR_V55={
  chart:['https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js',()=>typeof Chart!=='undefined'],
  excel:['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',()=>typeof XLSX!=='undefined'],
  scanner:['https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',()=>typeof Html5Qrcode!=='undefined'],
  barcode:['https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js',()=>typeof JsBarcode!=='undefined']
};
async function pastikanVendorV55(nama){
  const [url,siap]=VENDOR_V55[nama];
  if(!siap())await muatSkripSekali(url);
  if(!siap()){delete _skripSedangDimuat[url];throw new Error('Pustaka belum tersedia.');}
}
async function pastikanPustakaPdf() {
  if (!(window.jspdf && window.jspdf.jsPDF)) await muatSkripSekali(JSPDF_URL);
  const uji = new window.jspdf.jsPDF();
  if (typeof uji.autoTable !== 'function') await muatSkripSekali(AUTOTABLE_URL);
}

async function renderLaporan() {
  const myNav = navToken;
  const container = document.getElementById('app-container');
  const kr = await callServer('getDaftarKelasLaporan', [AppState.token]);
  if (myNav !== navToken) return;
  LapState.kelasList = kr.success ? (kr.data || []) : [];
  LapState.data = null;
  LapState.detailGuru = false;
  const hari = todayStamp(), yNow = Number(hari.slice(0, 4)), mNow = Number(hari.slice(5, 7));
  const tahun = []; for (let y = yNow; y >= yNow - 5; y--) tahun.push(y);
  container.innerHTML = `
    <div class="card-panel mb-3 no-print">
      <div class="panel-header"><h6 class="mb-0"><i class="bi bi-file-earmark-bar-graph"></i> Laporan Kehadiran</h6></div>
      <div class="row g-2 align-items-end">
        <div class="col-12 col-md-4"><label class="form-label small mb-1">Jenis laporan</label>
          <select id="lapJenis" class="form-select form-select-sm" onchange="lapUbahJenis()">
            <option value="murid">Siswa — Hadir, Terlambat, Sakit, Izin, Alpa</option>
            ${(punyaPeran(['ADM','KS','WKS']) ? '<option value="guru">Guru — Hadir, Terlambat, Sakit, Izin, Tanpa Keterangan</option>' : '')}
          </select></div>
        <div class="col-6 col-md-2"><label class="form-label small mb-1">Periode</label>
          <select id="lapPeriode" class="form-select form-select-sm" onchange="lapUbahPeriode()">
            <option value="harian">Harian</option><option value="bulanan">Bulanan</option><option value="semester">Semester (6 Bulan)</option><option value="tahunan">Tahunan</option></select></div>
        <div class="col-6 col-md-2" id="lapWrapTanggal"><label class="form-label small mb-1">Tanggal</label>
          <input type="date" id="lapTanggal" class="form-control form-control-sm" value="${hari}"></div>
        <div class="col-6 col-md-2" id="lapWrapBulan" style="display:none;"><label class="form-label small mb-1">Bulan</label>
          <select id="lapBulan" class="form-select form-select-sm">${BULAN_ID.map((b, i) => `<option value="${i + 1}" ${i + 1 === mNow ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
        <div class="col-6 col-md-2" id="lapWrapTahun" style="display:none;"><label class="form-label small mb-1">Tahun</label>
          <select id="lapTahun" class="form-select form-select-sm">${tahun.map(y => `<option>${y}</option>`).join('')}</select></div>
        <div class="col-6 col-md-2" id="lapWrapSemester" style="display:none;"><label class="form-label small mb-1">Semester</label>
          <select id="lapSemester" class="form-select form-select-sm"><option value="1" ${mNow > 6 ? 'selected' : ''}>Semester Ganjil (Jul–Des)</option><option value="2" ${mNow <= 6 ? 'selected' : ''}>Semester Genap (Jan–Jun)</option></select></div>
        <div class="col-6 col-md-2" id="lapWrapKelas"><label class="form-label small mb-1"><i class="bi bi-funnel"></i> Filter kelas</label>
          <select id="lapKelas" class="form-select form-select-sm" onchange="lapGantiKelas()"><option value="">Pilih kelas</option>${LapState.kelasList.map(k => `<option value="${esc(k)}">Kelas ${esc(k)}</option>`).join('')}</select></div>
        <div class="col-6 col-md-2" id="lapWrapStatus"><label class="form-label small mb-1">Filter status</label>
          <select id="lapStatus" class="form-select form-select-sm" onchange="drawLaporan()"></select></div>
      </div>
      <div class="d-flex flex-wrap align-items-center gap-2 mt-3">
        <button class="btn btn-primary btn-sm" id="lapBtnTampil" onclick="tampilkanLaporan()"><i class="bi bi-search"></i> Tampilkan</button>
        <button class="btn btn-ghost btn-sm" onclick="unduhLaporanExcel()"><i class="bi bi-file-earmark-excel text-success"></i> Unduh Excel</button>
        <button class="btn btn-ghost btn-sm" onclick="unduhLaporanPdf()"><i class="bi bi-file-earmark-pdf text-danger"></i> Unduh PDF</button>
        <button class="btn btn-ghost btn-sm" id="lapBtnCatat" onclick="openCatatGuruModal()" style="display:none;"><i class="bi bi-person-x"></i> Catat Guru Tidak Hadir</button>
        <div class="ms-md-auto d-flex flex-wrap gap-3">
          <div class="form-check mb-0">
            <input class="form-check-input" type="checkbox" id="lapOtomatis" checked>
            <label class="form-check-label small" for="lapOtomatis" id="lapOtomatisLabel"></label>
          </div>
        </div>
      </div>
    </div>
    <div id="lapHasil"><div class="empty-state"><i class="bi bi-file-earmark-bar-graph"></i>Pilih jenis &amp; periode, lalu klik <b>Tampilkan</b>.</div></div>`;
  lapUbahJenis();
  lapUbahPeriode();
}

function lapAlpaLabel(jenis) { return jenis === 'guru' ? 'Tanpa Keterangan' : 'Alpa'; }
function lapUbahJenis() {
  const jenis = document.getElementById('lapJenis').value;
  document.getElementById('lapWrapKelas').style.display = jenis === 'murid' ? '' : 'none';
  document.getElementById('lapWrapStatus').style.display = jenis === 'murid' ? 'none' : '';
  document.getElementById('lapBtnCatat').style.display = jenis === 'guru' ? '' : 'none';
  document.getElementById('lapStatus').innerHTML =
    `<option value="">Semua status</option><option value="Hadir">Hadir</option><option value="Terlambat">Terlambat</option><option value="Sakit">Sakit</option><option value="Izin">Izin</option>` +
    `<option value="ALPA">${jenis === 'guru' ? 'Tanpa Keterangan' : 'Alpa'}</option>`;
  document.getElementById('lapOtomatisLabel').textContent = jenis === 'guru'
    ? 'Hitung guru yang tidak tercatat sebagai Tanpa Keterangan'
    : 'Hitung murid yang tidak tercatat sebagai Alpa';
  LapState.data = null;
  LapState.detailGuru = false;
  document.getElementById('lapHasil').innerHTML = '<div class="empty-state"><i class="bi bi-file-earmark-bar-graph"></i>Klik <b>Tampilkan</b> untuk memuat laporan.</div>';
}
function lapUbahPeriode() {
  const p = document.getElementById('lapPeriode').value;
  document.getElementById('lapWrapTanggal').style.display = p === 'harian' ? '' : 'none';
  document.getElementById('lapWrapBulan').style.display = p === 'bulanan' ? '' : 'none';
  document.getElementById('lapWrapTahun').style.display = p === 'harian' ? 'none' : '';
  const wrapSemester = document.getElementById('lapWrapSemester');
  if (wrapSemester) wrapSemester.style.display = p === 'semester' ? '' : 'none';
  LapState.data = null;
  LapState.detailGuru = false;
  document.getElementById('lapHasil').innerHTML = emptyState('Klik Tampilkan untuk memuat periode baru.');
}
function lapParam() {
  const p = document.getElementById('lapPeriode').value;
  if (p === 'harian') return document.getElementById('lapTanggal').value;
  const th = document.getElementById('lapTahun').value;
  if (p === 'bulanan') return th + '-' + String(document.getElementById('lapBulan').value).padStart(2, '0');
  if (p === 'semester') return th + '-' + document.getElementById('lapSemester').value;
  return th;
}

async function tampilkanLaporan(opsiDetailGuru = null) {
  const btn = document.getElementById('lapBtnTampil');
  if (!btn || btn.dataset.loading === '1') return;
  const jenis = document.getElementById('lapJenis').value;
  const periode = document.getElementById('lapPeriode').value;
  const param = lapParam();
  if (!param) return showToast('Laporan', 'Tanggal belum dipilih.', 'warning');
  if (jenis === 'murid' && !document.getElementById('lapKelas').value) return showToast('Laporan', 'Silakan pilih kelas terlebih dahulu.', 'warning');

  LapState.data = null;
  LapState.detailGuru = false;
  const navAwal = navToken;
  btn.dataset.loading = '1';
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-inline"></span> Memuat...';
  const box = document.getElementById('lapHasil');
  const masihHalaman = () => navToken === navAwal && document.getElementById('lapBtnTampil') === btn;
  const masihPilihan = () => masihHalaman() && document.getElementById('lapJenis').value === jenis &&
    document.getElementById('lapPeriode').value === periode && lapParam() === param &&
    (jenis !== 'murid' || document.getElementById('lapKelas').value === kelasAwal);
  const kelasAwal = jenis === 'murid' ? document.getElementById('lapKelas').value : '';
  if (box) box.innerHTML = '<div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div><div class="small mt-2">Sedang menghitung laporan ' + (periode === 'tahunan' ? 'tahunan' : periode) + '...</div></div>';

  try {
    const opsi = {
      kelas: kelasAwal,
      otomatis: document.getElementById('lapOtomatis').checked,
      // Rekap tetap menghitung semua status. Hanya baris detail yang dipilih.
      sertakanHadir: jenis === 'guru' && opsiDetailGuru ? opsiDetailGuru.sertakanHadir === true : periode === 'harian'
    };
    // Laporan tahunan memerlukan pemrosesan lebih banyak data.
    const batasTunggu = periode === 'tahunan' ? 180000 : 90000;
    const res = await callServer('getLaporanKehadiran', [AppState.token, jenis, periode, param, opsi], batasTunggu);
    if (!masihPilihan()) {
      if (masihHalaman() && box) box.innerHTML = emptyState('Klik Tampilkan untuk memuat pilihan terbaru.');
      return;
    }
    if (!res || !res.success) {
      const pesan = res && res.message ? res.message : 'Server tidak mengembalikan data laporan.';
      if (box) box.innerHTML = '<div class="alert alert-danger"><b>Laporan gagal dimuat.</b><br>' + esc(pesan) + '</div>';
      showToast('Gagal memuat laporan', pesan, 'danger');
      return;
    }
    if (!res.data || !res.data.meta || !Array.isArray(res.data.rekap) || !Array.isArray(res.data.rows)) {
      throw new Error('Format data laporan dari server tidak lengkap. Periksa fungsi getLaporanKehadiran pada Kode.gs.');
    }
    LapState.data = res.data;
    LapState.detailGuru = jenis === 'guru' && !!opsiDetailGuru;
    drawLaporan();
  } catch (e) {
    if (!masihPilihan()) {
      if (masihHalaman() && box) box.innerHTML = emptyState('Klik Tampilkan untuk memuat pilihan terbaru.');
      return;
    }
    console.error('[SIMGURU] tampilkanLaporan:', e);
    const pesan = e && e.message ? e.message : 'Terjadi kesalahan saat menampilkan laporan.';
    if (box) box.innerHTML = '<div class="alert alert-danger"><b>Terjadi kesalahan saat menampilkan laporan.</b><br>' + esc(pesan) + '</div>';
    showToast('Laporan', pesan, 'danger');
  } finally {
    const b2 = document.getElementById('lapBtnTampil');
    if (masihHalaman() && b2) {
      b2.disabled = false;
      b2.dataset.loading = '0';
      b2.innerHTML = '<i class="bi bi-search"></i> Tampilkan';
    }
  }
}

function lapKolomDetail(jenis) {
  return jenis === 'murid'
    ? [{ h: 'Tanggal', k: 'tanggal', w: 12 }, { h: 'Nama Siswa', k: 'nama', w: 30 }, { h: 'NIS', k: 'info', w: 14 }, { h: 'Kelas', k: 'kelas', w: 10 }, { h: 'Masuk', k: 'jam', w: 8 }, { h: 'Pulang', k: 'pulang', w: 8 }, { h: 'Status', k: 'status', w: 12 }, { h: 'Keterangan', k: 'keterangan', w: 30 }]
    : [{ h: 'Tanggal', k: 'tanggal', w: 12 }, { h: 'Nama Guru', k: 'nama', w: 32 }, { h: 'NIP', k: 'info', w: 22 }, { h: 'Masuk', k: 'jam', w: 8 }, { h: 'Pulang', k: 'pulang', w: 8 }, { h: 'Status', k: 'status', w: 18 }, { h: 'Keterangan', k: 'keterangan', w: 26 }, { h: 'Lampiran', k: 'lampiran', w: 10 }];
}
function lapKolomRekap(jenis) {
  const alpa = lapAlpaLabel(jenis);
  const angka = [{ h: 'Hadir', k: 'hadir', w: 8 }, { h: 'Terlambat', k: 'terlambat', w: 11 }, { h: 'Sakit', k: 'sakit', w: 8 }, { h: 'Izin', k: 'izin', w: 8 }, { h: alpa, k: 'alpa', w: 10 }, { h: jenis === 'murid' ? 'Total S+I+A' : 'Total Tdk Hadir', k: 'totalSIA', w: 13 }, { h: '% Hadir', k: 'persenTxt', w: 9 }];
  return jenis === 'murid'
    ? [{ h: 'Nama Siswa', k: 'nama', w: 30 }, { h: 'NIS', k: 'info', w: 14 }, { h: 'Kelas', k: 'kelas', w: 10 }].concat(angka)
    : [{ h: 'Nama Guru', k: 'nama', w: 32 }, { h: 'NIP', k: 'info', w: 22 }].concat(angka.slice(0, 5).map(c => c.k === 'alpa' ? { ...c, w: 21 } : c));
}
const LAP_KOLOM_TEKS = ['nama', 'info', 'kelas', 'persenTxt'];
function lapJudul(d) {
  return d.meta.jenis === 'murid' ? 'LAPORAN KEHADIRAN SISWA' : 'LAPORAN KEHADIRAN GURU';
}

// ── Filter kelas (khusus laporan siswa) ──
// Jika laporan dimuat untuk "Semua kelas", pergantian kelas difilter langsung di browser
// (tanpa memanggil server). Jika dimuat untuk satu kelas, laporan dimuat ulang.
function lapKelasAktif() {
  const d = LapState.data;
  if (!d || d.meta.jenis !== 'murid') return '';
  if (d.meta.kelas) return d.meta.kelas;
  const sel = document.getElementById('lapKelas');
  return sel ? sel.value : '';
}
function lapGantiKelas() {
  const d = LapState.data;
  if (!d || d.meta.jenis !== 'murid') return;
  const pilih = document.getElementById('lapKelas').value;
  if (d.meta.kelas && d.meta.kelas !== pilih) {
    LapState.data = null;
    const box = document.getElementById('lapHasil');
    if (box) box.innerHTML = pilih
      ? '<div class="empty-state">Klik <b>Tampilkan</b> untuk memuat rekap kelas yang dipilih.</div>'
      : '<div class="alert alert-info">Silakan pilih satu kelas, lalu klik Tampilkan.</div>';
    if (pilih) return tampilkanLaporan();
    return;
  }
  drawLaporan();
}
function lapPilihKelas(k) {
  const sel = document.getElementById('lapKelas');
  if (!sel) return;
  if (k && !Array.from(sel.options).some(o => o.value === k)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(k)}">Kelas ${esc(k)}</option>`);
  sel.value = k;
  lapGantiKelas();
}
function lapDaftarKelasData() {
  const d = LapState.data;
  const set = {};
  (d ? d.rekap : []).forEach(r => { if (r.kelas) set[r.kelas] = true; });
  return Object.keys(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
}
/** Ringkasan dihitung ulang dari daftar rekap (agar ikut filter kelas). */
function lapHitungRingkas(rekap, hariEfektif) {
  const s = { hadir: 0, terlambat: 0, sakit: 0, izin: 0, alpa: 0, jumlahOrang: rekap.length, hariEfektif: hariEfektif };
  rekap.forEach(r => { s.hadir += r.hadir; s.terlambat += r.terlambat; s.sakit += r.sakit; s.izin += r.izin; s.alpa += r.alpa; });
  s.persenHadir = (rekap.length && hariEfektif) ? Math.min(100, Math.round((s.hadir + s.terlambat) / (rekap.length * hariEfektif) * 100)) : 0;
  return s;
}
/** Rekap per kelas: jumlah siswa, Hadir, Terlambat, Sakit, Izin, Alpa, % hadir. */
function lapRekapPerKelas(rekap, hariEfektif) {
  const g = {};
  rekap.forEach(r => { const k = r.kelas || '(Tanpa kelas)'; (g[k] = g[k] || []).push(r); });
  return Object.keys(g).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map(k => {
    const s = lapHitungRingkas(g[k], hariEfektif);
    return { kelas: k, siswa: s.jumlahOrang, hadir: s.hadir, terlambat: s.terlambat, sakit: s.sakit, izin: s.izin, alpa: s.alpa, totalSIA: s.sakit + s.izin + s.alpa, persenTxt: hariEfektif ? s.persenHadir + '%' : '-' };
  });
}
const LAP_KOLOM_KELAS = [{ h: 'Kelas', k: 'kelas' }, { h: 'Jml Siswa', k: 'siswa' }, { h: 'Hadir', k: 'hadir' }, { h: 'Terlambat', k: 'terlambat' },
  { h: 'Sakit', k: 'sakit' }, { h: 'Izin', k: 'izin' }, { h: 'Alpa', k: 'alpa' }, { h: 'Total S+I+A', k: 'totalSIA' }, { h: '% Hadir', k: 'persenTxt' }];

function lapNamaFile(d, ext) {
  const j = d.meta.jenis === 'murid' ? 'Siswa' : 'Guru';
  const p = d.meta.periode === 'semester' ? (String(d.meta.param).endsWith('-1') ? 'Semester_Ganjil' : 'Semester_Genap') : { harian: 'Harian', bulanan: 'Bulanan', tahunan: 'Tahunan' }[d.meta.periode];
  const k = lapKelasAktif();
  return `Laporan_${j}_${p}_${d.meta.param}${k ? '_Kelas_' + String(k).replace(/[^\w\-]+/g, '_') : ''}.${ext}`;
}
function lapFilter() {
  const d = LapState.data;
  const f = (document.getElementById('lapStatus') || {}).value || '';
  const kelas = lapKelasAktif();
  const cocok = st => !f || (f === 'ALPA' ? (st === 'Alpa' || st === 'Tanpa Keterangan') : st === f);
  const key = { Hadir: 'hadir', Terlambat: 'terlambat', Sakit: 'sakit', Izin: 'izin', ALPA: 'alpa' }[f];
  const rekapKelas = d.rekap.filter(r => !kelas || r.kelas === kelas).map(r => Object.assign({}, r, { totalSIA: r.sakit + r.izin + r.alpa }));
  const rekapTampil = rekapKelas.filter(r => !f || r[key] > 0);
  return {
    filter: f, kelas: kelas,
    ringkas: lapHitungRingkas(d.meta.jenis === 'guru' ? rekapTampil : rekapKelas, d.ringkasan.hariEfektif),
    perKelas: (d.meta.jenis === 'murid' && !kelas) ? lapRekapPerKelas(d.rekap, d.ringkasan.hariEfektif) : [],
    rows: d.rows.filter(r => (!kelas || r.kelas === kelas) && cocok(r.status)),
    rekap: rekapTampil
  };
}
/** Baris JUMLAH untuk tabel rekap per siswa/guru (sejajar dengan kolom kolR). */
function lapBarisTotal(kolR, rekap, hariEfektif) {
  const s = lapHitungRingkas(rekap, hariEfektif);
  return kolR.map((c, i) => {
    if (i === 0) return 'JUMLAH';
    if (['hadir', 'terlambat', 'sakit', 'izin', 'alpa'].indexOf(c.k) !== -1) return s[c.k];
    if (c.k === 'totalSIA') return s.sakit + s.izin + s.alpa;
    if (c.k === 'persenTxt') return hariEfektif ? s.persenHadir + '%' : '-';
    return '';
  });
}
function lapCell(r, k) { return r[k] === undefined || r[k] === null ? '' : String(r[k]); }
function lapRingkasTeks(d, s) {
  const m = d.meta;
  if (m.jenis === 'guru') return `Hadir: ${s.hadir}   Terlambat: ${s.terlambat}   Sakit: ${s.sakit}   Izin: ${s.izin}   Tanpa Keterangan: ${s.alpa}`;
  return `Hadir: ${s.hadir}   Terlambat: ${s.terlambat}   Sakit: ${s.sakit}   Izin: ${s.izin}   ${lapAlpaLabel(m.jenis)}: ${s.alpa}   |   ${s.jumlahOrang} ${m.jenis === 'murid' ? 'siswa' : 'guru'} · ${s.hariEfektif} hari efektif · kehadiran ${s.persenHadir}%`;
}

function lapToggleDetailGuru() {
  if (!LapState.data || LapState.data.meta.jenis !== 'guru') return;
  LapState.detailGuru = !LapState.detailGuru;
  drawLaporan();
  const tombol = document.getElementById('lapToggleDetailGuru');
  if (tombol && tombol.focus) tombol.focus();
}
function lapGantiSertakanHadirGuru(checked) {
  const d = LapState.data;
  if (!d || d.meta.jenis !== 'guru' || !LapState.detailGuru) return;
  if (d.meta.periode !== document.getElementById('lapPeriode').value || String(d.meta.param) !== lapParam()) {
    drawLaporan();
    return showToast('Laporan', 'Klik Tampilkan setelah mengubah periode.', 'warning');
  }
  return tampilkanLaporan({ sertakanHadir: checked === true });
}
function lapFilterGuruTeks(f) {
  return f ? 'Filter: ' + (f === 'ALPA' ? 'Tanpa Keterangan' : f) : '';
}
function lapKeteranganDetailGuru(d) {
  const catatan = [d.meta.sertakanHadir ? 'Detail mencakup baris Hadir.' : 'Detail tidak menyertakan baris Hadir.'];
  if (d.terpotong) catatan.push('Data detail dibatasi 6.000 baris pertama sebelum filter status; rekap tetap lengkap.');
  return catatan.join(' ');
}

function drawLaporan() {
  const box = document.getElementById('lapHasil');
  if (!box) return;
  const d = LapState.data;
  if (!d) return;
  const m = d.meta, alpa = lapAlpaLabel(m.jenis);
  const { filter, kelas, ringkas: s, perKelas, rows, rekap } = lapFilter();
  const kolD = lapKolomDetail(m.jenis), kolR = lapKolomRekap(m.jenis);
  const sig=JSON.stringify([m.jenis,m.periode,m.param,kelas,filter,m.sertakanHadir]);
  const pRekap=pageSliceV5831('lap-rekap',rekap,sig,drawLaporan);
  // Tampilan laporan siswa: hanya kelas yang dipilih dan rekap per siswa.
  if (m.jenis === 'murid') {
    if (!kelas) {
      box.innerHTML = '<div class="alert alert-info">Pilih satu kelas, lalu klik Tampilkan untuk melihat rekap kehadiran per siswa.</div>';
      return;
    }
    box.innerHTML = `
      <div class="card-panel">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
          <div><h6 class="mb-1">${esc(lapJudul(d))}</h6><div class="text-secondary small">${esc(m.label)} · <b>Kelas ${esc(kelas)}</b> · ${s.hariEfektif} hari efektif</div></div>
          <div class="d-flex flex-wrap gap-2">
            <span class="chip-status chip-hadir">Hadir ${s.hadir}</span><span class="chip-status chip-terlambat">Terlambat ${s.terlambat}</span>
            <span class="chip-status chip-sakit">Sakit ${s.sakit}</span><span class="chip-status chip-izin">Izin ${s.izin}</span>
            <span class="chip-status chip-alpa">Alpa ${s.alpa}</span><span class="chip-status chip-netral">${s.jumlahOrang} siswa · ${s.persenHadir}% hadir</span>
          </div>
        </div>
        <h6 class="mb-2">Rekap Kehadiran Per Siswa <span class="text-muted small">(${rekap.length} siswa)</span></h6>
        <div class="table-wrap"><table class="data-table" style="min-width:760px">
          <thead><tr><th>No</th>${kolR.map(c => `<th>${esc(c.h)}</th>`).join('')}</tr></thead>
          <tbody>${rekap.length ? pRekap.rows.map((r,i)=>`<tr><td>${pRekap.offset+i+1}</td>${kolR.map(c=>`<td>${esc(lapCell(r,c.k))}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${kolR.length+1}" class="text-center text-muted py-3">Tidak ada data siswa pada kelas ini.</td></tr>`}</tbody>
          ${rekap.length ? `<tfoot><tr class="fw-bold" style="background:var(--bg-card-hover)"><td></td>${lapBarisTotal(kolR,rekap,d.ringkasan.hariEfektif).map(v=>`<td>${esc(v)}</td>`).join('')}</tr></tfoot>` : ''}
        </table></div>${pageNavV5831(pRekap)}
        <div class="small text-muted mt-2">Dicetak oleh ${esc(m.dicetakOleh)} · ${esc(m.dicetakPada)} WIB.</div>
      </div>`;
    return;
  }
  const detailTerbuka = LapState.detailGuru === true;
  // Render baris tanggal hanya jika detail dibuka, bukan sekadar disembunyikan lewat CSS.
  let detailHtml = '';
  if (detailTerbuka) {
    const bisaLampiran = bolehLihatSemuaLampiran();
    const pDetail=pageSliceV5831('lap-detail',rows,sig,drawLaporan);
    const detailCell = (r, c) => {
      if (c.k === 'status') return statusChipHtml(r.status);
      if (c.k === 'tanggal') return esc(fmtTgl(r.tanggal));
      if (c.k === 'lampiran') return r.absensiId && bisaLampiran
        ? `<button class="btn btn-link btn-sm p-0" onclick="bukaLampiranGuru('${esc(r.absensiId)}')"><i class="bi bi-paperclip"></i> Lihat</button>`
        : (r.lampiran ? 'Ada' : '<span class="text-muted">-</span>');
      return esc(lapCell(r, c.k));
    };
    detailHtml = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h6 class="mb-0">Detail Kehadiran <span class="text-muted small">(${rows.length} baris)</span></h6>
        <div class="form-check no-print mb-0">
          <input class="form-check-input" type="checkbox" id="lapSertakanHadir" ${m.sertakanHadir ? 'checked' : ''} onchange="lapGantiSertakanHadirGuru(this.checked)">
          <label class="form-check-label small" for="lapSertakanHadir">Sertakan baris Hadir</label>
        </div>
      </div>
      ${!m.sertakanHadir ? '<div class="small text-muted mb-2">Centang Sertakan baris Hadir untuk memuat catatan Hadir juga.</div>' : ''}
      ${d.terpotong ? '<div class="alert alert-warning py-2 small">Data detail dibatasi 6.000 baris pertama sebelum filter status. Rekap tetap lengkap — persempit periode atau nonaktifkan Sertakan baris Hadir.</div>' : ''}
      <div class="table-wrap"><table class="data-table" style="min-width:680px">
        <thead><tr><th>No</th>${kolD.map(c => `<th>${esc(c.h)}</th>`).join('')}</tr></thead>
        <tbody>${rows.length ? pDetail.rows.map((r, i) => `<tr><td>${pDetail.offset+i+1}</td>${kolD.map(c => `<td>${detailCell(r, c)}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${kolD.length + 1}" class="text-center text-muted py-4">Tidak ada detail yang sesuai.</td></tr>`}</tbody>
      </table></div>
      ${pageNavV5831(pDetail)}`;
  }
  box.innerHTML = `
    <div class="card-panel">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div><h6 class="mb-1">${esc(lapJudul(d))}</h6>
          <div class="text-secondary small">${esc(m.label)} · ${s.hariEfektif} hari efektif</div></div>
        <div class="d-flex flex-wrap gap-2">
          <span class="chip-status chip-hadir"><span class="dot-lead"></span>Hadir ${s.hadir}</span>
          <span class="chip-status chip-terlambat"><span class="dot-lead"></span>Terlambat ${s.terlambat}</span>
          <span class="chip-status chip-sakit"><span class="dot-lead"></span>Sakit ${s.sakit}</span>
          <span class="chip-status chip-izin"><span class="dot-lead"></span>Izin ${s.izin}</span>
          <span class="chip-status chip-alpa"><span class="dot-lead"></span>Tanpa Keterangan ${s.alpa}</span>
        </div>
      </div>
      <h6 class="mb-2">Rekap Kehadiran Per Guru <span class="text-muted small">(${rekap.length} guru)</span></h6>
      ${filter ? `<div class="text-muted small mb-2">${esc(lapFilterGuruTeks(filter))} · total dihitung dari guru yang ditampilkan.</div>` : ''}
      <div class="table-wrap"><table class="data-table" style="min-width:720px">
        <thead><tr><th>No</th>${kolR.map(c => `<th class="${['nama','info'].includes(c.k) ? '' : 'text-center'}">${esc(c.h)}</th>`).join('')}</tr></thead>
        <tbody>${rekap.length ? pRekap.rows.map((r, i) => `<tr><td>${pRekap.offset+i+1}</td>${kolR.map(c => `<td class="${['nama','info'].includes(c.k) ? (c.k === 'nama' ? 'fw-semibold' : '') : 'text-center'}">${esc(lapCell(r, c.k))}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${kolR.length + 1}" class="text-center text-muted py-3">Tidak ada guru yang sesuai.</td></tr>`}</tbody>
        <tfoot><tr class="fw-bold" style="background:var(--bg-card-hover)"><td></td>${lapBarisTotal(kolR, rekap, d.ringkasan.hariEfektif).map((v,i) => `<td class="${i > 1 ? 'text-center' : ''}">${esc(v)}</td>`).join('')}</tr></tfoot>
      </table></div>${pageNavV5831(pRekap)}
      <div class="d-flex flex-wrap align-items-center gap-2 mt-3 no-print">
        <button class="btn btn-ghost btn-sm" type="button" id="lapToggleDetailGuru" aria-expanded="${detailTerbuka}" aria-controls="lapDetailGuru" onclick="lapToggleDetailGuru()">
          <i class="bi bi-chevron-${detailTerbuka ? 'up' : 'down'}"></i> ${detailTerbuka ? 'Sembunyikan Detail' : 'Tampilkan Detail'}
        </button>
        <span class="small text-muted">Excel/PDF: ${detailTerbuka ? 'rekap dan detail' : 'rekap saja'}</span>
      </div>
      <div id="lapDetailGuru" ${detailTerbuka ? 'class="mt-3"' : 'hidden'}>${detailHtml}</div>
      <div class="small text-muted mt-2">Dicetak oleh ${esc(m.dicetakOleh)} · ${esc(m.dicetakPada)} WIB${m.otomatis ? ' · termasuk hitungan otomatis Tanpa Keterangan pada hari sekolah aktif' : ''}.</div>
    </div>`;
}

async function unduhLaporanExcel() {
  if (LapState.data && (LapState.data.meta.periode !== document.getElementById('lapPeriode').value || String(LapState.data.meta.param) !== lapParam())) return showToast('Laporan', 'Klik Tampilkan setelah mengubah periode.', 'warning');
  const d = LapState.data;
  if (!d) return showToast('Laporan', 'Tampilkan laporan terlebih dahulu.', 'warning');
  if (!(await excelReady())) return;
  if (LapState.data !== d) return showToast('Laporan', 'Laporan berubah. Silakan unduh kembali.', 'warning');
  const { rows, rekap, kelas, ringkas: s, filter } = lapFilter();
  const m = d.meta, alpa = lapAlpaLabel(m.jenis);
  const kolD = lapKolomDetail(m.jenis), kolR = lapKolomRekap(m.jenis);
  if (m.jenis === 'murid') {
    if (!kelas) return showToast('Excel', 'Pilih kelas terlebih dahulu.', 'warning');
    const kopS = [[String(m.sekolah).toUpperCase()], [m.alamat || ''], [lapJudul(d)], ['Periode: ' + m.label + ' | Kelas: ' + kelas], ['Dicetak oleh: ' + m.dicetakOleh + ' | ' + m.dicetakPada + ' WIB'], [], ['No'].concat(kolR.map(c => c.h))];
    rekap.forEach((r,i)=>kopS.push([i+1].concat(kolR.map(c=>LAP_KOLOM_TEKS.indexOf(c.k)!==-1?lapCell(r,c.k):r[c.k]))));
    if (rekap.length) kopS.push([''].concat(lapBarisTotal(kolR,rekap,d.ringkasan.hariEfektif)));
    const wsS = XLSX.utils.aoa_to_sheet(kopS);
    wsS['!cols'] = [{wch:5}].concat(kolR.map(c=>({wch:c.w})));
    const wbS = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wbS,wsS,'Rekap Per Siswa');
    XLSX.writeFile(wbS,lapNamaFile(d,'xlsx')); showToast('Excel','Rekap kehadiran siswa berhasil diunduh.','success'); return;
  }
  const kop = [[String(m.sekolah).toUpperCase()], [m.alamat || ''], [lapJudul(d)],
    ['Periode: ' + m.label + ' | ' + s.hariEfektif + ' hari efektif'],
    ['Dicetak oleh: ' + m.dicetakOleh + ' | ' + m.dicetakPada + ' WIB']];
  if (lapFilterGuruTeks(filter)) kop.push([lapFilterGuruTeks(filter)]);
  const buatSheet = (kopSheet, kolom, isi) => {
    const ws = XLSX.utils.aoa_to_sheet(kopSheet.concat([[], ['No'].concat(kolom.map(c => c.h))], isi));
    ws['!cols'] = [{ wch: 5 }].concat(kolom.map(c => ({ wch: c.w })));
    ws['!merges'] = kopSheet.map((_, i) => ({ s: { r: i, c: 0 }, e: { r: i, c: kolom.length } }));
    return ws;
  };
  const isiRekap = rekap.map((r, i) => [i + 1].concat(kolR.map(c => LAP_KOLOM_TEKS.includes(c.k) ? lapCell(r, c.k) : r[c.k])));
  isiRekap.push([''].concat(lapBarisTotal(kolR, rekap, d.ringkasan.hariEfektif)));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buatSheet(kop, kolR, isiRekap), 'Rekap Per Guru');
  if (LapState.detailGuru) {
    const isiDetail = rows.map((r, i) => [i + 1].concat(kolD.map(c => c.k === 'tanggal' ? fmtTgl(r.tanggal) : lapCell(r, c.k))));
    XLSX.utils.book_append_sheet(wb, buatSheet(kop.concat([[lapKeteranganDetailGuru(d)]]), kolD, isiDetail), 'Detail');
  }
  XLSX.writeFile(wb, lapNamaFile(d, 'xlsx'));
  showToast('Excel', 'Laporan berhasil diunduh.', 'success');
}

async function unduhLaporanPdf() {
  if (LapState.data && (LapState.data.meta.periode !== document.getElementById('lapPeriode').value || String(LapState.data.meta.param) !== lapParam())) return showToast('Laporan', 'Klik Tampilkan setelah mengubah periode.', 'warning');
  const d = LapState.data;
  if (!d) return showToast('Laporan', 'Tampilkan laporan terlebih dahulu.', 'warning');
  try { await pastikanPustakaPdf(); }
  catch (e) { return showToast('PDF', 'Pustaka PDF gagal dimuat. Periksa koneksi internet lalu coba lagi.', 'danger'); }
  if (LapState.data !== d) return showToast('Laporan', 'Laporan berubah. Silakan unduh kembali.', 'warning');
  const { rows, rekap, kelas, ringkas, filter } = lapFilter();
  const m = d.meta;
  const kolD = lapKolomDetail(m.jenis), kolR = lapKolomRekap(m.jenis);
  if (m.jenis === 'murid') {
    if (!kelas) return showToast('PDF', 'Pilih kelas terlebih dahulu.', 'warning');
    const docS = new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
    const WS = docS.internal.pageSize.getWidth(), HS = docS.internal.pageSize.getHeight();
    const logoS = AppState.logoSrc || '', fmtS = /^data:image\/png/.test(logoS)?'PNG':/^data:image\/jpe?g/.test(logoS)?'JPEG':'';
    if(fmtS){try{docS.addImage(logoS,fmtS,14,4,15,15);}catch(e){}}
    docS.setFont('helvetica','bold');docS.setFontSize(13);docS.text(String(m.sekolah).toUpperCase(),WS/2,12,{align:'center'});
    docS.setFont('helvetica','normal');docS.setFontSize(9);docS.text(m.alamat||'',WS/2,17,{align:'center'});docS.line(14,21,WS-14,21);
    docS.setFont('helvetica','bold');docS.setFontSize(11);docS.text(lapJudul(d),WS/2,28,{align:'center'});
    docS.setFont('helvetica','normal');docS.setFontSize(9);docS.text('Periode: '+m.label+' | Kelas: '+kelas,WS/2,34,{align:'center'});
    docS.autoTable({startY:40,margin:{left:14,right:14},styles:{fontSize:8,cellPadding:1.6},headStyles:{fillColor:[30,94,255]},alternateRowStyles:{fillColor:[245,247,250]},head:[['No'].concat(kolR.map(c=>c.h))],body:rekap.map((r,i)=>[i+1].concat(kolR.map(c=>lapCell(r,c.k)))),foot:rekap.length?[[''].concat(lapBarisTotal(kolR,rekap,d.ringkasan.hariEfektif))]:[],footStyles:{fillColor:[226,232,240],textColor:[15,23,42],fontStyle:'bold'}});
    const nS=docS.getNumberOfPages();for(let i=1;i<=nS;i++){docS.setPage(i);docS.setFont('helvetica','normal');docS.setFontSize(8);docS.setTextColor(110);docS.text('Dicetak oleh '+m.dicetakOleh+' - '+m.dicetakPada+' WIB',14,HS-7);docS.text('Halaman '+i+' dari '+nS,WS-14,HS-7,{align:'right'});}
    docS.save(lapNamaFile(d,'pdf'));showToast('PDF','Rekap kehadiran siswa berhasil diunduh.','success');return;
  }
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();

  // Kop: logo sekolah (jika ada) + nama & alamat
  const logo = AppState.logoSrc || '';
  const fmtLogo = /^data:image\/png/.test(logo) ? 'PNG' : /^data:image\/jpe?g/.test(logo) ? 'JPEG' : '';
  if (fmtLogo) { try { doc.addImage(logo, fmtLogo, 14, 4, 15, 15); } catch (e) { /* logo tidak wajib */ } }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(String(m.sekolah).toUpperCase(), W / 2, 12, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(m.alamat || '', W / 2, 17, { align: 'center' });
  doc.setLineWidth(0.5); doc.line(14, 21, W - 14, 21);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(lapJudul(d), W / 2, 28, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text('Periode: ' + m.label + ' | ' + ringkas.hariEfektif + ' hari efektif', W / 2, 33, { align: 'center' });
  doc.text(lapRingkasTeks(d, ringkas), W / 2, 38, { align: 'center' });

  const warna = { Hadir: [4, 120, 87], Terlambat: [180, 83, 9], Sakit: [29, 78, 216], Izin: [67, 56, 202], Alpa: [185, 28, 28], 'Tanpa Keterangan': [185, 28, 28] };
  let y = 43;
  if (filter) {
    doc.text(lapFilterGuruTeks(filter), 14, y);
    y += 5;
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Rekap per guru', 14, y + 2);
  doc.autoTable({
    startY: y + 4, margin: { left: 14, right: 14, bottom: 14 }, styles: { fontSize: 8, cellPadding: 1.6 },
    headStyles: { fillColor: [30, 94, 255] }, alternateRowStyles: { fillColor: [245, 247, 250] },
    head: [['No'].concat(kolR.map(c => c.h))],
    body: rekap.map((r, i) => [i + 1].concat(kolR.map(c => lapCell(r, c.k)))),
    foot: [[''].concat(lapBarisTotal(kolR, rekap, d.ringkasan.hariEfektif))],
    footStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' }
  });
  if (LapState.detailGuru) {
    // Start detail on a new page so its heading and notes cannot overlap recap/footer.
    doc.addPage();
    y = 16;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    doc.text('Detail Kehadiran Guru (' + rows.length + ' baris)', 14, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    const catatan = doc.splitTextToSize(lapKeteranganDetailGuru(d), W - 28);
    doc.text(catatan, 14, y + 6);
    y += 12 + catatan.length * 4;
    if (!rows.length) {
      doc.text('Tidak ada detail yang sesuai.', 14, y);
    } else {
      const idxStatus = kolD.findIndex(c => c.k === 'status') + 1;
      doc.autoTable({
        startY: y, margin: { left: 14, right: 14, bottom: 14 }, styles: { fontSize: 8, cellPadding: 1.6 },
        headStyles: { fillColor: [30, 94, 255] }, alternateRowStyles: { fillColor: [245, 247, 250] },
        head: [['No'].concat(kolD.map(c => c.h))],
        body: rows.map((r, i) => [i + 1].concat(kolD.map(c => c.k === 'tanggal' ? fmtTgl(r.tanggal) : lapCell(r, c.k)))),
        didParseCell: h => {
          if (h.section === 'body' && h.column.index === idxStatus && warna[h.cell.raw]) {
            h.cell.styles.textColor = warna[h.cell.raw]; h.cell.styles.fontStyle = 'bold';
          }
        }
      });
    }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110);
    doc.text('Dicetak oleh ' + m.dicetakOleh + ' - ' + m.dicetakPada + ' WIB', 14, H - 7);
    doc.text('Halaman ' + i + ' dari ' + n, W - 14, H - 7, { align: 'right' });
  }
  doc.save(lapNamaFile(d, 'pdf'));
  showToast('PDF', 'Laporan berhasil diunduh.', 'success');
}


// ============================================================
// PELANGGARAN SISWA — catat pelanggaran & poin
// ============================================================
defineCrud('JenisPelanggaran', {
  title: 'Jenis Pelanggaran & Poin', icon: 'bi-list-check',
  columns: [{ key: 'nama_pelanggaran', label: 'Pelanggaran' }, { key: 'kategori', label: 'Kategori' }, { key: 'poin', label: 'Poin' }, { key: 'status_aktif', label: 'Status' }, { key: 'pemicu_otomatis', label: 'Pemicu otomatis' }],
  formFields: [
    { key: 'nama_pelanggaran', label: 'Nama Pelanggaran', required: true },
    { key: 'kategori', label: 'Kategori', type: 'select', options: ['Ringan', 'Sedang', 'Berat'] },
    { key: 'poin', label: 'Poin', required: true },
    { key: 'pemicu_otomatis', label: 'Pemicu otomatis (kosong = cocokkan nama)', type: 'select', pilih: true, options: ['Manual', 'Terlambat masuk sekolah', 'Alpa', 'Piket zonasi', 'Piket kelas'] },
    { key: 'status_aktif', label: 'Status', type: 'select', options: ['Aktif', 'Nonaktif'] }
  ]
});
const PelState = { data: null, filterKelas: '', cari: '' };
function kategoriChip(k) {
  const cls = k === 'Berat' ? 'alpa' : k === 'Sedang' ? 'terlambat' : 'izin';
  return `<span class="chip-status chip-${cls}">${esc(k || '-')}</span>`;
}
function bolehKelolaJenisPel() { return punyaPeran(['ADM', 'KS', 'WKS', 'BK']); }

function renderPelanggaran() {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="row g-3">
      <div class="col-lg-5">
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-exclamation-octagon text-danger"></i> Catat Pelanggaran</h6></div>
          <div id="pelForm">${spinnerHtml()}</div>
        </div>
      </div>
      <div class="col-lg-7">
        <div class="card-panel mb-3">
          <div class="panel-header d-flex flex-wrap gap-2 justify-content-between align-items-center">
            <h6 class="mb-0"><i class="bi bi-clock-history"></i> Riwayat Pelanggaran</h6>
            <div class="d-flex gap-2 flex-wrap">
              <select id="pelFilterKelas" class="form-select form-select-sm" style="width:140px" onchange="PelState.filterKelas=this.value;drawRiwayatPel()"><option value="">Semua kelas</option></select>
              <input id="pelCari" class="form-control form-control-sm" style="width:180px" placeholder="Cari nama / pelanggaran..." oninput="PelState.cari=this.value;drawRiwayatPel()">
            </div>
          </div>
          <div id="pelRiwayat">${spinnerHtml()}</div>
        </div>
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-trophy"></i> Poin Pembinaan Tertinggi</h6></div>
          <div id="pelTop"></div>
        </div>
      </div>
      <div class="col-12" id="pelAutoInfo"></div>
      ${bolehKelolaJenisPel() ? '<div class="col-12"><div id="crudPanel-JenisPelanggaran"></div></div>' : ''}
    </div>`;
  loadPelanggaranData();
}

async function loadPelanggaranData(pertahankanForm) {
  const myNav = navToken;
  const res = await callServer('getDataPelanggaran', [AppState.token]);
  if (myNav !== navToken) return;
  if (!res.success) {
    const f = document.getElementById('pelForm'); if (f) f.innerHTML = emptyState(res.message);
    const r = document.getElementById('pelRiwayat'); if (r) r.innerHTML = '';
    return;
  }
  PelState.data = res.data;
  const ai = document.getElementById('pelAutoInfo'); if (ai) ai.innerHTML = autoInfoHtmlV5(res.data.otomatis);
  const kelas = [...new Set(res.data.murid.map(m => m.kelas).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  PelState.kelasList = kelas;
  const fk = document.getElementById('pelFilterKelas');
  if (fk) fk.innerHTML = '<option value="">Semua kelas</option>' + kelas.map(k => `<option ${k === PelState.filterKelas ? 'selected' : ''}>${esc(k)}</option>`).join('');
  if (!pertahankanForm || !document.getElementById('pelSiswa')) drawFormPel();
  else { pelIsiJenis(); pelInfoSiswa(); }
  drawRiwayatPel();
  drawTopPel();
  if (bolehKelolaJenisPel() && document.getElementById('crudPanel-JenisPelanggaran') && !document.getElementById('crudTable-JenisPelanggaran')) {
    renderGenericCrud('JenisPelanggaran', 'crudPanel-JenisPelanggaran');
  }
}

function drawFormPel() {
  const box = document.getElementById('pelForm');
  if (!box || !PelState.data) return;
  box.innerHTML = `
    <div class="mb-2"><label class="form-label small mb-1">Kelas</label>
      <select id="pelKelas" class="form-select form-select-sm" onchange="pelIsiSiswa()"><option value="">— Pilih kelas —</option>${PelState.kelasList.map(k => `<option>${esc(k)}</option>`).join('')}</select></div>
    <div class="mb-2"><label class="form-label small mb-1">Siswa</label>
      <input id="pelCariSiswa" class="form-control form-control-sm mb-1" placeholder="Ketik nama / NIS untuk mencari..." oninput="pelIsiSiswa()">
      <select id="pelSiswa" class="form-select form-select-sm" onchange="pelInfoSiswa()"></select>
      <div id="pelInfoSiswa" class="small mt-1"></div></div>
    <div class="mb-2"><label class="form-label small mb-1">Tanggal</label>
      <input type="date" id="pelTanggal" class="form-control form-control-sm" value="${todayStamp()}" max="${todayStamp()}"></div>
    <div class="mb-2"><label class="form-label small mb-1">Jenis pelanggaran</label>
      <select id="pelJenis" class="form-select form-select-sm" onchange="pelInfoJenis()"></select>
      <div id="pelInfoJenis" class="small mt-1"></div></div>
    <div class="mb-2"><label class="form-label small mb-1">Keterangan / kronologi (opsional)</label>
      <textarea id="pelKet" class="form-control form-control-sm" rows="2" maxlength="300"></textarea></div>
    <div class="mb-2"><label class="form-label small mb-1">Tindak lanjut (opsional)</label>
      <input id="pelTindak" class="form-control form-control-sm" maxlength="200" placeholder="mis. teguran lisan, panggilan orang tua"></div>
    <div class="mb-3 upload-box">
      <label class="form-label small mb-1" for="pelFoto"><i class="bi bi-camera"></i> Foto bukti <span class="text-muted fw-normal">(opsional · JPG/PNG · maks 5 MB)</span></label>
      <input type="file" id="pelFoto" class="form-control form-control-sm" accept="image/\x2a" onchange="pelPilihFoto(this)">
      <div class="text-muted mt-1" style="font-size:.72rem;">Bisa difoto langsung dari HP. Foto diperkecil otomatis sebelum dikirim.</div>
      <div id="pelFotoPreview" class="mt-2" style="display:none;">
        <img id="pelFotoImg" alt="Pratinjau foto bukti" style="max-width:100%;max-height:180px;border-radius:8px;border:1px solid var(--border-color);">
        <div><button type="button" class="btn btn-link btn-sm text-danger p-0 mt-1" onclick="pelHapusFoto()"><i class="bi bi-x-circle"></i> Hapus foto</button></div>
      </div>
    </div>
    <button class="btn btn-danger w-100" id="pelSimpanBtn" onclick="simpanPelanggaranForm()"><i class="bi bi-save"></i> Simpan Pelanggaran</button>`;
  pelIsiSiswa();
  pelIsiJenis();
}
function pelIsiSiswa() {
  const sel = document.getElementById('pelSiswa');
  if (!sel || !PelState.data) return;
  const kelas = document.getElementById('pelKelas').value;
  const q = (document.getElementById('pelCariSiswa').value || '').trim().toLowerCase();
  const list = PelState.data.murid.filter(m => (!kelas || m.kelas === kelas) && (!q || m.nama.toLowerCase().includes(q) || m.NIS.includes(q)));
  if (!kelas && !q) { sel.innerHTML = '<option value="">Pilih kelas atau ketik nama dulu</option>'; pelInfoSiswa(); return; }
  sel.innerHTML = list.length
    ? '<option value="">— Pilih siswa (' + list.length + ') —</option>' + list.slice(0, 300).map(m => `<option value="${esc(m.id_murid)}">${esc(m.nama)} · ${esc(m.kelas)} · NIS ${esc(m.NIS)}</option>`).join('')
    : '<option value="">Tidak ada siswa yang cocok</option>';
  if (list.length === 1) sel.value = list[0].id_murid;
  pelInfoSiswa();
}
/** Ringkasan poin: pelanggaran − prestasi = Poin Pembinaan (min 0); sisa prestasi = saldo. */
function hitungBersih(pel, pres) { return { bersih: Math.max(0, pel - pres), saldo: Math.max(0, pres - pel) }; }
function poinRingkasHtml(pel, pres, info) {
  const h = hitungBersih(pel, pres);
  return `<div class="poin-box">
    <span>Pelanggaran <b class="text-danger">${pel}</b></span><span>−</span>
    <span>Prestasi <b class="text-success">${pres}</b></span><span>=</span>
    <span>Poin Pembinaan <b class="${h.bersih >= 50 ? 'text-danger' : ''}">${h.bersih}</b></span>
    ${h.saldo ? `<span class="text-success">· POIN (+) ${h.saldo}</span>` : ''}
    ${info ? `<span class="text-muted">· ${esc(info)}</span>` : ''}</div>`;
}
function pelInfoSiswa() {
  const box = document.getElementById('pelInfoSiswa');
  if (!box) return;
  const id = document.getElementById('pelSiswa').value;
  if (!id) { box.innerHTML = ''; return; }
  const poin = PelState.data.totalPoin[id] || 0, n = PelState.data.jumlah[id] || 0;
  const pres = (PelState.data.poinPrestasi || {})[id] || 0;
  box.innerHTML = poinRingkasHtml(poin, pres, `${n} pelanggaran`);
}
function pelIsiJenis() {
  const sel = document.getElementById('pelJenis');
  if (!sel || !PelState.data) return;
  const cur = sel.value;
  const grup = {};
  PelState.data.jenis.forEach(j => { (grup[j.kategori || 'Lainnya'] = grup[j.kategori || 'Lainnya'] || []).push(j); });
  sel.innerHTML = '<option value="">— Pilih pelanggaran —</option>' + Object.keys(grup).map(k =>
    `<optgroup label="${esc(k)}">${grup[k].map(j => `<option value="${esc(j.id_jenis)}">${esc(j.nama)} (${j.poin} poin)</option>`).join('')}</optgroup>`).join('');
  if (cur) sel.value = cur;
  pelInfoJenis();
}
function pelInfoJenis() {
  const box = document.getElementById('pelInfoJenis');
  if (!box) return;
  const j = PelState.data.jenis.find(x => x.id_jenis === document.getElementById('pelJenis').value);
  box.innerHTML = j ? `${kategoriChip(j.kategori)} <span class="ms-1">Poin yang didapat: <b class="text-danger">+${j.poin}</b></span>` : '';
}
function pelPilihFoto(inp) {
  const f = inp.files && inp.files[0];
  const box = document.getElementById('pelFotoPreview');
  if (!f) { box.style.display = 'none'; return; }
  if (!/^image\//.test(f.type)) { inp.value = ''; box.style.display = 'none'; return showToast('Foto', 'File harus berupa gambar (JPG/PNG).', 'warning'); }
  if (f.size > 15 * 1024 * 1024) { inp.value = ''; box.style.display = 'none'; return showToast('Foto', 'Ukuran foto terlalu besar.', 'warning'); }
  const img = document.getElementById('pelFotoImg');
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  img.dataset.url = URL.createObjectURL(f);
  img.src = img.dataset.url;
  box.style.display = '';
}
function pelHapusFoto() {
  const inp = document.getElementById('pelFoto'); if (inp) inp.value = '';
  const img = document.getElementById('pelFotoImg');
  if (img && img.dataset.url) { URL.revokeObjectURL(img.dataset.url); img.dataset.url = ''; img.removeAttribute('src'); }
  const box = document.getElementById('pelFotoPreview'); if (box) box.style.display = 'none';
}
async function simpanPelanggaranForm() {
  const obj = {
    id_murid: document.getElementById('pelSiswa').value, id_jenis: document.getElementById('pelJenis').value,
    tanggal: document.getElementById('pelTanggal').value, keterangan: document.getElementById('pelKet').value.trim(),
    tindak_lanjut: document.getElementById('pelTindak').value.trim()
  };
  if (!obj.id_murid) return showToast('Pelanggaran', 'Pilih siswa terlebih dahulu.', 'warning');
  if (!obj.id_jenis) return showToast('Pelanggaran', 'Pilih jenis pelanggaran.', 'warning');
  const btn = document.getElementById('pelSimpanBtn');
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const fFoto = document.getElementById('pelFoto').files[0];
  if (fFoto) {
    try { obj.foto = { base64: await kecilkanGambar(fFoto, 1280, 'image/jpeg', 0.8, true), mimeType: 'image/jpeg', name: fFoto.name }; }
    catch (e) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-save"></i> Simpan Pelanggaran'; return showToast('Foto', e.message, 'warning'); }
  }
  const res = await callServer('simpanPelanggaran', [AppState.token, obj], fFoto ? 90000 : undefined);
  btn.disabled = false; btn.innerHTML = '<i class="bi bi-save"></i> Simpan Pelanggaran';
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  showToast('Tersimpan', res.message, 'success');
  document.getElementById('pelKet').value = '';
  document.getElementById('pelTindak').value = '';
  document.getElementById('pelJenis').value = '';
  pelHapusFoto();
  loadPelanggaranData(true);
}
function drawRiwayatPel() {
  const box = document.getElementById('pelRiwayat');
  if (!box || !PelState.data) return;
  const q = (PelState.cari || '').trim().toLowerCase();
  const list = PelState.data.riwayat.filter(r => (!PelState.filterKelas || r.kelas === PelState.filterKelas) &&
    (!q || r.nama.toLowerCase().includes(q) || r.pelanggaran.toLowerCase().includes(q) || r.NIS.includes(q)));
  const page=pageSliceV5831('riwayat-pel',list,JSON.stringify([PelState.filterKelas,q]),drawRiwayatPel);
  if (!list.length) { box.innerHTML = emptyState('Belum ada catatan pelanggaran.'); return; }
  box.innerHTML = `<div class="table-wrap" style="max-height:460px;overflow:auto;"><table class="data-table" style="min-width:640px">
    <thead><tr><th>Tanggal</th><th>Siswa</th><th>Pelanggaran</th><th class="text-end">Poin</th><th>Pencatat</th><th></th></tr></thead>
    <tbody>${page.rows.map(r => `<tr>
      <td class="text-nowrap">${esc(fmtTgl(r.tanggal))}<div class="text-muted" style="font-size:.7rem">${esc(r.jam)}</div></td>
      <td><div class="fw-semibold">${esc(r.nama)}</div><div class="text-muted" style="font-size:.72rem">${esc(r.kelas)} · NIS ${esc(r.NIS)}</div></td>
      <td>${esc(r.pelanggaran)} ${kategoriChip(r.kategori)}${r.keterangan ? `<div class="text-muted" style="font-size:.72rem">${esc(r.keterangan)}</div>` : ''}${r.tindak_lanjut ? `<div style="font-size:.72rem"><i class="bi bi-arrow-return-right"></i> ${esc(r.tindak_lanjut)}</div>` : ''}${r.adaFoto ? `<div><button class="btn btn-link btn-sm p-0" onclick="bukaFotoPelanggaran('${esc(r.id)}')" title="Lihat foto bukti"><i class="bi bi-image"></i> Lihat foto</button></div>` : ''}</td>
      <td class="text-end fw-bold text-danger">+${r.poin}</td>
      <td class="small">${esc(r.pencatat)}</td>
      <td class="text-nowrap">${r.bisaHapus ? `<button class="btn btn-ghost btn-sm text-danger" onclick="hapusPelanggaranUI('${esc(r.id)}')" title="Hapus"><i class="bi bi-trash"></i></button>` : ''}</td>
    </tr>`).join('')}</tbody></table></div>
    ${pageNavV5831(page)}`;
}
function drawTopPel() {
  const box = document.getElementById('pelTop');
  if (!box || !PelState.data) return;
  const peta = {};
  PelState.data.murid.forEach(m => { peta[m.id_murid] = m; });
  const presMap = PelState.data.poinPrestasi || {};
  const top = Object.keys(PelState.data.totalPoin).map(id => {
    const pres = presMap[id] || 0;
    return { id, poin: PelState.data.totalPoin[id], pres, bersih: hitungBersih(PelState.data.totalPoin[id], pres).bersih, n: PelState.data.jumlah[id], m: peta[id] };
  }).filter(x => x.m).sort((a, b) => b.bersih - a.bersih || b.poin - a.poin).slice(0, 10);
  if (!top.length) { box.innerHTML = '<div class="text-muted small">Belum ada siswa dengan poin pelanggaran.</div>'; return; }
  box.innerHTML = `<div class="table-wrap"><table class="data-table" style="min-width:480px">
    <thead><tr><th>No</th><th>Siswa</th><th>Kelas</th><th class="text-end">Pelanggaran</th><th class="text-end">Prestasi</th><th class="text-end">Poin Pembinaan</th></tr></thead>
    <tbody>${top.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.m.nama)}</td><td>${esc(x.m.kelas)}</td><td class="text-end text-danger">${x.poin}</td><td class="text-end text-success">${x.pres ? '−' + x.pres : '0'}</td><td class="text-end fw-bold ${x.bersih >= 50 ? 'text-danger' : ''}">${x.bersih}</td></tr>`).join('')}</tbody></table></div>
    <div class="small text-muted mt-2"><i class="bi bi-info-circle"></i> Poin Pembinaan = poin pelanggaran − poin prestasi (minimal 0). Catat prestasi di menu <b>Prestasi Siswa</b>.</div>`;
}
function hapusPelanggaranUI(id) {
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = 'Hapus catatan pelanggaran ini? Poin siswa akan berkurang sesuai catatan yang dihapus.';
  document.getElementById('confirmDeleteBtn').onclick = async () => {
    modal.hide();
    const d = PelState.data;
    const pos = d ? d.riwayat.findIndex(r => r.id === id) : -1;
    if (pos !== -1) {
      const r = d.riwayat.splice(pos, 1)[0];
      d.totalPoin[r.id_murid] = Math.max(0, (d.totalPoin[r.id_murid] || 0) - r.poin);
      d.jumlah[r.id_murid] = Math.max(0, (d.jumlah[r.id_murid] || 0) - 1);
      drawRiwayatPel(); drawTopPel();
      try { pelInfoSiswa(); } catch (e) { /* form belum tampil */ }
    }
    const res = await serverHapus('hapusPelanggaran', [AppState.token, id]);
    showToast(res.success ? 'Berhasil' : 'Gagal', res.message, res.success ? 'success' : 'danger');
    loadPelanggaranData(true);
  };
  modal.show();
}

// ============================================================
// LAPORAN PELANGGARAN SISWA — Harian / Bulanan / Tahunan → Excel & PDF
// ============================================================
const LpState = { data: null };
function renderLaporanPelanggaran() {
  const container = document.getElementById('app-container');
  LpState.data = null;
  const hari = todayStamp(), yNow = Number(hari.slice(0, 4)), mNow = Number(hari.slice(5, 7));
  const tahun = []; for (let y = yNow; y >= yNow - 5; y--) tahun.push(y);
  container.innerHTML = `
    <div class="card-panel mb-3 no-print">
      <div class="panel-header"><h6 class="mb-0"><i class="bi bi-file-earmark-ruled"></i> Laporan Pelanggaran Siswa</h6></div>
      <div class="row g-2 align-items-end">
        <div class="col-6 col-md-2"><label class="form-label small mb-1">Periode</label>
          <select id="lpPeriode" class="form-select form-select-sm" onchange="lpUbahPeriode()">
            <option value="harian">Harian</option><option value="bulanan" selected>Bulanan</option><option value="semester">Semester</option><option value="tahunan">Tahunan</option></select></div>
        <div class="col-6 col-md-2" id="lpWrapTanggal"><label class="form-label small mb-1">Tanggal</label>
          <input type="date" id="lpTanggal" class="form-control form-control-sm" value="${hari}"></div>
        <div class="col-6 col-md-2" id="lpWrapBulan"><label class="form-label small mb-1">Bulan</label>
          <select id="lpBulan" class="form-select form-select-sm">${BULAN_ID.map((b, i) => `<option value="${i + 1}" ${i + 1 === mNow ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
        <div class="col-6 col-md-2" id="lpWrapTahun"><label class="form-label small mb-1">Tahun</label>
          <select id="lpTahun" class="form-select form-select-sm">${tahun.map(y => `<option>${y}</option>`).join('')}</select></div>
        <div class="col-6 col-md-2" id="lpWrapSemester" style="display:none"><label class="form-label small mb-1">Semester</label>
          <select id="lpSemester" class="form-select form-select-sm"><option value="1" ${mNow > 6 ? 'selected' : ''}>Ganjil (Juli–Desember)</option><option value="2" ${mNow <= 6 ? 'selected' : ''}>Genap (Januari–Juni)</option></select></div>
        <div class="col-6 col-md-2"><label class="form-label small mb-1"><i class="bi bi-funnel"></i> Filter kelas</label>
          <select id="lpKelas" class="form-select form-select-sm" onchange="drawLaporanPel()"><option value="">Semua kelas</option></select></div>
        <div class="col-6 col-md-2"><label class="form-label small mb-1">Kategori</label>
          <select id="lpKategori" class="form-select form-select-sm" onchange="drawLaporanPel()"><option value="">Semua</option><option>Ringan</option><option>Sedang</option><option>Berat</option></select></div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button class="btn btn-primary btn-sm" id="lpBtnTampil" onclick="tampilkanLaporanPel()"><i class="bi bi-search"></i> Tampilkan</button>
        <button class="btn btn-ghost btn-sm" onclick="unduhLaporanPelExcel()"><i class="bi bi-file-earmark-excel text-success"></i> Unduh Excel</button>
        <button class="btn btn-ghost btn-sm" onclick="unduhLaporanPelPdf()"><i class="bi bi-file-earmark-pdf text-danger"></i> Unduh PDF</button>
      </div>
    </div>
    <div id="lpHasil"><div class="empty-state"><i class="bi bi-file-earmark-ruled"></i>Pilih periode, lalu klik <b>Tampilkan</b>.</div></div>`;
  lpUbahPeriode();
}
function lpUbahPeriode() {
  const p = document.getElementById('lpPeriode').value;
  document.getElementById('lpWrapTanggal').style.display = p === 'harian' ? '' : 'none';
  document.getElementById('lpWrapBulan').style.display = p === 'bulanan' ? '' : 'none';
  document.getElementById('lpWrapTahun').style.display = p === 'harian' ? 'none' : '';
  const ws = document.getElementById('lpWrapSemester'); if (ws) ws.style.display = p === 'semester' ? '' : 'none';
  LpState.data = null;
  document.getElementById('lpHasil').innerHTML = emptyState('Klik Tampilkan untuk memuat periode baru.');
}
function lpParam() {
  const p = document.getElementById('lpPeriode').value;
  if (p === 'harian') return document.getElementById('lpTanggal').value;
  const th = document.getElementById('lpTahun').value;
  if (p === 'bulanan') return th + '-' + String(document.getElementById('lpBulan').value).padStart(2, '0');
  if (p === 'semester') return th + '-' + document.getElementById('lpSemester').value;
  return th;
}
async function tampilkanLaporanPel() {
  const periode = document.getElementById('lpPeriode').value, param = lpParam();
  if (!param) return showToast('Laporan', 'Tanggal belum dipilih.', 'warning');
  const btn = document.getElementById('lpBtnTampil');
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Memuat...';
  const nav = navToken;
  const res = await callServer('getLaporanPelanggaran', [AppState.token, periode, param], 90000);
  if (nav !== navToken) return;
  const b2 = document.getElementById('lpBtnTampil');
  if (b2) { b2.disabled = false; b2.innerHTML = '<i class="bi bi-search"></i> Tampilkan'; }
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  if (periode !== document.getElementById('lpPeriode').value || param !== lpParam()) return;
  LpState.data = res.data;
  const sel = document.getElementById('lpKelas');
  const cur = sel.value;
  const kelas = [...new Set(res.data.rows.map(r => r.kelas).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  sel.innerHTML = '<option value="">Semua kelas</option>' + kelas.map(k => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>Kelas ${esc(k)}</option>`).join('');
  drawLaporanPel();
}
function lpPilihKelas(k) { const sel = document.getElementById('lpKelas'); if (sel) { sel.value = k; drawLaporanPel(); } }

/** Semua rekap dihitung dari baris yang lolos filter kelas & kategori. */
function lpHitung() {
  const d = LpState.data;
  const kelas = (document.getElementById('lpKelas') || {}).value || '';
  const kat = (document.getElementById('lpKategori') || {}).value || '';
  const rows = d.rows.filter(r => (!kelas || r.kelas === kelas) && (!kat || r.kategori === kat));
  const siswa = {}, jenis = {}, perKelas = {};
  const ring = { kasus: rows.length, poin: 0, Ringan: 0, Sedang: 0, Berat: 0 };
  rows.forEach(r => {
    ring.poin += r.poin;
    if (ring[r.kategori] !== undefined) ring[r.kategori]++;
    const s = siswa[r.id_murid] || (siswa[r.id_murid] = { id_murid: r.id_murid, nama: r.nama, NIS: r.NIS, kelas: r.kelas, jumlah: 0, poin: 0, kumulatif: d.kumulatif[r.id_murid] || 0,
      prestasi: (d.prestasi || {})[r.id_murid] || 0,
      bersih: hitungBersih(d.kumulatif[r.id_murid] || 0, (d.prestasi || {})[r.id_murid] || 0).bersih,
      saldo: hitungBersih(d.kumulatif[r.id_murid] || 0, (d.prestasi || {})[r.id_murid] || 0).saldo });
    s.jumlah++; s.poin += r.poin;
    const j = jenis[r.pelanggaran] || (jenis[r.pelanggaran] = { pelanggaran: r.pelanggaran, kategori: r.kategori, jumlah: 0, poin: 0 });
    j.jumlah++; j.poin += r.poin;
    const k = perKelas[r.kelas || '-'] || (perKelas[r.kelas || '-'] = { kelas: r.kelas || '-', kasus: 0, siswaSet: {}, poin: 0 });
    k.kasus++; k.poin += r.poin; k.siswaSet[r.id_murid] = true;
  });
  const rekapSiswa = Object.values(siswa).sort((a, b) => b.poin - a.poin || a.nama.localeCompare(b.nama));
  ring.siswa = rekapSiswa.length;
  return {
    kelas, kat, rows, ring, rekapSiswa,
    rekapJenis: Object.values(jenis).sort((a, b) => b.jumlah - a.jumlah || b.poin - a.poin),
    perKelas: kelas ? [] : Object.values(perKelas).map(k => ({ kelas: k.kelas, siswa: Object.keys(k.siswaSet).length, kasus: k.kasus, poin: k.poin }))
      .sort((a, b) => a.kelas.localeCompare(b.kelas, 'id', { numeric: true }))
  };
}
const LP_KOL_SISWA = [{ h: 'Nama Siswa', k: 'nama', w: 27 }, { h: 'NIS', k: 'NIS', w: 12 }, { h: 'Kelas', k: 'kelas', w: 9 }, { h: 'Jml Pelanggaran', k: 'jumlah', w: 13 }, { h: 'Poin Periode', k: 'poin', w: 11 }, { h: 'Total Pelanggaran', k: 'kumulatif', w: 14 }, { h: 'Poin Prestasi', k: 'prestasi', w: 11 }, { h: 'Poin Pembinaan', k: 'bersih', w: 12 }, { h: 'Saldo Poin (+)', k: 'saldo', w: 11 }];
const LP_KOL_JENIS = [{ h: 'Pelanggaran', k: 'pelanggaran', w: 40 }, { h: 'Kategori', k: 'kategori', w: 10 }, { h: 'Jumlah Kasus', k: 'jumlah', w: 13 }, { h: 'Total Poin', k: 'poin', w: 11 }];
const LP_KOL_KELAS = [{ h: 'Kelas', k: 'kelas', w: 12 }, { h: 'Siswa Terlibat', k: 'siswa', w: 14 }, { h: 'Jumlah Kasus', k: 'kasus', w: 13 }, { h: 'Total Poin', k: 'poin', w: 11 }];
const LP_KOL_DETAIL = [{ h: 'Tanggal', k: 'tanggal', w: 11 }, { h: 'Jam', k: 'jam', w: 7 }, { h: 'Nama Siswa', k: 'nama', w: 26 }, { h: 'NIS', k: 'NIS', w: 12 }, { h: 'Kelas', k: 'kelas', w: 8 },
  { h: 'Pelanggaran', k: 'pelanggaran', w: 32 }, { h: 'Kategori', k: 'kategori', w: 9 }, { h: 'Poin', k: 'poin', w: 6 }, { h: 'Keterangan', k: 'keterangan', w: 26 }, { h: 'Tindak Lanjut', k: 'tindak_lanjut', w: 20 }, { h: 'Pencatat', k: 'pencatat', w: 18 }, { h: 'Foto', k: 'foto', w: 7 }];
function lpVal(r, c) { return c.k === 'tanggal' ? fmtTgl(r.tanggal) : (r[c.k] === undefined || r[c.k] === null ? '' : r[c.k]); }
function lpTabelHtml(kol, list, minW, sel, key, sig) {
  const page=pageSliceV5831(key,list,sig,drawLaporanPel);
  return `<div class="table-wrap mb-3"><table class="data-table" style="min-width:${minW}px">
    <thead><tr><th>No</th>${kol.map(c => `<th>${esc(c.h)}</th>`).join('')}</tr></thead>
    <tbody>${list.length ? page.rows.map((r, i) => `<tr><td>${page.offset+i+1}</td>${kol.map(c => `<td>${sel ? sel(r, c) : esc(lpVal(r, c))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${kol.length + 1}" class="text-center text-muted py-3">Tidak ada data.</td></tr>`}</tbody></table></div>${pageNavV5831(page)}`;
}
function lpSubjudul(h) {
  const m = LpState.data.meta;
  return m.label + ' · ' + (h.kelas ? 'Kelas ' + h.kelas : 'Semua kelas') + (h.kat ? ' · Kategori ' + h.kat : '');
}
function drawLaporanPel() {
  const box = document.getElementById('lpHasil');
  if (!box || !LpState.data) return;
  const h = lpHitung(), m = LpState.data.meta;
  const sig=JSON.stringify([m.periode,m.param,h.kelas,h.kat]);
  const kelasCell = (r, c) => c.k === 'kelas' ? `<button class="btn btn-link btn-sm p-0 fw-semibold" onclick="lpPilihKelas('${esc(r.kelas)}')">${esc(r.kelas)}</button>` : esc(lpVal(r, c));
  const detailCell = (r, c) => c.k === 'kategori' ? kategoriChip(r.kategori) : c.k === 'poin' ? `<b class="text-danger">+${r.poin}</b>`
    : c.k === 'foto' ? (r.foto ? `<button class="btn btn-link btn-sm p-0" onclick="bukaFotoPelanggaran('${esc(r.id)}')"><i class="bi bi-image"></i> Lihat</button>` : '<span class="text-muted">-</span>')
    : esc(lpVal(r, c));
  box.innerHTML = `
    <div class="card-panel">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div><h6 class="mb-1">LAPORAN PELANGGARAN SISWA</h6><div class="text-secondary small">${esc(lpSubjudul(h))}</div></div>
        <div class="d-flex flex-wrap gap-2">
          <span class="chip-status chip-alpa">${h.ring.kasus} kasus</span>
          <span class="chip-status chip-alpa">${h.ring.poin} poin</span>
          <span class="chip-status chip-netral">${h.ring.siswa} siswa</span>
          <span class="chip-status chip-izin">Ringan ${h.ring.Ringan}</span>
          <span class="chip-status chip-terlambat">Sedang ${h.ring.Sedang}</span>
          <span class="chip-status chip-alpa">Berat ${h.ring.Berat}</span>
        </div>
      </div>
      ${LpState.data.terpotong ? '<div class="alert alert-warning py-2 small">Data sangat banyak: dibatasi 6.000 catatan pertama. Persempit periode.</div>' : ''}
      ${h.perKelas.length ? `<h6 class="mb-2">Rekap per kelas <span class="text-muted small">(klik kelas untuk menyaring)</span></h6>${lpTabelHtml(LP_KOL_KELAS, h.perKelas, 460, kelasCell,'lp-kelas',sig)}` : ''}
      <h6 class="mb-2">Rekap per siswa <span class="text-muted small">(${h.rekapSiswa.length})</span></h6>
      ${lpTabelHtml(LP_KOL_SISWA.concat([{ h: 'Unduh PDF', k: 'aksi', w: 16 }]), h.rekapSiswa, 760, (r, c) => c.k === 'aksi' ? `<button class="btn btn-outline-danger btn-sm" onclick="unduhPdfPelanggaranSiswa('${esc(r.id_murid)}')"><i class="bi bi-file-earmark-pdf"></i> PDF</button>` : esc(lpVal(r, c)),'lp-siswa',sig)}
      <h6 class="mb-2">Rekap per jenis pelanggaran</h6>
      ${lpTabelHtml(LP_KOL_JENIS, h.rekapJenis, 520, (r, c) => c.k === 'kategori' ? kategoriChip(r.kategori) : esc(lpVal(r, c)),'lp-jenis',sig)}
      <h6 class="mb-2">Detail <span class="text-muted small">(${h.rows.length} catatan)</span></h6>
      ${lpTabelHtml(LP_KOL_DETAIL, h.rows, 1100, detailCell,'lp-detail',sig)}
      <div class="small text-muted mt-2">"Total Pelanggaran (kumulatif)" = seluruh poin pelanggaran sejak awal pencatatan. Poin Pembinaan = kumulatif − poin prestasi (minimal 0). Dicetak oleh ${esc(m.dicetakOleh)} · ${esc(m.dicetakPada)} WIB.</div>
    </div>`;
}
function lpNamaFile(h, ext) {
  const m = LpState.data.meta;
  const p = m.periode === 'semester' ? (String(m.param).endsWith('-1') ? 'Semester_Ganjil' : 'Semester_Genap') : { harian: 'Harian', bulanan: 'Bulanan', tahunan: 'Tahunan' }[m.periode];
  return `Laporan_Pelanggaran_${p}_${m.param}${h.kelas ? '_Kelas_' + String(h.kelas).replace(/[^\w\-]+/g, '_') : ''}${h.kat ? '_' + h.kat : ''}.${ext}`;
}
async function unduhLaporanPelExcel() {
  if (LpState.data && (LpState.data.meta.periode !== document.getElementById('lpPeriode').value || String(LpState.data.meta.param) !== lpParam())) return showToast('Laporan', 'Klik Tampilkan setelah mengubah periode.', 'warning');
  if (!LpState.data) return showToast('Laporan', 'Tampilkan laporan terlebih dahulu.', 'warning');
  if (!(await excelReady())) return;
  const h = lpHitung(), m = LpState.data.meta;
  const kop = [[String(m.sekolah).toUpperCase()], [m.alamat || ''], ['LAPORAN PELANGGARAN SISWA'], ['Periode: ' + lpSubjudul(h)],
    ['Dicetak oleh: ' + m.dicetakOleh + ' | ' + m.dicetakPada + ' WIB'], []];
  const merge = lebar => kop.slice(0, 5).map((_, i) => ({ s: { r: i, c: 0 }, e: { r: i, c: lebar } }));
  const sheet = (kol, list, extra) => {
    const aoa = kop.concat(extra || [], [['No'].concat(kol.map(c => c.h))], list.map((r, i) => [i + 1].concat(kol.map(c => lpVal(r, c)))));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 5 }].concat(kol.map(c => ({ wch: c.w })));
    ws['!merges'] = merge(kol.length);
    return ws;
  };
  const ringkas = [['RINGKASAN'], ['Jumlah kasus', h.ring.kasus], ['Total poin', h.ring.poin], ['Siswa terlibat', h.ring.siswa],
    ['Ringan', h.ring.Ringan], ['Sedang', h.ring.Sedang], ['Berat', h.ring.Berat], []];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(LP_KOL_KELAS, h.perKelas, ringkas), 'Ringkasan');
  XLSX.utils.book_append_sheet(wb, sheet(LP_KOL_SISWA, h.rekapSiswa), 'Rekap Siswa');
  XLSX.utils.book_append_sheet(wb, sheet(LP_KOL_JENIS, h.rekapJenis), 'Rekap Jenis');
  XLSX.utils.book_append_sheet(wb, sheet(LP_KOL_DETAIL, h.rows), 'Detail');
  XLSX.writeFile(wb, lpNamaFile(h, 'xlsx'));
  showToast('Excel', 'Laporan pelanggaran berhasil diunduh.', 'success');
}
async function unduhPdfPelanggaranSiswa(idMurid) {
  if (!LpState.data) return showToast('PDF', 'Tampilkan laporan terlebih dahulu.', 'warning');
  const h = lpHitung(), m = LpState.data.meta;
  const siswa = h.rekapSiswa.find(x => String(x.id_murid) === String(idMurid));
  if (!siswa) return showToast('PDF', 'Data siswa tidak ditemukan pada laporan ini.', 'warning');
  try { await pastikanPustakaPdf(); }
  catch (e) { return showToast('PDF', 'Pustaka PDF gagal dimuat. Periksa koneksi internet.', 'danger'); }
  const rows = h.rows.filter(r => String(r.id_murid) === String(idMurid));
  const doc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const logo = AppState.logoSrc || '';
  const fmtLogo = /^data:image\/png/.test(logo) ? 'PNG' : /^data:image\/jpe?g/.test(logo) ? 'JPEG' : '';
  if (fmtLogo) { try { doc.addImage(logo, fmtLogo, 14, 8, 16, 16); } catch (e) {} }
  doc.setFont('helvetica','bold'); doc.setFontSize(13); doc.text(String(m.sekolah).toUpperCase(), W/2, 14, {align:'center'});
  doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.text(m.alamat || '', W/2, 19, {align:'center'});
  doc.line(14, 27, W-14, 27);
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.text('LAPORAN PELANGGARAN SISWA', W/2, 35, {align:'center'});
  doc.setFont('helvetica','normal'); doc.setFontSize(9);
  doc.text('Periode: ' + lpSubjudul(h).replace(/·/g,'|'), 14, 43);
  doc.text('Nama: ' + siswa.nama, 14, 51); doc.text('NIS: ' + siswa.NIS, 14, 57); doc.text('Kelas: ' + siswa.kelas, 14, 63);
  doc.text('Jumlah kasus: ' + siswa.jumlah + ' | Poin periode: ' + siswa.poin, 14, 71);
  doc.text('Poin pembinaan: ' + siswa.bersih + ' | Poin prestasi: ' + siswa.prestasi, 14, 77);
  doc.autoTable({ startY: 84, margin:{left:14,right:14,bottom:16}, styles:{fontSize:8,cellPadding:2},
    headStyles:{fillColor:[220,38,38]}, head:[['No','Tanggal','Pelanggaran','Kategori','Poin','Keterangan','Tindak Lanjut']],
    body:rows.map((r,i)=>[i+1,fmtTgl(r.tanggal),r.pelanggaran,r.kategori,r.poin,r.keterangan || '-',r.tindak_lanjut || '-']) });
  const pages=doc.getNumberOfPages();
  for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(110);doc.text('Dicetak oleh '+m.dicetakOleh+' - '+m.dicetakPada+' WIB',14,H-7);doc.text('Halaman '+i+' dari '+pages,W-14,H-7,{align:'right'});}
  const aman=String(siswa.nama).replace(/[^a-z0-9_-]+/gi,'_');
  doc.save('Laporan_Pelanggaran_'+aman+'_'+m.param+'.pdf');
  showToast('PDF','Laporan '+siswa.nama+' berhasil diunduh.','success');
}

async function unduhLaporanPelPdf() {
  if (LpState.data && (LpState.data.meta.periode !== document.getElementById('lpPeriode').value || String(LpState.data.meta.param) !== lpParam())) return showToast('Laporan', 'Klik Tampilkan setelah mengubah periode.', 'warning');
  if (!LpState.data) return showToast('Laporan', 'Tampilkan laporan terlebih dahulu.', 'warning');
  try { await pastikanPustakaPdf(); }
  catch (e) { return showToast('PDF', 'Pustaka PDF gagal dimuat. Periksa koneksi internet lalu coba lagi.', 'danger'); }
  const h = lpHitung(), m = LpState.data.meta;
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const logo = AppState.logoSrc || '';
  const fmtLogo = /^data:image\/png/.test(logo) ? 'PNG' : /^data:image\/jpe?g/.test(logo) ? 'JPEG' : '';
  if (fmtLogo) { try { doc.addImage(logo, fmtLogo, 14, 4, 15, 15); } catch (e) { /* logo tidak wajib */ } }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(String(m.sekolah).toUpperCase(), W / 2, 12, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(m.alamat || '', W / 2, 17, { align: 'center' });
  doc.setLineWidth(0.5); doc.line(14, 21, W - 14, 21);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('LAPORAN PELANGGARAN SISWA', W / 2, 28, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text('Periode: ' + lpSubjudul(h).replace(/·/g, '|'), W / 2, 33, { align: 'center' });
  doc.text(`Jumlah kasus: ${h.ring.kasus}   Total poin: ${h.ring.poin}   Siswa terlibat: ${h.ring.siswa}   |   Ringan: ${h.ring.Ringan}   Sedang: ${h.ring.Sedang}   Berat: ${h.ring.Berat}`, W / 2, 38, { align: 'center' });
  let y = 43;
  const tabel = (judul, kol, list, opts) => {
    if (!list.length) return;
    if (y > H - 40) { doc.addPage(); y = 14; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(judul, 14, y + 2);
    doc.autoTable(Object.assign({
      startY: y + 4, margin: { left: 14, right: 14, bottom: 14 }, styles: { fontSize: 8, cellPadding: 1.5 },
      headStyles: { fillColor: [220, 38, 38] }, alternateRowStyles: { fillColor: [248, 246, 246] },
      head: [['No'].concat(kol.map(c => c.h))],
      body: list.map((r, i) => [i + 1].concat(kol.map(c => String(lpVal(r, c)))))
    }, opts || {}));
    y = doc.lastAutoTable.finalY + 8;
  };
  tabel('Rekap per kelas', LP_KOL_KELAS, h.perKelas);
  tabel('Rekap per siswa', LP_KOL_SISWA, h.rekapSiswa);
  tabel('Rekap per jenis pelanggaran', LP_KOL_JENIS, h.rekapJenis);
  if (h.rows.length) tabel('Detail (' + h.rows.length + ' catatan)', LP_KOL_DETAIL, h.rows, { styles: { fontSize: 7, cellPadding: 1.2 } });
  else { doc.setFontSize(9); doc.text('Tidak ada catatan pelanggaran pada periode ini.', 14, y + 4); }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110);
    doc.text('Dicetak oleh ' + m.dicetakOleh + ' - ' + m.dicetakPada + ' WIB', 14, H - 7);
    doc.text('Halaman ' + i + ' dari ' + n, W - 14, H - 7, { align: 'right' });
  }
  doc.save(lpNamaFile(h, 'pdf'));
  showToast('PDF', 'Laporan pelanggaran berhasil diunduh.', 'success');
}


// ============================================================
// PRESTASI SISWA — poin prestasi mengurangi poin pelanggaran
// ============================================================
defineCrud('JenisPrestasi', {
  title: 'Jenis Prestasi & Poin', icon: 'bi-list-stars',
  columns: [{ key: 'nama_prestasi', label: 'Prestasi' }, { key: 'tingkat', label: 'Tingkat' }, { key: 'poin', label: 'Poin' }, { key: 'status_aktif', label: 'Status' }],
  formFields: [
    { key: 'nama_prestasi', label: 'Nama Prestasi', required: true },
    { key: 'tingkat', label: 'Tingkat', type: 'select', options: ['Sekolah', 'Kecamatan', 'Kabupaten/Kota', 'Provinsi', 'Nasional', 'Internasional'] },
    { key: 'poin', label: 'Poin', required: true },
    { key: 'status_aktif', label: 'Status', type: 'select', options: ['Aktif', 'Nonaktif'] }
  ]
});
const PresState = { data: null, filterKelas: '', cari: '' };
function tingkatChip(t) {
  const cls = /Nasional|Internasional|Provinsi/.test(t) ? 'hadir' : /Kabupaten|Kecamatan/.test(t) ? 'izin' : 'netral';
  return `<span class="chip-status chip-${cls}">${esc(t || '-')}</span>`;
}
function renderPrestasi() {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="alert alert-success py-2 small mb-3"><i class="bi bi-info-circle"></i>
      Setiap prestasi memberi <b>poin prestasi</b> yang otomatis <b>mengurangi poin pelanggaran</b> siswa.
      Poin Pembinaan = pelanggaran − prestasi (minimal 0). Sisa poin prestasi menjadi saldo untuk pelanggaran berikutnya.</div>
    <div class="row g-3">
      <div class="col-lg-5">
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-award text-success"></i> Catat Prestasi</h6></div>
          <div id="presForm">${spinnerHtml()}</div>
        </div>
      </div>
      <div class="col-lg-7">
        <div class="card-panel mb-3">
          <div class="panel-header d-flex flex-wrap gap-2 justify-content-between align-items-center">
            <h6 class="mb-0"><i class="bi bi-clock-history"></i> Riwayat Prestasi</h6>
            <div class="d-flex gap-2 flex-wrap">
              <select id="presFilterKelas" class="form-select form-select-sm" style="width:140px" onchange="PresState.filterKelas=this.value;drawRiwayatPres()"><option value="">Semua kelas</option></select>
              <input id="presCari" class="form-control form-control-sm" style="width:180px" placeholder="Cari nama / prestasi..." oninput="PresState.cari=this.value;drawRiwayatPres()">
            </div>
          </div>
          <div id="presRiwayat">${spinnerHtml()}</div>
        </div>
        <div class="card-panel">
          <div class="panel-header"><h6 class="mb-0"><i class="bi bi-trophy text-warning"></i> Poin Prestasi Tertinggi</h6></div>
          <div id="presTop"></div>
        </div>
      </div>
      ${bolehKelolaJenisPel() ? '<div class="col-12"><div id="crudPanel-JenisPrestasi"></div></div>' : ''}
    </div>`;
  loadPrestasiData();
}
async function loadPrestasiData(pertahankanForm) {
  const myNav = navToken;
  const res = await callServer('getDataPrestasi', [AppState.token]);
  if (myNav !== navToken) return;
  if (!res.success) {
    const f = document.getElementById('presForm'); if (f) f.innerHTML = emptyState(res.message);
    const r = document.getElementById('presRiwayat'); if (r) r.innerHTML = '';
    return;
  }
  PresState.data = res.data;
  PresState.kelasList = [...new Set(res.data.murid.map(m => m.kelas).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  const fk = document.getElementById('presFilterKelas');
  if (fk) fk.innerHTML = '<option value="">Semua kelas</option>' + PresState.kelasList.map(k => `<option ${k === PresState.filterKelas ? 'selected' : ''}>${esc(k)}</option>`).join('');
  if (!pertahankanForm || !document.getElementById('presSiswa')) drawFormPres();
  else { presIsiJenis(); presInfoSiswa(); }
  drawRiwayatPres();
  drawTopPres();
  if (bolehKelolaJenisPel() && document.getElementById('crudPanel-JenisPrestasi') && !document.getElementById('crudTable-JenisPrestasi')) {
    renderGenericCrud('JenisPrestasi', 'crudPanel-JenisPrestasi');
  }
}
function drawFormPres() {
  const box = document.getElementById('presForm');
  if (!box || !PresState.data) return;
  box.innerHTML = `
    <div class="mb-2"><label class="form-label small mb-1">Kelas</label>
      <select id="presKelas" class="form-select form-select-sm" onchange="presIsiSiswa()"><option value="">— Pilih kelas —</option>${PresState.kelasList.map(k => `<option>${esc(k)}</option>`).join('')}</select></div>
    <div class="mb-2"><label class="form-label small mb-1">Siswa</label>
      <input id="presCariSiswa" class="form-control form-control-sm mb-1" placeholder="Ketik nama / NIS untuk mencari..." oninput="presIsiSiswa()">
      <select id="presSiswa" class="form-select form-select-sm" onchange="presInfoSiswa();presInfoJenis()"></select>
      <div id="presInfoSiswa" class="mt-1"></div></div>
    <div class="mb-2"><label class="form-label small mb-1">Tanggal</label>
      <input type="date" id="presTanggal" class="form-control form-control-sm" value="${todayStamp()}" max="${todayStamp()}"></div>
    <div class="mb-2"><label class="form-label small mb-1">Jenis prestasi</label>
      <select id="presJenis" class="form-select form-select-sm" onchange="presInfoJenis()"></select>
      <div id="presInfoJenis" class="small mt-1"></div></div>
    <div class="mb-2"><label class="form-label small mb-1">Keterangan (nama lomba, penyelenggara, dll.)</label>
      <textarea id="presKet" class="form-control form-control-sm" rows="2" maxlength="300" placeholder="mis. Juara 1 Lomba Pidato HUT RI, Dinas Pendidikan"></textarea></div>
    <div class="mb-3 upload-box">
      <label class="form-label small mb-1" for="presFoto"><i class="bi bi-camera"></i> Foto piagam / sertifikat <span class="text-muted fw-normal">(opsional · JPG/PNG)</span></label>
      <input type="file" id="presFoto" class="form-control form-control-sm" accept="image/\x2a" onchange="presPilihFoto(this)">
      <div id="presFotoPreview" class="mt-2" style="display:none;">
        <img id="presFotoImg" alt="Pratinjau foto piagam" style="max-width:100%;max-height:180px;border-radius:8px;border:1px solid var(--border-color);">
        <div><button type="button" class="btn btn-link btn-sm text-danger p-0 mt-1" onclick="presHapusFoto()"><i class="bi bi-x-circle"></i> Hapus foto</button></div>
      </div>
    </div>
    <button class="btn btn-success w-100" id="presSimpanBtn" onclick="simpanPrestasiForm()"><i class="bi bi-save"></i> Simpan Prestasi</button>`;
  presIsiSiswa();
  presIsiJenis();
}
function presIsiSiswa() {
  const sel = document.getElementById('presSiswa');
  if (!sel || !PresState.data) return;
  const kelas = document.getElementById('presKelas').value;
  const q = (document.getElementById('presCariSiswa').value || '').trim().toLowerCase();
  if (!kelas && !q) { sel.innerHTML = '<option value="">Pilih kelas atau ketik nama dulu</option>'; presInfoSiswa(); return; }
  const list = PresState.data.murid.filter(m => (!kelas || m.kelas === kelas) && (!q || m.nama.toLowerCase().includes(q) || m.NIS.includes(q)));
  sel.innerHTML = list.length
    ? '<option value="">— Pilih siswa (' + list.length + ') —</option>' + list.slice(0, 300).map(m => `<option value="${esc(m.id_murid)}">${esc(m.nama)} · ${esc(m.kelas)} · NIS ${esc(m.NIS)}</option>`).join('')
    : '<option value="">Tidak ada siswa yang cocok</option>';
  if (list.length === 1) sel.value = list[0].id_murid;
  presInfoSiswa();
}
function presInfoSiswa() {
  const box = document.getElementById('presInfoSiswa');
  if (!box) return;
  const id = document.getElementById('presSiswa').value;
  if (!id) { box.innerHTML = ''; return; }
  const d = PresState.data;
  box.innerHTML = poinRingkasHtml(d.poinPelanggaran[id] || 0, d.poinPrestasi[id] || 0, `${d.jumlahPrestasi[id] || 0} prestasi`);
}
function presIsiJenis() {
  const sel = document.getElementById('presJenis');
  if (!sel || !PresState.data) return;
  const cur = sel.value;
  const grup = {};
  PresState.data.jenis.forEach(j => { (grup[j.tingkat || 'Lainnya'] = grup[j.tingkat || 'Lainnya'] || []).push(j); });
  sel.innerHTML = '<option value="">— Pilih prestasi —</option>' + Object.keys(grup).map(k =>
    `<optgroup label="Tingkat ${esc(k)}">${grup[k].map(j => `<option value="${esc(j.id_jenis)}">${esc(j.nama)} (${j.poin} poin)</option>`).join('')}</optgroup>`).join('');
  if (cur) sel.value = cur;
  presInfoJenis();
}
function presInfoJenis() {
  const box = document.getElementById('presInfoJenis');
  if (!box) return;
  const j = PresState.data.jenis.find(x => x.id_jenis === document.getElementById('presJenis').value);
  const id = document.getElementById('presSiswa').value;
  if (!j) { box.innerHTML = ''; return; }
  let sesudah = '';
  if (id) {
    const pel = PresState.data.poinPelanggaran[id] || 0, pres = (PresState.data.poinPrestasi[id] || 0) + j.poin;
    sesudah = ` <span class="text-muted">→ Poin Pembinaan menjadi <b>${hitungBersih(pel, pres).bersih}</b></span>`;
  }
  box.innerHTML = `${tingkatChip(j.tingkat)} <span class="ms-1">Poin prestasi: <b class="text-success">+${j.poin}</b></span>${sesudah}`;
}
function presPilihFoto(inp) {
  const f = inp.files && inp.files[0];
  const box = document.getElementById('presFotoPreview');
  if (!f) { box.style.display = 'none'; return; }
  if (!/^image\//.test(f.type)) { inp.value = ''; box.style.display = 'none'; return showToast('Foto', 'File harus berupa gambar (JPG/PNG).', 'warning'); }
  const img = document.getElementById('presFotoImg');
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  img.dataset.url = URL.createObjectURL(f);
  img.src = img.dataset.url;
  box.style.display = '';
}
function presHapusFoto() {
  const inp = document.getElementById('presFoto'); if (inp) inp.value = '';
  const img = document.getElementById('presFotoImg');
  if (img && img.dataset.url) { URL.revokeObjectURL(img.dataset.url); img.dataset.url = ''; img.removeAttribute('src'); }
  const box = document.getElementById('presFotoPreview'); if (box) box.style.display = 'none';
}
async function simpanPrestasiForm() {
  const obj = {
    id_murid: document.getElementById('presSiswa').value, id_jenis: document.getElementById('presJenis').value,
    tanggal: document.getElementById('presTanggal').value, keterangan: document.getElementById('presKet').value.trim()
  };
  if (!obj.id_murid) return showToast('Prestasi', 'Pilih siswa terlebih dahulu.', 'warning');
  if (!obj.id_jenis) return showToast('Prestasi', 'Pilih jenis prestasi.', 'warning');
  const btn = document.getElementById('presSimpanBtn');
  const label = '<i class="bi bi-save"></i> Simpan Prestasi';
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const f = document.getElementById('presFoto').files[0];
  if (f) {
    try { obj.foto = { base64: await kecilkanGambar(f, 1600, 'image/jpeg', 0.82, true), mimeType: 'image/jpeg', name: f.name }; }
    catch (e) { btn.disabled = false; btn.innerHTML = label; return showToast('Foto', e.message, 'warning'); }
  }
  const res = await callServer('simpanPrestasi', [AppState.token, obj], f ? 90000 : undefined);
  btn.disabled = false; btn.innerHTML = label;
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  showToast('Tersimpan', res.message, 'success');
  document.getElementById('presKet').value = '';
  document.getElementById('presJenis').value = '';
  presHapusFoto();
  loadPrestasiData(true);
}
function drawRiwayatPres() {
  const box = document.getElementById('presRiwayat');
  if (!box || !PresState.data) return;
  const q = (PresState.cari || '').trim().toLowerCase();
  const list = PresState.data.riwayat.filter(r => (!PresState.filterKelas || r.kelas === PresState.filterKelas) &&
    (!q || r.nama.toLowerCase().includes(q) || r.prestasi.toLowerCase().includes(q) || r.NIS.includes(q)));
  const page=pageSliceV5831('riwayat-pres',list,JSON.stringify([PresState.filterKelas,q]),drawRiwayatPres);
  if (!list.length) { box.innerHTML = emptyState('Belum ada catatan prestasi.'); return; }
  box.innerHTML = `<div class="table-wrap" style="max-height:460px;overflow:auto;"><table class="data-table" style="min-width:600px">
    <thead><tr><th>Tanggal</th><th>Siswa</th><th>Prestasi</th><th class="text-end">Poin</th><th>Pencatat</th><th></th></tr></thead>
    <tbody>${page.rows.map(r => `<tr>
      <td class="text-nowrap">${esc(fmtTgl(r.tanggal))}</td>
      <td><div class="fw-semibold">${esc(r.nama)}</div><div class="text-muted" style="font-size:.72rem">${esc(r.kelas)} · NIS ${esc(r.NIS)}</div></td>
      <td>${esc(r.prestasi)} ${tingkatChip(r.tingkat)}${r.keterangan ? `<div class="text-muted" style="font-size:.72rem">${esc(r.keterangan)}</div>` : ''}${r.adaFoto ? `<div><button class="btn btn-link btn-sm p-0" onclick="bukaPratinjauServer('getFotoPrestasi','${esc(r.id)}','Foto Piagam / Sertifikat')"><i class="bi bi-image"></i> Lihat foto</button></div>` : ''}</td>
      <td class="text-end fw-bold text-success">+${r.poin}</td>
      <td class="small">${esc(r.pencatat)}</td>
      <td>${r.bisaHapus ? `<button class="btn btn-ghost btn-sm text-danger" onclick="hapusPrestasiUI('${esc(r.id)}')" title="Hapus"><i class="bi bi-trash"></i></button>` : ''}</td>
    </tr>`).join('')}</tbody></table></div>`+pageNavV5831(page);
}
function drawTopPres() {
  const box = document.getElementById('presTop');
  if (!box || !PresState.data) return;
  const d = PresState.data, peta = {};
  d.murid.forEach(m => { peta[m.id_murid] = m; });
  const top = Object.keys(d.poinPrestasi).map(id => {
    const pel = d.poinPelanggaran[id] || 0, pres = d.poinPrestasi[id];
    return Object.assign({ id, pel, pres, n: d.jumlahPrestasi[id], m: peta[id] }, hitungBersih(pel, pres));
  }).filter(x => x.m).sort((a, b) => b.pres - a.pres).slice(0, 10);
  if (!top.length) { box.innerHTML = '<div class="text-muted small">Belum ada siswa dengan poin prestasi.</div>'; return; }
  box.innerHTML = `<div class="table-wrap"><table class="data-table" style="min-width:520px">
    <thead><tr><th>No</th><th>Siswa</th><th>Kelas</th><th class="text-end">Prestasi</th><th class="text-end">Pelanggaran</th><th class="text-end">Poin Pembinaan</th><th class="text-end">Saldo</th></tr></thead>
    <tbody>${top.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.m.nama)}</td><td>${esc(x.m.kelas)}</td>
      <td class="text-end fw-bold text-success">${x.pres}</td><td class="text-end text-danger">${x.pel}</td><td class="text-end">${x.bersih}</td><td class="text-end text-success">${x.saldo}</td></tr>`).join('')}</tbody></table></div>`;
}
function hapusPrestasiUI(id) {
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = 'Hapus catatan prestasi ini? Poin prestasi siswa akan berkurang dan Poin Pembinaan pelanggarannya bisa bertambah.';
  document.getElementById('confirmDeleteBtn').onclick = async () => {
    modal.hide();
    const d = PresState.data;
    const pos = d ? d.riwayat.findIndex(r => r.id === id) : -1;
    if (pos !== -1) {
      const r = d.riwayat.splice(pos, 1)[0];
      d.poinPrestasi[r.id_murid] = Math.max(0, (d.poinPrestasi[r.id_murid] || 0) - r.poin);
      d.jumlahPrestasi[r.id_murid] = Math.max(0, (d.jumlahPrestasi[r.id_murid] || 0) - 1);
      drawRiwayatPres(); drawTopPres();
      try { presInfoSiswa(); } catch (e) { /* form belum tampil */ }
    }
    const res = await serverHapus('hapusPrestasi', [AppState.token, id]);
    showToast(res.success ? 'Berhasil' : 'Gagal', res.message, res.success ? 'success' : 'danger');
    loadPrestasiData(true);
  };
  modal.show();
}


// ============================================================
// SUPERVISI KEPALA SEKOLAH
// ============================================================
const SupState = { data: null, tampil: [] };
function hariIniWIB() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); }
function chipPredikat(p) {
  const kelas = (p === 'Sangat Baik' || p === 'Baik') ? 'chip-hadir' : p === 'Cukup' ? 'chip-terlambat' : 'chip-alpa';
  return `<span class="chip-status ${kelas}"><span class="dot-lead"></span>${esc(p)}</span>`;
}

async function muatKartuSupervisi() {
  const mount = document.getElementById('supMount');
  if (!mount || !(AppState.peran || []).some(p => p === 'ADM' || p === 'KS')) return;
  const nav = navToken;
  const res = await callServer('getRingkasanSupervisi', [AppState.token]);
  const m2 = document.getElementById('supMount');
  if (nav !== navToken || !m2 || !res.success) return;
  const r = res.data;
  m2.innerHTML = `<div class="card-panel mb-3"><div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
    <div><h6 class="mb-1"><i class="bi bi-clipboard-check text-primary"></i> Supervisi Kepala Sekolah</h6>
      <div class="small text-muted">${r.bulanIni} supervisi bulan ini · rata-rata nilai ${r.rataRata || 0} · ${r.belumDisupervisi} guru belum pernah disupervisi</div></div>
    <button class="btn btn-primary btn-sm" onclick="navigateTo('supervisi')"><i class="bi bi-clipboard-check"></i> Buka Supervisi</button></div></div>`;
}

async function renderSupervisi() {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div class="row g-3 mb-3" id="supStat"></div>
    <div class="card-panel">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 panel-header">
        <h6 class="mb-0"><i class="bi bi-clipboard-check"></i> Supervisi Kepala Sekolah</h6>
        <div class="d-flex flex-wrap gap-2">
          <select class="form-control form-control-sm" id="supFilterGuru" onchange="drawSupervisi()" style="width:auto;max-width:220px"></select>
          <button class="btn btn-ghost btn-sm" id="supRekapPdfBtn" onclick="unduhPdfRekapSupervisi()" title="Unduh rekap sesuai filter guru"><i class="bi bi-file-earmark-pdf text-danger"></i> Unduh PDF</button>
          <button class="btn btn-primary btn-sm" onclick="openSupForm()"><i class="bi bi-plus-lg"></i> Catat Supervisi</button>
        </div>
      </div>
      <div class="table-wrap"><table class="data-table" id="tableSup">
        <thead><tr><th>Tanggal</th><th>Guru</th><th>Kelas / Mapel</th><th>Nilai</th><th>Predikat</th><th>Aksi</th></tr></thead>
        <tbody><tr><td colspan="6"><div class="page-loading"><div class="spinner-border spinner-border-sm text-primary"></div></div></td></tr></tbody>
      </table></div><div id="pagerSup"></div>
    </div>
    <div class="modal fade" id="supFormModal" tabindex="-1"><div class="modal-dialog modal-lg modal-dialog-scrollable"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Catat Supervisi Pembelajaran</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body" id="supFormBody"></div>
      <div class="modal-footer"><span class="me-auto fw-semibold" id="supNilaiLive"></span>
        <button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button>
        <button class="btn btn-primary" id="supSimpanBtn" onclick="submitSupervisi()">Simpan</button></div>
    </div></div></div>
    <div class="modal fade" id="supDetailModal" tabindex="-1"><div class="modal-dialog modal-lg modal-dialog-scrollable"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Detail Supervisi</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body" id="supDetailBody"></div>
      <div class="modal-footer"><button class="btn btn-outline-danger me-auto" id="supDetailPdfBtn"><i class="bi bi-file-earmark-pdf"></i> Unduh PDF</button><button class="btn btn-secondary" data-bs-dismiss="modal">Tutup</button></div>
    </div></div></div>`;
  refreshSupervisi();
}

async function refreshSupervisi() {
  const myNav = navToken;
  const res = await callServer('getDataSupervisi', [AppState.token]);
  if (myNav !== navToken) return;
  const tbody = document.querySelector('#tableSup tbody');
  if (!tbody) return;
  if (!res.success) { tbody.innerHTML = `<tr><td colspan="6">${emptyState(res.message)}</td></tr>`; return; }
  SupState.data = res.data;
  const r = res.data.ringkasan;
  const kartu = (label, nilai) => `<div class="col-6 col-md-3"><div class="card-panel text-center h-100"><div class="small text-muted">${label}</div><div class="fs-4 fw-bold">${nilai}</div></div></div>`;
  document.getElementById('supStat').innerHTML = kartu('Total supervisi', r.total) + kartu('Bulan ini', r.bulanIni) + kartu('Rata-rata nilai', r.rataRata || 0) + kartu('Guru belum disupervisi', r.belumDisupervisi);
  const f = document.getElementById('supFilterGuru');
  const pilih = f.value;
  f.innerHTML = '<option value="">Semua guru</option>' + res.data.guru.map(g => `<option value="${esc(g.id_guru)}">${esc(g.nama)}</option>`).join('');
  f.value = pilih;
  drawSupervisi();
}

function drawSupervisi() {
  const tbody = document.querySelector('#tableSup tbody');
  if (!tbody || !SupState.data) return;
  const f = document.getElementById('supFilterGuru').value;
  SupState.tampil = SupState.data.riwayat.filter(x => !f || x.id_guru === f);
  const page=pageSliceV5831('sup',SupState.tampil,f,drawSupervisi);
  tbody.innerHTML = SupState.tampil.length ? page.rows.map((x, i) => `<tr>
    <td class="text-nowrap">${esc(fmtTgl(x.tanggal))}</td><td>${esc(x.nama_guru)}</td>
    <td>${esc([x.nama_kelas, x.nama_mapel].filter(Boolean).join(' · ') || '-')}</td>
    <td class="fw-semibold">${x.nilai}</td><td>${chipPredikat(x.predikat)}</td>
    <td class="text-nowrap"><button class="btn btn-ghost btn-sm" onclick="lihatSupervisi(${page.offset+i})"><i class="bi bi-eye"></i> Lihat</button>
      <button class="btn btn-ghost btn-sm" title="Unduh lembar supervisi (PDF)" onclick="unduhPdfSupervisi(${page.offset+i})"><i class="bi bi-file-earmark-pdf text-danger"></i></button>
      <button class="btn btn-ghost btn-sm text-danger" onclick="hapusSupervisiUI('${esc(x.id)}')"><i class="bi bi-trash"></i></button></td></tr>`).join('')
    : `<tr><td colspan="6">${emptyState('Belum ada catatan supervisi. Klik "Catat Supervisi".')}</td></tr>`;
  pageMountV5831('pagerSup',page);
}

function openSupForm() {
  const d = SupState.data;
  if (!d) return;
  const opsi = (arr, kosong) => `<option value="">${kosong}</option>` + arr.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  SupState.formIndikator = d.indikator.slice();
  const indikator = barisIndikatorSupV5(SupState.formIndikator, {});
  document.getElementById('supFormBody').innerHTML = `
    <div class="row g-2 mb-3">
      <div class="col-md-4"><label class="form-label">Tanggal</label><input type="date" class="form-control" id="supTanggal" max="${hariIniWIB()}" value="${hariIniWIB()}"></div>
      <div class="col-md-8"><label class="form-label">Guru yang disupervisi</label><select class="form-control" id="supGuru">${'<option value="">— Pilih guru —</option>' + d.guru.map(g => `<option value="${esc(g.id_guru)}">${esc(g.nama)}</option>`).join('')}</select></div>
      <div class="col-md-6"><label class="form-label">Kelas</label><select class="form-control" id="supKelas">${opsi(d.kelas, '— Pilih kelas —')}</select></div>
      <div class="col-md-6"><label class="form-label">Mata pelajaran</label><select class="form-control" id="supMapel">${opsi(d.mapel, '— Pilih mapel —')}</select></div>
    </div>
    <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
      <span class="small text-muted">Skala: 1 = Kurang · 2 = Cukup · 3 = Baik · 4 = Sangat Baik</span>
      <div class="d-flex gap-2 flex-wrap"><button class="btn btn-ghost btn-sm" type="button" onclick="pulihkanIndikatorSupV5()">Pulihkan semua indikator</button><button class="btn btn-outline-primary btn-sm" type="button" onclick="document.getElementById('supTambahPanel').classList.toggle('d-none')"><i class="bi bi-plus-lg"></i> Tambah indikator</button></div>
    </div>
    <div id="supTambahPanel" class="border rounded p-2 mb-3 d-none">
      <div class="row g-2"><div class="col-md-4"><label class="form-label small">Kelompok</label><input id="supTambahKelompok" class="form-control form-control-sm" placeholder="Misalnya Pelaksanaan" maxlength="60" value="Tambahan"></div>
      <div class="col-md-8"><label class="form-label small">Indikator penilaian</label><input id="supTambahTeks" class="form-control form-control-sm" placeholder="Tulis aspek yang dinilai" maxlength="250"></div></div>
      <div class="d-flex align-items-center gap-2 mt-2"><button type="button" id="supTambahBtn" class="btn btn-primary btn-sm" onclick="tambahIndikatorSupV5()">Simpan indikator</button><span class="small text-muted">Tersedia juga untuk supervisi berikutnya.</span></div>
    </div>
    <div class="table-wrap mb-3"><table class="data-table"><tbody id="supIndikatorBody">${indikator}</tbody></table></div>
    <div class="mb-2"><label class="form-label">Temuan / hal baik yang diamati</label><textarea class="form-control" id="supTemuan" rows="2" maxlength="800"></textarea></div>
    <div class="mb-2"><label class="form-label">Rekomendasi pembinaan</label><textarea class="form-control" id="supRekom" rows="2" maxlength="800"></textarea></div>
    <div class="mb-2"><label class="form-label">Rencana tindak lanjut</label><textarea class="form-control" id="supTindak" rows="2" maxlength="400"></textarea></div>`;
  hitungNilaiSup();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('supFormModal')).show();
}
function ambilSkorSup() {
  const skor = {}; let isi = 0;
  (SupState.formIndikator || []).forEach(k => {
    const c = document.querySelector(`input[name="sk_${k.kode}"]:checked`);
    if (c) { skor[k.kode] = Number(c.value); isi++; }
  });
  return { skor, isi };
}
function hitungNilaiSup() {
  const n = SupState.formIndikator.length;
  const { skor, isi } = ambilSkorSup();
  const jumlah = Object.keys(skor).reduce((a, k) => a + skor[k], 0);
  const nilai = isi === n ? Math.round(jumlah / (n * 4) * 1000) / 10 : null;
  const el = document.getElementById('supNilaiLive');
  if (el) el.textContent = nilai === null ? `Terisi ${isi}/${n} indikator` : `Nilai ${nilai} — ${nilai >= 90 ? 'Sangat Baik' : nilai >= 75 ? 'Baik' : nilai >= 60 ? 'Cukup' : 'Perlu Pembinaan'}`;
}
async function submitSupervisi() {
  const n = SupState.formIndikator.length;
  const { skor, isi } = ambilSkorSup();
  const obj = {
    tanggal: document.getElementById('supTanggal').value, id_guru: document.getElementById('supGuru').value,
    nama_kelas: document.getElementById('supKelas').value, nama_mapel: document.getElementById('supMapel').value,
    skor, kode_indikator: SupState.formIndikator.map(k => k.kode), temuan: document.getElementById('supTemuan').value.trim(), rekomendasi: document.getElementById('supRekom').value.trim(),
    tindak_lanjut: document.getElementById('supTindak').value.trim()
  };
  if (!obj.id_guru) return showToast('Peringatan', 'Pilih guru yang disupervisi.', 'warning');
  if (isi < n) return showToast('Peringatan', `Nilai semua indikator dulu (${isi}/${n} terisi).`, 'warning');
  const btn = document.getElementById('supSimpanBtn');
  const label = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner-inline"></span> Menyimpan...';
  const res = await callServer('simpanSupervisi', [AppState.token, obj]);
  btn.disabled = false; btn.innerHTML = label;
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  showToast('Berhasil', res.message, 'success');
  bootstrap.Modal.getOrCreateInstance(document.getElementById('supFormModal')).hide();
  refreshSupervisi();
}
function lihatSupervisi(i) {
  const x = SupState.tampil[i];
  if (!x) return;
  const baris = (x.indikator || SupState.data.indikator).map(k => `<tr><td><span class="text-muted small">${k.kode}</span> ${esc(k.teks)}</td><td class="text-center fw-semibold">${esc(x.skor[k.kode] || '-')}</td></tr>`).join('');
  const blok = (judul, isi) => isi ? `<div class="mb-2"><div class="small text-muted">${judul}</div><div style="white-space:pre-wrap">${esc(isi)}</div></div>` : '';
  document.getElementById('supDetailBody').innerHTML = `
    <div class="mb-3"><div class="fw-bold fs-5">${esc(x.nama_guru)}</div>
      <div class="text-muted small">${esc(fmtTgl(x.tanggal))} · ${esc([x.nama_kelas, x.nama_mapel].filter(Boolean).join(' · ') || '-')} · oleh ${esc(x.pencatat || '-')}</div>
      <div class="mt-2">Nilai <b>${x.nilai}</b> ${chipPredikat(x.predikat)}</div></div>
    <div class="table-wrap mb-3"><table class="data-table"><thead><tr><th>Indikator</th><th class="text-center">Skor</th></tr></thead><tbody>${baris}</tbody></table></div>
    ${blok('Temuan', x.temuan)}${blok('Rekomendasi', x.rekomendasi)}${blok('Tindak lanjut', x.tindak_lanjut)}`;
  document.getElementById('supDetailPdfBtn').onclick = () => unduhPdfSupervisi(i);
  bootstrap.Modal.getOrCreateInstance(document.getElementById('supDetailModal')).show();
}
function hapusSupervisiUI(id) {
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteModal'));
  document.querySelector('#deleteModal .modal-body p').textContent = 'Hapus catatan supervisi ini? Tindakan ini tidak dapat dibatalkan.';
  document.getElementById('confirmDeleteBtn').onclick = async () => {
    modal.hide();
    const d = SupState.data;
    const pos = d ? d.riwayat.findIndex(r => r.id === id) : -1;
    const item = pos !== -1 ? d.riwayat.splice(pos, 1)[0] : null;
    drawSupervisi();
    const res = await serverHapus('hapusSupervisi', [AppState.token, id]);
    if (res.success) showToast('Berhasil', res.message, 'success');
    else { showToast('Gagal menghapus', res.message, 'danger'); if (item && SupState.data === d) { d.riwayat.splice(Math.min(pos, d.riwayat.length), 0, item); drawSupervisi(); } }
    refreshSupervisi();
  };
  modal.show();
}

// ── Unduh PDF Supervisi ──────────────────────────────────────
/** jsPDF (font bawaan) hanya aman untuk karakter Latin-1: ganti simbol umum, buang sisanya. */
function pdfTeks(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/[\u00b7\u2022]/g, '|').replace(/[\u2013\u2014]/g, '-').replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'")
    .replace(/\r/g, '').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '?');
}
function supMetaPdf() {
  const m = (SupState.data && SupState.data.meta) || {};
  return { sekolah: m.sekolah || 'SIMGURU', alamat: m.alamat || '', dicetakOleh: m.dicetakOleh || AppState.nama || '-', dicetakPada: m.dicetakPada || '' };
}
function supSkalaLabel(n) { return ({ 1: 'Kurang', 2: 'Cukup', 3: 'Baik', 4: 'Sangat Baik' })[Number(n)] || '-'; }
function supKopPdf(doc, m, judul, sub) {
  const W = doc.internal.pageSize.getWidth();
  const logo = AppState.logoSrc || '';
  const fmtLogo = /^data:image\/png/.test(logo) ? 'PNG' : /^data:image\/jpe?g/.test(logo) ? 'JPEG' : '';
  if (fmtLogo) { try { doc.addImage(logo, fmtLogo, 14, 8, 16, 16); } catch (e) { /* logo tidak wajib */ } }
  doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(pdfTeks(m.sekolah).toUpperCase(), W / 2, 14, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(pdfTeks(m.alamat), W / 2, 19, { align: 'center' });
  doc.setLineWidth(0.5); doc.line(14, 27, W - 14, 27);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(judul, W / 2, 35, { align: 'center' });
  if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(pdfTeks(sub), W / 2, 40.5, { align: 'center' }); }
  return sub ? 46 : 42;
}
function supFooterPdf(doc, m) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110);
    doc.text('Dicetak oleh ' + pdfTeks(m.dicetakOleh) + (m.dicetakPada ? ' - ' + m.dicetakPada + ' WIB' : ''), 14, H - 7);
    doc.text('Halaman ' + i + ' dari ' + n, W - 14, H - 7, { align: 'right' });
  }
  doc.setTextColor(0);
}
function supTandaTanganPdf(doc, y, kiri, kanan) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  if (y + 42 > H - 14) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(0);
  if (kiri) { doc.text(kiri.jabatan, 14 + 30, y, { align: 'center' }); doc.text('(' + pdfTeks(kiri.nama) + ')', 14 + 30, y + 28, { align: 'center' }); }
  doc.text(kanan.jabatan, W - 14 - 35, y, { align: 'center' }); doc.text('(' + pdfTeks(kanan.nama) + ')', W - 14 - 35, y + 28, { align: 'center' });
}
async function supSiapkanPdf() {
  try { await pastikanPustakaPdf(); return true; }
  catch (e) { showToast('PDF', 'Pustaka PDF gagal dimuat. Periksa koneksi internet lalu coba lagi.', 'danger'); return false; }
}
const supNamaAman = v => String(v || '').replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').substring(0, 40) || 'guru';

/** PDF satu lembar supervisi (lengkap: indikator, temuan, rekomendasi, tindak lanjut, kolom tanda tangan). */
async function unduhPdfSupervisi(i) {
  const x = SupState.tampil[i];
  if (!x || !SupState.data) return showToast('PDF', 'Data supervisi tidak ditemukan. Muat ulang halaman.', 'warning');
  if (!(await supSiapkanPdf())) return;
  const m = supMetaPdf();
  const doc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  let y = supKopPdf(doc, m, 'LEMBAR SUPERVISI PEMBELAJARAN', 'Supervisi Kepala Sekolah');
  doc.autoTable({
    startY: y, theme: 'plain', margin: { left: 14, right: 14 }, styles: { fontSize: 9.5, cellPadding: 1.2 },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' }, 1: { cellWidth: 4 } },
    body: [
      ['Nama guru', ':', pdfTeks(x.nama_guru)],
      ['Tanggal supervisi', ':', fmtTgl(x.tanggal)],
      ['Kelas', ':', pdfTeks(x.nama_kelas || '-')],
      ['Mata pelajaran', ':', pdfTeks(x.nama_mapel || '-')],
      ['Dicatat oleh', ':', pdfTeks(x.pencatat || '-')],
      ['Nilai akhir', ':', x.nilai + '  (' + pdfTeks(x.predikat) + ')']
    ]
  });
  y = doc.lastAutoTable.finalY + 5;
  const body = []; let grup = '';
  (x.indikator || SupState.data.indikator).forEach(k => {
    if (k.kelompok !== grup) { grup = k.kelompok; body.push([{ content: pdfTeks(grup), colSpan: 3, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }]); }
    const v = x.skor[k.kode];
    body.push([k.kode, pdfTeks(k.teks), v ? v + ' - ' + supSkalaLabel(v) : '-']);
  });
  doc.autoTable({
    startY: y, margin: { left: 14, right: 14, bottom: 16 }, styles: { fontSize: 8.5, cellPadding: 1.8 },
    headStyles: { fillColor: [30, 94, 255] }, columnStyles: { 0: { cellWidth: 14 }, 2: { cellWidth: 32 } },
    head: [['Kode', 'Indikator', 'Skor']], body
  });
  y = doc.lastAutoTable.finalY + 6;
  const blok = (judul, isi) => {
    if (!isi) return;
    if (y + 12 > H - 16) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(judul, 14, y); y += 4.8;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.splitTextToSize(pdfTeks(isi), W - 28).forEach(b => { if (y > H - 16) { doc.addPage(); y = 16; } doc.text(b, 14, y); y += 4.3; });
    y += 3;
  };
  blok('Temuan / hal baik yang diamati', x.temuan);
  blok('Rekomendasi pembinaan', x.rekomendasi);
  blok('Rencana tindak lanjut', x.tindak_lanjut);
  supTandaTanganPdf(doc, y + 4, { jabatan: 'Guru yang disupervisi', nama: x.nama_guru }, { jabatan: 'Kepala Sekolah', nama: '.............................' });
  supFooterPdf(doc, m);
  doc.save('Supervisi_' + supNamaAman(x.nama_guru) + '_' + x.tanggal + '.pdf');
  showToast('PDF', 'Lembar supervisi ' + x.nama_guru + ' berhasil diunduh.', 'success');
}

/** PDF rekap seluruh catatan supervisi (mengikuti filter guru yang sedang dipilih). */
async function unduhPdfRekapSupervisi() {
  if (!SupState.data) return showToast('PDF', 'Data supervisi belum dimuat.', 'warning');
  const list = SupState.tampil.length ? SupState.tampil : [];
  if (!list.length) return showToast('PDF', 'Belum ada catatan supervisi untuk diunduh.', 'warning');
  if (!(await supSiapkanPdf())) return;
  const m = supMetaPdf();
  const sel = document.getElementById('supFilterGuru');
  const namaFilter = sel && sel.value ? (sel.options[sel.selectedIndex].text) : '';
  const rata = Math.round(list.reduce((a, r) => a + (Number(r.nilai) || 0), 0) / list.length * 10) / 10;
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const y = supKopPdf(doc, m, 'REKAP SUPERVISI KEPALA SEKOLAH',
    (namaFilter ? 'Guru: ' + namaFilter : 'Semua guru') + ' | Jumlah supervisi: ' + list.length + ' | Rata-rata nilai: ' + rata);
  doc.autoTable({
    startY: y, margin: { left: 14, right: 14, bottom: 16 }, styles: { fontSize: 8, cellPadding: 1.8, valign: 'top' },
    headStyles: { fillColor: [30, 94, 255] }, alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 9 }, 1: { cellWidth: 22 }, 5: { cellWidth: 14, halign: 'center' }, 6: { cellWidth: 26 } },
    head: [['No', 'Tanggal', 'Nama Guru', 'Kelas', 'Mata Pelajaran', 'Nilai', 'Predikat', 'Rekomendasi / Tindak Lanjut']],
    body: list.map((r, i) => [i + 1, fmtTgl(r.tanggal), pdfTeks(r.nama_guru), pdfTeks(r.nama_kelas || '-'), pdfTeks(r.nama_mapel || '-'), r.nilai, pdfTeks(r.predikat),
      pdfTeks([r.rekomendasi, r.tindak_lanjut].filter(Boolean).join(' / ') || '-')])
  });
  supTandaTanganPdf(doc, doc.lastAutoTable.finalY + 10, null, { jabatan: 'Kepala Sekolah', nama: '.............................' });
  supFooterPdf(doc, m);
  doc.save('Rekap_Supervisi_' + (namaFilter ? supNamaAman(namaFilter) : 'Semua_Guru') + '_' + todayStamp() + '.pdf');
  showToast('PDF', 'Rekap supervisi berhasil diunduh.', 'success');
}

// ============================================================
// KIRIM LAPORAN KE EMAIL ORANG TUA
// ============================================================
const KirimState = { murid: [], kelas: [], kuota: 0, batch: 20, status: {}, terpilih: {}, mengirim: false, terbatas: false, terakhir: {} };

async function renderKirimLaporan() {
  const myNav = navToken;
  const container = document.getElementById('app-container');
  const res = await callServer('getDataKirimLaporan', [AppState.token]);
  if (myNav !== navToken) return;
  if (!res.success) { container.innerHTML = emptyState(res.message); return; }
  Object.assign(KirimState, { murid: res.data.murid, kelas: res.data.kelas, kuota: res.data.kuota, batch: res.data.batch || 20, status: {}, terpilih: {}, mengirim: false, terbatas: !!res.data.terbatas, terakhir: res.data.terakhir || {} });
  container.innerHTML = `
    <div class="card-panel">
      <div class="panel-header"><h6 class="mb-0"><i class="bi bi-send"></i> Kirim Laporan ke Email Orang Tua</h6></div>
      <div class="alert alert-info py-2 small mb-3"><i class="bi bi-info-circle"></i> Laporan berisi kehadiran, pelanggaran, dan prestasi siswa pada periode yang dipilih, dikirim ke email orang tua/wali yang tersimpan.
        Sisa kuota email harian: <b id="kirimKuota"></b>.${KirimState.terbatas ? ' Hanya siswa kelas yang Anda walikan yang ditampilkan.' : ''}</div>
      <div class="row g-2 align-items-end mb-3">
        <div class="col-6 col-md-2"><label class="form-label">Periode</label>
          <select class="form-control" id="kirimPeriode" onchange="kirimUbahPeriode()"><option value="harian">Harian</option><option value="bulanan" selected>Bulanan</option><option value="tahunan">Tahunan</option></select></div>
        <div class="col-6 col-md-3"><label class="form-label">Tanggal / bulan / tahun</label><div id="kirimParamBox"></div></div>
        <div class="col-6 col-md-2"><label class="form-label">Kelas</label>
          <select class="form-control" id="kirimKelas" onchange="drawKirimTabel()"><option value="">Semua</option>${KirimState.kelas.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}</select></div>
        <div class="col-6 col-md-3"><label class="form-label">Cari siswa</label><input class="form-control" id="kirimCari" oninput="drawKirimTabel()" placeholder="Nama / NIS"></div>
        <div class="col-12 col-md-2 small">
          <div class="form-check"><input class="form-check-input" type="checkbox" id="kirimIsiHadir" checked><label class="form-check-label" for="kirimIsiHadir">Kehadiran</label></div>
          <div class="form-check"><input class="form-check-input" type="checkbox" id="kirimIsiPel" checked><label class="form-check-label" for="kirimIsiPel">Pelanggaran</label></div>
          <div class="form-check"><input class="form-check-input" type="checkbox" id="kirimIsiPres" checked><label class="form-check-label" for="kirimIsiPres">Prestasi</label></div>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mb-2">
        <button class="btn btn-ghost btn-sm" onclick="kirimPilihSemua(true)"><i class="bi bi-check2-square"></i> Pilih semua yang punya email</button>
        <button class="btn btn-ghost btn-sm" onclick="kirimPilihSemua(false)">Kosongkan pilihan</button>
        <button class="btn btn-primary btn-sm ms-auto" id="btnKirimTerpilih" onclick="kirimKonfirmasi()"><i class="bi bi-send"></i> Kirim ke yang dipilih (<span id="kirimJumlah">0</span>)</button>
      </div>
      <div class="progress mb-1" style="height:8px;display:none" id="kirimProgressBox"><div class="progress-bar" id="kirimProgress" style="width:0%"></div></div>
      <div class="small text-muted mb-2" id="kirimProgresInfo" style="min-height:1.2em"></div>
      <div class="table-wrap" style="max-height:60vh;overflow:auto"><table class="data-table" id="tableKirim">
        <thead><tr><th style="width:36px"></th><th>NIS</th><th>Nama</th><th>Kelas</th><th>Email orang tua</th><th>Status</th><th>Aksi</th></tr></thead><tbody></tbody></table></div><div id="pagerKirim"></div>
    </div>
    <div class="modal fade" id="kirimConfirmModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Kirim laporan?</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body"><p class="mb-0" id="kirimConfirmText"></p></div>
      <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary" id="kirimConfirmBtn">Kirim sekarang</button></div>
    </div></div></div>
    <div class="modal fade" id="kirimPreviewModal" tabindex="-1"><div class="modal-dialog modal-lg modal-dialog-scrollable"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Pratinjau email</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body"><div class="small text-muted mb-2" id="kirimPrevInfo"></div>
        <iframe id="kirimPrevFrame" sandbox style="width:100%;height:480px;border:1px solid var(--border-color);border-radius:8px;background:#fff"></iframe></div>
    </div></div></div>`;
  kirimUbahPeriode();
  drawKirimTabel();
}

function kirimUbahPeriode() {
  const p = document.getElementById('kirimPeriode').value;
  const box = document.getElementById('kirimParamBox');
  const h = hariIniWIB();
  box.innerHTML = p === 'harian' ? `<input type="date" class="form-control" id="kirimParam" value="${h}">`
    : p === 'bulanan' ? `<input type="month" class="form-control" id="kirimParam" value="${h.substring(0, 7)}">`
    : `<input type="number" class="form-control" id="kirimParam" min="2000" max="2100" value="${h.substring(0, 4)}">`;
}
function kirimAmbilParam() {
  const p = document.getElementById('kirimPeriode').value;
  const v = String(document.getElementById('kirimParam').value || '').trim();
  const ok = p === 'harian' ? /^\d{4}-\d{2}-\d{2}$/.test(v) : p === 'bulanan' ? /^\d{4}-\d{2}$/.test(v) : /^\d{4}$/.test(v);
  return ok ? { periode: p, param: v } : null;
}
function kirimAmbilIsi() {
  return { kehadiran: document.getElementById('kirimIsiHadir').checked, pelanggaran: document.getElementById('kirimIsiPel').checked, prestasi: document.getElementById('kirimIsiPres').checked };
}
function kirimChipStatus(id) {
  const st = KirimState.status[id];
  if (!st) {
    const t = KirimState.terakhir[id];
    return t ? `<span class="text-muted small" title="Terakhir laporan dikirim ke orang tua">Terakhir: ${esc(t.label)}</span>` : '<span class="text-muted small">—</span>';
  }
  const peta = {
    terkirim: ['chip-hadir', 'Terkirim'], sudah_terkirim: ['chip-hadir', 'Sudah terkirim'], proses: ['chip-netral', 'Mengirim...'],
    antri: ['chip-netral', 'Menunggu'], tertunda: ['chip-terlambat', 'Tertunda'], kuota_habis: ['chip-terlambat', 'Kuota habis'],
    tanpa_email: ['chip-netral', 'Tanpa email'], email_tidak_valid: ['chip-alpa', 'Email tidak valid'], tidak_diizinkan: ['chip-alpa', 'Tidak diizinkan']
  };
  const [kelas, label] = peta[st.s] || ['chip-alpa', 'Gagal'];
  return `<span class="chip-status ${kelas}" title="${esc(st.pesan || '')}"><span class="dot-lead"></span>${label}</span>`;
}
function kirimDaftarTampil() {
  const kelas = document.getElementById('kirimKelas').value;
  const q = document.getElementById('kirimCari').value.trim().toLowerCase();
  return KirimState.murid.filter(m => (!kelas || m.kelas === kelas) && (!q || (m.nama + ' ' + m.NIS).toLowerCase().includes(q)));
}
function drawKirimTabel() {
  const tbody = document.querySelector('#tableKirim tbody');
  if (!tbody) return;
  setText('kirimKuota', KirimState.kuota < 0 ? 'tidak diketahui' : String(KirimState.kuota));
  const list = kirimDaftarTampil();
  const page=pageSliceV5831('kirim',list,JSON.stringify([pageValueV5831('kirimKelas'),pageValueV5831('kirimCari')]),drawKirimTabel);
  tbody.innerHTML = list.length ? page.rows.map(m => `<tr>
    <td><input type="checkbox" class="form-check-input" ${KirimState.terpilih[m.id_murid] ? 'checked' : ''} ${m.email_ortu ? '' : 'disabled'} onchange="kirimToggle('${esc(m.id_murid)}', this.checked)"></td>
    <td>${esc(m.NIS)}</td><td>${esc(m.nama)}</td><td>${esc(m.kelas)}</td>
    <td style="min-width:230px"><input class="form-control form-control-sm" value="${esc(m.email_ortu)}" placeholder="email orang tua" onchange="kirimSimpanEmail('${esc(m.id_murid)}', this)"></td>
    <td>${kirimChipStatus(m.id_murid)}</td>
    <td class="text-nowrap"><button class="btn btn-ghost btn-sm" title="Pratinjau" onclick="kirimPratinjau('${esc(m.id_murid)}')"><i class="bi bi-eye"></i></button>
      <button class="btn btn-ghost btn-sm" title="Kirim ke siswa ini" onclick="kirimKonfirmasi(['${esc(m.id_murid)}'])" ${m.email_ortu ? '' : 'disabled'}><i class="bi bi-send"></i></button></td></tr>`).join('')
    : `<tr><td colspan="7">${emptyState(KirimState.terbatas ? 'Belum ada kelas yang Anda walikan. Admin dapat menetapkan wali kelas di menu Kelas & Mapel.' : 'Tidak ada siswa yang cocok.')}</td></tr>`;
  pageMountV5831('pagerKirim',page);
  kirimHitungPilihan();
}
function kirimHitungPilihan() { setText('kirimJumlah', String(Object.keys(KirimState.terpilih).filter(k => KirimState.terpilih[k]).length)); }
function kirimToggle(id, on) { if (on) KirimState.terpilih[id] = true; else delete KirimState.terpilih[id]; kirimHitungPilihan(); }
function kirimPilihSemua(on) {
  if (!on) KirimState.terpilih = {};
  else kirimDaftarTampil().forEach(m => { if (m.email_ortu) KirimState.terpilih[m.id_murid] = true; });
  drawKirimTabel();
}
async function kirimSimpanEmail(id, el) {
  const m = KirimState.murid.find(x => x.id_murid === id);
  if (!m) return;
  const lama = m.email_ortu;
  const res = await callServer('simpanEmailOrtu', [AppState.token, id, el.value, m.nama_ortu]);
  if (!res.success) { showToast('Gagal', res.message, 'danger'); el.value = lama; return; }
  m.email_ortu = el.value.trim();
  if (!m.email_ortu) delete KirimState.terpilih[id];
  showToast('Tersimpan', res.message, 'success');
  drawKirimTabel();
}
async function kirimPratinjau(id) {
  const q = kirimAmbilParam();
  if (!q) return showToast('Peringatan', 'Isi periode laporan dengan benar.', 'warning');
  const res = await callServer('getPratinjauLaporanOrtu', [AppState.token, id, q.periode, q.param, kirimAmbilIsi()], 60000);
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  document.getElementById('kirimPrevInfo').textContent = 'Kepada: ' + (res.data.email || '(email belum diisi)') + ' · Subjek: ' + res.data.subject;
  document.getElementById('kirimPrevFrame').srcdoc = res.data.html;
  bootstrap.Modal.getOrCreateInstance(document.getElementById('kirimPreviewModal')).show();
}
function kirimKonfirmasi(ids) {
  if (KirimState.mengirim) return;
  ids = ids || Object.keys(KirimState.terpilih).filter(k => KirimState.terpilih[k]);
  const q = kirimAmbilParam(), isi = kirimAmbilIsi();
  if (!q) return showToast('Peringatan', 'Isi periode laporan dengan benar.', 'warning');
  if (!isi.kehadiran && !isi.pelanggaran && !isi.prestasi) return showToast('Peringatan', 'Pilih minimal satu isi laporan.', 'warning');
  if (!ids.length) return showToast('Peringatan', 'Pilih siswa yang akan dikirimi laporan.', 'warning');
  const kuotaTxt = KirimState.kuota >= 0 && ids.length > KirimState.kuota ? ` Perhatian: sisa kuota hanya ${KirimState.kuota}, sisanya tidak akan terkirim.` : '';
  document.getElementById('kirimConfirmText').textContent = `Kirim laporan ${q.periode} (${q.param}) ke orang tua ${ids.length} siswa?${kuotaTxt}`;
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('kirimConfirmModal'));
  document.getElementById('kirimConfirmBtn').onclick = () => { modal.hide(); kirimJalankan(ids, q, isi); };
  modal.show();
}
/** Galat koneksi (bukan galat logika server) → aman dicoba ulang karena server menolak email ganda. */
function kirimGalatJaringan(msg) { return /waktu permintaan|tidak dapat terhubung/i.test(String(msg || '')); }
/** Galat yang membuat semua permintaan berikutnya pasti gagal juga → hentikan proses. */
function kirimGalatFatal(msg) { return /izin pengiriman|sesi|login|kedaluwarsa|tidak memiliki akses|belum diisi di js\/config/i.test(String(msg || '')); }

async function kirimJalankan(ids, q, isi) {
  KirimState.mengirim = true;
  const btn = document.getElementById('btnKirimTerpilih');
  if (btn) btn.disabled = true;
  const box = document.getElementById('kirimProgressBox'), bar = document.getElementById('kirimProgress');
  const info = () => document.getElementById('kirimProgresInfo');
  const setInfo = t => { const el = info(); if (el) el.textContent = t; };
  if (box) { box.style.display = ''; bar.style.width = '0%'; }
  // Kirim per paket KECIL (maks 5) agar tiap permintaan singkat, progres nyata, dan tidak mudah timeout.
  const UKURAN = Math.max(1, Math.min(KirimState.batch || 20, 5));
  const antrian = ids.slice(), percobaan = {};
  ids.forEach(id => { KirimState.status[id] = { s: 'antri' }; });
  drawKirimTabel();
  let selesai = 0, terkirim = 0, sudah = 0, bermasalah = 0, berhenti = false;
  const tandai = () => { if (bar) bar.style.width = Math.round(selesai / ids.length * 100) + '%'; };
  while (antrian.length && !berhenti) {
    const potong = antrian.splice(0, UKURAN);
    potong.forEach(id => { KirimState.status[id] = { s: 'proses' }; });
    drawKirimTabel();
    setInfo(`Mengirim ${selesai + 1}–${selesai + potong.length} dari ${ids.length} siswa...`);
    const muatan = [AppState.token, { periode: q.periode, param: q.param, ids: potong, isi }];
    let res = await callServer('kirimLaporanOrtu', muatan, 110000);
    if (!res.success && kirimGalatJaringan(res.message)) {
      setInfo('Koneksi terputus, mencoba lagi...');
      res = await callServer('kirimLaporanOrtu', muatan, 110000);
    }
    if (!res.success) {
      potong.forEach(id => { KirimState.status[id] = { s: 'gagal', pesan: res.message }; });
      bermasalah += potong.length; selesai += potong.length;
      showToast('Gagal mengirim', res.message, 'danger');
      if (kirimGalatFatal(res.message)) { berhenti = true; }
      tandai(); drawKirimTabel();
      continue;
    }
    (res.data.hasil || []).forEach(h => {
      if (h.status === 'tertunda' && (percobaan[h.id] = (percobaan[h.id] || 0) + 1) <= 3) {
        KirimState.status[h.id] = { s: 'antri' }; antrian.push(h.id); return;   // server kehabisan waktu → kirim ulang
      }
      KirimState.status[h.id] = { s: h.status, pesan: h.pesan };
      selesai++;
      if (h.status === 'terkirim' || h.status === 'sudah_terkirim') {
        if (h.status === 'terkirim') terkirim++; else sudah++;
        delete KirimState.terpilih[h.id];
        const d = new Date();
        KirimState.terakhir[h.id] = { label: String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') };
      } else bermasalah++;
    });
    if (typeof res.data.kuota === 'number') KirimState.kuota = res.data.kuota;
    tandai(); drawKirimTabel();
  }
  // id yang tidak sempat diproses karena proses dihentikan → bersihkan status "Menunggu"
  ids.forEach(id => { const st = KirimState.status[id]; if (st && (st.s === 'antri' || st.s === 'proses')) delete KirimState.status[id]; });
  KirimState.mengirim = false;
  drawKirimTabel();
  setInfo(berhenti ? 'Pengiriman dihentikan karena ada kendala (lihat pesan di atas).' : `Selesai: ${terkirim + sudah} dari ${ids.length} siswa terkirim.`);
  const b2 = document.getElementById('btnKirimTerpilih');
  if (b2) b2.disabled = false;
  const total = terkirim + sudah;
  showToast('Selesai', `${terkirim} email baru terkirim` + (sudah ? `, ${sudah} sudah terkirim sebelumnya` : '') + (bermasalah ? `, ${bermasalah} bermasalah (lihat kolom Status)` : '') + '.', total === ids.length ? 'success' : 'warning');
}

// ============================================================
// SIMGURU V5 — kartu saldo, indikator supervisi, dan piket siswa
// ============================================================
function topSaldoHtmlV5(top) {
  if (!top) return '';
  return `<section class="card-panel mb-3 dash-leaderboard">
    <div class="panel-header"><div><h6 class="mb-1"><i class="bi bi-trophy" aria-hidden="true"></i> Peringkat saldo poin siswa</h6><p class="small text-muted mb-0">10 saldo positif tertinggi per tingkat. Saldo = prestasi − pelanggaran, minimum 0.</p></div></div>
    <div class="dash-rank-grid">${[7,8,9].map(n => `<article class="dash-rank-panel">
      <div class="dash-rank-title"><h6>Tingkat ${n}</h6><span>${(top[n]||[]).length} siswa</span></div>
      <div class="table-wrap"><table class="data-table dash-rank-table"><thead><tr><th scope="col">#</th><th scope="col">Siswa / Kelas</th><th scope="col" class="text-end">Saldo</th></tr></thead>
      <tbody>${(top[n] || []).length ? top[n].map((r,i) => `<tr><td><span class="dash-rank-num ${i===0?'dash-rank-first':''}">${i+1}</span></td><td><span class="dash-rank-name">${esc(r.nama)}</span><span class="dash-rank-class">${esc(r.kelas)}</span></td><td class="text-end dash-rank-points">${dashNumberV51(r.saldo)}</td></tr>`).join('') : '<tr><td colspan="3" class="text-muted">Belum ada saldo positif.</td></tr>'}</tbody></table></div></article>`).join('')}</div>
  </section>`;
}

function autoInfoHtmlV5(list) {
  const rows = list || [];
  if (!rows.length) return '';
  const kurang = rows.filter(x => !x.nama);
  return `<div class="card-panel"><div class="panel-header"><h6 class="mb-0"><i class="bi bi-link-45deg"></i> Pemetaan Pelanggaran Otomatis</h6></div>
    ${kurang.length ? '<div class="alert alert-warning py-2 small">Pemicu yang belum dipetakan tidak menambah poin. Kelola jenis pelanggaran yang aktif dan pilih pemicunya; jika jenis belum ada, tambahkan dengan nilai poin kebijakan sekolah.</div>' : ''}
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Kejadian</th><th>Jenis pelanggaran aktif</th><th>Poin</th></tr></thead><tbody>${rows.map(x => `<tr><td>${esc(x.pemicu)}</td><td>${x.nama ? esc(x.nama) : '<span class="text-warning fw-semibold">Belum dipetakan / tidak unik</span>'}</td><td>${x.nama ? esc(x.poin) : '—'}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function kelompokIndikatorV5(list) {
  const groups = new Map();
  list.forEach(k => { if (!groups.has(k.kelompok)) groups.set(k.kelompok, []); groups.get(k.kelompok).push(k); });
  return Array.from(groups.values()).flat();
}
function lewatiIndikatorSupV5(kode) {
  if (!/^X[a-f0-9]{12}$/.test(kode)) return;
  const {skor} = ambilSkorSup();
  SupState.formIndikator = SupState.formIndikator.filter(k=>k.kode!==kode);
  document.getElementById('supIndikatorBody').innerHTML = barisIndikatorSupV5(SupState.formIndikator, skor);
  hitungNilaiSup();
}
function pulihkanIndikatorSupV5(){
  const {skor} = ambilSkorSup(); SupState.formIndikator=SupState.data.indikator.slice();
  document.getElementById('supIndikatorBody').innerHTML=barisIndikatorSupV5(SupState.formIndikator,skor);hitungNilaiSup();
}
function barisIndikatorSupV5(list, skor) {
  let grup = '';
  return list.map(k => {
    const kepala = k.kelompok !== grup ? `<tr><td colspan="2" class="fw-bold" style="background:var(--bg-canvas)">${esc(k.kelompok)}</td></tr>` : '';
    grup = k.kelompok;
    const radio = [1,2,3,4].map(n => `<div class="form-check form-check-inline me-2"><input class="form-check-input" type="radio" name="sk_${esc(k.kode)}" id="sk_${esc(k.kode)}_${n}" value="${n}" ${Number(skor[k.kode]) === n ? 'checked' : ''} onchange="hitungNilaiSup()"><label class="form-check-label" for="sk_${esc(k.kode)}_${n}">${n}</label></div>`).join('');
    return kepala + `<tr><td style="min-width:220px"><span class="text-muted small">${esc(k.kode)}</span> ${esc(k.teks)}${/^X[a-f0-9]{12}$/.test(k.kode) ? ` <button type="button" class="btn btn-link btn-sm p-0" onclick="lewatiIndikatorSupV5('${k.kode}')">Lewati</button>` : ''}</td><td class="text-nowrap">${radio}</td></tr>`;
  }).join('');
}
async function tambahIndikatorSupV5() {
  const teks = document.getElementById('supTambahTeks').value.trim(), kelompok = document.getElementById('supTambahKelompok').value.trim();
  if (!teks || !kelompok) return showToast('Indikator', 'Isi kelompok dan indikator penilaian.', 'warning');
  const btn = document.getElementById('supTambahBtn'), simpan = document.getElementById('supSimpanBtn');
  const nav = navToken;
  btn.disabled = true; simpan.disabled = true;
  const res = await callServer('tambahIndikatorSupervisi', [AppState.token, { teks, kelompok }]);
  if (nav !== navToken || !document.getElementById('supIndikatorBody')) return;
  btn.disabled = false; simpan.disabled = false;
  if (!res.success) return showToast('Gagal', res.message, 'danger');
  const {skor} = ambilSkorSup();
  SupState.data.indikator = kelompokIndikatorV5(SupState.data.indikator.concat(res.data));
  SupState.formIndikator = kelompokIndikatorV5(SupState.formIndikator.concat(res.data));
  document.getElementById('supIndikatorBody').innerHTML = barisIndikatorSupV5(SupState.formIndikator, skor);
  document.getElementById('supTambahTeks').value = '';
  document.getElementById('supTambahPanel').classList.add('d-none');
  hitungNilaiSup();
  showToast('Berhasil', res.message, 'success');
}

const PiketV5 = { data:null, rows:[], edits:new Map(), request:0, saving:false, kelas:'', roster:null, rosterTime:0, rosterToken:null };
// Nilai historis disimpan tanpa migrasi; label laporan menyesuaikan dengan ceklis baru.
const PiketStatusV5 = ['Melaksanakan','Tidak melaksanakan','Izin/Sakit'];
function pilihanCeklisPiketV54() { return PiketV5.jenis === 'Zonasi' ? ['Piket','Tidak Piket','Izin/Sakit'] : ['Piket','Tidak Piket']; }
function labelPiketV5(s) { return s === 'Melaksanakan' ? 'Piket' : s === 'Tidak melaksanakan' ? 'Tidak Piket' : s || 'Belum tercatat'; }
function pilihanPiketV5(s) { return s === 'Melaksanakan' ? 'Piket' : s === 'Tidak melaksanakan' ? 'Tidak Piket' : s === 'Izin/Sakit' ? 'Izin/Sakit' : ''; }
function teksPiketV58(v) {return String(v??'').trim();}
function cacheDaftarPiketV58(token) {
  return !!token&&Array.isArray(PiketV5.roster)&&PiketV5.rosterToken===token&&Date.now()-PiketV5.rosterTime<60000;
}
function gagalMuatPiketV58(mount,message) {
  PiketV5.data=null;PiketV5.rows=[];PiketV5.edits=new Map();
  mount.innerHTML=`<div class="card-panel"><div class="alert alert-warning mb-3" role="alert"><i class="bi bi-exclamation-triangle me-2"></i>${esc(message)}</div><button class="btn btn-primary btn-sm" type="button" onclick="muatPiketV5(false,true)"><i class="bi bi-arrow-clockwise"></i> Coba lagi</button></div>`;
}
function renderPiketSiswaV5() {
  PiketV5.data = null; PiketV5.rows = []; PiketV5.edits = new Map(); PiketV5.saving = false;
  if(!cacheDaftarPiketV58(AppState.token)){PiketV5.kelas='';PiketV5.roster=null;PiketV5.rosterTime=0;PiketV5.rosterToken=null;}
  document.getElementById('app-container').innerHTML = `
    <div class="card-panel mb-3">
      <div class="panel-header d-flex flex-wrap align-items-center justify-content-between gap-2"><h6 class="mb-0"><i class="bi bi-calendar-check"></i> Absen Piket Siswa</h6><button class="btn btn-ghost btn-sm" onclick="if(!PiketV5.edits.size||confirm('Perubahan belum disimpan. Buka laporan?'))navigateTo('laporanPiketSiswa')"><i class="bi bi-file-earmark-bar-graph"></i> Laporan</button></div>
      <div class="row g-2 align-items-end"><div class="col-6 col-md-3"><label for="piketTglV5" class="form-label small">Tanggal tugas</label><input id="piketTglV5" type="date" class="form-control" value="${todayStamp()}" max="${todayStamp()}" onchange="muatPiketV5(true)"></div>
        <div class="col-6 col-md-3"><label for="piketJenisV5" class="form-label small">Jenis piket</label><select id="piketJenisV5" class="form-select" onchange="muatPiketV5(true)"><option>Zonasi</option><option>Kelas</option></select></div>
        <div class="col-auto"><button class="btn btn-ghost" id="piketMuatBtnV58" onclick="muatPiketV5(true,true)"><i class="bi bi-arrow-clockwise"></i> Muat ulang</button></div>
        ${punyaPeran(['ADM','KS','WKS','BK']) ? '<div class="col-auto"><button id="piketSyncV5" class="btn btn-ghost" onclick="sinkronPiketUIV5()"><i class="bi bi-arrow-repeat"></i> Sinkron ulang poin</button></div>' : ''}</div>
    </div>
    <div id="piketKontenV5">${spinnerHtml()}</div>`;
  muatPiketV5();
}
async function muatPiketV5(periksaEdit=false,forceFull=false) {
  if (PiketV5.saving) return;
  const t=document.getElementById('piketTglV5'), j=document.getElementById('piketJenisV5'), mount=document.getElementById('piketKontenV5');
  if (!t||!j||!mount) return;
  if (periksaEdit && PiketV5.edits.size && !window.confirm('Perubahan ceklis belum disimpan. Buang perubahan?')) {
    t.value=PiketV5.tanggal; j.value=PiketV5.jenis; return;
  }
  const oldClass=document.getElementById('piketKelasV5');
  if(oldClass)PiketV5.kelas=teksPiketV58(oldClass.value);
  PiketV5.data=null;PiketV5.rows=[];PiketV5.edits=new Map();
  const nav=navToken,request=++PiketV5.request,tanggal=t.value,jenis=j.value,token=AppState.token;
  const aktif=()=>nav===navToken&&request===PiketV5.request&&token===AppState.token&&document.getElementById('piketKontenV5')===mount;
  const btn=document.getElementById('piketMuatBtnV58');
  if(btn)btn.disabled=true;
  mount.innerHTML='<div class="page-loading py-4" role="status"><div class="spinner-border text-primary" aria-hidden="true"></div><p class="mt-3 mb-0">Memuat daftar siswa dan status piket...</p></div>';
  try {
    if(!tanggal||tanggal>todayStamp()){gagalMuatPiketV58(mount,'Pilih tanggal hari ini atau sebelumnya.');return;}
    const reuse=!forceFull&&cacheDaftarPiketV58(token);
    // Read-only request: 30 detik normal, 45 detik saat pengguna mencoba ulang.
    const res=await callServer('getPiketSiswa',[token,tanggal,jenis,reuse],forceFull?45000:30000);
    if(!aktif())return;
    if(!res||!res.success){gagalMuatPiketV58(mount,res?.message||'Daftar piket tidak dapat dimuat.');return;}
    const d=res.data;
    if(!d||!Array.isArray(d.rows)||!Array.isArray(d.otomatis))throw Error('Format data piket tidak lengkap. Pastikan backend sudah diperbarui.');
    if(Array.isArray(d.murid)){
      PiketV5.roster=d.murid;PiketV5.rosterTime=Date.now();PiketV5.rosterToken=token;
    }else if(!reuse||!Array.isArray(PiketV5.roster))throw Error('Daftar siswa tidak tersedia.');
    const all=new Map();
    PiketV5.roster.forEach(m=>{
      const id=teksPiketV58(m?.id_murid);
      if(id)all.set(id,{id,nama:teksPiketV58(m.nama),NIS:teksPiketV58(m.NIS),kelas:teksPiketV58(m.kelas),rec:null});
    });
    d.rows.forEach(r=>{
      const id=teksPiketV58(r?.id_murid);
      if(!id)return; // baris historis tanpa ID tidak dapat diubah melalui ceklis
      const kelas=teksPiketV58(r.kelas),NIS=teksPiketV58(r.NIS);
      if(!all.has(id))all.set(id,{id,nama:teksPiketV58(r.nama_murid),NIS,kelas,rec:null,riwayat:true});
      const m=all.get(id);m.rec=r;m.kelas=kelas||m.kelas;m.NIS=m.NIS||NIS;
    });
    const bandingKelas=new Intl.Collator('id',{numeric:true}),bandingNama=new Intl.Collator('id');
    PiketV5.rows=[...all.values()].sort((a,b)=>bandingKelas.compare(a.kelas,b.kelas)||bandingNama.compare(a.nama,b.nama));
    PiketV5.data=d;PiketV5.tanggal=tanggal;PiketV5.jenis=jenis;
    gambarPiketV5();
  } catch(e) {
    if(!aktif())return;
    console.error('[SIMGURU] Piket: gagal memuat atau menampilkan data',e);
    gagalMuatPiketV58(mount,'Daftar piket gagal ditampilkan. '+(e?.message||'Periksa koneksi lalu coba lagi.'));
  } finally {
    if(aktif()&&btn)btn.disabled=false;
  }
}
function chipPiketV5(status) {
  const c=status==='Melaksanakan'?'hadir':status==='Tidak melaksanakan'?'alpa':status==='Izin/Sakit'?'izin':'terlambat';
  return status ? `<span class="chip-status chip-${c}">${esc(labelPiketV5(status))}</span>` : '<span class="text-muted small">Belum tercatat</span>';
}
function gambarPiketV5() {
  const d=PiketV5.data,mount=document.getElementById('piketKontenV5');if(!d||!mount)return;
  const pemicu=(d.otomatis||[]).find(x=>x.pemicu===(PiketV5.jenis==='Zonasi'?'Piket zonasi':'Piket kelas'));
  const kelas=[...new Set(PiketV5.rows.map(m=>teksPiketV58(m.kelas)).filter(Boolean))].sort(new Intl.Collator('id',{numeric:true}).compare);
  PiketV5.kelas=teksPiketV58(PiketV5.kelas);
  if(!kelas.includes(PiketV5.kelas)) PiketV5.kelas=kelas[0]||'';
  mount.innerHTML=`<div class="card-panel">
    <div class="panel-header"><div><h6 class="mb-1"><i class="bi bi-clipboard2-check"></i> Ceklis Piket ${esc(PiketV5.jenis)}</h6><div class="small text-muted">${esc(fmtTgl(PiketV5.tanggal))}</div></div></div>
    ${pemicu&&pemicu.nama?`<div class="alert alert-info py-2 small">Tidak Piket → <b>${esc(pemicu.nama)}</b> · <b>${esc(pemicu.poin)} poin</b> otomatis dari Jenis Pelanggaran.</div>`:'<div class="alert alert-warning py-2 small">Pemetaan Jenis Pelanggaran belum tersedia. Ceklis Tidak Piket tidak bisa disimpan sampai admin mengaturnya.</div>'}
    <div class="row g-2 mb-2 align-items-end">
      <div class="col-md-3"><label class="form-label small" for="piketKelasV5">Kelas</label><select id="piketKelasV5" class="form-select form-select-sm" onchange="PiketV5.kelas=this.value;drawCeklisPiketV5()"><option value="">— Pilih kelas —</option>${kelas.map(k=>`<option ${k===PiketV5.kelas?'selected':''} value="${esc(k)}">${esc(k)}</option>`).join('')}</select></div>
      <div class="col-md-4"><label class="form-label small" for="piketSearchV5">Cari siswa</label><input id="piketSearchV5" class="form-control form-control-sm" placeholder="Cari nama / NIS..." oninput="drawCeklisPiketV5()"></div>
      <div class="col-6 col-md-2 d-grid"><button type="button" id="piketSemuaV5" class="btn btn-ghost btn-sm" onclick="piketSemuaV5()"><i class="bi bi-check2-all text-success"></i> Piket Semua</button></div>
      <div class="col-6 col-md-3 d-grid"><button type="button" id="piketSimpanV5" class="btn btn-primary btn-sm" onclick="simpanPiketUIV5()"><i class="bi bi-save"></i> Simpan Ceklis</button></div>
      ${PiketV5.jenis==='Zonasi'?'<div class="col-md-6"><label for="piketLokasiV5" class="form-label small">Lokasi zonasi (opsional)</label><input id="piketLokasiV5" class="form-control form-control-sm" maxlength="120" placeholder="Contoh: Taman depan (kosong = lokasi lama / Zonasi)"></div>':''}
    </div>
    <div id="piketSummaryV5" class="small text-muted mb-2" aria-live="polite"></div>
    <div id="piketListV5"></div>
    <p class="small text-muted mb-0 mt-2">Centang hanya siswa yang bertugas. Baris kosong tidak dikenai poin.${PiketV5.jenis==='Zonasi'?' Izin/Sakit tidak memicu pelanggaran piket.':''} Pilih status lain untuk koreksi; poin otomatis disesuaikan saat disimpan.</p>
  </div>`;
  drawCeklisPiketV5();
}
function efektifPiketV5(m) { return PiketV5.edits.has(m.id)?PiketV5.edits.get(m.id):pilihanPiketV5(m.rec&&m.rec.status); }
function daftarCeklisPiketV5() {
  const kelas=document.getElementById('piketKelasV5').value,q=document.getElementById('piketSearchV5').value.trim().toLowerCase();
  return PiketV5.rows.filter(m=>(kelas?teksPiketV58(m.kelas)===teksPiketV58(kelas):!!q)&&(!q||String(m.nama).toLowerCase().includes(q)||String(m.NIS).toLowerCase().includes(q)));
}
function ubahCeklisPiketV5(i,status,checked) {
  if(PiketV5.saving)return;
  const m=PiketV5.rows[i];if(!m||!pilihanCeklisPiketV54().includes(status))return;
  const asli=pilihanPiketV5(m.rec&&m.rec.status);
  // Unchecking an unsaved selection restores the original; saved records are corrected via opposite option.
  if(!checked||status===asli) PiketV5.edits.delete(m.id);
  else PiketV5.edits.set(m.id,status);
  drawCeklisPiketV5();
}
function piketSemuaV5() {
  if(PiketV5.saving)return;
  if(!document.getElementById('piketKelasV5').value)return showToast('Piket','Pilih kelas terlebih dahulu.','warning');
  const list=daftarCeklisPiketV5().filter(m=>!efektifPiketV5(m)&&(!m.rec||m.rec.status==='Dijadwalkan'));
  if(!list.length)return showToast('Piket','Tidak ada siswa yang belum diceklis.','info');
  if(!window.confirm('Tandai '+list.length+' siswa yang ditampilkan sebagai Piket? Pastikan seluruhnya memang bertugas.'))return;
  list.forEach(m=>PiketV5.edits.set(m.id,'Piket'));drawCeklisPiketV5();
}
function drawCeklisPiketV5() {
  const box=document.getElementById('piketListV5'),sum=document.getElementById('piketSummaryV5');if(!box)return;
  const indices=new Map(PiketV5.rows.map((m,i)=>[m.id,i]));
  const list=daftarCeklisPiketV5(), counts={Piket:0,'Tidak Piket':0,'Izin/Sakit':0,belum:0};
  list.forEach(m=>{const s=efektifPiketV5(m);counts[s||'belum']++;});
  sum.innerHTML=`Piket <b>${counts.Piket}</b> · Tidak Piket <b>${counts['Tidak Piket']}</b> · ${PiketV5.jenis==='Zonasi'||counts['Izin/Sakit']?`Izin/Sakit <b>${counts['Izin/Sakit']}</b> · `:''}Belum diceklis <b>${counts.belum}</b>`+(PiketV5.edits.size?` · <span class="text-warning fw-semibold">${PiketV5.edits.size} perubahan belum disimpan</span>`:'');
  const page=pageSliceV5831('piket',list,JSON.stringify([PiketV5.tanggal,PiketV5.jenis,pageValueV5831('piketKelasV5'),pageValueV5831('piketSearchV5')]),drawCeklisPiketV5);
  if(!list.length){box.innerHTML=emptyState('Pilih kelas atau cari siswa.');return;}
  box.innerHTML=`<div class="table-wrap"><table class="data-table manual-table piket-checklist" style="min-width:600px">
    <thead><tr><th>No</th><th>Murid</th><th>Status Saat Ini</th><th class="text-center th-hadir">Piket</th><th class="text-center th-alpa">Tidak Piket</th>${PiketV5.jenis==='Zonasi'?'<th class="text-center th-izin">Izin/Sakit</th>':''}<th>Lokasi</th></tr></thead>
    <tbody>${page.rows.map((m,i)=>{
      const s=efektifPiketV5(m),idx=indices.get(m.id),cell=(status,cls)=>`<td class="text-center"><input type="checkbox" class="chk-status ${cls}" ${s===status?'checked':''} ${PiketV5.saving?'disabled':''} onchange="ubahCeklisPiketV5(${idx},'${status}',this.checked)" aria-label="${status} ${esc(m.nama)}"></td>`;
      return `<tr class="${s==='Piket'?'row-hadir':s==='Tidak Piket'?'row-tidak-piket':s==='Izin/Sakit'?'row-izin-piket':''}"><td>${page.offset+i+1}</td><td><div class="fw-semibold">${esc(m.nama)}</div><div class="text-muted" style="font-size:.72rem;">NIS ${esc(m.NIS||'—')} · ${esc(m.kelas)}</div></td><td>${chipPiketV5(m.rec&&m.rec.status)}</td>${cell('Piket','chk-hadir')}${cell('Tidak Piket','chk-alpa')}${PiketV5.jenis==='Zonasi'?cell('Izin/Sakit','chk-izin'):''}<td>${esc(m.rec&&m.rec.lokasi||'—')}</td></tr>`;
    }).join('')}</tbody></table></div>`+pageNavV5831(page);
}
async function simpanPiketUIV5() {
  if(!PiketV5.data||PiketV5.saving)return;
  const items=PiketV5.rows.filter(m=>PiketV5.edits.has(m.id)).map(m=>({id_murid:m.id,status:PiketV5.edits.get(m.id),status_asli:m.rec?String(m.rec.status||''):''}));
  if(!items.length)return showToast('Piket','Belum ada perubahan untuk disimpan.','warning');
  const negatif=items.filter(i=>i.status==='Tidak Piket').length;
  if(negatif&&!window.confirm('Simpan '+items.length+' ceklis? '+negatif+' siswa berstatus Tidak Piket akan mendapat poin pelanggaran sesuai master.'))return;
  const nav=navToken,request=PiketV5.request,btn=document.getElementById('piketSimpanV5'), label=btn.innerHTML;
  const lokasi=document.getElementById('piketLokasiV5');
  const obj={tanggal:PiketV5.tanggal,jenis:PiketV5.jenis,lokasi:lokasi?lokasi.value.trim():'',items};
  const controls=[...document.querySelectorAll('#piketKontenV5 input,#piketKontenV5 button,#piketKontenV5 select,#piketTglV5,#piketJenisV5,#piketSyncV5')];
  PiketV5.saving=true; controls.forEach(e=>e.disabled=true);btn.textContent='Menyimpan...';
  let res;
  try {res=await callServer('simpanCeklisPiketSiswa',[AppState.token,obj],90000);}
  catch(e){res={success:false,message:'Koneksi gagal. Periksa data dan coba lagi.'};}
  if(nav!==navToken||request!==PiketV5.request)return;
  PiketV5.saving=false;controls.forEach(e=>e.disabled=false);btn.innerHTML=label;
  showToast(res.success?'Piket tersimpan':'Periksa penyimpanan',res.message,res.success?'success':'danger');
  if(res.success){
    PiketV5.edits.clear();
    if(res.data&&Array.isArray(res.data.savedRows)){
      const saved=new Map(res.data.savedRows.map(r=>[String(r.id_murid),r]));
      PiketV5.rows.forEach(m=>{if(saved.has(m.id))m.rec=saved.get(m.id);});
      drawCeklisPiketV5();
    }else muatPiketV5();
  }
}
async function sinkronPiketUIV5() {
  if (PiketV5.saving) return;
  if(PiketV5.edits.size) return showToast('Sinkron','Simpan ceklis terlebih dahulu.','warning');
  const t = document.getElementById('piketTglV5').value, btn=document.getElementById('piketSyncV5');
  if (!t || t > todayStamp()) return showToast('Sinkron','Pilih tanggal hari ini atau sebelumnya.','warning');
  if (!window.confirm('Sinkronkan ulang poin absensi dan piket yang sudah dicatat pada ' + t + '?')) return;
  const nav = navToken; btn.disabled = true;
  const res = await callServer('sinkronOtomatisV5',[AppState.token,t],90000);
  if (nav !== navToken) return;
  btn.disabled=false; showToast(res.success?'Sinkron selesai':'Gagal',res.message,res.success?'success':'danger');
  if (res.success) muatPiketV5();
}

const LaporanPiketV5 = {data:null,request:0};
const KolPiketV5 = [
  ['Nama siswa','nama_murid',32],['NIS','NIS',13],['Kelas','kelas',16],
  ['Piket','piket',12],['Tidak Piket','tidak_piket',15],['Izin/Sakit','izin_sakit',14],['Total','total',12]
];
function renderLaporanPiketV5() {
  LaporanPiketV5.data=null;
  const hari=todayStamp();
  document.getElementById('app-container').innerHTML=`<div class="card-panel mb-3">
    <div class="panel-header"><h6 class="mb-0"><i class="bi bi-file-earmark-bar-graph"></i> Laporan Piket Zonasi &amp; Kelas</h6></div>
    <div class="row g-2 align-items-end"><div class="col-6 col-md"><label for="lpikDari" class="form-label small">Dari tanggal</label><input id="lpikDari" type="date" class="form-control" value="${hari.slice(0,7)}-01" onchange="resetLaporanPiketV5(true)"></div>
      <div class="col-6 col-md"><label for="lpikSampai" class="form-label small">Sampai tanggal</label><input id="lpikSampai" type="date" class="form-control" value="${hari}" onchange="resetLaporanPiketV5(true)"></div>
      <div class="col-6 col-md"><label for="lpikJenis" class="form-label small">Jenis</label><select id="lpikJenis" class="form-select" onchange="resetLaporanPiketV5(false)"><option value="">Semua jenis</option><option>Zonasi</option><option>Kelas</option></select></div>
      <div class="col-6 col-md"><label for="lpikKelas" class="form-label small">Kelas</label><select id="lpikKelas" class="form-select" onchange="resetLaporanPiketV5(false)"><option value="">Semua kelas</option></select></div>
      <div class="col-6 col-md"><label for="lpikStatus" class="form-label small">Status piket</label><select id="lpikStatus" class="form-select" onchange="resetLaporanPiketV5(false)"><option value="">Semua status</option>${PiketStatusV5.map(st=>`<option value="${esc(st)}">${esc(labelPiketV5(st))}</option>`).join('')}</select></div></div>
    <div class="d-flex flex-wrap gap-2 mt-3"><button class="btn btn-primary btn-sm" id="lpikTampil" onclick="muatLaporanPiketV5()"><i class="bi bi-search"></i> Tampilkan</button>
      <button id="lpikExcel" class="btn btn-ghost btn-sm" disabled onclick="excelPiketV5()"><i class="bi bi-file-earmark-excel text-success"></i> Unduh Excel</button>
      <button id="lpikPdf" class="btn btn-ghost btn-sm" disabled onclick="pdfPiketV5()"><i class="bi bi-file-earmark-pdf text-danger"></i> Unduh PDF</button></div></div>
    <div id="lpikHasil">${emptyState('Pilih periode lalu klik Tampilkan.')}</div>`;
  muatLaporanPiketV5();
}
function resetLaporanPiketV5(resetKelas) {
  LaporanPiketV5.data=null; LaporanPiketV5.request++;
  if(resetKelas) document.getElementById('lpikKelas').innerHTML='<option value="">Semua kelas</option>';
  document.getElementById('lpikExcel').disabled=true; document.getElementById('lpikPdf').disabled=true;
  document.getElementById('lpikTampil').disabled=false;
  document.getElementById('lpikHasil').innerHTML=emptyState('Klik Tampilkan untuk periode/filter baru.');
}
async function muatLaporanPiketV5() {
  const dari=document.getElementById('lpikDari').value,sampai=document.getElementById('lpikSampai').value,jenis=document.getElementById('lpikJenis').value,kelas=document.getElementById('lpikKelas').value,status=document.getElementById('lpikStatus').value;
  if(!dari||!sampai||dari>sampai) return showToast('Laporan','Rentang tanggal tidak valid.','warning');
  const nav=navToken, request=++LaporanPiketV5.request, btn=document.getElementById('lpikTampil'), mount=document.getElementById('lpikHasil');
  LaporanPiketV5.data=null; btn.disabled=true; document.getElementById('lpikExcel').disabled=true; document.getElementById('lpikPdf').disabled=true; mount.innerHTML=spinnerHtml();
  const res=await callServer('getRekapPiketSiswaV55',[AppState.token,dari,sampai,jenis,kelas,status],90000);
  if(nav!==navToken||request!==LaporanPiketV5.request)return;
  btn.disabled=false;
  if(!res.success){mount.innerHTML=emptyState(res.message);return;}
  LaporanPiketV5.data=res.data;
  const sel=document.getElementById('lpikKelas');
  sel.innerHTML='<option value="">Semua kelas</option>'+res.data.kelasList.map(k=>`<option value="${esc(k)}">${esc(k)}</option>`).join('');sel.value=kelas;
  document.getElementById('lpikExcel').disabled=false;document.getElementById('lpikPdf').disabled=false;
  drawLaporanPiketV5831();
}
function drawLaporanPiketV5831(){
  const d=LaporanPiketV5.data,mount=document.getElementById('lpikHasil');
  if(!d||!mount)return;
  const page=pageSliceV5831('lpik',d.rows,subPiketV5(d.meta),drawLaporanPiketV5831);
  mount.innerHTML=`<div class="card-panel"><div class="panel-header"><div><h6 class="mb-1">Rekap Piket per Siswa</h6><div class="small text-muted">${esc(subPiketV5(d.meta))}</div></div></div>
    <div class="row g-2 mb-3"><div class="col-6 col-md"><div class="border rounded p-2"><span class="small text-muted">Jumlah siswa</span><div class="fw-bold fs-5">${d.rows.length}</div></div></div>${PiketStatusV5.map(st=>`<div class="col-6 col-md"><div class="border rounded p-2"><span class="small text-muted">${esc(labelPiketV5(st))}</span><div class="fw-bold fs-5">${d.total[st]||0}</div></div></div>`).join('')}</div>
    <div class="table-wrap"><table class="data-table" style="min-width:690px"><thead><tr><th>No</th>${KolPiketV5.map(k=>`<th>${esc(k[0])}</th>`).join('')}</tr></thead>
    <tbody>${d.rows.length ? page.rows.map((r,i)=>`<tr><td>${page.offset+i+1}</td>${KolPiketV5.map(k=>`<td>${esc(valPiketV5(r,k[1]))}</td>`).join('')}</tr>`).join(''):'<tr><td colspan="8">Tidak ada catatan piket pada periode ini.</td></tr>'}</tbody></table></div>${pageNavV5831(page)}</div>`;
}
function subPiketV5(m){return fmtTgl(m.dari)+' – '+fmtTgl(m.sampai)+' | '+(m.jenis||'Semua jenis')+' | '+(m.kelas?'Kelas '+m.kelas:'Semua kelas')+' | '+(m.status?labelPiketV5(m.status):'Semua status');}
function valPiketV5(r,k){return ['piket','tidak_piket','izin_sakit','total'].includes(k)?Number(r[k]||0):String(r[k]??'');}
function namaFilePiketV5(m,ext){return 'Laporan_Piket_'+m.dari+'_'+m.sampai+(m.jenis?'_'+m.jenis:'')+(m.kelas?'_'+String(m.kelas).replace(/[^\w-]+/g,'_'):'')+(m.status?'_'+labelPiketV5(m.status).replace(/[^\w-]+/g,'_'):'')+'.'+ext;}
async function excelPiketV5(){
  const d=LaporanPiketV5.data;if(!d)return;if(!(await excelReady()))return;
  const m=d.meta, kop=[[m.sekolah],[m.alamat],['REKAP PIKET PER SISWA'],[subPiketV5(m)],['Dicetak oleh: '+m.dicetakOleh+' | '+m.dicetakPada+' WIB'],[]];
  const wb=XLSX.utils.book_new(), ring=XLSX.utils.aoa_to_sheet(kop.concat([['Status','Jumlah']],PiketStatusV5.map(st=>[labelPiketV5(st),d.total[st]||0]),[['Jumlah siswa',d.rows.length]]));
  const detail=XLSX.utils.aoa_to_sheet(kop.concat([['No'].concat(KolPiketV5.map(k=>k[0]))],d.rows.map((r,i)=>[i+1].concat(KolPiketV5.map(k=>valPiketV5(r,k[1]))))));
  ring['!cols']=[{wch:32},{wch:15}];detail['!cols']=[{wch:5}].concat(KolPiketV5.map(k=>({wch:k[2]})));
  detail['!merges']=kop.slice(0,5).map((_,i)=>({s:{r:i,c:0},e:{r:i,c:KolPiketV5.length}}));
  XLSX.utils.book_append_sheet(wb,ring,'Ringkasan');XLSX.utils.book_append_sheet(wb,detail,'Rekap Per Siswa');XLSX.writeFile(wb,namaFilePiketV5(m,'xlsx'));
}
async function pdfPiketV5(){
  const d=LaporanPiketV5.data;if(!d)return;
  try{await pastikanPustakaPdf();}catch(e){return showToast('PDF','Pustaka PDF gagal dimuat. Periksa koneksi internet.','danger');}
  const m=d.meta,doc=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();
  let y=supKopPdf(doc,m,'REKAP PIKET PER SISWA',subPiketV5(m));
  doc.autoTable({startY:y,head:[['Jumlah siswa'].concat(PiketStatusV5.map(labelPiketV5))],body:[[d.rows.length].concat(PiketStatusV5.map(st=>d.total[st]||0))],margin:{left:14,right:14},headStyles:{fillColor:[30,94,255]},styles:{fontSize:9}});
  y=doc.lastAutoTable.finalY+5;
  doc.autoTable({startY:y,head:[['No'].concat(KolPiketV5.map(k=>k[0]))],body:d.rows.length?d.rows.map((r,i)=>[i+1].concat(KolPiketV5.map(k=>pdfTeks(valPiketV5(r,k[1]))))):[[{content:'Tidak ada catatan pada periode ini.',colSpan:8}]],margin:{left:14,right:14,bottom:14},styles:{fontSize:8,cellPadding:1.4,overflow:'linebreak'},headStyles:{fillColor:[30,94,255]}});
  supFooterPdf(doc,m);doc.save(namaFilePiketV5(m,'pdf'));
}
