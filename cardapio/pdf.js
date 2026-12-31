/* PDF export: uses the approved catalog DOM, never the browser print dialog. */
(() => {
let running=false;
const load=(url,check)=>new Promise((resolve,reject)=>{if(check())return resolve();const s=document.createElement('script');s.src=url;s.onload=()=>check()?resolve():reject(Error('Biblioteca indisponível'));s.onerror=()=>{s.remove();reject(Error('Não foi possível carregar o gerador de PDF'))};document.head.append(s)});
const pattern=(base,ink,step)=>{const c=document.createElement('canvas');c.width=c.height=step*2;const x=c.getContext('2d');x.fillStyle=base;x.fillRect(0,0,c.width,c.height);x.fillStyle=ink;x.fillRect(0,0,step,c.height);x.fillRect(0,0,c.width,step);return `url(${c.toDataURL()})`};
window.downloadCatalogPDF=async()=>{
 if(running)return;running=true;let root, status,buttons=[];
 try{
 const source=document.querySelector('.preview-shell');if(!source)throw Error('Abra a visualização do cardápio');
 buttons=[...document.querySelectorAll('button')].filter(b=>b.textContent.includes('Gerar PDF'));buttons.forEach(b=>b.disabled=true);
 status=document.createElement('div');status.className='pdf-status';status.setAttribute('role','status');status.textContent='Preparando PDF…';document.body.append(status);
 await Promise.all([load('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',()=>window.html2canvas),load('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',()=>window.jspdf?.jsPDF)]);
 if(document.fonts)await document.fonts.ready;
 root=document.createElement('div');root.className='pdf-stage';document.body.append(root);
 const pages=[];const makePage=(cover=false)=>{const p=document.createElement('div');p.className='preview-shell pdf-page';p.style.backgroundImage=pattern(cover?'#f4e5d6':'#fcf4e9',cover?'#b78b6030':'#b78b6010',cover?38:30);root.append(p);pages.push(p);return p};
 const cover=makePage(true);cover.append(source.querySelector('.print-cover').cloneNode(true));cover.querySelector('.print-cover').style.backgroundImage='none';cover.querySelector('.print-cover').style.backgroundColor='transparent';
 const units=[];for(const section of source.querySelectorAll('.catalog-body>section')){const fine=section.querySelectorAll(':scope>.fine-part');if(fine.length){for(const part of fine){const block=section.cloneNode(false);block.removeAttribute('id');block.classList.remove('filtered-out');block.append(section.querySelector('h2').cloneNode(true),part.cloneNode(true));units.push(block)}}else{const block=section.cloneNode(true);block.removeAttribute('id');block.classList.remove('filtered-out');units.push(block)}}
 // Preload every image before measuring; the stage has fixed A4 proportions.
 const measure=makePage();const body=document.createElement('div');body.className='catalog-body';measure.append(body);for(const u of units)body.append(u);
 await Promise.all([...root.querySelectorAll('img')].map(async im=>{im.loading='eager';await im.decode();if(!im.naturalWidth)throw Error('Foto indisponível');if(im.closest('.gallery')){const f=Math.min(150/im.naturalWidth,130/im.naturalHeight);im.style.setProperty('width',Math.round(im.naturalWidth*f)+'px','important');im.style.setProperty('height',Math.round(im.naturalHeight*f)+'px','important')}}));
 let page=measure;let current=body;units.forEach(u=>u.remove());
 const newBody=()=>{page=makePage();current=document.createElement('div');current.className='catalog-body';page.append(current)};
 const fits=()=>current.getBoundingClientRect().bottom<=page.getBoundingClientRect().bottom-25;
 // Split oversized categories at semantic boundaries, repeating headings and table headers.
 const split=(el)=>{
   const children=[...el.children];
   const heading=children.filter(c=>/^H[234]$/.test(c.tagName));
   const content=children.filter(c=>!heading.includes(c));
   const wrap=(items)=>{const n=el.cloneNode(false);for(const h of heading)n.append(h.cloneNode(true));for(const c of items)n.append(c.cloneNode(true));return n};
   if(el.matches('.scroll')){const table=el.querySelector('table'),rows=[...table.tBodies[0].rows];if(rows.length<2)return null;return [rows.slice(0,Math.ceil(rows.length/2)),rows.slice(Math.ceil(rows.length/2))].map(rs=>{const n=el.cloneNode(true),tb=n.querySelector('tbody');tb.replaceChildren(...rs.map(r=>r.cloneNode(true)));return n})}
   if(content.length>1){let cut=Math.ceil(content.length/2);return [wrap(content.slice(0,cut)),wrap(content.slice(cut))]}
   if(content.length===1){const parts=split(content[0]);if(parts)return parts.map(x=>wrap([x]));}
   return null;
 };
 for(const u of units)for(const grid of u.querySelectorAll('.note-grid')){const seen=new Map();for(const card of [...grid.children]){const title=card.querySelector('strong')?.textContent;if(!title)continue;if(seen.has(title)){const line=document.createElement('div');line.textContent=card.textContent.slice(title.length);seen.get(title).append(line);card.remove()}else seen.set(title,card)}}
 const queue=[...units];
 while(queue.length){const u=queue.shift();const last=current.lastElementChild;const part=u.querySelector(':scope>.fine-part');if(part&&last?.querySelector(':scope>.fine-part')&&last.querySelector('h2').textContent===u.querySelector('h2').textContent){last.append(part);if(fits())continue;part.remove();u.append(part)}
 current.append(u);if(!fits()&&current.children.length>1){u.remove();newBody();current.append(u)}
 if(fits())continue;
 // Small overflow: keep the category together without changing its width or typography substantially.
 u.classList.add('pdf-compact');if(fits())continue;u.classList.remove('pdf-compact');
 u.remove();const parts=split(u);if(!parts)throw Error('Conteúdo individual muito extenso: '+u.querySelector('h2').textContent);
 queue.unshift(...parts);
 }

 if(!units.length){measure.remove();pages.pop()}
 const seenTitles=new Set();for(const p of pages)for(const h of p.querySelectorAll('.catalog-body>section>h2')){const key=h.textContent.trim();if(seenTitles.has(key)){const label=document.createElement('small');label.className='pdf-cont';label.textContent=' (continuação)';h.append(label)}seenTitles.add(key)}
 const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 for(let i=0;i<pages.length;i++){status.textContent=`Gerando PDF: página ${i+1} de ${pages.length}…`;const canvas=await window.html2canvas(pages[i],{scale:1.8,backgroundColor:'#fcf4e9',useCORS:true,logging:false,windowWidth:1000,windowHeight:1200});if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.94),'JPEG',0,0,210,297);if(i){pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor(133,99,76);pdf.text(`Página ${i+1} de ${pages.length}`,105,293,{align:'center'});}canvas.width=canvas.height=1;}
 const blob=pdf.output('blob');const name='Cardapio 2027 - Brigadeiros da Lu.pdf';const file=new File([blob],name,{type:'application/pdf'});const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
 // A fresh tap is required for the native share sheet on mobile.
 if(navigator.canShare?.({files:[file]})){status.textContent='PDF pronto. ';const share=document.createElement('button');share.textContent='Compartilhar PDF';share.onclick=()=>navigator.share({files:[file]}).catch(()=>{});status.append(share);const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>close.parentElement.remove();status.append(close);status=null;}
 setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch(e){alert('Não foi possível gerar o PDF. '+e.message)}finally{root?.remove();status?.remove();buttons.forEach(b=>b.disabled=false);running=false}
};})();
