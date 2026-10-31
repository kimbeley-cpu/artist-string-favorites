import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const html=readFileSync('index.html','utf8').replace(/\r\n/g,'\n');
const section=(start,end)=>{
  const a=html.indexOf(start),b=html.indexOf(end,a);
  assert.ok(a>=0&&b>a,`Source boundaries: ${start}`);
  return html.slice(a,b);
};
const check=msg=>console.log('PASS '+msg);
const plain=value=>JSON.parse(JSON.stringify(value));
const digest=value=>createHash('sha256').update(value).digest('hex');

// Snapshots from b6d3af1: detect unintended changes without printing credentials
// or requiring git history (Actions can use a shallow checkout).
const unchanged=[
  [html.match(/^var CLOUD_URL=.*$/m)[0],'287f893d1e0de2fda6dcefdb548b5f0ca95dd2f703456d390f8a667958ddb30e'],
  [section('var db=null, memStore={};','function showDlg'),'6b432731ae050039805af4359d1e5cbbc00e47346a1c3266c52c772912c0e521'],
  [section('function clFp(','function clScan('),'46c0c695597767d60e53a4a35fc064f57c6f06acf6067c5f85978dd09c6eac6f'],
  [section('async function clErr(','function clApply('),'06c2ce0390722115f7addcce2be6514897151ec8eef0fa8f54e5fd3b5a8c3631'],
  [section('function clTouch(','if("serviceWorker"'),'c26860653f54f34b1c2dac0212bc85fb068688dec6eb93ef182dd9d1287d7f2f'],
  [html.match(/<dialog id="cdg">[\s\S]*?<\/dialog>/)[0],'b8e37555a400d938f8ff8432cec446ad92a2cbc46139cef7952e310616f0f411'],
  [readFileSync('manifest.webmanifest','utf8').replace(/\r\n/g,'\n'),'1f71e58cfc34da0d13150bd966aa22ce68eeab566eb6c4aee962e201c4516bf4']
];
for(const [value,hash] of unchanged)assert.equal(digest(value),hash,'Production baseline region unchanged');
check('Baseline config, storage, fingerprint algorithm, authentication, sync controls, deletion recovery and manifest unchanged');

const recycleContext={module:{exports:{}}};
runInNewContext(readFileSync('image-recycle.js','utf8'),recycleContext);
const recycle=recycleContext.module.exports;
const freshLib=()=>({prompts:[],negs:[],chars:[],vibes:[],marked:[]});
function makeContext(){
  const elements=new Map(),writes=[];
  const context={items:[],lib:freshLib(),uid:()=>{throw new Error('Unexpected id migration')},
    $:id=>{if(!elements.has(id))elements.set(id,{addEventListener(){}});return elements.get(id)},
    kvSet:(key,value)=>writes.push([key,plain(value)]),localSet(){},render(){},renderGenLib(){},
    clearTimeout(){},setTimeout(){},setInterval(){},toast(){},
    fetch:()=>{throw new Error('Tests must never access the network')}};
  runInNewContext(section('var CLOUD_URL=','if("serviceWorker"'),context);
  context.clShow=()=>{};
  context.clRefresh=async()=>{};
  context.cl.cfg={url:'https://cloud.invalid',key:'test-public-key'};
  context.cl.ses={email:'test@example.invalid'};
  context.cl.st={who:context.clWho(),cur:'',sh:{}};
  return {context,writes};
}
const sample=()=>({id:'card-1',name:'Legacy artist',str:'artist:test',imgs:['A','B'],metas:[{seed:1},{seed:2}],tags:['keep'],vibes:[{name:'vibe'}],t:123});
let {context:c}=makeContext();
const item=sample();item.trashImgs=[{id:'trash-1',src:'private-image',meta:{seed:99},originalIndex:1,deletedAt:321}];
c.items=[item];
c.lib={prompts:[{id:'prompt-1',text:'p'}],negs:[{id:'neg-1',text:'n'}],chars:[{id:'char-1',text:'c'}],vibes:[{id:'vibe-1',encs:[]}],marked:['artist:test']};
c.wardrobeRecords=[{id:'outfit-local',reference:'private-reference'}];
c.gen={manual:true};c.token='local-test-token';
const before=JSON.stringify(item),projection=c.clAll(),upload=projection['item:card-1'];
assert.notStrictEqual(upload,item);
assert.equal(Object.hasOwn(upload,'trashImgs'),false);
assert.equal(JSON.stringify(item),before);
const expected=plain(item);delete expected.trashImgs;
assert.deepEqual(plain(upload),expected);
assert.deepEqual(Object.keys(projection).sort(),['item:card-1','prompt:prompt-1','neg:neg-1','char:char-1','vibe:vibe-1','meta:marked'].sort());
for(const kind of ['prompt','neg','char','vibe'])assert.strictEqual(projection[kind+':'+kind+'-1'],c.lib[{prompt:'prompts',neg:'negs',char:'chars',vibe:'vibes'}[kind]][0]);
check('clAll uploads a copy without trashImgs or nested recycle fields; original item and library records remain intact; local keys excluded');

