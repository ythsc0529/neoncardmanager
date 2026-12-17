import {before,after,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,getDocs,updateDoc,deleteDoc,collection,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
const require=createRequire(import.meta.url),game=require('firebase-game/compat/app').default,admin=require('firebase/compat/app').default;
require('firebase-game/compat/auth');require('firebase-game/compat/firestore');require('firebase/compat/auth');require('firebase/compat/firestore');
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const config={apiKey:'demo-key',projectId:'demo-neoncard-manager-appeals',authDomain:'demo-neoncard-manager-appeals.firebaseapp.com'};
const normalize=v=>Array.isArray(v)?Array.from(v,normalize):v?.constructor?.name==='Object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,normalize(x)])):v;
const bridge=db=>({useEmulator(){},collection:db.collection.bind(db),runTransaction:callback=>db.runTransaction(tx=>callback({get:r=>tx.get(r),set:(r,d)=>tx.set(r,normalize(d)),update:(r,d)=>tx.update(r,normalize(d))}))});
let env;
const dbFor=(uid='banned',provider='google.com')=>uid?env.authenticatedContext(uid,{firebase:{sign_in_provider:provider}}).firestore():env.unauthenticatedContext().firestore();
const seed=(path,value)=>env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),path),value));
const notice=(kind='temporary',version=1)=>({kind,reason:'原處分原因',issuedAt:Timestamp.now(),durationSeconds:kind==='temporary'?86400:0,version});
async function restrict(uid='banned',n=notice()) {await seed('accountNotices/'+uid,n);await seed('accountRestrictions/'+uid,{...n,uid,caseId:'private-case',caseRevision:1,handledBy:'reviewer'});return n;}
function appeal(uid,n,extra={}) {const id=uid+'_'+n.version;return {appealId:id,uid,restrictionVersion:n.version,restriction:n,reason:'請重新審查。\n我沒有使用外部程式。',submittedAt:serverTimestamp(),status:'pending',revision:0,...extra};}
async function submit(db,uid,n,extra={},omit=false){const a=appeal(uid,n,extra),batch=writeBatch(db);batch.set(doc(db,'appeals',a.appealId),a);if(!omit)batch.set(doc(db,'appealReceipts',a.appealId),{appealId:a.appealId,uid,restrictionVersion:n.version,submittedAt:serverTimestamp()});return batch.commit();}
before(async()=>{env=await initializeTestEnvironment({projectId:config.projectId,firestore:{host:'127.0.0.1',port:8085,rules:read('firebase/reporting.rules')}});});
beforeEach(async()=>{await env.clearFirestore();await seed('reportAdmins/reviewer',{enabled:true,displayName:'測試審查員'});});
after(async()=>env?.cleanup());

test('暫時與永久停權仍能申訴；收據最小化、私有案件及其他人收據不能讀取',async()=>{
 for(const kind of ['temporary','permanent']){const uid='banned-'+kind,n=await restrict(uid,notice(kind));await assertSucceeds(submit(dbFor(uid),uid,n));const r=(await getDoc(doc(dbFor(uid),'appealReceipts',uid+'_1'))).data();assert.deepEqual(Object.keys(r).sort(),['appealId','restrictionVersion','submittedAt','uid']);await assertFails(getDoc(doc(dbFor(uid),'appeals',uid+'_1')));await assertFails(getDoc(doc(dbFor('stranger'),'appealReceipts',uid+'_1')));}
 await assertFails(getDocs(collection(dbFor(),'appeals')));await assertFails(getDocs(collection(dbFor(),'appealReceipts')));
});
test('空白、超長、未登入、偽造UID／時間／處分版本／管理員欄位及缺收據拒絕',async()=>{
 const n=await restrict(),db=dbFor();
 for(const extra of [{reason:''},{reason:' \n\t '},{reason:'x'.repeat(1001)},{uid:'someone'},{submittedAt:Timestamp.fromMillis(1)},{restrictionVersion:2},{restriction:{...n,kind:'permanent'}},{internalNote:'fake'},{handledBy:'reviewer'},{status:'closed'},{revision:1}])await assertFails(submit(db,'banned',n,extra));
 await assertFails(submit(dbFor(null),'banned',n));await assertFails(submit(db,'banned',n,{},true));
 await assertFails(setDoc(doc(db,'appealReceipts','banned_1'),{appealId:'banned_1',uid:'banned',restrictionVersion:1,submittedAt:serverTimestamp()}));
});
test('未停權、已解除、已到期及舊版本不得繞過；一個新處分版本可再申訴',async()=>{
 await assertFails(submit(dbFor(),'banned',notice()));
 for(const n of [notice('cleared'),{...notice(),issuedAt:Timestamp.fromMillis(Date.now()-172800000)}]){await restrict('banned',n);await assertFails(submit(dbFor(),'banned',n));}
 const old=await restrict();await restrict('banned',notice('permanent',2));await assertFails(submit(dbFor(),'banned',old));
 await assertSucceeds(submit(dbFor(),'banned',(await getDoc(doc(dbFor(),'accountNotices','banned'))).data()));
});
test('連點只建立一件，玩家無法更新刪除或重設收據來繞過',async()=>{
 const n=await restrict(),db=dbFor();const results=await Promise.allSettled([submit(db,'banned',n),submit(db,'banned',n)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 await assertFails(updateDoc(doc(db,'appeals','banned_1'),{reason:'覆寫'}));await assertFails(deleteDoc(doc(db,'appeals','banned_1')));await assertFails(deleteDoc(doc(db,'appealReceipts','banned_1')));
 await restrict('banned',notice('permanent',2));await assertSucceeds(submit(db,'banned',(await getDoc(doc(db,'accountNotices','banned'))).data()));
});
test('非管理者與Google管理者不可讀寫；處理必須原子寫入不可覆寫操作紀錄',async()=>{
 const n=await restrict();await submit(dbFor(),'banned',n);const db=dbFor('reviewer','password'),ref=doc(db,'appeals','banned_1');
 await assertSucceeds(getDoc(ref));await assertFails(getDoc(doc(dbFor('reviewer'),'appeals','banned_1')));
 const update={status:'investigating',response:'',internalNote:'內部調查',revision:1,handledBy:'reviewer',handledByName:'測試審查員',handledAt:serverTimestamp()};
 await assertFails(updateDoc(ref,update));
 const event={appealId:'banned_1',revision:1,actorUid:'reviewer',actorName:'測試審查員',at:serverTimestamp(),beforeStatus:'pending',afterStatus:'investigating',response:'',internalNote:'內部調查'};
 for(const [changes,e]of [[{...update,reason:'改原文'},event],[{...update,handledByName:'冒名'},{...event,actorName:'冒名'}],[{...update,status:'closed',response:' \n '},{...event,afterStatus:'closed',response:' \n '}]]){const b=writeBatch(db);b.update(ref,changes);b.set(doc(db,'appeals','banned_1','events','1'),e);await assertFails(b.commit());}
 const batch=writeBatch(db);batch.update(ref,update);batch.set(doc(db,'appeals','banned_1','events','1'),event);await assertSucceeds(batch.commit());
 for(const actor of [db,dbFor()]){await assertFails(updateDoc(doc(actor,'appeals','banned_1','events','1'),{internalNote:'rewrite'}));await assertFails(deleteDoc(doc(actor,'appeals','banned_1','events','1')));}
 assert.equal((await getDoc(doc(db,'accountRestrictions','banned'))).data().kind,'temporary');
});
