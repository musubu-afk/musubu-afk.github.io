// Route geometry only: arrows indicate approximate change of direction, not verified turn instructions.
function bearing(a,b){
  if(!Array.isArray(a)||!Array.isArray(b)||!a.every(Number.isFinite)||!b.every(Number.isFinite))return null;
  const dx=(b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),dy=b[1]-a[1];
  return Math.hypot(dx,dy)>0.00001?Math.atan2(dx,dy)*180/Math.PI:null;
}
export function turnKind(previous,leg){
  // ORS instruction types: 7/8 roundabout, 10 arrive, 11 depart, 12/13 keep left/right.
  if(Number.isInteger(leg?.turn))return ({0:'left',1:'right',2:'left',3:'right',4:'left',5:'right',6:'straight',7:'roundabout',8:'roundabout',9:'reverse',10:'arrive',11:'depart',12:'keepLeft',13:'keepRight'})[leg.turn]||'unknown';
  const p=previous?.geometry||[],n=leg?.geometry||[];
  if(p.length<2||n.length<2)return 'unknown';
  let incoming=null,outgoing=null;
  for(let j=p.length-2;j>=0&&incoming===null;j--)incoming=bearing(p[j],p[p.length-1]);
  for(let j=1;j<n.length&&outgoing===null;j++)outgoing=bearing(n[0],n[j]);
  if(incoming===null||outgoing===null)return 'unknown';
  const delta=(outgoing-incoming+540)%360-180;
  if(Math.abs(delta)>150)return 'reverse';
  if(delta>30)return 'right';
  if(delta< -30)return 'left';
  return 'straight';
}
export function turnShape(previous,leg){const shapes={reverse:'M7 20V9a5 5 0 0 1 10 0v5m-4-4 4 4 4-4',right:'M5 20v-8a4 4 0 0 1 4-4h10m-5-5 5 5-5 5',left:'M19 20v-8a4 4 0 0 0-4-4H5m5-5-5 5 5 5',straight:'M12 20V4m-6 6 6-6 6 6',unknown:'M5 12h14'};
  shapes.keepLeft=shapes.left;shapes.keepRight=shapes.right;shapes.depart=shapes.straight;shapes.arrive=shapes.unknown;shapes.roundabout=shapes.unknown;
  return shapes[turnKind(previous,leg)];}
export function stepArrow(previous,leg){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('journey-direction-arrow');
  p.setAttribute('d',turnShape(previous,leg));svg.append(p);return svg;
}
