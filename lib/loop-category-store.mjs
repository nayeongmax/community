import { adminJson, sameOrigin } from './loop-operator.mjs';
import { categoryCatalog, categorySettings, defaultSections, isCategoryVisible } from '../public/loop-categories.mjs';

const key = 'settings/categories';
const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const sectionId = new RegExp('^section-'+uuid+'$');
const boardId = new RegExp('^board-'+uuid+'$');
const label = value=>typeof value==='string'&&value===value.trim()&&value.length>0&&value.length<=24&&!/[\p{Cc}\p{Cf}]/u.test(value);
const object = value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const unique = values=>new Set(values).size===values.length;

export function categoryDefaults(policy) {
  return Object.entries(policy).map(([id,name])=>({
    id,name,parentId:id.startsWith('parent-')?'parenting':id.startsWith('work-')?'side-work':undefined,
  }));
}

function valid(config, defaults) {
  if(!object(config)||!Array.isArray(config.sections)||!Array.isArray(config.boards))return false;
  const {sections,boards,options,visibility,order,parents,names}=config;
  if(![options,visibility,order,parents,names].every(object))return false;
  if(!sections.every(item=>Array.isArray(item)&&item.length===2&&label(item[0])&&typeof item[1]==='string'&&sectionId.test(item[1])))return false;
  const sectionIds=new Set([...defaultSections,...sections].map(([,id])=>id));
  if(sectionIds.size!==sections.length+defaultSections.length)return false;
  if(!boards.every(board=>object(board)&&typeof board.id==='string'&&boardId.test(board.id)&&label(board.name)&&sectionIds.has(board.parentId)))return false;
  const allBoards=[...defaults,...boards],boardIds=new Set(allBoards.map(board=>board.id));
  if(boardIds.size!==allBoards.length)return false;
  const ids=new Set([...sectionIds,...boardIds]);
  ids.delete('notices');
  if(!Object.entries(names).every(([id,name])=>ids.has(id)&&label(name)))return false;
  if(!Object.entries(visibility).every(([id,state])=>ids.has(id)&&['hidden','deleted'].includes(state)))return false;
  if(!Object.entries(parents).every(([id,parent])=>id!=='notices'&&boardIds.has(id)&&sectionIds.has(parent)))return false;
  if(!Object.entries(options).every(([id,value])=>(id==='all'||ids.has(id))&&object(value)&&['','list','gallery','trade'].includes(value.layout)&&(id!=='all'||value.layout!=='trade')&&typeof value.login==='boolean'&&(value.operatorOnly===undefined||typeof value.operatorOnly==='boolean')))return false;
  if(!Object.entries(order).every(([id,values])=>(id==='sections'||sectionIds.has(id))&&Array.isArray(values)&&unique(values)&&values.every(value=>(id==='sections'?sectionIds:boardIds).has(value))))return false;
  const resolved=categoryCatalog(config,defaults);
  return unique(resolved.sections.map(([name])=>name))&&unique(resolved.boards.map(board=>board.parentId+'\n'+board.name));
}

export async function readCategories(store) {
  const result=await store.getWithMetadata(key,{type:'json'});
  return {config:categorySettings(result?.data),revision:result?.etag||''};
}

export function publicCategories(config,defaults) {
  const {boards}=categoryCatalog(config,defaults);
  const invisible=new Set(boards.filter(board=>!isCategoryVisible(config,board)).map(board=>board.id));
  const visibility={...config.visibility};
  for(const id of invisible)visibility[id] ||= 'hidden';
  const hidden=id=>visibility[id];
  const names=Object.fromEntries(Object.entries(config.names).filter(([id])=>!hidden(id)));
  const parents=Object.fromEntries(Object.entries(config.parents).filter(([id])=>!hidden(id)));
  return {...config,names,parents,visibility,sections:config.sections.filter(([,id])=>!hidden(id)),boards:config.boards.filter(board=>!hidden(board.id))};
}

export async function categoryAdmin(request,store,operator,defaults) {
  if(request.method==='GET'){
    const manage=new URL(request.url).searchParams.get('manage')==='1';
    if(manage&&!operator)return adminJson({message:'운영자만 카테고리를 관리할 수 있습니다.'},403);
    const {config,revision}=await readCategories(store);
    return adminJson(manage?{config,revision}:{config:publicCategories(config,defaults)});
  }
  if(request.method!=='PUT')return adminJson({message:'지원하지 않는 요청입니다.'},405);
  if(!operator||!sameOrigin(request))return adminJson({message:'운영자만 카테고리를 변경할 수 있습니다.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return adminJson({message:'카테고리 형식을 확인해 주세요.'},415);
  const raw=await request.text();
  if(raw.length>240_000)return adminJson({message:'카테고리 설정이 너무 큽니다.'},413);
  let input;
  try{input=JSON.parse(raw)}catch{return adminJson({message:'카테고리 형식을 확인해 주세요.'},400)}
  if(!valid(input?.config,defaults))return adminJson({message:'카테고리 이름, 위치 또는 설정을 확인해 주세요.'},400);
  const current=await readCategories(store);
  if(input.revision!==current.revision)return adminJson({message:'다른 창에서 설정이 바뀌었습니다. 새로고침 후 다시 시도해 주세요.'},409);
  const result=await store.setJSON(key,input.config,current.revision?{onlyIfMatch:current.revision}:{onlyIfNew:true});
  if(!result.modified)return adminJson({message:'다른 창에서 설정이 바뀌었습니다. 새로고침 후 다시 시도해 주세요.'},409);
  const saved=await readCategories(store);
  return adminJson(saved);
}
