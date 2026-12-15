// Original vector artwork. All markup below is constant, with no host or user content.
export function mumu(pose = 'hello') {
  const host = document.createElement('span');
  host.className = 'cp-mumu pose-' + pose;
  host.setAttribute('aria-hidden','true');
  const camera = pose === 'community';
  const map = ['recommend','custom','hello'].includes(pose);
  const joy = pose === 'won';
  host.innerHTML = `<svg viewBox="0 0 240 220" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="129" cy="210" rx="83" ry="7" fill="#19542a" opacity=".16"/>
  <g stroke="#201c13" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round">
   <g fill="#ffb600" stroke="none"><path d="M38 85 9 75 13 66 40 80ZM45 70 24 48 33 41 50 66ZM57 59 49 35 58 34 63 58Z"/></g>
   <g class="mu-body">
    <rect x="61" y="116" rx="21" width="63" height="79" fill="#458b36"/>
    <rect x="54" y="125" rx="13" width="60" height="33" fill="#a2d858"/>
    <path fill="#fdf7e8" d="M89 131Q55 195 104 204Q151 215 171 191Q185 172 155 126Z"/>
    <path fill="#f7dfb9" stroke="none" d="M86 181Q125 208 171 177Q163 209 114 202Q93 199 86 181"/>
    <path fill="#18743b" d="M119 207Q116 184 92 191Q61 208 95 211ZM143 207Q148 186 170 193Q194 211 160 211Z"/>
    <path fill="#a5da3c" d="M82 127Q123 148 164 122L175 142Q166 156 138 150L120 147L102 161L105 145L83 142Z"/>
    <circle cx="122" cy="145" r="8" fill="#6bb933"/>
    <g class="mu-face">
     <path fill="#ffe19d" d="M62 73Q65 10 122 8Q182 7 189 77Z"/>
     <path fill="#fff5d4" stroke="none" d="M72 58Q90 5 141 14Q105 17 100 55Z"/>
     <path fill="#59b741" d="M65 48Q132 28 183 54L187 70H61Z"/>
     <path fill="#ffde8d" d="M47 104C6 88 54 47 117 49C192 47 241 99 187 106Z"/>
     <path d="M54 81Q78 49 148 61" fill="none" stroke="#fff1bf" stroke-width="8"/>
     <path fill="#fff5e4" d="M56 99C57 37 181 38 188 96C194 158 48 159 56 99Z"/>
     <ellipse cx="122" cy="105" rx="58" ry="31" stroke="none" fill="#fffefa"/>
     <g fill="#ffcebe" stroke="none"><ellipse cx="84" cy="111" rx="11" ry="7"/><ellipse cx="162" cy="111" rx="11" ry="7"/></g>
     <g class="mu-eyes" fill="#1d1b13">${joy ? '<path d="M87 101q8-12 15 0m42 0q7-12 15 0" fill="none"/>' : '<ellipse cx="96" cy="98" rx="4" ry="6"/><ellipse cx="150" cy="98" rx="4" ry="6"/>'}</g>
     <path fill="#ff8675" stroke-width="3" d="${pose==='busy'?'M119 112a5 6 0 1 1 10 0a5 6 0 1 1-10 0':'M112 107Q123 111 134 107C133 128 115 128 112 107Z'}"/>
     <path fill="#cfe646" stroke-width="3" d="M174 46C165 29 190 31 187 47C203 38 207 60 190 59C201 76 178 78 178 62C162 75 157 51 172 54C152 45 167 33 174 46Z"/>
     <circle cx="180" cy="54" r="4" fill="white" stroke="none"/>
    </g>
    <g class="mu-arm" fill="#fff9ee"><path d="M93 154Q88 178 53 144Q33 143 34 124Q37 104 54 111Q66 105 68 124L92 141Z"/><path fill="#309647" d="M91 137 73 127Q73 143 58 149Q88 180 96 153Z"/></g>
    ${map ? '<g transform="rotate(9 162 160)"><path fill="#fff" d="M123 144l24-12 23 8 25-12v49l-25 11-23-9-24 12Z"/><path fill="#c2e58a" stroke="none" d="M127 147l20-10 23 8 21-10v39l-21 9-23-9-20 10Z"/><path stroke="white" d="M146 138v35m24-27v35m-41-17 24-6 18 12 18-14"/><path fill="#ff5832" stroke="none" d="M158 167q-18-22 0-23q18 1 0 23"/><circle cx="158" cy="152" r="4" stroke="none" fill="white"/></g>' : ''}
    ${camera || pose==='hello' ? '<g transform="translate(86 157)"><rect width="49" height="30" rx="6" fill="#354342"/><circle cx="23" cy="16" r="13" fill="white"/><circle cx="23" cy="16" r="8" fill="#5a98aa"/><circle cx="20" cy="13" r="3" fill="white" stroke="none"/></g>' : ''}
    <ellipse fill="#fff9ee" cx="${map?185:155}" cy="164" rx="15" ry="12" transform="rotate(-28 ${map?185:155} 164)"/>
   </g>
  </g></svg>`;
  return host;
}

export function landscape(region) {
  const scene = document.createElement('span');
  scene.className='cp-hills';
  scene.setAttribute('aria-hidden','true');
  scene.innerHTML=`<svg viewBox="0 0 800 200" preserveAspectRatio="none">
  <path fill="white" opacity=".82" d="M294 44q6-17 23-12q16-33 44-5q21-7 27 17ZM491 76q9-16 22-12q13-27 31-3q23-4 25 15Z"/>
  <path fill="#a2d9bb" d="M0 174Q146 122 299 165Q424 105 600 152Q742 96 800 130V200H0Z"/>
  ${region==='fukuoka' ? '<path fill="#87bad8" d="M293 175v-40h26v-18h17v58h11v-29h28v29h21v-56h35v56h20v-69h20v69h225l6-85h-4V73h6l3-40 3 40h6v17h-4l6 85Z"/><path fill="#ea6651" d="M354 172v-57h8v57h32v-57h8v57Z"/><path fill="#24505c" d="M335 113q24 0 43-26q19 26 44 26l-13 6h-62Z"/><path stroke="#ed7052" stroke-width="6" d="M330 151h92"/>' : '<path fill="#75b7cd" d="M164 179Q350 112 613 182Z"/><path d="M300 163v-50q57 64 115 0v50m-145-19h184" fill="none" stroke="#eb835c" stroke-width="5"/>'}
  <path fill="#82c856" d="M0 173q25-53 57-12q27-22 52 10q79-29 135 5q54-43 86-3q19-21 39-4q27-44 58-13q33-57 60 8q83-27 132 1q46-54 93-13q13-38 38-25q10-30 50-20v98H0Z"/>
  <path fill="#cbef92" d="M0 171Q100 195 260 185T571 184Q718 193 800 152V200H0Z"/></svg>`;
  return scene;
}
