import { curatedShorts, seoulDay, youtubeId } from '/loop-shorts-data.mjs';

let dayRequest;

function dailyFeed(day) {
  if (dayRequest?.day !== day || dayRequest.expires <= Date.now()) {
    const data = fetch('/api/loop-shorts').then(async response => {
      if (!response.ok) return null;
      const feed = await response.json();
      return feed.day===day && Array.isArray(feed.items) && feed.items.length===3
        && feed.items.every(item=>youtubeId.test(item.id)) ? feed : null;
    }).catch(() => null);
    dayRequest = { day, expires:Date.now()+180000, data };
  }
  return dayRequest.data;
}

export function homeShorts({ node, button, openDialog, dialog }) {
  const day = seoulDay();
  const section = node('section','','loop-shorts');
  section.setAttribute('aria-labelledby','loop-shorts-heading');
  const header = node('div','','loop-shorts-head');
  const heading = node('h2','오늘의 쇼츠');
  heading.id = 'loop-shorts-heading';
  header.append(heading,node('span','YouTube'));
  const grid = node('div','','loop-shorts-grid');
  section.append(header,grid);

  function play(item) {
    const wrap = node('div','','loop-shorts-player');
    const frame = node('iframe');
    frame.title = item.title;
    frame.src = 'https://www.youtube-nocookie.com/embed/'+item.id+'?autoplay=1&playsinline=1';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    wrap.append(frame);
    const original = node('a','YouTube에서 보기','loop-shorts-original');
    original.href = 'https://www.youtube.com/shorts/'+item.id;
    original.target = '_blank';
    original.rel = 'noopener noreferrer';
    dialog.classList.add('loop-shorts-dialog');
    dialog.addEventListener('close', () => {
      frame.remove();
      dialog.classList.remove('loop-shorts-dialog');
    }, { once:true });
    openDialog(item.title,[wrap,original],[]);
  }

  function draw(items) {
    grid.replaceChildren(...items.map(item => {
      const card = button('',()=>play(item),'loop-shorts-card');
      const thumbnail = node('div','','loop-shorts-thumb');
      const img = node('img');
      img.src = 'https://i.ytimg.com/vi/'+item.id+'/hqdefault.jpg';
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error',()=>img.remove(),{once:true});
      const playIcon = node('span','','loop-shorts-play');
      playIcon.setAttribute('aria-hidden','true');
      thumbnail.append(img,playIcon);
      const copy = node('div','','loop-shorts-copy');
      copy.append(node('span',item.topic,'loop-shorts-topic'),node('strong',item.title),node('span',item.channel,'loop-shorts-channel'));
      card.append(thumbnail,copy);
      return card;
    }));
  }

  const curated = curatedShorts(day);
  draw(curated);
  dailyFeed(day).then(feed => {
    if (section.isConnected && !dialog.open && feed && feed.items.some((item,index)=>item.id!==curated[index].id)) draw(feed.items);
  });
  return section;
}
