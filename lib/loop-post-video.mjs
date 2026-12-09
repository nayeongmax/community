import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const bucketName = 'loop-post-videos';
const fileSizeLimit = 50_000_000;
const types = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

export function postVideoStorage(env = process.env) {
  const url = env.SUPABASE_URL;
  const secret = env.LOOP_BACKUP_SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;
  const { storage } = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = storage.from(bucketName);
  let ready;

  function ensureBucket() {
    ready ??= (async () => {
      const current = await storage.getBucket(bucketName);
      if (!current.error) {
        if (current.data.public) throw new Error('LOOP video bucket must be private');
        return;
      }
      const { error } = await storage.createBucket(bucketName, {
        public: false, fileSizeLimit, allowedMimeTypes: Object.keys(types),
      });
      if (error) {
        const result = await storage.getBucket(bucketName);
        if (result.error || result.data.public) throw error;
      }
    })().catch(error => { ready = undefined; throw error; });
    return ready;
  }

  return {
    async prepare(prefix, type, size) {
      if (!Object.hasOwn(types, type) || !Number.isSafeInteger(size) || size < 1 || size > fileSizeLimit) return null;
      await ensureBucket();
      const path = prefix + randomUUID() + '.' + types[type];
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error) throw error;
      return { path, url: data.signedUrl };
    },
    async exists(path) {
      const { data, error } = await bucket.info(path);
      return !error && data.size > 0 && data.size <= fileSizeLimit && types[data.contentType] === path.split('.').pop();
    },
    async playback(path) {
      await ensureBucket();
      const { data, error } = await bucket.createSignedUrl(path, 900);
      if (error) throw error;
      return data.signedUrl;
    },
    async remove(path) {
      const { error } = await bucket.remove([path]);
      if (error) console.error('LOOP attachment cleanup failed:', error.code);
    },
  };
}
