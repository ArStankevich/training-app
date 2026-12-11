(()=>{
const VERSION="1.4.0";
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>(n===""||n==null)?"":String(Math.round(Number(n)*100)/100).replace(".",",");
const num=v=>{const n=Number(String(v??"").replace(",","."));return isFinite(n)?n:0};
const LS={get(k,f){try{const v=localStorage.getItem(k);return v==null?f:JSON.parse(v)}catch(e){return f}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const pd=s=>{const[a,b,c]=String(s).split("-").map(Number);return new Date(a,(b||1)-1,c||1)};
const mon=d=>{const x=new Date(d);x.setDate(x.getDate()-((x.getDay()+6)%7));x.setHours(0,0,0,0);return x};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const LIB=window.EXLIB.EX;
const CLR={A:"var(--A)",B:"var(--B)"};
const sv=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const IC={flame:sv("M12 3c.8 3.2 5 5.2 5 10.2a5 5 0 0 1-10 0c0-2.2 1.1-3.7 2.2-4.7.1 1.9.9 3 2 3.2-.2-3.2-.8-5.4.8-8.7z"),heart:sv("M12 20s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"),
  flag:sv("M6 21V4M6 4.5h11l-2.2 4 2.2 4H6"),check:sv("M5 12.5l4.5 4.5L19 7.5"),chev:sv("M9 5.5l6.5 6.5L9 18.5"),skip:sv("M6 6l8 6-8 6zM18 6v12"),
  clock:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  body:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4.6" r="2.1"/><path d="M5 9.5l7 1 7-1M12 10.5v4.5M12 15l-3.2 6M12 15l3.2 6"/></svg>'};

const DEF={days:{
 A:{name:"Ноги и верх",ex:[{id:"lp",sets:3,lo:10,hi:12,rest:120,step:5},{id:"lat",sets:3,lo:10,hi:12,rest:90,step:2.5},{id:"cp",alt:"pec",sets:3,lo:10,hi:12,rest:90,step:2.5},{id:"lc",sets:2,lo:12,hi:15,rest:75,step:2.5},{id:"gb",sets:2,lo:10,hi:12,rest:90,step:5},{id:"dbg",sets:2,lo:6,hi:8,rest:60,step:0,side:1}]},
 B:{name:"Спина и ноги",ex:[{id:"row",sets:3,lo:10,hi:12,rest:90,step:2.5},{id:"hyp",sets:2,lo:12,hi:15,rest:90,step:0},{id:"le",sets:2,lo:12,hi:15,rest:75,step:2.5},{id:"abd",sets:2,lo:12,hi:15,rest:60,step:5},{id:"lr",sets:2,lo:12,hi:15,rest:60,step:1},{id:"bdg",sets:2,lo:8,hi:8,rest:60,step:0,side:1}]}},
 warmup:"Дорожка 8–10 мин: 3 мин 4–4,5 км/ч, потом 5–5,5 км/ч. Перед первыми двумя упражнениями — подход ~50 % × 12.",
 cardio:"20–25 мин, 5,5–6 км/ч, наклон 2–4, пульс 125–145.",cardioWeek:150,
 rules:["Запас 2–3 повтора, не до отказа.","Выдох на усилии, дыхание не задерживать.","Прибавка: все подходы на верхней границе с запасом — +1 шаг веса.","Боль в суставе — стоп."]};

let cfg=LS.get("t.cfg",{owner:"ArStankevich",repo:"training-data",token:"",branch:"main"});
let plan=LS.get("t.plan",null)||DEF;
let sessions=LS.get("t.sessions",[]),meas=LS.get("t.meas",[]),queue=LS.get("t.queue",[]),draft=LS.get("t.draft",{});
let view=LS.get("t.view","workout"),day=null,open=new Set(),pendingDel=null,tview={};
let sync={busy:false,msg:"",err:false,last:LS.get("t.last",0)};
const save=()=>{LS.set("t.sessions",sessions);LS.set("t.meas",meas);LS.set("t.queue",queue)};
const keepDraft=()=>LS.set("t.draft",draft);

/* ---------- plan helpers ---------- */
const days=()=>plan.days||DEF.days;
const sorted=()=>[...sessions].sort((a,b)=>(b.ts||0)-(a.ts||0));
const isAB=s=>s.day==="A"||s.day==="B";   // отдельные прогулки (kind:"cardio") в чередование A/B не входят
const nextDay=()=>{const s=sorted().find(isAB);if(!s)return(plan.next&&plan.next.day)||"A";return s.day==="A"?"B":"A"};
const startMon=()=>sessions.length?mon(pd(sessions.map(s=>s.date).sort()[0])):mon(new Date());
const weekOf=d=>Math.floor((mon(d)-startMon())/6048e5+.01)+1;
const curWeek=()=>weekOf(new Date());
function phase(w){
  if(plan.phase&&plan.phase.title)return[plan.phase.title,plan.phase.text||""];
  return w<=1?["Неделя 1: перезапуск","Все упражнения по 2 подхода, запас 3–4 повтора. Подбираем и записываем веса."]:w==2?["Неделя 2","Подходы по плану, запас 3 повтора."]:w<=8?["Прогрессия","Запас 2–3 повтора. Прибавляй, когда все подходы на верхней границе."]:w==9?["Разгрузка","Подходов на треть меньше, вес −10 %. Замеры: вес, талия, весы."]:["Продолжение","Запас 2–3 повтора. Пора обновить программу."];
}
const setsFor=e=>curWeek()<=1&&plan.week1Two!==false?Math.min(2,e.sets):e.sets;
const lastFeel=()=>{const s=sorted().find(x=>x.feel);return s?s.feel:{}};
const useAlt=e=>{if(!e.alt)return false;const d=dr();if(d.alt&&d.alt[e.id]!=null)return d.alt[e.id];const f=lastFeel();return !!(f.elbow&&f.elbow!=="ok")};
const exName=(e,alt)=>alt?(LIB[e.alt]?.name||e.alt):(e.name||LIB[e.id]?.name||e.id);
function lastFor(id){for(const s of sorted()){const x=(s.ex||[]).find(y=>y.id===id);if(x&&x.sets&&x.sets.length)return{s,x}}return null}
function advice(e,alt){
  const L=lastFor(e.id),n=plan.next,kg=w=>`<b>${esc(fmt(w))} кг</b>`;
  const was=L&&(!!L.x.alt)===!!alt?(()=>{const st=L.x.sets,w=num(st[0].w);return(w?fmt(w)+" кг × ":"")+st.map(x=>x.r).join(", ")})():"";
  if(n&&n.w&&n.w[e.id]!=null&&(!L||(n.date||"")>=L.s.date)){const w=n.w[e.id];return{w,last:was,now:`${kg(w)} — по плану.${n.tips&&n.tips[e.id]?" "+esc(n.tips[e.id]):""}`}}
  if(!was)return{w:"",last:"",now:esc(e.start||(e.step?"подбор: первый подход лёгкий × 12, дальше +1–2 деления, пока 12 повторов идут с запасом 3–4.":"без веса, записывай повторы."))};
  const st=L.x.sets,w=num(st[0].w);
  const top=st.length>=setsFor(e)&&st.every(x=>num(x.r)>=e.hi),low=st.some(x=>num(x.r)<e.lo);
  if(L.s.feel&&Object.values(L.s.feel).includes("p"))return{w,last:was,now:`${w?kg(w)+", ":""}не прибавлять — была боль.`,warn:1};
  if(top&&e.step&&w)return{w:w+e.step,last:was,now:`${kg(w+e.step)} — прошлый раз всё на верхней границе. Если запас был меньше 2 — оставь ${esc(fmt(w))}.`};
  if(top)return{w:"",last:was,now:"медленнее и пауза 2 с — верх диапазона взят."};
  if(low)return{w,last:was,now:`${w?kg(w)+", тот же — ":""}были повторы ниже ${e.lo}.`};
  return{w,last:was,now:`${w?kg(w)+", ":""}добирай до ${e.hi}.`};
}
const advHTML=a=>`<div class="adv${a.warn?" warn":""}">${a.last?`<span class="k">Прошлый раз:</span> ${esc(a.last)}<br>`:""}<span class="k">Сегодня:</span> ${a.now}</div>`;

/* ---------- draft ---------- */
function dr(){const k=day||nextDay();draft[k]=draft[k]||{sets:{},alt:{},cardio:{},feel:{},note:""};const d=draft[k];d.skip=d.skip||{};d.busy=d.busy||{};return d}
function rowVal(e,j,a){
  const d=dr(),arr=d.sets[e.id]||[];if(arr[j])return arr[j];
  const prev=j>0?rowVal(e,j-1,a):null;return{w:prev&&prev.w!==""?prev.w:(a.w===""?"":a.w),r:e.hi};
}
function setRow(e,j,patch,a){const d=dr();d.sets[e.id]=d.sets[e.id]||[];const cur=rowVal(e,j,a);d.sets[e.id][j]=Object.assign({},cur,patch);keepDraft();return d.sets[e.id][j]}

/* ---------- header ---------- */
function cardioWeek(){const m=mon(new Date()).getTime();return sessions.filter(s=>s.cardio&&mon(pd(s.date)).getTime()===m).reduce((a,s)=>a+num(s.cardio.min),0)}
function weekHTML(){const w=curWeek(),cm=cardioWeek(),goal=plan.cardioWeek||150,wk=sessions.filter(s=>isAB(s)&&weekOf(pd(s.date))===w).length;
  return`<div class="wk"><div><b>${wk}</b><span>тренировок за неделю</span></div><div><b>${cm}<small> / ${goal} мин</small></b><span>кардио за неделю</span></div></div><div class="wbar"><i style="width:${Math.min(100,cm/goal*100)}%"></i></div>`}
function setTitle(t,badge){$("#htitle").textContent=t;const b=$("#hbadge");b.hidden=!badge;b.textContent=badge||"";$("#hsub").textContent=badge?"неделя "+curWeek():""}
function renderHeader(){
  const p=$("#pill"),st=sync.busy?"busy":sync.err?"err":queue.length?"wait":cfg.token?"ok":"off";
  const t=st==="busy"?"":st==="err"?"Ошибка синхр.":st==="wait"?`Не отправлено: ${queue.length}`:st==="off"?"Без синхр.":"";
  p.className="sync "+st;$("#pillT").textContent=t;p.setAttribute("aria-label",st==="ok"?"Синхронизировано":st==="busy"?"Синхронизация…":t);
}

/* ---------- workout: пошагово ---------- */
/* шаги: разминка → упражнения (порядок можно менять: «занят — позже») → кардио → итог */
const doneN=id=>(dr().sets[id]||[]).filter(x=>x&&x.done).length;
function exOrder(){const d=dr(),ids=days()[day].ex.map(e=>e.id);const o=(d.order||[]).filter(k=>ids.includes(k));for(const k of ids)if(!o.includes(k))o.push(k);return o}
const stepKeys=()=>["warm",...exOrder(),"cardio","end"];
function stDone(k){const d=dr();if(k==="warm")return!!d.warmed;if(k==="cardio")return num((d.cardio||{}).min)>0;if(k==="end")return false;const e=exById(k);return!!e&&doneN(k)>=setsFor(e)}
function curStep(){const d=dr(),K=stepKeys();if(d.cur&&K.includes(d.cur))return d.cur;
  if(!d.warmed&&!K.some(k=>k!=="warm"&&stDone(k)))return"warm";return K.find(k=>k!=="warm"&&!stDone(k)&&!d.skip[k])||"end"}
const setCur=k=>{dr().cur=k;keepDraft()};
/* следующий шаг после from: несделанные упражнения дальше по списку, потом пропущенные по пути назад, потом кардио, потом итог */
function nextFrom(from){const d=dr(),O=exOrder(),todo=k=>k!==from&&!stDone(k)&&!d.skip[k];
  if(from==="cardio"||from==="end")return"end";const i=O.indexOf(from);
  return O.slice(i+1).find(todo)||O.slice(0,Math.max(0,i)).find(todo)||(from!=="cardio"&&!stDone("cardio")?"cardio":"end")}
const goNext=(from=curStep())=>setCur(nextFrom(from));
let walkOpen=false;
const D3={lp:"lp",lat:"pd",pd:"pd",cp:"cp",pec:"pec",lc:"lc",gb:"gb",dbg:"dbg",row:"row",hyp:"hyp",le:"le",abd:"abd",lr:"lr",bdg:"bdg",st:"st"};
const d3=id=>D3[id]?"proto3d/?embed=1&ex="+D3[id]:"";
const rr=e=>e.lo===e.hi?e.lo:e.lo+"–"+e.hi;
const mmss=s=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
const stepName=k=>k==="warm"?"Разминка":k==="cardio"?"Кардио":k==="end"?"Итог":exName(exById(k),useAlt(exById(k)));
const nextName=k=>{const x=nextFrom(k);return x==="end"?"итог":x==="cardio"?"кардио":stepName(x)};
function progHTML(){const d=dr(),D=days()[day],cur=curStep();
  return`<div class="prog" role="tablist" aria-label="Шаги тренировки">${stepKeys().map(k=>{const ex=k!=="warm"&&k!=="cardio"&&k!=="end",dn=stDone(k),pt=ex&&!dn&&doneN(k)>0,bz=ex&&!dn&&d.busy[k];
    const lab=k==="warm"?IC.flame:k==="cardio"?IC.heart:k==="end"?IC.flag:`<span>${D.ex.findIndex(e=>e.id===k)+1}</span>`;
    return`<button class="ps${k===cur?" cur":""}${dn?" done":""}${pt?" part":""}${d.skip[k]?" skip":""}${bz?" busy":""}" data-go="${k}" role="tab" aria-selected="${k===cur}" aria-label="${esc(stepName(k))}" title="${esc(stepName(k))}">${lab}</button>`}).join("")}</div>`}
/* подходы: сделанные — строкой (✓ — исправить), текущий — крупно, будущие — бледно */
function curSet(e){const arr=dr().sets[e.id]||[],ns=setsFor(e);for(let j=0;j<ns;j++)if(!(arr[j]&&arr[j].done))return j;return-1}
const setTxt=(e,v)=>`${e.step&&num(v.w)?`${esc(fmt(v.w))} <small>кг</small> × `:""}${esc(v.r)}${e.side?" <small>/ ст.</small>":""}`;
const stp=(f,val,unit,lab,mode)=>`<div class="stp${f==="r"?" r":""}"><button data-act="dec" data-f="${f}" aria-label="Меньше: ${lab}">−</button><label class="val"><input data-f="${f}" inputmode="${mode}" value="${esc(val)}" aria-label="${lab}"${f==="w"?' placeholder="—"':""}><small>${unit}</small></label><button data-act="inc" data-f="${f}" aria-label="Больше: ${lab}">+</button></div>`;
function setsHTML(e,a){const ns=setsFor(e),c=curSet(e);let h="";
  for(let j=0;j<ns;j++){const v=rowVal(e,j,a);
    if(j===c)h+=`<div class="sact" data-row="${e.id}:${j}"><div class="lab"><b>Подход ${j+1}</b> из ${ns}</div><div class="g${e.step?"":" one"}">${e.step?stp("w",fmt(v.w),"кг","вес","decimal"):""}${stp("r",v.r,e.side?"повт / сторону":"повт","повторы","numeric")}<button class="okbig" data-act="ok">${IC.check}Подход ${j+1} сделан</button></div></div>`;
    else h+=`<div class="srow ${v.done?"done":"pend"}" data-row="${e.id}:${j}"><span class="i">${j+1}</span><span class="v">${setTxt(e,v)}</span>${v.done?`<button class="c" data-act="undo" aria-label="Подход ${j+1} сделан. Нажми, чтобы исправить">${IC.check}</button>`:`<span class="c" aria-hidden="true"></span>`}</div>`}
  return h}
function navHTML(e){const d=dr(),k=e.id,dn=doneN(k),nn=esc(nextName(k)),last=exOrder().filter(x=>!stDone(x)&&!d.skip[x]&&x!==k).length===0;
  if(d.skip[k])return`<p class="mute" style="margin:0 0 8px">Пропущено.</p><button class="big" data-nav="next">Дальше: ${nn} ${IC.chev}</button><button class="link" data-nav="unskip">Вернуть упражнение</button>`;
  if(dn>=setsFor(e))return`<button class="big" data-nav="next">Дальше: ${nn} ${IC.chev}</button>`;
  return`<div class="duo"><button class="ghost" data-nav="later"${last?" disabled":""}>${IC.clock}Занят — позже</button>${dn?`<button class="ghost" data-nav="next">Хватит, дальше ${IC.chev}</button>`:`<button class="ghost" data-nav="skip">${IC.skip}Пропустить</button>`}</div>`}
function exCard(e,i){
  const alt=useAlt(e),id=alt?e.alt:e.id,a=advice(e,alt),ns=setsFor(e),isOpen=open.has(e.id),d=dr(),sk=d.skip[e.id],L=LIB[id]||{};
  return`<article class="card ex${sk?" skipped":""}" data-ex="${e.id}">
    <div class="eyebrow">Упражнение ${i+1} из ${days()[day].ex.length}</div><h2 class="ttl">${esc(exName(e,alt))}</h2>
    <div class="chips"><span class="chip">${ns} × ${rr(e)}${e.side?" / сторону":""}</span><span class="chip">${IC.clock}отдых ${mmss(e.rest)}</span>${ns<e.sets?`<span class="chip note">по плану ${e.sets}</span>`:""}</div>
    ${d.busy[e.id]&&doneN(e.id)<ns?`<p class="pnote">Был занят — вернулись к нему.</p>`:""}
    ${advHTML(a)}${e.note?`<p class="pnote">${esc(e.note)}</p>`:""}
    ${e.alt?`<button class="link" data-act="alt">${alt?"Вернуть: "+esc(exName(e,false)):"Заменить на: "+esc(exName(e,true))}</button>`:""}
    <button class="techrow" data-act="tech" aria-expanded="${isOpen}"><span class="ic">${IC.body}</span><span class="tx"><b>Техника</b><span>${esc(L.work||"")}${d3(id)?" · 3D":""}</span></span>${IC.chev}</button>
    ${isOpen?techHTML(id):""}
    <div class="sets">${setsHTML(e,a)}</div><div class="snav">${navHTML(e)}</div></article>`;
}
function refreshEx(card,e){card.querySelector(".sets").innerHTML=setsHTML(e,advice(e,useAlt(e)));card.querySelector(".snav").innerHTML=navHTML(e);const p=$("#v-workout .prog");if(p)p.outerHTML=progHTML()}
const cardioFields=(c,p)=>`<div class="f2" style="margin-top:10px">${[["min","Минут","numeric"],["sp","Скорость, км/ч","decimal"],["inc","Наклон","decimal"],["hr","Пульс макс.","numeric"]].map(([k,l,m])=>`<div><label for="${p}-${k}">${l}</label><input id="${p}-${k}" ${p==="c"?`data-c="${k}"`:""} inputmode="${m}" value="${esc(c[k]||"")}"></div>`).join("")}</div>`;
function walkHTML(){return`<div class="card walk"><div class="eyebrow">Прогулка или кардио отдельно</div><p class="mute">Не считается тренировкой A/B, идёт в минуты кардио за неделю.</p>
  <div class="f2" style="margin-top:10px"><div><label for="w-date">Дата</label><input id="w-date" type="date" value="${today()}"></div><div><label for="w-type">Что</label><select id="w-type"><option>Прогулка</option><option>Дорожка</option><option>Велотренажёр</option><option>Другое</option></select></div></div>
  ${cardioFields({},"w")}<div class="f2" style="margin-top:10px"><div><label for="w-steps">Шаги за день</label><input id="w-steps" inputmode="numeric" placeholder="необязательно"></div><div><label for="w-note">Заметка</label><input id="w-note"></div></div>
  <button class="big" id="w-save">Сохранить прогулку</button><button class="big sec" id="w-cancel">Отмена</button></div>`}
function renderWorkout(){
  day=day||nextDay();document.body.classList.toggle("day-B",day==="B");
  const D=days()[day],w=curWeek(),[pt,pp]=phase(w),d=dr(),n=plan.next,lf=lastFeel(),cur=curStep(),ord=exOrder();
  setTitle(D.name,day);
  if(walkOpen){setTitle("Прогулка");$("#v-workout").innerHTML=walkHTML();return}
  let h=progHTML();
  if(cur==="warm"){
    if(n&&n.note)h+=`<div class="card msgc"><div class="eyebrow">План от тренера${n.date?" · "+esc(pd(n.date).toLocaleDateString("ru-RU",{day:"numeric",month:"long"})):""}</div><p>${esc(n.note)}</p></div>`;
    const nd=nextDay(),other=day==="A"?"B":"A";
    h+=`<div class="card phase"><div class="eyebrow">${esc(pt)}</div><p>${esc(pp)}${lf.elbow&&lf.elbow!=="ok"?" В прошлый раз локоть был не в порядке — жим заменён, верх только лёгкий.":""}</p>
      <p class="mute">${day===nd?`По очереди сегодня ${day}.`:`По очереди — ${nd}, выбрана ${day}.`} <button class="link" data-day="${other}">Сделать ${other}</button></p>${weekHTML()}</div>`;
    const wu=Array.isArray(plan.warmup)?plan.warmup:String(plan.warmup||DEF.warmup).split(/(?<=\.)\s+(?=[А-ЯЁA-Z])/);
    h+=`<div class="card"><div class="eyebrow">Разминка</div><ul class="wu">${wu.map(x=>`<li>${esc(x)}</li>`).join("")}</ul><button class="big" data-nav="warmed">Размялся — к упражнениям ${IC.chev}</button></div>`;
    h+=`<div class="card"><div class="eyebrow">Сегодня</div><ul class="ul">${ord.map(k=>{const e=exById(k);return`<li><button class="li" data-go="${k}"><span class="i">${D.ex.indexOf(e)+1}</span><span class="nm">${esc(exName(e,useAlt(e)))}</span><span class="num mute">${setsFor(e)} × ${rr(e)}</span></button></li>`}).join("")}
      <li><button class="li" data-go="cardio"><span class="i">${IC.heart}</span><span class="nm">Кардио</span><span class="num mute">${esc(String(plan.cardio||DEF.cardio).split(",")[0])}</span></button></li></ul></div>`;
    h+=`<p class="foot">Сегодня только прогулка? <button class="link" data-walk="1">Записать прогулку</button></p>`;
  }else if(cur==="cardio"){const c=d.cardio||{};
    h+=`<div class="card"><div class="eyebrow">Кардио после силовой</div><p>${esc(plan.cardio||DEF.cardio)}</p>${cardioFields(c,"c")}
      <button class="big" data-nav="next">Дальше: итог ${IC.chev}</button><button class="link mute" data-nav="next" style="display:block;margin:6px auto 0">Без кардио — к итогу</button></div>`;
  }else if(cur==="end"){const f=d.feel||{},c=d.cardio||{};
    const sum=ord.map(k=>{const e=exById(k),ns=setsFor(e),dn=doneN(k);return`<li><span>${esc(exName(e,useAlt(e)))}</span><span class="${dn>=ns?"okc":"mute"}">${dn>=ns?"✓ "+dn+"/"+ns:dn?dn+"/"+ns:d.skip[k]?"пропущено":d.busy[k]?"занят, не дошёл":"не сделано"}</span></li>`}).join("");
    h+=`<div class="card"><div class="eyebrow">Итог</div><ul class="sum">${sum}<li><span>Кардио</span><span class="${num(c.min)?"okc":"mute"}">${num(c.min)?esc(c.min)+" мин":"нет"}</span></li></ul></div>`;
    h+=`<div class="card"><div class="eyebrow">Суставы после тренировки</div><div class="feel">${[["knee","Колено"],["elbow","Локоть"],["neck","Шея"]].map(([k,l])=>`<div><label>${l}</label><div class="seg" role="group" aria-label="${l}">${[["ok","Ок"],["d","Дискомфорт"],["p","Боль"]].map(([v,t])=>`<button data-feel="${k}" data-v="${v}" aria-pressed="${f[k]===v}">${t}</button>`).join("")}</div></div>`).join("")}</div></div>`;
    h+=`<div class="card"><label for="note">Заметка</label><input id="note" value="${esc(d.note||"")}" placeholder="Самочувствие, что было тяжело"><button class="big" id="finish">Завершить и сохранить</button><button class="link danger" id="clearDay" style="display:block;margin:6px auto 0">Очистить черновик</button></div>`;
  }else{const e=exById(cur);h+=exCard(e,D.ex.indexOf(e))}
  $("#v-workout").innerHTML=h;
  animate();
}
function techHTML(id){const e=LIB[id];if(!e)return"";
  const src=navigator.onLine!==false&&d3(id);   // есть 3D и сеть — модель прямо здесь; без сети — схема
  if(src)return`<div class="tech">${v3HTML(src,"3D: "+e.name)}<ol>${e.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol><b>Частые ошибки</b><ul>${e.errors.map(s=>`<li>${esc(s)}</li>`).join("")}</ul></div>`;const V=window.EXLIB.views(id),vi=Math.min(tview[id]||0,V.length-1),v=V[vi];
  const sw=V.length>1?`<div class="seg" role="group" aria-label="Ракурс">${V.map((x,i)=>`<button data-act="view" data-vi="${i}" aria-pressed="${i===vi}">${esc(x.label)}</button>`).join("")}</div>`:"";
  return`<div class="tech">${sw}<svg viewBox="0 0 240 180" data-fig="${id}" data-vi="${vi}" role="img" aria-label="Схема: ${esc(e.name)}, вид ${esc(v.label.toLowerCase())}">${window.EXLIB.render(id,0,vi)}</svg>${V.length>1?"":`<div class="cap">Вид ${esc(v.label.toLowerCase())}</div>`}${v.note?`<p class="vnote">${esc(v.note)}</p>`:""}<ol>${e.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol><b>Частые ошибки</b><ul>${e.errors.map(s=>`<li>${esc(s)}</li>`).join("")}</ul></div>`}
/* ---------- 3D: встроенная модель и полный экран ---------- */
const v3HTML=(src,title)=>`<div class="v3d"><iframe src="${esc(src)}" title="${esc(title)}"></iframe><button class="v3fs" data-v3fs aria-label="На весь экран">⛶</button></div>`;
function v3set(w,on){w.classList.toggle("fs",on);document.body.classList.toggle("v3lock",on);const b=w.querySelector(".v3fs");b.textContent=on?"✕":"⛶";b.setAttribute("aria-label",on?"Свернуть":"На весь экран");if(!on&&w.dataset.tmp)w.remove()}
function v3open(w){v3set(w,true);history.pushState({v3:1},"")}
function v3close(){if(history.state&&history.state.v3)history.back();else{const w=document.querySelector(".v3d.fs");if(w)v3set(w,false)}}
addEventListener("popstate",()=>{const w=document.querySelector(".v3d.fs");if(w)v3set(w,false)});   // «Назад» на телефоне сворачивает
document.addEventListener("click",ev=>{const b=ev.target.closest("[data-v3fs],[data-v3]");if(!b)return;
  if(b.dataset.v3){const w=document.createElement("div");w.innerHTML=v3HTML(b.dataset.v3,b.textContent);const el=w.firstChild;el.dataset.tmp=1;document.body.append(el);v3open(el);return}
  const w=b.closest(".v3d");w.classList.contains("fs")?v3close():v3open(w)});
let raf=0;const still=matchMedia("(prefers-reduced-motion: reduce)");
function animate(){cancelAnimationFrame(raf);const figs=[...document.querySelectorAll("svg[data-fig]")];if(!figs.length)return;
  const step=ms=>{const t=still.matches?(Math.floor(ms/2500)%2):window.EXLIB.phase(ms);for(const s of figs)if(s.isConnected)s.innerHTML=window.EXLIB.render(s.dataset.fig,t,Number(s.dataset.vi)||0);raf=requestAnimationFrame(step)};raf=requestAnimationFrame(step)}

/* ---------- экран не гаснет во время тренировки ---------- */
let wl=null,wlWant=false,wlT=0,wlTold=false;
async function wakeOn(){wlWant=true;clearTimeout(wlT);wlT=setTimeout(wakeOff,25*60e3);
  if(wl||!("wakeLock" in navigator)||document.visibilityState!=="visible")return;
  try{wl=await navigator.wakeLock.request("screen");wl.addEventListener("release",()=>{wl=null});if(!wlTold){wlTold=true;toast("Экран не погаснет до конца тренировки")}}catch(e){}}
function wakeOff(){wlWant=false;clearTimeout(wlT);if(wl){wl.release().catch(()=>{});wl=null}}

/* ---------- rest timer ---------- */
let rest={end:0,total:0,iv:0,next:"",what:""};
const restN=()=>{$("#restN").innerHTML=`Отдых${rest.what?" · "+esc(rest.what):""}${rest.next?`<b>${esc(rest.next)}</b>`:""}`};
function startRest(sec,what,next){rest.total=sec;rest.end=Date.now()+sec*1000;rest.what=what||"";rest.next=next||"";const r=$("#rest");r.hidden=false;r.classList.remove("over");document.body.classList.add("resting");restN();clearInterval(rest.iv);rest.iv=setInterval(tickRest,250);tickRest()}
function tickRest(){const left=Math.max(0,rest.end-Date.now()),s=Math.ceil(left/1000),r=$("#rest");
  $("#restB").style.width=(rest.total?left/(rest.total*1000)*100:0)+"%";
  if(left>0){$("#restT").textContent=mmss(s);return}
  if(!r.classList.contains("over")){r.classList.add("over");$("#restT").textContent="Пора";$("#restN").innerHTML=`Отдых прошёл${rest.what?" · "+esc(rest.what):""}${rest.next?`<b>${esc(rest.next)}</b>`:""}`;try{navigator.vibrate&&navigator.vibrate([250,120,250])}catch(e){}setTimeout(()=>{if(Date.now()-rest.end>9000)stopRest()},10000)}}
function stopRest(){clearInterval(rest.iv);$("#rest").hidden=true;document.body.classList.remove("resting")}
$("#restStop").onclick=stopRest;$("#restAdd").onclick=()=>{rest.end=Math.max(rest.end,Date.now())+30000;rest.total+=30;$("#rest").classList.remove("over");restN();tickRest()};

/* ---------- workout events ---------- */
const exById=id=>days()[day].ex.find(e=>e.id===id);
$("#v-workout").addEventListener("click",ev=>{
  const b=ev.target.closest("button");if(!b)return;
  if(b.dataset.day){day=b.dataset.day;open.clear();renderWorkout();scrollTo({top:0});return}
  if(b.dataset.walk){walkOpen=true;renderWorkout();return}
  if(b.id==="w-cancel"){walkOpen=false;renderWorkout();return}
  if(b.id==="w-save")return saveWalk();
  if(b.dataset.go){setCur(b.dataset.go);open.clear();renderWorkout();return}
  if(b.dataset.nav){const d=dr(),k=curStep(),a=b.dataset.nav;
    if(a==="warmed"){d.warmed=true;goNext("warm")}
    else if(a==="next")goNext(k);
    else if(a==="skip"){d.skip[k]=1;goNext(k)}
    else if(a==="unskip"){delete d.skip[k];keepDraft()}
    else if(a==="later"){const nx=nextFrom(k),o=exOrder().filter(x=>x!==k);o.push(k);d.order=o;d.busy[k]=1;delete d.skip[k];setCur(nx);
      toast("Вернёмся к нему в конце")}
    keepDraft();open.clear();renderWorkout();scrollTo({top:0});return}
  if(b.dataset.feel){const d=dr();d.feel[b.dataset.feel]=d.feel[b.dataset.feel]===b.dataset.v?undefined:b.dataset.v;keepDraft();for(const x of b.parentNode.children)x.setAttribute("aria-pressed",d.feel[b.dataset.feel]===x.dataset.v);return}
  if(b.id==="finish")return finish();
  if(b.id==="clearDay"){if(b.dataset.sure){delete draft[day];keepDraft();wakeOff();renderWorkout();toast("Черновик очищен")}else{b.dataset.sure=1;b.textContent="Точно очистить?"}return}
  const card=b.closest("[data-ex]");if(!card)return;const e=exById(card.dataset.ex);if(!e)return;const alt=useAlt(e),a=advice(e,alt);
  if(b.dataset.act==="tech"){open.has(e.id)?open.delete(e.id):open.add(e.id);renderWorkout();return}
  if(b.dataset.act==="view"){tview[alt?e.alt:e.id]=Number(b.dataset.vi);renderWorkout();return}
  if(b.dataset.act==="alt"){const d=dr();d.alt[e.id]=!alt;delete d.sets[e.id];keepDraft();renderWorkout();return}
  const row=b.closest("[data-row]");if(!row)return;const j=Number(row.dataset.row.split(":")[1]);
  if(b.dataset.act==="inc"||b.dataset.act==="dec"){const f=b.dataset.f,st=f==="w"?(e.step||2.5):1,cur=rowVal(e,j,a);let v=num(cur[f])+(b.dataset.act==="inc"?st:-st);v=Math.max(0,Math.round(v*100)/100);setRow(e,j,{[f]:v},a);row.querySelector(`input[data-f="${f}"]`).value=f==="w"?fmt(v):v;return}
  if(b.dataset.act==="ok"){const wi=row.querySelector('input[data-f="w"]'),ri=row.querySelector('input[data-f="r"]');
    if(wi&&!num(wi.value)){toast("Укажи вес");wi.focus();return}
    setRow(e,j,{done:true,w:wi?num(wi.value):"",r:num(ri.value)},a);refreshEx(card,e);wakeOn();
    const c=curSet(e);if(c>=0){const v=rowVal(e,c,a);startRest(e.rest||90,`подход ${c+1}`,(e.step&&num(v.w)?fmt(v.w)+" кг × ":"")+v.r)}else startRest(e.rest||90,"дальше",nextName(e.id));return}
  if(b.dataset.act==="undo"){setRow(e,j,{done:false},a);refreshEx(card,e);return}
});
$("#v-workout").addEventListener("input",ev=>{
  const t=ev.target;
  if(t.id==="note"){dr().note=t.value;keepDraft();return}
  if(t.dataset.c){dr().cardio[t.dataset.c]=t.value.trim();keepDraft();return}
  const row=t.closest("[data-row]");if(!row)return;const[id,j]=row.dataset.row.split(":");const e=exById(id);if(!e)return;
  setRow(e,Number(j),{[t.dataset.f]:t.value.trim()},advice(e,useAlt(e)));
});
function finish(){
  const d=dr(),ex=[];
  for(const e of days()[day].ex){const alt=useAlt(e),sets=(d.sets[e.id]||[]).filter(x=>x&&x.done).map(x=>({w:e.step?num(x.w):0,r:num(x.r)}));
    if(sets.length)ex.push(Object.assign({id:e.id,name:exName(e,alt),sets},alt?{alt:true}:{}))}
  const c=d.cardio||{},cardio=num(c.min)?{min:num(c.min),sp:c.sp||"",inc:c.inc||"",hr:c.hr||""}:null;
  const feel={};for(const k of["knee","elbow","neck"])if(d.feel&&d.feel[k])feel[k]=d.feel[k];
  if(!ex.length&&!cardio){toast("Отметь ✓ хотя бы один подход или впиши кардио");return}
  const s={v:2,id:uid(),ts:Date.now(),date:today(),day,ex,note:(d.note||"").slice(0,500)};
  const skipped=days()[day].ex.filter(e=>!ex.some(x=>x.id===e.id)).map(e=>({id:e.id,name:exName(e,useAlt(e)),why:d.skip[e.id]?"пропущено":d.busy[e.id]?"занят":"не сделано"}));
  if(skipped.length)s.skipped=skipped;
  if(cardio)s.cardio=cardio;if(Object.keys(feel).length)s.feel=feel;
  s._file=`sessions/${s.date}_${s.day}_${s.id}.json`;
  sessions.push(s);enqueue("put",s._file,s);delete draft[day];keepDraft();
  day=nextDay();open.clear();stopRest();wakeOff();renderAll();scrollTo({top:0});toast(`Сохранено. Следующая — ${day}`);doSync();
}
/* отдельная прогулка/кардио: своя запись, в чередование A/B не входит */
function saveWalk(){
  const v=k=>$("#w-"+k).value.trim(),min=num(v("min"));
  if(!min){toast("Укажи минуты");$("#w-min").focus();return}
  const s={v:2,kind:"cardio",id:uid(),ts:Date.now(),date:v("date")||today(),cardio:{type:v("type"),min,sp:v("sp"),inc:v("inc"),hr:v("hr")}};
  if(num(v("steps")))s.steps=num(v("steps"));if(v("note"))s.note=v("note").slice(0,500);
  s._file=`sessions/${s.date}_walk_${s.id}.json`;
  sessions.push(s);enqueue("put",s._file,s);walkOpen=false;renderAll();toast("Прогулка сохранена");doSync();
}

/* ---------- log ---------- */
const FL={ok:"ок",d:"дискомфорт",p:"боль"},JN={knee:"колено",elbow:"локоть",neck:"шея"};
function renderLog(){
  const L=sorted();
  let h=`<h2>Журнал</h2><div class="card"><div class="eyebrow">Эта неделя</div>${weekHTML()}</div><button class="ghost wbtn" data-walk-log="1" style="margin-bottom:8px">＋ Прогулка или кардио</button>`;
  if(!L.length){$("#v-log").innerHTML=h+`<div class="empty">Пока пусто. Отметь подходы галочкой и нажми «Завершить» — тренировка появится здесь.</div>`;return}
  h+=`<ul class="log">${L.map(s=>{
    const dt=pd(s.date).toLocaleDateString("ru-RU",{weekday:"short",day:"numeric",month:"long"});
    const rows=(s.ex||[]).map(e=>`${esc(e.name)}: ${(e.sets||[]).map(x=>(num(x.w)?fmt(x.w)+"×":"")+esc(x.r)).join(", ")}`).join("<br>");
    const cd=s.cardio?`${esc(s.cardio.min)} мин${s.cardio.sp?", "+esc(s.cardio.sp)+" км/ч":""}${s.cardio.inc?", наклон "+esc(s.cardio.inc):""}${s.cardio.hr?", пульс до "+esc(s.cardio.hr):""}`:"";
    const walk=!isAB(s),c=cd&&!walk?`<br>Кардио: ${cd}`:"";
    const sk=s.skipped&&s.skipped.length?`<br>Не сделано: ${s.skipped.map(x=>esc(x.name)+" ("+esc(x.why)+")").join(", ")}`:"";
    const f=s.feel?`<br>Суставы: ${Object.entries(s.feel).map(([k,v])=>esc(JN[k]||k)+" — "+esc(FL[v]||v)).join(", ")}`:"";
    return`<li><div class="top"><b><span class="dot" style="background:${walk?"var(--ok)":CLR[s.day]||"#888"}"></span>${esc(dt)} · ${walk?esc(s.cardio&&s.cardio.type||"Кардио"):esc(s.day)}</b>${s._synced?"":`<span class="tag">не отправлено</span>`}</div>
      <div class="rows">${walk?cd+(s.steps?`<br>Шаги за день: ${esc(s.steps.toLocaleString("ru-RU"))}`:""):(rows||"без силовой")+c+sk+f}${s.note?`<br>Заметка: ${esc(s.note)}`:""}</div>
      <button class="sm" style="margin-top:8px" data-del="${esc(s.id)}">${pendingDel===s.id?"Точно удалить?":"Удалить"}</button></li>`}).join("")}</ul>`;
  $("#v-log").innerHTML=h;
}
$("#v-log").addEventListener("click",ev=>{if(ev.target.closest("[data-walk-log]")){walkOpen=true;show("workout");scrollTo({top:0});return}
  const b=ev.target.closest("[data-del]");if(!b)return;const id=b.dataset.del;
  if(pendingDel!==id){pendingDel=id;renderLog();return}pendingDel=null;
  const s=sessions.find(x=>x.id===id);if(!s)return;sessions=sessions.filter(x=>x.id!==id);removeRemote(s);renderAll();doSync()});

/* ---------- measurements ---------- */
const MW=[["weight","Вес, кг","Вес"],["waist","Талия, см","Талия"],["fat","Жир, %","Жир"],["visc","Висц. индекс","Висц."],["muscle","Мышцы, кг","Мышцы"],["rhr","Пульс покоя","Пульс"]];
const MC=[["neck","Шея, см","Шея"],["hips","Бёдра (таз), см","Таз"],["chest","Грудь, см","Грудь"],["arm","Бицепс, см","Бицепс"],["thigh","Бедро, см","Бедро"]];
const MF=[...MW,...MC];
/* % жира по формуле ВМС США (мужчины): талия по пупку, шея под кадыком, рост */
const navy=m=>{const h=num(plan.height),w=num(m.waist),n=num(m.neck);if(!h||!w||!n||w<=n)return null;return Math.round((495/(1.0324-.19077*Math.log10(w-n)+.15456*Math.log10(h))-450)*10)/10};
const has=(m,F)=>F.some(([k])=>m[k]!=null&&m[k]!=="");
function mTable(L,F,extra){
  return`<div class="scroll"><table><thead><tr><th>Дата</th>${F.map(([,,t])=>`<th class="num">${t}</th>`).join("")}${extra?`<th class="num">${extra[0]}</th>`:""}<th></th></tr></thead><tbody>${L.map(m=>`<tr><td class="num">${esc(pd(m.date).toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit",year:"2-digit"}))}${m._synced?"":' <span class="tag">•</span>'}</td>${F.map(([k])=>`<td class="num">${m[k]!=null&&m[k]!==""?esc(fmt(m[k])):"—"}</td>`).join("")}${extra?`<td class="num">${extra[1](m)??"—"}</td>`:""}<td><button class="sm" data-mdel="${esc(m.id)}">${pendingDel===m.id?"Точно?":"×"}</button></td></tr>`).join("")}</tbody></table></div>`}
function renderMeas(){
  const L=[...meas].sort((a,b)=>a.date<b.date?1:-1);
  const lastC=L.find(m=>has(m,MC)),days=lastC?Math.round((pd(today())-pd(lastC.date))/864e5):null;
  const inp=([k,l])=>`<div><label for="m-${k}">${l}</label><input id="m-${k}" inputmode="decimal"></div>`;
  let h=`<h2>Замеры</h2><div class="card">
    <h3 class="mh" style="margin-top:0">Раз в неделю</h3><p class="mute" style="margin:0 0 8px">Утром, натощак, после туалета. Талия — по пупку, на спокойном выдохе. Пульс — сразу после пробуждения, лёжа, за 1 минуту.</p>
    <div class="f2"><div><label for="m-date">Дата</label><input id="m-date" type="date" value="${today()}"></div>${MW.map(inp).join("")}</div>
    <h3 class="mh">Обхваты, раз в 2 недели${days!=null?` <span class="mute">· последний ${days?days+" дн. назад":"сегодня"}</span>`:""}</h3>
    <p class="mute" style="margin:0 0 8px">Шея — под кадыком. Таз — по самой выступающей части ягодиц. Грудь — по соскам, на выдохе. Бицепс — напряжённый, в самом толстом месте, правая рука. Бедро — под ягодицей, правая нога. Лента плотно, без утягивания.</p>
    <div class="f2">${MC.map(inp).join("")}</div>
    <button class="big" id="m-save">Сохранить замер</button></div>`;
  const LW=L.filter(m=>has(m,MW)),LC=L.filter(m=>has(m,MC));
  if(L.length){
    if(LW.length){h+=`<h3 class="mh">Вес и весы</h3>`+mTable(LW,MW);
      const w=LW.filter(m=>m.weight);if(w.length>1)h+=`<p class="mute">Вес: ${fmt(w[w.length-1].weight)} → ${fmt(w[0].weight)} кг (${fmt(Math.round((w[0].weight-w[w.length-1].weight)*10)/10)}).</p>`;
      const t=LW.filter(m=>m.waist);if(t.length>1)h+=`<p class="mute">Талия: ${fmt(t[t.length-1].waist)} → ${fmt(t[0].waist)} см.</p>`}
    if(LC.length){h+=`<h3 class="mh">Обхваты</h3>`+mTable(LC,MC,["Жир ВМС",m=>{const v=navy(m);return v==null?null:fmt(v)+" %"}]);
      h+=`<p class="mute">«Жир ВМС» — % жира по талии, шее и росту (формула ВМС США). Нужен, чтобы сверять с весами: им точность ±3–5 %. Считается, если в одном замере есть и талия, и шея.</p>`}
  }else h+=`<div class="empty">Замеров пока нет.</div>`;
  $("#v-meas").innerHTML=h;
}
$("#v-meas").addEventListener("click",ev=>{const b=ev.target.closest("button");if(!b)return;
  if(b.id==="m-save"){const m={v:1,id:uid(),date:$("#m-date").value||today()};let any=false;for(const[k]of MF){const v=$("#m-"+k).value.trim();if(v){m[k]=num(v);any=true}}
    if(!any){toast("Заполни хотя бы одно поле");return}m._file=`measurements/${m.date}_${m.id}.json`;meas.push(m);enqueue("put",m._file,m);renderMeas();toast("Замер сохранён");doSync();return}
  if(b.dataset.mdel){const id=b.dataset.mdel;if(pendingDel!==id){pendingDel=id;renderMeas();return}pendingDel=null;const m=meas.find(x=>x.id===id);meas=meas.filter(x=>x.id!==id);if(m)removeRemote(m);renderMeas();doSync()}});

/* ---------- more ---------- */
function renderMore(){
  const g=plan.goals;
  let h=`<h2>План и цели</h2>`;
  if(g&&g.rows)h+=`<div class="scroll"><table><thead><tr>${g.head.map(x=>`<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${g.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${g.note?`<p class="mute">${esc(g.note)}</p>`:""}`;
  h+=`<h3 style="margin-top:16px">Правила</h3><ol class="rules">${(plan.rules||DEF.rules).map(r=>`<li>${esc(r)}</li>`).join("")}</ol>`;
  if(plan.updated)h+=`<p class="mute">План обновлён: ${esc(plan.updated)}</p>`;
  h+=`<h2 style="margin-top:24px">3D: техника и мышцы</h2><div class="btns"><button class="sm" data-v3="proto3d/">Упражнения в 3D</button><button class="sm" data-v3="proto3d/?mode=atlas">Атлас мышц</button></div>`;
  h+=`<h2 style="margin-top:24px">Синхронизация</h2><div class="card">
    <p class="mute" style="margin:0 0 8px">Записи копятся на телефоне и уходят в закрытый репозиторий GitHub, когда есть интернет. Оттуда же приходит план.</p>
    <div class="f2"><div><label for="s-owner">Владелец</label><input id="s-owner" value="${esc(cfg.owner)}" autocapitalize="off"></div><div><label for="s-repo">Репозиторий</label><input id="s-repo" value="${esc(cfg.repo)}" autocapitalize="off"></div></div>
    <label for="s-token" style="margin-top:10px">Токен GitHub (fine-grained, доступ только к этому репозиторию)</label><input id="s-token" type="password" value="${esc(cfg.token)}" autocomplete="off" placeholder="github_pat_…">
    <button class="big" id="s-save">Сохранить и проверить</button><button class="big sec" id="s-sync">Синхронизировать сейчас</button>
    <p id="s-msg" class="mute" style="margin-top:10px">${esc(sync.msg||"")}${sync.last?` Последняя синхронизация: ${new Date(sync.last).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}.`:""} Не отправлено: ${queue.length}.</p></div>
    <p class="mute">Версия ${VERSION}. Данные хранятся на этом телефоне и в твоём репозитории.</p><button class="sm" id="s-hard" style="width:100%">Обновить приложение принудительно</button>`;
  $("#v-more").innerHTML=h;
}
$("#v-more").addEventListener("click",async ev=>{const b=ev.target.closest("button");if(!b)return;
  if(b.id==="s-hard"){b.textContent="Обновляю…";try{for(const k of await caches.keys())await caches.delete(k);const r=await navigator.serviceWorker.getRegistration();if(r){await r.update();if(r.installing||r.waiting)await new Promise(ok=>{navigator.serviceWorker.addEventListener("controllerchange",ok,{once:true});setTimeout(ok,8000)})}}catch(e){}location.reload();return}
  if(b.id==="s-save"){cfg={owner:$("#s-owner").value.trim(),repo:$("#s-repo").value.trim(),token:$("#s-token").value.trim(),branch:cfg.branch||"main"};LS.set("t.cfg",cfg);
    sync.msg="Проверяю…";renderMore();try{const r=await gh(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`);if(!r.ok)throw new Error(errText(r.status));sync.msg="Доступ есть.";sync.err=false;await doSync()}catch(e){sync.msg=e.message;sync.err=true}renderMore();renderHeader();return}
  if(b.id==="s-sync"){await doSync();renderMore()}});

/* ---------- sync ---------- */
const b64=s=>{const u=new TextEncoder().encode(s);let x="";for(let i=0;i<u.length;i+=8192)x+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(x)};
const clean=o=>{const c={};for(const k in o)if(k[0]!=="_")c[k]=o[k];return c};
const errText=st=>st===401?"Токен не подходит или истёк.":st===403?"Нет прав: у токена должен быть доступ Contents — Read and write.":st===404?"Репозиторий не найден или у токена нет к нему доступа.":"Ошибка GitHub ("+st+").";
function gh(url,o){o=o||{};return fetch(url,{method:o.method||"GET",cache:"no-store",headers:Object.assign({Authorization:"Bearer "+cfg.token,"X-GitHub-Api-Version":"2022-11-28",Accept:o.raw?"application/vnd.github.raw+json":"application/vnd.github+json"},o.body?{"Content-Type":"application/json"}:{}),body:o.body?JSON.stringify(o.body):undefined})}
const cUrl=p=>`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${p.split("/").map(encodeURIComponent).join("/")}`;
function enqueue(op,path,rec){queue=queue.filter(q=>q.path!==path);queue.push(op==="put"?{op,path,body:JSON.stringify(clean(rec),null,1)}:{op,path});save()}
function removeRemote(r){if(r._synced)enqueue("del",r._file);else{queue=queue.filter(q=>q.path!==r._file);save()}}
async function pushQueue(){
  for(const q of[...queue]){
    if(q.op==="put"){const r=await gh(cUrl(q.path),{method:"PUT",body:{message:"add "+q.path,content:b64(q.body),branch:cfg.branch||"main"}});
      if(!(r.ok||r.status===422))throw new Error(errText(r.status));
      for(const L of[sessions,meas]){const x=L.find(y=>y._file===q.path);if(x)x._synced=true}}
    else{const g=await gh(cUrl(q.path));if(g.status!==404){if(!g.ok)throw new Error(errText(g.status));const j=await g.json();const r=await gh(cUrl(q.path),{method:"DELETE",body:{message:"delete "+q.path,sha:j.sha,branch:cfg.branch||"main"}});if(!r.ok&&r.status!==404)throw new Error(errText(r.status))}}
    queue=queue.filter(x=>x!==q);save();
  }
}
async function pullDir(dir,list){
  const r=await gh(cUrl(dir));if(r.status===404)return list;if(!r.ok)throw new Error(errText(r.status));
  const files=(await r.json()).filter(f=>f.type==="file"&&f.name.endsWith(".json")),names=new Set(files.map(f=>f.path)),have=new Set(list.map(x=>x._file));
  const pend=new Set(queue.map(q=>q.path));
  list=list.filter(x=>!x._synced||names.has(x._file)||pend.has(x._file));
  for(const f of files)if(!have.has(f.path)){const g=await gh(cUrl(f.path),{raw:true});if(g.ok){try{const o=JSON.parse(await g.text());o._file=f.path;o._synced=true;list.push(o)}catch(e){}}}
  return list;
}
async function doSync(){
  if(sync.busy||!cfg.token)return;
  if(!navigator.onLine){sync.msg="Нет интернета — отправлю, когда появится.";renderHeader();return}
  sync.busy=true;renderHeader();
  try{
    await pushQueue();
    const p=await gh(cUrl("plan.json"),{raw:true});
    if(p.ok){try{plan=JSON.parse(await p.text());LS.set("t.plan",plan)}catch(e){}}else if(p.status!==404)throw new Error(errText(p.status));
    sessions=await pullDir("sessions",sessions);meas=await pullDir("measurements",meas);save();
    sync.err=false;sync.msg="Синхронизировано.";sync.last=Date.now();LS.set("t.last",sync.last);
  }catch(e){sync.err=true;sync.msg=e.message||"Ошибка сети"}
  sync.busy=false;renderAll(true);
}

/* ---------- shell ---------- */
let tt=0;function toast(m){const t=$("#toast");t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,2600)}
function show(v){view=v;LS.set("t.view",v);for(const k of["workout","log","meas","more"])$("#v-"+k).hidden=k!==v;for(const b of document.querySelectorAll("nav.tabs button"))b.setAttribute("aria-current",b.dataset.v===v?"page":"false");
  if(v==="workout")renderWorkout();else{cancelAnimationFrame(raf);setTitle(v==="log"?"Журнал":v==="meas"?"Замеры":"План и настройки")}
  if(v==="log")renderLog();if(v==="meas")renderMeas();if(v==="more")renderMore()}
function renderAll(fromSync){renderHeader();
  const ae=document.activeElement,typing=ae&&ae.tagName==="INPUT"&&ae.closest(".main");
  if(fromSync&&(typing||(view==="workout"&&document.querySelector("#v-workout .v3d")))){if(view==="log")renderLog();return}
  show(view)}
document.querySelector("nav.tabs").addEventListener("click",ev=>{const b=ev.target.closest("button");if(b){show(b.dataset.v);scrollTo({top:0})}});
$("#pill").onclick=()=>show("more");
addEventListener("online",doSync);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){doSync();if(!$("#rest").hidden)tickRest();if(wlWant)wakeOn()}});

if("serviceWorker" in navigator){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then(r=>{document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")r.update().catch(()=>{})})}).catch(()=>{});
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(had)$("#upd").hidden=false});
  $("#upd").onclick=()=>location.reload();
}
day=nextDay();renderHeader();show(view);doSync();
})();
