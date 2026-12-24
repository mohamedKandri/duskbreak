// GAME=3d.html node test.js ...   tests the 3D version instead of index.html
// node test.js            rules
// GAME=3d.html node test.js step   the sidestep, 3D version only
// GAME=3d.html node test.js rage   the transformation, 3D version only
// node test.js menu         every menu, driven by key presses
// GAME=3d.html node test.js phones   what two phones can do in the menus and in a fight, both versions
// node test.js walls nagi   thousands of random wall combos, for one fighter
// WHO=corvin,anvil node test.js rules   only these fighters, for the parts that go through all of them
// node test.js fuzz 0..3 [frames]   random button mashing, one fighter pairing each; also: fuzz corvin,nagi
// node test.js cpu nagi brann hard hard 60   CPU against CPU, 60 matches
const fs=require('fs'),vm=require('vm'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,process.env.GAME||'index.html'),'utf8').match(/<script>([\s\S]*)<\/script>/)[1];
const ctx2d=new Proxy({},{get:(o,k)=>k in o?o[k]:()=>({addColorStop(){}}),set:(o,k,v)=>(o[k]=v,true)});
class Path2D{};for(const k of ['moveTo','lineTo','arc','ellipse','quadraticCurveTo','bezierCurveTo','closePath','addPath'])Path2D.prototype[k]=(...a)=>{if(a.some(v=>typeof v==='number'&&!isFinite(v)))throw Error('bad number in '+k)};
const on={};
const env={Path2D,document:{createElement:()=>({getContext:()=>ctx2d}),getElementById:()=>({style:{},getContext:()=>ctx2d})},addEventListener(n,f){(on[n]=on[n]||[]).push(f)},requestAnimationFrame(){},
  performance,navigator:{},innerWidth:1280,innerHeight:720,devicePixelRatio:1,console,Math,setTimeout};
env.window=env;vm.createContext(env);
vm.runInContext(src+';Object.assign(globalThis,{game,pads,tick,newMatch,CONFIG,render,advance,stepFx,ui,fx,pick,settings,closeMenus})',env);
const {game:G,pads,tick,newMatch,CONFIG,render,advance,stepFx,ui,fx,pick,settings}=env;
if(process.env.TUNE)new Function('C',process.env.TUNE)(CONFIG);
const [part='rules',...arg]=process.argv.slice(2);G.mode='2p';
if(part!=='menu'){env.closeMenus();G.demo=false}   // the page opens on the title menu
if(part==='walls'||part==='cpu')env.animate=()=>{};   // rules only: animation never affects the fight
const T=(n=1)=>{while(n--)tick()},A=()=>G.fighters[0],B=()=>G.fighters[1];
const fresh=(gap,picks=['nagi','brann'])=>{G.picks=[...picks];pads.forEach(p=>p.clear());newMatch();T(CONFIG.match.introFrames);if(gap){A().x=900-gap/2;B().x=900+gap/2}};
const tap=(p,a)=>{pads[p].press(a);pads[p].release(a)};
const axis=/const axis = /.test(src)?vm.runInContext('axis',env):null,ground=axis&&env.ground;
const offRoof=f=>{if(!axis)return f.x<50||f.x>1750;const[X,Z]=ground(f.x),S=CONFIG.stage;return X<49||X>1751||Z<S.back-1||Z>S.front+1};
const other=id=>id==='nagi'?'brann':'nagi',ALL=process.env.WHO?process.env.WHO.split(','):Object.keys(CONFIG.fighters);
let fails=0;const ok=(name,c,info='')=>{if(!c)fails++;console.log((c?'PASS ':'FAIL ')+name+(info!==''?'  '+JSON.stringify(info):''))};

