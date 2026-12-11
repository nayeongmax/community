import { getStore } from '@netlify/blobs';
import { handlerFor } from '../../lib/loop-live-publication.mjs';
import { postVideoStorage } from '../../lib/loop-post-video.mjs';
import { getLoopMember } from '../../lib/loop-auth.mjs';
import { configuredLoopOperator } from '../../lib/loop-operator.mjs';

const boardPolicy = {
  notices: '공지사항',
  'parent-talk': '육아수다', 'parent-tips': '육아정보', 'parent-edu': '교육·놀이',
  'parent-reviews': '육아용품 후기', 'work-talk': '부업 수다', 'work-remote': '재택·프리랜서',
  'parent-groupbuy': '공구',
  'work-content': 'AI·콘텐츠', 'work-reviews': '부업 후기',
};

export const config = { path: ['/api/loop-placements/:placement','/api/loop-placements/:placement/:id','/api/loop-operator','/api/loop-categories','/api/loop-post-banners','/api/loop-post-banners/:id','/api/loop-activity','/api/loop-post-reports','/api/loop-scheduled-posts','/api/loop-scheduled-posts/:id','/api/public-posts','/api/public-posts/:id','/api/public-posts/:id/discussion','/api/public-posts/:id/video','/api/public-posts/:id/photo','/api/public-posts/:id/photo/:file','/api/public-posts/:id/video/:file','/api/public-posts/:id/manage','/api/public-samples/:id','/api/public-samples/:id/discussion','/live-posts','/live-posts/:id','/live-sitemap.xml','/loop-sitemap-index.xml'] };
let videoStorage;
export default (request, context) => {
  const production = context.deploy?.context === 'production';
  const name = production ? 'loop-public-posts' : 'loop-preview-posts-'+(context.deploy?.id||'local');
  const canonical = production ? (process.env.NEXT_PUBLIC_SITE_URL||process.env.URL) : undefined;
  if (production) videoStorage ??= postVideoStorage();
  const operator = production ? configuredLoopOperator(process.env) : undefined;
  return handlerFor(getStore({ name, consistency:'strong' }), boardPolicy, canonical, operator?.secret,
    operator ? { video: videoStorage, member: getLoopMember, operatorLogin:operator.username, operatorPassword:operator.password } : undefined)(request);
};
