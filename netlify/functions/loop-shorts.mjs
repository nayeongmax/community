import { isLoopOperator } from '../../lib/loop-operator.mjs';
import { getStore } from '@netlify/blobs';
import { dailyShorts, displayShorts } from '../../lib/loop-shorts.mjs';
import { adminConfigured, readPromotions, savePromotions } from '../../lib/loop-shorts-promotions.mjs';
import { curatedShorts, seoulDay } from '../../public/loop-shorts-data.mjs';

export const config = { path: '/api/loop-shorts' };

export default async (request, context) => {
  if (!['GET','PUT'].includes(request.method)) return new Response(null, { status:405, headers:{ Allow:'GET, PUT' } });
  const secret=process.env.LOOP_SHORTS_ADMIN_KEY;
  const production=context.deploy?.context==='production';
  const operator=production&&isLoopOperator(request,process.env.LOOP_ADMIN_KEY||secret);
  if(request.method==='PUT'){
    try {
      const store=production&&(operator||adminConfigured(secret))?getStore({name:'loop-home-shorts',consistency:'strong'}):null;
      return await savePromotions(request,store,secret,fetch,operator);
    } catch {
      return Response.json({message:'홍보 쇼츠를 저장하지 못했어요.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
  }
  let feed;
  let promotions=await readPromotions();
  try {
    const store = production
      ? getStore({ name:'loop-home-shorts', consistency:'strong' })
      : undefined;
    [feed,promotions] = await Promise.all([dailyShorts(store),readPromotions(store)]);
  } catch {
    feed = await dailyShorts();
  }
  const reserve=curatedShorts(seoulDay(Date.now()+86400000));
  return Response.json({...feed,items:displayShorts(feed.items,promotions.groups,reserve),promotions,adminEnabled:production&&adminConfigured(secret)},
    { headers:{ 'Cache-Control':'public, max-age=30' } });
};
