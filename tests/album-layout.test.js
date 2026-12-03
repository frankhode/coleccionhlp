import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PAGE,planAlbum} from '../assets/album-layout.js';
const photo=(n,w=87,h=137,extra={})=>({id:'test-item-'+n,barcode:'TEST'+String(n).padStart(4,'0'),boxNumber:'27',boxTheme:'Tema de prueba',hasGroups:true,group:'Grupo de prueba',width:w,height:h,rigid:false,createdAt:'',updatedAt:'',...extra});
function check(plan,expected){
 const seen=[];
 for(const sheet of plan.sheets)for(const p of sheet.placements){
  seen.push(p.photo.id);
  const left=p.x-(p.blockWidth-p.width)/2;
  assert.ok(left>=PAGE.left-1e-6);assert.ok(p.y>=PAGE.top-1e-6);
  assert.ok(left+p.blockWidth<=PAGE.width-PAGE.right+1e-6);assert.ok(p.y+p.blockHeight<=PAGE.height-PAGE.bottom+1e-6);
  assert.equal(p.width,p.rotated?p.photo.height:p.photo.width);assert.equal(p.height,p.rotated?p.photo.width:p.photo.height);
  assert.equal(p.blockHeight,p.height+PAGE.labelHeight);
  assert.equal(p.photo.boxNumber,sheet.boxNumber);assert.equal(p.photo.group,sheet.group);
  for(const q of sheet.placements){if(p===q)continue;const qx=q.x-(q.blockWidth-q.width)/2;
   assert.ok(left+p.blockWidth+PAGE.gap<=qx+1e-6||qx+q.blockWidth+PAGE.gap<=left+1e-6||p.y+p.blockHeight+PAGE.gap<=q.y+1e-6||q.y+q.blockHeight+PAGE.gap<=p.y+1e-6,'No overlap between photographs, labels, and gaps');
  }
 }
 assert.equal(new Set(seen).size,expected.length);assert.deepEqual(seen.sort(),expected.map(p=>p.id).sort());
}
test('packs the first batch geometry into five full scale A4 sheets without overlap',()=>{
 const dimensions=[[87,136],[86,137],[88,138],[92,141],[86,138],[87,137],[99,141],[76,86],[81,111],[89,138],[96,140],[88,139],[223,166]];
 const photos=dimensions.map(([w,h],i)=>photo(i,w,h));const plan=planAlbum(photos,()=>30.25);
 assert.equal(plan.sheets.length,5);assert.equal(plan.omitted.length,0);check(plan,photos);
 assert.deepEqual([...plan.sheets.map(s=>s.number)],[1,2,3,4,5]);
});
test('keeps boxes and groups separate and starts each sequence at sheet one',()=>{
 const photos=[photo(1),photo(2,87,137,{group:'Grupo B'}),photo(3,87,137,{boxNumber:'28'})];const plan=planAlbum(photos,()=>30.25);
 assert.equal(plan.sheets.length,3);assert.ok(plan.sheets.every(s=>s.number===1));check(plan,photos);
});
test('lists rigid, unreviewed, incomplete, and oversized records as omitted',()=>{
 const photos=[photo(1,87,137,{rigid:true}),photo(2,87,137,{rigid:null}),photo(3,87,137,{boxNumber:''}),photo(4,300,400),photo(5)];const plan=planAlbum(photos,()=>30.25);
 assert.equal(plan.count,1);assert.equal(plan.omitted.length,4);check(plan,[photos[4]]);
});
test('rotates a large photo only when allowed and never rescales it',()=>{
 const photos=[photo(1,223,166)];const turned=planAlbum(photos,()=>30.25,true);check(turned,photos);assert.equal(turned.sheets[0].placements[0].width,166);assert.equal(turned.sheets[0].placements[0].height,223);
 const fixed=planAlbum(photos,()=>30.25,false);assert.equal(fixed.count,0);assert.equal(fixed.omitted.length,1);
});
test('reserves barcode width and preserves geometry across mixed sizes',()=>{
 let seed=4;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(let trial=0;trial<6;trial++){const photos=Array.from({length:14},(_,n)=>photo(n,25+next()%140,25+next()%180));const plan=planAlbum(photos,()=>60);check(plan,photos);assert.ok(plan.sheets.every(s=>s.placements.every(p=>p.blockWidth>=60)));}
});
test('does not silently print duplicates or unsupported barcode content',()=>{assert.throws(()=>planAlbum([photo(1),photo(1)],()=>30));const plan=planAlbum([photo(2)],()=>{throw new Error('unsupported')});assert.equal(plan.omitted.length,1);assert.equal(plan.count,0)});

test('keeps sheet assignments stable when records arrive in another order',()=>{const photos=Array.from({length:12},(_,i)=>photo(i,70+i%4*8,110+i%5*7));assert.deepEqual(planAlbum(photos,()=>30.25),planAlbum([...photos].reverse(),()=>30.25));});
