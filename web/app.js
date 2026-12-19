'use strict';
// Local file previews may block external SVG masks. Bundled demos use inline assets.
if(location.protocol==='file:'&&document.querySelector('link[rel="stylesheet"]'))document.documentElement.classList.add('local-files');
// Sample campus inventory. Prices are simulated in yen.
const stock=[
  {id:1,name:'Navy cardigan',grade:'B',brand:'Harbor',category:'Tops',style:'Classic',size:'M',price:1800,condition:'Light wear on the cuffs. All buttons intact.'},
  {id:2,name:'Striped tee',grade:'A',brand:'Bay',category:'Tops',style:'Casual',size:'S',price:900,condition:'Soft from washing. No visible stains.'},
  {id:3,name:'Relaxed jeans',grade:'B',brand:'Harbor',category:'Bottoms',style:'Casual',size:'M',price:1800,condition:'Faded denim with a little wear at the hems.'},
  {id:4,name:'Canvas jacket',grade:'B',brand:'Field',category:'Outerwear',style:'Workwear',size:'L',price:2900,condition:'Sturdy fabric with a small mark by the pocket.'},
  {id:5,name:'Pleated skirt',grade:'A',brand:'Field',category:'Bottoms',style:'Classic',size:'S',price:1500,condition:'Pleats hold their shape. Zip works well.'}
];
const routes=[
  ['Repair','Check the seams and buttons. A small fix and a fresh photo may help your piece find a new owner.'],
  ['Donate','If it’s clean and wearable, check what a local charity accepts before bringing it in.'],
  ['Recycle','If it can’t be worn again, check the care label and ask a textile collection service which fabrics it accepts.']
];
const scanCategories=['Sweater','T-shirt','Jeans','Jacket','Skirt','Other'];
const $=s=>document.querySelector(s);
const app=$('#app'),modal=$('#modal');
const esc=str=>String(str).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=id=>'<svg class="icon" aria-hidden="true"><use href="#'+id+'"/></svg>';
const action=(label,act,cls='link',more='')=>`<button type="button" class="${cls}" data-action="${act}" ${more}>${label}</button>`;
const cta=(label,act,more='')=>action(label,act,'cta',more);
const photo=(id,name)=>`<div role="img" aria-label="${esc(name)}" class="piece p${id}"></div>`;
const select=(name,options,val='')=>`<label>${name}<select name="${name}">${options.map(option=>`<option ${val===option?'selected':''}>${esc(option)}</option>`).join('')}</select></label>`;
const blankFilters=()=>({Method:'All',Size:'All',Category:'All',Brand:'All',Style:'All'});
let page='intro',localPhoto='',chosen=null,filters=blankFilters(),requestedPhoto=0;
const ownPhoto=()=>localPhoto?`<img class="local" src="${localPhoto}" alt="Your selected clothing photo">`:photo(0,'Sweater');
const back=act=>action('Back',act,'plain');
const kicker=label=>`<span class="kicker">${label}</span>`;
const intro=`<section class="scene item"><h1 tabindex="-1">Swap your <span class="marked">clothes.</span></h1>
  <figure class="art garment"><div class="scrap patch"></div><div class="dots"></div>
    <div class="garment-sticker"><img src="assets/bag.png" alt="A blue tote of folded knits, denim and a striped tee."><span class="rays"></span></div>
  </figure>
  <div class="copy"><p>Scan a piece for a condition score and a price estimate. Sell, swap or give it away on campus.</p>
  ${cta(icon('camera')+'Scan your item','scan')}<div class="home-tools">${action('Choose a photo','upload')}${action('View sample · Demo','sample')}</div>
  <small id="error" role="alert"></small></div></section>`;
