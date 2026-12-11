import { randomUUID } from 'node:crypto';
import { adminJson as json, sameOrigin } from './loop-operator.mjs';

const api='/api/loop-placements/';
const scopes=new Set(['home','post','sidebar','promo']);
const defaults={slots:[[],[]],config:null};
const imagePattern=/^data:image\/(png|jpeg|webp);base64,([0-9a-z+/]+={0,2})$/i;

function dataImage(value){
  if(typeof value!=='string'||value.length>800000)return null;
  const match=imagePattern.exec(value);
  if(!match)return null;
  const mime=match[1].toLowerCase(),bytes=Buffer.from(match[2],'base64');
  const valid=mime==='png'?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))
    :mime==='webp'?bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'
    :bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
  return valid?{mime,bytes}:null;
}

function view(scope,state,manage){
  const now=Date.now();
  return {
    config:state.config,
    slots:state.slots.map(items=>items.filter(item=>manage||(item.start<=now&&now<item.end)).map(
      ({id,title,link,start,end,rate})=>({id,title,link,start,end,...(manage&&{rate}),image:api+scope+'/'+id+(manage?'?manage=1':'')}),
    )),
  };
}

export async function placements(request,store,operator,scope,id){
  if(!scopes.has(scope))return json({message:'광고 위치를 찾을 수 없습니다.'},404);
  const url=new URL(request.url),manage=url.searchParams.get('manage')==='1';
  if((manage||request.method!=='GET')&&!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
  const key='settings/placements/'+scope;
  const existing=await store.getWithMetadata(key,{type:'json'});
  const state=existing?.data||structuredClone(defaults);

  if(request.method==='GET'){
    if(!id)return json({...view(scope,state,manage),saved:Boolean(existing)});
    const item=state.slots.flat().find(item=>item.id===id);
    const now=Date.now(),data=item&&(manage||(item.start<=now&&now<item.end))&&dataImage(item.image);
    if(!data)return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
    return new Response(data.bytes,{headers:{'Cache-Control':'no-store','Content-Type':'image/'+data.mime,'X-Content-Type-Options':'nosniff'}});
  }
  if(!sameOrigin(request))return json({message:'같은 사이트에서 다시 시도해 주세요.'},403);
  if(request.method==='DELETE'&&id){
    if(!state.slots.flat().some(item=>item.id===id))return json({message:'이미 삭제된 배너입니다.'},404);
    state.slots=state.slots.map(items=>items.filter(item=>item.id!==id));
  }else if(request.method==='PUT'&&!id){
    const raw=await request.text();
    if(raw.length>805000)return json({message:'배너 이미지 용량을 줄여 주세요.'},413);
    let input;
    try{input=JSON.parse(raw);}catch{return json({message:'광고 요청을 확인해 주세요.'},400);}
    if(scope==='sidebar'&&input?.config){
      const {mode,client,slot,directEnabled}=input.config;
      if(!['off','banner','google','both'].includes(mode)||(directEnabled!==undefined&&typeof directEnabled!=='boolean')||(['google','both'].includes(mode)&&
        (typeof client!=='string'||typeof slot!=='string'||!/^ca-pub-[0-9]{16}$/.test(client)||!/^\d{1,20}$/.test(slot)))){
        return json({message:'광고 방식과 AdSense 설정을 확인해 주세요.'},400);
      }
      state.config={mode,client:typeof client==='string'?client.slice(0,32):'',slot:typeof slot==='string'?slot.slice(0,20):'',directEnabled};
    }else{
      const slot=input?.slot;
      if(slot!==0&&(slot!==1||scope==='promo'))return json({message:'배너 위치가 올바르지 않습니다.'},400);
      const queue=state.slots[slot],current=input.id&&queue.find(item=>item.id===input.id);
      if(input.id&&!current)return json({message:'배너를 찾을 수 없습니다.'},409);
      const title=typeof input.title==='string'?input.title.trim():'';
      const image=input.image||current?.image;
      let link='';
      try{
        if(input.link){const href=new URL(input.link);if(href.protocol!=='https:'||href.username||href.password||href.href.length>1200)throw Error();link=href.href;}
      }catch{return json({message:'HTTPS 링크를 입력해 주세요.'},400);}
      const {start,end}=input;
      if(!title||title.length>80||!dataImage(image)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=end)
        return json({message:'배너 이름, 이미지와 노출 기간을 확인해 주세요.'},400);
      const rate=Number.isSafeInteger(input.rate)&&input.rate>=0?input.rate:null;
      const item={id:current?.id||randomUUID(),title,rate,link,image,start,end};
      state.slots[slot]=current?queue.map(itemBefore=>itemBefore.id===item.id?item:itemBefore):[...queue,item];
    }
  }else return json({message:'지원하지 않는 요청입니다.'},405);
  const saved=await store.setJSON(key,state,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
  return saved.modified?json({...view(scope,state,true),saved:true}):json({message:'다른 탭에서 변경됐습니다. 다시 불러오세요.'},409);
}
