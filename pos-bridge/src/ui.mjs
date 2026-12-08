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
@media(max-width:720px){main{grid-template-columns:1fr;padding:16px}.pill{display:none}}
</style>
</head>
<body>
<header><div class="bar">
  <img src="${LOGO_DATA_URL}" alt="">
  <div><h1>qrders<i>.</i> POS Köprüsü</h1><p>Panel ile POS cihazınız arasındaki yerel bağlantı</p></div>
  <span class="pill"><span class="dot" id="dot"></span><span id="state">Çalışıyor</span></span>
</div></header>
<main>
  <section class="card">
    <h2>Arka planda çalışsın</h2>
    <p class="sub">Açıkken bu pencereyi tutmanıza gerek yok. Bilgisayar açıldığında köprü kendiliğinden başlar, ekranda pencere görünmez.</p>
    <div class="sw"><strong style="font-size:14px">Bilgisayarla birlikte başlat</strong>
      <label class="toggle"><input type="checkbox" id="auto"><span></span></label></div>
    <div class="msg" id="autoMsg"></div>
    <p class="note">Bu sayfayı kapatabilirsiniz; köprü çalışmaya devam eder. Tekrar açmak için <code>http://127.0.0.1:4777</code> adresine gidin ya da uygulamaya yeniden çift tıklayın.</p>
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
    <h2>Son işlemler</h2>
    <p class="sub">Panelden bu köprüye gönderilen son ödemeler.</p>
    <div id="log"><div class="empty">Henüz işlem yok.</div></div>
  </section>

  <section class="card wide">
    <h2>Köprüyü durdur</h2>
    <p class="sub">Durdurursanız panel POS cihazına ulaşamaz. Tekrar başlatmak için uygulamaya çift tıklamanız yeterli.</p>
    <div class="btns"><button class="danger" id="quit">Köprüyü durdur</button></div>
  </section>
</main>
<script>
const $=id=>document.getElementById(id);
const api=async(path,body)=>{const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);return r.json()};
const say=(id,t,ok)=>{const e=$(id);e.textContent=t;e.className='msg '+(ok?'ok':'bad')};
const fmt=d=>new Date(d).toLocaleString('tr-TR');
async function load(){
  const s=await api('/api/status');
  for(const k of ['adapter','deviceHost','devicePort','terminalId','merchantId'])$(k).value=s.config[k]??'';
  $('auto').checked=!!s.autostart.enabled;
  $('auto').disabled=!s.autostart.supported;
  if(!s.autostart.supported)$('autoMsg').textContent='Otomatik başlatma yalnızca indirilen uygulamada kullanılabilir.';
  const log=s.log;
  $('log').innerHTML=log.length?'<table><thead><tr><th>Zaman</th><th>Tutar</th><th>Sipariş</th><th>Sonuç</th></tr></thead><tbody>'+log.map(l=>'<tr><td>'+fmt(l.at)+'</td><td>₺'+Number(l.amount).toFixed(2)+'</td><td>'+(l.orderId||'-')+'</td><td><span class="tag '+(l.approved?'ok':'bad')+'">'+(l.approved?'Onaylandı':(l.error?'Hata':'Reddedildi'))+'</span></td></tr>').join('')+'</tbody></table>':'<div class="empty">Henüz işlem yok.</div>';
}
$('form').onsubmit=async e=>{e.preventDefault();const r=await api('/api/settings',{adapter:$('adapter').value,deviceHost:$('deviceHost').value.trim(),devicePort:$('devicePort').value,terminalId:$('terminalId').value.trim(),merchantId:$('merchantId').value.trim()});say('saveMsg',r.ok?'Ayarlar kaydedildi.':(r.message||'Kaydedilemedi.'),r.ok)};
$('auto').onchange=async()=>{const r=await api('/api/autostart',{enabled:$('auto').checked});say('autoMsg',r.ok?($('auto').checked?'Bilgisayar açıldığında otomatik başlayacak.':'Otomatik başlatma kapatıldı.'):'Ayar değiştirilemedi.',r.ok);if(!r.ok)$('auto').checked=!$('auto').checked};
$('probe').onclick=async()=>{say('probeMsg','Test ediliyor...',true);const r=await api('/probe',{});say('probeMsg',r.ok?'Cihaza ulaşıldı.':(r.message||'Cihaza ulaşılamadı.'),r.ok);$('probeInfo').textContent=r.ok?'Cihaz yanıt veriyor.':'Cihaz IP adresini ve portu kontrol edin.'};
$('quit').onclick=async()=>{if(!confirm('Köprü durdurulsun mu? Panel POS cihazına ulaşamaz.'))return;await api('/api/quit',{});$('state').textContent='Durduruldu';$('dot').className='dot off'};
load();setInterval(load,8000);
</script>
</body></html>`;
}
