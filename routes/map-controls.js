// One DOM control stack for both native map SDKs. Controls never edit route state.
export function mapControls(locate,t,zoom){
  const root=document.createElement('div'),group=document.createElement('div');
  root.className='journey-native-controls';group.className='journey-zoom';
  for(const [text,key,delta] of [['+','zoomIn',1],['−','zoomOut',-1]]){
    const button=document.createElement('button');button.type='button';button.textContent=text;
    button.title=t(key);button.setAttribute('aria-label',t(key));
    button.onclick=()=>zoom(delta);group.append(button);
  }
  locate.type='button';
  locate.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></svg>';
  root.append(group,locate);
  for(const event of ['click','dblclick','pointerdown','wheel'])root.addEventListener(event,e=>e.stopPropagation());
  return root;
}
