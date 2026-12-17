import {applyMeasurementImport,boxRecords,barcodeKey,boxNumber} from './box-catalog-model.js';
const origin='https://fototeca-medidas.frankhode.chatgpt.site',channel='hlp-medidas-v1';
export function measurementSignature(m){if(!m)return '';const shape=m.shape||{kind:'rectangle'};return JSON.stringify([m.height,m.width,m.boxNumber??null,m.boxTheme??null,m.hasGroups??null,m.group||'',m.rigid??null,Object.keys(shape).sort().map(k=>[k,shape[k]]),m.albumCount??null,m.strictOrder??null]);}
export function applySharedMeasurements(data,id,photos,{offered=[],conflictBarcodes=[],acceptRemote=false,actor=''}={}){
 const number=boxNumber(id),before=new Map(boxRecords(data,id).map(r=>[barcodeKey(r.barcode||r.identifier),r])),sent=new Map(offered.map(r=>[barcodeKey(r.barcode||r.identifier),r]));
 const conflicts=new Set(conflictBarcodes.map(barcodeKey)),held=new Set();
 const eligible=photos.filter(p=>String(p.boxNumber)===number&&!p.deletedAt).filter(p=>{
  const key=barcodeKey(p.barcode),local=before.get(key),offeredRecord=sent.get(key);
  if(local&&offeredRecord&&measurementSignature(local.boxWork?.measurement)!==measurementSignature(offeredRecord.boxWork?.measurement)){held.add(key);return false;}
  if(conflicts.has(key)&&!acceptRemote){held.add(key);return false;}return true;
 });
 const rows=eligible.map(p=>({barcode:p.barcode,boxNumber:p.boxNumber,boxTheme:p.boxTheme,group:p.group||'',hasGroups:p.hasGroups,height:p.height,width:p.width,rigid:p.rigid,shape:p.shape||{kind:'rectangle'},...(p.strictOrder==null?{}:{strictOrder:p.strictOrder}),...(p.albumCount==null?{}:{albumCount:p.albumCount})}));
 const {data:next}=applyMeasurementImport(data,id,rows,actor),now=new Date().toISOString();
 for(const photo of eligible){const key=barcodeKey(photo.barcode),record=boxRecords(next,id).find(r=>barcodeKey(r.barcode||r.identifier)===key),previous=before.get(key)?.boxWork?.measurement;
  const work=record.boxWork;if(previous&&measurementSignature(previous)!==measurementSignature(work.measurement)){work.measurementHistory||=[];work.measurementHistory.push({savedAt:now,measurement:structuredClone(previous),source:before.get(key).boxWork.measurementSource||'HLP'});}
  work.measurementRemoteId=photo.id;work.measurementRemoteUpdatedAt=photo.updatedAt;work.measurementSource='Medidas';work.measurementSyncState='synced';work.measurementSyncedAt=now;work.group=photo.group||'';work.rigid=photo.rigid;record.updatedAt=now;
 }
 for(const key of held){const record=boxRecords(next,id).find(r=>barcodeKey(r.barcode||r.identifier)===key);if(record)record.boxWork.measurementSyncState='conflict';}
 return {data:next,synced:eligible.length,conflicts:held.size};
}
export function openMeasurementSync({getData,getBoxId,ensureSaved,onResult,onStatus}){
 const nonce=crypto.randomUUID(),popup=window.open(`${origin}/hlp-sync?origin=${encodeURIComponent(location.origin)}&nonce=${nonce}`,'hlp-medidas-'+nonce,'width=1050,height=800');
 if(!popup){onStatus('El navegador bloqueó la ventana. Permití abrir Medidas desde HLP.',true);return ()=>{};}
 let offered=[],requestId='',selectedBox='',active=true;
 const listener=async event=>{
  if(!active||event.origin!==origin||event.source!==popup||event.data?.channel!==channel||event.data.nonce!==nonce)return;
  try{
   if(event.data.type==='ready'){
    if(!(await ensureSaved())){onStatus('Guardá los cambios de HLP antes de unificar.',true);return;}
    selectedBox=getBoxId();const data=getData();offered=structuredClone(boxRecords(data,selectedBox).filter(r=>r.boxWork?.measurement));requestId=crypto.randomUUID();
    popup.postMessage({channel,nonce,type:'offer',requestId,label:`Caja ${boxNumber(selectedBox)} · ${data.boxes[selectedBox].title}`,data:{format:'hlp-box-catalog',version:1,boxId:selectedBox,box:data.boxes[selectedBox],records:offered}},origin);
    onStatus('Revisá la comparación en la ventana de Medidas.');
   }else if(event.data.type==='result'&&event.data.requestId===requestId){
    if(getBoxId()!==selectedBox)throw new Error('Cambiaste de caja durante el cotejo. Volvé a unificar la caja original.');
    if(!(await ensureSaved()))throw new Error('Quedan cambios sin guardar en HLP. Volvé a comparar.');
    await onResult(event.data,{offered,boxId:selectedBox});
   }
  }catch(error){onStatus(error.message,true);}
 };
 window.addEventListener('message',listener);return ()=>{active=false;window.removeEventListener('message',listener);};
}