const fingerprint=c.clFp(upload);
item.trashImgs.push({id:'trash-2',src:'only-local',deletedAt:999});
assert.equal(c.clFp(c.clAll()['item:card-1']),fingerprint);
recycle.purge(item,['trash-1','trash-2']);
assert.equal(c.clFp(c.clAll()['item:card-1']),fingerprint);
const legacy=sample();c.items=[legacy];
assert.equal(c.clFp(c.clAll()['item:card-1']),c.clFp(legacy));
assert.equal(Object.hasOwn(legacy,'trashImgs'),false);
check('Recycle-only edits keep fingerprints stable; legacy item fields and fingerprints are unchanged without migration');

({context:c}=makeContext());
const local=sample(),trash=[{id:'local-trash',src:'private',meta:{seed:42},deletedAt:10}];
local.trashImgs=trash;c.items=[local,{id:'legacy',str:'artist:old',imgs:[]}];
const remote=sample();remote.name='Cloud edit';remote.imgs=['B'];remote.metas=[{seed:2}];
const remoteSnapshot=JSON.stringify(remote);
c.clApply({'item:card-1':remote,'item:legacy':{id:'legacy',str:'artist:updated',imgs:[]},'item:new':{id:'new',str:'artist:new',imgs:[],trashImgs:[{id:'foreign-trash'}]}},{});
assert.strictEqual(c.items.find(x=>x.id==='card-1').trashImgs,trash);
assert.equal(c.items.find(x=>x.id==='card-1').name,'Cloud edit');
assert.deepEqual(plain(c.items.find(x=>x.id==='card-1').imgs),['B']);
assert.equal(JSON.stringify(remote),remoteSnapshot);
assert.equal(Object.hasOwn(c.items.find(x=>x.id==='legacy'),'trashImgs'),false);
assert.equal(Object.hasOwn(c.items.find(x=>x.id==='new'),'trashImgs'),false);
c.clApply({'item:card-1':{...remote,trashImgs:[{id:'foreign-trash'}]}},{});
assert.strictEqual(c.items.find(x=>x.id==='card-1').trashImgs,trash);
check('clApply preserves same-id local trash, ignores remote trash and does not add fields to legacy or newly downloaded items');

const oldTime='2026-10-01T00:00:00.000Z',newTime='2026-10-02T00:00:00.000Z';
function cleanState(context){
  const all=context.clAll();context.cl.st.sh={};
  for(const [key,value] of Object.entries(all))context.cl.st.sh[key]={f:context.clFp(value),t:oldTime,d:0,m:0};
}
function mockCloud(context,metas=[],records=[]){
  const posts=[];
  context.clFetch=async(path,opt={})=>{
    if(opt.method==='POST'){
      const rows=JSON.parse(opt.body);posts.push(...rows);
      return {ok:true,json:async()=>rows.map(row=>({kind:row.kind,id:row.id,updated_at:newTime}))};
    }
    assert.ok(path.startsWith('/rest/v1/asf_records?'));
    return {ok:true,json:async()=>path.includes('select=kind,id,data,')?records:metas};
  };
  return posts;
}
({context:c}=makeContext());c.items=[sample()];cleanState(c);
let posts=mockCloud(c);
c.items[0].trashImgs=[{id:'purge-local',src:'never-upload'}];
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,0);
recycle.purge(c.items[0],['purge-local']);
c.wardrobeRecords=[{id:'only-local',reference:'private'}];c.gen={manual:true};c.token='local-test-token';
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,0);
check('Actual clSync sends no POST after recycle-only edits, permanent purge or local wardrobe/generation/token changes');

