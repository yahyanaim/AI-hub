// Experimental browser adapter for Ketab OCR (https://github.com/iw4p/ketab-ocr, Apache-2.0).
// Model contract: v9 line reader, visual-order CTC output, class zero is blank.
// This is an independent, deliberately limited implementation, not full Python parity.
export function metadata(buffer) {
  const bytes=new Uint8Array(buffer), decoder=new TextDecoder()
  let p=0
  function varint(end) {
    let n=0, scale=1
    for(let i=0;i<10;i++){
      if(p>=end)throw Error('Truncated ONNX metadata')
      const b=bytes[p++];n+=(b&127)*scale
      if(!(b&128))return n
      scale*=128
    }
    throw Error('Invalid ONNX metadata')
  }
  function fields(end, callback){
    while(p<end){
      const tag=varint(end),field=Math.floor(tag/8),wire=tag%8
      if(wire===2){const len=varint(end),start=p,stop=p+len;if(stop>end)throw Error('Invalid ONNX length');callback(field,start,stop);p=stop}
      else if(wire===0)varint(end)
      else if(wire===1)p+=8
      else if(wire===5)p+=4
      else throw Error('Unsupported ONNX field')
      if(p>end)throw Error('Truncated ONNX field')
    }
  }
  const out={}
  fields(bytes.length,(field,start,end)=>{
    if(field!==14)return
    let key='',value='';p=start
    fields(end,(f,s,e)=>{if(f===1)key=decoder.decode(bytes.subarray(s,e));if(f===2)value=decoder.decode(bytes.subarray(s,e))})
    if(key==='alphabet'||key==='line_height'||key==='version')out[key]=value
  })
  return out
}
export function decodeCTC(data,steps,classes,alphabet){
  if(classes!==alphabet.length+1||steps*classes>data.length)throw Error('Reader output does not match alphabet')
  let previous=0, chars=[], conf=[]
  for(let i=0;i<steps;i++){
    let best=0
    for(let j=1;j<classes;j++)if(data[i*classes+j]>data[i*classes+best])best=j
    const p=Math.min(1,Math.max(0,Math.exp(data[i*classes+best])))
    if(best && best!==previous){chars.push(alphabet[best-1]);conf.push(p)}
    else if(best)conf[conf.length-1]=Math.max(conf[conf.length-1],p)
    previous=best
  }
  return {visual:chars.join('').trim(),confidence:conf.length?conf.reduce((a,b)=>a+b,0)/conf.length:0}
}
// Approximate reverse-bidi for predominantly Arabic-script lines, preserving
// numeric and Latin islands. Mixed scripts, marks and brackets require validation.
export function logicalText(visual){
  if(!/\p{Script=Arabic}/u.test(visual))return visual
  const mirror={'(':')',')':'(','[':']',']':'[','{':'}','}':'{','<':'>','>':'<','«':'»','»':'«'}
  const parts=visual.match(/[\p{Script=Latin}\p{N}]+(?:[.,:/ -][\p{Script=Latin}\p{N}]+)*|[^]/gu)||[]
  return parts.reverse().map(x=>mirror[x]||x).join('')
}
// Lightweight axis-aligned connected-component approximation of DBNet postprocessing.
// Unlike upstream OpenCV polygon expansion, this does not claim rotated-box parity.
export function boxesFromMap(prob,w,h,pageW,pageH){
  if(w*h!==prob.length||w*h>2_000_000)throw Error('Unexpected detector dimensions')
  const visited=new Uint8Array(w*h),queue=new Int32Array(w*h),boxes=[]
  for(let k=0;k<prob.length;k++){
    if(visited[k]||prob[k]<=.3)continue
    let start=0,end=1;queue[0]=k;visited[k]=1
    let x0=w,x1=0,y0=h,y1=0,sum=0
    while(start<end){
      const i=queue[start++],x=i%w,y=Math.floor(i/w)
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);sum+=prob[i]
      for(const j of [x?i-1:-1,x+1<w?i+1:-1,y?i-w:-1,y+1<h?i+w:-1]){
        if(j>=0&&!visited[j]&&prob[j]>.3){visited[j]=1;queue[end++]=j}
      }
    }
    const bw=x1-x0+1,bh=y1-y0+1
    if(Math.min(bw,bh)<3||sum/end<.6)continue
    const pad=Math.max(2,Math.round(1.5*bw*bh/(2*(bw+bh))))
    boxes.push([Math.max(0,Math.floor((x0-pad)*pageW/w)),Math.max(0,Math.floor((y0-pad)*pageH/h)),Math.min(pageW,Math.ceil((x1+1+pad)*pageW/w)),Math.min(pageH,Math.ceil((y1+1+pad)*pageH/h))])
    if(boxes.length>=500)break
  }
  return boxes
}
export function orderBoxes(boxes,width){
  // Only split into two columns when a substantial central gutter exists.
  const mid=width/2, gap=width*.025
  const left=boxes.filter(b=>b[2]<mid-gap),right=boxes.filter(b=>b[0]>mid+gap)
  const spanning=boxes.filter(b=>!left.includes(b)&&!right.includes(b))
  const sort=arr=>arr.sort((a,b)=>a[1]-b[1]||b[0]-a[0])
  if(left.length>=3&&right.length>=3&&spanning.length===0)return {boxes:[...sort(right),...sort(left)],columns:2}
  return {boxes:sort([...boxes]),columns:1}
}
