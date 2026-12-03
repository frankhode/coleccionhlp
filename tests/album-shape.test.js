import test from 'node:test';
import assert from 'node:assert/strict';
import {quadGeometry,validateShape} from '../assets/album-shape.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
test('four sides and a diagonal recover an irregular convex outline',()=>{
 const source=[{x:0,y:0},{x:140,y:0},{x:130,y:95},{x:-5,y:85}];
 const measures={top:distance(source[0],source[1]),right:distance(source[1],source[2]),bottom:distance(source[2],source[3]),left:distance(source[3],source[0]),diagonal:distance(source[0],source[2])};
 const result=quadGeometry(measures);
 assert(Math.abs(result.width-145)<1e-8);
 assert(Math.abs(result.height-95)<1e-8);
 for(let i=0;i<4;i++)assert(Math.abs(distance(source[i],source[(i+1)%4])-distance(result.points[i],result.points[(i+1)%4]))<1e-7);
 assert(Math.abs(distance(result.points[0],result.points[2])-measures.diagonal)<1e-7);
});
test('an impossible diagonal and a concave outline are rejected',()=>{
 assert.throws(()=>quadGeometry({top:100,bottom:100,left:100,right:100,diagonal:250}));
 const points=[{x:0,y:0},{x:100,y:0},{x:25,y:25},{x:0,y:100}];
 assert.throws(()=>quadGeometry({top:100,right:distance(points[1],points[2]),bottom:distance(points[2],points[3]),left:100,diagonal:distance(points[0],points[2])}));
});
test('circle validation uses a single diameter; legacy rectangles remain valid',()=>{
 assert.deepEqual(validateShape({kind:'circle'},95,95),{kind:'circle'});
 assert.throws(()=>validateShape({kind:'circle'},95,90));
 assert.equal(validateShape(undefined,140,90),undefined);
 assert.throws(()=>validateShape({kind:'quadrilateral',top:100,bottom:100,left:80,right:80,diagonal:Math.hypot(100,80)},110,80));
});