recycle.move(c.items[0],[0],()=>'removed-A',123);
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,1);
assert.equal(posts[0].kind,'item');assert.equal(Object.hasOwn(posts[0].data,'trashImgs'),false);
assert.deepEqual(posts[0].data.imgs,['B']);assert.deepEqual(posts[0].data.metas,[{seed:2}]);
assert.equal(c.items[0].trashImgs[0].src,'A');
posts=mockCloud(c);recycle.restore(c.items[0],['removed-A']);
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,1);
assert.deepEqual(posts[0].data.imgs,['A','B']);assert.equal(Object.hasOwn(posts[0].data,'trashImgs'),false);
check('Actual clSync uploads active image/meta changes on move and restore while retaining recycle data only on the source device');

({context:c}=makeContext());c.items=[sample()];c.items[0].trashImgs=trash;cleanState(c);
const downloaded={...sample(),name:'New cloud version',trashImgs:[{id:'foreign-trash'}]};
posts=mockCloud(c,[{kind:'item',id:'card-1',deleted:false,updated_at:newTime}],
  [{kind:'item',id:'card-1',data:downloaded,updated_at:newTime}]);
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,0);
assert.strictEqual(c.items[0].trashImgs,trash);assert.equal(c.items[0].name,'New cloud version');
assert.equal(c.cl.st.sh['item:card-1'].f,c.clFp(c.clAll()['item:card-1']));
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,0);
check('Cloud download preserves local trash and uses sanitized fingerprints without re-upload loops');

({context:c}=makeContext());c.items=Array.from({length:8},(_,i)=>({...sample(),id:'card-'+i}));cleanState(c);
c.items=c.items.slice(0,1);posts=mockCloud(c);
await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,0);assert.equal(c.cl.hold.length,7);
c.cl.okDel=true;await c.clSync();assert.equal(c.cl.err,'');assert.equal(posts.length,7);
assert.ok(posts.every(row=>row.deleted&&row.data===null));assert.equal(c.cl.hold,null);
check('Existing cl.hold blocks more than five / over half record deletions until explicit confirmation');

// Run the unchanged local loader and the actual editor save handler on old records.
const stored=sample(),storageWrites=[];
const loader={window:{},items:[],clTouch(){},localStorage:{getItem:key=>key==='artist-box:items'?JSON.stringify([stored]):null,setItem:(...args)=>storageWrites.push(args)}};
runInNewContext(section('var db=null, memStore={};','function showDlg'),loader);
await loader.openDB();assert.deepEqual(plain(await loader.load()),[stored]);assert.equal(storageWrites.length,0);
const fields=new Map();const $=id=>{if(!fields.has(id))fields.set(id,{value:''});return fields.get(id)};
$('fs').value=stored.str;$('fn').value=stored.name;$('fr').value='0';
const editor={$ ,items:[stored],editing:stored.id,draftImgs:stored.imgs.slice(),draftMetas:stored.metas.slice(),draftVibes:stored.vibes.slice(),
  byId:id=>editor.items.find(x=>x.id===id),parseTags:()=>[],uid:()=>{throw new Error('Unexpected new id')},
  ASFImageRecycle:recycle,save(){},closeDlg(){},render(){},toast(){}};
runInNewContext(section('$("sv").onclick=function(){','/* ---- 备份 ---- */'),editor);
$('sv').onclick();assert.deepEqual(plain(editor.items[0].imgs),stored.imgs);assert.equal(Object.hasOwn(stored,'trashImgs'),false);
editor.draftImgs=['B'];editor.draftMetas=[{seed:2}];$('sv').onclick();
assert.equal(editor.items[0].trashImgs[0].src,'A');assert.equal(editor.items[0].trashImgs[0].meta.seed,1);
check('Legacy storage loads without writes; editing an item without trashImgs succeeds and removed images keep metadata in local trash');
