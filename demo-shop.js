(() => {
  const I = window.MUSUBU_I18N;
  const shop = window.MUSUBU_SHOPS.find(s => s.shop_id === new URLSearchParams(location.search).get('shop'));
  function render() {
    if (!shop) { I.message(document.getElementById('description'), 'notFound'); return; }
    const view = I.shopView(shop);
    const back=document.querySelector('[data-local-link]');back.href='index.html?region='+shop.region+'&lang='+I.lang+'#'+(shop.region==='fukuoka'?'fukuoka-':'')+'shops';
    document.getElementById('name').textContent = view.name;
    const photo = document.getElementById('photo'); photo.hidden = false; if(shop.reference_photo){let note=document.getElementById('referenceNote');if(!note){note=document.createElement('p');note.id='referenceNote';photo.after(note);}I.message(note,'referencePhoto');}
    if (!photo.getAttribute('src')) photo.src = shop.image_url;
    let credit=document.getElementById('referenceCredits');if(!credit){credit=document.createElement('p');credit.id='referenceCredits';(document.getElementById('referenceNote')||photo).after(credit);}credit.replaceChildren();const c=shop.photo_credit;credit.hidden=!c;if(c){const a=document.createElement('a'),l=document.createElement('a');a.href=c.source;l.href=c.license_url;for(const link of [a,l]){link.target='_blank';link.rel='noopener noreferrer';}a.textContent=I.lang==='ja'?'原典':I.lang==='en'?'Original source':'원본 출처';l.textContent=c.license;credit.append(document.createTextNode(c.author+' · Pexels · '),a,document.createTextNode(' · '),l);}
    photo.onerror = () => { photo.onerror = null; photo.src = shop.image_fallback || 'assets/shop-placeholder.svg'; };
    document.getElementById('description').textContent = view.description;
    I.message(document.getElementById('hours'), 'demoHours', {hours:view.business_hours});
    const list = document.getElementById('products'); list.replaceChildren();
    view.products.forEach(p => { const li=document.createElement('li'); li.textContent=p.name+' · '+p.price; list.append(li); });
  }
  render(); document.addEventListener('musubu:languagechange',render);
})();
