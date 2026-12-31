// 폰 앱에서만 더하는 것: 뒤로 가기, 알림, 화면을 떠났을 때 게임 멈추기, 설정. index.html 뒤에 붙는다.
{
const P=globalThis.BrainApp;
/* 뒤로 가기: 게임 → 부위 설명 → 처음 → 나가기 */
const deep=()=>$('#game').classList.contains('on')||($('#age').classList.contains('on')&&!!age)||view!=='intro';
const watch=new MutationObserver(()=>P?.canBack(deep()));
watch.observe($('#game'),{attributes:true});watch.observe($('#age'),{attributes:true});watch.observe($('#panel'),{childList:true});
addEventListener('brain:back',()=>{if($('#game').classList.contains('on'))closeGame();else if($('#age').classList.contains('on'))askAge(false);else{intro();chips();scrollTo(0,0)}});
/* 전화가 오거나 다른 앱으로 가면 하던 판을 처음으로 돌린다. 안 본 사이에 틀리지 않게. */
let playing=false;const run=begin;begin=g=>{playing=true;run(g)};
const fin=end;end=(a,b)=>{playing=false;fin(a,b);tell()};
const pause=()=>{if(playing&&$('#game').classList.contains('on')){playing=false;openGame(cur);$('#gstat').textContent='화면을 떠나 게임이 다시 시작됐어요. 준비되면 다시 시작해 주세요.'}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});addEventListener('brain:leave',pause);
/* 오늘의 세 게임을 마친 날에는 알림을 보내지 않는다 */
const z=n=>String(n).padStart(2,'0'),tell=()=>{const d=new Date();P?.done(playedOn(dayKey(d.getTime())).size>=3?`${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`:'')};
/* 부위를 고르면 설명이 보이게 내려간다 */
const pick=select;select=(k,turn,first)=>{pick(k,turn,first);if(innerWidth<=860&&(turn||first)&&!$('#game').classList.contains('on'))requestAnimationFrame(()=>{const y=$('#panel').getBoundingClientRect().top;if(y>innerHeight*.72)scrollBy({top:y-innerHeight*.5,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})})};
saveNote=()=>{const n=$('#saved');if(n)n.textContent=link.key()?'기록은 이 폰과, 열쇠로 이은 기기에 있어요.':'기록은 이 폰에만 있어요. 잇기를 켜기 전에는 인터넷을 쓰지 않아요.'};
let wipeTimer=null;
const rec=records;records=()=>{rec();
 const r=P?JSON.parse(P.reminder()):null,box=document.createElement('section');box.id='set';
 box.innerHTML=`<h3>설정</h3>${r?`<label class="line"><input type="checkbox" id="ron" ${r.on?'checked':''}> 하루 한 번 알림</label><label class="line">알림 시각 <input type="time" id="rat" value="${z(r.hour)}:${z(r.minute)}"></label>${r.blocked?'<p>휴대폰 설정에서 이 앱의 알림이 꺼져 있어요.</p>':''}`:''}<div class="row"><button class="alt" id="priv">개인정보 처리방침</button><button class="alt" id="wipe">기록 지우기</button></div>`;
 $('#panel').append(box);
 if(r){$('#ron').onchange=e=>P.setReminder(e.target.checked,r.hour,r.minute);$('#rat').onchange=e=>{const [h,m]=e.target.value.split(':').map(Number);if(h>=0)P.setReminder(JSON.parse(P.reminder()).on,h,m)}}
 $('#priv').onclick=()=>location.href='privacy.html';
 $('#wipe').onclick=e=>{
   const b=e.currentTarget;
   if(!b.dataset.sure){
     b.dataset.sure='1';b.textContent='5초 안에 다시 누르면 지워요';
     clearTimeout(wipeTimer);
     wipeTimer=setTimeout(()=>{delete b.dataset.sure;if(b.isConnected)b.textContent='기록 지우기';},5000);
     return;
   }
   clearTimeout(wipeTimer);wipeTimer=null;delete b.dataset.sure;
   log=[];store.set('log',log);sync();tell();today();chips();records();
 }};
$('#rec').onclick=()=>{records();scrollTo(0,0);if(innerWidth<=860)$('#panel').scrollIntoView()};
addEventListener('brain:reminder',()=>{if(view==='records')records()});
let day=dayKey(Date.now());addEventListener('focus',()=>{if(day!==dayKey(Date.now())){day=dayKey(Date.now());refresh();tell()}});
/* 상태 막대를 화면 색에 맞춘다 */
const hex=()=>{const c=document.createElement('canvas').getContext('2d');c.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--g').trim();return c.fillStyle};
let last='';const paintBar=()=>{const h=hex(),l=parseInt(h.slice(1,3),16)*.3+parseInt(h.slice(3,5),16)*.59+parseInt(h.slice(5,7),16)*.11>140;if(h!==last){last=h;P?.bar(h,l)}};
new MutationObserver(paintBar).observe(document.documentElement,{attributes:true});new MutationObserver(paintBar).observe($('#age'),{attributes:true});paintBar();
tell();P?.canBack(deep());
}
