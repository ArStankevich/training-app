/* Библиотека упражнений: схемы движения, ракурсы, работающие мышцы и техника. Без личных данных. */
(function(){
const T=58,N=7,HR=10,TH=46,SH=44,FT=14,UA=32,FA=30,GY=168;
const R=Math.PI/180;
const dir=a=>[Math.cos(a*R),Math.sin(a*R)];
const add=(p,a,l)=>{const d=dir(a);return[p[0]+d[0]*l,p[1]+d[1]*l]};
const ang=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0])/R;
const f=n=>Math.round(n*10)/10;
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const unit=v=>{const l=Math.hypot(v[0],v[1]);return l>1e-6?[v[0]/l,v[1]/l]:[1,0]};
const mv=(p,v,k)=>[p[0]+v[0]*k,p[1]+v[1]*k];
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const sn=d=>Math.sin(d*R);
const kf=(K,t)=>{const n=K.length-1,x=Math.min(n-1e-6,Math.max(0,t*n)),i=Math.floor(x);return lerp(K[i],K[i+1],x-i)};
function ik(A,G,L1,L2,s){
  const dx=G[0]-A[0],dy=G[1]-A[1];let d=Math.hypot(dx,dy);
  d=Math.max(Math.abs(L1-L2)+.5,Math.min(L1+L2-.5,d));
  const b=Math.atan2(dy,dx)/R,a1=Math.acos((L1*L1+d*d-L2*L2)/(2*L1*d))/R;
  const m=add(A,b+s*a1,L1);return[m,add(m,ang(m,G),L2)];
}
function mix(a,b,t){
  if(typeof a==="number")return typeof b==="number"?a+(b-a)*t:a;
  if(Array.isArray(a))return a.map((v,i)=>mix(v,b&&b[i],t));
  if(a&&typeof a==="object"){const o={};for(const k in a)o[k]=(k==="k"||k==="e"||k==="rel")?a[k]:mix(a[k],b?b[k]:a[k],t);return o}
  return a;
}
/* --- примитивы --- */
const Ln=(p,q,w,c)=>`<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(q[0])}" y2="${f(q[1])}" stroke-width="${w}" class="${c||"eq"}"/>`;
const Ci=(p,r,c)=>`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${r}" class="${c||"eqf"}"/>`;
const Re=(x,y,w,h,c,rx)=>`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${rx??3}" class="${c||"eqf"}"/>`;
const Tx=(x,y,s,c)=>`<text x="${x}" y="${y}" class="lbl ${c||""}">${s}</text>`;
const ground=(a,b,y)=>Ln([a??8,y??GY],[b??232,y??GY],2,"gr");
/* капсула с разными радиусами на концах — сегмент тела */
function capD(p,q,r1,r2){const d=unit(sub(q,p)),n=[-d[1],d[0]],a=mv(p,n,r1),b=mv(q,n,r2),c=mv(q,n,-r2),e=mv(p,n,-r1);
  return`M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}A${r2} ${r2} 0 0 0 ${f(c[0])} ${f(c[1])}L${f(e[0])} ${f(e[1])}A${r1} ${r1} 0 0 0 ${f(a[0])} ${f(a[1])}Z`}