function split(title,image,body,label,previous){
  return `<div class="bar">${back(previous)}${kicker(label)}</div><section class="split">
    <h1 tabindex="-1">${title}</h1><figure class="frame">${image}</figure><div class="details">${body}</div></section>`;
}
// Demo styling: compare a coarse palette and a few keywords to five example garments.
// The reference look is used locally. Listing scans have a separate opt-in flow.
const styles={
 1:{colors:['navy','black','gray'],words:/classic|knit|cardigan|navy|preppy|smart|office|minimal|dark|シンプル|カーデ|クラシック|上品|ネイビー|紺|ニット/i,tip:'Layer this soft knit over a white tee for a clean, classic look.'},
 2:{colors:['cream','blue','white'],words:/stripe|nautical|casual|summer|tee|breton|marine|ボーダー|しましま|マリン|夏|シャツ|カジュアル/i,tip:'Blue and cream stripes add a little contrast to simple trousers.'},
 3:{colors:['blue','gray','navy'],words:/relaxed|casual|denim|jeans|loose|street|vintage|デニム|ジーンズ|ゆったり|ストリート|カジュアル|古着/i,tip:'Rolled cuffs and a relaxed fit go well with a simple sweater.'},
 4:{colors:['orange','red','brown'],words:/workwear|jacket|orange|rust|bold|canvas|utility|street|ワーク|ジャケット|オレンジ|ストリート|アウター/i,tip:'A rust jacket adds a warm accent to an otherwise neutral outfit.'},
 5:{colors:['green','brown','cream'],words:/classic|pleat|soft|olive|skirt|green|romantic|elegant|earth|スカート|緑|グリーン|プリーツ|ナチュラル|上品/i,tip:'Soft pleats and muted olive work with a cream knit.'}
};
const rgb={black:[31,30,32],navy:[35,44,79],blue:[66,111,162],white:[245,245,243],gray:[135,137,139],cream:[224,202,168],green:[105,115,70],red:[179,50,53],orange:[208,95,39],brown:[114,73,54]};
const emptyTaste=()=>({text:'',brand:'',colors:[],ref:'',sample:false});
let taste=emptyTaste(),origin='browse';
const look=(id,alt)=>`<div role="img" class="look p${id}" aria-label="${esc(alt)}"></div>`;
const demoBrands=Array.from(new Set(stock.map(s=>s.brand)));
function forgetLook(){
 if(taste.ref)URL.revokeObjectURL(taste.ref);
 taste.ref='';taste.sample=false;taste.colors=[];
}
function clearTaste(){forgetLook();taste=emptyTaste();origin='browse'}
function readLook(img){
 const c=document.createElement('canvas');c.width=48;c.height=48;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(img,0,0,48,48);
 const data=ctx.getImageData(0,0,48,48).data;
 const weights={};
 // Center the clothing region, ignoring the upper part and the outer background.
 for(let y=12;y<42;y++)for(let x=12;x<36;x++){
  const i=(y*48+x)*4;if(data[i+3]<128)continue;
  let color='',best=Infinity;
  for(const [k,v] of Object.entries(rgb)){
   const d=(data[i]-v[0])**2+(data[i+1]-v[1])**2+(data[i+2]-v[2])**2;
   if(d<best){best=d;color=k}
  }
  weights[color]=(weights[color]||0)+(color==='white'?.3:1);
 }
 return Object.keys(weights).sort((a,b)=>weights[b]-weights[a]).slice(0,2);
}
function palette(){
 return taste.colors.length?`<div class="palette">${taste.colors.map(c=>`<span><i style="background:rgb(${rgb[c].join(',')})"></i>${c}</span>`).join('')}</div>`:'';
}
function selectTaste(){
 const src=taste.ref?`<img class="local" src="${taste.ref}" alt="Your reference outfit">`:look(0,'Sample look in a cream sweater and wide trousers');
 return split('Find my <span class="marked">style.</span>',src,`
  <p>Show us an outfit you like, describe your style or pick a favorite brand.</p>
  ${palette()}
  <div class="style-tools">${action(icon('camera')+'Take a photo','outfit-camera','photo-cta')}${action('Choose a photo','library')}${taste.ref||taste.sample?action('Remove photo','clear-look'):action('Use sample look','sample-look')}</div>
  <small id="error" role="alert"></small>
  <form id="taste-form">
   <label>Describe your style<input name="Taste" id="taste-text" maxlength="110" placeholder="e.g. classic knits or casual denim" value="${esc(taste.text)}"></label>
   <div class="taste-tags">${['Classic','Casual','Workwear'].map(t=>action(t,'tag','tag-button'+(taste.text===t?' picked':''),'data-style="'+t+'"')).join('')}</div>
   ${select('Favorite brand',['Any brand',...demoBrands],taste.brand||'Any brand')}
   <button class="cta" type="submit">Show my picks</button>
  </form>
  <small class="notice">Demo matches use photo colors, keywords and sample brands. Photos stay on this device.</small>`,'Style finder','browse');
}
function rememberTaste(){
 if(!$('#taste-form'))return;
 taste.text=$('#taste-text').value.trim();
 const b=$('#taste-form select').value;
 taste.brand=b==='Any brand'?'':b;
}
function rankedPicks(){
 const text=taste.text.toLowerCase();
 const paletteNames=[...taste.colors,...Object.keys(rgb).filter(c=>text.includes(c))];
 return stock.filter(available).map(s=>{
  const tags=styles[s.id],reasons=[];
  let score=0;
  if(taste.brand===s.brand||text.includes(s.brand.toLowerCase())){score+=20;reasons.push(s.brand+' favorite')}
  if(tags.words.test(text)){score+=10;reasons.push(s.style+' style')}
  const color=paletteNames.find(c=>tags.colors.includes(c));
  if(color){score+=5+(paletteNames[0]===color?2:0);reasons.push(color+' tones')}
  if(s.mode!=='Sell'||s.price<=me.budget)score+=1;
  return {s,score,reasons};
 }).sort((a,b)=>b.score-a.score||a.s.id-b.s.id).slice(0,3);
}
function picks(){
 const ranked=rankedPicks();
 const some=ranked.some(m=>m.reasons.length);
 return `<section class="catalog picks">
 <div class="bar">${back('styling')}${kicker('Style finder')}</div>
 <div class="rack"><h1 tabindex="-1">Your <span class="marked">picks.</span></h1>${action('Edit preferences','styling','plain')}</div>
 <div class="pick-input">${taste.ref?`<img src="${taste.ref}" alt="Reference outfit">`:taste.sample?look(0,'Sample reference'):''}
 <div><p>${some?esc([taste.text,taste.brand].filter(Boolean).join(' · '))||'Colors from your look':'No exact match yet. Try these available styles.'}</p>${palette()}</div></div>
 <div class="pick-grid">${ranked.map(({s,reasons})=>`<button class="pick-card" data-action="pick-product" data-id="${s.id}">
   ${look(s.id,'Sample model wearing '+s.name)}<span class="pick-copy"><span class="reason">${esc(reasons.join(' · ')||'Another option')}</span><b class="prod-name">${s.name}</b>
   <span class="dim">${s.brand} · Size ${s.size} · Grade ${s.grade}</span><strong>${cost(s)}</strong><span class="try-hint">Try it on</span></span></button>`).join('')||'<p>All sample pieces have been exchanged.</p>'}</div>
 <div class="footer">${action('Browse all clothes','browse')}<small>Demo recommendations · Sample model</small></div></section>`;
}
let portrait='',figureRatio=2/3,garments={},drag=null,afterFit=true;
function releasePortrait(){
 if(portrait)URL.revokeObjectURL(portrait);
 portrait='';garments={};drag=null;afterFit=true;
}
const slot=s=>s.category==='Bottoms'?'bottom':'top';
function placePiece(s,resetPosition=false){
 const k=slot(s),prev=garments[k];
 const initial=k==='top'?{x:50,y:35.5,size:45}:{x:50,y:65,size:s.id===3?62:54};
 garments[k]={...(prev&&!resetPosition?prev:initial),s};
 afterFit=true;
}
function showOverlay(key){
 const g=garments[key];
 if(!g)return '';
 const id=g.s.id;
 return `<div role="img" tabindex="0" aria-label="Move ${g.s.name}" class="overlay p${id}" data-slot="${key}" style="left:${g.x}%;top:${g.y}%;height:${g.size}%"></div>`;
}
function dressBoard(){
 return `<div class="fit-board" style="--aspect:${figureRatio}"><img src="${portrait}" draggable="false" alt="Your try-on photo">
  <div class="overlays" ${afterFit?'':'hidden'}>${showOverlay('bottom')}${showOverlay('top')}</div></div>`;
}
function fitting(){
 const s=chosen;
 if(portrait&&garments[slot(s)]?.s!==s)placePiece(s);
 const other=slot(s)==='top'?'bottom':'top';
 const body=portrait?dressBoard():look(s.id,'Sample model wearing '+s.name);
 return split('Try it <span class="marked">on.</span>',body,`
 <h2>${s.name}</h2><p class="dim">${s.brand} · Size ${s.size} · ${cost(s)}</p>
 <div class="try-switch">${action('Before','before','switch','aria-pressed="'+!afterFit+'"')}${action('After','after','switch','aria-pressed="'+afterFit+'"')}</div>
 ${portrait?`<div class="adjust">
  <p>Drag each piece into place. Pick another top or bottom to change the look.</p>
  <label class="resize">${s.name} size<input id="scale-piece" type="range" min="15" max="135" value="${garments[slot(s)].size}"></label>
  <div class="adjust-tools">${action('Reset position','center-piece')}${garments[other]?action('Remove '+garments[other].s.name,'remove-other'):''}</div>
 </div>`:`<p>${styles[s.id].tip}</p>`}
 <div class="try-strip">${stock.filter(available).map(t=>action(photo(t.id,t.name),'try-next','try-piece','data-id="'+t.id+'" aria-pressed="'+(s===t)+'" aria-label="Try '+t.name+'"')).join('')}</div>
 ${portrait?`<div class="camera-options">${action('Change photo','library')}${action('Remove my photo','forget-portrait')}</div>
 <small>On-device overlay demo. No size prediction. Exchange one selected item at a time.</small>`:`
 <div class="personal-fit">
  <div>${action(icon('camera')+'Try on my photo','self-camera','photo-cta')}${action('Choose a photo','library')}</div>
  <small>Sample model shown. For your own preview, use a full-length photo facing forward. It stays on this device.</small>
 </div>`}
 <small id="error" role="alert"></small>
 ${cta('View exchange details','details')}
 ${action(origin==='picks'?'Back to my picks':'Browse clothes',origin)}`,'Virtual try-on · Demo',origin==='picks'?'picks':'details');
}
function setOutfit(after){
 afterFit=after;
 if(portrait)$('.overlays').hidden=!after;
 else $('.frame').innerHTML=look(after?chosen.id:0,after?'Sample model wearing '+chosen.name:'Original look in an oatmeal sweater');
 for(const btn of document.querySelectorAll('.try-switch button'))btn.setAttribute('aria-pressed',String((btn.dataset.action==='after')===after));
}
function movePiece(el,x,y){
 const g=garments[el.dataset.slot];
 g.x=Math.min(96,Math.max(4,x));g.y=Math.min(96,Math.max(4,y));
 el.style.left=g.x+'%';el.style.top=g.y+'%';
}
app.addEventListener('pointerdown',e=>{
 const el=e.target.closest('.overlay');if(!el||!e.isPrimary)return;
 e.preventDefault();
 const g=garments[el.dataset.slot];
 drag={el,id:e.pointerId,startX:e.clientX,startY:e.clientY,x:g.x,y:g.y,box:$('.fit-board').getBoundingClientRect()};
 el.setPointerCapture(e.pointerId);
});
app.addEventListener('pointermove',e=>{
 if(!drag||drag.id!==e.pointerId)return;
 movePiece(drag.el,drag.x+100*(e.clientX-drag.startX)/drag.box.width,drag.y+100*(e.clientY-drag.startY)/drag.box.height);
});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])app.addEventListener(ev,()=>{drag=null});
app.addEventListener('keydown',e=>{
 const el=e.target.closest('.overlay');if(!el)return;
 const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];if(!dir)return;
 e.preventDefault();const g=garments[el.dataset.slot];movePiece(el,g.x+dir[0],g.y+dir[1]);
});
app.addEventListener('input',e=>{
 if(e.target.id!=='scale-piece')return;
 const key=slot(chosen);const g=garments[key];g.size=Number(e.target.value);setOutfit(true);
 $('.overlay[data-slot="'+key+'"]').style.height=g.size+'%';
});
// Two demo profiles share one in-memory inventory in this tab.
const newUser=name=>({name,closet:[],size:'Any',budget:3000,style:'Any',occasion:'Class',scan:null});
let me=newUser('Aki'),peer=newUser('Ren'),custom=[],sequence=10,job=null;
const modes=['Sell','Swap','Give away'];
function initStock(){
 stock.forEach((s,i)=>Object.assign(s,{owner:'Ren',mode:modes[[0,2,1,0,0][i]],state:'Available',example:true,art:s.id}));
}
initStock();
const catalog=()=>[...custom,...stock.filter(s=>s.id!==1||!custom.some(t=>t.art===1))];
const available=s=>!isShared(s)&&s.state==='Available'&&(s.example||s.owner!==me.name)&&catalog().includes(s);
const cost=s=>s.mode==='Sell'?yen(s.price):s.mode==='Swap'?'Swap':'Free';
const productImage=s=>s.image?`<img class="local" alt="${esc(s.name)}" src="${s.image}">`:photo(s.art,s.name);
const statusLine=s=>joined([s.brand,s.size&&'Size '+s.size])||esc(s.category);
const summaryText=s=>s.score!=null?s.score+'/100':s.grade?'Grade '+s.grade:'Owner description';
function changeUser(){
 saveDraft();
 me.scan={shots,localPhoto,scanResult,draft};
 [me,peer]=[peer,me];
 ({shots,localPhoto,scanResult,draft}=me.scan||{shots:{},localPhoto:'',scanResult:null,draft:null});
 shotKind='front';chosen=null;origin='browse';filters=blankFilters();clearTaste();releasePortrait();
}
function postListing(){
 const d=draft;
 const existing=custom.find(s=>s.id===d.id||d.source==='sample'&&s.art===1||d.source!=='sample'&&s.image===localPhoto);
 if(isShared(existing)){openTransfer(existing.sharedId);return}
 if((existing&&(existing.owner!==me.name||existing.state!=='Available'))||(d.source==='sample'&&stock[0].state!=='Available')){
  popup('Already in circulation',`<p>This item has already been listed or reserved in this demo. Try another garment.</p>${cta('Close','close')}`);
  return;
 }
 if(!d.title.trim()||!d.description.trim()){popup('Check this draft','<p>Add a title and description.</p>'+cta('Edit','close'));return}
 const s=existing||{id:sequence++};
 d.id=s.id;
 Object.assign(s,{owner:me.name,name:d.title.trim(),size:(d.size||'').trim(),brand:(d.brand||'').trim(),
  category:d.category,style:['Classic','Casual','Workwear'].find(k=>d.tags.toLowerCase().includes(k.toLowerCase()))||'Other',
  price:d.mode==='Sell'?Number(d.asking):0,mode:d.mode,state:'Available',
  condition:d.description,score:d.score,source:d.source,art:d.source==='sample'?1:null,image:d.source==='sample'?'':localPhoto,
  listing:{...d},result:scanResult,photos:d.source==='sample'?{}:{...shots}});
 if(!existing)custom.unshift(s);
 chosen=s;
 render('published');
}
function openListing(s){
 if(!s?.listing||s.owner!==me.name||s.state!=='Available')return;
 draft={...s.listing};shots={...s.photos};localPhoto=s.image;scanResult=s.result;chosen=s;
 render('published');
}
function card(s){
 return `<button class="product" data-action="product" data-id="${s.id}">${productImage(s)}
 <span class="prod-name">${esc(s.name)}</span><span class="dim">${statusLine(s)}</span>
 <strong>${cost(s)}</strong></button>`;
}
function results(){
 const matches=catalog().filter(s=>available(s)&&Object.keys(filters).every(k=>filters[k]==='All'||s[k==='Method'?'mode':k.toLowerCase()]===filters[k]));
 $('#count').textContent=matches.length+' available';
 $('#results').innerHTML=matches.map(card).join('')||`<div class="empty"><h2>No matches</h2><p>Try another size or clear the filters.</p>${action('Clear filters','clear')}</div>`;
}
function browse(){
 return `<section class="catalog campus">
 <div class="bar">${kicker('APU Mini Share · Demo')}${action('Find my style','styling','plain')}</div>
 <h1 tabindex="-1">Discover <span class="marked">clothes.</span></h1>
 ${onSite()&&availableInvites().length?`<section class="shared-list"><h2>Shared with you</h2>${availableInvites().map(s=>`<button class="exchange-row" data-action="transfer" data-id="${esc(s.shared)}">${transferPhoto(s)}<span><b>${esc(s.name)}</b><small>${joined([cost(s),s.size])}</small></span>${icon('arrow')}</button>`).join('')}</section>`:''}
 ${closetLive()&&me.closet.length?`<div class="style-entry"><div><b>AI stylist</b><small>Build a look with your clothes</small></div>${action('Style me','stylist','stylist-go')}</div>`:''}
 ${recommendations()}
 <details class="market-controls"><summary>Filter items</summary><div class="filters">${Object.keys(filters).map(k=>select(k,['All',...new Set(catalog().filter(available).map(s=>s[k==='Method'?'mode':k.toLowerCase()]).filter(Boolean))],filters[k])).join('')}</div></details>
 <div class="summary"><span id="count" aria-live="polite"></span>${action('Clear filters','clear')}</div>
 <div class="grid" id="results"></div>
 <div class="footer">${action('Donate or recycle','recovery')}<small>Demo listings and reference images. No real payment.</small></div></section>`;
}
function detail(){
 const s=chosen,d=s.listing;
 return split(esc(s.name),productImage(s),`<p>${statusLine(s)} · ${summaryText(s)}</p>
 <p class="route">${esc(s.condition)}</p>
 ${d?`<small class="notice">${esc([d.category,d.color,d.material,d.tags].filter(Boolean).join(' · '))}</small>
 ${d.manufactured||d.care||d.years||d.notes||d.wear||seasonLine(d)?`<div class="tag-read">
 ${d.manufactured?agePanel(d.manufactured,d.source==='sample'?'Sample listing':'Listing details'):''}
 ${seasonLine(d)}
 ${d.care?`<small>Care · ${esc(d.care)}</small>`:''}
 ${d.wear?`<small>Visible wear · ${esc(d.wear)}</small>`:''}
 ${d.years||d.notes?`<small>Owner-reported · ${joined([d.years&&'Worn for '+d.years+' yr',d.notes])}</small>`:''}
 </div>`:''}`:''}
 ${s.example?action('Virtual try-on','try','photo-cta try-link'):''}
 <div class="value"><span>${s.mode==='Sell'?'Asking price':'Offer'}</span><strong>${cost(s)}</strong></div>
 <p>${s.example?peer.name:s.owner} keeps the item until you reserve it.</p>
 ${cta('Reserve item','reserve')}
 <small class="notice">${s.example||s.source==='sample'?'Reference image · ':''}Demo reservation. No payment or delivery.</small>`,'Available · Campus pickup',origin);
}
const locations=['APU Library entrance','Cafeteria entrance','Student Union lobby'];
function dates(){
 return Array.from({length:7},(_,i)=>{
  const day=new Date(Date.now()+(i+1)*86400000);
  return day.toLocaleDateString('en-US',{timeZone:'Asia/Tokyo',weekday:'short',month:'short',day:'numeric'});
 });
}
function exchangeRow(s,act){
 return `<button class="exchange-row" data-action="${act}" data-id="${s.id}">${productImage(s)}
 <span><b>${esc(s.name)}</b><small>${s.state} · ${cost(s)}${s.plan?.location?' · '+esc(s.plan.location):''}</small></span>${icon('arrow')}</button>`;
}
function exchanges(){
 const all=catalog(),pending=all.filter(s=>s.plan&&!s.plan.done),history=all.filter(s=>s.plan?.done);
 const mine=custom.filter(s=>!isShared(s)&&s.owner===me.name&&s.state==='Available');
 return `<section class="campus narrow">
 <div class="bar">${kicker('APU · Saved here')}${action('Refresh','refresh-exchanges','plain')}</div>
 <h1 tabindex="-1">My <span class="marked">exchanges.</span></h1>
 ${sharedRows()}
 <h2>Practice reservations</h2>${pending.map(s=>exchangeRow(s,'open-job')).join('')||'<p>No reservations yet.</p>'}
 ${mine.length?'<h2>My listings</h2>'+mine.map(s=>exchangeRow(s,'mine')).join(''):''}
 ${history.length?'<h2>Completed</h2>'+history.map(s=>exchangeRow(s,'open-job')).join(''):''}
 ${cta('Discover clothes','browse')}${action('Invite a friend','invite')}<small>Shared links work across phones. Practice reservations stay on this browser.</small></section>`;
}
function handoff(){
 const s=job,x=s.plan,owner=me.name===s.owner,confirmed=owner?x.sent:x.received;
 const plan=x.location?`<div class="tag-read"><b>${esc(x.location)}</b><small>${esc(x.date)} · ${esc(x.time)} JST</small></div>`:'';
 const other=owner?x.buyer:s.owner;
 const switchRole=action('Switch to '+other+' · '+(owner?'recipient':'owner'),'peer-job');
 const steps=`<div class="handoff-steps">
 <span>${s.owner} · Owner <b>${x.sent?'Handed over':'Pending'}</b></span>
 <span>${x.buyer} · Recipient <b>${x.received?'Received':'Pending'}</b></span></div>`;
 let body;
 if(x.done)body=steps+'<p>Both students confirmed the handoff.</p>'+cta('View exchanges','exchanges')+action('Invite a friend','invite');
 else if(!x.location)body=owner?'<p>Waiting for the recipient to choose a meeting spot and time.</p>'+switchRole:`<p>Choose a place and time for ${s.owner} to review.</p><form id="plan" class="fields"><div class="wide">${select('Location',locations)}</div>
 ${select('Date',dates())}${select('Time',['10:30','12:15','14:30','16:00','17:45'])}
 <button class="cta wide">Propose handoff</button></form>`;
 else if(!x.agreed)body=owner?`<p>${x.buyer} proposed this meeting. Does it work for you?</p>${cta('Accept time & place','agree')}${action('Ask for a new time','revise')}`:`<p>Waiting for ${s.owner} to agree on the time and place.</p>${cta('Switch to '+s.owner+' · Owner','peer-job')}${action('Change plan','revise')}`;
 else body=steps+(confirmed?`<p>Waiting for ${other} to confirm.</p>${cta('Switch to '+other,'peer-job')}`:`<p>Confirm once you’ve met on campus.</p>${cta(owner?'I handed it over':'I received it','check-handoff')}${switchRole}`);
 return split(x.done?'Handoff <span class="marked">complete.</span>':'Campus <span class="marked">handoff.</span>',productImage(s),`
 <h2>${esc(s.name)} · ${cost(s)}</h2>
 <p class="dim">${s.owner} → ${x.buyer}</p>${plan}${body}
 ${!x.sent&&!x.received?action('Cancel reservation','cancel-job'):''}
 <small class="notice">Demo as ${me.name} · No payment, message or room booking.</small>`,s.state+' · '+me.name+' ('+(owner?'owner':'recipient')+')','exchanges');
}
function marketAction(a,b){
 if(['browse','exchanges','profile','wardrobe','home','start','intro'].includes(a)){
  saveDraft();render(['home','start'].includes(a)?'intro':a);return true
 }
 if(a==='switch'||a==='as-buyer'||a==='peer-job'){
  changeUser();practiceWardrobe=a==='as-buyer';render(a==='peer-job'?'handoff':a==='as-buyer'?'wardrobe':'profile');return true;
 }
 if(a==='refresh-exchanges'){updateInbox();return true}
 if(a==='clear'){filters=blankFilters();render('browse');return true}
 if(['product','mine','open-job'].includes(a)){
  const s=catalog().find(t=>t.id===+b.dataset.id);
  if(a==='product'&&s&&available(s)){origin='browse';chosen=s;render('detail')}
  if(a==='mine')openListing(s);
  if(a==='open-job'&&s?.plan){job=s;render('handoff')}
  return true;
 }
 if(a==='reserve'&&page==='detail'&&available(chosen)){
  job=chosen;if(job.example)job.owner=peer.name;job.state='Reserved';job.plan={buyer:me.name,location:'',agreed:false,sent:false,received:false,done:false};
  filters=blankFilters();garments={};render('handoff');return true;
 }
 if(page!=='handoff'||!job?.plan||job.plan.done)return false;
 const x=job.plan,owner=me.name===job.owner;
 if(a==='agree'&&owner&&x.location)x.agreed=true;
 else if(a==='revise'&&!x.agreed)x.location='';
 else if(a==='check-handoff'&&x.agreed){
  if(owner)x.sent=true;else x.received=true;
  if(x.sent&&x.received){
   x.done=true;
   job.state=job.mode==='Sell'?'Sold':job.mode==='Swap'?'Exchanged':'Given away';
  }
 }else if(a==='cancel-job'&&!x.sent&&!x.received){
  popup('Cancel reservation?',`<p>This will make the item available again.</p>${cta('Release item','release')}${action('Keep reservation','close')}`);return true;
 }else if(a==='release'&&modal.open&&!x.sent&&!x.received){
  modal.close();job.state='Available';job.plan=null;job=null;render('exchanges');return true;
 }else return false;
 render('handoff');return true;
}
app.addEventListener('submit',e=>{
 if(e.target.id!=='plan'||page!=='handoff'||job.plan.buyer!==me.name)return;
 e.preventDefault();
 const f=new FormData(e.target);
 Object.assign(job.plan,{location:f.get('Location'),date:f.get('Date'),time:f.get('Time')});render('handoff');
});
// The sample is pre-labelled. For personal outfits, preview each crop before sending it.
const outfitPieces=[
 {key:'demo-shirt',name:'White T-shirt',kind:'Top',color:'White',style:'Casual'},
 {key:'demo-pants',name:'Cream trousers',kind:'Bottom',color:'Cream',style:'Classic'},
 {key:'demo-jacket',name:'Canvas jacket',kind:'Layer',color:'Rust',style:'Workwear'}
];
// The outfit photo stays in memory until the user asks for detection.
const garmentKinds=['Top','Bottom','Layer','Dress','Shoes','Accessory'];
let foundPieces=null,manualOutfit=false;
const closetLive=()=>onSite()&&canAnalyze;
const garmentThumb=g=>g.image?`<img src="${esc(g.image)}" alt="${esc(g.name)}">`:icon('hanger');
function wardrobe(){
 const list=me.closet;
 const samples=outfitPieces.map((s,i)=>{
  const has=list.some(g=>g.key===s.key||g.name.toLowerCase()===s.name.toLowerCase());
  return `<label class="check garment-choice"><input type="checkbox" value="${i}" name="piece" ${has?'checked disabled':''}><span>${esc(s.name)}<small>${has?'Already in wardrobe':s.kind+' · '+s.style}</small></span></label>`;
 }).join('');
 const sampleForm=`<form id="ownership">
 <p>Choose pieces to add from this sample outfit.</p>
 ${samples}
 ${list.filter(s=>s.key.startsWith('demo-')).length===3?'':'<button class="cta">Add to wardrobe</button>'}
 <small id="ownership-note" role="status"></small></form>`;
 const add=cta(icon('camera')+'Take outfit photo','wardrobe-camera')+action('Choose an outfit photo','wardrobe-upload');
 const saved=list.map((s,i)=>`<article class="own-tile"><div class="own-art">${garmentThumb(s)}
 ${action(icon('close'),'unown','drop-owned','data-i="'+i+'" aria-label="Remove '+esc(s.name)+'"')}</div><b>${esc(s.name)}</b>
 <small>${esc([s.kind,s.style].filter(Boolean).join(' · '))}</small>
 ${s.image?action('Scan & list','list-owned','tile-list','data-i="'+i+'"'):'<small>Sample</small>'}</article>`).join('');
 if(!list.length)return split('My <span class="marked">wardrobe.</span>',look(4,'Example of a full outfit photo'),`
 ${onSite()?`<div class="import-empty"><h2>One photo, many pieces.</h2>
 <p>${closetLive()?'ReWear finds the pieces in your outfit so you can add them all at once.':'Pick a photo, then choose a piece to add.'}</p>
 ${add}<small>Private to this browser until you share a listing.</small></div>
 <details class="demo-set" ${practiceWardrobe?'open':''}><summary>Try a sample outfit · Demo</summary>${sampleForm}</details>`:sampleForm+action('Choose an outfit photo','wardrobe-upload')}
 <small id="error" role="alert"></small>`,'My clothes','intro');
 return `<section class="campus narrow w-page">
 <div class="bar">${back('intro')}${kicker(list.length+' saved')}</div>
 <h1 tabindex="-1">My <span class="marked">wardrobe.</span></h1>
 ${closetLive()?`<div class="style-entry"><div><b>AI stylist</b><small>${esc(me.occasion)} · ${esc(me.style==='Any'?'Any style':me.style)} · ${yen(me.budget)}</small></div>${action('Style me','stylist','stylist-go')}</div>`:`<div class="tag-read"><b>For ${me.occasion.toLowerCase()}</b><small>${esc(outfitAdvice())}</small></div>`}
 <div class="closet-grid">${saved}</div>
 <div class="ward-actions">${cta('Discover matches','browse')}${onSite()?action('Take outfit photo','wardrobe-camera'):''}${action('Choose an outfit photo','wardrobe-upload')}${action('Edit preferences','profile')}</div>
 <small id="error" role="alert"></small>
 <details class="demo-set"><summary>Review sample outfit</summary>${sampleForm}</details></section>`;
}
let practiceWardrobe=false;
function outfit(){
 if(manualOutfit||!onSite())return singleOutfit();
 const photo=crops[2].image;
 const boxLabels=(foundPieces||[]).map((s,i)=>{
  const [y,x,bt,r]=s.box;
  return `<span class="piece-box" style="top:${y/10}%;left:${x/10}%;width:${(r-x)/10}%;height:${(bt-y)/10}%"><b>${i+1}</b></span>`;
 }).join('');
 const preview=`<div class="outfit-board"><img alt="Your outfit" src="${photo}">${boxLabels}</div>`;
 const bar=`<div class="bar">${back('wardrobe')}${kicker('Wardrobe · '+(foundPieces?'Review':'Import'))}</div>`;
 if(!foundPieces)return `<section class="campus narrow w-page">${bar}
 <h1 tabindex="-1">Your <span class="marked">outfit.</span></h1>
 ${preview}
 <div class="outfit-caption">${closetLive()?`<p>Find each piece in one photo.</p><small>Analyze sends this photo for AI processing. Keep faces and personal details out of frame.</small>
 ${cta('Analyze outfit','find-pieces')}`:'<small>Live identification is unavailable. Add a piece manually.</small>'}
 <small role="alert" id="error"></small>${action('Retake photo','wardrobe-camera')}${action('Add one piece manually','one-piece')}${action('Photo privacy','privacy','privacy-link')}</div></section>`;
 const rows=foundPieces.map((s,i)=>{
  const exact=me.closet.some(g=>g.image===s.image);
  const similar=me.closet.find(g=>similarPiece(s,g));
  return `<div class="found-row">
  <label><input type="checkbox" name="found" value="${i}" ${exact?'disabled':similar?'':'checked'}>${garmentThumb(s)}
  <span><b data-piece-name>${i+1}. ${esc(s.name)}</b><small data-piece-summary>${esc([s.kind,s.color,s.style].filter(Boolean).join(' · '))}</small>
  ${exact?'<small class="dup">Already saved</small>':similar?`<small class="dup">Similar to ${esc(similar.name)}. Check first.</small>`:''}</span></label>
  ${exact?'':action('Edit','edit-piece','plain','data-i="'+i+'"')}</div>`;
 }).join('');
 return `<section class="campus narrow w-page">${bar}
 <div class="found-top"><div><h1 tabindex="-1">${foundPieces.length} <span class="marked">${foundPieces.length===1?'piece':'pieces'}.</span></h1>
 <p>Review the pieces you want to add.</p></div>${preview}</div>
 <form id="confirm-pieces">${rows}<small id="error" role="alert"></small>
 ${foundPieces.every(s=>me.closet.some(g=>g.image===s.image))?cta('View wardrobe','wardrobe'):'<button class="cta">Add to wardrobe</button>'}</form>
 ${action('Add one piece manually','one-piece')}</section>`;
}
function similarPiece(a,b){
 const norm=v=>(v||'').toLowerCase().trim();
 return norm(a.name)===norm(b.name)||(a.kind===b.kind&&norm(a.color)&&norm(a.color)===norm(b.color));
}
function editDetected(i){
 const s=foundPieces[i];
 popup('Review piece',`<form id="piece-fields" data-i="${i}" class="fields">
 <div class="wide">${inputField('Garment name','name',s.name,'required maxlength="65"')}</div>
 ${select('Type',garmentKinds,s.kind)}${inputField('Color','color',s.color,'maxlength="38"')}
 <div class="wide">${inputField('Style','style',s.style,'maxlength="38"')}</div>
 <button class="cta wide">Save changes</button></form>`);
}
modal.addEventListener('submit',e=>{
 if(e.target.id!=='piece-fields')return;
 e.preventDefault();const i=+e.target.dataset.i,f=new FormData(e.target),g=foundPieces[i];
 if(!String(f.get('name')).trim())return;
 Object.assign(g,{name:f.get('name').trim(),kind:f.get('Type'),color:f.get('color').trim(),style:f.get('style').trim()});
 const row=document.querySelectorAll('.found-row')[i];
 row.querySelector('[data-piece-name]').textContent=(i+1)+'. '+g.name;
 row.querySelector('[data-piece-summary]').textContent=[g.kind,g.color,g.style].filter(Boolean).join(' · ');
 modal.close();
});
app.addEventListener('submit',e=>{
 if(e.target.id!=='confirm-pieces')return;
 e.preventDefault();
 const items=new FormData(e.target).getAll('found').map(i=>foundPieces[+i]);
 if(!items.length){$('#error').textContent='Select at least one piece to add.';return}
 for(const s of items){
  if(me.closet.some(g=>g.image===s.image))continue;
  const {box,...fields}=s;
  me.closet.push({...fields,key:'owned-'+sequence++});
 }
 render('wardrobe');
});
function extractPiece(img,s){
 const [top,left,bottom,right]=s.box;
 const w=img.naturalWidth,h=img.naturalHeight;
 const x=Math.floor(w*Math.max(0,left-6)/1000),y=Math.floor(h*Math.max(0,top-6)/1000);
 const canvas=document.createElement('canvas');
 canvas.width=Math.ceil(w*Math.min(1000,right+6)/1000)-x;
 canvas.height=Math.ceil(h*Math.min(1000,bottom+6)/1000)-y;
 canvas.getContext('2d').drawImage(img,-x,-y);
 return {...s,name:cap(s.name),image:canvas.toDataURL('image/jpeg',.9)};
}
async function closetRequest(route,payload,controller){
 const res=await fetch(scanBase+'/api/'+route,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data)throw Error(data?.error||'Could not reach the service. Please retry.');
 return data;
}
async function findPieces(b){
 if(activeScan||!closetLive()||page!=='outfit')return;
 const controller=new AbortController();activeScan=controller;
 const timer=setTimeout(()=>controller.abort(),52000);
 b.disabled=true;b.textContent='Finding pieces…';$('#error').textContent='';
 try{
  const img=new Image();img.src=crops[2].image;await img.decode();
  if(activeScan!==controller)return;
  const data=await closetRequest('wardrobe',{images:[{kind:'front',data:crops[2].image}]},controller);
  if(activeScan!==controller)return;
  if(!data.items?.length)throw Error('No garments found. Try a clearer photo.');
  foundPieces=data.items.map(s=>extractPiece(img,s));
  render('outfit');
 }catch(e){
  if(activeScan===controller){b.disabled=false;b.textContent='Analyze outfit';$('#error').textContent=controller.signal.aborted?'Timed out. Try again.':e.message}
 }finally{clearTimeout(timer);if(activeScan===controller)activeScan=null}
}
function listOwned(i,replace=false){
 const s=me.closet[i];if(!s?.image)return;
 if(!replace&&!draft?.id&&(draft||shots.front)){
  popup('Start another listing?',`<p>This will replace your unfinished draft.</p>${cta('Start new listing','replace-scan','data-i="'+i+'"')}${action('Keep draft','close')}`);return;
 }
 if(modal.open)modal.close();
 shots={front:s.image};shotKind='front';draft=null;scanResult=null;localPhoto=s.image;render('photos');
}

