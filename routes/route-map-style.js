import {timeText,distanceText} from './summary.js';

export function routePaths(q,route){
  if(q.mode==='transit'){
    const segments=(route.legs||[]).filter(leg=>leg.geometry?.length>1);
    if(segments.length)return segments.map(leg=>({coordinates:leg.geometry,dotted:leg.mode==='walk',color:leg.mode==='walk'?'#69766f':'#256342'}));
  }
  const paths=route.geometry?.length>1?[route.geometry]:(route.legs||[]).map(leg=>leg.geometry).filter(path=>path?.length>1);
  return paths.map(coordinates=>({coordinates, color:'#256342',dotted:q.mode==='walk'}));
}

export function routePins(q,route,t){
  const pins=[
    {point:q.origin,role:t('depart'),name:q.origin.name,kind:'start'},
    {point:q.destination,role:t('arrive'),name:q.destination.name,kind:'end'}
  ];
  const legs=route.legs||[];
  for(const [i,leg] of legs.entries()){
    const upcoming=legs.slice(i+1);
    const nextRide=upcoming.findIndex(l=>l.mode!=='walk');
    const walks=(nextRide<0?upcoming:upcoming.slice(0,nextRide)).filter(l=>l.mode==='walk');
    const remaining=nextRide<0&&walks.length&&walks.every(l=>Number.isFinite(l.distanceM)&&Number.isFinite(l.durationS))
      ? t('walk')+' '+distanceText(walks.reduce((a,l)=>a+l.distanceM,0),q.lang)+' · '+timeText(walks.reduce((a,l)=>a+l.durationS,0),t):'';
    for(const [coordinate,name,role,stamp,extra,position] of [[leg.boardPoint,leg.board,t('board'),leg.departAt,'','boarding'],[leg.alightPoint,leg.alight,t('alight'),leg.arriveAt,remaining,'alighting']]){
      if(!coordinate?.every(Number.isFinite)||coordinate.length!==2)continue;
      pins.push({point:{lat:coordinate[1],lng:coordinate[0]},role,name,position,kind:'stop',lines:[leg.label&&leg.label+' · '+role,stamp&&serviceTime(stamp,q),extra].filter(Boolean)});
    }
  }
  return pins;
}

export function pinPopup({name,role,lines=[]}){
  const body=document.createElement('div');body.className='journey-pin-popup';
  const heading=document.createElement('strong');heading.textContent=name||role;body.append(heading);
  for(const line of lines.length?lines:[role]){const text=document.createElement('div');text.textContent=line;body.append(text);}
  return body;
}

export function serviceTime(stamp,q){
  const date=new Date(stamp);if(!stamp||!Number.isFinite(+date))return '';
  const timeZone=q.country==='KR'?'Asia/Seoul':'Asia/Tokyo',day=new Intl.DateTimeFormat('en-CA',{dateStyle:'short',timeZone});
  const options={hour:'2-digit',minute:'2-digit',timeZone};
  if(day.format(date)!==day.format(new Date(q.departureTime||Date.now())))Object.assign(options,{year:'numeric',month:'short',day:'numeric'});
  return new Intl.DateTimeFormat(q.lang,options).format(date);
}

export function directionMarkers(path,zoom){
  const spacing=96,scale=256*2**zoom/360;
  let remaining=spacing;const arrows=[];
  for(let i=1;i<path.length&&arrows.length<90;i++){
    const [x,y]=path[i-1],[endX,endY]=path[i],dx=endX-x,dy=endY-y;
    const vertical=dy/Math.cos(y*Math.PI/180),length=Math.hypot(dx,vertical)*scale;
    if(!length)continue;
    while(remaining<=length&&arrows.length<90){
      const fraction=remaining/length;
      arrows.push({lat:y+dy*fraction,lng:x+dx*fraction,angle:Math.atan2(-vertical,dx)*180/Math.PI});
      remaining+=spacing;
    }
    remaining-=length;
  }
  return arrows;
}
