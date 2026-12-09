import { getStore } from '@netlify/blobs';
import { dailyShorts } from '../../lib/loop-shorts.mjs';

export const config = { path: '/api/loop-shorts' };

export default async (request, context) => {
  if (request.method !== 'GET') return new Response(null, { status:405, headers:{ Allow:'GET' } });
  let feed;
  try {
    const store = context.deploy?.context === 'production' && process.env.YOUTUBE_DATA_API_KEY
      ? getStore({ name:'loop-home-shorts', consistency:'strong' })
      : undefined;
    feed = await dailyShorts(store);
  } catch {
    feed = await dailyShorts();
  }
  return Response.json(feed, { headers:{ 'Cache-Control':'public, max-age=120' } });
};
