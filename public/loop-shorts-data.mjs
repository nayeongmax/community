const videos = [
  ['육아', [
    ['lpVntES5wsM', '종이컵 팽이 만들기', '꼬미쌤TV'],
    ['h943qHIcweY', '입소상담 체크리스트와 준비서류', '리니쭈니_육아정리노트'],
    ['sdHAkuT0LAA', '과학 놀이로 무지개 다리 만들기', '아트꼼'],
    ['CTYPcVU91bg', '어린이집 등원 가방 체크리스트', '또맘언니'],
    ['yLcIZtYlPdo', '자석 블록으로 미니 축구 놀이', '우파루파맘'],
    ['SCleJaDljxA', '아이와 종이비행기 날리기', '하루와 유니네'],
    ['hM1i5ROFx1E', '종이컵과 풍선으로 열기구 만들기', '허둥지둥아빠'],
    ['mDx27P4XoPw', '채은맘의 집콕놀이', '채니채니'],
    ['Ig0VR5uVeQI', '집에서 해보는 과학 놀이', '주니코코'],
    ['dOn2PrQlshM', '어린이집 준비물 챙기는 날', '지아무드'],
    ['B-YZGYHdlIQ', '집에서 쉽게 하는 유아 놀이 세 가지', "O'velu"],
    ['PNH30nPZZZY', '아이와 함께하는 집콕놀이', '어부바 홈스튜디오'],
  ]],
  ['재택·프리랜서', [
    ['ULw7ebhee2U', '첫 외주 견적, 시간보다 먼저 보는 것', 'AI부업노트'],
    ['tBdAIgvkipY', '프리랜서 번역가의 하루', '언어의 온도'],
    ['VBiRYk3wCxU', '투잡 프리랜서의 하루', '졍냥'],
    ['g7zJHW4QQGI', '프리랜서 작업 단가 정하기', '은지 Eunji Illustration'],
    ['gOkowyHb-Iw', '외주 견적서에 넣을 작업 범위 3줄', '대표님몰래수익화'],
    ['M26ThMRNEww', '프리랜서 번역가의 주말', '언어의 온도'],
    ['4D11K7FCqmY', '재택 프리랜서 영상 번역가의 일', '바유의 티노트'],
  ]],
  ['AI·콘텐츠', [
    ['op4-N3VH6aA', '캡컷 자동 자막을 만드는 두 가지 방법', '까망'],
    ['aFKqr_s2tq0', '챗GPT와 캡컷으로 영상 편집 자동화', '맘디 momdi'],
    ['Yl4ON-dOYnY', '캡컷 모바일 자막의 스타일과 효과', '편집해드려요'],
    ['-tVgP1tZvcw', '캡컷 자막 한 번에 넣고 수정하기', '꿈빛윤쓰맘'],
    ['whOHsQ2OTaU', '캡컷 자막을 깔끔하게 보이게 하는 법', '꿈빛윤쓰맘'],
  ]],
];

export const shortsGroups = { parent:'육아', work:'부업' };
export const shortsSlots = 3;
export const youtubeId = /^[a-zA-Z0-9_-]{11}$/;
const carVideos = [
  ['enPruCx2pZE','타이어 공기압 확인하기','쓸모한컷'],
  ['cTgr1iSIs24','평생 정답인 줄 알았던 자동차 관리 오답 6가지','인생알림장'],
  ['KDwacqHYA40','아이오닉 5 N 최초 공개 하이라이트','현대자동차그룹(HYUNDAI)'],
  ['0dwh7JBfl5Y','다재다능한 매력, The Kia EV3','현대자동차그룹(HYUNDAI)'],
  ['_66M2XoeKUg','초보 운전자를 위한 자동차 관리 팁 5가지','사물 탐구 생활'],
];
const travelVideos = [
  ['AFOshAbGRfs','부산 광안리의 밤','Korea Local Explorer'],
  ['wm0lltcIGx8','울릉도·관음도·독도 여행','너울의창'],
  ['PP1bVgIGsgY','영주 소백산자락길과 소수서원','너울의창'],
  ['jof61kvHT80','국립경주박물관 미리보기','국립경주박물관'],
];

export const shortsGroupFor = section => section==='parenting'?'parent':section==='side-work'?'work':section;

export function categoryShortsGroups(sections) {
  return Object.fromEntries([...Object.entries(shortsGroups), ...sections.map(([name,id])=>[shortsGroupFor(id),name])]);
}

export function curatedCategoryShorts(day, group, name) {
  if(Object.hasOwn(shortsGroups,group))return curatedShorts(day).filter(item=>item.group===group);
  const choices=/여행|관광/.test(name)?travelVideos:
    /자동차|차량|모빌리티|국내차|수입차|전기차/.test(name)?carVideos:[];
  if(!choices.length)return [];
  const dayIndex=Date.parse(day+'T00:00:00Z')/86400000;
  const first=((dayIndex*shortsSlots)%choices.length+choices.length)%choices.length;
  return Array.from({length:choices.length},(_,index)=>{
    const [id,title,channel]=choices[(first+index)%choices.length];
    return {id,title,channel,group,topic:name};
  });
}

export function seoulDay(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}

export function curatedShorts(day) {
  const dayIndex = Date.parse(day + 'T00:00:00Z') / 86400000;
  const groups = { parent:[], work:[] };
  for (const [topic,choices] of videos) {
    const group = topic==='육아'?'parent':'work';
    groups[group].push(...choices.map(([id,title,channel])=>({id,topic,title,channel,group})));
  }
  return Object.values(groups).flatMap(choices=>{
    const offset = ((dayIndex % (choices.length/shortsSlots)) + choices.length/shortsSlots) % (choices.length/shortsSlots);
    return choices.slice(offset*shortsSlots,(offset+1)*shortsSlots);
  });
}
