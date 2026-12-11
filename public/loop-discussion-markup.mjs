export function discussionMarkup({ likes = 0, dislikes = 0, commentCount = 0, views = 0 } = {}, useAnchor = true, postBanner = '') {
  const commentMetric = '<span class="loop-comment-icon" aria-hidden="true"></span> 댓글 <strong data-count="commentCount">'+commentCount+'</strong>';
  return '<div class="loop-metrics" aria-label="게시글 반응">'
    +'<button type="button" class="loop-metric like-post" data-vote="like"><span aria-hidden="true">♡</span> 공감 <strong data-count="likes">'+likes+'</strong></button>'
    +'<button type="button" class="loop-metric dislike-post" data-vote="dislike" aria-pressed="false"><span aria-hidden="true">↓</span> 비추천 <strong data-count="dislikes">'+dislikes+'</strong></button>'
    +(useAnchor?'<a class="loop-metric" href="#comments">'+commentMetric+'</a>':'<button type="button" class="loop-metric" data-jump-comments>'+commentMetric+'</button>')
    +'<span class="loop-metric"><span class="loop-view-icon" aria-hidden="true"></span> 조회 <strong data-count="views">'+views+'</strong></span></div>'
    +'<p class="loop-feedback" role="status"></p>'
    +postBanner
    +'<section id="comments" class="loop-comments" aria-labelledby="comment-heading">'
    +'<div class="loop-comments-heading"><h2 id="comment-heading">댓글 <span data-count="commentCount">'+commentCount+'</span></h2>'
    +'<label>정렬 <select data-comment-sort><option value="oldest">등록순</option><option value="newest">최신순</option><option value="popular">공감순</option></select></label></div>'
    +'<div class="comment-list" data-comment-list></div><div data-comment-form></div>'
    +'<noscript>댓글을 보거나 남기려면 자바스크립트를 켜 주세요.</noscript></section>';
}

export function postActionMarkup({url, id, target=id, author=false}={}) {
  const attribute=value=>String(value||'').replace(/[&"<>]/g,char=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[char]));
  const owner=id?'<a data-author-action'+(author?'':' hidden')+' href="/loop.html#manage-post/'+attribute(id)+'/edit">수정</a>'
    +'<a data-author-action class="post-action-danger"'+(author?'':' hidden')+' href="/loop.html#manage-post/'+attribute(id)+'/delete">삭제</a>':'';
  return '<details class="post-action-menu" data-post-actions><summary aria-label="게시글 더보기">···</summary><div class="post-action-options">'
    +'<button type="button" data-copy-url="'+attribute(url)+'">URL 복사</button>'+owner
    +(target?'<button type="button" class="post-action-danger" data-report-post="'+attribute(target)+'">신고하기</button>':'')
    +'<button type="button" data-hide-post>숨기기</button></div></details>';
}
