// 사용자 검수 1차: the travel-mode row (transit · bike · walk · car), not the route cards.
// When the modes do not fit, thin chevrons show only on the side that has more (1.1: beside the row, not over it); the row also scrolls by mouse drag,
// trackpad / wheel, touch swipe and keyboard. A drag never selects a mode (so it never starts a route search):
// the click that ends a drag is swallowed. Arrow keys move the focus between modes; Enter or Space selects.
const ns='http://www.w3.org/2000/svg';
function chevron(dir){
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 12 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  const p=document.createElementNS(ns,'path');p.setAttribute('d',dir==='prev'?'M9 4 3 12l6 8':'M3 4l6 8-6 8');svg.append(p);return svg;
}
// Pure: which chevrons to show for a scroll position (1 px of rounding allowed on either side).
export function overflowSides({scrollLeft,clientWidth,scrollWidth}){
  const room=scrollWidth-clientWidth;
  return {prev:room>1&&scrollLeft>1,next:room>1&&scrollLeft<room-1};
}
export function modeStrip(bar,row,t,{drag=6}={}){
  const prev=document.createElement('button'),next=document.createElement('button');
  for(const [b,dir,key] of [[prev,'prev','prevModes'],[next,'next','moreModes']]){
    b.type='button';b.className='travel-mode-chevron';b.dataset.direction=dir;b.append(chevron(dir));b.setAttribute('aria-label',t(key));b.title=t(key);b.hidden=true;b.tabIndex=-1;
  }
  bar.prepend(prev);bar.append(next);
  function sync(){
    const s=overflowSides(row);const second=row.scrollLeft>(row.scrollWidth-row.clientWidth)/2;
    prev.hidden=!(s.prev&&second);next.hidden=!(s.next&&!second);
    prev.tabIndex=prev.hidden?-1:0;next.tabIndex=next.hidden?-1:0;
    bar.classList.toggle('travel-mode-fade-start',s.prev);bar.classList.toggle('travel-mode-fade-end',s.next);
  }
  const smooth=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  const page=dir=>row.scrollTo({left:dir>0?row.scrollWidth:0,behavior:smooth()});
  prev.onclick=()=>page(-1);next.onclick=()=>page(1);
  function reveal(b,behavior='auto'){
    if(!b||row.scrollWidth<=row.clientWidth+1)return sync();
    if(b===row.firstElementChild||b===row.lastElementChild){
      row.scrollTo({left:b===row.firstElementChild?0:row.scrollWidth,behavior});return sync();
    }
    const left=b.offsetLeft-row.offsetLeft,right=left+b.offsetWidth,pad=0;
    if(left-pad<row.scrollLeft)row.scrollTo({left:Math.max(0,left-pad),behavior});
    else if(right+pad>row.scrollLeft+row.clientWidth)row.scrollTo({left:right+pad-row.clientWidth,behavior});
    sync();
  }
  // Mouse drag (touch and pen scroll natively).
  let start=null,moved=false;
  row.addEventListener('pointerdown',e=>{if(e.button!==0||row.scrollWidth<=row.clientWidth+1)return;start={x:e.clientX,left:row.scrollLeft,id:e.pointerId};moved=false;});
  row.addEventListener('pointermove',e=>{
    if(!start||e.pointerId!==start.id)return;const dx=e.clientX-start.x;
    if(!moved&&Math.abs(dx)>=drag){moved=true;row.classList.add('travel-mode-dragging');row.setPointerCapture?.(e.pointerId);}
    if(moved){row.scrollLeft=start.left-dx;e.preventDefault();}
  });
  const end=e=>{if(!start||e.pointerId!==start.id)return;const dx=e.clientX-start.x,initial=start.left;start=null;row.classList.remove('travel-mode-dragging');
    if(moved){page(Math.abs(dx)>22?(dx<0?1:-1):(initial>1?1:-1));setTimeout(()=>{moved=false;},320);}};
  row.addEventListener('pointerup',end);row.addEventListener('pointercancel',end);
  // The click after a drag is not a choice.
  row.addEventListener('click',e=>{if(moved){moved=false;e.preventDefault();e.stopImmediatePropagation();}},true);
  // A vertical wheel moves the row sideways only when it can scroll (trackpads already scroll sideways).
  row.addEventListener('wheel',e=>{if(row.scrollWidth<=row.clientWidth+1||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
    if(e.deltaY>0&&!next.hidden||e.deltaY<0&&!prev.hidden){page(e.deltaY);e.preventDefault();}},{passive:false});
  // Roving focus: one tab stop for the group; arrows move between modes without choosing one.
  function roving(){const list=[...row.querySelectorAll('button')];const on=list.find(b=>b.getAttribute('aria-pressed')==='true')||list[0];for(const b of list)b.tabIndex=b===on?0:-1;}
  row.addEventListener('keydown',e=>{
    const list=[...row.querySelectorAll('button')],i=list.indexOf(document.activeElement);if(i<0)return;
    const to=e.key==='ArrowRight'?i+1:e.key==='ArrowLeft'?i-1:e.key==='Home'?0:e.key==='End'?list.length-1:null;
    if(to===null)return;e.preventDefault();const b=list[Math.max(0,Math.min(list.length-1,to))];
    for(const x of list)x.tabIndex=x===b?0:-1;b.focus({preventScroll:true});reveal(b,smooth());
  });
  row.addEventListener('focusout',e=>{if(!row.contains(e.relatedTarget))roving();});
  row.addEventListener('scroll',sync,{passive:true});
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>reveal(row.querySelector('[aria-pressed=true]'))):null;
  observer?.observe(row);
  roving();sync();
  return {sync,reveal:()=>{roving();reveal(row.querySelector('[aria-pressed=true]'));},destroy(){observer?.disconnect();}};
}
