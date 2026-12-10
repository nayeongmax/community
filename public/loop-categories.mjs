export const defaultSections = [['육아','parenting'],['부업','side-work']];

export function categorySettings(data = {}) {
  return { sections:[], boards:[], options:{}, visibility:{}, order:{}, parents:{}, names:{}, ...data };
}

function ordered(items, ids = [], getId) {
  const rank = new Map(ids.map((id,index)=>[id,index]));
  return [...items].sort((a,b)=>(rank.get(getId(a))??Infinity)-(rank.get(getId(b))??Infinity));
}

export function categoryCatalog(config, defaults) {
  const source = [...defaultSections,...config.sections];
  const sections = ordered(source,config.order.sections,item=>item[1]).map(([name,id])=>[config.names[id]||name,id]);
  const byName = new Map(source.map(([name,id])=>[name,id]));
  const byId = new Map(sections.map(([name,id])=>[id,name]));
  const all = [...defaults,...config.boards].map(board=>{
    const parentId = config.parents[board.id]||board.parentId||byName.get(board.section);
    return {...board,parentId,section:byId.get(parentId)||board.section,name:config.names[board.id]||board.name};
  });
  const boards = sections.flatMap(([,id])=>ordered(all.filter(board=>board.parentId===id),config.order[id],board=>board.id))
    .concat(all.filter(board=>!byId.has(board.parentId)));
  return {sections,boards};
}

export function isCategoryVisible(config, board) {
  return !config.visibility[board.id]&&!config.visibility[board.parentId];
}

export function categoryBoardOptions(config, board) {
  const root=config.options[board.parentId]||{},own=config.options[board.id]||{};
  return {layout:own.layout||root.layout||'list',login:board.id==='parent-groupbuy'||Boolean(root.login||own.login),operatorOnly:Boolean(root.operatorOnly||own.operatorOnly)};
}
