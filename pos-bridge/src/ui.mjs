import { LOGO_DATA_URL } from './logo.mjs';

export function renderUi() {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>QRders POS Köprüsü</title>
<link rel="icon" href="${LOGO_DATA_URL}">
<style>
:root{--ink:#1c231e;--paper:#f4f1e9;--paper2:#e9e5da;--copper:#b4603c;--moss:#5b6a58;--muted:#6f776c;--line:rgba(28,35,30,.14);--ok:#2f7d4f;--bad:#b3392f}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--paper);color:var(--ink);min-height:100vh}
header{background:var(--ink);color:var(--paper);padding:20px 24px}
.bar{max-width:880px;margin:0 auto;display:flex;align-items:center;gap:14px}
.bar img{width:46px;height:46px;border-radius:12px;background:var(--paper)}
.bar h1{font:700 24px Georgia,"Times New Roman",serif;margin:0;letter-spacing:-.5px}
.bar h1 i{font-style:normal;color:var(--copper)}
.bar p{margin:2px 0 0;font-size:12.5px;color:#b9bdb3}
.pill{margin-left:auto;display:inline-flex;align-items:center;gap:8px;padding:7px 13px;border-radius:999px;font-size:12.5px;font-weight:700;background:rgba(255,255,255,.08)}
.dot{width:9px;height:9px;border-radius:50%;background:#7bd39a;box-shadow:0 0 0 4px rgba(123,211,154,.2)}
.dot.off{background:#e07a70;box-shadow:0 0 0 4px rgba(224,122,112,.2)}
main{max-width:880px;margin:0 auto;padding:24px;display:grid;gap:18px;grid-template-columns:1fr 1fr}
.card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px}
.card.wide{grid-column:1/-1}
h2{margin:0 0 4px;font-size:15px}
.sub{margin:0 0 16px;font-size:12.5px;color:var(--muted);line-height:1.5}
label{display:block;font-size:12px;font-weight:700;margin:12px 0 5px}
input,select{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:14px;background:#fff;color:var(--ink)}
input:focus,select:focus{outline:2px solid var(--copper);outline-offset:1px}
.row{display:grid;grid-template-columns:1fr 110px;gap:10px}
.btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
button{font:inherit;font-size:13px;font-weight:700;padding:11px 16px;border-radius:10px;border:1px solid var(--ink);background:var(--ink);color:#fff;cursor:pointer}
button:hover{background:var(--copper);border-color:var(--copper)}
button.ghost{background:transparent;color:var(--ink);border-color:var(--line)}
button.ghost:hover{background:var(--paper2);color:var(--ink);border-color:var(--line)}
button.danger{background:transparent;color:var(--bad);border-color:rgba(179,57,47,.35)}
button.danger:hover{background:var(--bad);color:#fff;border-color:var(--bad)}
.sw{display:flex;align-items:center;justify-content:space-between;gap:16px}
.toggle{position:relative;width:48px;height:28px;flex:none}
.toggle input{opacity:0;width:100%;height:100%;position:absolute;margin:0;cursor:pointer;z-index:2}
.toggle span{position:absolute;inset:0;background:#cfcabd;border-radius:999px;transition:.2s}
.toggle span:after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.2s;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.toggle input:checked+span{background:var(--ok)}
.toggle input:checked+span:after{transform:translateX(20px)}
.msg{margin-top:12px;font-size:13px;min-height:18px}
.msg.ok{color:var(--ok)}.msg.bad{color:var(--bad)}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:9px 6px;border-bottom:1px solid var(--line)}
th{font-size:11px;text-transform:uppercase;letter-spacing:.8px;color:var(--muted)}
.tag{padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700}
.tag.ok{background:#e1f1e7;color:var(--ok)}.tag.bad{background:#f7e2df;color:var(--bad)}
.empty{color:var(--muted);font-size:13px;padding:8px 0}
.note{font-size:12px;color:var(--muted);line-height:1.6}
code{background:var(--paper2);padding:2px 6px;border-radius:6px;font-size:12px}
.ver{font-size:11.5px;color:#b9bdb3;margin-left:10px}
.upd{border:2px solid var(--copper);background:#fff8f3}
.upd h2{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:16px}
.badge{background:var(--copper);color:#fff;border-radius:999px;font-size:11px;padding:3px 10px;font-weight:700}
.notes{margin:12px 0 4px;max-height:260px;overflow:auto;padding:12px 14px;background:#fff;border:1px solid var(--line);border-radius:12px;font-size:13px;line-height:1.55}
.notes h4{margin:10px 0 4px;font-size:13px}.notes h4:first-child{margin-top:0}
.notes ul{margin:4px 0 8px;padding-left:20px}.notes p{margin:4px 0}
.notes .vh{font-weight:700;color:var(--copper);margin-top:12px;font-size:12.5px}.notes .vh:first-child{margin-top:0}
.bar2{height:10px;border-radius:999px;background:var(--paper2);overflow:hidden;margin-top:14px;display:none}
.bar2 i{display:block;height:100%;width:0;background:var(--copper);transition:width .25s}
@media(max-width:720px){main{grid-template-columns:1fr;padding:16px}.pill{display:none}}
</style>
</head>
<body>
<header><div class="bar">
  <img src="${LOGO_DATA_URL}" alt="">
  <div><h1>qrders<i>.</i> POS Köprüsü</h1><p>Panel ile POS cihazınız arasındaki yerel bağlantı<span class="ver" id="ver"></span></p></div>
  <span class="pill"><span class="dot" id="dot"></span><span id="state">Çalışıyor</span></span>
</div></header>
<main>
  <section class="card wide upd" id="updCard" style="display:none">
    <h2>Yeni sürüm hazır <span class="badge" id="updBadge"></span></h2>
    <p class="sub" id="updSub"></p>
    <div class="notes" id="updNotes"></div>
    <div class="bar2" id="updBar"><i id="updFill"></i></div>
    <div class="btns"><button id="updBtn">Şimdi güncelle</button><a id="updLink" class="note" style="display:none;align-self:center" target="_blank" rel="noopener">İndirme sayfasını aç</a></div>
    <div class="msg" id="updMsg"></div>
    <p class="note">Ayarlarınız korunur. Güncelleme sırasında köprü birkaç saniye kapanıp kendiliğinden yeniden açılır; bu sırada ödeme göndermeyin.</p>
  </section>
  <section class="card">
    <h2>Arka planda çalışsın</h2>
    <p class="sub">Açıkken bu pencereyi tutmanıza gerek yok. Bilgisayar açıldığında köprü kendiliğinden başlar, ekranda pencere görünmez.</p>
    <div class="sw"><strong style="font-size:14px">Bilgisayarla birlikte başlat</strong>
      <label class="toggle"><input type="checkbox" id="auto"><span></span></label></div>
    <div class="msg" id="autoMsg"></div>
    <p class="note">Bu sayfayı kapatabilirsiniz; köprü çalışmaya devam eder. Tekrar açmak için <code>http://127.0.0.1:4777</code> adresine gidin ya da uygulamaya yeniden çift tıklayın.</p>
  </section>

  <section class="card">
    <h2>Sürüm</h2>
    <p class="sub">Yüklü sürüm: <strong id="curVer">-</strong></p>
    <div class="btns"><button class="ghost" id="chk">Güncellemeleri denetle</button></div>
    <div class="msg" id="chkMsg"></div>
  </section>

  <section class="card">
    <h2>Bağlantı durumu</h2>
    <p class="sub">POS cihazına ağ üzerinden ulaşılabiliyor mu?</p>
    <div id="probeInfo" class="note">Henüz test edilmedi.</div>
    <div class="btns"><button id="probe">Cihazı test et</button></div>
    <div class="msg" id="probeMsg"></div>
  </section>

  <section class="card wide">
    <h2>Cihaz ayarları</h2>
    <p class="sub">Bankanızın verdiği bilgileri girin. Deneme için “Simülatör” seçili kalabilir.</p>
    <form id="form">
      <label for="adapter">Cihaz türü</label>
      <select id="adapter">
        <option value="simulator">Simülatör (cihazsız test)</option>
        <option value="manual">Manuel onay (cihaz protokolü yok)</option>
        <option value="pax">PAX (POSLink)</option>
        <option value="ingenico">Ingenico (Telium ECR)</option>
        <option value="gmp3">GMP-3 (yeni nesil ÖKC)</option>
      </select>
      <div class="row"><div><label for="deviceHost">Cihaz IP adresi</label><input id="deviceHost" placeholder="192.168.1.50"></div>
      <div><label for="devicePort">Port</label><input id="devicePort" type="number" min="1" max="65535"></div></div>
      <div class="row" style="grid-template-columns:1fr 1fr"><div><label for="terminalId">Terminal No</label><input id="terminalId"></div>
      <div><label for="merchantId">Üye İşyeri No</label><input id="merchantId"></div></div>
      <div class="btns"><button type="submit">Kaydet</button></div>
      <div class="msg" id="saveMsg"></div>
    </form>
  </section>

  <section class="card wide">
    <h2>Bulut bağlantısı (uzaktan ödeme)</h2>
    <p class="sub">Açıkken köprü sunucuya kendisi bağlanır; garson panelden ödeme gönderdiğinde tutar bu bilgisayardaki POS cihazına iletilir. Köprü internete port açmaz.</p>
    <div class="sw"><strong style="font-size:14px">Buluta bağlan</strong>
      <label class="toggle"><input type="checkbox" id="cloudEnabled"><span></span></label></div>
    <div class="note" id="cloudInfo">Durum: bilgi yok.</div>
    <label for="cloudUrl">Sunucu adresi</label>
    <input id="cloudUrl" placeholder="wss://api.qrders.com.tr">
    <div class="row"><div><label for="cafeId">İşletme kimliği</label><input id="cafeId" placeholder="Panelden kopyalayın"></div>
    <div><label for="cloudToken">Ajan anahtarı</label><input id="cloudToken" placeholder="Panelden kopyalayın" autocomplete="off"></div></div>
    <div class="btns"><button type="submit" id="cloudSave">Bulut ayarlarını kaydet</button><button class="ghost" id="cloudRetry">Yeniden bağlan</button></div>
    <div class="msg" id="cloudMsg"></div>
    <p class="note">İşletme kimliği ve ajan anahtarı panelde <code>POS Kurulum</code> sayfasındaki “Bulut ajanı” bölümünden alınır. Anahtar bu bilgisayarda <code>bridge.config.json</code> dosyasında tutulur; kimseyle paylaşmayın.</p>
  </section>

  <section class="card wide" id="manualCard" style="display:none">
    <h2>Onay bekleyen ödemeler</h2>
    <p class="sub">Manuel onay modunda panelden gelen tutarlar burada görünür. Tutarı POS cihazına elle girip sonucu işaretleyin.</p>
    <div id="manualList"></div>
    <div class="msg" id="manualMsg"></div>
  </section>

  <section class="card wide">
    <h2>Son işlemler</h2>
    <p class="sub">Panelden bu köprüye gönderilen son ödemeler.</p>
    <div id="log"><div class="empty">Henüz işlem yok.</div></div>
  </section>

  <section class="card wide">
    <h2 id="powerTitle">Köprüyü durdur</h2>
    <p class="sub" id="powerSub">Durdurursanız panel POS cihazına ulaşamaz. Tekrar başlatmak için aşağıdaki düğmeyi kullanın.</p>
    <div class="btns"><button class="danger" id="quit">Köprüyü durdur</button><button id="start" style="display:none">Köprüyü başlat</button></div>
    <div class="msg" id="powerMsg"></div>
  </section>
</main>
<script>
const $=id=>document.getElementById(id);
const api=async(path,body)=>{const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);return r.json()};
const say=(id,t,ok)=>{const e=$(id);e.textContent=t;e.className='msg '+(ok?'ok':'bad')};
const fmt=d=>new Date(d).toLocaleString('tr-TR');
async function load(){
  const s=await api('/api/status');
  for(const k of ['adapter','deviceHost','devicePort','terminalId','merchantId','cloudUrl','cafeId'])$(k).value=s.config[k]??'';
  $('cloudEnabled').checked=!!s.config.cloudEnabled;
  $('cloudToken').value='';
  $('cloudToken').placeholder=s.config.cloudTokenMasked?('Kayıtlı: '+s.config.cloudTokenMasked+' (değiştirmek için yenisini yazın)'):'Panelden kopyalayın';
  renderCloud(s.cloud);
  $('curVer').textContent=s.version;$('ver').textContent=' · v'+s.version;
  setPower(!!s.stopped);
  if(s.error){$('powerMsg').textContent=s.error;$('powerMsg').className='msg bad'}
  $('auto').checked=!!s.autostart.enabled;
  $('auto').disabled=!s.autostart.supported;
  if(!s.autostart.supported)$('autoMsg').textContent='Otomatik başlatma yalnızca indirilen uygulamada kullanılabilir.';
  try{const m=await api('/api/manual/pending');renderManual(m.pending||[])}catch{}
  const log=s.log;
  $('log').innerHTML=log.length?'<table><thead><tr><th>Zaman</th><th>Tutar</th><th>Sipariş</th><th>Sonuç</th></tr></thead><tbody>'+log.map(l=>'<tr><td>'+fmt(l.at)+'</td><td>₺'+Number(l.amount).toFixed(2)+'</td><td>'+(l.orderId||'-')+'</td><td><span class="tag '+(l.approved?'ok':'bad')+'">'+(l.approved?'Onaylandı':(l.error?'Hata':'Reddedildi'))+'</span></td></tr>').join('')+'</tbody></table>':'<div class="empty">Henüz işlem yok.</div>';
}
function renderManual(list){
  const card=$('manualCard');
  if(!list.length){card.style.display='none';$('manualList').innerHTML='';return}
  card.style.display='';
  $('manualList').innerHTML='<table><thead><tr><th>Gelen</th><th>Tutar</th><th>Sipariş</th><th></th></tr></thead><tbody>'+list.map(function(p){
    return '<tr><td>'+fmt(p.createdAt)+'</td><td>₺'+Number(p.amount).toFixed(2)+'</td><td>'+esc(p.orderId)+'</td><td>'
      +'<button data-ok="'+esc(p.orderId)+'">Onayla</button> <button class="danger" data-no="'+esc(p.orderId)+'">Reddet</button></td></tr>';
  }).join('')+'</tbody></table>';
  $('manualList').querySelectorAll('[data-ok]').forEach(function(b){b.onclick=function(){return manualDecide(b.getAttribute('data-ok'),true)}});
  $('manualList').querySelectorAll('[data-no]').forEach(function(b){b.onclick=function(){return manualDecide(b.getAttribute('data-no'),false)}});
}
async function manualDecide(orderId,approved){
  const r=await api('/api/manual/confirm',{orderId:orderId,approved:approved});
  say('manualMsg',r.ok?(approved?'Ödeme onaylandı olarak işaretlendi.':'Ödeme reddedildi olarak işaretlendi.'):(r.message||'İşaretlenemedi.'),r.ok);
  const m=await api('/api/manual/pending');renderManual((m&&m.pending)||[]);
}
$('form').onsubmit=async e=>{e.preventDefault();const r=await api('/api/settings',{adapter:$('adapter').value,deviceHost:$('deviceHost').value.trim(),devicePort:$('devicePort').value,terminalId:$('terminalId').value.trim(),merchantId:$('merchantId').value.trim()});say('saveMsg',r.ok?'Ayarlar kaydedildi.':(r.message||'Kaydedilemedi.'),r.ok)};
$('auto').onchange=async()=>{const r=await api('/api/autostart',{enabled:$('auto').checked});const extra=r.ok&&$('auto').checked&&r.autostart&&r.autostart.method==='startup-folder'?' Başlangıç klasörüne kısayol yazıldı.':'';say('autoMsg',r.ok?(($('auto').checked?'Bilgisayar açıldığında otomatik başlayacak.':'Otomatik başlatma kapatıldı.')+extra):'Ayar değiştirilemedi.',r.ok);if(!r.ok)$('auto').checked=!$('auto').checked};
$('probe').onclick=async()=>{say('probeMsg','Test ediliyor...',true);const r=await api('/probe',{});say('probeMsg',r.ok?'Cihaza ulaşıldı.':(r.message||'Cihaza ulaşılamadı.'),r.ok);$('probeInfo').textContent=r.ok?'Cihaz yanıt veriyor.':'Cihaz IP adresini ve portu kontrol edin.'};
function renderCloud(c){
  if(!c){$('cloudInfo').textContent='Durum: bilgi yok.';return}
  const labels={idle:'Kapalı',connecting:'Bağlanıyor…',online:'Bağlı',closed:'Kapalı',error:'Hata'};
  let text='Durum: '+(labels[c.status]||c.status);
  if(c.status==='online'&&c.connectedAt)text+=' · bağlantı: '+fmt(c.connectedAt);
  if(c.status==='connecting'&&c.attempts)text+=' · deneme: '+c.attempts;
  if(c.lastMessageAt)text+=' · son mesaj: '+fmt(c.lastMessageAt);
  if(c.lastError)text+=' · '+c.lastError;
  $('cloudInfo').textContent=text;
}
$('cloudSave').onclick=async e=>{
  e.preventDefault();
  const body={cloudEnabled:$('cloudEnabled').checked,cloudUrl:$('cloudUrl').value.trim(),cafeId:$('cafeId').value.trim()};
  if($('cloudToken').value.trim())body.cloudToken=$('cloudToken').value.trim();
  const r=await api('/api/settings',body);
  say('cloudMsg',r.ok?'Bulut ayarları kaydedildi.':(r.message||'Kaydedilemedi.'),r.ok);
  if(r.ok){$('cloudToken').value='';const s=await api('/api/status');renderCloud(s.cloud)}
};
$('cloudRetry').onclick=async()=>{const r=await api('/api/cloud/restart',{});say('cloudMsg',r.ok?'Bağlantı yeniden başlatıldı.':(r.message||'Başlatılamadı.'),r.ok);const s=await api('/api/status');renderCloud(s.cloud)};
function setPower(stopped){
  $('state').textContent=stopped?'Durduruldu':'Çalışıyor';
  $('dot').className='dot'+(stopped?' off':'');
  $('powerTitle').textContent=stopped?'Köprü durduruldu':'Köprüyü durdur';
  $('powerSub').textContent=stopped?'Köprü şu anda kapalı; panel POS cihazına ulaşamaz. Yeniden açmak için aşağıdaki düğmeyi kullanın.':'Durdurursanız panel POS cihazına ulaşamaz. Tekrar başlatmak için aşağıdaki düğmeyi kullanın.';
  $('quit').style.display=stopped?'none':'';
  $('start').style.display=stopped?'':'none';
}
$('quit').onclick=async()=>{if(!confirm('Köprü durdurulsun mu? Panel POS cihazına ulaşamaz.'))return;const r=await api('/api/stop',{});if(!r.ok){say('powerMsg',r.message||'Durdurulamadı.',false);return}setPower(true);$('powerMsg').textContent='Köprü durduruldu.';$('powerMsg').className='msg'};
$('start').onclick=async()=>{const r=await api('/api/start',{});if(!r.ok){say('powerMsg',r.message||'Başlatılamadı.',false);return}setPower(false);say('powerMsg','Köprü yeniden başlatıldı.',true)};

const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const inline=t=>esc(t).replace(/\\*\\*(.+?)\\*\\*/g,'<strong>$1</strong>').replace(/\x60(.+?)\x60/g,'<code>$1</code>');
function md(src){let out='',ul=false;const close=()=>{if(ul){out+='</ul>';ul=false}};
  for(const raw of String(src||'').split(/\\r?\\n/)){const l=raw.trim();
    if(/^[-*] /.test(l)){if(!ul){out+='<ul>';ul=true}out+='<li>'+inline(l.slice(2))+'</li>'}
    else if(/^#{1,4} /.test(l)){close();out+='<h4>'+inline(l.replace(/^#+ /,''))+'</h4>'}
    else if(l){close();out+='<p>'+inline(l)+'</p>'}else close()}
  close();return out||'<p>Bu sürüm için not yazılmamış.</p>'}
let updating=false;
function showUpdate(u){
  const card=$('updCard');
  if(!u||!u.available){card.style.display='none';return}
  card.style.display='';
  $('updBadge').textContent='v'+u.current+' → v'+u.latest;
  $('updSub').textContent='Yayın tarihi: '+new Date(u.publishedAt).toLocaleDateString('tr-TR')+(u.size?' · Boyut: '+(u.size/1048576).toFixed(0)+' MB':'');
  $('updNotes').innerHTML=u.notes.map(n=>'<div class="vh">Sürüm '+esc(n.version)+' · '+new Date(n.date).toLocaleDateString('tr-TR')+'</div>'+md(n.body)).join('');
  const can=u.canSelfUpdate&&u.hasAsset;
  $('updBtn').style.display=can?'':'none';
  $('updLink').style.display=can?'none':'';$('updLink').href=u.releaseUrl;
  if(!can)say('updMsg','Bu çalışma şeklinde otomatik güncelleme yapılamıyor; indirme sayfasından yeni dosyayı alın.',false)}
async function checkUpdate(force){
  const u=await api('/api/update'+(force?'?force=1':''));
  if(!u.ok)return u;
  if(!updating)showUpdate(u);
  if(u.state&&u.state.phase!=='idle'&&!updating)trackUpdate();
  return u}
$('chk').onclick=async()=>{say('chkMsg','Denetleniyor...',true);const u=await checkUpdate(true);
  say('chkMsg',!u.ok?(u.message||'Denetlenemedi.'):u.available?'Yeni sürüm bulundu: v'+u.latest:'En güncel sürümdesiniz.',u.ok)};
$('updBtn').onclick=async()=>{
  if(!confirm('Köprü güncellenip yeniden başlatılsın mı? Birkaç saniye bağlantı kesilir.'))return;
  const r=await api('/api/update/apply',{});
  if(!r.ok){say('updMsg',r.message||'Başlatılamadı.',false);return}
  trackUpdate()};
function trackUpdate(){
  updating=true;$('updBtn').disabled=true;$('updBar').style.display='block';
  const oldVer=$('curVer').textContent;
  const labels={downloading:'Yeni sürüm indiriliyor...',installing:'Kuruluyor...',restarting:'Yeniden başlatılıyor...'};
  const tick=async()=>{
    try{const r=await api('/api/update/state');
      if(r.version&&oldVer&&r.version!==oldVer){say('updMsg','Güncellendi. Sayfa yenileniyor...',true);setTimeout(()=>location.reload(),800);return}
      const st=r.state;
      if(st.phase==='error'){updating=false;$('updBtn').disabled=false;$('updBar').style.display='none';say('updMsg',st.message,false);return}
      $('updFill').style.width=(st.phase==='downloading'?st.percent:100)+'%';
      say('updMsg',(labels[st.phase]||'Hazırlanıyor...')+(st.phase==='downloading'?' %'+st.percent:''),true)
    }catch{say('updMsg','Yeniden başlatılıyor, bağlantı bekleniyor...',true);$('updFill').style.width='100%'}
    setTimeout(tick,900)};
  tick()}
load();checkUpdate(false);setInterval(load,8000);setInterval(()=>checkUpdate(false),1800000);
</script>
</body></html>`;
}
