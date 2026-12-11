/* Библиотека упражнений: схемы движения и техника. Без личных данных. */
(function(){
const T=58,N=7,HR=10,TH=46,SH=44,FT=14,UA=32,FA=30,GY=168;
const R=Math.PI/180;
const dir=a=>[Math.cos(a*R),Math.sin(a*R)];
const add=(p,a,l)=>{const d=dir(a);return[p[0]+d[0]*l,p[1]+d[1]*l]};
const ang=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0])/R;
const f=n=>Math.round(n*10)/10;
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
const Ln=(p,q,w,c)=>`<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(q[0])}" y2="${f(q[1])}" stroke-width="${w}" class="${c||"eq"}"/>`;
const Ci=(p,r,c)=>`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${r}" class="${c||"eqf"}"/>`;
const Re=(x,y,w,h,c,rx)=>`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${rx??3}" class="${c||"eqf"}"/>`;
const El=(p,rx,ry,c)=>`<ellipse cx="${f(p[0])}" cy="${f(p[1])}" rx="${rx}" ry="${ry}" class="${c}"/>`;
const ground=(a,b)=>Ln([a??8,GY],[b??232,GY],2,"gr");

function side(p,eqf,focus){
  const J={hip:p.hip,ta:p.torso};
  J.sh=add(p.hip,p.torso,T);const ha=p.head??p.torso;J.hd=add(J.sh,ha,N+HR);
  const leg=L=>{let k,a;if(L.ank)[k,a]=ik(J.hip,L.ank,TH,SH,L.k??-1);else{k=add(J.hip,L.th,TH);a=add(k,L.sh,SH)}const sa=ang(k,a);return{k,a,sa,t:add(a,L.foot??(sa-90),FT)}};
  const arm=A=>{let e,h;if(A.rh)[e,h]=ik(J.sh,add(add(J.sh,p.torso,A.rh[0]),p.torso+90,A.rh[1]),UA,FA,A.e??1);else if(A.hand)[e,h]=ik(J.sh,A.hand,UA,FA,A.e??1);else{const o=A.rel?p.torso:0;e=add(J.sh,A.ua+o,UA);h=add(e,A.fa+o,FA)}return{e,h}};
  const nl=leg(p.leg),na=arm(p.arm),fl=p.farLeg&&leg(p.farLeg),fa=p.farArm&&arm(p.farArm);
  Object.assign(J,{knee:nl.k,ank:nl.a,sa:nl.sa,toe:nl.t,elb:na.e,hand:na.h});
  if(fl)Object.assign(J,{fknee:fl.k,fank:fl.a});if(fa)Object.assign(J,{felb:fa.e,fhand:fa.h});
  const E=eqf?eqf(J,p):{};
  const lg=(l,c)=>Ln(J.hip,l.k,12,c)+Ln(l.k,l.a,10,c)+Ln(l.a,l.t,7,c);
  const am=(a,c)=>Ln(J.sh,a.e,9,c)+Ln(a.e,a.h,8,c);
  let s="";
  if(fl)s+=lg(fl,"bd fr");if(fa)s+=am(fa,"bd fr");
  s+=E.back||"";
  s+=Ln(J.hip,J.sh,15,"bd")+Ln(J.sh,add(J.sh,ha,N+2),7,"bd")+Ci(J.hd,HR,"hd");
  s+=lg(nl,"bd")+am(na,"bd")+(E.front||"");
  for(const k of focus||[])if(J[k])s+=Ci(J[k],8,"ac");
  return s;
}
const backPad=(J,off)=>{const o=J.ta-90;return Ln(add(add(J.hip,o,off||10),J.ta,-6),add(add(J.sh,o,off||10),J.ta,10),9,"eq")};

