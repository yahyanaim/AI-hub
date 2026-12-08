'use client'
import {useCallback,useEffect,useRef} from 'react'
import type {FileToolRequest} from '@/lib/kits/file-tools/protocol'
export function useFileToolsWorker(){
  const worker=useRef<Worker|null>(null),sequence=useRef(0),pending=useRef(new Map<number,{resolve:(value:unknown)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>())
  useEffect(()=>{const requests=pending.current;return()=>{worker.current?.terminate();worker.current=null;for(const request of requests.values()){clearTimeout(request.timer);request.reject(new Error('Workspace closed.'))}requests.clear()}},[])
  return useCallback(async<T,>(request:FileToolRequest):Promise<T>=>{
    if(!worker.current){
      const instance=new Worker(new URL('../../../lib/kits/file-tools/worker.ts',import.meta.url),{type:'module'})
      const rejectAll=(message:string)=>{instance.terminate();if(worker.current===instance)worker.current=null;for(const entry of pending.current.values()){clearTimeout(entry.timer);entry.reject(new Error(message))}pending.current.clear()}
      instance.onmessage=({data})=>{const entry=pending.current.get(data.id);if(!entry)return;clearTimeout(entry.timer);pending.current.delete(data.id);data.error?entry.reject(new Error(data.error)):entry.resolve(data.result)}
      instance.onerror=()=>rejectAll('The file worker stopped. Reopen the file and try again.')
      instance.onmessageerror=()=>rejectAll('Could not read the file-worker response.')
      worker.current=instance
    }
    const id=++sequence.current,instance=worker.current
    return new Promise<T>((resolve,reject)=>{
      const timer=setTimeout(()=>{instance.terminate();if(worker.current===instance)worker.current=null;for(const entry of pending.current.values()){clearTimeout(entry.timer);entry.reject(new Error('The operation reached the 45-second limit.'))}pending.current.clear()},45000)
      pending.current.set(id,{resolve:value=>resolve(value as T),reject,timer})
      try{instance.postMessage({id,request})}catch(error){clearTimeout(timer);pending.current.delete(id);reject(error instanceof Error?error:new Error('Could not start the file operation.'))}
    })
  },[])
}
