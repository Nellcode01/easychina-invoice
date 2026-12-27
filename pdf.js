// Crée un PDF A4 sur l'appareil, sans connexion. Chaque page est dessinée puis placée dans le PDF.
async function makePdf(d){
  const W=620,H=877,K=1654/W,L=36,R=W-36,BOTTOM=H-48,INK='#14302a',SOFT='#48625a',LINE='#aec3b9';
  await Promise.all([400,600,700].map(w=>document.fonts.load(w+' 14px Archivo')));
  const load=src=>new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=src});
  const logo=await load('logo.png'),pics=[];
  for(const i of d.items)pics.push(String(i.photo).startsWith('data:image/')?await load(i.photo):null);
  const cv=document.createElement('canvas');cv.width=1654;cv.height=Math.round(H*K);
  const x=cv.getContext('2d'),font=(s,w=400)=>x.font=`${w} ${s}px Archivo, system-ui, sans-serif`;
  const pages=[[]],op=f=>pages[pages.length-1].push(f);
  const text=(t,px,y,s=14,w=400,c=INK,al='left')=>op(()=>{font(s,w);x.fillStyle=c;x.textAlign=al;x.fillText(t,px,y)});
  const rule=(y,c=LINE,h=1,from=L)=>op(()=>{x.fillStyle=c;x.fillRect(from,y,R-from,h)});
  const wide=(t,s,w)=>{font(s,w);return x.measureText(t).width};
  const wrap=(t,max,s,w)=>{const out=[];let l='';
    for(let word of String(t).split(/\s+/)){
      if(wide(l?l+' '+word:word,s,w)<=max){l=l?l+' '+word:word;continue}
      if(l)out.push(l);
      while(word&&wide(word,s,w)>max){let n=word.length;while(n>1&&wide(word.slice(0,n),s,w)>max)n--;out.push(word.slice(0,n));word=word.slice(n)}
      l=word}
    if(l)out.push(l);return out};

  // En-tête
  if(logo)op(()=>x.drawImage(logo,L,40,230,230*logo.height/logo.width));
  text(kind(d),R,66,30,700,INK,'right');text(d.num,R,92,14,400,INK,'right');
  text(day(d.date,{day:'numeric',month:'long',year:'numeric'}),R,111,14,400,INK,'right');
  text('Client',L,206,13,400,SOFT);
  let y=228;for(const l of wrap(d.client||'—',R-L,18,600)){text(l,L,y,18,600);y+=23}
  y+=16;

  // Tableau : les colonnes de chiffres s'adaptent au plus grand montant
  const rows=d.items.map(i=>[amount(i.price,d.cur),amount(+i.qty,'USD'),amount(i.price*i.qty,d.cur)]);
  const col=n=>Math.max(wide(['Prix unitaire','Quantité','Montant'][n],13,600),...rows.map(r=>wide(r[n],14,400)))+16;
  const x3=R,x2=x3-col(2),x1=x2-col(1),nameX=L+104,nameW=x1-col(0)-nameX;
  const head=()=>{text('Photo',L,y,13,600,SOFT);text('Produit',nameX,y,13,600,SOFT);[x1,x2,x3].forEach((c,n)=>text(['Prix unitaire','Quantité','Montant'][n],c,y,13,600,SOFT,'right'));rule(y+8,INK,2);y+=10};
  const next=()=>{pages.push([]);text(`${kind(d)} ${d.num}`,L,48,13,400,SOFT);y=82};
  head();
  d.items.forEach((i,n)=>{
    const p=pics[n],ls=wrap(i.name,Math.max(60,nameW),14,600),h=Math.max(p?112:44,ls.length*18+22);
    if(y+h>BOTTOM){next();head()}
    const top=y,mid=y+h/2+5;
    if(p)op(()=>{const s=Math.min(p.width,p.height);x.drawImage(p,(p.width-s)/2,(p.height-s)/2,s,s,L,top+10,92,92)});
    ls.forEach((l,k)=>text(l,nameX,mid+(k-(ls.length-1)/2)*18,14,600));
    rows[n].forEach((v,k)=>text(v,[x1,x2,x3][k],mid,14,400,INK,'right'));
    y+=h;rule(y)});

  // Totaux
  const sums=[['Transport',d.ship],['Autres frais',d.other],['Remise',-d.disc]].filter(s=>s[1]);
  if(sums.length)sums.unshift(['Sous-total',sub(d)]);
  if(y+sums.length*25+75>BOTTOM)next();
  const tot=fmt(total(d),d.cur),left=Math.min(R-230,R-wide(tot,21,700)-90);y+=32;
  for(const[l,v]of sums){text(l,left,y,14,400,SOFT);text((v<0?'− ':'')+fmt(Math.abs(v),d.cur),R,y,14,400,INK,'right');y+=25}
  rule(y-10,INK,2,left);text('Total',left,y+20,21,700);text(tot,R,y+20,21,700,INK,'right');
  if(pages.length>1)pages.forEach((p,n)=>p.push(()=>{font(12);x.fillStyle=SOFT;x.textAlign='right';x.fillText(`Page ${n+1} sur ${pages.length}`,R,H-26)}));

  // Fichier PDF
  const enc=new TextEncoder(),parts=[],at=[];let size=0;
  const put=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);size+=b.length};
  const obj=(n,...v)=>{at[n]=size;put(n+' 0 obj\n');v.forEach(put);put('\nendobj\n')};
  put('%PDF-1.4\n');put(new Uint8Array([37,226,227,207,211,10]));
  obj(1,'<</Type/Catalog/Pages 2 0 R>>');
  obj(2,`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_,n)=>3+n*3+' 0 R').join(' ')}]>>`);
  for(let n=0;n<pages.length;n++){
    x.setTransform(1,0,0,1,0,0);x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.scale(K,K);x.imageSmoothingQuality='high';
    pages[n].forEach(f=>f());
    const jpg=new Uint8Array(await(await new Promise((ok,no)=>cv.toBlob(b=>b?ok(b):no(Error('image')),'image/jpeg',.9))).arrayBuffer());
    const o=3+n*3,c='q 595.28 0 0 841.89 0 0 cm /I Do Q';
    obj(o,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${o+1} 0 R>>>>/Contents ${o+2} 0 R>>`);
    obj(o+1,`<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`,jpg,'\nendstream');
    obj(o+2,`<</Length ${c.length}>>\nstream\n${c}\nendstream`)}
  const start=size,N=3+pages.length*3;
  put(`xref\n0 ${N}\n0000000000 65535 f \n`+at.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size ${N}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
  cv.width=cv.height=0;
  return new Blob(parts,{type:'application/pdf'})}