// Style requests contain garment descriptions and preferences, never photos or invitation keys.
let stylingPlan=null,focusListing='';
const compatiblePick=g=>(g.mode!=='Sell'||g.price<=me.budget)&&(me.size==='Any'||me.size.toUpperCase()===(g.size||'').trim().toUpperCase());
function availableInvites(){
 return Object.values(links).filter(t=>t.role==='visitor'&&t.status==='Available'&&t.expires>Date.now()&&t.item)
 .map(t=>({...t.item,shared:t.id,art:t.item.sample?1:null}));
}
function stylist(){
 const shared=availableInvites();
 const selected=shared.find(s=>s.shared===focusListing);
 const note=`<div class="bar">${back('wardrobe')}${kicker('Personal stylist')}</div>`;
 if(!stylingPlan)return `<section class="campus narrow w-page">${note}
 <h1 tabindex="-1">Style <span class="marked">me.</span></h1>
 <div class="my-rack">${me.closet.slice(-4).map(g=>`<div>${garmentThumb(g)}</div>`).join('')}</div>
 <form id="style-setup">
 <div class="fields">${select('Occasion',['Class','Weekend','Interview'],me.occasion)}${select('Style',['Any','Classic','Casual','Workwear'],me.style)}
 <label class="wide">Complete my look with
 <select name="source">${shared.map(s=>`<option value="${esc(s.shared)}" ${s.shared===selected?.shared?'selected':''}>Shared · ${esc(s.name)}</option>`).join('')}
 <option value="sample">Sample listings · Demo</option><option value="mine">Just my wardrobe</option></select></label></div>
 <div class="stylist-pref">${esc(me.size==='Any'?'Any size':'Size '+me.size)} · Up to ${yen(me.budget)} ${action('Edit','profile')}</div>
 <small>AI uses item details and preferences. Photos stay here.</small>
 <button class="cta">Suggest outfits</button><small id="error" role="alert"></small></form></section>`;
 return `<section class="campus narrow w-page">${note}<h1 tabindex="-1">For <span class="marked">${esc(me.occasion.toLowerCase())}.</span></h1>
 ${stylingPlan.map((outfit,i)=>`<article class="fit-card">
 <div class="fit-title">${kicker('AI look 0'+(i+1))}<h2>${esc(outfit.title)}</h2></div>
 <div class="fit-items">${outfit.owned.map(g=>`<div>${garmentThumb(g)}<small>Yours</small><b>${esc(g.name)}</b></div>`).join('')}
 ${outfit.item?`<div class="fit-extra">${productImage(outfit.item)}<small>${outfit.item.shared?'Shared':'Demo'} · ${cost(outfit.item)}</small><b>${esc(outfit.item.name)}</b></div>`:''}</div>
 <p>${esc(outfit.reason)}</p><div class="fit-tip">${esc(outfit.tip)}</div>
 ${outfit.item?cta(outfit.item.shared?'View shared item':'View demo item',outfit.item.shared?'transfer':'product','data-id="'+esc(outfit.item.shared||outfit.item.id)+'"'):''}
 </article>`).join('')}${action('Change occasion','stylist')}${action('My wardrobe','wardrobe')}</section>`;
}
app.addEventListener('submit',async e=>{
 if(e.target.id!=='style-setup')return;
 e.preventDefault();if(activeScan||!closetLive())return;
 const form=e.target,params=new FormData(form),source=params.get('source');
 Object.assign(me,{occasion:params.get('Occasion'),style:params.get('Style')});
 persist();
 const b=form.querySelector('.cta');
 $('#error').textContent='';
 const controller=new AbortController();activeScan=controller;
 const timer=setTimeout(()=>controller.abort(),52000);
 for(const f of form.elements)f.disabled=true;
 b.textContent='Styling your pieces…';
 try{
  let listings=[];
  if(source==='sample'){
   listings=catalog().filter(g=>available(g)&&compatiblePick(g)&&(me.style==='Any'||me.style===g.style)).slice(0,12);
  }else if(source!=='mine'){
   const next=await postTransfer(source,'read',{hasPhoto:!!links[source]?.item?.image});
   if(controller!==activeScan)return;
   rememberTransfer(next);
   const shared=availableInvites().find(t=>t.shared===source);
   if(!shared)throw Error('This piece is no longer available. Choose another option.');
   if(!compatiblePick(shared))throw Error('This piece does not match your saved size or budget. Edit your preferences or choose another source.');
   listings=[shared];
  }
  const owned=me.closet.slice(-24);
  const info=s=>({name:s.name,kind:s.kind||s.category||'',color:s.color||s.listing?.color||'',style:s.style||'',shared:!!s.shared});
  const data=await closetRequest('stylist',{owned:owned.map(info),listings:listings.map(info),style:me.style,occasion:me.occasion},controller);
  if(controller!==activeScan)return;
  if(!data.looks?.length)throw Error('No outfits found. Try another occasion.');
  stylingPlan=data.looks.map(o=>({...o,owned:o.owned.map(i=>owned[i]),item:o.listing==null?null:listings[o.listing]})).sort((a,b)=>Number(!!b.item)-Number(!!a.item));
  render('stylist');
 }catch(e){
  if(controller===activeScan){
   $('#error').textContent=controller.signal.aborted?'Timed out. Try again.':e.message;
   for(const f of form.elements)f.disabled=false;
   b.textContent='Suggest outfits';
  }
 }finally{clearTimeout(timer);if(activeScan===controller)activeScan=null}
});
function newClosetAction(a,b){
 if(a==='find-pieces'){findPieces(b);return true}
 if(a==='one-piece'){stopAnalysis();manualOutfit=true;render('outfit');return true}
 if(a==='edit-piece'){editDetected(+b.dataset.i);return true}
 if(a==='list-owned'||a==='replace-scan'){listOwned(+b.dataset.i,a==='replace-scan');return true}
 if(a==='stylist'){
  focusListing=b.dataset.id||'';stylingPlan=null;
  render(me.closet.length&&closetLive()?'stylist':'wardrobe');return true
 }
 return false;
}

