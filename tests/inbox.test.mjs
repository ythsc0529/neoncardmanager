import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,Timestamp} from 'firebase/firestore';
import fs from 'node:fs';
import vm from 'node:vm';

test('獨立Emulator資料驗證收件匣三分類、結案結果、篩選與各分類游標',async()=>{
  const env=await initializeTestEnvironment({projectId:'demo-neoncard-inbox',firestore:{host:'127.0.0.1',port:8085,rules:fs.readFileSync(new URL('../firebase/reporting.rules',import.meta.url),'utf8')}});
  try{
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();await setDoc(doc(db,'reportAdmins','inbox-admin'),{enabled:true});
      const statuses=[...Array(25).fill('pending'),...Array(4).fill('investigating'),...Array(12).fill('upheld'),...Array(13).fill('dismissed')];
      for(const [index,status]of statuses.entries())await setDoc(doc(db,'reports','inbox-'+index),{caseId:'inbox-'+index,status,opponentId:'target',reason:index%2?'afk':'cheating',opponentType:'human',receivedAt:Timestamp.fromMillis(Date.now()-index*1000)});
    });
    const db=env.authenticatedContext('inbox-admin',{firebase:{sign_in_provider:'password'}}).firestore();
    const window={NEONCARD_ADMIN_CONFIG:{firebase:{},emulator:true}};
    // Normalize the VM's array realm at the SDK boundary, as real browser code
    // and the SDK normally share one realm (not two Node VM globals).
    const bridge=q=>({where:(field,operator,value)=>bridge(q.where(field,operator,Array.isArray(value)?Array.from(value):value)),orderBy:(...args)=>bridge(q.orderBy(...args)),startAfter:(...args)=>bridge(q.startAfter(...args)),limit:value=>bridge(q.limit(value)),get:options=>q.get(options)});
    const firebase={initializeApp(){},auth:()=>({useEmulator(){}}),firestore:()=>({collection:name=>bridge(db.collection(name)),useEmulator(){}})};
    vm.runInNewContext(fs.readFileSync(new URL('../store.js',import.meta.url),'utf8'),{window,firebase,location:{hostname:'127.0.0.1'},Date});
    window.AdminStore.init();const store=window.AdminStore;
    const first=await store.page({queue:'pending'}),second=await store.page({queue:'pending'},first.cursor);
    assert.equal(first.rows.length,20);assert.equal(second.rows.length,5);assert.ok([...first.rows,...second.rows].every(row=>row.status==='pending'));assert.equal(new Set([...first.rows,...second.rows].map(row=>row.id)).size,25);
    const investigating=await store.page({queue:'investigating'});assert.equal(investigating.rows.length,4);assert.ok(investigating.rows.every(row=>row.status==='investigating'));
    const closed=await store.page({queue:'closed'}),closedNext=await store.page({queue:'closed'},closed.cursor);assert.equal(closed.rows.length,20);assert.equal(closedNext.rows.length,5);assert.deepEqual([...new Set([...closed.rows,...closedNext.rows].map(row=>row.status))].sort(),['dismissed','upheld']);
    const upheld=await store.page({queue:'closed',status:'upheld'});assert.equal(upheld.rows.length,12);assert.ok(upheld.rows.every(row=>row.status==='upheld'));
    const filtered=await store.page({queue:'closed',reason:'afk',opponentType:'human'});assert.ok(filtered.rows.length>0&&filtered.rows.every(row=>row.reason==='afk'&&['upheld','dismissed'].includes(row.status)));
    const history=await store.page({opponentId:'target'});assert.equal(history.rows.length,20);
  }finally{await env.cleanup();}
});
