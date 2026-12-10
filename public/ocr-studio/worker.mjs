import { metadata, decodeCTC, logicalText, boxesFromMap, orderBoxes } from './core.mjs'
const root='/kits-assets/ocr/'
let sessions
async function model(name){
  const response=await fetch(root+name,{credentials:'same-origin',cache:'force-cache'})
  if(!response.ok)throw Error('OCR model assets are not installed on this preview.')
  const bytes=await response.arrayBuffer()
  if(bytes.byteLength>80*1024*1024||bytes.byteLength<1000)throw Error('Unexpected model asset size.')
  return bytes
}
async function init(){
  // Only same-origin, build-provisioned runtime. Never execute a third-party CDN script.
  const ort=await import(root+'ort.min.mjs')
  ort.env.wasm.wasmPaths=root
  ort.env.wasm.numThreads=1
  const readerBytes=await model('v9.onnx'), detectorBytes=await model('lines.onnx')
  const meta=metadata(readerBytes)
  const alphabet=JSON.parse(meta.alphabet||'null'),height=Number(meta.line_height||48)
  if(!Array.isArray(alphabet)||!alphabet.every(c=>typeof c==='string')||height<16||height>128)throw Error('Unsupported Ketab reader metadata.')
  const options={executionProviders:['wasm']}
  const reader=await ort.InferenceSession.create(readerBytes,options)
  const detector=await ort.InferenceSession.create(detectorBytes,options)
  return {ort,reader,detector,alphabet,height}
}
function getPixels(source,x,y,w,h,dw,dh){
  const c=new OffscreenCanvas(dw,dh),ctx=c.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error('OffscreenCanvas is unavailable.')
  ctx.fillStyle='white';ctx.fillRect(0,0,dw,dh)
  ctx.drawImage(source,x,y,w,h,0,0,dw,dh)
  return ctx.getImageData(0,0,dw,dh).data
}
function gray(pixels,i){return (.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2])/255}
async function detect(bitmap,s){
  const ratio=Math.min(1,960/Math.max(bitmap.width,bitmap.height))
  const w=Math.max(32,Math.round(bitmap.width*ratio/32)*32),h=Math.max(32,Math.round(bitmap.height*ratio/32)*32)
  const pixels=getPixels(bitmap,0,0,bitmap.width,bitmap.height,w,h),data=new Float32Array(w*h*3)
  const mean=[.485,.456,.406],std=[.229,.224,.225]
  for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)data[c*w*h+i]=(gray(pixels,i*4)-mean[c])/std[c]
  const output=await s.detector.run({[s.detector.inputNames[0]]:new s.ort.Tensor('float32',data,[1,3,h,w])})
  const tensor=output[s.detector.outputNames[0]],dims=tensor.dims
  if(dims.length!==4||dims[0]!==1||dims[1]!==1)throw Error('Unexpected line detector output.')
  return orderBoxes(boxesFromMap(tensor.data,dims[3],dims[2],bitmap.width,bitmap.height),bitmap.width)
}
async function read(bitmap,box,s){
  const [x0,y0,x1,y1]=box,w=x1-x0,h=y1-y0
  const width=Math.max(8,Math.min(1600,Math.round(w*s.height/h)))
  const padded=Math.ceil((width+16)/4)*4
  const p=getPixels(bitmap,x0,y0,w,h,width,s.height),data=new Float32Array(s.height*padded)
  for(let y=0;y<s.height;y++)for(let x=0;x<width;x++)data[y*padded+x]=1-gray(p,(y*width+x)*4)
  const out=await s.reader.run({image:new s.ort.Tensor('float32',data,[1,1,s.height,padded]),widths:new s.ort.Tensor('int64',BigInt64Array.of(BigInt(width)),[1])})
  const values=Object.values(out),scores=values.find(v=>v.dims.length===3),lengths=values.find(v=>v.dims.length===1)
  if(!scores||!lengths||scores.dims[0]!==1)throw Error('Unexpected Ketab reader output.')
  const steps=Math.min(scores.dims[1],Number(lengths.data[0]))
  const decoded=decodeCTC(scores.data,steps,scores.dims[2],s.alphabet)
  return {...decoded,text:logicalText(decoded.visual),box}
}
self.onmessage=async event=>{
  const {id,bitmap}=event.data
  const start=performance.now()
  const status=message=>self.postMessage({id,status:message})
  try{
    status('Loading local models…')
    sessions??=init().catch(e=>{sessions=null;throw e})
    const s=await sessions
    status('Detecting text lines…')
    const detected=await detect(bitmap,s),lines=[]
    if(!detected.boxes.length)throw Error('No text lines detected on this page.')
    for(let i=0;i<detected.boxes.length;i++){
      status('Recognizing line '+(i+1)+' / '+detected.boxes.length)
      const line=await read(bitmap,detected.boxes[i],s)
      if(line.text)lines.push({...line,id:lines.length})
    }
    self.postMessage({id,result:{lines,width:bitmap.width,height:bitmap.height,columns:detected.columns,elapsed:performance.now()-start}})
  }catch(e){self.postMessage({id,error:e instanceof Error?e.message:'OCR processing failed.'})}
  finally{bitmap.close()}
}