function outfitAdvice(){
 const pick=k=>me.closet.filter(g=>g.kind===k).sort((a,b)=>Number(b.style===me.style)-Number(a.style===me.style))[0]?.name;
 const top=pick('Top'),bottom=pick('Bottom'),layer=pick('Layer');
 const pair=[top,bottom].filter(Boolean).join(' and ');
 const tip={Class:'Add sneakers for the walk between classes.',Interview:'Tuck in the top and add a structured jacket.',Weekend:'Roll up the cuffs for a relaxed fit.'}[me.occasion];
 return (pair?'Start with your '+pair+'. ':'')+(layer?'Layer your '+layer+' over a plain tee. ':'')+tip;
}
function recommendations(){
 if(!me.closet.length)return `<div class="wardrobe-prompt">${action(icon('hanger')+' Match my wardrobe','wardrobe','plain')}<small>Add clothes to your wardrobe for styling ideas.</small></div>`;
 const targets=catalog().filter(s=>available(s)&&(!s.price||s.mode!=='Sell'||s.price<=me.budget)&&(me.size==='Any'||me.size.toLowerCase()===s.size.toLowerCase())&&(me.style==='Any'||me.style===s.style));
 const isBottom=s=>['Jeans','Skirt','Bottoms'].includes(s.category);
 const isLayer=s=>s.art===1||s.art===4||['Jacket','Sweater','Outerwear'].includes(s.category);
 const ranked=targets.map(s=>{
  const pair=me.closet.filter(g=>g.name.toLowerCase()!==s.name.toLowerCase()&&(isBottom(s)?g.kind!=='Bottom':g.kind==='Bottom'||(isLayer(s)?g.kind==='Top':g.kind==='Layer')));
  return {s,pair,rank:pair.length*3+Number(!s.example)+Number(s.style===(me.occasion==='Weekend'?'Casual':'Classic'))};
 }).filter(x=>x.pair.length).sort((a,b)=>b.rank-a.rank);
 const first=ranked[0];
 if(!first)return `<div class="wardrobe-prompt"><b>No available matches within your preferences.</b>${action('Change preferences','profile')}</div>`;
 const {s,pair}=first;
 const top=pair.find(g=>g.kind==='Top'),bottom=pair.find(g=>g.kind==='Bottom');
 const text=(top&&bottom?[top,bottom]:pair.slice(0,1)).map(g=>g.name).join(' and ');
 return `<aside class="match">
 <button data-action="product" data-id="${s.id}">${productImage(s)}
 <span>${kicker('For '+me.occasion.toLowerCase())}<strong>${esc(s.name)}</strong>
 <b>${cost(s)} · Size ${esc(s.size||'unknown')} · ${esc(s.style)}</b>
 <span>${isLayer(s)&&top?'Layer over your '+esc(top.name)+(bottom?' with your '+esc(bottom.name):''):'Pair with your '+esc(text)}.</span>
 <span class="try-hint">View item →</span></span></button>
 <div><small>${yen(me.budget)} budget · ${esc(me.size==='Any'?'Any size':'Size '+me.size)}</small>${action('Preferences','profile')}</div></aside>`;
}
function profile(){
 return `<section class="campus narrow">
 <div class="bar">${kicker('APU · Demo profile')}${action('Try as '+peer.name,'switch','plain')}</div>
 <h1 tabindex="-1">${me.name}’s <span class="marked">profile.</span></h1>
 <form id="preferences" class="fields">
 ${select('Size',['Any','XS','S','M','L','XL','XXL'],me.size)}
 ${inputField('Budget (¥)','budget',me.budget,'type="number" min="0" max="9999999" required')}
 ${select('Style',['Any','Classic','Casual','Workwear'],me.style)}
 ${select('Occasion',['Class','Weekend','Interview'],me.occasion)}
 <button class="cta wide">Save & discover</button></form>
 <div class="profile-actions">${action('Wardrobe ('+me.closet.length+')','wardrobe')}${action('My exchanges','exchanges')}${action('Invite a friend','invite')}${action('Reset demo','restart')}</div>
 <small>Your wardrobe is saved here. Suggest outfits sends clothing details and style preferences for processing. Switching practice profiles does not change who owns a shared link.</small></section>`;
}
app.addEventListener('submit',e=>{
 if(e.target.id==='preferences'){
  const f=new FormData(e.target);
  Object.assign(me,{size:f.get('Size'),style:f.get('Style'),budget:Number(f.get('budget')),occasion:f.get('Occasion')});
  filters=blankFilters();render('browse');
 }
 if(e.target.id==='ownership'){
  const picked=new FormData(e.target).getAll('piece').map(i=>outfitPieces[+i]).filter(s=>s&&!me.closet.some(g=>g.key===s.key));
  if(!picked.length){$('#ownership-note').textContent='Select at least one piece to add.';return}
  me.closet.push(...picked);practiceWardrobe=false;render('wardrobe');
 }
});
function closetAction(a,b){
 if(newClosetAction(a,b))return true;
 if(a==='crop'&&page==='outfit'){stopAnalysis();cropIndex=+b.dataset.i;render('outfit');return true}
 if(a==='identify'){identifyCrop();return true}
 if(a==='unown'){me.closet.splice(+b.dataset.i,1);render('wardrobe');return true}
 if(a==='wardrobe-camera'&&(page==='wardrobe'||page==='outfit')){stopAnalysis();openCamera('environment');return true}
 if(a==='wardrobe-upload'){choosePhoto();return true}
 return false;
}
// The saved scan came from a demonstration garment and a generated test label.
const frontOnlyScan={"brand": null, "material": null, "manufactured": null, "size": null, "retake": null, "title": "Navy V-Neck Button Cardigan", "color": "Navy blue", "description": "A classic navy blue knit cardigan sweater featuring a V-neckline and front button closures.", "reasons": ["Uniform knit fabric texture", "All buttons present and intact", "Clean cuffs and hemline"], "tags": ["cardigan", "knitwear", "casual"], "category": "Sweater", "score": 92, "priceLow": 1900, "priceHigh": 2900};
const sampleScan={"brand": "Harbor", "material": "100% cotton", "manufactured": "2023-09", "size": "M", "retake": null, "title": "Harbor Navy Cardigan Sweater", "color": "Navy blue", "description": "A cozy navy blue button-up cardigan with a V-neckline, long sleeves, and a soft knit texture.", "reasons": ["Clean knit fabric with no visible stains or tears", "Secure buttons attached along the front placket", "Intact ribbed cuffs and hemline"], "tags": ["cardigan", "knit", "casual"], "category": "Sweater", "score": 95, "priceLow": 2000, "priceHigh": 3000};
const yen=n=>'¥'+Number(n).toLocaleString('en-US');
const range=r=>r.priceLow>0&&r.priceHigh>=r.priceLow?yen(r.priceLow)+' – '+yen(r.priceHigh):'Unavailable';
const inputField=(label,key,value,attrs='')=>`<label>${label}<input name="${key}" value="${esc(value??'')}" ${attrs}></label>`;
let scanResult=null,draft=null;
const joined=items=>items.filter(Boolean).map(esc).join(' · ');
const scanImage=()=>scanResult.source==='sample'?photo(1,'Sample navy cardigan'):ownPhoto();
const scanLabel=()=>scanResult.source==='manual'?'Manual entry':'AI scan · Your photo';
function scanProof(){
 const count=Object.keys(scanResult.views||{}).length;
 return action('AI scan · Your photo'+(count>1?'s ('+count+')':''),'view-proof','scan-source','aria-haspopup="dialog"');
}
const estimateMidpoint=r=>r.priceLow>0&&r.priceHigh>=r.priceLow?Math.round((r.priceLow+r.priceHigh)/2):'';
// The API verifies a public product page by ID. A similar-looking item always needs confirmation.
const officialStores={GU:'www.gu-global.com',UNIQLO:'www.uniqlo.com','H&M':'www2.hm.com',ZARA:'www.zara.com',GAP:'www.gap.co.jp',MUJI:'www.muji.com'};
const codePatterns={GU:/^\d{6}$/,UNIQLO:/^\d{6}$/,'H&M':/^\d{10}$/,ZARA:/^\d{4}\/\d{3}\/\d{3}$/,GAP:/^\d{6}(?:\d{3})?$/,MUJI:/^(?:\d{8}|\d{13})$/};
const storeExamples={GU:'6 digits',UNIQLO:'6 digits','H&M':'10 digits',ZARA:'1234/567/890',GAP:'6 or 9 digits',MUJI:'8 or 13 digits'};
function retailer(v){
 const name=String(v||'').replaceAll(' ','').toUpperCase();
 return ({'ジーユー':'GU','ユニクロ':'UNIQLO','無印良品':'MUJI','ザラ':'ZARA','ギャップ':'GAP','エイチアンドエム':'H&M','HENNES&MAURITZ':'H&M'})[name]||name;
}
function productCode(store,id){
 const n=String(id||'').replaceAll('/','');
 return store==='GAP'?n.slice(0,6):store==='MUJI'?n.slice(-8):store==='ZARA'?n.slice(0,7):n;
}
function sameProduct(store,left,right){
 if(!left||!right)return false;
 if(left.length===right.length)return left===right;
 return productCode(store,left)===productCode(store,right);
}
function officialQuery(raw,brand){
 const value=raw.trim().normalize('NFKC');
 if(Object.hasOwn(officialStores,brand)){
  let number=value.replace(/\s+/g,'');
  if(brand==='ZARA'&&/^\d{10}$/.test(number))number=number.slice(0,4)+'/'+number.slice(4,7)+'/'+number.slice(7);
  if(codePatterns[brand].test(number))return {brand,number};
 }
 try{
  const link=new URL(value);
  const store=Object.keys(officialStores).find(k=>officialStores[k]===link.hostname);
  if(link.protocol!=='https:'||link.port||link.username||link.password||!store)return null;
  const path=link.pathname;
  if(store==='GU'||store==='UNIQLO'){
   const m=/^\/jp\/ja\/products\/E([0-9]{6})-000\/([0-9]{2})\/?$/.exec(path);
   return m?{brand:store,number:m[1],variant:m[2]}:null;
  }
  const pattern={'H&M':/^\/ja_jp\/productpage\.(\d{10})\.html$/,MUJI:/^\/jp\/ja\/store\/cmdty\/detail\/(\d{13})$/,GAP:/^\/gap\/[^/]+\/(\d{6}(?:\d{3})?)\.html$/,ZARA:/^\/jp\/ja\/[^/]+-p0(\d{7})\.html$/}[store];
  const m=pattern.exec(path);
  if(!m||path.length>1100)return null;
  return {brand:store,number:m[1],path};
 }catch{}
 return null;
}
function safeProduct(p){
 if(!p||typeof p.url!=='string'||typeof p.id!=='string'||!p.storeTitle)return null;
 const q=officialQuery(p.url);
 if(!q||q.brand!==p.brand||!sameProduct(p.brand,p.id,q.number))return null;
 return {...p,retail:Number.isInteger(p.retail)&&p.retail>0?p.retail:null};
}
modal.addEventListener('change',e=>{
 if(e.target.form?.id==='item-search'&&e.target.name==='Store'){
  e.target.form.elements.code.placeholder=storeExamples[e.target.value]+' or product link';
 }
});

const usedProduct=d=>d.productId&&d.productId===d.product?.id?d.product:null;
function compatibleProduct(d,p){
 if(!p)return false;
 if(d.brand&&retailer(d.brand)!==p.brand)return false;
 if(d.itemNumber&&!sameProduct(p.brand,d.itemNumber,p.id))return false;
 const fiberWords=value=>String(value||'').toLowerCase().replace(/spandex|polyurethane/g,'elastane').match(/\b(cotton|acrylic|nylon|wool|polyester|elastane|linen|silk|cashmere)\b/g)||[];
 const fromTag=fiberWords(d.material),fromShop=fiberWords(p.material);
 if(fromTag.length&&fromShop.length&&fromTag.some(word=>!fromShop.includes(word)))return false;
 if(p.material&&d.material){
  const parts=s=>(s.match(/\d+\s*%/g)||[]).map(n=>parseInt(n,10));
  const printed=parts(d.material),official=parts(p.material);
  if(printed.length&&official.length&&printed.some(n=>!official.includes(n)))return false;
 }
 return true;
}
function findProduct(d){
 if(d.source!=='ai'||d.retake||d.dismissed||!compatibleProduct(d,d.product))return;
 const p=d.product,number=sameProduct(p.brand,d.itemNumber,p.id);
 const raw=[scanResult.visualFeatures,scanResult.title,scanResult.description].join(' ').toLowerCase().replaceAll('-',' ');
 const kind=String(p.category||'').toLowerCase().replaceAll('-',' ').replace(/s$/,'');
 const exact=!!(kind&&raw.includes(kind)&&number&&retailer(d.brand)===p.brand&&!d.manualLookup&&!d.overrides.includes('itemNumber')&&!d.overrides.includes('brand'));
 return {p,number,exact};
}
function attachProduct(d,p,why){
 d.productId=p.id;d.productWhy=why;d.beforeProduct={};
 for(const field of ['brand','material','care','itemNumber']){
  const value=field==='itemNumber'?p.id:p[field];
  if(d.overrides.includes(field)||d[field]||!value)continue;
  d.beforeProduct[field]=d[field]||'';
  d[field]=value;
 }
 updateOffer(d);
}
function detachProduct(d){
 for(const [key,value] of Object.entries(d.beforeProduct||{})){
  if(!d.overrides.includes(key))d[key]=value;
 }
 delete d.beforeProduct;delete d.productId;delete d.productWhy;
 updateOffer(d);
}
function productCard(d){
 if(d.source!=='ai')return '';
 const linked=usedProduct(d);
 const candidate=linked?null:findProduct(d);
 const p=linked||candidate?.p;
 const find=action('Find store item','find-item','revise','aria-haspopup="dialog"');
 if(!p)return hosted?`<div class="store-lookup">${find}<small>6 stores in Japan · link or item no.</small></div>`:'';
 const why=linked?d.productWhy:d.manualLookup?'Check store item':candidate.number?'Check this item number':'Possible visual match';
 const link=`<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.brand)} Japan ↗</a>`;
 return `<section class="product-card" aria-label="Product reference">
 <div class="line"><b>${why}</b>${link}</div>
 <strong lang="ja">${esc(p.storeTitle)}</strong>
 <p>Item ${esc(p.id)} · ${p.retail?'Retail '+yen(p.retail):'Price unavailable'}${!linked&&p.material?`<br>${joined([p.material,p.care])}`:''}</p>
 <div class="product-actions">${linked?action('Remove match','discard-product','revise'):action('This is my item','use-product','use-ref')+action('Dismiss','discard-product','revise')}</div>
 </section>`;
}
function findItemForm(){
 const d=draft;
 const brand=Object.hasOwn(officialStores,retailer(d.brand))?retailer(d.brand):'GU';
 popup('Find store item',`<form id="item-search">
 <p>Paste a Japanese product link or choose a store and enter the item number on your label.</p>
 <div class="fields">
 <div class="wide">${select('Store',Object.keys(officialStores),brand)}</div>
 <div class="wide">${inputField('Product link or item number','code',d.itemNumber,'required maxlength="1024" autocomplete="off" placeholder="'+storeExamples[brand]+' or product link"')}</div>
 <small class="wide">Search uses the store, item code or product link. No photos are sent. If a code finds no match, try the official product link.</small>
 </div><small role="alert"></small><button class="cta">Find product</button></form>`);
}
modal.addEventListener('submit',async e=>{
 const f=e.target;
 if(f.id!=='item-search')return;
 e.preventDefault();
 const d=draft;
 const q=officialQuery(f.elements.code.value,f.elements.Store.value);
 const message=f.querySelector('[role=alert]'),button=f.querySelector('button.cta');
 if(!q){message.textContent='Use the Japanese product link or the item code for this store.';return}
 const cancel=new AbortController(),timer=setTimeout(()=>cancel.abort(),29000);
 message.textContent='';button.disabled=true;button.textContent='Checking store…';
 try{
  const res=await fetch(scanBase+'/api/item',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q),signal:cancel.signal,cache:'no-store',redirect:'error'});
  const data=await res.json();
  if(!modal.open||!f.isConnected||draft!==d)return;
  const product=safeProduct(data.product);
  if(!res.ok||!product){
   message.textContent=data.error||'No matching store page found.';
   const a=document.createElement('a');
   a.href='https://'+officialStores[q.brand]+(q.path||({'H&M':'/ja_jp/productpage.'+q.number+'.html',ZARA:'/jp/ja/',GAP:'/gap/',MUJI:'/jp/ja/store/',GU:'/jp/ja/',UNIQLO:'/jp/ja/'})[q.brand]);
   a.textContent='Open '+q.brand+' Japan ↗';a.target='_blank';a.rel='noopener noreferrer';
   message.append(a);return
  }
  if(!compatibleProduct(d,product)){message.textContent='The brand, item number or material differs. Check the label details first.';return}
  d.product=product;d.manualLookup=true;d.dismissed=false;
  modal.close();render('draft',false);
  app.querySelector('.product-card')?.scrollIntoView({block:'center'});
 }catch{message.textContent='Could not reach the store. Try again later.'}
 finally{clearTimeout(timer);button.disabled=false;button.textContent='Find product'}
});

// Campus pricing is a rule of thumb. The optional purchase price stays on this device.
const referenceJPY={'Sweater':2600,'T-shirt':1300,Jeans:2500,Jacket:3700,Skirt:1700,Other:1800};
function campusOffer(d,paid=d.paid){
 const rates=d.score>=90?[25,45]:d.score>=75?[20,35]:d.score>=50?[10,25]:[5,15];
 const base=Number(paid)||usedProduct(d)?.retail||referenceJPY[d.category]||referenceJPY.Other;
 const unit=base<1000?1:50;
 const amount=rate=>Math.max(1,Math.round(base*rate/(100*unit))*unit);
 return {priceLow:amount(rates[0]),priceHigh:amount(rates[1]),rates,base,unit};
}
function updateOffer(d){
 if(!Number.isFinite(d.score)||d.source==='manual')return;
 const {priceLow,priceHigh}=campusOffer(d);
 Object.assign(d,{priceLow,priceHigh});
 if(!d.overrides.includes('asking'))d.asking=estimateMidpoint(d);
}
function priceGuide(d,paid=d.paid){
 const offer=campusOffer(d,paid);
 return `<b>${range(offer)}</b><small>${offer.rates.join('–')}% of ${paid?'your purchase price':usedProduct(d)?.retail?'the '+esc(d.product.brand)+' retail price':'a sample '+esc(d.category.toLowerCase())+' price'} (${yen(offer.base)}), rounded. The rate depends on visible wear. No resale data is used.</small>`;
}
modal.addEventListener('input',e=>{
 const f=e.target.form;
 if(f?.id!=='edit-part'||f.dataset.part!=='price')return;
 if(e.target.name==='asking')f.dataset.custom='yes';
 if(e.target.name!=='paid'||!e.target.validity.valid)return;
 const value=e.target.value;
 f.querySelector('.price-guide').innerHTML=priceGuide(draft,value);
 if(f.dataset.custom!=='yes'&&!draft.overrides.includes('asking'))f.elements.asking.value=estimateMidpoint(campusOffer(draft,value));
});
function seasonLine(d){
 const item=/^[0-9/]{6,13}$/.test(d.itemNumber||'')?`<small class="season-code">Item ${esc(d.itemNumber)}</small>`:'';
 if(!/^(UNIQLO|ユニクロ|GU|ジーユー)$/i.test((d.brand||'').replaceAll(' ',''))||d.overrides?.includes('itemNumber')||d.overrides?.includes('brand'))return item;
 const m=/^[0-9]{3}-([0-9]{6}) \(([0-9])([1-4])-[0-9]{2}\)$/.exec(d.styleCode||'');
 if(!m)return item;
 const season=['','Spring','Summer','Fall','Winter'][+m[3]];
 return `<small class="season-code">Item ${m[1]} · ${season}, year ending in ${m[2]}</small>`;
}
function visualScope(d){
 if(d.source!=='ai')return '';
 const {back,fabric,damage}=d.views||{};
 const views=['front',back&&'back',fabric&&'fabric',damage&&'damage'].filter(Boolean);
 const scope=views.length===1?'Front only':views.map(cap).join(' · ');
 const note=back&&fabric?'Time worn is separate.':'90+ requires back and fabric photos.';
 return `<small class="score-scope">${scope} · ${note}</small>`;
}

