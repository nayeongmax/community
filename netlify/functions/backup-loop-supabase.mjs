import { getStore } from '@netlify/blobs';
import { createClient } from '@supabase/supabase-js';

export const config = { schedule:'15 19 * * *' };

export default async () => {
  const url=process.env.SUPABASE_URL;
  const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(process.env.LOOP_SUPABASE_BACKUP!=='true'||!url||!secret)return new Response(null,{status:204});
  const client=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  let count=0;
  for(const name of ['loop-public-posts','loop-home-shorts']){
    const store=getStore({name,consistency:'strong'});
    for await(const page of store.list({paginate:true})){
      for(let offset=0;offset<page.blobs.length;offset+=12){
        const rows=await Promise.all(page.blobs.slice(offset,offset+12).map(async ({key})=>{
          const value=await store.get(key,{type:'json'});
          return value===null?null:{store_name:name,object_key:key,object_value:value,backed_up_at:new Date().toISOString()};
        }));
        const existing=rows.filter(Boolean);
        if(!existing.length)continue;
        const {error}=await client.from('loop_storage_backup').upsert(existing,{onConflict:'store_name,object_key'});
        if(error)throw new Error('LOOP backup could not write to Supabase: '+error.code);
        count+=existing.length;
      }
    }
  }
  console.info('LOOP backup objects saved:',count);
  return new Response(null,{status:204});
};