const EX={
lp:{name:"Жим ногами",p0:{hip:[70,128],torso:-128,leg:{ank:[120,86],k:-1,foot:-130},arm:{hand:[82,122],e:1}},
  p1:{hip:[70,128],torso:-128,leg:{ank:[138,72],k:-1,foot:-130},arm:{hand:[82,122],e:1}},
  eq:J=>{const c=add(add(J.ank,-40,6),-130,5);const r=add(c,50,24);
    return{back:Ln([102,126],[196,47],4,"eq lt")+Ln([62,140],[62,GY],5)+backPad(J,10)+Ln(add(c,-130,22),add(c,50,20),6)+Ln(r,add(r,-40,8),8),front:Ci(J.hand,4)}},
  focus:["knee"],
  steps:["Сядь плотно: поясница и таз прижаты к спинке. Стопы на ширине плеч, выше середины платформы.","На вдохе плавно опускай платформу, пока угол в колене не станет около 90°.","На выдохе выжимай пятками, колени идут по линии носков. Вверху колени не выпрямлять до щелчка."],
  errors:["Таз отрывается от сиденья внизу — слишком глубоко","Колени сводятся внутрь","Рывок и «отбив» внизу"]},
lat:{name:"Тяга верхнего блока",p0:{hip:[100,118],torso:-100,leg:{ank:[146,165],k:-1,foot:0},arm:{hand:[101,8],e:1}},
  p1:{hip:[100,118],torso:-100,leg:{ank:[146,165],k:-1,foot:0},arm:{hand:[106,70],e:1}},
  eq:J=>({back:Re(196,0,10,GY,"eqf lt",2)+Ln([104,5],[200,5],5)+Ln([104,5],J.hand,1.6)+Re(76,121,46,6)+Ln([99,127],[99,GY],5)+Re(J.knee[0]-14,J.knee[1]-17,26,7),front:Re(J.hand[0]-10,J.hand[1]-3,20,6)}),
  focus:["elb"],
  steps:["Сядь, бёдра зафиксированы под валиком. Узкая рукоять, ладони друг к другу.","На выдохе тяни рукоять к верху груди, локти идут вниз, грудь чуть вперёд.","На вдохе плавно отпусти до почти прямых рук. Плечи не поднимать к ушам."],
  errors:["Раскачка корпусом","Тяга за голову","Бросать вес вверх"]},
cp:{name:"Жим от груди в тренажёре",p0:{hip:[80,122],torso:-94,leg:{ank:[126,166],k:-1,foot:0},arm:{hand:[104,74],e:1}},
  p1:{hip:[80,122],torso:-94,leg:{ank:[126,166],k:-1,foot:0},arm:{hand:[135,70],e:1}},
  eq:J=>({back:Ln([40,12],[40,GY],8,"eq lt")+Ln([J.hand[0],J.hand[1]-8],[J.hand[0]-5,J.hand[1]-42],4,"eq lt")+backPad(J,10)+Re(60,125,46,6)+Ln([82,131],[82,GY],5),front:Ln([J.hand[0],J.hand[1]-9],[J.hand[0],J.hand[1]+9],6)}),
  focus:["elb"],
  steps:["Сиденье так, чтобы рукояти были на уровне середины груди. Спина и лопатки прижаты к спинке.","На выдохе выжимай вперёд до почти прямых рук.","На вдохе медленно верни, пока кисти не окажутся у груди."],
  errors:["Локти выпрямляются «в замок»","Плечи уходят вперёд от спинки","Прогиб в пояснице"]},
pec:{name:"Бабочка",caption:"Вид сверху",draw:t=>{
  const ua=192+88*t,fa=ua+20,SL=[95,118],SR=[145,118];
  const e1=add(SL,ua,UA),h1=add(e1,fa,FA),e2=add(SR,180-ua,UA),h2=add(e2,180-fa,FA);
  return Ln([82,136],[158,136],8,"eq lt")+Ln([30,118],[210,118],1.5,"gd")+El([120,121],29,11,"hd")+Ci([120,118],11,"hd hs")
   +Ln(SL,e1,9,"bd")+Ln(e1,h1,8,"bd")+Ln(SR,e2,9,"bd")+Ln(e2,h2,8,"bd")+Ci(h1,5)+Ci(h2,5)},
  steps:["Спина к спинке, рукояти на уровне груди, локти чуть согнуты.","На выдохе сведи руки перед грудью по дуге.","На вдохе медленно разведи до лёгкого растяжения, не дальше линии плеч (пунктир)."],
  errors:["Разводить слишком далеко назад","Сгибать и разгибать локти по ходу","Рывки"]},
lc:{name:"Сгибание ног сидя",p0:{hip:[92,112],torso:-98,leg:{th:0,sh:18},arm:{hand:[102,114],e:1}},
  p1:{hip:[92,112],torso:-98,leg:{th:0,sh:112},arm:{hand:[102,114],e:1}},
  eq:J=>{const c=add(add(J.ank,J.sa,-4),J.sa+90,9);return{back:backPad(J,10)+Re(66,118,86,6)+Ln([105,124],[105,GY],5)+Ln(J.knee,c,4),front:Re(112,93,36,7)+Ci(c,7)}},
  focus:["knee"],
  steps:["Колено напротив оси тренажёра. Валик сверху прижимает бёдра, нижний валик — под ахиллами.","На выдохе согни ноги, подтягивая валик под сиденье, пауза 1 с.","На вдохе медленно верни, не выпрямляя ноги рывком."],
  errors:["Рывок в начале","Таз отрывается от сиденья","Бросать вес назад"]},
gb:{name:"Ягодичный мост",p0:{hip:[125,156],torso:180,head:185,leg:{ank:[168,161],k:-1,foot:0},arm:{hand:[125,163],e:-1}},
  p1:{hip:[125,126],torso:153,head:165,leg:{ank:[168,161],k:-1,foot:0},arm:{hand:[130,163],e:-1}},
  eq:J=>({back:Ln([24,GY],[206,GY],4,"eq lt"),front:Ci(add(add(J.hip,J.ta+90,12),J.ta,2),7)}),
  focus:["hip"],
  steps:["Лёжа на спине, стопы на ширине таза, пятки близко к ягодицам. Гантель или блин на тазу, придерживай руками.","На выдохе подними таз до прямой линии «плечи — колени», сожми ягодицы, пауза 1 с.","На вдохе медленно опусти, не плюхаясь на пол."],
  errors:["Прогиб в пояснице вверху","Толкаться носками, а не пятками","Задержка дыхания"]},
dbg:{name:"Dead Bug («мёртвый жук»)",p0:{hip:[132,156],torso:180,head:182,leg:{th:-90,sh:0},arm:{ua:-90,fa:-90},farLeg:{th:-90,sh:0},farArm:{ua:-90,fa:-90}},
  p1:{hip:[132,156],torso:180,head:182,leg:{th:-90,sh:0},arm:{ua:-172,fa:-174},farLeg:{th:-12,sh:-6},farArm:{ua:-90,fa:-90}},
  eq:J=>({back:Ln([24,GY],[206,GY],4,"eq lt"),front:Ln([J.hip[0]-34,164],[J.hip[0]+2,164],3,"ac")}),
  steps:["Лёжа на спине, руки вверх, бёдра вертикально, колени согнуты под 90°. Поясница прижата к полу.","На выдохе медленно опусти одну руку за голову и противоположную ногу вперёд, почти до пола.","Вернись и повтори на другую сторону. Поясница прижата всё время (красная линия)."],
  errors:["Поясница отрывается от пола","Спешка","Задержка дыхания"]},
row:{name:"Горизонтальная тяга блока",p0:{hip:[85,140],torso:-86,leg:{ank:[163,140],k:-1,foot:-92},arm:{hand:[142,98],e:1}},
  p1:{hip:[85,140],torso:-94,leg:{ank:[163,140],k:-1,foot:-92},arm:{hand:[104,112],e:1}},
  eq:J=>({back:Re(222,40,10,GY-40,"eqf lt",2)+Ln(J.hand,[222,128],1.6)+Re(40,144,100,6)+Ln([90,150],[90,GY],5)+Ln([J.ank[0]+8,116],[J.ank[0]+8,160],6),front:Ln([J.hand[0],J.hand[1]-8],[J.hand[0],J.hand[1]+8],6)}),
  focus:["sh","elb"],
  steps:["Сядь, стопы в упор, колени чуть согнуты. Спина ровная, грудь вперёд.","На выдохе тяни рукоять к животу, локти вдоль корпуса, своди лопатки, пауза 1 с.","На вдохе плавно отпусти до почти прямых рук, корпус не заваливается вперёд."],
  errors:["Раскачка корпусом","Плечи к ушам","Круглая спина"]},
hyp:{name:"Гиперэкстензия",p0:{hip:[122,104],torso:40,head:48,leg:{ank:[60,160],k:1,foot:-40},arm:{rh:[-14,10],e:1}},
  p1:{hip:[122,104],torso:-42,head:-38,leg:{ank:[60,160],k:1,foot:-40},arm:{rh:[-14,10],e:1}},
  eq:()=>({back:Ln([58,166],[132,118],5,"eq lt")+Ln([132,118],[132,GY],5)+Ci([130,113],8)+Ci([53,152],6),front:Ln([122,104],add([122,104],-42,84),1.5,"gd")}),
  focus:["hip"],
  steps:["Валик под тазом (ниже пояса), пятки под упором, руки скрещены на груди.","На вдохе наклонись вниз с ровной спиной.","На выдохе поднимись только до прямой линии «ноги — корпус» (пунктир), без прогиба назад."],
  errors:["Подъём выше линии, прогиб в пояснице","Рывки","Голова запрокинута"]},
le:{name:"Разгибание ног",p0:{hip:[92,112],torso:-98,leg:{th:0,sh:100},arm:{hand:[102,114],e:1}},
  p1:{hip:[92,112],torso:-98,leg:{th:0,sh:12},arm:{hand:[102,114],e:1}},
  eq:J=>{const c=add(add(J.ank,J.sa,-6),J.sa-90,9);return{back:backPad(J,10)+Re(66,118,80,6)+Ln([105,124],[105,GY],5)+Ln(J.knee,c,4),front:Ci(c,7)}},
  focus:["knee"],
  steps:["Спина к спинке, колено напротив оси тренажёра, валик на передней части голени над стопой.","На выдохе плавно разогни ноги почти до прямых, пауза 1 с.","На вдохе медленно опусти."],
  errors:["Рывок и «выстрел» коленями","Слишком тяжёлый вес","Таз отрывается от сиденья"]},
abd:{name:"Отведение ног в тренажёре",caption:"Вид сверху",draw:t=>{
  const s=6+26*t,HL=[108,112],HRt=[132,112],kl=add(HL,-90-s,50),kr=add(HRt,-90+s,50);
  const pl=add(kl,180-s,12),pr=add(kr,s,12);
  return Re(84,66,72,64,"eqf lt",8)+Ln(add(pl,-90-s,10),add(pl,-90-s,-10),7)+Ln(add(pr,-90+s,10),add(pr,-90+s,-10),7)
   +Ln(HL,kl,14,"bd")+Ln(HRt,kr,14,"bd")+Ci(kl,7,"hd")+Ci(kr,7,"hd")+El([120,126],31,12,"hd")+Ci([120,124],11,"hd hs")},
  steps:["Сядь, спина к спинке, подушки с внешней стороны коленей.","На выдохе разведи ноги в стороны, пауза 1 с.","На вдохе медленно сведи, не давая весу удариться."],
  errors:["Корпус наклоняется вперёд","Рывки","Амплитуда через силу"]},
lr:{name:"Махи гантелями в стороны",caption:"Вид спереди",draw:t=>{
  const ua=96+76*t,fa=ua-6,SL=[100,60],SRt=[140,60];
  const e1=add(SL,ua,UA),h1=add(e1,fa,FA),e2=add(SRt,180-ua,UA),h2=add(e2,180-fa,FA);
  return ground(60,180)+Ln([28,60],[212,60],1.5,"gd")+Ln([111,112],[109,166],12,"bd")+Ln([129,112],[131,166],12,"bd")
   +`<path d="M96 56 L144 56 L136 116 L104 116 Z" class="hd"/>`+Ln([120,44],[120,56],8,"bd")+Ci([120,33],11,"hd")
   +Ln(SL,e1,9,"bd")+Ln(e1,h1,8,"bd")+Ln(SRt,e2,9,"bd")+Ln(e2,h2,8,"bd")+Ci(h1,5.5)+Ci(h2,5.5)+Ci([104,54],8,"ac")+Ci([136,54],8,"ac")},
  steps:["Стоя, гантели у бёдер, локти чуть согнуты, плечи опущены.","На выдохе подними руки в стороны до уровня плеч (пунктир), локти чуть выше кистей.","На вдохе медленно опусти."],
  errors:["Плечи поднимаются к ушам","Раскачка корпусом","Слишком тяжёлые гантели"]},
bdg:{name:"Bird Dog («птица-собака»)",p0:{hip:[110,116],torso:-12,head:2,leg:{th:90,sh:180,foot:90},arm:{ua:90,fa:90},farLeg:{th:90,sh:180,foot:90},farArm:{ua:90,fa:90}},
  p1:{hip:[110,116],torso:-12,head:2,leg:{th:182,sh:181,foot:90},arm:{ua:90,fa:90},farLeg:{th:90,sh:180,foot:90},farArm:{ua:-8,fa:-10}},
  eq:()=>({back:Ln([10,GY],[230,GY],4,"eq lt")}),
  focus:["hip"],
  steps:["На четвереньках: кисти под плечами, колени под тазом, спина ровная.","На выдохе вытяни одну руку вперёд и противоположную ногу назад до линии корпуса, пауза 2 с.","Вернись и повтори на другую сторону."],
  errors:["Таз заваливается в сторону","Прогиб в пояснице","Нога выше линии корпуса"]}
};
function render(id,t){
  const e=EX[id];if(!e)return"";
  if(e.draw)return e.draw(t);
  return ground()+side(mix(e.p0,e.p1,t),e.eq,e.focus);
}
function phase(ms){const c=(ms%3400)/3400;let u=c<.14?0:c<.5?(c-.14)/.36:c<.64?1:1-(c-.64)/.36;return .5-.5*Math.cos(u*Math.PI)}
window.EXLIB={EX,render,phase};
})();