function setScan(result,source,compare=false){
 const samePhoto=source==='ai'&&draft?.source==='ai'&&!draft.retake&&draft.front===shots.front;
 const previous=(samePhoto||compare)?draft:null;
 if(previous && result.retake){
  return;
 }
 scanResult={...result,source,views:source==='ai'?{...shots}:null};
 const next={...scanResult,front:source==='sample'?'':shots.front,tags:result.tags.join(', '),years:'',mode:'Sell',asking:estimateMidpoint(result),notes:'',overrides:[]};
 // Protect seller corrections when another photo of this garment is added.
 if(previous){
  next.overrides=previous.overrides.slice();
  for(const k of next.overrides)next[k]=previous[k];
  next.mode=previous.mode;
  next.id=previous.id;
 }
 if(source!=='manual' && !next.retake){
  if(previous?.manualLookup&&!next.product&&compatibleProduct(next,previous.product)){next.product=previous.product;next.manualLookup=true}
  const match=findProduct(next);
  if(match?.exact)attachProduct(next,match.p,'Matched by label');
  else if(match&&previous?.productId===match.p.id&&previous.productWhy==='Confirmed by you')attachProduct(next,match.p,'Confirmed by you');
  updateOffer(next);
  if(!next.description)next.description=[next.color,next.category,next.reasons[0]].filter(Boolean).join(' · ');
  if(!next.asking)next.mode='Swap';
 }
 draft=next;
 render(result.retake?'report':'draft');
}
function report(){
 return split('Try <span class="marked">again.</span>',scanImage(),`
 <h2>We need a clearer photo</h2><p class="route">${esc(scanResult.retake)}</p>
 ${cta('Review photos','photos')}${action('List manually','write')}`,scanLabel(),'photos');
}
// The label gives a production month. Only the owner reports actual use.
function monthNow(){
 const now=new Date();
 return now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
}
function ageFromLabel(raw){
 const value=String(raw||'').trim();
 if(!/^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$/.test(value)||value>monthNow())return null;
 const [year,month]=value.split('-').map(Number),[y,m]=monthNow().split('-').map(Number);
 const elapsed=(y-year)*12+m-month;
 const years=Math.floor(elapsed/12),months=elapsed%12;
 const stamp=new Date(year,month-1,1).toLocaleDateString('en-US',{month:'short',year:'numeric'});
 const duration=elapsed===0?'0 months':[
  years?years+' year'+(years===1?'':'s'):'',
  months?months+' month'+(months===1?'':'s'):''
 ].filter(Boolean).join(' ');
 return {stamp,duration};
}
function agePanel(raw,source,missingNote){
 const age=ageFromLabel(raw);
 const partial=/^(19|20)[0-9]{2}$/.test(raw||'')&&raw<=monthNow();
 const note=partial?'Made in '+raw+'. Add the month to calculate age.':raw?'Check the production date.':missingNote||'Add a label photo or enter the production month.';
 return `<div class="age-panel">
 <div class="age-caption">Time since manufacture</div>
 ${age?`<strong>${age.duration}</strong>
 <small>Made ${age.stamp} · ${source}</small>
 <small>Time worn is reported separately.</small>`:`<small>${esc(note)}</small>`}
 </div>`;
}
const dateInput=value=>inputField('Production date','manufactured',value,'maxlength="7" placeholder="YYYY-MM" pattern="(19|20)[0-9]{2}(-(0[1-9]|1[0-2]))?"');
document.addEventListener('input',e=>{
 if(e.target.name!=='manufactured')return;
 const field=e.target;
 const box=field.form.querySelector('.date-preview');
 const future=field.value>monthNow()&&field.validity.patternMismatch===false;
 field.setCustomValidity(future?'Choose a production date in the past or this month.':'');
 if(box)box.innerHTML=agePanel(field.value,'Entered by you');
});
function changePart(id,text,aria){
 return action(text,'fix-part','revise','data-part="'+id+'" aria-label="'+aria+'" aria-haspopup="dialog"');
}
function labelSection(d){
 const first=joined([d.brand,d.size&&'Size '+d.size,d.material]);
 const second=joined([d.care]);
 const season=seasonLine(d);
 const noDate=season&&d.styleCode&&!d.overrides.includes('itemNumber')?'A season code gives no production month.':d.views?.label?'No production date found on this label.':'A printed production month is needed to calculate age.';
 const missing=!d.brand||!d.size||!d.material||!ageFromLabel(d.manufactured);
 const canUpdate=d.source==='ai'&&canAnalyze;
 if(canUpdate&&!shots.label&&!d.views?.label&&!first&&!second&&!season&&!d.itemNumber&&!d.manufactured){
  return `<div class="line compact-label"><span>No production date</span>${changePart('label','Edit','Edit label details')}${action(icon('camera')+'Scan label','add-label','mini-cam')}</div>`;
 }
 return `<div class="tag-read detected">
 <div class="line"><div><b>${first||(d.itemNumber?'Item number read':shots.label?'Label not legible':'No label in view')}</b>
 ${season}${second?`<small>${second}</small>`:''}</div>${changePart('label','Edit','Edit label details')}</div>
 ${agePanel(d.manufactured,d.overrides.includes('manufactured')?'Edited by you':d.source==='sample'?'Sample label':'From your label',noDate)}
 ${d.source==='sample'&&!scanResult.manufactured?`<div class="add-tag">${action(icon('camera')+'Add demo label','demo-label','mini-cam')}<small>Replay the second scan.</small></div>`:''}
 ${canUpdate&&missing?`<div class="add-tag">${action(icon('camera')+(shots.label?'Retake label':'Scan label'),'add-label','mini-cam')}<small>${shots.label?'Use a close-up of the print.':'Show the brand and item number.'}</small></div>`:''}
 </div>`;
}
function priceReceipt(d,amount){
 const offer=campusOffer(d);
 const source=d.paid?'Your purchase price':usedProduct(d)?.retail?esc(d.product.brand)+' retail price':'Sample '+esc(d.category)+' price';
 const custom=d.overrides.includes('asking');
 const explanation=offer.unit===50?'We round both prices to the nearest ¥50 and suggest the midpoint.':'We suggest the midpoint of this range.';
 return `<div class="price-note">
  <div class="price-top"><b>${custom?'Your price':'Suggested price'}</b><strong>${amount}</strong>${changePart('price','Edit','Edit asking price')}</div>
  <dl>
   <div><dt>${source}</dt><dd>${yen(offer.base)}</dd></div>
   <div><dt>Condition (${d.score}/100)</dt><dd>× ${offer.rates.join('–')}%</dd></div>
   <div><dt>Estimated range</dt><dd>${range(offer)}</dd></div>
  </dl>
  <p>${custom?'You set your own price. The suggested midpoint is '+yen(estimateMidpoint(offer))+'.':explanation}</p>
  ${!d.paid?changePart('price','Use what you paid','Enter your purchase price'):''}
 </div>`;
}
function reviewDraft(){
 const d=draft,sample=d.source==='sample',sell=d.mode==='Sell';
 const note=d.notes||d.years;
 const price=d.asking?yen(d.asking):'Choose a price';
 const methods=modes.map((m,i)=>action(m,'choose-mode','method','data-option="'+i+'" aria-pressed="'+(m===d.mode)+'"')).join('');
 const benefits=d.reasons.map(t=>`<li>${esc(t)}</li>`).join('');
 const tags=d.tags.split(',').map(t=>t.trim()).filter(Boolean);
 const top=joined([d.color,d.category!=='Other'&&d.category]);
 const text=sample?(scanResult.manufactured?'Recorded sample with a test label. This is not your photo.':'Recorded sample without a label. This is not your photo.'):'Your photo was analyzed. Check the details before listing.';
 return `<div class="bar">${back(d.id?'published':sample?'home':'photos')}${sample?action('Demo · View scan photos','show-scan','scan-source','aria-haspopup="dialog"'):scanProof()}</div>
 <section class="review">
  <figure class="frame">${scanImage()}</figure>
  <header class="review-head"><h1 tabindex="-1">${d.id?'Your':'Ready to'} <span class="marked">${d.id?'listing.':'list.'}</span></h1>
  <h2>${esc(d.title)}</h2><div class="rev-meta">${top}</div></header>
  <div class="review-body">
   <div class="line intro-line"><p>${esc(d.description)}</p>${changePart('copy','Edit','Edit item details')}</div>
   ${tags.length?`<div class="rev-tags">${tags.map(t=>`<span>#${esc(t.replace(/^#+/,''))}</span>`).join('')}</div>`:''}
   ${productCard(d)}
   ${labelSection(d)}
   <div class="condition-block">
    <div class="meter" style="--level:${d.score}%"><div>${d.score}<small>/100</small></div></div>
    <div><b>${sample?'Sample condition':'Visible condition'}</b><ul>${benefits}</ul>${visualScope(d)}</div>
   </div>
   ${d.wear&&!d.reasons.includes(d.wear)?`<p class="visible-wear"><b>Visible wear</b> · ${esc(d.wear)}</p>`:''}
   <div class="owner-line">${note?`<small>${joined([d.years&&'Worn for '+d.years+' yr',d.notes])}</small>`:''}${changePart('note',note?'Edit wear notes':'+ Add wear history (optional)','Edit optional wear history')}</div>
   <div class="offer-types" role="group" aria-label="Listing method">${methods}</div>
   ${sell?priceReceipt(d,price):''}
   ${cta(d.id?'Save changes':'Confirm & list'+(sell&&d.asking?' · '+price:''),'publish-ai')}
   <small class="review-note">${text} Sharing is optional. No payment is taken.</small>
  </div>
 </section>`;
}
function editPart(part){
 const d=draft;
 const fields={
  copy:['Item details',`
   <div class="wide">${inputField('Title','title',d.title,'maxlength="90" required')}</div>
   <label class="wide">Description<textarea name="description" rows="4" maxlength="700" required>${esc(d.description)}</textarea></label>
   ${select('Category',scanCategories,d.category)}${inputField('Color','color',d.color,'maxlength="50"')}
   <div class="wide">${inputField('Tags','tags',d.tags,'maxlength="180"')}</div>`],
  label:['Garment label',`
   ${inputField('Brand','brand',d.brand,'maxlength="70"')}${inputField('Size','size',d.size,'maxlength="30"')}
   <div class="wide">${inputField('Material','material',d.material,'maxlength="350"')}</div>
   ${d.source==='ai'?`<div class="wide">${inputField('Item number · Optional','itemNumber',d.itemNumber,'pattern="[0-9]{6,13}|[0-9]{4}/[0-9]{3}/[0-9]{3}" maxlength="13" placeholder="Printed item number"')}</div>`:''}
   <div class="wide">${dateInput(d.manufactured)}</div>
   <div class="wide date-preview" aria-live="polite">${agePanel(d.manufactured,'Production date')}</div>
   <div class="wide">${inputField('Care instructions','care',d.care,'maxlength="200"')}</div>
   <small class="wide">Use only a marked production date. Leave this blank for item and season codes.</small>`],
  price:['Asking price',`<div class="wide">${inputField('What you paid (¥) · Optional','paid',d.paid,'type="number" min="1" max="9999999" inputmode="numeric" placeholder="Use reference price"')}</div>
   <div class="wide price-guide" aria-live="polite">${priceGuide(d)}</div>
   <div class="wide">${inputField('Your asking price (¥)','asking',d.asking,'type="number" min="1" max="9999999" required inputmode="numeric"')}</div>
   <small class="wide">Only your asking price appears on the listing.</small>`],
  note:['Wear history',`
   <small class="wide">Time worn is optional. A label can show when the piece was made, but only you know how long you wore it.</small>
   <div class="wide">${inputField('Years worn by you','years',d.years,'type="number" min="0" max="120" step="any" inputmode="decimal"')}</div>
   <div class="wide">${inputField('Other wear or damage','notes',d.notes,'maxlength="180"')}</div>`]
 }[part];
 if(!fields)return;
 popup(fields[0],`<form id="edit-part" data-part="${part}"><div class="fields">${fields[1]}</div><small role="alert"></small><button class="cta">Save changes</button></form>`);
 if(part==='price')modal.querySelector('[name="paid"]').focus();
}
modal.addEventListener('submit',e=>{
 const f=e.target;
 if(f.id!=='edit-part')return;
 e.preventDefault();
 const data=Object.fromEntries([...new FormData(f)].map(([k,v])=>[k==='Category'?'category':k,v.trim()]));
 const fail=msg=>{f.querySelector('[role=alert]').textContent=msg};
 if('title' in data&&(!data.title||!data.description))return fail('Please keep a title and description.');
 if(data.manufactured){
  const today=new Date(),thisMonth=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0');
  if(data.manufactured>thisMonth)return fail('Check the production date. It cannot be in the future.');
 }
 if('asking' in data&&f.dataset.custom!=='yes')delete data.asking;
 const changes=k=>k in data&&String(draft[k]??'')!==data[k];
 if(['itemNumber','brand','material','category','color'].some(changes)){
  for(const k of Object.keys(data))if(!changes(k))delete data[k];
  detachProduct(draft);
  draft.dismissed=false;
 }
 for(const [k,v] of Object.entries(data)){
  if(String(draft[k]??'')!==v && !draft.overrides.includes(k))draft.overrides.push(k);
  draft[k]=v;
 }
 const part=f.dataset.part;
 updateOffer(draft);
 modal.close();render('draft',false);
 app.querySelector('[data-part="'+part+'"]')?.focus({preventScroll:true});
});
function reviewAction(a,b){
 if(a==='write'&&page==='report'){render('photos');return scanAction(a,b)}
 if(page!=='draft'||!draft||draft.source==='manual')return false;
 if(a==='find-item'&&draft.source==='ai'){findItemForm();return true}
 if(draft.source==='ai'&&['use-product','discard-product'].includes(a)){
  if(a==='use-product'){
   const candidate=findProduct(draft);
   if(candidate)attachProduct(draft,candidate.p,'Confirmed by you');
  }else{
   detachProduct(draft);
   draft.dismissed=true;
  }
  render('draft',false);
  return true;
 }
 if(draft.source==='ai'&&a==='view-proof'){
  const views=Object.entries(scanResult.views||{});
  const pics=views.map(([kind,src])=>`<figure><img src="${src}" alt="Your ${esc(kind)} photo"><figcaption>${cap(kind)}</figcaption></figure>`).join('');
  popup('Photos analyzed',`<div class="scan-evidence proof-grid">${pics}</div>
    ${seasonLine(scanResult)}
    ${scanResult.styleCode?`<small>Label code · ${esc(scanResult.styleCode)}</small>`:''}
    ${scanResult.manufactured?agePanel(scanResult.manufactured,'Original reading'):''}
    <small>These are the photos used for this result. Your later edits are separate.</small>
    ${cta('Back to result','close')}`);
  return true;
 }
 if(draft.source==='sample'&&a==='show-scan'){
  const tagged=!!scanResult.manufactured;
  popup('Scan photos',`<div class="scan-evidence">
   <figure>${photo(1,'Sample navy cardigan')}<figcaption>Front</figcaption></figure>
   ${tagged?'<figure><img src="assets/demo-label.png" alt="Harbor size M, 100% cotton, made September 2023. Test label."><figcaption>Test label</figcaption></figure>':''}
   </div><p class="evidence-note">Two recorded sample scans use the same cardigan. Only the second includes a test label. The label shows when it was made. Time worn is optional.</p>
   <small>Visual scores can vary between scans. Your edits stay in place.</small>
   ${cta(tagged?'Show front only':'Add demo label',tagged?'demo-front':'demo-label')}`);
  return true;
 }
 if(draft.source==='sample'&&(a==='demo-front'||a==='demo-label')){
  if(modal.open)modal.close();
  setScan(a==='demo-front'?frontOnlyScan:sampleScan,'sample',true);
  return true;
 }
 if(a==='fix-part'){editPart(b.dataset.part);return true}
 if(a==='choose-mode'){
  draft.mode=modes[+b.dataset.option]||'Sell';render('draft',false);
  app.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});return true;
 }
 if(a==='add-label'){
  render('photos');beginShot('label');return true;
 }
 if(a==='publish-ai'){
  if(draft.mode==='Sell'&&!draft.asking){editPart('price');return true}
  postListing();return true;
 }
 return false;
}

