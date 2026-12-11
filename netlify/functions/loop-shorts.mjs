import { configuredLoopOperator, isLoopOperator } from '../../lib/loop-operator.mjs';
import { getStore } from '@netlify/blobs';
import { categoryDailyShorts, dailyShorts, displayShorts } from '../../lib/loop-shorts.mjs';
import { adminConfigured, readPromotions, savePromotions } from '../../lib/loop-shorts-promotions.mjs';
import { categoryShortsGroups, curatedShorts, seoulDay, shortsGroupFor, shortsGroups } from '../../public/loop-shorts-data.mjs';
import { categoryCatalog, categorySettings } from '../../public/loop-categories.mjs';
import { readCategories } from '../../lib/loop-category-store.mjs';

export const config = { path: '/api/loop-shorts' };

export default async (request, context) => {
  if (!['GET','PUT'].includes(request.method)) return new Response(null, { status:405, headers:{ Allow:'GET, PUT' } });
  const secret=process.env.LOOP_SHORTS_ADMIN_KEY;
  const production=context.deploy?.context==='production';
  const operator=production&&isLoopOperator(request,configuredLoopOperator(process.env).secret);
  const store=production?getStore({name:'loop-home-shorts',consistency:'strong'}):undefined;
  const section=new URL(request.url).searchParams.get('section');
  async function publicSections(){
    const config=production
      ? (await readCategories(getStore({name:'loop-public-posts',consistency:'strong'}))).config
      : categorySettings();
    return categoryCatalog(config,[]).sections.filter(([,id])=>!config.visibility[id]);
  }
  if(request.method==='PUT'){
    try {
      const permitted=operator||adminConfigured(secret);
      const groups=permitted?categoryShortsGroups(await publicSections()):shortsGroups;
      return await savePromotions(request,permitted?store:null,secret,fetch,operator,groups);
    } catch {
      return Response.json({message:'홍보 쇼츠를 저장하지 못했어요.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
  }
  if(section){
    try {
      const name=(await publicSections()).find(([,id])=>section===id)?.[0];
      if(!name)return Response.json({items:[]},{status:404,headers:{'Cache-Control':'no-store'}});
      const day=seoulDay(),group=shortsGroupFor(section);
      const youtubeKey=process.env.YOUTUBE_DATA_API_KEY;
      const [promotions,items]=await Promise.all([
        readPromotions(store),
        Object.hasOwn(shortsGroups,group)?dailyShorts(store).then(feed=>feed.items)
          :categoryDailyShorts(store,youtubeKey,{group,name,day}),
      ]);
      const reserve=Object.hasOwn(shortsGroups,group)?curatedShorts(seoulDay(Date.now()+86400000)):[];
      return Response.json({day,automaticSearch:Boolean(store&&youtubeKey),items:displayShorts(items,promotions.groups,reserve,{[group]:name})},
        {headers:{'Cache-Control':'public, max-age=30'}});
    } catch {
      return Response.json({items:[]},{status:503,headers:{'Cache-Control':'no-store'}});
    }
  }
  let feed;
  let promotions=await readPromotions();
  try {
    [feed,promotions] = await Promise.all([dailyShorts(store),readPromotions(store)]);
  } catch {
    feed = await dailyShorts();
  }
  const reserve=curatedShorts(seoulDay(Date.now()+86400000));
  return Response.json({...feed,items:displayShorts(feed.items,promotions.groups,reserve),promotions,adminEnabled:production&&adminConfigured(secret)},
    { headers:{ 'Cache-Control':'public, max-age=30' } });
};
