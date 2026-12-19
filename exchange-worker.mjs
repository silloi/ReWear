// No user directory. A random invitation permits a read, while each device retains its own private role.
const places=['APU Library entrance','Cafeteria entrance','Student Union lobby'];
const slots=['10:30','12:15','14:30','16:00','17:45'];
const send=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const fail=(error,status=400)=>send({error},status);
const goodId=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const fit=(s,len)=>typeof s==='string'?s.replace(/[\x00-\x1F<>]/g,' ').trim().slice(0,len):'';
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))}
function listing(d){
 if(!d||!['Sell','Swap','Give away'].includes(d.mode)||!fit(d.name,90))return;
 if(d.mode==='Sell'&&(!Number.isSafeInteger(d.price)||d.price<1||d.price>9999999))return;
 if(d.sample!==true&&!(typeof d.image==='string'&&d.image.length<=140000&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(d.image)))return;
 return {name:fit(d.name,90),category:fit(d.category,30),color:fit(d.color,48),style:fit(d.style,30),mode:d.mode,price:d.mode==='Sell'?d.price:0,
  brand:fit(d.brand,70),size:fit(d.size,30),description:fit(d.description,700),
  wear:fit(d.wear,250),material:fit(d.material,350),sample:d.sample===true,
  image:d.sample===true?'':d.image,score:Number.isInteger(d.score)&&d.score>=0&&d.score<=100?d.score:null};
}
function view(record,device,skipImage=false){
 const role=record.owner===device?'owner':record.recipient===device?'recipient':'visitor';
 const plan=role==='visitor'?null:record.plan;
 const item={...record.item};if(skipImage)delete item.image;
 return {id:record.id,role,item,rev:record.rev,status:record.status,plan,expires:record.expires};
}
function dayKey(offset=0){return new Date(Date.now()+9*3600000+offset*86400000).toISOString().slice(0,10)}
async function transact(request,store){
 if(request.method!=='POST'||request.headers.get('Origin')!==new URL(request.url).origin)return fail('Open ReWear to use this link.',403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return fail('Expected JSON.',415);
 if(!store)return fail('Sharing is temporarily unavailable.',503);
 if(Number(request.headers.get('content-length'))>155000)return fail('Choose a smaller photo.',413);
 const body=await request.text();
 if(body.length>155000)return fail('Choose a smaller photo.',413);
 let input;try{input=JSON.parse(body)}catch{return fail('Check your invitation.')}
 if(!input||!goodId(input.id)||typeof input.device!=='string'||!/^[a-f0-9]{64}$/.test(input.device))return fail('Invalid link or device.');
 const {id,op}=input;
 const device=await digest(id+':'+input.device);
 const key='handoffs/v1/'+id;
 const current=await store.get(key);
 let state=current?await current.json():null;
 const gone=()=>fail('This link has expired or was removed by its owner.',410);
 if(state&&(state.removed||state.expires<Date.now())){
  if(!state.removed)await store.put(key,'{"removed":true}',{onlyIf:{etagMatches:current.etag}});
  return gone();
 }
 if(op==='create'){
  if(state)return state.owner===device?send(view(state,device)):fail('Choose a new invitation.',409);
  if(id!==(await digest('listing:'+input.device+':'+input.nonce)).slice(0,32)||!goodId(input.nonce))return fail('Invalid invitation.',403);
  const item=listing(input.item);if(!item)return fail('Check your item details and front photo.');
  state={id,item,owner:device,recipient:null,plan:null,status:'Available',rev:0,expires:Date.now()+14*86400000};
 }else{
  if(!state)return gone();
  const owner=state.owner===device,recipient=state.recipient===device,available=state.status==='Available',reserved=state.status==='Reserved',p=state.plan;
  if(op==='read')return send(view(state,device,input.hasPhoto===true));
  if(state.rev!==input.rev)return fail('The other person updated this exchange. Refresh and try again.',409);
  if(op==='reserve'&&!owner&&available){
   state.status='Reserved';state.recipient=device;state.plan={sent:false,received:false,agreed:false};
  }else if(op==='propose'&&recipient&&reserved&&!p.agreed&&places.includes(input.place)&&slots.includes(input.time)&&
    typeof input.day==='string'&&Array.from({length:7},(_,i)=>dayKey(i+1)).includes(input.day)){
   Object.assign(p,{place:input.place,day:input.day,time:input.time});
  }else if(op==='accept'&&owner&&reserved&&p.day&&!p.agreed){
   p.agreed=true;
  }else if(op==='revise'&&owner&&reserved&&p.day&&!p.agreed){
   state.plan={sent:false,received:false,agreed:false,revise:true};
  }else if(op==='confirm'&&(owner||recipient)&&reserved&&p.agreed){
   p[owner?'sent':'received']=true;
   if(p.sent&&p.received)state.status={Sell:'Sold',Swap:'Exchanged','Give away':'Given away'}[state.item.mode];
  }else if(op==='cancel'&&(owner||recipient)&&reserved&&!p.sent&&!p.received){
   state.status='Available';state.recipient=null;state.plan=null;
  }else if(op==='remove'&&owner&&!reserved){
   state={removed:true,rev:state.rev};
  }else return fail('This action is no longer available. Check the latest status.',409);
 }
 state.rev++;
 const saved=await store.put(key,JSON.stringify(state),{onlyIf:current?{etagMatches:current.etag}:{etagDoesNotMatch:'*'}});
 if(!saved)return fail('Someone else updated the item. Refresh and try again.',409);
 return send(state.removed?{removed:true,id}:view(state,device));
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/api/exchange'){
   try{return await transact(request,env.BUCKET)}catch{return fail('Sync is unavailable. Try again shortly.',503)}
  }
  if(env.ASSETS)return env.ASSETS.fetch(request);
  return new Response('Not found',{status:404});
 }
};
