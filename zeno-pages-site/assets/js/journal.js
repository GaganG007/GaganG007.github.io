(() => {
  const posts = window.ZENO_JOURNAL || [];
  const list = document.querySelector('[data-journal-list]');
  const articleHost = document.querySelector('[data-journal-article]');
  const root = document.body.dataset.root || '';
  const dateFmt = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});
  if (list) {
    list.innerHTML = posts.map(post => `
      <article class="article-card reveal">
        <a href="post.html?slug=${encodeURIComponent(post.slug)}" aria-label="Read ${post.title}">
          <div class="article-art"><img src="${post.featuredImage}" alt="${post.title}" loading="lazy"></div>
          <div class="article-copy"><span class="small-label">${post.categories[0]} · ${dateFmt(post.publishDate)}</span><h3>${post.title}</h3><p>${post.excerpt}</p><span class="text-link">Read article ↗</span></div>
        </a>
      </article>`).join('');
    document.querySelectorAll('.article-card.reveal').forEach(el => requestAnimationFrame(()=>el.classList.add('is-visible')));
  }
  if (articleHost) {
    const slug = new URLSearchParams(location.search).get('slug');
    const post = posts.find(item => item.slug === slug);
    if (!post) {
      articleHost.innerHTML = '<div class="container article-body"><p class="eyebrow">Journal</p><h1 class="display" style="font-size:clamp(3rem,8vw,6rem)">Story not found.</h1><p class="muted">That article may have moved. Return to the journal to explore the latest entries.</p><a class="btn" href="index.html">Back to journal</a></div>';
      return;
    }
    document.title = post.seoTitle;
    const desc = document.querySelector('meta[name="description"]'); if(desc) desc.content = post.metaDescription;
    const ogTitle = document.querySelector('meta[property="og:title"]'); if(ogTitle) ogTitle.content = post.seoTitle;
    const ogDesc = document.querySelector('meta[property="og:description"]'); if(ogDesc) ogDesc.content = post.metaDescription;
    const ogImage = document.querySelector('meta[property="og:image"]'); if(ogImage) ogImage.content = new URL(post.featuredImage,location.href).href;
    const twitterImage = document.querySelector('meta[name="twitter:image"]'); if(twitterImage) twitterImage.content = new URL(post.featuredImage,location.href).href;
    const sections = post.article.map(item => item.type === 'h2' ? `<h2>${item.text}</h2>` : `<p>${item.text}</p>`).join('');
    const schema = {"@context":"https://schema.org","@type":"BlogPosting","headline":post.title,"description":post.metaDescription,"datePublished":post.publishDate,"author":{"@type":"Organization","name":post.author}};
    const script = document.createElement('script'); script.type='application/ld+json'; script.textContent=JSON.stringify(schema); document.head.appendChild(script);
    articleHost.innerHTML = `
      <section class="page-hero"><div class="container"><span class="eyebrow">${post.categories.join(' / ')}</span><h1>${post.title}</h1><p>${post.excerpt}</p><div class="small-label">${post.author} · ${dateFmt(post.publishDate)}</div></div></section>
      <section class="section"><div class="article-body"><img src="${post.featuredImage}" alt="${post.title}" style="width:100%;height:auto;max-height:440px;object-fit:cover;border-radius:18px;margin-bottom:40px"/><div>${sections}</div><div class="divider"></div><a class="text-link" href="index.html">← Back to journal</a></div></section>`;
  }
})();
