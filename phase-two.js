(() => {
'use strict';
const I=window.MUSUBU_I18N,X=window.MUSUBU_EXPLORE,A=window.MUSUBU_SHOP_APP,U=window.MUSUBU_PHASE_ONE,$=id=>document.getElementById(id),t=(k,v)=>I.t(k,v);
const make=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls||'';if(text)e.textContent=text;return e;};
let stats=[];
function icon(kind){if(kind==='pin')return U.icon('pin');const s=U.icon('pin');s.querySelector('path').setAttribute('d',kind==='share'?'M12 16V3m-4 4 4-4 4 4M5 11H3v10h18V11h-2':'m21 3-7 18-4-7-7-4 18-7Zm0 0L10 14');return s;}
function managementIcon(kind){
 const svg=U.icon('pin');
 svg.querySelector('path').setAttribute('d',kind==='edit'?'M4 16 16 4l4 4L8 20l-5 1z M14 6l4 4':'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7');
 return svg;
}
function button(key,fn,shape){const b=make('button','p2-button');b.type='button';b.dataset.p2label=key;if(shape)b.append(icon(shape));b.append(make('span','',t(key)));b.setAttribute('aria-label',t(key));b.onclick=fn;return b;}
function photos(p){if((p.region==='nonsan'||p.region==='fukuoka')&&(p.kind==='official'||p.photoReference)&&Array.isArray(p.photos)&&p.photos.length&&p.photos.every(x=>Object.hasOwn(licensedPhotoCredits,x)))return [...new Set(p.photos)];const story=p.story_key&&$('story-'+p.story_key);return [...new Set([p.image_url,p.photo_url,...(Array.isArray(p.photos)?p.photos.filter(x=>typeof x==='string'):[]),...(story?[...story.querySelectorAll('img')].map(x=>x.getAttribute('src')):[])].filter(x=>typeof x==='string'&&/^(https?:\/\/|assets\/)/.test(x)))];}
/* Individual photo attribution for KOGL type 1 public works. */
const placePhotoCredits=new Map([["https://devin.aks.ac.kr/image/90948966-f1fd-477a-9633-0cba2c6b29d0?preset=orig",{"title":"논산 관촉사 석등 후측면","source":"https://encykorea.aks.ac.kr/Article/E0005025"}],["https://devin.aks.ac.kr/image/f0630c16-4390-41df-9057-81cd46c51f8c?preset=orig",{"title":"논산 개태사 전경","source":"https://encykorea.aks.ac.kr/Article/E0001741"}],["https://devin.aks.ac.kr/image/41d7931f-93fb-41a3-8c56-272ec8f92713?preset=orig",{"title":"논산 쌍계사 대웅전 정측면","source":"https://encykorea.aks.ac.kr/Article/E0034081"}]]);
const licensedPhotoCredits={"assets/donam-seowon.jpg":{"title":"Donam Seowon","author":"Ryuch","license":"CC BY-SA 3.0","source":"https://commons.wikimedia.org/wiki/File:Donam_Seowon.jpg","licenseLinks":[["CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/0/05/Donam_Seowon.jpg","original_sha256":"02ecfdd4c265582d4fffcbee73202a1862594020773c66dfdf0981f6d8cbb928","published_sha256":"91e13f20651e776eee753984886a082da7c96d3286986c925c6e0018c34e4161","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/map-thumbs/donam-seowon.webp":{"title":"Donam Seowon","author":"Ryuch","license":"CC BY-SA 3.0","source":"https://commons.wikimedia.org/wiki/File:Donam_Seowon.jpg","licenseLinks":[["CC BY-SA 3.0","https://creativecommons.org/licenses/by-sa/3.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/0/05/Donam_Seowon.jpg","original_sha256":"02ecfdd4c265582d4fffcbee73202a1862594020773c66dfdf0981f6d8cbb928","published_sha256":"e934162617a04bda91cd10846ff9c7102a1e5860881a5c8842b64e400faa2abe","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/tapjeongho.jpg":{"title":"탑정호 출렁다리 (1)","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=7f45afe4be1f1c0567a369ebaa079146","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=7f45afe4be1f1c0567a369ebaa079146&file_id=187983&dlgt=N","original_sha256":"e9ff40b5a6f4acd43fdd7a44788508dd1d05564f04098ef934020bfe2446d14e","published_sha256":"a6ac29a298835396f316fee527e2f4a3ce394a19e9c266c2d116557423b0eb05","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/map-thumbs/tapjeongho.webp":{"title":"탑정호 출렁다리 (1)","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=7f45afe4be1f1c0567a369ebaa079146","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=7f45afe4be1f1c0567a369ebaa079146&file_id=187983&dlgt=N","original_sha256":"e9ff40b5a6f4acd43fdd7a44788508dd1d05564f04098ef934020bfe2446d14e","published_sha256":"76987ca8b9ca85094b4a4584a7e2162107ad51b03f5e5ba3968075bacc9d099e","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/gaetaesa-1.jpg":{"title":"철확","author":"Trainholic","license":"CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:Iron_Pot_of_Gaetaesa_Temple.jpg","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/c/c6/Iron_Pot_of_Gaetaesa_Temple.jpg","original_sha256":"c5904bf78adf1e7905152a65a4b7549aaf31e9f88a9bdac7e2cca3810904fd4e","published_sha256":"0002d891ee6965e470aaa6b5876eb0ce9a234b98976408ec99b8b02a8d9d0c28","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/gwanchoksa-1.jpg":{"title":"미륵보살입상과 석등","author":"G41rn8","license":"CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:Gwanchoksa_-_Maitreya_IMG_20160928_034411.jpg","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/e/ec/Gwanchoksa_-_Maitreya_IMG_20160928_034411.jpg","original_sha256":"a4c5826513829a5ec38829a6b67c870090b3f8b79758a04af4a60641838345ac","published_sha256":"9f495d2a69b510eeceb80bd620e5714dec5b08cef2cfb32c04d14715ce6f362f","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/gwanchoksa-2.jpg":{"title":"대웅전","author":"G41rn8","license":"CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:Gwanchoksa_-_Main_Hall_IMG_20160928_033251.jpg","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/d/d5/Gwanchoksa_-_Main_Hall_IMG_20160928_033251.jpg","original_sha256":"2256a0b0fdb81d9f5cfe89fafb6dd34fe02b4493bcd02f2bc9fca2b9be0e1406","published_sha256":"7c010cc951940d85e7a89596b0976c2f891a7f1c38e2c83f21ddf4709a2bedd9","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/gwanchoksa-3.jpg":{"title":"사찰 마당","author":"G41rn8","license":"CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:Gwanchoksa_-_Courtyard_IMG_20160928_035626.jpg","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/4/48/Gwanchoksa_-_Courtyard_IMG_20160928_035626.jpg","original_sha256":"ce38ac0861f33937184e95ec47d340b35624aba1cd059f6ea1e9fe2e46c68d47","published_sha256":"4e1ab6c13d2d7ebf6d579e9029a00558fe37d7df186333084f7792226b6d25c8","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/onbit-forest-1.jpg":{"title":"온빛 자연 휴양림 전경 1","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=V&site_dvs_cd=media&menu_dvs_cd=0301&code=media_sub0304&no=c09d80a052deca4db0da1fe999efc362&group_at=media_sub0301","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=IMG&site_dvs_cd=media&code=media_sub0304&no=c09d80a052deca4db0da1fe999efc362&file_id=127275&dlgt=N","original_sha256":"b75a042a24b046c775bef9bcfd676b1029e78b77af9a7b1b1d5e1b6ffa4535de","published_sha256":"27c4420dc7b9dab4a87c750356465af6a7941fd394a1b2d1a2907cca4b0623a3","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/onbit-forest-2.jpg":{"title":"온빛 자연 휴양림 전경 2","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=V&site_dvs_cd=media&menu_dvs_cd=0301&code=media_sub0304&no=c09d80a052deca4db0da1fe999efc362&group_at=media_sub0301","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=IMG&site_dvs_cd=media&code=media_sub0304&no=c09d80a052deca4db0da1fe999efc362&file_id=127276&dlgt=N","original_sha256":"5ba0a2f74607959940f2e5fae49acf5889eb113b3f93e5a541c3f7eaa328fb99","published_sha256":"e4ff121a1f6c6a8e3ac52e512eedaecc6eb1422b9c436835409b40e7bd2b4230","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/onbit-forest-3.jpg":{"title":"온빛 자연 휴양림 전경 3","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=V&site_dvs_cd=media&menu_dvs_cd=0301&code=media_sub0304&no=c09d80a052deca4db0da1fe999efc362&group_at=media_sub0301","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=IMG&site_dvs_cd=media&code=media_sub0304&no=c09d80a052deca4db0da1fe999efc362&file_id=127277&dlgt=N","original_sha256":"c9f4ff132a49828d906cc361398ed8f0b6f6a7cb834b7b90ad9b47c48fe16c7c","published_sha256":"b00c7dae6274d0f4298a8368a918ff5d827b94ac2ab2eb49adddb415026b1044","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/ssanggyesa-1.jpg":{"title":"대웅전 측면","author":"문화재청","license":"공공누리 제1유형 / CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:%EB%85%BC%EC%82%B0_%EC%8C%8D%EA%B3%84%EC%82%AC_%EB%8C%80%EC%9B%85%EC%A0%84_01.jpg","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"],["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/2/22/%EB%85%BC%EC%82%B0_%EC%8C%8D%EA%B3%84%EC%82%AC_%EB%8C%80%EC%9B%85%EC%A0%84_01.jpg","original_sha256":"c8bd72297a459deca2dc9a89629fd9b16e9e0c33b97f5ae9702edb84c1e479df","published_sha256":"33d4d5353c8548dd64f34a02fa34b906ef0ab8379c7b788aafadda3b2be756a0","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/ssanggyesa-2.jpg":{"title":"대웅전 내부 목조 장식","author":"문화재청","license":"공공누리 제1유형 / CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:%EB%85%BC%EC%82%B0_%EC%8C%8D%EA%B3%84%EC%82%AC_%EB%8C%80%EC%9B%85%EC%A0%84_02.jpg","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"],["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/"]],"original":"https://upload.wikimedia.org/wikipedia/commons/d/d5/%EB%85%BC%EC%82%B0_%EC%8C%8D%EA%B3%84%EC%82%AC_%EB%8C%80%EC%9B%85%EC%A0%84_02.jpg","original_sha256":"c5cc97c94f5f61c0a2c9279236b48792ece3cf90de63de9e6e7bd3bae3917639","published_sha256":"3d41ff154b6eed84a250dbbae6f591717b1840d2c7f03df4d6298ba247228230","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/ssanggyesa-3.jpg":{"title":"대웅전 꽃무늬 문살","author":"국가유산청 국가유산포털","license":"공공누리 제1유형","source":"https://www.heritage.go.kr/heri/cul/imgHeritage.do?ccimId=1617755&ccbaKdcd=12&ccbaAsno=0004080000000&ccbaCtcd=34","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.heritage.go.kr/unisearch/images/treasure/1617755.jpg","original_sha256":"46a9ec5ab6d4e921757ee7eabdd8dd3645fff340a4a0d21ffeb4a113cd688b26","published_sha256":"7d9d0103dad1c6513ba5fb858f152373538733aee56e21b2f6e85f39345d26f6","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/sunshine-land-1.jpg":{"title":"선샤인 랜드 풍경 2","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=V&site_dvs_cd=media&menu_dvs_cd=0301&code=media_sub0303&no=9a4de0a0bae501f0ef735d128308c510&group_at=media_sub0301","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=IMG&site_dvs_cd=media&code=media_sub0303&no=9a4de0a0bae501f0ef735d128308c510&file_id=132996&dlgt=N","original_sha256":"f58deffe2a35fa072201b72c253d13721ffd57ad6b824336b3f66a9039a013c4","published_sha256":"929a00ed70ef2e0421638f24963e4ee480aaae70d5b2abfd3b2d639c4ec31a6f","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/sunshine-land-2.jpg":{"title":"선샤인 랜드 풍경 1","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=V&site_dvs_cd=media&menu_dvs_cd=0301&code=media_sub0303&no=9a4de0a0bae501f0ef735d128308c510&group_at=media_sub0301","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=IMG&site_dvs_cd=media&code=media_sub0303&no=9a4de0a0bae501f0ef735d128308c510&file_id=132995&dlgt=N","original_sha256":"73686e132ca77e19949bd828d6fe8136b70a4c36e4c0b3234a48f15d5889a1d4","published_sha256":"24a286ba87c2449550a7743ef4ccab26e5de8e7b7b99ec7eadead782765e9143","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/sunshine-land-3.jpg":{"title":"선샤인 랜드 풍경 3","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=V&site_dvs_cd=media&menu_dvs_cd=0301&code=media_sub0303&no=9a4de0a0bae501f0ef735d128308c510&group_at=media_sub0301","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/media/html/sub03/0301.html?mode=IMG&site_dvs_cd=media&code=media_sub0303&no=9a4de0a0bae501f0ef735d128308c510&file_id=132997&dlgt=N","original_sha256":"b8a575882892c6396b315804a2c63deae10454e169517d11f21284d209f7ad20","published_sha256":"883f0330e6a1cb99eae82dfc47cb05009f87ce990778df5e56a08e4b2ddaad76","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/gyeonhwon-tomb-1.jpg":{"title":"전 견훤묘","author":"한국학중앙연구원·김연삼","license":"공공누리 제1유형","source":"https://commons.wikimedia.org/wiki/File:%EC%A0%84_%EA%B2%AC%ED%9B%A4%EB%AC%98.jpg","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://upload.wikimedia.org/wikipedia/commons/0/0c/%EC%A0%84_%EA%B2%AC%ED%9B%A4%EB%AC%98.jpg","original_sha256":"a979ee510024c1ef59b92802078ee317a8a1cfc195f2464411ddaae5d152a3e2","published_sha256":"96edd1dc6e553b21046f48c3e555690811c10d0fc382fd95e77580298f02a56a","changes":"Resized if needed, JPEG re-encoded; responsive display may crop. Map thumbnail resized/WebP encoded where applicable."},"assets/nonsan-photos/final-donam-226595.jpg":{"title":"배롱나무 아래 경내","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=c137a25b8b9f8941c9a76c67f8d8615c","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=c137a25b8b9f8941c9a76c67f8d8615c&file_id=226595&dlgt=N","media_id":"226595","original_sha256":"4b74e38ce914ff5acbf407a65485e1f8d707540e6e063aad1e3300440f690f01","published_sha256":"96eea13c543d62d4aeeb662892e8087dae58e61ab1746c5b3948dd8c8bf1b033","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.24,"year":"2026 (EXIF)"},"assets/map-thumbs/final-donam-226595.webp":{"title":"배롱나무 아래 경내","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=c137a25b8b9f8941c9a76c67f8d8615c","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=c137a25b8b9f8941c9a76c67f8d8615c&file_id=226595&dlgt=N","media_id":"226595","original_sha256":"4b74e38ce914ff5acbf407a65485e1f8d707540e6e063aad1e3300440f690f01","published_sha256":"a2f86c432423fed420c781e67d0b31a86271cd115299c7285d6a4bb44898c8e6","changes":"Resized to max 480px, WebP encoded for map thumbnail; responsive display may crop.","crop_vertical_anchor":0.24,"year":"2026 (EXIF)"},"assets/nonsan-photos/final-donam-226596.jpg":{"title":"누마루에서 본 배롱나무","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=c137a25b8b9f8941c9a76c67f8d8615c","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=c137a25b8b9f8941c9a76c67f8d8615c&file_id=226596&dlgt=N","media_id":"226596","original_sha256":"e7a7b7ea005d1a91bee74b3be0725a8925379c13e70765505b803420a0a88184","published_sha256":"4e637224a3a120104f9d182b58d53aafac8c727f402d03fb0d0c271fdf5fae9f","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.42,"year":"2026 (EXIF)"},"assets/nonsan-photos/final-sunshine-235074.jpg":{"title":"근대 거리와 시계탑","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=763e7a24153495a2f0d109a03e0d5f0d","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=763e7a24153495a2f0d109a03e0d5f0d&file_id=235074&dlgt=N","media_id":"235074","original_sha256":"c8f9fba6588907ca2e897d6544ef3a05e104aa47a70c7f95494dfd0d45a86671","published_sha256":"8619810a5da1078ce0d9ed06a031df79239b2d5a3d31a5dc1c86e8b016e6f97e","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.3,"year":"2026 (EXIF)"},"assets/nonsan-photos/final-sunshine-235071.jpg":{"title":"근대 상점가 전경","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=763e7a24153495a2f0d109a03e0d5f0d","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=763e7a24153495a2f0d109a03e0d5f0d&file_id=235071&dlgt=N","media_id":"235071","original_sha256":"f97bbd7db04191de87449270160dd0f6267945d4de0ef65d42567fb4ab86be57","published_sha256":"daf1cd49f6474f6ca27ac48a500353e50511ecef0ba4a6dc1062e03e050037f8","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.32,"year":"2026 (EXIF)"},"assets/nonsan-photos/final-sunshine-235073.jpg":{"title":"근대 골목과 목조 상점","author":"논산시청","license":"공공누리 제1유형","source":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=V&no=763e7a24153495a2f0d109a03e0d5f0d","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.nonsan.go.kr/kor/html/sub03/030106.html?mode=D&no=763e7a24153495a2f0d109a03e0d5f0d&file_id=235073&dlgt=N","media_id":"235073","original_sha256":"2b0054c05d2e4fd7b9209073652061fe876e705d86be1695fb84868114e9ee71","published_sha256":"ac8beb3a9acf35f4d8c50515f3649ae477e4c7e3040937d2324f7ee01be49284","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.42,"year":"2026 (EXIF)"},"assets/nonsan-photos/final-ssanggyesa-c4a8dac5.jpg":{"title":"전각과 산세가 보이는 경내","author":"한국학중앙연구원","license":"공공누리 제1유형","source":"https://encykorea.aks.ac.kr/Media/Search?query=%EB%85%BC%EC%82%B0%20%EC%8C%8D%EA%B3%84%EC%82%AC%20%EC%A0%84%EA%B2%BD","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://encykorea.aks.ac.kr/Media/Download","media_id":"c4a8dac5-e2d2-4606-8084-5cd630ef1d16","original_sha256":"88c8a7a81910e0acb4c37303c44a55bd0f8b459f1ef94465c5fb801eab595641","published_sha256":"7862c6699c6d956b24eefb3af9e09849a2ed00f16758de6790ad4912253fc79c","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.43,"year":"1997"},"assets/nonsan-photos/final-gwanchoksa-10001555.jpg":{"title":"미륵보살입상과 미륵전","author":"국가유산청","license":"공공누리 제1유형","source":"https://www.heritage.go.kr/heri/cul/imgHeritage.do?ccimId=10001555&ccbaKdcd=11&ccbaAsno=0003230000000&ccbaCtcd=34","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.heritage.go.kr/unisearch/images/national_treasure/2025032110005100.jpg","media_id":"10001555","original_sha256":"2fb796d216d62f22620fb7aabd224a5592930c2798f27eafcc8ae117535a56a0","published_sha256":"4e629228463412ff61321cd02a08efabb61b0a114deecf04afeebef594369c7e","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.55,"year":"2024 (기관 및 EXIF)"},"assets/nonsan-photos/final-gwanchoksa-10001564.jpg":{"title":"미륵보살입상과 석등·배례석","author":"국가유산청","license":"공공누리 제1유형","source":"https://www.heritage.go.kr/heri/cul/imgHeritage.do?ccimId=10001564&ccbaKdcd=11&ccbaAsno=0003230000000&ccbaCtcd=34","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://www.heritage.go.kr/unisearch/images/national_treasure/2025032110005601.jpg","media_id":"10001564","original_sha256":"8324209c721259f001d4f3a1a93e3672ec1719e970cd67912ddd4201bd862085","published_sha256":"2d178ade08644ad1fd47e05fd0e887e7c9ac3086a07297be1df49ac0f44d81eb","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.54,"year":"2024 (기관)"},"assets/nonsan-photos/final-gyeonhwon-82680345.jpg":{"title":"비석과 봉분 측면","author":"한국학중앙연구원","license":"공공누리 제1유형","source":"https://encykorea.aks.ac.kr/Media/Search?query=%EA%B2%AC%ED%9B%A4","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://encykorea.aks.ac.kr/Media/Download","media_id":"82680345-00a7-4b2d-a30d-e89d27e6ad02","original_sha256":"c3dd7b0ac6e094fbca4904bf39a375715d863e760019ff72e9e0b4bec5f01455","published_sha256":"3ba968ab771343a503c80144ee6a1589aa337aa2d62fc3fc5f5fae3de36ff807","changes":"Resized to max 1800px, JPEG re-encoded; responsive display may crop.","crop_vertical_anchor":0.46,"year":"1988년 이전"},"assets/nonsan-photos/final-gaetaesa-f0630c16.jpg":{"title":"논산 개태사 전경 (1997년)","author":"한국민족문화대백과사전 · 한국학중앙연구원","license":"공공누리 제1유형","source":"https://encykorea.aks.ac.kr/Article/E0001741","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://encykorea.aks.ac.kr/Media/Download","download_method":"Official download form POST with media ID","media_id":"f0630c16-4390-41df-9057-81cd46c51f8c","original_sha256":"4581ee352251506e51a8b5eb0044904208fede29e3dd93eb107210e15830f039","published_sha256":"ba0c25b1c51b88d827e0dc2f35f34ca9cf1d7d1d48ac74f19b2f0b6f3a08332b","year":"1997","crop_vertical_anchor":0.48,"changes":"JPEG re-encoded, resized to max 1800px where necessary; responsive display may crop."},"assets/nonsan-photos/final-gaetaesa-402a7e34.jpg":{"title":"논산 개태사","author":"한국민족문화대백과사전 · 한국학중앙연구원","license":"공공누리 제1유형","source":"https://encykorea.aks.ac.kr/Article/E0001741","licenseLinks":[["공공누리 제1유형","https://www.kogl.or.kr/info/licenseType1.do"]],"original":"https://encykorea.aks.ac.kr/Media/Download","download_method":"Official download form POST with media ID","media_id":"402a7e34-1b7e-488a-91cd-53c34403b7bd","original_sha256":"ef2f8ddb8701f06c8fa37d2d70679a6c33e1a8d7524bb10a9f16d4d017f0e1e8","published_sha256":"9a79de2660aa83cd8dbd9cd410d73eb9bcc7f56b0e10f60674b26d100c415806","year":"미확인","crop_vertical_anchor":0.51,"changes":"JPEG re-encoded, resized to max 1800px where necessary; responsive display may crop."},"assets/fukuoka-photos/ohp-19.webp":{"title":"우키미도와 호수 반영","title_ja":"浮見堂と水面の反映","author":"Hirho · Wikimedia Commons","source_title":"Ōhori Park The S side of Ukimidō Ōhorikōen Chūō-ku Fukuoka 20260605 174625.jpg","source":"https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_The_S_side_of_Ukimid%C5%8D_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260605_174625.jpg","license":"CC BY 4.0","licenseLinks":[["CC BY 4.0","https://creativecommons.org/licenses/by/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/1/17/%C5%8Chori_Park_The_S_side_of_Ukimid%C5%8D_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260605_174625.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"74560b87b0d96e7a9d9a0b19f31137d7a4a18e5a9956fc1b4c98639292e46f80","published_sha256":"eb3e1130f5b3b9b4568cde57e2c8009ec02ec2dd9e2c3b701fa0c9324a4c0f9d","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY 4.0.","crop_vertical_anchor":0.37,"year":"2026","reference_label_ko":"","reference_label_ja":"","reference_label_en":"","credit_ko":"우키미도와 호수 반영 · 촬영 Hirho · Wikimedia Commons · CC BY 4.0 · https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_The_S_side_of_Ukimid%C5%8D_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260605_174625.jpg · https://creativecommons.org/licenses/by/4.0","credit_ja":"浮見堂と水面の反映｜撮影：Hirho｜Wikimedia Commons｜CC BY 4.0｜https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_The_S_side_of_Ukimid%C5%8D_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260605_174625.jpg｜https://creativecommons.org/licenses/by/4.0"},"assets/fukuoka-photos/ohl-09.webp":{"title":"호숫가 순환 산책로","title_ja":"池沿いの周遊路","author":"Hirho · Wikimedia Commons","source_title":"Ōhori Park Loop Path The path near Starbucks Coffee Fukuoka Ōhori Park Ōhorikōen Chūō-ku Fukuoka 20260514.jpg","source":"https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_Loop_Path_The_path_near_Starbucks_Coffee_Fukuoka_%C5%8Chori_Park_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260514.jpg","license":"CC BY 4.0","licenseLinks":[["CC BY 4.0","https://creativecommons.org/licenses/by/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/8/83/%C5%8Chori_Park_Loop_Path_The_path_near_Starbucks_Coffee_Fukuoka_%C5%8Chori_Park_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260514.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"98d4fcaa253b036617a1d246abb72f4b13735c2c8326d272d4bd5f4f7852f186","published_sha256":"1491518cedb968bf515bc328a0426e9157ac99278219fcc3d6073362efacf4fc","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY 4.0.","crop_vertical_anchor":0.53,"year":"2026","reference_label_ko":"","reference_label_ja":"","reference_label_en":"","credit_ko":"호숫가 순환 산책로 · 촬영 Hirho · Wikimedia Commons · CC BY 4.0 · https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_Loop_Path_The_path_near_Starbucks_Coffee_Fukuoka_%C5%8Chori_Park_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260514.jpg · https://creativecommons.org/licenses/by/4.0","credit_ja":"池沿いの周遊路｜撮影：Hirho｜Wikimedia Commons｜CC BY 4.0｜https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_Loop_Path_The_path_near_Starbucks_Coffee_Fukuoka_%C5%8Chori_Park_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260514.jpg｜https://creativecommons.org/licenses/by/4.0"},"assets/fukuoka-photos/ohlk-11.webp":{"title":"물결과 여름 구름","title_ja":"さざ波と夏の雲","author":"Hirho · Wikimedia Commons","source_title":"Ōhori Ike The ESE view from Donguri Kōen Ōhorikōen Chūō-ku Fukuoka 20260611.jpg","source":"https://commons.wikimedia.org/wiki/File:%C5%8Chori_Ike_The_ESE_view_from_Donguri_K%C5%8Den_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611.jpg","license":"CC BY 4.0","licenseLinks":[["CC BY 4.0","https://creativecommons.org/licenses/by/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/4/46/%C5%8Chori_Ike_The_ESE_view_from_Donguri_K%C5%8Den_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"da631fd2258dbffe5b6a290cbc6b226622a0c69bd1998accc5c112ff2f3c1f38","published_sha256":"6a9718845c8d7f0c0234e2add59ecca77c0349652a9fad5a32bbad6897907f4a","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY 4.0.","crop_vertical_anchor":0.48,"year":"2026","reference_label_ko":"","reference_label_ja":"","reference_label_en":"","credit_ko":"물결과 여름 구름 · 촬영 Hirho · Wikimedia Commons · CC BY 4.0 · https://commons.wikimedia.org/wiki/File:%C5%8Chori_Ike_The_ESE_view_from_Donguri_K%C5%8Den_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611.jpg · https://creativecommons.org/licenses/by/4.0","credit_ja":"さざ波と夏の雲｜撮影：Hirho｜Wikimedia Commons｜CC BY 4.0｜https://commons.wikimedia.org/wiki/File:%C5%8Chori_Ike_The_ESE_view_from_Donguri_K%C5%8Den_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611.jpg｜https://creativecommons.org/licenses/by/4.0"},"assets/fukuoka-photos/yt-09.webp":{"title":"유후다케와 온천마을 거리","title_ja":"由布岳と由布院温泉街","author":"そらみみ · Wikimedia Commons","source_title":"View of Mount Yufudake and Yufuin Onsen Street in front of Yufuin Station.JPG","source":"https://commons.wikimedia.org/wiki/File:View_of_Mount_Yufudake_and_Yufuin_Onsen_Street_in_front_of_Yufuin_Station.JPG","license":"CC BY-SA 4.0","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/f/f6/View_of_Mount_Yufudake_and_Yufuin_Onsen_Street_in_front_of_Yufuin_Station.JPG?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"ca160240777c80f0743599d6aef34db20729eebb7c864c14be47fac944fd9a57","published_sha256":"678b1ee0b26bfebfade78bd90b78999456cc31f4b9046ee8215cf5d0adecc03c","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY-SA 4.0.","crop_vertical_anchor":0.39,"year":"2014","reference_label_ko":"","reference_label_ja":"","reference_label_en":"","credit_ko":"유후다케와 온천마을 거리 · 촬영 そらみみ · Wikimedia Commons · CC BY-SA 4.0 · https://commons.wikimedia.org/wiki/File:View_of_Mount_Yufudake_and_Yufuin_Onsen_Street_in_front_of_Yufuin_Station.JPG · https://creativecommons.org/licenses/by-sa/4.0","credit_ja":"由布岳と由布院温泉街｜撮影：そらみみ｜Wikimedia Commons｜CC BY-SA 4.0｜https://commons.wikimedia.org/wiki/File:View_of_Mount_Yufudake_and_Yufuin_Onsen_Street_in_front_of_Yufuin_Station.JPG｜https://creativecommons.org/licenses/by-sa/4.0"},"assets/fukuoka-photos/yk-06.webp":{"title":"긴린코의 가을 반영","title_ja":"金鱗湖の秋景色と水鏡","author":"Suicasmo · Wikimedia Commons","source_title":"Lake Kinrin 20221022-2.jpg","source":"https://commons.wikimedia.org/wiki/File:Lake_Kinrin_20221022-2.jpg","license":"CC BY-SA 4.0","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/8/88/Lake_Kinrin_20221022-2.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"3884051f8b4bd170cc8d7c19af6f2385b9f894789ad92b47c5050937cfff4854","published_sha256":"88199708e21fa1e9726accf87793662fd188d2891b943a180deec135e9b8d9bd","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY-SA 4.0.","crop_vertical_anchor":0.48,"year":"2022","reference_label_ko":"","reference_label_ja":"","reference_label_en":"","credit_ko":"긴린코의 가을 반영 · 촬영 Suicasmo · Wikimedia Commons · CC BY-SA 4.0 · https://commons.wikimedia.org/wiki/File:Lake_Kinrin_20221022-2.jpg · https://creativecommons.org/licenses/by-sa/4.0","credit_ja":"金鱗湖の秋景色と水鏡｜撮影：Suicasmo｜Wikimedia Commons｜CC BY-SA 4.0｜https://commons.wikimedia.org/wiki/File:Lake_Kinrin_20221022-2.jpg｜https://creativecommons.org/licenses/by-sa/4.0"},"assets/fukuoka-photos/yt-02.webp":{"title":"유후인 상점가와 쇼와관","title_ja":"由布院の商店街と昭和館","author":"そらみみ · Wikimedia Commons","source_title":"Mount Yufudake and Yufuin Showa Museum.JPG","source":"https://commons.wikimedia.org/wiki/File:Mount_Yufudake_and_Yufuin_Showa_Museum.JPG","license":"CC BY-SA 4.0","licenseLinks":[["CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/6/6a/Mount_Yufudake_and_Yufuin_Showa_Museum.JPG?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"a2c8d47fe25ddc0c25f62f78c13708eeaf72b402b49cbcb1e11de6600bd5f89a","published_sha256":"92ffee307c84c57d611fb819b9a0e3958b3e4c001bc561babe511f9d25541d87","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY-SA 4.0.","crop_vertical_anchor":0.52,"year":"2014","reference_label_ko":"","reference_label_ja":"","reference_label_en":"","credit_ko":"유후인 상점가와 쇼와관 · 촬영 そらみみ · Wikimedia Commons · CC BY-SA 4.0 · https://commons.wikimedia.org/wiki/File:Mount_Yufudake_and_Yufuin_Showa_Museum.JPG · https://creativecommons.org/licenses/by-sa/4.0","credit_ja":"由布院の商店街と昭和館｜撮影：そらみみ｜Wikimedia Commons｜CC BY-SA 4.0｜https://commons.wikimedia.org/wiki/File:Mount_Yufudake_and_Yufuin_Showa_Museum.JPG｜https://creativecommons.org/licenses/by-sa/4.0"},"assets/fukuoka-photos/ohlk-14.webp":{"title":"호숫가 벤치","title_ja":"池沿いのベンチ","author":"Hirho · Wikimedia Commons","source_title":"Ōhori Park The benches along Ōhori Pond Ōhorikōen Chūō-ku Fukuoka 20260113 150742.jpg","source":"https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_The_benches_along_%C5%8Chori_Pond_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260113_150742.jpg","license":"CC BY 4.0","licenseLinks":[["CC BY 4.0","https://creativecommons.org/licenses/by/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/f/fc/%C5%8Chori_Park_The_benches_along_%C5%8Chori_Pond_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260113_150742.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"c71f75206a4f4b732a4c735d19170934ead654d47ab47ea12eebeaef556f060a","published_sha256":"89ed840d362c0d5df65b0eb3f0e4ebd93f52b4847c9c6f85ae7200fbaafeef9b","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY 4.0.","crop_vertical_anchor":0.55,"year":"2026","reference_label_ko":"참고 이미지 · 오호리공원의 일반 풍경이며 이 가상 추천 장소의 실제 위치를 보여주지 않습니다.","reference_label_ja":"参考写真｜大濠公園の風景です。この架空のおすすめスポットの位置を示すものではありません。","reference_label_en":"Reference photo of Ohori Park, not the actual location of this fictional recommendation.","credit_ko":"호숫가 벤치 · 촬영 Hirho · Wikimedia Commons · CC BY 4.0 · https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_The_benches_along_%C5%8Chori_Pond_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260113_150742.jpg · https://creativecommons.org/licenses/by/4.0","credit_ja":"池沿いのベンチ｜撮影：Hirho｜Wikimedia Commons｜CC BY 4.0｜https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_The_benches_along_%C5%8Chori_Pond_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260113_150742.jpg｜https://creativecommons.org/licenses/by/4.0"},"assets/fukuoka-photos/ohl-11.webp":{"title":"녹음이 우거진 산책로","title_ja":"緑に囲まれた遊歩道","author":"Hirho · Wikimedia Commons","source_title":"Ōhori Park Loop Path The promenade Ōhorikōen Chūō-ku Fukuoka 20260611 161535.jpg","source":"https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_Loop_Path_The_promenade_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611_161535.jpg","license":"CC BY 4.0","licenseLinks":[["CC BY 4.0","https://creativecommons.org/licenses/by/4.0"]],"original":"https://upload.wikimedia.org/wikipedia/commons/c/cb/%C5%8Chori_Park_Loop_Path_The_promenade_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611_161535.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original","original_sha256":"6ce4088287596313780b0a291fd9b8408e0d71583d8beb415c9f383ce68c3397","published_sha256":"6aac26f3734ffb1597c3940d07f6794e40b11e2dfaa2fb2ecbe68dc0157142a7","changes":"Resized to max 1800 px, encoded WebP; responsive display may crop. Photo retains CC BY 4.0.","crop_vertical_anchor":0.53,"year":"2026","reference_label_ko":"참고 이미지 · 오호리공원의 일반 풍경이며 이 가상 추천 장소의 실제 위치를 보여주지 않습니다.","reference_label_ja":"参考写真｜大濠公園の風景です。この架空のおすすめスポットの位置を示すものではありません。","reference_label_en":"Reference photo of Ohori Park, not the actual location of this fictional recommendation.","credit_ko":"녹음이 우거진 산책로 · 촬영 Hirho · Wikimedia Commons · CC BY 4.0 · https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_Loop_Path_The_promenade_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611_161535.jpg · https://creativecommons.org/licenses/by/4.0","credit_ja":"緑に囲まれた遊歩道｜撮影：Hirho｜Wikimedia Commons｜CC BY 4.0｜https://commons.wikimedia.org/wiki/File:%C5%8Chori_Park_Loop_Path_The_promenade_%C5%8Chorik%C5%8Den_Ch%C5%AB%C5%8D-ku_Fukuoka_20260611_161535.jpg｜https://creativecommons.org/licenses/by/4.0"}};
function creditLink(url,label){const a=make('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=label;a.style.color='inherit';return a;}
function creditLine(src,shop){
 const shopCredit=shop&&src===shop.image_url?shop.photo_credit:null;
 if(shopCredit){
  const {author,source,license,license_url}=shopCredit,line=make('div');
  line.append(document.createTextNode(author+' · Pexels · '),creditLink(source,I.lang==='ja'?'原典':I.lang==='en'?'Original source':'원본 출처'),document.createTextNode(' · '),creditLink(license_url,license));
  return line;
 }
 const c=licensedPhotoCredits[src];if(!c)return null;const line=make('div');line.append(document.createTextNode((I.lang==='ja'&&c.title_ja?c.title_ja:I.lang==='en'&&c.source_title?c.source_title:c.title)+(c.title_ja&&c.year?' ('+c.year+')':'')+' — '+c.author+(c.source.includes('encykorea.aks.ac.kr/Media/Search')&&c.media_id?' · '+c.media_id:'')+' · '),creditLink(c.source,I.lang==='ja'?'原典':I.lang==='en'?'Original source':'원본 출처'));for(const [label,url] of c.licenseLinks){line.append(document.createTextNode(' · '),creditLink(url,label));}line.append(document.createTextNode(I.lang==='ja'?' · サイズ・形式調整／表示時のトリミング':I.lang==='en'?' · Resized/re-encoded; cropped for display':' · 크기·형식 최적화 / 화면 표시 시 크롭'));if(c.reference_label_ko)line.append(document.createTextNode(' · '+(c['reference_label_'+I.lang]||c.reference_label_ko)));return line;}
function setPhotoCredit(node,pics,toggle,shop){
 const list=Array.isArray(pics)?pics:[pics];
 const key=JSON.stringify([shop?.shop_id,list]),wasOpen=node.dataset.creditKey===key&&!node.hidden;
 node.dataset.creditKey=key;
 node.replaceChildren();
 const lines=list.map(src=>creditLine(src,shop)).filter(Boolean);
 if(!shop&&!lines.length){const c=placePhotoCredits.get(list[0]);if(c)lines.push(creditLink(c.source,'['+c.title+'] 한국민족문화대백과사전 (한국학중앙연구원 · 공공누리 제1유형)'));}
 const label=I.lang==='ja'?'写真の出典・ライセンス':I.lang==='en'?'Photo credits & license':'사진 출처 및 이용조건';
 toggle.querySelector('.p2-credit-label').textContent=label;toggle.setAttribute('aria-label',label);
 toggle.hidden=!lines.length;
 node.hidden=!lines.length||!wasOpen;
 toggle.setAttribute('aria-expanded',String(!node.hidden));
 if(lines.length)node.append(...lines);
}
const mobilePhotos=matchMedia('(max-width:600px)');
const galleryCopy=(count,mobile)=>({
 ko:mobile?'사진 전체보기 ('+count+'장)':'사진 '+count+'장 전체보기',
 ja:mobile?'すべての写真を見る（'+count+'枚）':count+'枚の写真を見る',
 en:'View all '+count+' photos'
}[I.lang]||'View all '+count+' photos');
function galleryIcon(){
 const svg=U.icon('pin');
 svg.querySelector('path').setAttribute('d','M3 4h18v16H3z M3 17l5-5 4 4 4-5 5 6 M8 8h.01');
 return svg;
}
function category(p){return (p.shop_id||window.MUSUBU_PHASE_THREE_MODEL.business(p))?'phase'+({meal:'Meal',dessert:'Dessert',gift:'Gift',stay:'Stay'}[p.category]||'Discover'):p.story_key==='donam'&&!p.category_manual?'phaseHistory':['walk','photo'].includes(p.category)?'phaseWalk':['scenery','rest'].includes(p.category)?'phaseNature':p.category==='local'?'phaseExperience':'mapCategory_other';}
const viewer=make('dialog','p2-viewer');const viewerHead=make('div','p2-viewer-head');const close=make('button','p2-viewer-close');close.type='button';close.setAttribute('aria-label',t('mapClose'));close.title=t('mapClose');close.append(U.icon('close'));close.onclick=()=>viewer.close();viewerHead.append(close);viewer.append(viewerHead);document.body.append(viewer);
viewer.addEventListener('click',e=>{
 if(e.target!==viewer)return;
 const bounds=viewer.getBoundingClientRect();
 if(e.clientX<bounds.left||e.clientX>=bounds.right||e.clientY<bounds.top||e.clientY>=bounds.bottom)viewer.close();
});
function viewPhotos(pics,name,shop,choose=false){
 viewer.querySelectorAll('.p2-viewer-photo').forEach(n=>n.remove());
 viewer.classList.toggle('place-photo-picker',choose);
 for(const src of pics){
  const frame=make('figure','p2-viewer-photo');
  const im=make('img');im.alt=name;
  const fit=()=>{if(im.naturalWidth>0&&im.naturalHeight>0)frame.style.setProperty('--photo-ratio',String(im.naturalWidth/im.naturalHeight));};
  im.addEventListener('load',fit);
  if(choose){
   const photo=make('button','place-photo-pick');photo.type='button';photo.setAttribute('aria-label',t('p2PhotoOpen')+' '+(pics.indexOf(src)+1));
   photo.append(im);frame.append(photo);im.loading='lazy';
   photo.onclick=()=>{const expanded=frame.classList.toggle('is-expanded');photo.setAttribute('aria-expanded',String(expanded));if(expanded)frame.scrollIntoView({block:'nearest'});};
   photo.setAttribute('aria-expanded','false');
  }else frame.append(im);
  const line=creditLine(src,shop);
  if(line){const caption=make('figcaption','licensed-photo-viewer-credit');caption.append(...line.childNodes);frame.append(caption);}
  viewer.append(frame);im.src=src;if(im.complete)fit();
 }
 close.setAttribute('aria-label',t('mapClose'));close.title=t('mapClose');
 if(!viewer.open)viewer.showModal();viewer.scrollTop=0;
}
function viewPhoto(src,name,shop){viewPhotos([src],name,shop);}
class Detail {
 constructor(shop){this.shop=shop;this.dialog=$(shop?'shopDialog':'placeDialog');this.scroll=this.dialog.querySelector(shop?'.sheet-scroll':'.place-scroll');this.nativeHeart=$(shop?'shopHeart':'detailLike');this.title=$(shop?'detailName':'placeDetailTitle');this.dialog.classList.add('p2-dialog');
 const old=[...this.scroll.children];this.more=make('details','p2-more');this.moreTitle=make('summary');this.more.append(this.moreTitle);old.forEach(n=>this.more.append(n));
 this.root=make('section','p2-detail');this.hero=make('img','p2-hero');this.hero.setAttribute('role','button');this.hero.tabIndex=0;this.hero.onclick=()=>{const src=this.hero.getAttribute('src');if(!this.hero.hidden&&src&&this.hero.complete&&this.hero.naturalWidth>0)viewPhoto(src,this.name,this.shop?this.p:null);};this.hero.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.hero.click();}};this.noPhoto=make('div','p2-no-photo');this.heading=make('div','p2-title');this.topHeart=button('favoriteAdd',()=>this.nativeHeart.click());this.heading.append(this.title,this.topHeart);this.chips=make('div','p2-chips');this.meta=make('div','p2-meta');this.rating=make('span');this.dist=make('span','p2-distance');this.meta.append(this.rating,this.dist);this.intro=make('p','p2-intro');this.expand=button('p2More',()=>{this.more.open=true;this.more.scrollIntoView({block:'start',behavior:'smooth'});});
 this.actions=make('div','p2-actions');this.map=button('p2Map',()=>this.showMap(),'pin');this.directions=make('a','p2-button');this.directions.onclick=e=>{if(this.p?.is_example||this.p?.is_demo)return;if(window.MUSUBU_OPEN_INTERNAL_DIRECTIONS?.(this.p))e.preventDefault();};this.directions.append(icon('route'),make('span'));this.share=button('p2Share',()=>this.sharePlace(),'share');this.actions.append(this.map,this.directions,this.share);this.status=make('p','p2-status');this.status.setAttribute('role','status');
 this.gallery=make('section','p2-gallery');this.galleryHeading=make('h3');this.thumbs=make('div','p2-thumbs');this.galleryAll=button('p2AllPhotos',()=>viewPhotos(this.shop?this.galleryPics:photos(this.p),this.name,this.shop?this.p:null));const galleryHead=make('div','p2-gallery-head');galleryHead.append(this.galleryHeading,this.galleryAll);this.gallery.append(galleryHead,this.thumbs);
 this.reviews=make('section','p2-recent');this.preview=this.more.querySelector('.review-preview');this.empty=make('p','notice');this.emptyTitle=make('h3');this.all=button('allReviews',()=>this.showReviews());this.reviews.append(this.emptyTitle,this.empty,this.preview,this.all);
 this.bottom=make('div','p2-bottom');this.bottomHeart=button('favoriteAdd',()=>this.nativeHeart.click());this.bottom.append(this.bottomHeart,button('p2Reviews',()=>this.showReviews()));
 this.root.append(this.hero,this.noPhoto,this.heading,this.chips,this.meta,this.intro,this.expand,this.actions,this.status,this.gallery,this.reviews,this.bottom);this.scroll.append(this.root,this.more);
 this.photoCredit=make('div','place-photo-credit');this.photoCredit.id=shop?'shopPhotoCreditPanel':'placePhotoCreditPanel';this.photoCredit.hidden=true;
 this.photoCreditToggle=make('button','p2-button p2-credit-toggle');this.photoCreditToggle.type='button';this.photoCreditToggle.hidden=true;this.photoCreditToggle.setAttribute('aria-controls',this.photoCredit.id);this.photoCreditToggle.setAttribute('aria-expanded','false');
 this.photoCreditToggle.onclick=()=>{this.photoCredit.hidden=!this.photoCredit.hidden;this.photoCreditToggle.setAttribute('aria-expanded',String(!this.photoCredit.hidden));};
 const creditIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');creditIcon.setAttribute('viewBox','0 0 24 24');creditIcon.setAttribute('aria-hidden','true');creditIcon.setAttribute('focusable','false');
 const creditCircle=document.createElementNS(creditIcon.namespaceURI,'circle');creditCircle.setAttribute('cx','12');creditCircle.setAttribute('cy','12');creditCircle.setAttribute('r','9');
 const creditPath=document.createElementNS(creditIcon.namespaceURI,'path');creditPath.setAttribute('d','M12 11v5 M12 8h.01');creditIcon.append(creditCircle,creditPath);
 this.photoCreditToggle.append(creditIcon,make('span','p2-credit-label'));
 const galleryTitle=make('div','p2-gallery-title');galleryTitle.append(this.galleryHeading,this.photoCreditToggle);galleryHead.prepend(galleryTitle);
 this.gallery.insertBefore(this.photoCredit,this.thumbs);
 if(!shop){
  this.photoGrid=make('div','place-photo-grid');
  this.photoTiles=make('div','place-photo-tiles');
  this.photoGrid.append(this.hero,this.photoTiles);
  this.noPhoto.before(this.photoGrid);
  this.meta.append(this.chips);
  this.mobileGalleryAll=make('button','place-photo-all place-photo-all-mobile');
  this.desktopGalleryAll=make('button','place-photo-all place-photo-all-desktop');
  for(const control of [this.mobileGalleryAll,this.desktopGalleryAll]){
    control.type='button';
    control.onclick=()=>viewPhotos(this.placePhotos,this.name,null,true);
  }
  this.photoGrid.append(this.desktopGalleryAll);
  this.intro.after(this.mobileGalleryAll);
  this.gallery.hidden=true;
  this.photoCreditToggle.classList.add('place-credit-trigger');
  this.players=new Map();
  this.audioSlot=make('div','detail-audio');this.mobileGalleryAll.after(this.audioSlot);this.audioSlot.after(this.photoCreditToggle,this.photoCredit);
  for(const article of $('officialStories').querySelectorAll('.destination-story')){
   const player=article.querySelector('.audioBox');
   if(player?.querySelector('audio[src]'))this.players.set(article.id,player);
  }
  this.manage=make('section','place-management');
  const editPlace=$('communityActions').querySelector('button');
  this.edit=button('editPlace',()=>editPlace.click());
  this.edit.prepend(managementIcon('edit'));
  const deletion=this.more.querySelector('.delete-request');
  const summary=deletion.querySelector('summary');
  const label=make('span');
  label.dataset.i18n=summary.dataset.i18n;
  label.textContent=t(label.dataset.i18n);
  delete summary.dataset.i18n;
  summary.replaceChildren(managementIcon('delete'),label);
  this.manage.append(this.edit,deletion);
  this.more.hidden=true;
  this.more.after(this.manage);
 }
 this.topHeart.classList.add('ux-bookmark');this.expand.remove();this.all.remove();this.bottom.remove();
 if(shop)this.setupShopTabs();this.nativeHeart.classList.add('p2-original-heart');
 new MutationObserver(()=>this.syncHeart()).observe(this.nativeHeart,{attributes:true,childList:true,subtree:true});
 new MutationObserver(()=>this.updateStats()).observe(this.preview,{attributes:true,attributeFilter:['hidden'],subtree:true,childList:true});
 this.dialog.addEventListener('close',()=>{this.more.open=false;this.audioSlot?.querySelector('audio')?.pause();if(this.shop){this.selectShopTab('info');$('reviewForm').hidden=true;}});
 }
 setupShopTabs(){
 const content=this.more.querySelector('.detail-content'),info=$('detailAddress').parentElement,menu=$('detailProducts'),menuTitle=menu.previousElementSibling,review=$('detailReviews'),demo=content.querySelector('[data-i18n=linksNotice]');
 this.shopDemo=demo;demo.classList.add('p2-business-notice','p2-shop-demo');demo.removeAttribute('data-i18n');this.intro.after(demo);
 this.shopHeartStatus=$('shopHeartStatus');this.heading.after(this.shopHeartStatus);
 this.more.hidden=true;this.reviews.remove();
 this.shopTabs=make('div','p2-shop-tabs');this.shopTabs.setAttribute('role','tablist');
 this.shopPanels={};this.shopTabButtons={};
 for(const [key,label] of [['info','p2ShopTabInfo'],['menu','p2ShopTabMenu'],['reviews','p2ShopTabReviews']]){
  const tab=button(label,()=>this.selectShopTab(key));tab.id='shop-tab-'+key;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','shop-panel-'+key);this.shopTabs.append(tab);this.shopTabButtons[key]=tab;
  const panel=make('section','p2-shop-panel');panel.id='shop-panel-'+key;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);this.shopPanels[key]=panel;
  tab.addEventListener('keydown',e=>{const keys=Object.keys(this.shopTabButtons),i=keys.indexOf(key);let next;if(e.key==='ArrowRight')next=keys[(i+1)%keys.length];else if(e.key==='ArrowLeft')next=keys[(i+keys.length-1)%keys.length];else if(e.key==='Home')next=keys[0];else if(e.key==='End')next=keys[keys.length-1];else return;e.preventDefault();this.selectShopTab(next);this.shopTabButtons[next].focus();});
 }
 // Mount all tab panels before moving ID-addressable nodes out of the original dialog.
 this.root.append(this.shopTabs,...Object.values(this.shopPanels));
 const infoPaths={address:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',hours:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2',phone:'M5 3h4l2 5-3 2c2 4 4 6 8 8l2-3 5 2v4c-1 2-4 2-7 1C8 19 3 13 2 6 2 4 3 3 5 3Z'};
 for(const dt of info.querySelectorAll('dt')){
  const key=dt.dataset.i18n, label=make('span');label.dataset.i18n=key;label.textContent=t(key);delete dt.dataset.i18n;
  const svg=U.icon('pin');svg.querySelector('path').setAttribute('d',infoPaths[key]||infoPaths.address);dt.replaceChildren(svg,label);
 }
 this.copyAddress=button('p2CopyAddress',async()=>{try{await navigator.clipboard.writeText($('detailAddress').textContent);this.copyStatus.textContent=t('p2AddressCopied');}catch{this.copyStatus.textContent=t('p2CopyManual')+' '+$('detailAddress').textContent;}});
 this.copyStatus=make('p','p2-status');this.copyStatus.setAttribute('role','status');
 const official=$('officialLink');official.classList.add('p2-shop-official');
 this.shopPanels.info.append(info,this.copyAddress,this.copyStatus,$('stayInfo'),$('stayDemo'),official,this.gallery);$('closeDetail').replaceChildren(U.icon('close'));
 this.menuEmpty=make('p','notice');this.menuEmpty.dataset.i18n='p2MenuEmpty';this.shopPanels.menu.append(menuTitle,menu,this.menuEmpty);
 this.preview.hidden=true;this.preview.classList.add('p2-shop-obsolete-preview');
 const fullHeading=$('reviewList').previousElementSibling;if(fullHeading?.dataset.i18n==='allReviews')fullHeading.hidden=true;
 this.shopPanels.reviews.append(review);$('reviewForm').hidden=true;
 this.setupShopManagement();
 this.selectShopTab('info');
 I.apply(this.root);
 }
 setupShopManagement(){
  const bar=make('section','place-management p2-shop-management');
  for(const [kind,key] of [['edit','p2ManageEdit'],['delete','p2ManageDelete']]){
   const b=button(key,()=>this.openShopChange(kind));b.prepend(managementIcon(kind));bar.append(b);
  }
  this.root.append(bar);
 }
 openShopChange(kind){
  const p=this.p;if(!p?.shop_id)return;
  if(!this.changeDialog){
   this.changeDialog=make('dialog','p2-shop-change-dialog');this.changeDialog.setAttribute('aria-labelledby','p2-shop-change-title');document.body.append(this.changeDialog);
  }
  const dialog=this.changeDialog,v=I.shopView(p),lang=I.lang,editing=kind==='edit';
  dialog.replaceChildren();
  const head=make('div','p2-change-head'),title=make('h2','',t(editing?'p2ManageEdit':'p2ManageDelete'));title.id='p2-shop-change-title';
  const closeBtn=make('button','p2-change-close');closeBtn.type='button';closeBtn.setAttribute('aria-label',t('mapClose'));closeBtn.append(U.icon('close'));closeBtn.onclick=()=>dialog.close();head.append(title,closeBtn);
  const form=make('form','p2-change-form');form.append(make('strong','p2-change-target',v.name),make('p','notice',t('p2ManageNotice')));
  const fields=new Map(),original=new Map();
  const addField=(key,label,value,max,multi=false)=>{
   const wrap=make('label'),input=make(multi?'textarea':'input');input.name=key;input.maxLength=max;input.value=String(value??'');if(multi)input.rows=3;
   wrap.append(make('span','',t(label)),input);form.append(wrap);fields.set(key,input);original.set(key,input.value);
  };
  if(editing){
   addField('name','p2ManageName',v.name,80);
   addField('description','p2ManageDescription',v.description,1200,true);
   addField('address','address',v.address,300);
   addField('business_hours','hours',v.business_hours,300);
   addField('phone','phone',v.phone,100);
  }
  const reasonLabel=make('label'),reason=make('textarea');reason.required=true;reason.minLength=5;reason.maxLength=1000;reason.rows=4;reasonLabel.append(make('span','',t(editing?'p2ManageReason':'mapDeleteReason')),reason);form.append(reasonLabel);
  const submit=make('button','p2-change-submit',t('p2ManageSend'));submit.type='submit';
  const status=make('p','p2-change-status');status.setAttribute('role','status');form.append(submit,status);dialog.append(head,form);
  let pending=false,sent=false;
  form.onsubmit=async e=>{
   e.preventDefault();if(pending||sent)return;const changes={};
   for(const [key,input] of fields){const value=input.value.trim();if(value!==original.get(key).trim())changes[key]=value;}
   if(editing&&!Object.keys(changes).length){status.textContent=t('p2ManageNoChange');return;}
   if(editing&&Object.hasOwn(changes,'name')&&changes.name.length<2){status.textContent=t('p2ManageNameInvalid');return;}
   if(reason.value.trim().length<5){status.textContent=t('p2ManageReasonInvalid');return;}
   pending=true;submit.disabled=true;closeBtn.disabled=true;status.textContent='';
   try{
    const {error}=await X.db.from('shop_change_requests').insert({shop_id:p.shop_id,request_type:kind,proposed_changes:changes,reason:reason.value.trim(),language:lang});
    if(error)throw error;sent=true;status.textContent=t('p2ManageSent');form.querySelectorAll('input,textarea').forEach(n=>n.disabled=true);
   }catch{status.textContent=t('mapSaveError');}
   finally{pending=false;submit.disabled=sent;closeBtn.disabled=false;}
  };
  dialog.oncancel=e=>{if(pending)e.preventDefault();};
  dialog.showModal();
 }
 selectShopTab(key){if(!this.shopPanels?.[key])return;this.shopActiveTab=key;for(const [id,panel] of Object.entries(this.shopPanels)){const active=id===key;panel.hidden=!active;const tab=this.shopTabButtons[id];tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;}}
 openShopReviewForm(){this.selectShopTab('reviews');$('reviewForm').hidden=false;}
 renderShopTabs(p,v){
 this.shopDemo.hidden=!p.is_demo;this.shopDemo.textContent=t('p2DemoInfo');
 const note=$('detailPhotoNote');if(note){note.hidden=true;note.style.display='none';}
 this.copyAddress.hidden=!v.address||p.is_demo;this.copyStatus.textContent='';
 for(const id of ['detailAddress','detailPhone']){const n=$(id);n.hidden=n.previousElementSibling.hidden=!n.textContent.trim();}
 const hours=$('detailHours');hours.hidden=hours.previousElementSibling.hidden=p.category==='stay'||!hours.textContent.trim();
 const menu=$('detailProducts'),showMenu=p.category!=='stay'&&menu.children.length>0;menu.hidden=menu.previousElementSibling.hidden=!showMenu;this.menuEmpty.hidden=showMenu;this.menuEmpty.textContent=t('p2MenuEmpty');
 this.shopTabs.setAttribute('aria-label',t('p2ShopTabInfo'));I.apply(this.root);
 }
 syncHeart(){const on=this.nativeHeart.getAttribute('aria-pressed')==='true';for(const b of [this.topHeart,this.bottomHeart]){b.disabled=this.nativeHeart.disabled;b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',t(on?'favoriteSaved':'favoriteAdd'));b.replaceChildren(U.icon('bookmark'));if(b!==this.topHeart)b.append(document.createTextNode(t(on?'favoriteSaved':'favoriteAdd')));}}
 showReviews(){if(this.shop){this.selectShopTab('reviews');$('detailReviews').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});$('reviewsHeading').focus({preventScroll:true});}else $('communityActions').querySelector('button:last-child').click();}
 updateStats(){
  if(!this.p)return;
  const rows=stats.filter(r=>r.place_id===this.p.id),raw=this.shop?A.summary(this.p.shop_id):rows.length?t('stats',{rating:(rows.reduce((n,r)=>n+Number(r.rating),0)/rows.length).toFixed(1),count:rows.length}):this.preview.querySelector('.review-preview-stats').textContent;
  this.rating.title=raw;
  // PHASE 07-A: places and shops share one line — #category first, then │ ★ rating (count) only when there are reviews.
  {
   const values=String(raw).match(/\d+(?:\.\d+)?/g)||[];
   this.rating.hidden=values.length<2||Number(values[1])<=0||(!this.shop&&!rows.length&&this.preview.hidden);
   this.rating.className='place-rating';
   const star=make('span','place-rating-star','★');star.setAttribute('aria-hidden','true');
   this.rating.replaceChildren(star,make('strong','place-rating-number',values[0]),make('span','place-rating-count',values[1]?'('+values[1]+')':''));
  }
  this.empty.hidden=this.emptyTitle.hidden=!this.preview.hidden;
 }

 render(p){this.p=p;const v=this.shop?I.shopView(p):X.view(p);this.name=v.name;this.status.textContent='';this.moreTitle.textContent=t(this.shop?'p2ShopInfo':'p2StoryInfo');this.root.querySelectorAll('[data-p2label]').forEach(b=>{const label=t(b.dataset.p2label);const s=b.querySelector('span');if(s)s.textContent=label;b.setAttribute('aria-label',label);});this.directions.querySelector('span').textContent=t('p2Directions');this.directions.setAttribute('aria-label',t('p2Directions'));if(this.shop||p.is_example||p.is_demo){this.directions.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(p.latitude+','+p.longitude);this.directions.target='_blank';this.directions.rel='noopener noreferrer';}else{this.directions.href='#musubu-directions';this.directions.removeAttribute('target');this.directions.removeAttribute('rel');}this.directions.title=t(this.shop?'p2DemoRoute':'p2Directions');
 if(!this.shop){
  const player=this.players.get('story-'+p.story_key)||window.MUSUBU_STORY_AUDIO?.get(p);
  if(this.audioSlot.firstChild!==player){this.audioSlot.querySelector('audio')?.pause();this.audioSlot.replaceChildren(...(player?[player]:[]));}
  this.audioSlot.hidden=!player;
  const editLabel=t('p2ManageEdit');
  this.edit.querySelector('span').textContent=editLabel;
  this.edit.setAttribute('aria-label',editLabel);
 }
 const pics=photos(p),heroSrc=!this.shop&&p.region==='nonsan'&&p.kind==='official'&&p.desktopHero&&pics.includes(p.desktopHero)&&!mobilePhotos.matches?p.desktopHero:pics[0];
 if(!this.shop)setPhotoCredit(this.photoCredit,pics,this.photoCreditToggle);
 this.hero.hidden=!heroSrc;
 this.noPhoto.hidden=!!heroSrc;
 this.noPhoto.textContent=t('discoverNoPhoto');
 if(this.shop)this.renderGallery(pics);else this.renderPlacePhotos(pics,heroSrc);
 this.hero.onerror=null;
 if(heroSrc){
  const anchor=licensedPhotoCredits[heroSrc]?.crop_vertical_anchor;
  this.hero.style.objectPosition=Number.isFinite(anchor)?'center '+Math.round(anchor*100)+'%':'';
  this.hero.alt=v.name;
  this.hero.setAttribute('aria-label',v.name+' — '+t('p2PhotoOpen'));
  this.hero.title=t('p2PhotoOpen');
  this.hero.onerror=()=>{
   const failed=this.hero.getAttribute('src');
   const fallback=this.shop&&p.image_fallback!==failed?p.image_fallback:null;
   if(this.shop)this.renderGallery([...new Set(this.galleryPics.map(src=>src===failed?fallback:src).filter(Boolean))]);
   if(fallback){this.hero.src=fallback;return;}
   if(!this.shop){
    const remaining=this.placePhotos.filter(src=>src!==failed);
    this.renderPlacePhotos(remaining,remaining[0]);
    if(remaining.length){this.hero.src=remaining[0];return;}
   }
   this.hero.hidden=true;this.noPhoto.hidden=false;
  };
  this.hero.src=heroSrc;
 }else this.hero.removeAttribute('src');
 this.chips.replaceChildren(...(this.shop||p.category?[make('span','',window.MUSUBU_PLACE_TYPE?.customCategory(p)||t(category(p)))]:[]));this.meta.querySelector('.phase-origin')?.remove();/* PHASE 05: category only as a hashtag; the fictional-shop and example notices stay in the text below. */this.chips.querySelectorAll('span').forEach(x=>x.classList.add('p5-tag'));if(this.meta.firstChild!==this.chips)this.meta.prepend(this.chips);
 const raw=window.MUSUBU_LOCATION.label(p);this.dist.replaceChildren(U.icon('pin'),document.createTextNode(U.distance(raw)));this.dist.title=raw;this.dist.setAttribute('aria-label',raw);
 const story=p.story_key&&$('story-'+p.story_key);this.intro.textContent=this.shop?v.description:[story?.querySelector('p')?.textContent||v.reason||'',p.photoReference?.[I.lang]||p.photoReference?.ko||''].filter(Boolean).join('\n');
 this.renderLangNote(p,v,story);this.emptyTitle.textContent=t('recentReviews');this.empty.textContent=t('p2NoReviews');if(this.shop)this.renderShopTabs(p,v);this.syncHeart();this.updateStats();
 }
 // PHASE 07-A §5 — say what language the name and text are shown in, and how they were made.
 // Official names need no note. MUSUBU translations / readings are marked and the writer's original stays one tap away.
 // Text with no translation is shown as written, with on-device translation (or, after consent, an external one).
 renderLangNote(p,v,story){
  if(!this.langNote){this.langNote=make('div','p7-lang-note');this.langNote.setAttribute('aria-live','polite');}
  if(this.intro.nextSibling!==this.langNote)this.intro.after(this.langNote);
  this.langNote.replaceChildren();this.langNote.hidden=true;this.intro.removeAttribute('lang');
  // A wiki edit (community.js) replaces the text and carries its own language; place-scope.js says which fields still have a translation.
  const wiki=p.wiki||null,written=wiki?.language||p.language;
  const lang=I.lang,src=['ko','ja','en'].includes(written)?written:'ko';
  if(this.shop||story||lang===src)return;
  const L=(ko,ja,en)=>({ko,ja,en})[lang]||ko;
  const S=window.MUSUBU_PLACE_SCOPE,nameBasis=S?.basis?.(p,lang,'name'),reasonBasis=S?.basis?.(p,lang,'reason');
  const srcName={ko:L('한국어','韓国語','Korean'),ja:L('일본어','日本語','Japanese'),en:L('영어','英語','English')}[src];
  const lines=[];
  if(nameBasis==='translation'||nameBasis==='transliteration'){
   lines.push(make('span','p7-lang-name',(nameBasis==='transliteration'?L('발음 표기','読み方の表記','Romanised reading'):L('MUSUBU 번역 이름','MUSUBU による訳名','Name translated by MUSUBU'))+' · '+L('공식 명칭 아님','公式名称ではありません','not an official name')+' · '+L('원래 이름','元の名前','Original name')+': '+(wiki?.name||p.name)));
  }
  const original=(wiki?wiki.reason:p.reason)||'';
  if(original&&v.reason===original){
   // Nothing translated: show the writer's text as is and offer translation.
   this.intro.lang=src;
   const row=make('span','p7-lang-original',L(`작성자가 쓴 원문(${srcName})으로 표시합니다.`,`投稿者の原文（${srcName}）のまま表示しています。`,`Shown as written by the contributor (${srcName}).`));
   lines.push(row);
   this.langNote.append(...lines);this.langNote.hidden=false;
   window.MUSUBU_REVIEW_CARDS?.attachTranslation?.({text:original,source:src,target:lang,body:this.intro,foot:this.langNote,key:JSON.stringify(['place',p.id,src,lang])});
   return;
  }
  if(original&&reasonBasis==='translation'&&v.reason){
   const shown=this.intro.textContent;let raw=false;
   const note=make('span','p7-lang-original',L('MUSUBU 번역','MUSUBU による翻訳','Translated by MUSUBU'));
   const toggle=make('button','p7-lang-toggle',L('원문 보기','原文を見る','Show original'));toggle.type='button';
   toggle.onclick=()=>{raw=!raw;this.intro.textContent=raw?original:shown;if(raw)this.intro.lang=src;else this.intro.removeAttribute('lang');toggle.textContent=raw?L('번역 보기','翻訳を見る','Show translation'):L('원문 보기','原文を見る','Show original');toggle.setAttribute('aria-pressed',String(raw));};
   toggle.setAttribute('aria-pressed','false');
   const row=make('span','p7-lang-row');row.append(note,toggle);lines.push(row);
  }
  if(!lines.length)return;
  this.langNote.append(...lines);this.langNote.hidden=false;
 }
 renderPlacePhotos(pics,hero){
  this.placePhotos=[...new Set([hero,...pics].filter(Boolean))];
  const tiles=mobilePhotos.matches?[]:this.placePhotos.slice(1,5);
  this.photoGrid.hidden=!hero;
  this.photoGrid.dataset.photos=String(tiles.length+1);
  this.photoTiles.replaceChildren();
  for(const src of tiles){
   const tile=make('button','place-photo-tile'),image=make('img');
   tile.type='button';tile.setAttribute('aria-label',this.name+' — '+t('p2PhotoOpen')+' '+(this.placePhotos.indexOf(src)+1));
   tile.onclick=()=>viewPhoto(src,this.name,null);
   image.alt='';image.loading='lazy';image.decoding='async';
   const anchor=licensedPhotoCredits[src]?.crop_vertical_anchor;
   if(Number.isFinite(anchor))image.style.objectPosition='center '+Math.round(anchor*100)+'%';
   image.onerror=()=>this.renderPlacePhotos(this.placePhotos.filter(photo=>photo!==src),hero);
   image.src=src;tile.append(image);this.photoTiles.append(tile);
  }
  this.photoTiles.hidden=!tiles.length;
  this.mobileGalleryAll.hidden=this.placePhotos.length<2;
  this.desktopGalleryAll.hidden=this.placePhotos.length<=5;
  for(const control of [this.mobileGalleryAll,this.desktopGalleryAll]){
   const label=galleryCopy(this.placePhotos.length,control===this.mobileGalleryAll);
   const next=make('span','place-photo-chevron','›');next.setAttribute('aria-hidden','true');
   control.replaceChildren(galleryIcon(),make('span','',label),next);
  }
 }
 renderGallery(pics){
  this.galleryPics=pics;
  if(this.shop){
   this.gallery.hidden=!pics.length;
   setPhotoCredit(this.photoCredit,pics,this.photoCreditToggle,this.p);
  }
  this.galleryAll.hidden=!pics.length;
  this.galleryHeading.textContent=t('p2Photos')+' ('+pics.length+')';
  this.thumbs.replaceChildren();
  for(const src of pics){
   const thumb=button('p2PhotoOpen',()=>viewPhoto(src,this.name,this.shop?this.p:null));
   const image=make('img');
   image.src=src;image.alt=this.name;image.loading='lazy';
   thumb.replaceChildren(image);
   this.thumbs.append(thumb);
  }
  if(!pics.length)this.thumbs.append(make('p','notice',t('discoverNoPhoto')));
 }
 showMap(){const p=this.p;this.dialog.close();window.MUSUBU_DISCOVERY.selectSource(this.shop?'shops':'places');window.MUSUBU_SCREENS.go('story');document.querySelector('#discovery .text-button').click();if(this.shop){X.map?.panTo([p.latitude,p.longitude]);X.map?.eachLayer(layer=>{const ll=layer.getLatLng?.();if(ll&&Math.abs(ll.lat-p.latitude)<1e-7&&Math.abs(ll.lng-p.longitude)<1e-7)layer.openPopup?.();});}else X.choose(p,true);const back=$('mapBrowseBack'),original=back.onclick;back.textContent='‹ '+t('p2BackDetail');back.onclick=()=>{back.onclick=original;this.shop?A.openShop(p):X.openDetail();};}
 sharePlace(){
  const url=new URL(location.origin+location.pathname);url.searchParams.set('region',this.p.region);url.searchParams.set('lang',I.lang);url.searchParams.set(this.shop?'shop':'place',this.shop?this.p.shop_id:this.p.id);url.hash='story';
  const heroSrc=this.hero.hidden?'':this.hero.getAttribute('src')||'';
  // Existing public detail photo can be previewed locally. External messaging uses only the licensed, size-checked catalog.
  const approved=new Set(["assets/donam-seowon.jpg","assets/fukuoka-photos/ohl-09.webp","assets/fukuoka-photos/ohl-11.webp","assets/fukuoka-photos/ohlk-11.webp","assets/fukuoka-photos/ohlk-14.webp","assets/fukuoka-photos/ohp-19.webp","assets/fukuoka-photos/yk-06.webp","assets/fukuoka-photos/yt-02.webp","assets/fukuoka-photos/yt-09.webp","assets/nonsan-photos/final-donam-226595.jpg","assets/nonsan-photos/final-donam-226596.jpg","assets/nonsan-photos/final-gaetaesa-402a7e34.jpg","assets/nonsan-photos/final-gaetaesa-f0630c16.jpg","assets/nonsan-photos/final-gwanchoksa-10001555.jpg","assets/nonsan-photos/final-gwanchoksa-10001564.jpg","assets/nonsan-photos/final-gyeonhwon-82680345.jpg","assets/nonsan-photos/final-ssanggyesa-c4a8dac5.jpg","assets/nonsan-photos/final-sunshine-235071.jpg","assets/nonsan-photos/final-sunshine-235073.jpg","assets/nonsan-photos/final-sunshine-235074.jpg","assets/nonsan-photos/gaetaesa-1.jpg","assets/nonsan-photos/gwanchoksa-1.jpg","assets/nonsan-photos/gwanchoksa-2.jpg","assets/nonsan-photos/gwanchoksa-3.jpg","assets/nonsan-photos/gyeonhwon-tomb-1.jpg","assets/nonsan-photos/onbit-forest-1.jpg","assets/nonsan-photos/onbit-forest-2.jpg","assets/nonsan-photos/onbit-forest-3.jpg","assets/nonsan-photos/ssanggyesa-1.jpg","assets/nonsan-photos/ssanggyesa-2.jpg","assets/nonsan-photos/ssanggyesa-3.jpg","assets/nonsan-photos/sunshine-land-1.jpg","assets/nonsan-photos/sunshine-land-2.jpg","assets/nonsan-photos/sunshine-land-3.jpg","assets/tapjeongho.jpg"]);
  const candidates=[heroSrc,...photos(this.p)].filter(Boolean);
  const shareSrc=candidates.find(src=>approved.has(src)&&licensedPhotoCredits[src]?.author&&licensedPhotoCredits[src]?.license);
  const credit=shareSrc?licensedPhotoCredits[shareSrc]:null;
  const photo=credit?{url:new URL(shareSrc,location.href).href,author:credit.author,license:credit.license,source:credit.source,reference:!!credit.reference_label_ko}:null;
  let preview='';
  if(heroSrc){try{const u=new URL(heroSrc,location.href);if(u.protocol==='https:'&&!/\.svg$/i.test(u.pathname))preview=u.href;}catch{}}
  window.MUSUBU_SHARE.open({name:this.name,region:this.p.region,lang:I.lang,url:url.href,shop:this.shop,trigger:this.share,preview,photo});
 }
}
const place=new Detail(false),shop=new Detail(true);
mobilePhotos.addEventListener('change',()=>{if(place.dialog.open&&place.p)place.render(place.p);});
function shopGlobe(){document.querySelectorAll('#shopDialog .globe-button,#placeDialog .globe-button').forEach(globe=>globe.replaceChildren(U.icon('globe')));document.querySelector('.hero .musubu-sakura')?.remove();}
document.addEventListener('DOMContentLoaded',shopGlobe);shopGlobe();
$('writeShopReview').addEventListener('click',()=>shop.openShopReviewForm(),true);
$('showReviews').addEventListener('click',()=>shop.selectShopTab('reviews'),true);
$('openReview').addEventListener('click',()=>{if($('shopDialog').open)shop.openShopReviewForm();});
function refresh(){if(place.p)place.render(place.p);if(shop.p)shop.render(shop.p);close.setAttribute('aria-label',t('mapClose'));close.title=t('mapClose');}
document.addEventListener('musubu:place-detail',e=>queueMicrotask(()=>place.render(e.detail.place)));
// A saved edit can rename the category while the detail is open: redraw only the category tag.
document.addEventListener('musubu:places-loaded',()=>{const p=window.MUSUBU_EXPLORE.selected,tag=place.chips?.querySelector('span');if(tag&&p&&document.getElementById('placeDialog').open)tag.textContent=window.MUSUBU_PLACE_TYPE?.customCategory(p)||t(category(p));});
document.addEventListener('musubu:place-photos',e=>{if(place.p&&place.p.id===e.detail?.id&&place.dialog.open)place.render(place.p);});
document.addEventListener('musubu:shop-detail',e=>queueMicrotask(()=>shop.render(e.detail.shop)));
document.addEventListener('musubu:preview-stats',e=>{stats=e.detail.rows;place.updateStats();});
document.addEventListener('musubu:shop-stats',()=>shop.updateStats());
document.addEventListener('musubu:languagechange',()=>queueMicrotask(refresh));document.addEventListener('musubu:locationchange',refresh);
let sharedOpened=false;function openShared(){if(sharedOpened)return;const q=new URLSearchParams(location.search),sid=q.get('shop'),pid=q.get('place');const s=sid&&window.MUSUBU_SHOPS.find(p=>p.shop_id===sid&&p.region===window.MUSUBU_REGION.current),p=pid&&X.places.find(p=>p.id===pid&&p.region===window.MUSUBU_REGION.current);if(s||p){sharedOpened=true;if(s)A.openShop(s);else {X.choose(p,false);X.openDetail();}}}document.addEventListener('musubu:places-loaded',openShared);document.addEventListener('DOMContentLoaded',openShared);
})();