function editListing(){
 const d=draft;
 if(d.retake)return report();
 if(d.source!=='manual')return reviewDraft();
 return split('Manual <span class="marked">listing.</span>',scanImage(),`
 <form id="sale-form">
  <div class="fields">
  ${select('Method',modes,d.mode)}
  <div id="ask" ${d.mode==='Sell'?'':'hidden'}>${inputField('Asking price (¥)','asking',d.asking,'type="number" inputmode="numeric" min="1" max="9999999" required '+(d.mode==='Sell'?'':'disabled'))}</div>
  <small id="estimate" class="wide" ${d.mode==='Sell'?'':'hidden'}>Demo resale estimate · ${range(d)}</small>
  <div class="wide">${inputField('Title','title',d.title,'maxlength="90" required')}</div>
  <label class="wide">Description<textarea name="description" rows="3" maxlength="700" required>${esc(d.description)}</textarea></label>
  ${select('Category',scanCategories,d.category)}
  ${inputField('Color','color',d.color,'maxlength="50"')}
  ${inputField('Brand','brand',d.brand,'placeholder="Unknown" maxlength="70"')}
  ${inputField('Size','size',d.size,'placeholder="Unknown" maxlength="30"')}
  <div class="wide">${inputField('Tags','tags',d.tags,'maxlength="180"')}</div>
  ${inputField('Material','material',d.material,'placeholder="Unknown" maxlength="100"')}
  ${dateInput(d.manufactured)}<div class="wide date-preview" aria-live="polite">${agePanel(d.manufactured,'Entered by you')}</div>
  ${inputField('Years worn by you','years',d.years,'type="number" inputmode="decimal" min="0" max="120" step="any" placeholder="Unknown"')}
  ${inputField('Wear or damage','notes',d.notes,'maxlength="180" placeholder="Optional"')}
  </div>
  <label class="check"><input name="checked" type="checkbox" required>I checked the brand, size and condition${d.score==null?'':' ('+d.score+'/100)'}.</label>
  <button class="cta">List on campus</button>
  <small>Demo listing only. No real sale or payment.</small>
  </form>${action('Donate or recycle','recovery')}`,scanLabel(),'photos');
}
function saveDraft(){
 const f=$('#sale-form');
 if(!f)return;
 const data=Object.fromEntries(new FormData(f));
 Object.assign(draft,data,{mode:data.Method,category:data.Category});
}
function published(){
 const d=draft;
 return split('You’re <span class="marked">listed.</span>',scanImage(),`
  <h2>${esc(d.title)}</h2><p class="dim">${joined([d.brand,d.size&&'Size '+d.size])||joined([d.color,d.category])}</p>
  <div class="earn">${d.mode==='Sell'?yen(d.asking):d.mode}</div>
  ${onSite()?cta(isShared(chosen)?'Open shared listing':'Share with a student',isShared(chosen)?'transfer':'share-listing',isShared(chosen)?'data-id="'+chosen.sharedId+'"':''):''}
  ${d.manufactured?agePanel(d.manufactured,d.source==='sample'?'Sample listing':'Listing details'):''}
  <p>${esc(d.description)}</p>
  <p class="route">Keep your item until pickup.</p>
  <small class="notice">${isShared(chosen)?'Shared by link. Open your listing to see pickup details.':'Saved in this browser. No payment or public post.'}</small>
  ${!isShared(chosen)?(onSite()?action('Try both sides · Demo','as-buyer'):cta('Switch to recipient','as-buyer'))+action('Edit listing','draft'):''}${action('Donate or recycle','recovery')}`,isShared(chosen)?'Shared link':'Saved here',isShared(chosen)?'exchanges':'draft');
}
function saleAction(a){
 if(a==='sample'&&page==='intro'){requestedPhoto++;shots={};localPhoto='';shotKind='front';setScan(sampleScan,'sample');return true}
 if(['draft','report','published'].includes(a)&&draft){saveDraft();render(a);return true}
 if(a==='recovery'){popup('Other options',routes.map(([n,m])=>`<p><b>${n}</b><br>${m}</p>`).join('')+'<small>Guidance only. No collection is booked.</small>'+cta('Back','close'));return true}
 return false;
}
app.addEventListener('change',e=>{
 if(e.target.name==='Method'){
  const off=e.target.value!=='Sell';
  $('#ask').hidden=off;$('#estimate').hidden=off;$('#ask input').disabled=off;
 }
});
app.addEventListener('submit',e=>{
 if(e.target.id!=='sale-form')return;
 e.preventDefault();saveDraft();postListing();
});

// Camera and library share one bounded JPEG per view. No network work on capture.
const shotTips={
 front:'Fit the whole garment in the frame. Use even light.',
 label:'Move closer until the label text fills the frame.',
 back:'Show the back from shoulder to hem.',
 fabric:'Get close enough to show the fabric texture.',
 damage:'Center the stain, tear or worn area.'
};
const cap=k=>k.charAt(0).toUpperCase()+k.slice(1);
let shots={},shotKind='front',activeScan=null;
// For a separate inference host, set the public API origin in index.html.
const scanBase=document.querySelector('meta[name="rewear-scan-api"]')?.content||'';
const hosted=location.protocol==='https:'||!!scanBase;
let canAnalyze=hosted;
let scanIssue='';

if(location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname))refreshScanStatus();
if(hosted)refreshScanStatus();
async function refreshScanStatus(){
 try{
  const res=await fetch(scanBase+'/api/status',{cache:'no-store',redirect:'error'});
  const state=await res.json();
  if(!res.ok)throw Error();
  const ready=state.live===true&&state.remaining>0;
  scanIssue=ready?'':state.reason||'Live scan limit reached.';
  if(ready!==canAnalyze){
   canAnalyze=ready;
   if(page==='photos'&&!activeScan&&!$('#error')?.textContent)render('photos',false);
   if(page==='draft'&&draft?.source==='ai'&&!modal.open)render('draft',false);
  }
 }catch{if(!hosted)canAnalyze=false}
}
function jpeg(img){
 const cv=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
 cv.width=Math.max(1,Math.round(img.naturalWidth*scale));
 cv.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const ctx=cv.getContext('2d');
 ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);
 ctx.drawImage(img,0,0,cv.width,cv.height);
 const data=cv.toDataURL('image/jpeg',0.86);
 if(!data.startsWith('data:image/jpeg;base64,'))throw Error('Image conversion failed');
 return data;
}
function photoReview(){
 const count=Object.keys(shots).length;
 return split('Scan <span class="marked">photos.</span>',ownPhoto(),`
 <h2>${count} of 5 photos</h2>
 <p>Show the brand and item number on the label. A printed production month lets us calculate age. Add the back and fabric to check wear.</p>
 <div class="shot-list">${Object.keys(shotTips).map(k=>`<div class="shot">
 <button type="button" data-action="capture" data-kind="${k}" aria-haspopup="dialog">
 ${shots[k]?`<img src="${shots[k]}" alt="">`:icon('camera')}<span>${cap(k)}<small>${shots[k]?'Added':k==='front'?'Required':'Optional'}</small></span>
 <strong class="shot-action">${shots[k]?'Retake':'Take photo'}</strong></button>
 ${shots[k]&&k!=='front'?action(icon('close'),'drop-shot','plain','data-kind="'+k+'" aria-label="Remove '+k+' photo"'):''}</div>`).join('')}</div>
 <div class="tag-read consent">${canAnalyze?'<small>Analyze sends only the selected photos for AI processing. Keep faces and personal details out of frame.</small>':`<b>Live scan unavailable</b><small>${esc(scanIssue||'No analysis was performed. Open the live website to scan your photo.')}</small>`}
 ${action('Photo privacy','privacy','privacy-link')}</div>
 ${canAnalyze?cta('Analyze '+count+' photo'+(count===1?'':'s'),'analyze'):hosted?action('Check availability','retry-service'):'<a class="link" href="'+demoUrl+'" target="_blank" rel="noopener noreferrer">Open live scanner</a>'}
 <small id="error" role="alert"></small>
 ${draft?.source==='ai'&&!draft.retake?action('Keep previous draft','draft'):action('Enter details manually','write')}${action('New scan','new-scan')}`,'Garment scan',draft?.source==='ai'&&!draft.retake?'draft':'home');
}
function normalizeAI(data){
 const str=v=>typeof v==='string'?v.trim():'';
 const list=v=>Array.isArray(v)?v.map(str).filter(Boolean).slice(0,12):[];
 if(!data||typeof data!=='object'||(!str(data.title)&&!str(data.retake)))throw Error('No usable result. Try a clearer front photo.');
 const reasons=list(data.reasons);
 const score=Number.isFinite(data.score)&&data.score>=0&&data.score<=100&&reasons.length?Math.round(data.score):null;
 return {title:str(data.title)||'Unidentified garment',description:str(data.description),category:scanCategories.includes(data.category)?data.category:'Other',
  color:str(data.color),brand:str(data.brand),styleCode:str(data.styleCode),itemNumber:str(data.itemNumber),product:safeProduct(data.product),visualFeatures:str(data.visualFeatures),size:str(data.size),material:str(data.material),manufactured:str(data.manufactured),care:str(data.care),wear:str(data.wear),
  score,reasons:reasons.length?reasons:['There is not enough visible detail to score this garment.'],tags:list(data.tags),
  priceLow:Number.isFinite(data.priceLow)?Math.round(data.priceLow):0,priceHigh:Number.isFinite(data.priceHigh)?Math.round(data.priceHigh):0,
  retake:str(data.retake)||(score===null?'Retake the front in even light or add a fabric close-up.':'')};
}
async function analyzePhotos(){
 if(activeScan||!canAnalyze||!shots.front||page!=='photos')return;
 const controller=new AbortController();activeScan=controller;
 const timer=setTimeout(()=>controller.abort(),60000);
 const images=Object.keys(shotTips).filter(kind=>shots[kind]).map(kind=>({kind,data:shots[kind]}));
 const button=$('[data-action="analyze"]');
 $('#error').textContent='';button.disabled=true;button.textContent='Analyzing…';
 for(const b of app.querySelectorAll('.shot button'))b.disabled=true;
 try{
  const result=await requestAnalysis(images,controller.signal);
  if(activeScan===controller){
   setScan(result,'ai');refreshScanStatus();
   if(page==='photos'){render('photos',false);$('#error').textContent=(result.retake||'Try a clearer photo.')+' Your previous draft is still available.'}
  }
 }catch(err){
  if(activeScan!==controller)return;
  render('photos',false);
  $('#error').textContent=controller.signal.aborted?'Scan timed out. Try again or enter details manually.':err instanceof TypeError?'Cannot reach the scanner. Your photo has no result. Retry when connected.':err.message;
  $('#error').scrollIntoView({block:'nearest'});
 }finally{clearTimeout(timer);if(activeScan===controller)activeScan=null}
}
function beginShot(kind,library=false){
 if(!(kind in shotTips))return;
 shotKind=kind;
 if(library){choosePhoto();return}
 openCamera('environment');
}
function scanAction(a,b){
 if(a==='privacy'){
  popup('Photo privacy',`<p>Only tapping Analyze sends the selected images to ReWear’s scan service and Google Vertex AI. ${hosted?'If backup processing is enabled and the primary quota is exhausted, the same images may be sent to OpenAI. ':''}An item code and brand may be checked against public store listings. Store searches and Tavily receive no photos. The scan service does not save photos. Suggest outfits uses the selected clothing descriptions and preferences without photos. This browser saves drafts and wardrobe photos. Choosing Create link stores a reduced front photo and listing online for anyone with that link. Avoid faces and personal information.</p><p>Only the printed production date is used for garment age. Wear history is optional.</p>${cta('Close','close')}`);return true
 }
 if(a==='retry-service'){
  b.disabled=true;b.textContent='Checking…';
  refreshScanStatus().finally(()=>{if(page==='photos')render('photos',false)});
  return true
 }
 if(a==='scan'||a==='upload'){beginShot('front',a==='upload');return true}
 if(a==='photos'&&shots.front){render('photos');return true}
 if(a==='new-scan'){draft=null;scanResult=null;shots={};localPhoto='';shotKind='front';render('intro');return true}
 if(page!=='photos')return false;
 if(a==='capture'){beginShot(b.dataset.kind);return true}
 if(a==='drop-shot'){delete shots[b.dataset.kind];render('photos',false);return true}
 if(a==='analyze'){analyzePhotos();return true}
 if(a==='write'){
  setScan({title:'',category:'Other',description:'',tags:[],score:null,priceLow:0,priceHigh:0,reasons:[]},'manual');
  return true;
 }
 return false;
}

