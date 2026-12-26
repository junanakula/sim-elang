/* SIMGURU V5.8.3.3 — impor workbook pemulihan asli V7.2.4. */
const DB_SCHEMA_V5833 = Object.freeze({"Guru":["id_guru","NIP","NUPTK","nama","jenis_kelamin","no_hp","email","mapel_utama","status_kepegawaian","id_foto_drive","status_aktif"],"Murid":["id_murid","NIS","NISN","nama","jenis_kelamin","tanggal_lahir","alamat","id_kelas","no_hp","status_keaktifan","kode_qr","id_foto_drive","nama_ortu","email_ortu"],"Kelas":["id_kelas","nama_rombel","tingkat","id_wali_kelas","ruang","nama_wali_kelas"],"Mapel":["id_mapel","nama_mapel","kelompok","KKM_KKTP"],"Jadwal":["id_jadwal","hari","jam_ke","waktu_mulai","waktu_selesai","id_mapel","nama_mapel","id_guru","nama_guru","id_kelas","nama_kelas","ruang"],"JadwalPiket":["id_piket","hari","id_guru","nama_guru"],"AbsensiGuru":["id","id_guru","nama_guru","tanggal","jam_masuk","jam_pulang","foto_masuk_id","foto_pulang_id","lat_masuk","lng_masuk","jarak_meter","status","keterangan","lampiran_id","lat_pulang","lng_pulang"],"AbsensiMurid":["id","id_murid","nama_murid","id_kelas","nama_kelas","tanggal","waktu_scan","status","id_petugas","keterangan","sumber","jam_pulang","id_petugas_pulang"],"PiketSiswa":["id","tanggal","jenis","lokasi","id_murid","nama_murid","NIS","kelas","status","keterangan","id_petugas","nama_petugas","diperbarui"],"Jurnal":["id","tanggal","id_jadwal","id_guru","nama_guru","nama_mapel","nama_kelas","materi","tujuan_pembelajaran","aktivitas","jml_hadir","jml_tidak_hadir","catatan_refleksi"],"Pelanggaran":["id","tanggal","jam","id_murid","nama_murid","NIS","kelas","id_jenis","nama_pelanggaran","kategori","poin","keterangan","tindak_lanjut","id_pencatat","nama_pencatat","foto_id","kunci_otomatis"],"JenisPelanggaran":["id_jenis","nama_pelanggaran","kategori","poin","status_aktif","pemicu_otomatis"],"Prestasi":["id","tanggal","jam","id_murid","nama_murid","NIS","kelas","id_jenis","nama_prestasi","tingkat","poin","keterangan","id_pencatat","nama_pencatat","foto_id"],"JenisPrestasi":["id_jenis","nama_prestasi","tingkat","poin","status_aktif"],"Supervisi":["id","tanggal","id_guru","nama_guru","nama_kelas","nama_mapel","skor_json","nilai","predikat","temuan","rekomendasi","tindak_lanjut","id_pencatat","nama_pencatat","indikator_json"],"IndikatorSupervisi":["kode","kelompok","teks"],"TahunAjaran":["id_ta","tahun_ajaran","semester","tanggal_mulai","tanggal_selesai","status_aktif"],"Pengaturan":["kunci","nilai"]});
const ImportDbCoreV5833 = (() => {
  'use strict';
  const names=Object.keys(DB_SCHEMA_V5833), maxBytes=230*1024*1024, maxRows=250000;
  const decoder=new TextDecoder('utf-8',{fatal:true}), crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  function crc(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  function fail(m){throw Error(m);}
  function unzip(buffer){
    const a=new Uint8Array(buffer),v=new DataView(buffer),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
    if(a.length<22||a.length>maxBytes)fail('File melebihi batas 230 MB atau kosong.');
    const end=a.length-22;
    if(u32(end)!==0x06054b50||u16(end+4)||u16(end+6)||u16(end+20)||u16(end+8)!==u16(end+10))fail('Gunakan file Excel asli dari tombol Ekspor V5.8.3.2 di V7.2.4 (jangan simpan ulang di Excel).');
    const count=u16(end+10),start=u32(end+16);
    if(count!==names.length+5||start+u32(end+12)!==end)fail('Struktur arsip bukan ekspor pemulihan lengkap.');
    let p=start,last=0;const files=new Map();
    for(let i=0;i<count;i++){
      if(p+46>end||u32(p)!==0x02014b50)fail('ZIP tidak valid.');
      const flags=u16(p+8),method=u16(p+10),hash=u32(p+16),size=u32(p+20),plain=u32(p+24),n=u16(p+28),x=u16(p+30),c=u16(p+32),off=u32(p+42);
      if(flags!==0x0800||method!==0||plain!==size||x||c||!n||p+46+n>end||off!==last||off+30>start||u32(off)!==0x04034b50)fail('Ekspor tidak asli atau rusak.');
      const name=decoder.decode(a.subarray(p+46,p+46+n)),begin=off+30+n;
      if(files.has(name)||u16(off+6)!==flags||u16(off+8)!==method||u32(off+14)!==hash||u32(off+18)!==size||u32(off+22)!==size||u16(off+26)!==n||u16(off+28)||begin+size>start||decoder.decode(a.subarray(off+30,begin))!==name)fail('Header ZIP tidak cocok.');
      files.set(name,{begin,size,hash});last=begin+size;p+=46+n;
    }
    if(last!==start||p!==end)fail('ZIP memiliki data tambahan.');
    const wanted=['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/styles.xml',...names.map((_,i)=>'xl/worksheets/sheet'+(i+1)+'.xml')];
    if(wanted.some(n=>!files.has(n)))fail('Sheet wajib tidak lengkap. Pilih ekspor khusus versi lama.');
    return name=>{const f=files.get(name);if(!f)fail('Bagian file hilang.');const raw=a.subarray(f.begin,f.begin+f.size);if(crc(raw)!==f.hash)fail('Checksum ZIP gagal: '+name);return decoder.decode(raw);};
  }
  function unxml(s){
    // Exporter only generates these six XML entities; no DTD or external links.
    if(/<|>|&(?!(?:amp|lt|gt|quot|apos|#13);)/.test(s))fail('Isi XML tidak valid.');
    return s.replace(/&(amp|lt|gt|quot|apos|#13);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#13':'\r'}[k]))
      .replace(/_x005F_(x[0-9a-f]{4}_)/gi,'_$1');
  }
  function col(i){let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
  function parseSheet(xml,name){
    const headers=DB_SCHEMA_V5833[name];if(!headers)fail('Sheet tidak dikenal.');
    const start=xml.indexOf('<sheetData>'),end=xml.indexOf('</sheetData>');
    if(start<0||end<start||xml.indexOf('<sheetData>',start+1)>=0||/<(?:f|formula|externalLink|extLst)(?:>|\s|\/)/i.test(xml)||/<!DOCTYPE|<!ENTITY/i.test(xml))fail('XML sheet tidak valid atau memuat formula.');
    const cells=/<c r="([A-Z]+[0-9]+)" s="([12])" t="inlineStr"><is><t xml:space="preserve">([^<]*)<\/t><\/is><\/c>/gy;
    let pos=start+11,num=1;const rows=[],seen=new Set();
    while(pos<end){
      const open='<row r="'+num+'">';if(!xml.startsWith(open,pos))fail('Urutan baris salah di '+name+'.');
      pos+=open.length;const row=[];
      for(let i=0;i<headers.length;i++){
        cells.lastIndex=pos;const m=cells.exec(xml);
        if(!m||m[1]!==col(i)+num||m[2] !== (num===1?'2':'1'))fail('Kolom/tipe teks tidak cocok di '+name+' baris '+num+'.');
        const s=unxml(m[3]);if(s.length>32767||s.includes('\u0000'))fail('Sel terlalu panjang/tidak valid.');row.push(s);pos=cells.lastIndex;
      }
      if(!xml.startsWith('</row>',pos))fail('Kolom tambahan atau formula di '+name+'.');pos+=6;
      if(num===1){if(JSON.stringify(row)!==JSON.stringify(headers))fail('Header tidak sesuai: '+name);}
      else{let id=row[0].trim();if(!id||seen.has(id))fail('ID kosong/ganda pada '+name+' baris '+num+'.');seen.add(id);rows.push(row);if(rows.length>maxRows)fail('Batas jumlah baris terlampaui.');}
      num++;
    }
    if(pos!==end||num===1)fail('Sheet kosong atau format rusak: '+name+'.');
    return rows;
  }
  function open(buffer){
    const read=unzip(buffer),wb=read('xl/workbook.xml'),rels=read('xl/_rels/workbook.xml.rels');
    const tag=names.map((n,i)=>'<sheet name="'+n+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('');
    if(!wb.includes('<sheets>'+tag+'</sheets>')||/<!DOCTYPE|<!ENTITY/i.test(wb)||names.some((_,i)=>!rels.includes('Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"')))fail('Pilih file Ekspor V5.8.3.2, bukan Excel audit atau pemetaan akun.');
    return {sheet(name){const i=names.indexOf(name);if(i<0)fail('Sheet tidak dikenal.');return parseSheet(read('xl/worksheets/sheet'+(i+1)+'.xml'),name);}};
  }
  function* batches(rows){let from=0;while(from<rows.length){let end=from,bytes=2;while(end<rows.length&&end-from<500){const n=new TextEncoder().encode(JSON.stringify(rows[end])).length+1;if(n>700000)fail('Satu baris melebihi batas unggah.');if(bytes+n>700000)break;bytes+=n;end++;}if(end===from)fail('Batch terlalu besar.');yield {offset:from,rows:rows.slice(from,end)};from=end;}}
  return {open,parseSheet,batches,names,maxBytes,maxRows};
})();
if(typeof module==='object'&&module.exports)module.exports={core:ImportDbCoreV5833,schema:DB_SCHEMA_V5833};

const ImportDbUIV5833=(()=>{
  let workbook=null,counts=null,sourceName='',busy=false,ownerToken=null,epoch=0;
  const el=id=>document.getElementById(id);
  const current=(e,t)=>e===epoch&&t===AppState.token&&!!el('impDbFile');
  const note=(s,bad=false)=>{const n=el('impDbStatus');if(n){n.textContent=s;n.className='small mt-2 '+(bad?'text-danger':'text-muted');}};
  const clear=()=>{epoch++;workbook=null;counts=null;sourceName='';ownerToken=null;busy=false;};
  const sync=()=>{if(el('impDbGo'))el('impDbGo').disabled=busy||!workbook;if(el('impDbFile'))el('impDbFile').disabled=busy;};
  function markup(){return `
    <div class="card-panel mt-3">
      <div class="panel-header d-flex justify-content-between align-items-center gap-2 flex-wrap"><h6 class="mb-0"><i class="bi bi-file-earmark-excel"></i> Impor Database Excel V7.2.4</h6><button class="btn btn-ghost btn-sm" onclick="ImportDbUIV5833.reload()"><i class="bi bi-arrow-clockwise"></i> Muat ulang daftar</button></div>
      <p class="small mb-2">Gunakan file asli dari panel Administrator V7.2.4 → Ekspor database → Ekspor V5.8.3.2 (semua tahun tersimpan). Upload menghasilkan Google Sheets terpisah, bukan menimpa database aktif.</p>
      <div class="alert alert-warning small py-2">Akun dan password Supabase tidak dipindahkan. Pengaturan sekolah dan akses Drive tetap berasal dari instalasi V5.8.3.2. Arsip tahun yang telah di-reset dan berkas foto tidak ada dalam Excel pemulihan. Jangan mengimpor Excel yang telah disimpan ulang.</div>
      <div class="d-flex flex-wrap gap-2 align-items-end"><div class="flex-grow-1"><label for="impDbFile" class="form-label small">File pemulihan (.xlsx, maksimal 230 MB)</label><input class="form-control" type="file" id="impDbFile" accept=".xlsx" onchange="ImportDbUIV5833.preview(this)"></div><button class="btn btn-primary" id="impDbGo" disabled onclick="ImportDbUIV5833.upload()"><i class="bi bi-cloud-upload"></i> Unggah sebagai cadangan</button></div>
      <div id="impDbStatus" class="small mt-2 text-muted" role="status" aria-live="polite">Pilih file untuk melakukan validasi.</div>
      <div id="impDbPreview" class="mt-2"></div>
      <h6 class="mt-3">Cadangan impor &amp; pemulihan terpisah</h6><div id="impDbList" class="small text-muted">Memuat daftar...</div>
    </div>`;}
  async function preview(input){
    if(busy)return;clear();const t=AppState.token,e=epoch;ownerToken=t;const file=input.files?.[0];if(!file){sync();return;}busy=true;sync();if(el('impDbPreview'))el('impDbPreview').innerHTML='';note('Memeriksa struktur Excel dan checksum ZIP...');
    try{
      if(!/\.xlsx$/i.test(file.name)||file.size>ImportDbCoreV5833.maxBytes)throw Error('Pilih .xlsx asli dengan ukuran maksimal 230 MB.');
      const w=ImportDbCoreV5833.open(await file.arrayBuffer());if(!current(e,t))return;const c={};let total=0;
      for(const name of ImportDbCoreV5833.names){const rows=w.sheet(name);c[name]=rows.length;total+=rows.length;if(total>ImportDbCoreV5833.maxRows)throw Error('Maksimal 250.000 baris.');await new Promise(r=>setTimeout(r,0));if(!current(e,t))return;note('Validasi '+name+' selesai.');}
      workbook=w;counts=c;sourceName=file.name;
      el('impDbPreview').innerHTML='<div class="table-wrap"><table class="data-table"><thead><tr><th>Sheet</th><th>Baris</th><th>Keputusan</th></tr></thead><tbody>'+Object.entries(c).map(([k,n])=>'<tr><td>'+esc(k)+'</td><td>'+n.toLocaleString('id-ID')+'</td><td>'+(k==='Pengaturan'?'Dipertahankan dari instalasi lokal':'Siap diimpor')+'</td></tr>').join('')+'</tbody></table></div>';
      note('Validasi '+total.toLocaleString('id-ID')+' baris selesai. Database aktif belum berubah.');
    }catch(err){if(current(e,t)){workbook=null;counts=null;note(err.message,true);}}
    finally{if(current(e,t)){busy=false;sync();}}
  }
  async function rpc(action,args,t,timeout=90000){const r=await callServer(action,[t,...args],timeout);if(!r.success)throw Error(r.message);return r.data;}
  async function upload(){
    if(busy||!workbook||ownerToken!==AppState.token)return;
    if(prompt('Ketik IMPOR EXCEL untuk membuat cadangan terpisah. Database aktif tidak akan berubah.')!=='IMPOR EXCEL')return;
    const t=AppState.token,e=epoch,w=workbook,c=counts,n=sourceName;busy=true;sync();
    try{
      note('Menyiapkan spreadsheet cadangan baru...');const s=await rpc('mulaiImporDbV5833',[n,c,'IMPOR EXCEL'],t,180000);if(!current(e,t))return;let done=0,total=Object.entries(c).filter(([k])=>k!=='Pengaturan').reduce((a,[,n])=>a+n,0);
      for(const name of ImportDbCoreV5833.names.filter(n=>n!=='Pengaturan')){
        if(!current(e,t))return;const rows=w.sheet(name);
        for(const batch of ImportDbCoreV5833.batches(rows)){if(!current(e,t))return;await rpc('unggahBagianDbV5833',[s.id,name,batch.offset,batch.rows],t);if(!current(e,t))return;done+=batch.rows.length;note('Mengunggah '+name+' — '+done.toLocaleString('id-ID')+' / '+total.toLocaleString('id-ID')+' baris. Jangan tutup tab.');}
      }
      if(!current(e,t))return;note('Memverifikasi hasil penyimpanan...');await rpc('selesaiImporDbV5833',[s.id],t,180000);if(!current(e,t))return;
      workbook=null;counts=null;sourceName='';el('impDbFile').value='';el('impDbPreview').innerHTML='';note('Cadangan Excel berhasil dibuat. Database aktif tidak berubah.');await reload();
    }catch(err){if(current(e,t)){note(err.message+' Jika terputus, periksa daftar. Batalkan draft sebelum mengulang unggahan.',true);await reload();}}
    finally{if(current(e,t)){busy=false;sync();}}
  }
  async function reload(){
    const t=AppState.token,e=epoch,list=el('impDbList');if(!list)return;
    try{
      const data=await rpc('daftarImporDbV5833',[],t);if(!current(e,t))return;
      list.innerHTML=(data.pending?'<div class="alert alert-warning py-2">Ada unggahan belum selesai ('+esc(data.pending.nama)+'). <button class="btn btn-outline-danger btn-sm" id="impDbCancel">Batalkan draft</button></div>':'')+
        (!data.files.length?'<p>Belum ada cadangan impor.</p>':'<div class="table-wrap"><table class="data-table"><thead><tr><th>Nama</th><th>Baris</th><th>Status</th><th>Aksi</th></tr></thead><tbody>'+data.files.map((f,i)=>'<tr><td>'+esc(f.nama)+'</td><td>'+f.total.toLocaleString('id-ID')+'</td><td>'+esc(f.status==='ready'?'Terverifikasi':f.status==='prepared'?'Siap uji pemulihan':'Tidak lengkap')+'</td><td><a class="btn btn-ghost btn-sm" href="https://docs.google.com/spreadsheets/d/'+encodeURIComponent(f.id)+'/edit" target="_blank" rel="noopener">Buka Sheets</a> '+(f.status==='ready'?'<button class="btn btn-outline-primary btn-sm" data-imp-prepare="'+i+'">Siapkan pemulihan</button>':'')+'</td></tr>').join('')+'</tbody></table></div>');
      if(el('impDbCancel'))el('impDbCancel').onclick=async()=>{if(busy||prompt('Ketik BATALKAN untuk membuang draft saja.')!=='BATALKAN')return;try{await rpc('batalImporDbV5833',[data.pending.id,'BATALKAN'],t);note('Draft dibatalkan.');reload();}catch(err){note(err.message,true);}};
      list.querySelectorAll('[data-imp-prepare]').forEach(b=>b.onclick=async()=>{
        if(busy||prompt('Ketik SIAPKAN PEMULIHAN. Sistem membuat spreadsheet baru dengan data impor serta akun/pengaturan lokal. Tidak mengaktifkannya otomatis.')!=='SIAPKAN PEMULIHAN')return;busy=true;sync();b.disabled=true;note('Menyiapkan salinan pemulihan tanpa mengganti database aktif...');
        try{const f=data.files[Number(b.dataset.impPrepare)],r=await rpc('siapkanImporDbV5833',[f.id,'SIAPKAN PEMULIHAN'],t,300000);if(current(e,t)){note('Salinan siap diuji. ID: '+r.id+'. Ikuti panduan aktivasi manual setelah verifikasi.');await reload();}}catch(err){if(current(e,t))note(err.message,true);}finally{if(current(e,t)){busy=false;sync();b.disabled=false;}}
      });
    }catch(err){if(current(e,t))list.textContent=err.message+' Pastikan backend V5.8.3.3 sudah dideploy.';}
  }
  function mount(){clear();reload();}
  return {markup,mount,preview,upload,reload,clear};
})();
