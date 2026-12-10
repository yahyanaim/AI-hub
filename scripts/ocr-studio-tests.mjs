import assert from 'node:assert/strict'
import { metadata, decodeCTC, logicalText, boxesFromMap, orderBoxes } from '../public/ocr-studio/core.mjs'
const enc=new TextEncoder()
const field=(n,bytes)=>[n*8+2,bytes.length,...bytes]
const pair=field(14,[...field(1,enc.encode('alphabet')),...field(2,enc.encode('["a","b"]'))])
assert.equal(metadata(Uint8Array.from(pair).buffer).alphabet,'["a","b"]')
const decoded=decodeCTC(Float32Array.from([-5,0,-5,-5,0,-5,0,-5,-5,-5,0,-5,-5,-5,0]),5,3,['a','b'])
assert.equal(decoded.visual,'aab')
assert.equal(logicalText('abc 123'),'abc 123')
assert.equal(logicalText('مالس'),'سلام')
assert.equal(logicalText('123 مالس'),'سلام 123')
const map=new Float32Array(20*20)
for(let y=5;y<10;y++)for(let x=3;x<15;x++)map[y*20+x]=.9
assert.equal(boxesFromMap(map,20,20,200,200).length,1)
assert.equal(boxesFromMap(new Float32Array(400),20,20,200,200).length,0)
assert.equal(orderBoxes([[5,5,30,10],[5,20,30,25],[5,35,30,40],[70,5,95,10],[70,20,95,25],[70,35,95,40]],100).columns,2)
console.log('OCR core synthetic checks passed (not model inference).')
