'use client'
import {useEffect,useRef,useState} from 'react'
import type {Kit} from '@/lib/kits/types'
import styles from './document-items.module.css'
type Row=string[]
function shape(slug:string){return slug==='expense-report'?['Date','Category','Description','Amount']:slug==='invoice-hours'?['Date','Service','Hours','Hourly rate']:slug==='purchase-order'?['SKU','Description','Quantity','Unit price']:['Description','Quantity','Unit price']}
function blank(slug:string):Row{return slug==='expense-report'?[new Date().toISOString().slice(0,10),'General','','0']:slug==='invoice-hours'?[new Date().toISOString().slice(0,10),'','1','50']:slug==='purchase-order'?['','','1','0']:['','1','0']}
function parse(slug:string,value:string):Row[]{
  const rows=value.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
    const cells=line.split('|').map(cell=>cell.trim()),empty=blank(slug)
    if(cells.length===3&&empty.length===4){if(slug==='expense-report')return[empty[0]!,'General',cells[0]!,String(Number(cells[1])*Number(cells[2]))];if(slug==='invoice-hours')return[empty[0]!,cells[0]!,cells[1]!,cells[2]!];return['',...cells]}
    return empty.map((fallback,index)=>cells[index]??fallback)
  });return rows.length?rows:[blank(slug)]
}
export function DocumentItemsEditor({kit,value,onChange,disabled=false}:{kit:Pick<Kit,'slug'>;value:string;onChange:(value:string)=>void;disabled?:boolean}){
  const [rows,setRows]=useState(()=>parse(kit.slug,value)),emitted=useRef(value)
  const labels=shape(kit.slug),description=labels.indexOf('Description')>=0?labels.indexOf('Description'):labels.indexOf('Service')
  useEffect(()=>{if(value!==emitted.current){emitted.current=value;setRows(parse(kit.slug,value))}},[value,kit.slug])
  const commit=(next:Row[])=>{setRows(next);const text=next.filter(row=>row[description]?.trim()).map(row=>row.map(cell=>cell.replace(/[|\r\n]/g,' ')).join(' | ')).join('\n');emitted.current=text;onChange(text)}
  const total=rows.reduce((sum,row)=>sum+(kit.slug==='expense-report'?Number(row[3])||0:kit.slug==='invoice-hours'||kit.slug==='purchase-order'?(Number(row[2])||0)*(Number(row[3])||0):(Number(row[1])||0)*(Number(row[2])||0)),0)
  return <div className={styles.editor}><div className={styles.heading}><h2>Line items</h2><span>{rows.length} rows</span></div><div className={styles.scroll}><table><thead><tr>{labels.map(label=><th key={label}>{label}</th>)}<th><span className="sr-only">Remove</span></th></tr></thead><tbody>{rows.map((row,index)=><tr key={index}>{labels.map((label,column)=><td key={column}><input aria-label={`${label}, row ${index+1}`} type={label==='Date'?'date':['Amount','Hours','Hourly rate','Quantity','Unit price'].includes(label)?'number':'text'} min={['Amount','Hours','Hourly rate','Quantity','Unit price'].includes(label)?0:undefined} step="0.01" value={row[column]??''} disabled={disabled} onChange={event=>commit(rows.map((item,n)=>n===index?item.map((value,c)=>c===column?event.target.value:value):item))}/></td>)}<td><button type="button" disabled={disabled} aria-label={`Remove row ${index+1}`} onClick={()=>commit(rows.length>1?rows.filter((_,n)=>n!==index):[blank(kit.slug)])}>×</button></td></tr>)}</tbody></table></div><div className={styles.footer}><button type="button" className="liquid-glass-control" disabled={disabled||rows.length>=2000} onClick={()=>commit([...rows,blank(kit.slug)])}>+ Add item</button><strong>Subtotal: {total.toFixed(2)}</strong></div></div>
}