const cirD=(p,r)=>`M${f(p[0]-r)} ${f(p[1])}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
function smooth(P){const n=P.length;let s=`M${f(P[0][0])} ${f(P[0][1])}`;
  for(let i=0;i<n;i++){const a=P[(i-1+n)%n],b=P[i],c=P[(i+1)%n],d=P[(i+2)%n];
    s+=`C${f(b[0]+(c[0]-a[0])/6)} ${f(b[1]+(c[1]-a[1])/6)} ${f(c[0]-(d[0]-b[0])/6)} ${f(c[1]-(d[1]-b[1])/6)} ${f(c[0])} ${f(c[1])}`}
  return s+"Z"}
/* цепочка частей тела: общий контур + объёмная заливка */
function chain(ds,far){const p=ds.map(d=>`<path d="${d}"/>`).join("");return far?`<g class="sk fr">${p}</g>`:`<g class="ol">${p}</g><g class="sk">${p}</g>`}
const Mu=(c,a,rx,ry)=>`<ellipse cx="${f(c[0])}" cy="${f(c[1])}" rx="${rx}" ry="${ry}" transform="rotate(${f(a)} ${f(c[0])} ${f(c[1])})" class="mu"/>`;

/* --- вид сбоку --- */
const TORSO=[[-5,-7],[5,-12],[18,-9],[32,-9.5],[46,-11],[58,-8],[63,-2],[62,5],[54,10.5],[42,10],[30,9.5],[17,11],[5,10],[-5,5]];
function side(p,eqf,mus){
  const J={hip:p.hip,ta:p.torso};
  J.sh=add(p.hip,p.torso,T);const ha=p.head??p.torso;J.hd=add(J.sh,ha,N+HR);
  const leg=L=>{let k,a;if(L.ank)[k,a]=ik(J.hip,L.ank,TH,SH,L.k??-1);else{k=add(J.hip,L.th,TH);a=add(k,L.sh,SH)}const sa=ang(k,a);return{k,a,sa,t:add(a,L.foot??(sa-90),FT)}};
  const arm=A=>{let e,h;if(A.rh)[e,h]=ik(J.sh,add(add(J.sh,p.torso,A.rh[0]),p.torso+90,A.rh[1]),UA,FA,A.e??1);else if(A.hand)[e,h]=ik(J.sh,A.hand,UA,FA,A.e??1);else{const o=A.rel?p.torso:0;e=add(J.sh,A.ua+o,UA);h=add(e,A.fa+o,FA)}return{e,h}};
  const nl=leg(p.leg),na=arm(p.arm),fl=p.farLeg&&leg(p.farLeg),fa=p.farArm&&arm(p.farArm);
  Object.assign(J,{knee:nl.k,ank:nl.a,sa:nl.sa,toe:nl.t,elb:na.e,hand:na.h});
  if(fl)Object.assign(J,{fknee:fl.k,fank:fl.a});if(fa)Object.assign(J,{felb:fa.e,fhand:fa.h});
  const E=eqf?eqf(J,p):{},M=new Set(mus||[]);
  const L=(u,v)=>add(add(J.hip,J.ta,u),J.ta+90,v);
  const legD=l=>[capD(J.hip,l.k,8.5,6),capD(l.k,l.a,5.8,3.8),capD(add(l.a,ang(l.a,l.t)+180,3),l.t,3.8,2.4)];
  const armD=a=>[capD(J.sh,a.e,5.4,4.2),capD(a.e,a.h,4.2,3.2),cirD(a.h,3.8)];
  let s="";
  if(fl)s+=chain(legD(fl),1);if(fa)s+=chain(armD(fa),1);
  s+=E.back||"";
  s+=chain([smooth(TORSO.map(([u,v])=>L(u,v))),capD(J.sh,add(J.sh,ha,N+3),5,4.6),cirD(J.hd,HR),cirD(add(add(J.hd,ha+90,9.3),ha,1),2.6)]);
  if(M.has("lat"))s+=Mu(L(38,-6.5),J.ta,12,3.8);
  if(M.has("pec"))s+=Mu(L(50,7),J.ta,7,3.6);
  if(M.has("abs"))s+=Mu(L(27,7.5),J.ta,11,3);
  if(M.has("low"))s+=Mu(L(17,-7),J.ta,9,3);
  s+=chain(legD(nl));
  if(M.has("glute"))s+=Mu(L(3,-8.5),J.ta,8,6);
  if(M.has("quad")||M.has("ham")){const u1=unit(sub(nl.k,J.hip)),u2=unit(sub(nl.a,nl.k)),n=[-u1[1],u1[0]],o=sub(u1,u2);
    const sg=(n[0]*o[0]+n[1]*o[1])>=0?1:-1,c=lerp(J.hip,nl.k,.5),a=ang(J.hip,nl.k);
    if(M.has("quad"))s+=Mu(mv(c,n,sg*3.6),a,15,3.6);if(M.has("ham"))s+=Mu(mv(c,n,-sg*3.6),a,15,3.6)}
  s+=chain(armD(na));
  if(M.has("delt")){const a=ang(J.sh,na.e);s+=Mu(add(J.sh,a,4),a,7,4.6)}
  s+=E.front||"";
  return s;
}
const backPad=(J,off)=>{const o=J.ta-90;return Ln(add(add(J.hip,o,off||16),J.ta,-6),add(add(J.sh,o,off||16),J.ta,10),9,"eq")};

/* --- вид спереди и сверху --- */
function frontTorso(cx,sy,hy){const m=(sy+hy)/2;return smooth([[cx-12,sy-4],[cx+12,sy-4],[cx+24,sy+2],[cx+21,sy+17],[cx+16,m+6],[cx+18,hy],[cx+13,hy+7],[cx-13,hy+7],[cx-18,hy],[cx-16,m+6],[cx-21,sy+17],[cx-24,sy+2]])}
function frontHead(cx,sy){return[capD([cx,sy-2],[cx,sy-14],5,5),cirD([cx,sy-24],11)]}
/* сидя, вид сверху: плечевой пояс и голова, лицом вверх по экрану */
function seatTop(cx,cy){return chain([smooth([[cx-26,cy-1],[cx-20,cy-9],[cx,cy-11],[cx+20,cy-9],[cx+26,cy-1],[cx+22,cy+8],[cx,cy+11],[cx-22,cy+8]]),cirD([cx,cy],10.5),cirD([cx,cy-10.5],2.6)])}
/* лёжа или на четвереньках, вид сверху: корпус от таза h к плечам s */
function topTorso(h,s){const a=ang(h,s),L=(u,v)=>add(add(h,a,u),a+90,v);
  return smooth([[-7,0],[-4,15],[6,17],[24,14],[44,19],[58,22],[63,14],[64,0],[63,-14],[58,-22],[44,-19],[24,-14],[6,-17],[-4,-15]].map(([u,v])=>L(u,v)))}
const armChain=(sh,e,h,far)=>chain([capD(sh,e,5.4,4.2),capD(e,h,4.2,3.2),cirD(h,3.8)],far);

function lpFront(t,bad){
  const py=64-34*t,H=[[76,150],[100,150]],F=[[62,py],[114,py]];
  let s=Re(28,py-10,120,24,"eqf lt",6);
  s+=chain([smooth([[62,144],[114,144],[118,162],[110,182],[66,182],[58,162]])]);
  const K=[0,1].map(i=>{const k=lerp(H[i],F[i],.5);if(bad)k[0]+=(i?-1:1)*12*(1-t);return k});
  [0,1].forEach(i=>{const toe=add(F[i],i?-78:-102,13);s+=chain([capD(F[i],toe,4.6,3.4),capD(K[i],F[i],6.6,4.6),capD(H[i],K[i],10,7.6)]);
    s+=Mu(lerp(H[i],K[i],.55),ang(H[i],K[i]),9,4.4)+Ci(K[i],5.5,"kc")});
  [0,1].forEach(i=>{s+=Ln(H[i],add(F[i],i?-78:-102,13),1.4,"gd");if(bad)s+=Ci(K[i],11,"ac")});
  return s;
}
function seatFront(cx,sy,hy,roller){
  const hp=[[cx-10,hy+2],[cx+10,hy+2]],kn=[[cx-17,hy+17],[cx+17,hy+17]],an=[[cx-19,163],[cx+19,163]];
  let s=Re(cx-36,hy+1,72,8);
  [0,1].forEach(i=>s+=chain([capD(an[i],[an[i][0]+(i?3:-3),169],4.4,3.4),capD(kn[i],an[i],6,4.2),capD(hp[i],kn[i],9.5,8)]));
  if(roller)s+=Re(cx-33,hy+5,66,9,"eqf",4.5);
  return s+chain([frontTorso(cx,sy,hy),...frontHead(cx,sy)]);
}
const mir=(cx,p)=>[2*cx-p[0],p[1]];
function latFront(t){
  const cx=120,sy=72,hy=120,S=[cx-20,sy+3];
  const h=kf([[114,12],[113,42],[113,78]],t),e=kf([[101,44],[82,62],[90,102]],t);
  let s=Re(30,0,180,6,"eqf lt",2)+Ln([cx,5],[cx,h[1]],1.6)+seatFront(cx,sy,hy,1);
  s+=Mu([cx-17,sy+25],-78,12,4.4)+Mu([cx+17,sy+25],-102,12,4.4);
  s+=armChain(S,e,h)+armChain(mir(cx,S),mir(cx,e),mir(cx,h));
  return s+Ln([h[0]-4,h[1]],[2*cx-h[0]+4,h[1]],5);
}
function cpFront(t){
  const cx=120,sy=72,hy=120,S=[cx-20,sy+3];
  const h=lerp([106,95],[109,93],t),e=lerp(add(S,135,26),[96,88],t);
  let s="";
  [0,1].forEach(i=>{const g=i?mir(cx,h):h;s+=Ln([g[0],g[1]-6],[g[0]+(i?44:-44),24],4,"eq lt")});
  s+=seatFront(cx,sy,hy)+Mu([cx-10,sy+11],0,9,5)+Mu([cx+10,sy+11],0,9,5);
  s+=Ln(S,add(S,180,44),1.4,"gd")+Ln(mir(cx,S),add(mir(cx,S),0,44),1.4,"gd")+Ln(S,add(S,135,46),1.8,"gk")+Ln(mir(cx,S),add(mir(cx,S),45,46),1.8,"gk");
  s+=Tx(42,70,"✗ 90°","lno")+Tx(40,128,"✓ 45°","lok");
  [0,1].forEach(i=>{const m=p=>i?mir(cx,p):p;s+=armChain(m(S),m(e),m(h))+`<path d="${capD([m(h)[0],h[1]-7],[m(h)[0],h[1]+7],3,3)}" class="eqf"/>`+Mu(add(m(S),ang(m(S),m(e)),4),ang(m(S),m(e)),7,4.6)});
  return s;
}
function bdgTop(t){
  const H=[104,90],S=[162,90],SL=[162,70],SR=[162,110],HL=[104,81],HR=[104,99];
  const am=62*sn(t*86),lk=46*sn(t*88);
  const hand=[162+am,110],knee=[104-lk,81],foot=[knee[0]-44,81];
  let s=Re(4,52,232,76,"eqf mat",10);
  s+=chain([capD(HR,[60,99],6,4.2),capD([60,99],[52,99],3.8,2.6)])+armChain(SL,[163,70],[164,70]);
  s+=chain([topTorso(H,S),cirD([179,90],10.5)]);
  s+=Mu([124,85.5],0,14,2.6)+Mu([124,94.5],0,14,2.6);
  s+=chain([capD(HL,knee,8.5,6.4),capD(knee,foot,6,4.2),capD(foot,[foot[0]-8,81],3.8,2.6)]);
  s+=Mu([100,81],0,9,6.5);
  s+=armChain(SR,lerp(SR,hand,.5),hand);
  s+=Ln([hand[0],110],[foot[0]-8,81],1.2,"gd");
  return s;
}

const EX={
lp:{name:"Жим ногами",work:"квадрицепс, ягодичные",mus:["quad","glute"],
  p0:{hip:[70,128],torso:-128,leg:{ank:[120,86],k:-1,foot:-130},arm:{hand:[82,122],e:1}},
  p1:{hip:[70,128],torso:-128,leg:{ank:[138,72],k:-1,foot:-130},arm:{hand:[82,122],e:1}},
  eq:J=>{const c=add(add(J.ank,-40,6),-130,5);const r=add(c,50,24);
    return{back:Ln([102,126],[196,47],4,"eq lt")+Ln([62,140],[62,GY],5)+backPad(J,18)+Ln(add(c,-130,22),add(c,50,20),6)+Ln(r,add(r,-40,8),8),front:Ci(J.hand,4)}},
  more:[{label:"Спереди",note:"Колени всё время над стопами, по пунктиру. Справа ошибка: колени сводятся внутрь.",
    draw:t=>Tx(64,12,"✓ так","lok")+lpFront(t)+Tx(170,40,"✗ не так","lno")+`<g transform="translate(158,44) scale(.55)">${lpFront(t,1)}</g>`}],
  steps:["Сядь плотно: поясница и таз прижаты к спинке. Стопы на ширине плеч, выше середины платформы.","На вдохе плавно опускай платформу, пока угол в колене не станет около 90°.","На выдохе выжимай пятками, колени идут по линии носков. Вверху колени не выпрямлять до щелчка."],
  errors:["Таз отрывается от сиденья внизу — слишком глубоко","Колени сводятся внутрь","Рывок и «отбив» внизу"]},
lat:{name:"Тяга верхнего блока",work:"широчайшие мышцы спины",mus:["lat"],
  p0:{hip:[100,118],torso:-100,leg:{ank:[146,165],k:-1,foot:0},arm:{hand:[101,8],e:1}},
  p1:{hip:[100,118],torso:-100,leg:{ank:[146,165],k:-1,foot:0},arm:{hand:[106,70],e:1}},
  eq:J=>({back:Re(196,0,10,GY,"eqf lt",2)+Ln([104,5],[200,5],5)+Ln([104,5],J.hand,1.6)+Re(76,124,46,6)+Ln([99,130],[99,GY],5)+Re(J.knee[0]-14,J.knee[1]-18,26,7),front:Re(J.hand[0]-10,J.hand[1]-3,20,6)}),
  more:[{label:"Спереди",note:"Рукоять к верху груди, локти вниз к бокам. Плечи не поднимаются к ушам.",draw:latFront}],
  steps:["Сядь, бёдра зафиксированы под валиком. Узкая рукоять, ладони друг к другу.","На выдохе тяни рукоять к верху груди, локти идут вниз, грудь чуть вперёд.","На вдохе плавно отпусти до почти прямых рук. Плечи не поднимать к ушам."],
  errors:["Раскачка корпусом","Тяга за голову","Бросать вес вверх"]},
cp:{name:"Жим от груди в тренажёре",work:"грудные, передняя дельта",mus:["pec","delt"],
  p0:{hip:[80,122],torso:-94,leg:{ank:[126,166],k:-1,foot:0},arm:{hand:[104,74],e:1}},
  p1:{hip:[80,122],torso:-94,leg:{ank:[126,166],k:-1,foot:0},arm:{hand:[135,70],e:1}},
  eq:J=>({back:Ln([40,12],[40,GY],8,"eq lt")+Ln([J.hand[0],J.hand[1]-8],[J.hand[0]-5,J.hand[1]-42],4,"eq lt")+backPad(J,18)+Re(60,128,46,6)+Ln([82,134],[82,GY],5),front:Ln([J.hand[0],J.hand[1]-9],[J.hand[0],J.hand[1]+9],6)}),
  more:[{label:"Спереди",note:"Внизу локти под углом около 45° к корпусу (зелёный пунктир), не разводить в стороны на 90° (красный). Так меньше нагрузка на локти и плечи.",draw:cpFront}],
  steps:["Сиденье так, чтобы рукояти были на уровне середины груди. Спина и лопатки прижаты к спинке.","На выдохе выжимай вперёд до почти прямых рук.","На вдохе медленно верни, пока кисти не окажутся у груди."],
  errors:["Локти выпрямляются «в замок»","Плечи уходят вперёд от спинки","Прогиб в пояснице"]},
pec:{name:"Бабочка",label:"Сверху",work:"грудные",draw:t=>{
  const ua=192+88*t,fa=ua+20,SL=[98,118],SR=[142,118];
  const e1=add(SL,ua,UA),h1=add(e1,fa,FA),e2=add(SR,180-ua,UA),h2=add(e2,180-fa,FA);
  return Ln([84,134],[156,134],8,"eq lt")+Ln([30,118],[210,118],1.5,"gd")+seatTop(120,121)+Mu([109,114],0,9,4)+Mu([131,114],0,9,4)
   +armChain(SL,e1,h1)+armChain(SR,e2,h2)+Ci(h1,5)+Ci(h2,5)},
  steps:["Спина к спинке, рукояти на уровне груди, локти чуть согнуты.","На выдохе сведи руки перед грудью по дуге.","На вдохе медленно разведи до лёгкого растяжения, не дальше линии плеч (пунктир)."],
  errors:["Разводить слишком далеко назад","Сгибать и разгибать локти по ходу","Рывки"]},
lc:{name:"Сгибание ног сидя",work:"задняя поверхность бедра",mus:["ham"],
  p0:{hip:[92,112],torso:-98,leg:{th:0,sh:18},arm:{hand:[102,114],e:1}},
  p1:{hip:[92,112],torso:-98,leg:{th:0,sh:112},arm:{hand:[102,114],e:1}},
  eq:J=>{const c=add(add(J.ank,J.sa,-4),J.sa+90,10);return{back:backPad(J,18)+Re(66,120,86,6)+Ln([105,126],[105,GY],5)+Ln(J.knee,c,4),front:Re(112,92,36,7)+Ci(c,7)}},
  steps:["Колено напротив оси тренажёра. Валик сверху прижимает бёдра, нижний валик — под ахиллами.","На выдохе согни ноги, подтягивая валик под сиденье, пауза 1 с.","На вдохе медленно верни, не выпрямляя ноги рывком."],
  errors:["Рывок в начале","Таз отрывается от сиденья","Бросать вес назад"]},
gb:{name:"Ягодичный мост",work:"ягодичные",mus:["glute"],
  p0:{hip:[125,156],torso:180,head:185,leg:{ank:[168,161],k:-1,foot:0},arm:{hand:[125,163],e:-1}},
  p1:{hip:[125,126],torso:153,head:165,leg:{ank:[168,161],k:-1,foot:0},arm:{hand:[130,163],e:-1}},
  eq:J=>({back:Ln([24,GY],[206,GY],4,"eq lt"),front:Ci(add(add(J.hip,J.ta+90,16),J.ta,2),7)}),
  steps:["Лёжа на спине, стопы на ширине таза, пятки близко к ягодицам. Гантель или блин на тазу, придерживай руками.","На выдохе подними таз до прямой линии «плечи — колени», сожми ягодицы, пауза 1 с.","На вдохе медленно опусти, не плюхаясь на пол."],
  errors:["Прогиб в пояснице вверху","Толкаться носками, а не пятками","Задержка дыхания"]},
dbg:{name:"Dead Bug («мёртвый жук»)",work:"мышцы пресса",mus:["abs"],
  p0:{hip:[132,156],torso:180,head:182,leg:{th:-90,sh:0},arm:{ua:-90,fa:-90},farLeg:{th:-90,sh:0},farArm:{ua:-90,fa:-90}},
  p1:{hip:[132,156],torso:180,head:182,leg:{th:-90,sh:0},arm:{ua:-172,fa:-174},farLeg:{th:-12,sh:-6},farArm:{ua:-90,fa:-90}},
  eq:J=>({back:Ln([24,GY],[206,GY],4,"eq lt"),front:Ln([J.hip[0]-34,166],[J.hip[0]+2,166],3,"gd")}),
  steps:["Лёжа на спине, руки вверх, бёдра вертикально, колени согнуты под 90°. Поясница прижата к полу.","На выдохе медленно опусти одну руку за голову и противоположную ногу вперёд, почти до пола.","Вернись и повтори на другую сторону. Поясница прижата всё время (пунктир у пола)."],
  errors:["Поясница отрывается от пола","Спешка","Задержка дыхания"]},
row:{name:"Горизонтальная тяга блока",work:"широчайшие, середина спины",mus:["lat"],
  p0:{hip:[85,140],torso:-86,leg:{ank:[163,140],k:-1,foot:-92},arm:{hand:[142,98],e:1}},
  p1:{hip:[85,140],torso:-94,leg:{ank:[163,140],k:-1,foot:-92},arm:{hand:[104,112],e:1}},
  eq:J=>({back:Re(222,40,10,GY-40,"eqf lt",2)+Ln(J.hand,[222,128],1.6)+Re(40,148,100,6)+Ln([90,154],[90,GY],5)+Ln([J.ank[0]+8,116],[J.ank[0]+8,160],6),front:Ln([J.hand[0],J.hand[1]-8],[J.hand[0],J.hand[1]+8],6)}),
  steps:["Сядь, стопы в упор, колени чуть согнуты. Спина ровная, грудь вперёд.","На выдохе тяни рукоять к животу, локти вдоль корпуса, своди лопатки, пауза 1 с.","На вдохе плавно отпусти до почти прямых рук, корпус не заваливается вперёд."],
  errors:["Раскачка корпусом","Плечи к ушам","Круглая спина"]},
hyp:{name:"Гиперэкстензия",work:"ягодичные, разгибатели спины",mus:["glute","low"],
  p0:{hip:[122,104],torso:30,head:38,leg:{ank:[60,160],k:1,foot:-40},arm:{rh:[-14,10],e:1}},
  p1:{hip:[122,104],torso:-42,head:-38,leg:{ank:[60,160],k:1,foot:-40},arm:{rh:[-14,10],e:1}},
  eq:()=>({back:Ln([58,170],[136,121],5,"eq lt")+Ln([136,121],[136,GY],5)+Ci([131,117],7)+Ci([52,156],6),front:Ln([122,104],add([122,104],-42,84),1.5,"gd")}),
  steps:["Валик под тазом (ниже пояса), пятки под упором, руки скрещены на груди.","На вдохе наклонись вниз с ровной спиной.","На выдохе поднимись только до прямой линии «ноги — корпус» (пунктир), без прогиба назад."],
  errors:["Подъём выше линии, прогиб в пояснице","Рывки","Голова запрокинута"]},
le:{name:"Разгибание ног",work:"квадрицепс",mus:["quad"],
  p0:{hip:[92,112],torso:-98,leg:{th:0,sh:100},arm:{hand:[102,114],e:1}},
  p1:{hip:[92,112],torso:-98,leg:{th:0,sh:12},arm:{hand:[102,114],e:1}},
  eq:J=>{const c=add(add(J.ank,J.sa,-6),J.sa-90,10);return{back:backPad(J,18)+Re(66,120,80,6)+Ln([105,126],[105,GY],5)+Ln(J.knee,c,4),front:Ci(c,7)}},
  steps:["Спина к спинке, колено напротив оси тренажёра, валик на передней части голени над стопой.","На выдохе плавно разогни ноги почти до прямых, пауза 1 с.","На вдохе медленно опусти."],
  errors:["Рывок и «выстрел» коленями","Слишком тяжёлый вес","Таз отрывается от сиденья"]},
abd:{name:"Отведение ног в тренажёре",label:"Сверху",work:"средняя ягодичная (бок таза)",draw:t=>{
  const s=6+26*t,HL=[109,114],HRt=[131,114],kl=add(HL,-90-s,50),kr=add(HRt,-90+s,50);
  const pl=add(kl,180-s,13),pr=add(kr,s,13);
  return Re(82,64,76,66,"eqf lt",8)+chain([capD(HL,kl,10,7.5),capD(HRt,kr,10,7.5)])
   +Mu(add(add(HL,-90-s,16),180-s,6),-90-s,10,3.6)+Mu(add(add(HRt,-90+s,16),s,6),-90+s,10,3.6)
   +Ln(add(pl,-90-s,11),add(pl,-90-s,-11),7)+Ln(add(pr,-90+s,11),add(pr,-90+s,-11),7)+seatTop(120,126)},
  steps:["Сядь, спина к спинке, подушки с внешней стороны коленей.","На выдохе разведи ноги в стороны, пауза 1 с.","На вдохе медленно сведи, не давая весу удариться."],
  errors:["Корпус наклоняется вперёд","Рывки","Амплитуда через силу"]},
lr:{name:"Махи гантелями в стороны",label:"Спереди",work:"средняя дельта",draw:t=>{
  const cx=120,sy=42,hy=88,ua=96+76*t,fa=ua-6,SL=[cx-20,sy+3],SR=[cx+20,sy+3];
  const e1=add(SL,ua,UA),h1=add(e1,fa,FA),e2=add(SR,180-ua,UA),h2=add(e2,180-fa,FA);
  const hp=[[cx-9,hy+2],[cx+9,hy+2]],kn=[[cx-10,hy+43],[cx+10,hy+43]],an=[[cx-10,hy+81],[cx+10,hy+81]];
  let s=ground(50,190,175)+Ln([24,sy+3],[216,sy+3],1.5,"gd");
  [0,1].forEach(i=>s+=chain([capD(an[i],[an[i][0]+(i?4:-4),hy+85],4.4,3.4),capD(kn[i],an[i],6,4.2),capD(hp[i],kn[i],9,6.4)]));
  s+=chain([frontTorso(cx,sy,hy),...frontHead(cx,sy)])+armChain(SL,e1,h1)+armChain(SR,e2,h2);
  return s+Mu(add(SL,ua,4),ua,7.5,5)+Mu(add(SR,180-ua,4),180-ua,7.5,5)+Ci(h1,5.5)+Ci(h2,5.5)},
  steps:["Стоя, гантели у бёдер, локти чуть согнуты, плечи опущены.","На выдохе подними руки в стороны до уровня плеч (пунктир), локти чуть выше кистей.","На вдохе медленно опусти."],
  errors:["Плечи поднимаются к ушам","Раскачка корпусом","Слишком тяжёлые гантели"]},
bdg:{name:"Bird Dog («птица-собака»)",work:"ягодичные, разгибатели спины, пресс",mus:["glute","low"],
  p0:{hip:[110,116],torso:-12,head:2,leg:{th:90,sh:180,foot:90},arm:{ua:90,fa:90},farLeg:{th:90,sh:180,foot:90},farArm:{ua:90,fa:90}},
  p1:{hip:[110,116],torso:-12,head:2,leg:{th:182,sh:181,foot:90},arm:{ua:90,fa:90},farLeg:{th:90,sh:180,foot:90},farArm:{ua:-8,fa:-10}},
  eq:()=>({back:Ln([10,GY+2],[230,GY+2],4,"eq lt")}),
  more:[{label:"Сверху",note:"Рука вперёд, нога с другой стороны назад, по одной диагонали (пунктир). Таз не поворачивается.",draw:bdgTop}],
  steps:["На четвереньках: кисти под плечами, колени под тазом, спина ровная.","На выдохе вытяни одну руку вперёд и противоположную ногу назад до линии корпуса, пауза 2 с.","Вернись и повтори на другую сторону."],
  errors:["Таз заваливается в сторону","Прогиб в пояснице","Нога выше линии корпуса"]}
};
const views=id=>{const e=EX[id];if(!e)return[];return[{label:e.label||"Сбоку"},...(e.more||[]).map(m=>({label:m.label,note:m.note}))]};
function render(id,t,vi){
  const e=EX[id];if(!e)return"";
  const m=vi&&e.more&&e.more[vi-1];if(m)return m.draw(t);
  if(e.draw)return e.draw(t);
  return ground()+side(mix(e.p0,e.p1,t),e.eq,e.mus);
}
function phase(ms){const c=(ms%3400)/3400;let u=c<.14?0:c<.5?(c-.14)/.36:c<.64?1:1-(c-.64)/.36;return .5-.5*Math.cos(u*Math.PI)}
window.EXLIB={EX,render,phase,views};
})();
