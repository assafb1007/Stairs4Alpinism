// Targeted v1.0.4 comparison, not the immutable v1.0.0 freeze suite.
// node test_v1.0.4.js <unpacked v1.0.3 app> <unpacked v1.0.4 app> <fixtures.json>
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const [base,candidate,fixtures]=process.argv.slice(2);
const read=(d,f)=>fs.readFileSync(path.join(d,f),'utf8');
const manifest=d=>JSON.parse(read(d,'manifest.json'));
for(const k of ['in','out','template','image'])assert.deepStrictEqual(manifest(candidate)[k],manifest(base)[k],`manifest ${k}`);
assert.equal(manifest(candidate).out.length,20);assert.equal(manifest(candidate).out.filter(x=>x.log).length,6);
for(const f of ['body.png','tools/fit_parser.py','tools/step33_fit_decoder.py'])assert(fs.readFileSync(path.join(base,f)).equals(fs.readFileSync(path.join(candidate,f))),f);
function engine(d){
 const c=vm.createContext({});vm.runInContext(read(d,'main.js'),c);
 let callbacks={},writes=[],ui={};
 vm.runInNewContext(read(d,'t.html').split('onActivate="')[1].split('\">')[0],{$:{subscribe:(k,f)=>callbacks[k.split('/').pop()]=f},setText:(k,v)=>ui[k+':text']=v,setStyle:(k,p,v)=>ui[k+':'+p]=v});
 let o=new Proxy({}, {set(t,k,v){t[k]=v;writes.push([k,v]);return true;}});
 return {c,o,ui,callbacks,step(fn,i){writes=[];let ret=c[fn](i,o);for(const [k,v] of writes)if(callbacks[k])callbacks[k](v);return {out:{...o},ui:{...ui},ret:ret===undefined?null:JSON.parse(JSON.stringify(ret)),writes:[...writes]};}};
}
function strip(x){delete x.out.uiRestLeft;for(const k of ['ascPct','restPct','descPct'])delete x.ui['#'+k+':text'];x.writes=x.writes.filter(w=>w[0]!=='uiRestLeft');return x;}
let calls=0,rowsTotal=0;function run(name,rows){let a=engine(base),b=engine(candidate);function check(fn,i){let x=a.step(fn,i),y=b.step(fn,i);assert.deepStrictEqual(strip(y),strip(x),`${name}: ${fn} t=${i.in_time}`);calls++;}check('onLoad',{});check('evaluate',{in_time:0,in_alt:100,in_hr:1.8});check('onExerciseStart',{});for(const [t,h,hr] of rows)check('evaluate',{in_time:t===null?NaN:t,in_alt:h??NaN,in_hr:hr==null?NaN:hr/60});check('onExercisePause',{});check('onExerciseEnd',{});check('getSummaryOutputs',{});check('evaluate',{in_time:99999,in_alt:0,in_hr:2});rowsTotal+=rows.length;console.log('PASS non-timer exact equivalence',name,rows.length);}
let alt=100;run('3h 60 cycles',Array.from({length:10800},(_,t)=>{let p=t%180;if(p>=20&&p<90)alt+=.15;if(p>=115&&p<170)alt-=.19;return[t,alt,115]}));
for(const gap of [0,2,5,6,7,8,10,15]){let a=100;run('landing '+gap,Array.from({length:180},(_,t)=>{if(t>=20&&t<55||t>=55+gap&&t<90+gap)a+=.2;if(t>=110&&t<175)a-=.2;return[t,a,90+t%45]}));}
let seed=123456;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);for(let j=0;j<10;j++){let a=100,t=0;run('seeded irregular '+j,Array.from({length:800},(_,i)=>{t+=rand()<.03?5:rand()<.08?0:1;a+=(rand()-.45)*.6;return [i%211===0?null:t,rand()<.04?null:a,rand()<.06?null:65+rand()*95]}));}
for(const f of JSON.parse(fs.readFileSync(fixtures)))run('FIT '+f.name,f.rows);
// Direct timer unit tests across every state and transition. One second per tick.
function fresh(){let e=engine(candidate);e.step('onLoad',{});e.step('onExerciseStart',{});return e;}
function tick(e,s){e.c.gLazyDirection=s;e.c.updateActivityStats(e.o);return e.o.uiRestLeft;}
for(const a of [0,1,2])for(const b of [0,1,2])if(a!==b){let e=fresh();for(let i=1;i<=74;i++)assert.equal(tick(e,a),i<6?-1:3*i+a);for(let j=1;j<=10;j++)assert.equal(tick(e,b),222+a);assert.equal(tick(e,b),33+b);assert.equal(tick(e,b),36+b);}
let e=fresh();for(let i=0;i<5;i++)assert.equal(tick(e,1),-1);for(let i=1;i<=6;i++)assert.equal(tick(e,2),i<6?-1:20);for(let i=0;i<3;i++)assert.equal(tick(e,0),20);for(let i=0;i<7;i++)assert.equal(tick(e,1),20);assert.equal(tick(e,1),25);
// New eligible completion supersedes an earlier held segment.
e=fresh();for(let i=0;i<8;i++)tick(e,1);for(let i=0;i<6;i++)assert.equal(tick(e,2),25);assert.equal(tick(e,0),20);
// Explicit time gaps and invalid clock clear all timer state. Duplicates don't advance.
e=fresh();for(let t=0;t<8;t++)e.step('evaluate',{in_time:t,in_alt:100,in_hr:1});assert.equal(e.o.uiRestLeft,24);e.step('evaluate',{in_time:7,in_alt:100,in_hr:1});assert.equal(e.o.uiRestLeft,24);e.step('evaluate',{in_time:9,in_alt:100,in_hr:1});assert.equal(e.o.uiRestLeft,-1);for(let t=10;t<15;t++)e.step('evaluate',{in_time:t,in_alt:100,in_hr:1});assert.equal(e.o.uiRestLeft,18);e.step('evaluate',{in_time:NaN,in_alt:100,in_hr:1});assert.equal(e.o.uiRestLeft,-1);
// UI callbacks: timer stays on the old state row even as percentages/state update.
e=fresh();let c=e.callbacks;c.uiAscPct(45);c.uiRestPct(23);c.uiDescPct(32);c.uiRestLeft(223);assert.equal(e.ui['#ascPct:text'],'A 45% 1:14');c.uiRestPct(24);assert.equal(e.ui['#ascPct:text'],'A 45% 1:14');c.uiRestLeft(33);assert.equal(e.ui['#ascPct:text'],'A 45%');assert.equal(e.ui['#restPct:text'],'R 24% 11s');c.uiRestLeft(38);assert.equal(e.ui['#restPct:text'],'R 24%');assert.equal(e.ui['#descPct:text'],'D 32% 12s');c.uiRestLeft(-1);assert.equal(e.ui['#descPct:text'],'D 32%');c.uiDrainHourly(26.3);assert.equal(e.ui['#batteryDrain:text'],'−26.3%/hr');assert(read(candidate,'t.html').includes('left:calc(78% - 69px);width:120px;text-align:center;font-size:14px;color:#F59E0B'));
console.log('PASS all six state transitions, visibility boundary, 10-second hold, short states, supersession, clock reset, duplicate seconds, UI callbacks and drain field geometry');console.log('PASS total replay rows',rowsTotal,'lifecycle/evaluate calls',calls);