if(part==='rules'){
for(const id of ALL){
  const p=[id,'brann'],c=CONFIG.fighters[id];
  fresh(0,p);let x=A().x;pads[0].press('right');T(20);pads[0].release('right');ok(id+' runs',Math.abs(A().x-x-20*c.runSpeed)<1,A().x-x);
  fresh(0,p);pads[0].press('left');T(250);ok(id+' stops at wall',A().x===50);
  const jump=d=>{fresh(0,p);tap(0,'up');let m=0,n=0,done=0;do{T();n++;m=Math.min(m,A().y);if(d&&!done&&A().vy>0){tap(0,'up');done=1}}while(!A().grounded&&n<200);return[Math.round(-m),n]};
  const j=jump(0),dj=jump(1);ok(id+' double jump higher',dj[0]>j[0]+80,{jump:j,double:dj});
  if(axis){fresh(0,p);tap(0,'up');do T();while(!A().grounded);const h=[];for(let i=0;i<14;i++){const q=A().anim.pose;h.push(Math.round(q.f1y+q.f2y));T()}ok(id+' feet come down once on landing and stay down',h.every((v,i)=>!i||v<=h[i-1]+2)&&h[13]<5,h)}
  fresh(0,p);tap(0,'up');T(5);tap(0,'up');T(3);tap(0,'up');T(3);ok(id+' no triple jump',A().airJumps===0);
  fresh(0,p);x=A().x;pads[0].press('left');tap(0,'dash');T(8);ok(id+' dashes in held direction',A().x<x&&A().state==='dash',Math.round(A().x-x));
  fresh(0,p);tap(0,'up');T(12);tap(0,'dash');T(2);ok(id+' air dash matches config',(A().state==='dash')===!!c.airDashes);
}
for(const id of ALL)for(const mv of ['light','heavy']){
  fresh(95,[id,id==='nagi'?'brann':'nagi']);const m=CONFIG.fighters[id].attacks[mv],hp=B().hp;tap(0,mv);
  let hit=0,hits=0,ph=hp,fa=0,fb=0;for(let n=1;n<260&&!(fa&&fb);n++){T();if(B().hp<ph){hits++;ph=B().hp;hit=hit||n}if(hit){if(!fa&&A().state!=='attack')fa=n;if(!fb&&B().state==='idle')fb=n}}
  ok(`${id} ${mv}: one hit, right damage, right frame`,hits===1&&hp-ph===m.damage&&hit===m.startup+1,{frame:hit,dmg:hp-ph,advantage:fb-fa});
}
for(const id of ALL)for(const mv of ['light','heavy']){
  fresh(110,[id,'brann']);tap(0,'up');T(20);A().vx=0;const hp=B().hp;tap(0,mv);T(30);ok(`${id} air ${mv} connects`,B().hp<hp,hp-B().hp);
}
for(const id of ALL){const a=CONFIG.fighters[id].attacks,free=m=>m.active-1+m.recovery+a.light.startup+1;ok(id+': no ground attack can be repeated forever',['light','light2','light3','heavy'].every(k=>a[k].knock.y>0||a[k].stun<free(a[k])))}
fresh(420);tap(0,'heavy');T(60);ok('far attack misses',B().hp===B().cfg.health);
fresh(95);A().x=950;B().x=850;tap(0,'light');T(30);ok('attacks work facing left',B().hp<B().cfg.health&&B().x<850);
fresh(95,['nagi','nagi']);tap(0,'light');tap(1,'light');T(6);ok('same-frame hits trade',[A(),B()].every(f=>f.hp===f.cfg.health-CONFIG.fighters.nagi.attacks.light.damage));
for(const [wait,want] of [[11,true],[6,false]]){fresh(420);tap(0,'light');T(wait);tap(0,'light');T(8);ok(want?'press late in recovery is buffered':'press too early is dropped',(A().state==='attack'&&A().t<8)===want&&(want||A().state==='attack'),A().state+' '+A().t)}
fresh(95,['brann','nagi']);tap(0,'heavy');T(60);ok('brann heavy launches',B().state==='hit'||B().state==='down');const hp0=B().hp;let g=0;while(B().state!=='idle'&&g++<300){tap(0,'light');T()}ok('no damage while down',B().hp===hp0&&B().state==='idle',{hp:B().hp,hp0});
fresh(95);for(let r=1;r<=2;r++){A().x=850;B().x=945;B().hp=1;tap(0,'light');let i=0;while(G.phase==='fight'&&i++<60)T();ok(`round ${r} K.O. counted`,G.message==='K.O.'&&G.wins[0]===r);T(120);ok(' winner poses, loser stays down',A().state==='win'&&B().state==='down');T(60+CONFIG.match.introFrames)}
ok('match ends at 2 wins',G.phase==='matchEnd');
fresh();G.timer=3;A().hp-=100;T(5);ok('time up: more health wins',G.message==='TIME UP'&&G.roundWinner===1);
fresh();G.timer=3;T(5);ok('time up: equal is a draw',G.message==='DRAW'&&G.wins.join()==='0,0');
fresh();let n=0;while(G.phase==='fight'){T();n++}ok('round is 60 s',n===3600,n);

// ---- milestone 2 ----
// press each button as soon as the previous attack has connected
function string(id,seq,def=other(id),gap=95,hold){fresh(gap,[id,def]);if(hold)pads[1].press('down');const names=[];let i=0,max=0,last=-1;
  for(let n=0;n<420;n++){const f=A();if(f.state==='attack'&&f.attackId!==last){last=f.attackId;names.push(f.moveName)}
    const ready=i===0||(f.state==='attack'&&f.connected&&f._u!==last)||(seq[i-1]==='up'&&f.state==='jump'&&f.t>=1);
    if(i<seq.length&&ready){f._u=last;tap(0,seq[i++])}
    T();max=Math.max(max,B().comboHits);if(i>=seq.length&&B().grounded&&B().state!=='hit'&&B().state!=='down'&&f.state!=='attack')break}
  return{names,max,dmg:B().cfg.health-B().hp}}
for(const id of ALL)for(const def of ['nagi','brann']){
  let c=string(id,['light','light','light'],def);ok(`${id} 3-hit combo on ${def}`,c.max===3&&c.names.join()==='light,light2,light3',c);
  c=string(id,['light','light','heavy','up','light','light','heavy'],def);ok(`${id} launcher + air combo on ${def}`,c.max===6,c);
}
for(const id of ALL){
  let c=string(id,['light','light','light'],other(id),95,true);ok(id+' combo is blocked, chip only',c.max===0&&c.dmg>0&&c.dmg<40,c.dmg);
  fresh(95,[id,other(id)]);T(5);pads[1].press('down');T(3);B().hp=1;tap(0,'heavy');T(40);ok(id+' chip cannot K.O.',B().hp===1&&G.phase==='fight');
  fresh(95,[id,other(id)]);tap(0,'special');T(3);ok(id+' special needs full energy',A().state!=='attack'&&!G.cutins.length);
  for(const block of [0,1]){fresh(110,[id,other(id)]);if(block)pads[1].press('down');A().energy=100;tap(0,'special');T(2);const t0=G.timer,x0=B().x;const froze=G.cutins.length===1;T(40);const still=G.timer===t0&&B().x===x0&&G.cutins.length===1;T(180);
    ok(`${id} special ${block?'blocked':'hits'}, cut-in freezes fight`,froze&&still&&A().energy<30&&!G.cutins.length&&(block?B().hp>B().cfg.health*.85:B().cfg.health-B().hp===(s=>s.every?s.damage*(s.active/s.every-1)+s.last.damage:s.damage)(A().cfg.attacks.special)),{dmg:B().cfg.health-B().hp,energyLeft:Math.round(A().energy)});}
  fresh(95,[id,other(id)]);A().energy=100;tap(0,'light');let n=0;while(!A().connected&&n++<40)T();tap(0,'special');T(200);ok(id+' light cancels into special',B().cfg.health-B().hp>200,B().cfg.health-B().hp);
}
fresh(95);const e0=A().energy;tap(0,'heavy');T(30);ok('energy rises for both on a hit',A().energy>e0&&B().energy>0&&A().energy>B().energy,[A().energy,B().energy]);
fresh();pads[1].press('down');T(5);ok('block state while held',B().state==='block');pads[1].release('down');T(2);ok('block ends on release',B().state==='idle');
fresh(95);A().energy=B().energy=100;tap(0,'special');tap(1,'special');T(1);ok('both specials at once: two cut-ins in turn',G.cutins.length===2);T(300);ok(' and the fight goes on',!G.cutins.length);
fresh(95);A().energy=60;B().hp=1;tap(0,'light');T(260);ok('energy carries into round 2',G.round===2&&A().energy>=60,A().energy);
G.mode='training';fresh(95);G.mode='training';tap(0,'heavy');T(100);ok('training refills health, stops clock',B().hp===B().cfg.health&&G.timer===3600);
for(const m of ['easy','normal','hard']){G.mode=m;fresh();pads[1].press('left');let acted=0,low=1e9;for(let i=0;i<900;i++){T();low=Math.min(low,A().hp);if(B().state==='attack')acted=1}ok('CPU '+m+' attacks an idle player',acted&&low<A().cfg.health,low)}
G.mode='2p';render(1);
}
if(part==='step'){
const far=()=>Math.abs(A().x-B().x),spot=f=>ground(f.x).map(v=>Math.round(v)),step=(p,down)=>{if(down)pads[p].press('down');tap(p,'dash');T();if(down)pads[p].release('down')};
for(const id of ALL){const q=CONFIG.fighters[id].step;
  for(const down of [0,1]){fresh(200,[id,'brann']);const w=spot(B()),g=far();if(down){pads[0].press('down');T(3)}step(0,down);const seen=A().state;T(q.frames+2);
    ok(`${id} steps ${down?'toward':'away from'} the viewer, distance kept, opponent stays`,seen==='step'&&A().state==='idle'&&Math.abs(far()-g)<1&&spot(B()).join()===w.join()&&(spot(A())[1]>w[1])===!!down,{A:spot(A()),B:spot(B())})}
  fresh(200,[id,'brann']);pads[0].press('right');step(0);ok(id+' still dashes with a direction held',A().state==='dash'&&axis.th===0);
  fresh(200,[id,'brann']);step(0);T(q.cancelFrom-4);tap(0,'light');T(7);ok(id+' can attack out of a sidestep',A().state==='attack'&&Math.abs(A().aim-axis.th)<.6);
  fresh(300,[id,'brann']);for(let i=0;i<14;i++){step(0);T(q.frames+3)}ok(id+' can walk all the way round',Math.abs(axis.th)>2&&!offRoof(A())&&!offRoof(B()),+axis.th.toFixed(1));
}
// which attacks miss a sidestep that starts n frames after them, standing close?
const table={};for(const att of ALL)for(const mv of ['light','heavy','special'])for(const def of ['nagi','brann']){let miss='';for(let n=0;n<=(mv==='special'?20:CONFIG.fighters[att].attacks[mv].startup);n+=2){fresh(mv==='special'?300:120,[att,def]);const hp=B().hp;A().energy=100;if(n===0&&mv!=='special')tap(1,'dash');tap(0,mv);
    if(mv==='special'){while(G.cutins.length||A().state!=='attack')T();T(n);tap(1,'dash')}else if(n){T(n);tap(1,'dash')}T(150);miss+=B().hp===hp?'o':'x'}table[`${att} ${mv} vs ${def}`]=miss}
console.log(table);
const has=id=>ALL.includes(id);if(has('brann'))ok('a sidestep in time beats the heavy of Brann',['nagi','brann'].every(d=>/^ooo/.test(table['brann heavy vs '+d])));
if(has('nagi'))ok('the wide slash of Nagi catches a sidestep',['nagi','brann'].every(d=>!/o/.test(table['nagi heavy vs '+d])));
if(has('brann'))ok('stepping too late gets hit',['nagi','brann'].every(d=>/x$/.test(table['brann heavy vs '+d])));
ok('every special can be sidestepped',ALL.every(a=>['nagi','brann'].some(d=>/o/.test(table[a+' special vs '+d]))));
fresh(200);step(0);T(30);const th=axis.th;B().hp=1;A().x=B().x+95*Math.sign(A().x-B().x);tap(0,'light');T(20);ok('hits land normally on a turned line',G.phase==='roundEnd'&&th!==0);T(400);ok('next round starts on the straight line',axis.th===0&&G.round===2&&A().x===690&&B().x===1110);
for(const [x,name] of [[60,'left'],[1740,'right']]){fresh(200,['brann','nagi']);B().x=x;A().x=x+(x<900?120:-120);let bad=0;for(let i=0;i<30;i++){step(i%2,i%3===0);for(let k=0;k<27;k++){T();if(offRoof(A())||offRoof(B())||far()<20)bad++}}ok('nobody leaves the roof or overlaps in the '+name+' corner',!bad,bad)}
fresh(200);G.mode='hard';G.cpu=['hard','hard'];let steps=0,was='';for(let i=0;i<45000;i++){T();if(A().state==='step'&&was!=='step')steps++;was=A().state;if(G.phase==='matchEnd'){newMatch();G.cpu=['hard','hard']}}ok('the computer uses it',steps>2,steps);
G.mode='2p';render(1);
}
if(part==='rage'){
const R=CONFIG.rage,go=(i,n=R.sceneFrames+3)=>{G.fighters[i].rage=R.max;tap(i,'rage');T(n)},blow=(form,guard)=>{fresh(95,[id,other(id)]);if(form)A().form=R.frames;if(guard)B().form=R.frames;const hp=B().hp;tap(0,'heavy');T(60);return hp-B().hp};var id;
for(id of ALL){
  fresh(200,[id,other(id)]);A().rage=R.max-1;tap(0,'rage');T(3);ok(id+' cannot transform with a part-filled gauge',!G.scenes.length&&A().state!=='transform');
  fresh(200,[id,other(id)]);A().rage=R.max;const t0=G.timer,hp=A().hp;pads[1].press('light');tap(0,'rage');T(2);const t1=G.timer,x=A().x;ok(id+' transforms with a full one',G.scenes.length===1&&A().state==='transform');T(R.burstAt-10);const early=A().form;T(20);const mid=A().form;ok(' the clock stops, the form comes with the burst',G.timer===t1&&t0-t1<=1&&!early&&mid>0&&A().rage===0);T(R.sceneFrames);pads[1].release('light');ok(' then the fight goes on, unhurt',!G.scenes.length&&A().state==='idle'&&A().hp===hp&&A().x===x&&G.timer<t1,A().state);
  const n=blow(0),s=blow(1),g=blow(0,1);ok(' hits harder and takes less',Math.abs(s/n-R.damage)<.02&&Math.abs(g/n-R.guard)<.02,{normal:n,transformed:s,against:g});
  fresh(400,[id,other(id)]);A().form=R.frames;let a=A().x;pads[0].press('left');T(20);pads[0].release('left');ok(' and runs faster',Math.abs(a-A().x-20*A().cfg.runSpeed*R.speed)<2,a-A().x);
  fresh(300,[id,other(id)]);go(0);T(R.frames-20);const still=A().form>0;T(40);ok(' for a limited time',still&&A().form===0&&A().rage===0);
  fresh(300,[id,other(id)]);A().rage=R.max;tap(0,'up');T(8);tap(0,'rage');T(4);ok(' not in the air',!G.scenes.length&&A().state==='jump');}
fresh(95);const q=A().rage;tap(0,'heavy');T(30);ok('rage rises for both, more for the one who is hit',A().rage>q&&B().rage>A().rage,[A().rage,B().rage]);
fresh(95);A().form=R.frames;tap(0,'heavy');T(30);ok('but not for a transformed fighter',A().rage===0&&B().rage>0);
fresh(200);A().rage=B().rage=R.max;tap(0,'rage');tap(1,'rage');T(1);ok('both at once: two scenes in turn',G.scenes.length===2);T(R.sceneFrames*2+5);ok(' and both are transformed',!G.scenes.length&&A().form>0&&B().form>0&&A().state==='idle'&&B().state==='idle');
fresh(95);A().rage=R.max;tap(0,'rage');tap(1,'heavy');T(R.sceneFrames+90);ok('a blow on the same moment breaks nothing',!G.scenes.length&&isFinite(A().x+B().x)&&['idle','run','hit','down','getup','jump'].includes(A().state),A().state);
fresh(120);A().x=1640;B().x=1745;go(0);ok('the blast pushes, never off the roof',!offRoof(B())&&!offRoof(A()),B().x);
fresh(200);A().rage=60;A().form=50;B().hp=1;A().x=B().x-95;tap(0,'light');T(260);ok('rage goes into round 2, the form does not',G.round===2&&A().rage>=60&&!A().form,A().rage);
fresh(200);G.mode='training';T(2);const full=A().rage===R.max;tap(0,'rage');T(R.sceneFrames+5);ok('training: always ready',full&&A().form>0);T(R.frames+5);ok(' and again when it ends',!A().form&&A().rage===R.max);G.mode='2p';
fresh(200);G.mode='hard';G.cpu=['hard','hard'];let seen=0;for(let i=0;i<30000;i++){T();if(G.scenes.length&&G.scenes[0].t===1)seen++;if(G.phase==='matchEnd'){newMatch();G.cpu=['hard','hard']}}ok('the computer uses it',seen>2,seen);G.mode='2p';
fresh(200);go(0,60);render(.5);T(60);render(.5);ok('its pictures draw without errors',true);
}
if(part==='menu'){
const key=(c,up=1)=>{const e={code:c,key:c.replace('Key','').toLowerCase(),preventDefault(){}};on.keydown.forEach(f=>f(e));if(up)on.keyup.forEach(f=>f(e))};
const adv=(n=1)=>{while(n--)advance();render(1)},top=()=>ui.top&&ui.top.id;
adv(900);ok('title menu with a demo fight behind it',top()==='main'&&G.demo&&G.cpu.join()==='normal,normal'&&G.frame>500);
key('ArrowUp');adv();ok('up from the first line wraps to the last',ui.top.index===4);key('ArrowDown');
key('Enter');ok('versus CPU asks for a level',top()==='level');ui.top.index=0;key('ArrowDown');key('ArrowDown');key('Enter');ok('then fighter select',top()==='select'&&settings.level==='hard');adv(5);
key('ArrowRight');adv();const p1=pick.chosen[0];key('Enter');adv(3);key('Escape');ok('back returns to player 1',pick.side===0&&top()==='select');key('Enter');adv(3);
while(pick.chosen[1]!==p1)key('ArrowRight');key('Enter');adv(45);ok('mirror match starts on hard with second outfit',!ui.top&&!G.demo&&G.cpu.join()===',hard'&&G.fighters[1].alt&&G.picks.join()===[p1,p1].join(),G.picks);
adv(100);key('Escape');const t=G.timer;adv(60);ok('Escape pauses',top()==='pause'&&G.timer===t);key('KeyN');ok('N advances one frame',G.timer===t-1&&ui.peek);key('KeyX');ok('another key brings the menu back',!ui.peek&&top()==='pause');
key('KeyB');ok('B shows hitboxes while paused',G.showBoxes);adv();key('KeyB');
key('ArrowDown');key('ArrowDown');key('Enter');ok('controls open from pause',top()==='controls');adv();key('Escape');ok(' and close back to pause',top()==='pause');
key('ArrowDown');key('Enter');ok('options',top()==='options');const m=settings.music;key('ArrowDown');key('ArrowRight');adv();ok(' music toggles',settings.music===!m);key('ArrowLeft');key('Escape');key('KeyP');ok('P resumes',!ui.top&&!G.paused);
adv(5);on.blur.forEach(f=>f());ok('leaving the window pauses',top()==='pause');key('Escape');adv(2);
for(let r=0;r<2;r++){let g=0;while(G.phase!=='fight'&&g++<600)adv();for(const f of G.fighters)f.y=f.vy=f.vx=0;G.fighters[1].hp=1;G.fighters[0].x=900;G.fighters[1].x=990;G.fighters[1].invuln=0;G.fighters[1].state='idle';G.fighters[0].state='idle';G.cpu=[null,null];pads[1].clear();key('KeyF');g=0;while(G.phase==='fight'&&g++<200)adv();if(!r)ok('K.O. runs in slow motion',G.slow>40,G.slow);g=0;while(G.phase==='roundEnd'&&g++<600)adv()}
adv(3);ok('result menu after the match',top()==='result'&&G.wins[0]===2,G.wins);key('Enter');adv(2);ok('rematch',!ui.top&&G.wins.join()==='0,0'&&G.cpu[1]==='hard');
key('Escape');ui.top.index=axis?5:4;key('Enter');adv(5);ok('quit to title',top()==='main'&&G.demo);
key('ArrowDown');key('Enter');key(axis?'KeyF':'Enter');adv(2);key(axis?'KeyK':'Enter');adv(45);ok('two players: no CPU',!ui.top&&G.mode==='2p'&&G.cpu.every(c=>!c));
adv(90);const e={code:'Numpad1',key:'1',preventDefault(){}};on.keydown.forEach(f=>f(e));adv(2);ok('player 2 number pad works',G.fighters[1].state==='attack');
adv(60);let worst=0;for(let i=0;i<400;i++){for(const f of G.fighters)f.energy=100;key(['KeyT','KeyO','KeyG','KeyL','KeyF','KeyK'][i%6]);adv(4);worst=Math.max(worst,(fx.parts||[]).length)}ok('effects stay within their limit',worst<=260,worst);
}
if(part==='phones'){
const told=[{},{}],s={readyState:1,send(t){const m=JSON.parse(t);Object.assign(told[m.to],m.msg)}};let every=[];env.gameSocket=()=>s;env.setInterval=f=>every.push(f);env.location={host:''};
vm.runInContext(fs.readFileSync(path.join(__dirname,'phone/link.js'),'utf8'),env);const hear=m=>s.onmessage({data:JSON.stringify(m)}),say=()=>every.forEach(f=>f()),adv=(n=1)=>{while(n--)advance();render(1);say()};
const B={left:1,right:2,jump:4,block:8,ok:16,back:32,dash:64,up:256,down:512,rage:1024},push=(seat,...b)=>{hear({t:'pad',seat,mask:b.reduce((a,k)=>a|B[k],0)});adv();},press=(seat,...b)=>{push(seat,...b);push(seat)},top=()=>ui.top&&ui.top.id;
hear({t:'hello',links:[{name:'x',url:'http://x/y'}]});hear({t:'seats',seats:[true,true]});
const choose=()=>{env.openTitle();adv(2);press(0,'down');press(0,'ok')};
choose();ok('stick down and OK open the fighter choice for two',top()==='select');
if(axis){
  const was=[...pick.chosen];press(1,'right');ok('player 2 changes only player 2',pick.chosen[0]===was[0]&&pick.chosen[1]!==was[1],pick.chosen);press(0,'left');ok('player 1 changes only player 1, at the same time',pick.chosen[0]!==was[0]&&pick.chosen[1]!==was[1],pick.chosen);
  ok('each phone shows its own fighter',told.every((t,i)=>t.choose&&t.name===CONFIG.fighters[pick.chosen[i]].name),told.map(t=>t.name));
  press(1,'ok');press(1,'ok');press(1,'right');ok('pressing OK twice does not choose for the other',pick.ready.join()==='false,true'&&top()==='select'&&told[1].ready);
  press(0,'back');ok('back by a player who is not ready leaves',top()!=='select');
  choose();press(1,'ok');press(1,'back');ok('back takes "ready" back',!pick.ready[1]&&top()==='select');press(0,'right');const want=[...pick.chosen];press(0,'ok');press(1,'ok');adv(45);
  ok('both ready: the match starts with both choices',!ui.top&&G.mode==='2p'&&G.fighters.map(f=>f.id).join()===want.join(),want);
}else{const was=pick.chosen[0];press(1,'right');ok('in turns: player 2 has to wait',pick.chosen[0]===was);press(0,'ok');press(0,'ok');ok('player 1 cannot confirm for player 2',top()==='select'&&pick.side===1);press(1,'ok');adv(45);ok('match starts',!ui.top&&G.mode==='2p')}
adv(200);
for(const i of [0,1]){const f=G.fighters[i];
  if(axis){for(const [k,sign] of [['up',-1],['down',1]]){const z=()=>env.ground(f.x)[1],z0=z(),th=axis.th;let n=0,was='';push(i,k);for(let q=0;q<70;q++){adv();if(f.state==='step'&&was!=='step')n++;was=f.state}push(i);adv(40);ok(`player ${i+1}: stick ${k} held keeps moving in depth`,n>=3&&f.stepDir===sign&&f.state==='idle'&&f.grounded,n)}
    push(i,'jump');adv(3);ok(' the jump button still jumps',f.state==='jump');push(i);adv(90);push(i,'block');adv(3);ok(' and block still blocks',f.state==='block');push(i);adv(20)}
  if(axis){f.rage=CONFIG.rage.max;adv();ok(' its phone says the transformation is ready',told[i].rage);push(i,'rage');adv(2);ok(' and its button starts it',G.scenes.length===1&&G.scenes[0].who===i);push(i);let n=0;while(G.scenes.length&&n++<400)adv();adv(2);ok(' both phones buzz, then the prompt is gone',told.every(t=>Array.isArray(t.buzz))&&!told[i].rage&&f.form>0);told.forEach(t=>delete t.buzz)}
  else{push(i,'up','right');adv(3);ok(`player ${i+1}: stick up jumps in the 2D game`,f.state==='jump');push(i);adv(90);push(i,'down');adv(3);ok(' stick down blocks',f.state==='block');push(i);adv(20)}}
hear({t:'menu',seat:1});ok('either phone can pause',top()==='pause');if(axis){env.changeFighters();adv(2);ok('pause menu leads back to the choice, both free',top()==='select'&&pick.both&&!pick.ready.some(Boolean));
  hear({t:'seats',seats:[true,false]});const a=pick.chosen[1];on.keydown.forEach(f=>f({code:'KeyD',key:'d',preventDefault(){}}));ok('one phone: the keyboard is the other player',pick.chosen[1]!==a)}
}
if(part==='walls'){
// strongest scripted damage, and can a combo at the wall go on forever?
for(const id of [arg[0]||'nagi']){let worst=0,hits=0;for(let k=0;k<3000;k++){fresh(95,[id,other(id)]);const far=1750;B().x=far;A().x=far-90;B().energy=0;tap(0,'light');
   for(let n=0;n<360;n++){if(n%3===0)tap(0,['light','light','heavy','up','dash'][Math.random()*5|0]);T();worst=Math.max(worst,B().comboDamage/B().cfg.health);hits=Math.max(hits,B().comboHits);if(B().state==='down'||G.phase!=='fight')break}}
  ok(id+' random wall combos stay finite, under 50% health',worst<.5&&hits<20,{worst:+worst.toFixed(2),hits})}
}
if(part==='fuzz'){
let bad=0,ov=0,st={};const frames=+arg[1]||100000;const acts=['left','right','up','down','light','heavy','dash','special'];if(CONFIG.rage)acts.push('rage');
const p=/,/.test(arg[0])?arg[0].split(','):[['nagi','brann'],['brann','nagi'],['nagi','nagi'],['brann','brann']][+arg[0]||0];fresh(0,p);for(let i=0;i<frames;i++){
  for(const q of pads){const a=acts[Math.random()*acts.length|0];Math.random()<.5?q.press(a):q.release(a)}
  if(G.phase==='matchEnd')newMatch();T();stepFx();if(i%200===0)render(.5);
  for(const f of G.fighters){st[f.state==='attack'?f.moveName:f.state]=1;if(!isFinite(f.x+f.y+f.vx+f.vy+f.hp+f.energy)||offRoof(f)||f.y>0||f.hp<0||f.energy<0||f.energy>100||(CONFIG.rage&&!(f.rage>=0&&f.rage<=CONFIG.rage.max&&f.form>=0&&f.form<=CONFIG.rage.frames&&G.scenes.length<3))||(f.t>400&&!['idle','win','down','run','block'].includes(f.state)))bad++}}
ok('fuzz '+p+': '+frames+' frames',!bad,{bad,seen:Object.keys(st).length+' states/moves'});
}
if(part==='cpu'){
const [ida,idb,la,lb,count]=arg;let w=[0,0],hits=[0,0],best=[0,0],sp=[0,0],tr=[0,0],blocks=[0,0],ko=0,rounds=0,time=0,ph='';
G.picks=[ida,idb];newMatch();G.cpu=[la,lb];let done=0,ids=[0,0];
while(done<+count){T();G.fighters.forEach((f,i)=>{best[i]=Math.max(best[i],G.fighters[1-i].comboHits);if(f.state==='attack'&&f.attackId!==ids[i]){ids[i]=f.attackId;hits[i]++;if(f.moveName==='special')sp[i]++}if(f.state==='block'&&f.t===0&&f.stun>0)blocks[i]++;if(CONFIG.rage&&f.form===CONFIG.rage.frames-1)tr[i]++});
  if(G.phase==='roundEnd'&&ph!=='roundEnd'){rounds++;if(G.message.includes('K.O.'))ko++;time+=60-G.timer/60}
  ph=G.phase;if(ph==='matchEnd'){w[G.wins[0]>G.wins[1]?0:1]++;done++;newMatch();G.cpu=[la,lb]}}
console.log(`${ida} ${la} vs ${idb} ${lb}: wins ${w.join('-')} | avg round ${(time/rounds).toFixed(0)}s, K.O. ${(100*ko/rounds).toFixed(0)}% | per round attacks ${hits.map(x=>(x/rounds).toFixed(0))} blocks ${blocks.map(x=>(x/rounds).toFixed(1))} specials ${sp.map(x=>(x/rounds).toFixed(1))}${CONFIG.rage?' transformations '+tr.map(x=>(x/rounds).toFixed(2)):''} | longest combo ${best}`);
}
if(part!=='cpu')console.log(fails?`\n${fails} FAILED`:'\nALL PASSED');process.exit(fails?1:0);
