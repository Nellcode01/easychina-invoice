const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const get=(k,d)=>JSON.parse(localStorage.getItem(k))??d, set=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
let dev=get('dev'); if(!dev){dev=crypto.randomUUID().slice(0,4).toUpperCase();set('dev',dev)}
let db,doc,docs=[],busy=false,failed=false,modified=false,view='list';

// Données
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('easychina',1);r.onupgradeneeded=()=>r.result.createObjectStore('docs',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=(mode,fn)=>new Promise((ok,no)=>{const t=db.transaction('docs',mode),r=fn(t.objectStore('docs'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(t.error)});
const all=()=>tx('readonly',s=>s.getAll()), one=id=>tx('readonly',s=>s.get(id)), put=d=>tx('readwrite',s=>s.put(d));
function nextNum(type){const y=new Date().getFullYear(),k=`seq-${type}-${y}`,n=get(k,0)+1;set(k,n);return`${type}-${dev}-${y}-${String(n).padStart(4,'0')}`}
const fmt=(n,c)=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:c==='FCFA'?0:2}).format(n).replace(/\u202f/g,'\u00a0')+' '+c;
const sub=d=>d.items.reduce((a,i)=>a+i.price*i.qty,0), total=d=>sub(d)+d.ship+d.other-d.disc;
function compress(file){return new Promise((ok,no)=>{const img=new Image(),u=URL.createObjectURL(file);img.onload=()=>{const k=Math.min(1,900/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',.7))};img.onerror=no;img.src=u})}
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
function blank(type='PF'){return{id:crypto.randomUUID(),num:'',type,date:today(),client:'',cur:'FCFA',items:[],ship:0,other:0,disc:0,version:0,dirty:true}}
const kind=d=>d.type==='PF'?'Proforma':'Facture';
const amount=(n,c)=>fmt(n,c).slice(0,-c.length-1);
const day=(s,o)=>{const d=new Date(s+'T12:00');return s&&!isNaN(d)?d.toLocaleDateString('fr-FR',o):''};
const pic=p=>String(p).startsWith('data:image/')?`<img src="${esc(p)}" alt="" decoding="async">`:'';
const CAM='<svg viewBox="0 0 24 24"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';

// Messages
let toastT;
function say(m,label,fn){const t=$('toast'),b=t.querySelector('button');t.firstElementChild.textContent=m;b.hidden=!label;b.textContent=label||'';b.onclick=()=>{t.classList.remove('on');fn()};t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),label?6000:3000)}

// Navigation : le bouton retour du téléphone revient à l’écran précédent
function setView(v){view=v;document.body.dataset.view=v;if(v==='view')paper()}
function go(v){if(view!==v){history.pushState({v},'');setView(v)}}
addEventListener('popstate',async e=>{const v=e.state?.v||'list';
  if(v==='list'&&modified){history.pushState({v:'edit'},'');setView('edit');if(await mayLeave())history.back();return}
  setView(v)});
document.querySelectorAll('[data-back]').forEach(b=>b.onclick=()=>history.back());
addEventListener('beforeunload',e=>{if(modified)e.preventDefault()});
let asking;
function mayLeave(){if(!modified)return Promise.resolve(true);
  return asking??=new Promise(ok=>{const d=$('leave');d.returnValue='stay';d.onclose=async()=>{asking=null;
    if(d.returnValue==='save')return ok(await trySave());
    if(d.returnValue==='drop'){const old=await one(doc.id);doc=old||blank();modified=false;show();return ok(true)}
    ok(false)};d.showModal()})}

// Liste des documents
async function refresh(){docs=(await all()).sort((a,b)=>b.date.localeCompare(a.date)||b.num.localeCompare(a.num));list();status()}
function list(){
  const q=$('q').value.trim().toLowerCase(),t=document.querySelector('[name=flt]:checked').value;
  const found=docs.filter(d=>(!t||d.type===t)&&(!q||[d.client,d.num,...d.items.map(i=>i.name)].join(' ').toLowerCase().includes(q)));
  let month=null,h='';
  for(const d of found){
    const m=day(d.date,{month:'long',year:'numeric'})||'Sans date';if(m!==month)h+=`<h2>${esc(month=m)}</h2>`;
    const p=d.items.find(i=>i.photo)?.photo||'';
    h+=`<button class="doc" data-id="${esc(d.id)}" aria-current="${d.id===doc.id}"><span class="pic">${pic(p)||`<span class="none">${CAM}</span>`}${d.items.length>1?`<b>${d.items.length}</b>`:''}</span><span class="ln"><span class="who">${esc(d.client||'Sans client')}</span><span class="day">${esc(day(d.date,{day:'numeric',month:'short'}))}</span></span><span class="ln"><span class="ref">${esc(d.num)}</span><span class="amt">${esc(fmt(total(d),d.cur))}</span></span></button>`}
  $('list').innerHTML=h||(docs.length?'<div class="empty"><strong>Aucun résultat</strong>Essayez un autre nom de client, numéro ou produit.</div>':'<div class="empty"><strong>Aucun document</strong>Créez une proforma ou une facture, puis ajoutez les photos de vos produits.</div>');
}
$('q').oninput=list;$('filter').onchange=list;
$('list').onclick=async e=>{const b=e.target.closest('.doc');if(!b)return;const id=b.dataset.id;if(id!==doc.id){if(!await mayLeave())return;doc=await one(id);show();list()}go('edit')};
$('new').onclick=async()=>{if(!await mayLeave())return;doc=blank(document.querySelector('[name=flt]:checked').value||'PF');show();list();go('edit')};

// Saisie
const FEES=['ship','other','disc'];
function renderItems(){
  $('items').innerHTML=doc.items.map((i,n)=>`<div class="form it" data-n="${n}">
<label class="shot"><span>${CAM}Photo</span>${pic(i.photo)}<input type="file" accept="image/*" aria-label="${i.photo?'Changer la photo':'Ajouter une photo'}"></label>
<label class="cell name">Produit<input data-f="name" placeholder="Nom ou description" value="${esc(i.name)}"></label>
<label class="cell">Prix unitaire<input data-f="price" type="number" min="0" step="any" inputmode="decimal" placeholder="0" value="${esc(i.price||'')}"></label>
<label class="cell">Quantité<input data-f="qty" type="number" min="0" step="any" inputmode="decimal" placeholder="0" value="${esc(i.qty||'')}"></label>
<div class="foot"><button data-del>Retirer</button><output></output></div></div>`).join('');totals()}
let paperT;
function totals(){
  $('total').textContent=fmt(total(doc),doc.cur);
  document.querySelectorAll('.it output').forEach((o,n)=>{const i=doc.items[n];o.textContent=fmt(i.price*i.qty,doc.cur)});
  $('save').disabled=!modified&&!!doc.num;$('save').textContent=modified||!doc.num?'Enregistrer':'Enregistré';
  clearTimeout(paperT);paperT=setTimeout(paper,150)}
function touch(){modified=true;totals()}
function show(){
  $('title').textContent=doc.num?kind(doc):'Nouveau document';$('num').textContent=doc.num;$('num').hidden=!doc.num;
  $('typeSeg').hidden=!!doc.num;document.querySelector(`[name=type][value=${doc.type==='FA'?'FA':'PF'}]`).checked=true;
  for(const f of['date','client','cur',...FEES])$(f).value=doc[f]||'';
  renderItems()}
for(const f of['date','client','cur',...FEES])$(f).oninput=e=>{doc[f]=FEES.includes(f)?+e.target.value:e.target.value;touch()};
$('typeSeg').onchange=e=>{doc.type=e.target.value;touch()};
$('add').onclick=()=>{doc.items.push({name:'',price:0,qty:1,photo:''});modified=true;renderItems();const l=$('items').lastElementChild;l.querySelector('[data-f=name]').focus({preventScroll:true});l.scrollIntoView({block:'center'})};
$('items').oninput=e=>{const f=e.target.dataset.f;if(!f)return;const i=doc.items[e.target.closest('.it').dataset.n];i[f]=f==='name'?e.target.value:+e.target.value;touch()};
$('items').onchange=async e=>{if(e.target.type!=='file'||!e.target.files[0])return;const i=doc.items[e.target.closest('.it').dataset.n];try{i.photo=await compress(e.target.files[0]);modified=true;renderItems()}catch{say('Photo illisible. Choisissez une image JPEG ou PNG.')}};
$('items').onclick=e=>{if(!('del'in e.target.dataset))return;const d=doc,n=+e.target.closest('.it').dataset.n,[i]=d.items.splice(n,1);modified=true;renderItems();say('Produit retiré','Annuler',()=>{if(doc!==d)return;d.items.splice(n,0,i);modified=true;renderItems()})};
async function save(){if(!doc.num)doc.num=nextNum(doc.type);doc.dirty=true;await put(doc);modified=false;show();await refresh()}
async function trySave(){try{await save();say('Enregistré sur cet appareil');return true}catch{say('Échec de l’enregistrement. Vérifiez l’espace libre de l’appareil.');return false}}
$('save').onclick=trySave;
$('see').onclick=()=>go('view');

// Aperçu : la même page sert à l’écran et à l’impression
function paper(force){
  if(!doc||!force&&!$('desk').offsetParent)return;
  const c=doc.cur,row=(l,v)=>v?`<dt>${l}</dt><dd>${v}</dd>`:'';
  const extra=doc.ship||doc.other||doc.disc;
  $('paper').innerHTML=`<div class="top"><img class="logo" src="logo.png" alt="Easy China"><div class="what"><b>${kind(doc)}</b>${esc(doc.num||'Numéro attribué à l’enregistrement')}<br>${esc(day(doc.date,{day:'numeric',month:'long',year:'numeric'}))}</div></div>
<div class="to"><span>Client</span><b>${esc(doc.client||'—')}</b></div>
<table><thead><tr><th>Photo</th><th>Produit</th><th>Prix unitaire</th><th>Quantité</th><th>Montant</th></tr></thead><tbody>${doc.items.map(i=>`<tr><td><div>${pic(i.photo)}</div></td><td>${esc(i.name)}</td><td>${amount(i.price,c)}</td><td>${amount(+i.qty,'USD')}</td><td>${amount(i.price*i.qty,c)}</td></tr>`).join('')||'<tr><td colspan="5" class="note">Les produits ajoutés apparaîtront ici.</td></tr>'}</tbody></table>
<dl>${extra?row('Sous-total',fmt(sub(doc),c)):''}${row('Transport',doc.ship&&fmt(doc.ship,c))}${row('Autres frais',doc.other&&fmt(doc.other,c))}${row('Remise',doc.disc&&'− '+fmt(doc.disc,c))}<dt class="sum">Total</dt><dd class="sum">${fmt(total(doc),c)}</dd></dl>`;
  fit()}
function fit(){const w=$('desk').clientWidth-2*parseFloat(getComputedStyle($('desk')).paddingLeft);if(w>0)$('paper').style.zoom=Math.min(1.15,w/620)}
new ResizeObserver(()=>{if(!$('paper').innerHTML)paper();fit()}).observe($('desk'));

// Exports : on enregistre d’abord s’il y a des changements
const ready=async()=>{if(modified||!doc.num)await save()};
// Sur téléphone : vrai fichier PDF et menu de partage (WhatsApp, Mail, Fichiers). Sur ordinateur : impression et téléchargement.
const phone=matchMedia('(pointer:coarse)').matches&&!!navigator.canShare?.({files:[new File(['x'],'x.pdf',{type:'application/pdf'})]});
if(phone)$('share').textContent='Partager';
// iPhone, app installée : le téléchargement direct n'est pas fiable, on passe par « Enregistrer dans Fichiers ».
const iosApp=/iP(hone|ad|od)/.test(navigator.userAgent)&&(navigator.standalone===true||matchMedia('(display-mode: standalone)').matches);
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
async function deliver(blob,name){
  const f=new File([blob],name,{type:blob.type});
  if(!phone||!navigator.canShare({files:[f]})){download(blob,name);return}
  const send=()=>navigator.share({files:[f]});
  try{await send()}catch(e){if(e.name!=='AbortError')say('Fichier prêt','Ouvrir',()=>send().catch(x=>{if(x.name!=='AbortError')say('Ouverture impossible. Réessayez.')}))}}
async function withPdf(id,use){
  try{await ready()}catch{return say('Échec de l’enregistrement du document')}
  const b=$(id),d=doc;b.disabled=true;
  try{const blob=await makePdf(d);b.disabled=false;await use(blob,d.num+'.pdf')}catch{say('Échec de la création du PDF')}finally{b.disabled=false}}
$('pdf').onclick=()=>withPdf('pdf',async(blob,name)=>{
  if(iosApp){say('Choisissez « Enregistrer dans Fichiers »');return deliver(blob,name)}
  download(blob,name);say('PDF enregistré dans Téléchargements')});
$('share').onclick=async()=>{if(phone)return withPdf('share',deliver);
  try{await ready()}catch{return say('Échec de l’enregistrement du document')}
  paper(true);await Promise.all([...$('paper').querySelectorAll('img')].map(i=>i.decode().catch(()=>{})));
  const t=document.title;document.title=doc.num;addEventListener('afterprint',()=>document.title=t,{once:true});print()};
$('csv').onclick=async()=>{await ready();const q=v=>{let s=String(v);if(/^[=+\-@]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};const rows=[['Numéro','Client','Produit','Prix','Quantité','Total ligne','Devise'],...doc.items.map(i=>[doc.num,doc.client,i.name,i.price,i.qty,i.price*i.qty,doc.cur]),['','','Transport','','',doc.ship],['','','Autres frais','','',doc.other],['','','Remise','','',doc.disc],['','','TOTAL','','',total(doc)]];await deliver(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(';')).join('\n')],{type:'text/csv'}),doc.num+'.csv')};
$('xlsx').onclick=async()=>{try{await ready();
const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(doc.type==='PF'?'Proforma':'Facture');
ws.columns=[14,40,16,10,18].map(width=>({width}));
const f=doc.cur==='FCFA'?'#,##0':'#,##0.00';
ws.addRow([]).height=84;ws.addImage(wb.addImage({buffer:await(await fetch('logo.png')).arrayBuffer(),extension:'png'}),{tl:{col:0,row:0},ext:{width:190,height:104}});
ws.addRow([kind(doc),doc.num]).font={bold:true,size:14};
ws.addRow(['Date',doc.date]);ws.addRow(['Client',doc.client]);ws.addRow(['Devise',doc.cur]);ws.addRow([]);
ws.addRow(['Photo','Produit','Prix unitaire','Quantité','Total']).font={bold:true};
const first=ws.rowCount+1;
for(const i of doc.items){const r=ws.addRow(['',i.name,i.price,i.qty]),n=r.number;
r.getCell(5).value={formula:`C${n}*D${n}`,result:i.price*i.qty};r.getCell(3).numFmt=r.getCell(5).numFmt=f;
if(String(i.photo).startsWith('data:image/jpeg')){r.height=62;const id=wb.addImage({base64:i.photo,extension:'jpeg'}),im=new Image();im.src=i.photo;await im.decode();const k=Math.min(90/im.width,78/im.height);ws.addImage(id,{tl:{col:0,row:n-1},ext:{width:im.width*k,height:im.height*k}})}}
const last=ws.rowCount;
const line=(label,value)=>{const r=ws.addRow(['','','',label,value]);r.getCell(5).numFmt=f;return r};
const s=line('Sous-total',last>=first?{formula:`SUM(E${first}:E${last})`,result:sub(doc)}:0).number;
line('Transport',doc.ship);line('Autres frais',doc.other);line('Remise',doc.disc);
line('TOTAL',{formula:`E${s}+E${s+1}+E${s+2}-E${s+3}`,result:total(doc)}).font={bold:true};
await deliver(new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),doc.num+'.xlsx');
}catch{say('Échec de l’export Excel')}};

// Comptes et synchronisation
let cfg=get('cfg',{}),ses=get('ses');
async function auth(grant,body){const r=await fetch(`${cfg.url}/auth/v1/token?grant_type=${grant}`,{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('Connexion refusée');ses=await r.json();set('ses',ses)}
async function api(path,opt={}){const r=await fetch(cfg.url+'/rest/v1/'+path,{...opt,headers:{apikey:cfg.key,Authorization:'Bearer '+ses.access_token,'Content-Type':'application/json',Prefer:'return=representation'}});if(!r.ok)throw Error('Erreur serveur '+r.status);return r.json()}
async function sync(){if(busy||!ses||!navigator.onLine)return;busy=true;failed=false;status();try{
await auth('refresh_token',{refresh_token:ses.refresh_token});
for(const d of(await all()).filter(x=>x.dirty)){const{dirty,version,...data}=d;let res;
 if(version)res=await api(`docs?id=eq.${d.id}&version=eq.${version}`,{method:'PATCH',body:JSON.stringify({data,version:version+1})});
 else{const ex=await api(`docs?id=eq.${d.id}&select=id`);res=ex.length?[]:await api('docs',{method:'POST',body:JSON.stringify({id:d.id,data,version:1})})}
 const now=await one(d.id),changed=JSON.stringify(now)!==JSON.stringify(d);
 if(res.length){now.version=res[0].version;now.dirty=changed;await put(now);if(doc.id===d.id)doc.version=now.version}
 else{const[r]=await api(`docs?id=eq.${d.id}`);if(!r)continue;await put({...now,id:crypto.randomUUID(),num:now.num+'-CONFLIT-'+dev,version:0,dirty:true});await put({...r.data,version:r.version,dirty:false})}}
for(let from=0;;from+=500){const rows=await api(`docs?select=id,version&order=id&limit=500&offset=${from}`);
 for(const r of rows){const l=await one(r.id);if(l&&(l.dirty||l.version===r.version))continue;const[f]=await api(`docs?id=eq.${r.id}`);await put({...f.data,version:f.version,dirty:false})}
 if(rows.length<500)break}
const cur=await one(doc.id);if(cur&&!cur.dirty&&!modified){doc=cur;show()}}catch(e){failed=true;say(e.message)}finally{busy=false;await refresh()}}
function status(){
  const n=docs.filter(d=>d.dirty).length,b=$('sync');
  const[s,m]=!ses?['off','Sur cet appareil seulement. Se connecter']:busy?['wait','Synchronisation…']:!navigator.onLine?['off',n?`Hors ligne, ${n} à envoyer`:'Hors ligne']:failed?['err','Synchronisation échouée. Réessayer']:n?['wait',`${n} à envoyer. Synchroniser`]:['ok','Synchronisé'];
  b.dataset.s=s;b.lastElementChild.textContent=m}
function account(){
  $('url').value=cfg.url||'';$('key').value=cfg.key||'';$('email').value=ses?.user?.email||$('email').value;$('acctE').textContent='';
  $('acctS').textContent=ses?`Connecté${ses.user?.email?' : '+ses.user.email:''}.`:'Connectez-vous pour retrouver vos documents sur votre téléphone et votre ordinateur.';
  $('acct').showModal()}
$('account').onclick=account;
$('acct').querySelector('[data-close]').onclick=()=>$('acct').close();
$('acctF').onsubmit=async e=>{e.preventDefault();$('acctE').textContent='';$('login').disabled=true;
  cfg={url:$('url').value.trim().replace(/\/$/,''),key:$('key').value.trim()};set('cfg',cfg);
  try{await auth('password',{email:$('email').value,password:$('pw').value});$('pw').value='';$('acct').close();await sync()}
  catch(x){$('acctE').textContent=x.message==='Connexion refusée'?'Connexion refusée. Vérifiez l’e-mail et le mot de passe.':'Serveur injoignable. Vérifiez la connexion internet et l’adresse du projet.'}
  finally{$('login').disabled=false}};
$('sync').onclick=()=>{if(!ses)return account();if(!navigator.onLine)return say('Hors ligne. L’envoi reprendra avec la connexion.');sync()};
addEventListener('online',()=>{status();sync()});addEventListener('offline',status);

open().then(async d=>{db=d;doc=blank();history.replaceState({v:'list'},'');show();await refresh();navigator.storage?.persist?.();sync()}).catch(()=>say('Stockage indisponible. Quittez la navigation privée et rouvrez l’app.'));
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