// One garment per request. Show the exact region before sending.
let crops=[],cropIndex=0;
function prepareOutfit(img){
 foundPieces=null;manualOutfit=false;
 const w=img.naturalWidth,h=img.naturalHeight;
 crops=[['Top',.17,.49],['Bottom',.46,.94],['Full photo',0,1]].map(([label,start,end])=>{
  const inset=label==='Full photo'?0:.17;
  const cv=document.createElement('canvas'),sw=w*(1-2*inset),sh=h*(end-start),scale=Math.min(1,1280/Math.max(sw,sh));
  cv.width=Math.max(1,Math.round(sw*scale));cv.height=Math.max(1,Math.round(sh*scale));
  const ctx=cv.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);
  ctx.drawImage(img,w*inset,h*start,sw,sh,0,0,cv.width,cv.height);
  return {label,image:cv.toDataURL('image/jpeg',.86),color:cap(readLook(cv)[0]||'unknown'),kind:label==='Bottom'?'Bottom':'Top',style:'Other',name:''};
 });
 cropIndex=0;render('outfit');
}
function singleOutfit(){
 const c=crops[cropIndex];
 const duplicate=me.closet.some(s=>s.image===c.image);
 return split('Your <span class="marked">outfit.</span>',`<img class="local" src="${c.image}" alt="Selected garment area">`,`
 <div class="crop-options">${crops.map((v,i)=>action(v.label,'crop','switch','data-i="'+i+'" aria-pressed="'+(i===cropIndex)+'"')).join('')}</div>
 <small>Choose one piece at a time and review the preview before adding it.</small>
 ${duplicate?`<p class="route">Already in your wardrobe.</p>${cta('View wardrobe','wardrobe')}`:`
 ${canAnalyze?`<div class="tag-read"><b>Optional AI identification</b><small>Analyze sends only this preview for AI processing. Avoid faces and personal details.</small>${action('Analyze garment','identify')}${action('Photo privacy','privacy','privacy-link')}</div>`:''}
 <small id="error" role="alert"></small>
 <form id="owned-form">
 <small>${c.ai?'Your photo · Check the details.':'Local color estimate · Enter clothing details below.'}</small>
 <div class="fields"><div class="wide">${inputField('Garment name','name',c.name,'required maxlength="90" placeholder="e.g. White T-shirt"')}</div>
 ${select('Type',['Top','Bottom','Layer'],c.kind)}${inputField('Color','color',c.color,'maxlength="48"')}
 <div class="wide">${inputField('Style','style',c.style,'maxlength="80"')}</div></div>
 <button class="cta">Add to wardrobe</button></form>`}
 ${action('Back to wardrobe','wardrobe')}`,me.name+' · Private wardrobe','wardrobe');
}
async function identifyCrop(){
 if(activeScan||!canAnalyze||page!=='outfit')return;
 const c=crops[cropIndex],controller=new AbortController();activeScan=controller;
 const timer=setTimeout(()=>controller.abort(),60000);
 const btn=$('[data-action="identify"]');for(const field of $('#owned-form').elements)field.disabled=true;btn.disabled=true;btn.textContent='Analyzing…';
 $('#error').textContent='';
 try{
  const r=await requestAnalysis([{kind:'front',data:c.image}],controller.signal);
  if(controller!==activeScan)return;
  refreshScanStatus();
  if(r.retake)throw Error(r.retake);
  Object.assign(c,{ai:true,name:r.title,color:r.color||c.color,style:r.tags.slice(0,3).join(', ')||'Other',
   kind:['Jeans','Skirt'].includes(r.category)?'Bottom':r.category==='Jacket'?'Layer':r.category==='Other'?c.kind:'Top'});
  render('outfit');
 }catch(err){
  if(activeScan===controller){for(const field of $('#owned-form').elements)field.disabled=false;$('#error').textContent=controller.signal.aborted?'Timed out. Try again.':err.message;btn.disabled=false;btn.textContent='Analyze garment'}
 }finally{clearTimeout(timer);if(activeScan===controller)activeScan=null}
}
app.addEventListener('submit',e=>{
 if(e.target.id!=='owned-form')return;
 const f=new FormData(e.target),c=crops[cropIndex],name=f.get('name').trim();
 if(!name||me.closet.some(s=>s.image===c.image||s.name.toLowerCase()===name.toLowerCase())){
  $('#error').textContent=name?'Already added. Give distinct garments different names.':'Enter a garment name.';return
 }
 me.closet.push({key:'owned-'+sequence++,name,kind:f.get('Type'),image:c.image,color:f.get('color'),style:f.get('style')});
 render('outfit');
});
function stopAnalysis(){if(activeScan){activeScan.abort();activeScan=null}}
async function requestAnalysis(images,signal){
 const res=await fetch(scanBase+'/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',body:JSON.stringify({images}),signal});
 const data=await res.json().catch(()=>null);
 if(res.status===410){canAnalyze=false;scanIssue='The live test is over or has reached its limit.'}
 if(!res.ok||!data)throw Error(typeof data?.error==='string'?data.error:'Analysis unavailable. Retry or enter details manually.');
 if(hosted&&(!['vertex','openai'].includes(data.provider)||!Array.isArray(data.views)||data.views.join()!==images.map(i=>i.kind).join()))throw Error('No matching result. Please retry.');
 return normalizeAI(data);
}
const views={stylist,transfer:transferView,outfit,photos:photoReview,report,draft:editListing,published,intro:()=>intro,styling:selectTaste,picks,fitting,browse,detail,exchanges,handoff,profile,wardrobe};
function render(name,focus=true){
  if(name!==page){requestedPhoto++;stopAnalysis();if(page==='outfit'){crops=[];foundPieces=null}if(page==='stylist')stylingPlan=null}
  $('.invite-entry').hidden=name!=='intro';
  page=name;
  $('#nav').hidden=['outfit','photos','report','draft','fitting','styling','handoff','detail'].includes(page);
  $('.shell').dataset.scene=page;
  for(const a of $('#nav').children)a.classList.toggle('current',a.dataset.action===(page==='published'?'exchanges':page));
  app.innerHTML=views[page]();
  if(page==='intro'&&(draft||shots.front)&&!draft?.id)$('.copy').insertAdjacentHTML('beforeend',action(draft?'Resume listing':'Review photos',draft?'draft':'photos','link resume'));
  if(page==='browse')results();
  if(page==='exchanges'&&focus)queueMicrotask(updateInbox);
  persist();
  for(const el of $('#nav').children){if(el.classList.contains('current'))el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')}
  if(focus){app.querySelector('h1').focus({preventScroll:true});window.scrollTo(0,0)}
}
function popup(title,content){
  modal.innerHTML=`<div class="bar"><h2 id="dialog-title">${title}</h2>${action(icon('close'),'close','plain','aria-label="Close"')}</div>${content}`;
  if(!modal.open)modal.showModal();
}
// One example code per demo run. No account, issue request or credit event.
let inviteCode='';
const demoUrl='https://rewear-swap-d2.effervescentguide128.chatgpt.site/';
function openInvite(){
  if(!inviteCode){
    const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    inviteCode='APU-'+Array.from(crypto.getRandomValues(new Uint8Array(4)),v=>chars[v%chars.length]).join('');
  }
  const sharing=typeof navigator.share==='function';
  popup('Invite a friend',`
    <div class="invite-body">
      <p>Know someone at APU who’d love a campus clothes swap?</p>
      <div class="invite-ticket patch">
        <span>ReWear · APU</span>
        <strong>${inviteCode}</strong>
        ${action(icon('copy-code')+'Copy code','copy-code','copy-code')}
      </div>
      ${cta(icon(sharing?'send-invite':'copy-code')+(sharing?'Share invite':'Copy invite'),'share-invite')}
      <small class="invite-note">Includes the demo link and code. This sample code doesn’t unlock credits or create an account.</small>
      <div class="invite-notice" role="status" aria-live="polite"></div>
      <textarea hidden readonly aria-label="Invitation to copy" rows="5"></textarea>
    </div>`);
}
async function sendInvite(codeOnly){
  const panel=modal.querySelector('.invite-body');
  if(!panel)return;
  const note=panel.querySelector('.invite-notice'), manual=panel.querySelector('textarea');
  const message='Try the ReWear campus swap demo with me!\nSample invite code: '+inviteCode+' (demo only)';
  const content=codeOnly?inviteCode:message+'\n'+demoUrl;
  note.textContent='';
  manual.hidden=true;
  if(!codeOnly&&typeof navigator.share==='function'){
    try {
      await navigator.share({title:'ReWear',text:message,url:demoUrl});
      return;
    } catch(e){
      if(e.name==='AbortError')return;
      // Keep the message selectable if the device blocks the share sheet.
    }
  } else if(navigator.clipboard?.writeText){
    try {
      await navigator.clipboard.writeText(content);
      note.textContent=codeOnly?'Code copied.':'Invite copied. Paste it into LINE or a chat.';
      return;
    } catch(e){ /* Copy manually below. */ }
  }
  if(!panel.isConnected||!modal.open)return;
  manual.value=content;
  manual.hidden=false;
  manual.focus();
  manual.select();
  note.textContent='Copy the selected text to share it.';
}
function reset(){
  inviteCode='';
  clearTaste();releasePortrait();
  requestedPhoto++;
  shots={};scanResult=null;draft=null;
  localPhoto='';shotKind='front';chosen=null;filters=blankFilters();
  me=newUser('Aki');peer=newUser('Ren');custom=[];job=null;stock.forEach(s=>s.plan=null);initStock();render('intro');
}
// Video is requested only after a button press. A photo is only sent after explicit analysis.
const scanner=$('#scanner'),feed=$('#camera-feed'),statusText=$('#scan-status');
const camButton=a=>scanner.querySelector('[data-action="'+a+'"]');
let stream=null, cameraId=0, facing='environment',cameraTimer=0;
function stopCamera(){
 ++cameraId;
 clearTimeout(cameraTimer);
 if(stream)stream.getTracks().forEach(track=>track.stop());
 stream=null;feed.srcObject=null;scanner.classList.remove('captured');
}
function dismissCamera(){
 stopCamera();
 if(scanner.open)scanner.close();
}
function cameraUnavailable(msg){
 stopCamera();
 scanner.classList.add('unavailable');
 statusText.textContent=msg;
 statusText.hidden=false;
 camButton('flip').hidden=true;
 camButton('shutter').hidden=true;
 camButton('retry-camera').hidden=!navigator.mediaDevices?.getUserMedia;
 $('#scan-tip').textContent='You can also select a saved photo from your photo library.';
}
async function openCamera(side='environment'){
 stopCamera();facing=side;
 const id=cameraId;
 const isOutfit=page==='wardrobe'||page==='outfit';
 $('#scan-title').textContent=isOutfit?'Outfit photo':page==='fitting'?'Take a full-length photo':page==='styling'?'Capture your look':shotKind==='front'?'Scan your item':'Capture '+shotKind;
 if(!scanner.open)scanner.showModal();
 scanner.classList.remove('unavailable');
 statusText.textContent='Opening camera…'; statusText.hidden=false;
 $('#scan-tip').textContent=isOutfit?'Fit the whole outfit in the frame. Keep faces out of view.':page==='fitting'?'Stand facing forward. Keep your full body in frame. Your photo stays on this device.':page==='styling'?'Center your outfit in the frame. We use the colors to suggest pieces.':shotTips[shotKind]+' Photos stay here until you tap Analyze.';
 camButton('shutter').hidden=false;camButton('shutter').disabled=true;
 camButton('retry-camera').hidden=true;camButton('flip').hidden=true;
 if(!navigator.mediaDevices?.getUserMedia){
  cameraUnavailable('Live camera unavailable in this browser.');
  return;
 }
 cameraTimer=setTimeout(()=>{if(cameraId===id)cameraUnavailable('Camera not responding. Check camera access and try again.')},20000);
 try{
  const video=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:side},width:{ideal:1600},height:{ideal:1600}},audio:false});
  if(id!==cameraId||!scanner.open){video.getTracks().forEach(t=>t.stop());return}
  stream=video;feed.srcObject=video;
  const track=video.getVideoTracks()[0];
  track.addEventListener('ended',()=>{if(cameraId===id)cameraUnavailable('Camera disconnected.')},{once:true});
  feed.muted=true;feed.playsInline=true;
  await feed.play();
  if(id!==cameraId)return;
  clearTimeout(cameraTimer);
  statusText.hidden=true;camButton('shutter').disabled=false;
  if(navigator.mediaDevices.enumerateDevices){
   navigator.mediaDevices.enumerateDevices().then(devices=>{
     if(id===cameraId)camButton('flip').hidden=devices.filter(x=>x.kind==='videoinput').length<2;
   }).catch(()=>{});
  }
 }catch(e){
  if(id===cameraId)cameraUnavailable(e.name==='NotAllowedError'?'Camera access is off. Allow it in your browser settings or choose a photo.':'Couldn’t start the camera. It may be in use.');
 }
}
function takePhoto(){
 if(!stream||!feed.videoWidth||!feed.videoHeight)return;
 const id=cameraId;
 const frame=document.createElement('canvas');
 const scale=Math.min(1,1280/Math.max(feed.videoWidth,feed.videoHeight));
 frame.width=Math.round(feed.videoWidth*scale);frame.height=Math.round(feed.videoHeight*scale);
 camButton('shutter').disabled=true;
 try{
  frame.getContext('2d').drawImage(feed,0,0,frame.width,frame.height);
  frame.toBlob(blob=>{
   if(id!==cameraId)return;
   if(!blob){cameraUnavailable('Couldn’t capture this photo.');return}
   feed.pause();scanner.classList.add('captured');
   setTimeout(()=>{if(id!==cameraId)return;dismissCamera();loadPhoto(blob)},290);
  },'image/jpeg',0.91);
 }catch{cameraUnavailable('Couldn’t capture this photo.')}
}
function choosePhoto(){
 dismissCamera();
 const input=$('#photo');input.value='';input.click();
}
scanner.addEventListener('cancel',stopCamera);
scanner.addEventListener('close',()=>{if(!scanner.open)stopCamera()});
window.addEventListener('pagehide',dismissCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&scanner.open)dismissCamera()});
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;
 const a=b.dataset.action;
 if(transferActions(a,b)||reviewAction(a,b)||scanAction(a,b)||saleAction(a)||marketAction(a,b)||closetAction(a,b))return;
 if(a==='invite'){openInvite();return}
 if(a==='copy-code'||a==='share-invite'){sendInvite(a==='copy-code');return}
 if(a==='styling'){render('styling');return}
 if(a==='self-camera'&&page==='fitting'){openCamera('user');return}
 if(a==='forget-portrait'){releasePortrait();render('fitting');return}
 if(a==='center-piece'){placePiece(chosen,true);render('fitting');return}
 if(a==='remove-other'){delete garments[slot(chosen)==='top'?'bottom':'top'];render('fitting');return}
 if(a==='outfit-camera'&&page==='styling'){openCamera('user');return}

 if(a==='clear-look'||a==='sample-look'){
   rememberTaste();forgetLook();
   if(a==='sample-look'){taste.sample=true;taste.colors=['cream','brown']}
   render('styling');return
 }
 if(a==='tag'){
  const text=$('#taste-text');
  text.value=text.value===b.dataset.style?'':b.dataset.style;
  for(const t of document.querySelectorAll('.tag-button'))t.classList.toggle('picked',t.dataset.style===text.value);
  return;
 }
 if(a==='picks'){render('picks');return}
 if(a==='pick-product'||a==='try-next'){
   const next=stock.find(s=>s.id===+b.dataset.id);
   if(next&&available(next)){
    if(a==='pick-product')origin='picks';
    chosen=next;afterFit=true;if(portrait)placePiece(chosen);render('fitting');
   }
   return;
 }
 if(a==='try'&&chosen){afterFit=true;render('fitting');return}
 if(a==='before'||a==='after'){setOutfit(a==='after');return}
 if(a==='details'&&chosen){render('detail');return}
 if(a==='close'){modal.close();return}
 if(a==='info'){popup('About ReWear',`<p>Scan your own garment or open a clearly marked sample. ${canAnalyze?'Analyze sends the selected photos for processing.':'Live analysis is off. Selected photos stay on this device.'} Price estimates are illustrative. No payment or shipping.</p><p>Listings, photos and preferences are saved in this browser. Create a link to share one item and arrange a real pickup. A link does not verify student status.</p>${action('Got it','close','cta')}${action('Reset demo','restart')}`);return}
 if(a==='restart'){popup('Reset this demo?',`<p>Both practice profiles, drafts, wardrobe photos and local listings will clear. Shared links stay available in Exchanges. Remove them separately.</p>${action('Reset and start over','reset','cta')}${action('Cancel','close')}`);return}
 if(a==='reset'){if(modal.open)modal.close();reset();return}
 if(a==='library'){choosePhoto();return}
 if(a==='retry-camera'&&scanner.open){openCamera(facing);return}
 if(a==='close-camera'){dismissCamera();return}
 if(a==='flip'&&scanner.open){openCamera(facing==='environment'?'user':'environment');return}
 if(a==='shutter'&&scanner.open){takePhoto();return}
});
app.addEventListener('change',e=>{
 if(page!=='browse'||!(e.target.name in filters))return;
 filters[e.target.name]=e.target.value;
 results();
});
app.addEventListener('input',e=>{
 if(e.target.id==='taste-text')for(const t of document.querySelectorAll('.tag-button'))t.classList.toggle('picked',t.dataset.style===e.target.value);
});
app.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='taste-form'){
  rememberTaste();
  if(!taste.text&&!taste.brand&&!taste.ref&&!taste.sample){$('#error').textContent='Choose a style, brand or photo to see your picks.';return}
  render('picks');return;
 }
});
$('#photo').addEventListener('change',e=>{
 const f=e.target.files[0];e.target.value='';if(f)loadPhoto(f);
});
async function loadPhoto(f){
 if(!f)return;
 const id=++requestedPhoto;
 const error=msg=>{if($('#error'))$('#error').textContent=msg};
 if(!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(f.type)||f.size>25*1024*1024){error('Use a photo up to 25 MB. JPEG or PNG works best.');return}
 const url=URL.createObjectURL(f),img=new Image();img.src=url;
 try{await img.decode()}catch{URL.revokeObjectURL(url);if(id===requestedPhoto)error('We couldn’t read that photo. Try a JPEG or PNG.');return}
 if(id!==requestedPhoto){URL.revokeObjectURL(url);return}
 if(page==='wardrobe'||page==='outfit'){
  try{prepareOutfit(img)}catch{error('Try another photo.')}
  finally{URL.revokeObjectURL(url)}
  return;
 }
 if(page==='fitting'){
  releasePortrait();portrait=url;figureRatio=img.naturalWidth/img.naturalHeight;
  placePiece(chosen);render('fitting');return;
 }
 if(page==='styling'){
  rememberTaste();forgetLook();
  taste.ref=url;
  try{taste.colors=readLook(img)}catch{taste.colors=[]}
  render('styling');return;
 }
 try{
  const data=jpeg(img);
  if(page!=='photos')shots={};
  shots[shotKind]=data;localPhoto=shots.front;
  if(shotKind==='front'||draft?.source!=='ai'||draft.retake){scanResult=null;draft=null}
  render('photos');
 }catch{error('We couldn’t prepare this photo. Try a smaller JPEG.')}
 finally{URL.revokeObjectURL(url)}
}
// Private wardrobe and draft data stay in IndexedDB on this browser. Shared items are opt-in.
let vault=null,ready=false,saveFailed=false;
const deviceName='rewear.mobile.v2';
const onSite=()=>hosted||['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='58461';
function localWarning(){
 saveFailed=true;
 if(!document.getElementById('save-warning')){
  const p=document.createElement('p');p.id='save-warning';p.role='alert';
  p.textContent='Browser storage unavailable. Changes may be lost when you reload.';
  $('.mast').after(p);
 }
}
function openVault(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(deviceName,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('device');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(new Error('Close other ReWear tabs.'));
 });
}
function persist(){
 if(!ready||!vault)return;
 try{
  const txn=vault.transaction('device','readwrite');
  txn.onabort=localWarning;
  const bucket=txn.objectStore('device');
  const state={me:{...me,scan:null},peer,custom,sequence,shots,localPhoto,scanResult,draft,
    stock:stock.map(({owner,state,plan})=>({owner,state,plan})),job:job?.id,chosen:chosen?.id};
  bucket.put(state,'state');
  try{sessionStorage.setItem(deviceName+'.route',JSON.stringify({page,activeId}))}catch{}
 }catch{localWarning()}
}
function readDevice(){
 return new Promise((resolve,reject)=>{
  const get=vault.transaction('device').objectStore('device').get('state');
  get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);
 });
}
const makeKey=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
let token='',links={},activeId='',syncBusy=false,syncError='',syncMessage='',syncTick=0;
const idPattern=/^[0-9a-f]{32}$/;
function keepLinks(){
 try{localStorage.setItem(deviceName+'.links',JSON.stringify(links))}catch{localWarning()}
}
function shareId(){return /^#item=([a-f0-9]{32})$/.exec(location.hash)?.[1]||''}
function isShared(s){return !!(s?.sharedId&&links[s.sharedId])}
async function boot(){
 let saved,route={};
 try{
  token=localStorage.getItem(deviceName+'.key')||makeKey(32);
  localStorage.setItem(deviceName+'.key',token);
  links=JSON.parse(localStorage.getItem(deviceName+'.links')||'{}');
  route=JSON.parse(sessionStorage.getItem(deviceName+'.route')||'{}');
 }catch{token='';localWarning()}
 try{
  vault=await openVault();saved=await readDevice();
  if(saved){
   ({me,peer,custom,sequence,shots,localPhoto,scanResult,draft}=saved);
   saved.stock.forEach((s,i)=>Object.assign(stock[i],s));
   job=catalog().find(s=>s.id===saved.job)||null;
   chosen=catalog().find(s=>s.id===saved.chosen)||null;
   for(const s of custom)if(s.sharedId&&!links[s.sharedId])delete s.sharedId;
  }
 }catch{localWarning()}
 let start='intro';
 if(saved){
  if(['intro','browse','wardrobe','exchanges','profile'].includes(route.page))start=route.page;
  if(route.page==='handoff'&&job?.plan)start='handoff';
  if(route.page==='published'&&draft?.id&&chosen)start='published';
  if(['draft','report'].includes(route.page)&&draft&&scanResult)start=draft.retake?'report':'draft';
  if(route.page==='photos'&&shots.front)start='photos';
 }
 ready=true;
 const incoming=shareId()||(route.page==='transfer'&&links[route.activeId]?route.activeId:'');
 if(incoming&&onSite()){openTransfer(incoming);return}
 render(start,false);
}
window.addEventListener('hashchange',()=>{if(shareId()&&onSite())openTransfer(shareId())});
window.addEventListener('storage',e=>{if(e.key===deviceName+'.links'&&e.newValue){links=JSON.parse(e.newValue);if(page==='exchanges')render(page,false)}});
function whenShared(t){
 const p=t.plan;
 if(t.status!=='Reserved'||!p)return t.status;
 if(p.sent||p.received)return 'One confirmation left';
 if(p.agreed)return 'Pickup agreed';
 if(p.day)return 'Time proposed';
 return 'Reserved';
}
function sharedRows(){
 const rows=Object.values(links).filter(t=>t.item);
 if(!rows.length)return '';
 return `<section class="shared-list"><h2>Shared links</h2>${rows.map(t=>`<button class="exchange-row" data-action="transfer" data-id="${esc(t.id)}">
 ${transferPhoto(t.item)}<span><b>${esc(t.item.name)}</b><small>${t.role==='owner'?'Your listing':t.role==='recipient'?'Your reservation':'Invited'} · ${esc(whenShared(t))}</small></span>${icon('arrow')}</button>`).join('')}</section>`;
}
function transferPhoto(item){
 return item.sample?photo(1,'Sample cardigan'):item.image?`<img class="local" src="${esc(item.image)}" alt="${esc(item.name)}">`:icon('hanger');
}
async function packPhoto(data){
 const img=new Image();img.src=data;await img.decode();
 const cv=document.createElement('canvas'),scale=Math.min(1,540/Math.max(img.naturalWidth,img.naturalHeight));
 cv.width=Math.max(1,Math.round(img.naturalWidth*scale));cv.height=Math.max(1,Math.round(img.naturalHeight*scale));
 cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
 for(const q of [.78,.55,.35]){const out=cv.toDataURL('image/jpeg',q);if(out.length<140000)return out}
 throw Error('Please try a smaller front photo.');
}
function confirmSharing(){
 if(!chosen?.listing)return;
 if(isShared(chosen)){openTransfer(chosen.sharedId);return}
 if(!token||!vault||saveFailed){popup('Storage required','<p>Enable browser storage to keep control of this listing.</p>');return}
 popup('Share this item?',`<div class="link-intro"><p>Anyone with this link can see ${chosen.art?'the sample garment':'a smaller front photo'}, the listing and asking price, and request a pickup.</p>
 <p>Only the two participating browsers can see the plan. Keep using this browser to manage it. No payment or student verification.</p>
 <small>The link works for 14 days. Your wardrobe, other photos and purchase price stay private.</small>
 <small id="share-error" role="alert"></small>${cta('Create link','create-link')}${action('Keep on this device','close')}</div>`);
}
async function postTransfer(id,op,extra={}){
 if(!token)throw Error('Enable browser storage and reopen the link.');
 const res=await fetch('/api/exchange',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',redirect:'error',
  body:JSON.stringify({id,device:token,rev:links[id]?.rev,op,...extra}),signal:AbortSignal.timeout(16000)});
 const value=await res.json().catch(()=>null);
 if(!res.ok||!value?.id)throw Object.assign(Error(value?.error||'Cannot sync right now. Please retry.'),{status:res.status});
 return value;
}
function rememberTransfer(record){
 const old=links[record.id];
 if(old&&old.rev>record.rev)return;
 if(record.item.image===undefined&&old?.item)record.item.image=old.item.image;
 links[record.id]=record;
 keepLinks();
}
async function createLink(b){
 if(syncBusy||!chosen?.listing||isShared(chosen))return;
 syncBusy=true;b.disabled=true;b.textContent='Creating…';
 const s=chosen;
 try{
  const nonce=s.nonce||(s.nonce=makeKey(16));persist();
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('listing:'+token+':'+nonce));
  const id=Array.from(new Uint8Array(hash).slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');
  const d=s.listing;
  const item={name:s.name,category:s.category,style:s.style,color:d.color,mode:s.mode,price:s.price,brand:s.brand,size:s.size,material:d.material,
   description:s.condition,wear:[d.wear,d.notes].filter(Boolean).join(' · '),score:d.score,
   sample:!!s.art,image:s.art?'':await packPhoto(s.image)};
  const record=await postTransfer(id,'create',{nonce,item});
  rememberTransfer(record);s.sharedId=id;persist();
  if(modal.open)modal.close();
  showTransfer(id);
 }catch(e){
  if($('#share-error'))$('#share-error').textContent=e.message||'Unable to share this item.';
  b.disabled=false;b.textContent='Retry';
 }finally{syncBusy=false}
}
function showTransfer(id){
 activeId=id;syncError='';syncMessage='';
 if(location.hash)history.replaceState(null,'',location.pathname+location.search);
 render('transfer');
}
function openTransfer(id){
 if(!idPattern.test(id))return;
 showTransfer(id);syncTransfer('read');
}
function linkFor(id){return location.origin+location.pathname+'#item='+id}
function transferActions(a,b){
 if(a==='share-listing'){confirmSharing();return true}
 if(a==='create-link'){createLink(b);return true}
 if(a==='transfer'){openTransfer(b.dataset.id);return true}
 if(page!=='transfer')return false;
 if(a==='send-link'||a==='copy-link'){copyListing(a==='send-link');return true}
 if(a==='transfer-action'){
  const op=b.dataset.op;
  if(op==='remove'||op==='cancel'||op==='forget'){
   popup(op==='remove'?'Remove shared listing?':op==='cancel'?'Cancel reservation?':'Forget this link?',
    `<p>${op==='remove'?'The shared photo and details will be removed for everyone. Your private copy will stay here.':op==='cancel'?'The item will be available again to anyone with the link.':'This removes the shortcut from this browser.'}</p>
    ${cta('Confirm','transfer-confirm','data-op="'+op+'"')}${action('Go back','close')}`);
  }else syncTransfer(op);
  return true;
 }
 if(a==='transfer-confirm'){modal.close();if(b.dataset.op==='forget')forgetLink(activeId);else syncTransfer(b.dataset.op);return true}
 return false;
}
async function copyListing(share){
 const url=linkFor(activeId),msg=$('#transfer-msg');
 try{
  if(share&&navigator.share){await navigator.share({title:'ReWear',text:links[activeId].item.name,url});return}
  await navigator.clipboard.writeText(url);msg.textContent='Link copied. Send it to the other student.';
 }catch(e){if(e.name!=='AbortError'){const box=$('#transfer-link');box.hidden=false;box.focus();box.select();msg.textContent='Select and copy this link.'}}
}
function forgetLink(id){
 delete links[id];keepLinks();
 for(const s of custom)if(s.sharedId===id){delete s.sharedId;delete s.nonce}
 activeId='';render('exchanges');
}

