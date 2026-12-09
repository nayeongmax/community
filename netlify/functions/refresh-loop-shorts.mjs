import { getStore } from '@netlify/blobs';
import { refreshShorts } from '../../lib/loop-shorts.mjs';

export default async () => {
  const key = process.env.YOUTUBE_DATA_API_KEY;
  if (!key) return new Response(null, { status:204 });
  try {
    await refreshShorts(getStore({ name:'loop-home-shorts', consistency:'strong' }), key);
    return new Response(null, { status:204 });
  } catch (error) {
    console.error('LOOP daily Shorts refresh failed', error.message);
    return new Response(null, { status:502 });
  }
};
