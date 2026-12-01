(() => {
'use strict';

function bind(target, move, { enabled = () => true, pause = () => {} } = {}) {
 let gesture, suppressClick = false;

 function finish(event) {
  if (!gesture || (event.pointerId != null && event.pointerId !== gesture.id)) return;
  const { id, horizontal, x, y } = gesture;
  gesture = null;
  target.classList.remove('ux-dragging');
  window.removeEventListener('pointermove', track);
  window.removeEventListener('pointerup', finish);
  window.removeEventListener('pointercancel', finish);
  window.removeEventListener('blur', finish);
  document.removeEventListener('visibilitychange', visibility);
  if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
  if (event.type === 'pointerup') {
   const dx = event.clientX - x, dy = event.clientY - y;
   suppressClick = horizontal || Math.hypot(dx, dy) > 10;
   if (horizontal && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    move(dx < 0 ? 1 : -1);
   }
  }
  pause(false);
 }

 function visibility(event) {
  if (document.hidden) finish(event);
 }

 function track(event) {
  if (event.pointerId !== gesture?.id || gesture.horizontal) return;
  const dx = Math.abs(event.clientX - gesture.x), dy = Math.abs(event.clientY - gesture.y);
  if (dy > 10 && dy >= dx) {
   suppressClick = true;
   finish({type:'vertical'});
  } else if (dx > 10 && dx > dy * 1.3) {
   gesture.horizontal = true;
   if (target.isConnected) target.setPointerCapture(event.pointerId);
   target.classList.add('ux-dragging');
  }
 }

 target.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary || gesture) return;
  suppressClick = false;
  if (!enabled()) return;
  gesture = { id:event.pointerId, x:event.clientX, y:event.clientY, horizontal:false };
  pause(true);
  window.addEventListener('pointermove', track);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
  window.addEventListener('blur', finish);
  document.addEventListener('visibilitychange', visibility);
 });
 target.addEventListener('lostpointercapture', event => {
  if (event.target === target) finish(event);
 });
 target.addEventListener('dragstart', event => event.preventDefault());
 target.addEventListener('click', event => {
  if (suppressClick && event.detail !== 0) {
   event.preventDefault();
   event.stopPropagation();
   suppressClick = false;
  }
 }, true);
}

window.MUSUBU_SWIPE = { bind };
})();