function transferView(){
 const t=links[activeId],top=`<div class="bar">${back('exchanges')}${action('Refresh','transfer-action','plain','data-op="read"')}</div>`;
 const note=`<small class="sync-note" id="transfer-msg" role="status">${esc(syncError||syncMessage)}</small>`;
 const button=(label,op,cls='cta')=>action(label,'transfer-action',cls,'data-op="'+op+'"');
 if(!t)return `<section class="campus narrow">${top}<h1 tabindex="-1">Shared <span class="marked">item.</span></h1>${note}${syncError?button('Try again','read'):'<p>Opening listing…</p>'}</section>`;
 const {role,status,item,plan:p}=t,owner=role==='owner',member=role!=='visitor';
 const place=p?.day?`<div class="tag-read"><b>${esc(p.place)}</b><small>${esc(p.day)} · ${esc(p.time)} JST</small></div>`:'';
 let actions='';
 if(status==='Available'){
  if(owner)actions=`<p>Send this link to the other student. They can reserve on their own phone.</p>
   ${cta(icon('send-invite')+'Share link','send-link')}${action(icon('copy-code')+'Copy link','copy-link')}
   <input id="transfer-link" aria-label="Listing link" value="${esc(linkFor(t.id))}" readonly hidden>
   <small class="notice">Link expires ${new Date(t.expires).toLocaleDateString('en-US',{month:'short',day:'numeric'})}. Anyone with the link can reserve.</small>`;
  else actions=`<p>Reserve this piece and suggest a pickup time on campus.</p>${button('Reserve item','reserve')}${closetLive()?action(me.closet.length?'Style with my wardrobe':'Add my outfit first','stylist','link','data-id="'+t.id+'"'):''}`;
 }else if(status==='Reserved'&&!member)actions='<p>Another student has reserved this item.</p>';
 else if(status==='Reserved'){
  if(!p.agreed&&!owner){
   const days=Array.from({length:7},(_,i)=>new Date(Date.now()+9*3600000+(i+1)*86400000).toISOString().slice(0,10));
   actions=`<p>${p.day?'Waiting for the owner. You can still change the proposal.':p.revise?'The owner asked for another time.':'Choose where and when to meet.'}</p>
    <form id="live-plan"><div class="fields"><div class="wide">${select('Location',locations,p.place)}</div>${select('Date',days,p.day)}${select('Time',['10:30','12:15','14:30','16:00','17:45'],p.time)}</div>
    <button class="cta">${p.day?'Update proposal':'Propose handoff'}</button></form>`;
  }else if(!p.agreed)actions=p.day?button('Accept time & place','accept')+button('Ask for a new time','revise','link'):'<p>Reserved. Waiting for the other student to propose a pickup.</p>';
  else actions=`<div class="handoff-steps"><span>Owner <b>${p.sent?'Handed over':'Pending'}</b></span><span>Recipient <b>${p.received?'Received':'Pending'}</b></span></div>
   ${(owner?p.sent:p.received)?'<p>Waiting for the other student to confirm.</p>':button(owner?'I handed it over':'I received it','confirm')}`;
  if(!p.sent&&!p.received)actions+=button('Cancel reservation','cancel','link');
 }else actions=member?'<p>Both students confirmed this handoff.</p>':'<p>This item is no longer available.</p>';
 const close=owner&&status!=='Reserved'?button('Remove shared listing','remove','link'):(!member||(!owner&&status!=='Reserved'))?button('Forget link','forget','link'):'';
 return `<section class="campus narrow live-item">${top}
 <h1 tabindex="-1">${owner?'Your':member?'Your':'Shared'} <span class="marked">${owner?'listing':member?'pickup':'item'}.</span></h1>
 <div class="exchange-row">${transferPhoto(item)}<span><b>${esc(item.name)}</b>
 <small>${joined([item.brand,item.size&&'Size '+item.size,cost(item)])}</small>
 ${item.sample?'<small>Sample garment</small>':''}</span></div>
 <details class="item-notes" ${!member&&status==='Available'?'open':''}><summary>Item details</summary>
 <p>${esc(item.description)}</p><small>${joined([item.material,item.score!=null?'Visible condition '+item.score+'/100':'',item.wear])}</small></details>
 <div class="live-state">${esc(whenShared(t))}<small>${owner?'You own this item':role==='recipient'?'You reserved this item':'Guest link'}</small></div>
 ${note}${place}${actions}
 <small class="notice">Keep using this browser. Only the owner and recipient see pickup details. No payment or account verification.</small>${close}</section>`;
}
app.addEventListener('submit',e=>{
 if(e.target.id!=='live-plan')return;
 e.preventDefault();const form=new FormData(e.target);
 syncTransfer('propose',{place:form.get('Location'),day:form.get('Date'),time:form.get('Time')});
});
async function syncTransfer(op,extra={},silent=false){
 const id=activeId;
 if(syncBusy||!id||page!=='transfer')return;
 if(!silent){
  syncBusy=true;syncError='';syncMessage='';
  app.querySelectorAll('button[data-op],#live-plan button').forEach(b=>b.disabled=true);
  if($('#transfer-msg'))$('#transfer-msg').textContent='Updating…';
 }
 const tick=++syncTick;
 try{
  const before=links[id];
  const data=await postTransfer(id,op,{...extra,hasPhoto:!!before?.item?.image});
  if(tick!==syncTick||page!=='transfer'||id!==activeId)return;
  if(data.removed){forgetLink(id);return}
  if(silent&&before?.rev===data.rev&&!syncError)return;
  rememberTransfer(data);
  syncError='';syncMessage=op==='read'?'':'Saved · Shared with the other student';
  render('transfer',false);
 }catch(err){
  if(tick!==syncTick||page!=='transfer'||id!==activeId)return;
  if(err.status===410){
   delete links[id];keepLinks();
   for(const s of custom)if(s.sharedId===id){delete s.sharedId;delete s.nonce}
  }
  syncError=err.message||'Could not sync. Please refresh.';
  if(err.status===409){setTimeout(()=>{if(id===activeId)syncTransfer('read')},800)}
  if(silent&&$('#transfer-msg')&&err.status!==410)$('#transfer-msg').textContent=syncError;
  else render('transfer',false);
 }finally{if(!silent)syncBusy=false}
}
async function updateInbox(){
 if(syncBusy||document.hidden||modal.open||!ready)return;
 if(page==='transfer'&&links[activeId])return syncTransfer('read',{},true);
 if(page!=='exchanges')return;
 let changed=false;
 for(const row of Object.values(links).filter(t=>['Available','Reserved'].includes(t.status))){
  if(page!=='exchanges')return;
  try{
   const current=await postTransfer(row.id,'read',{hasPhoto:!!row.item.image});
   if(current.rev>row.rev){rememberTransfer(current);changed=true}
  }catch(e){
   if(e.status===410){delete links[row.id];keepLinks();changed=true}
  }
 }
 if(changed&&page==='exchanges')render('exchanges',false);
}
setInterval(updateInbox,10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')updateInbox()});


boot();
