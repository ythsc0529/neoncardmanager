import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, deleteDoc, updateDoc, collection, query, where, orderBy, startAfter, limit, getCountFromServer, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore';
let env;
const uid = 'player-a', adminUid = 'test-admin';
const mid = n => 'm_' + n.toString(16).padStart(32,'0');
const id = (user=uid,n=1) => user+'_'+mid(n);
const dbFor = user => user ? env.authenticatedContext(user,user===adminUid?{firebase:{sign_in_provider:'password'}}:{}).firestore() : env.unauthenticatedContext().firestore();
function data(user=uid,n=1,extra={}) {
  return { caseId:id(user,n),matchId:mid(n),reporterUid:user,reporterName:'墨線玩家',opponentId:'human-b',opponentName:'對手快照',mode:'ranked',reason:'cheating',description:'本場異常',startedAtMs:Date.now()-60000,endedAtMs:Date.now(),receivedAt:serverTimestamp(),gameVersion:'2.8.28',platform:'web',opponentType:'human',classificationBasis:'existing_account',participation:'client_claim_only',source:'client_snapshot',status:'pending',revision:0,...extra };
}
async function submit(user=uid,n=1,extra={},options={}) {
  const db=dbFor(user), report=data(user,n,extra), batch=writeBatch(db);
  batch.set(doc(db,'reports',id(user,n)),report);
  if(!options.noReceipt) batch.set(doc(db,'reportReceipts',id(user,n)),{caseId:id(user,n),reporterUid:user,receivedAt:serverTimestamp()});
  if(!options.noLimit) batch.set(doc(db,'reportLimits',user),{lastAt:serverTimestamp(),lastCaseId:id(user,n),windowStart:options.windowStart||serverTimestamp(),count:options.count||1});
  return batch.commit();
}
async function seed(path,value) { await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),path),value)); }
async function ageLimit(user,count=1,windowHours=1) { await seed('reportLimits/'+user,{lastAt:Timestamp.fromMillis(Date.now()-61000),lastCaseId:id(user,1),windowStart:Timestamp.fromMillis(Date.now()-windowHours*3600000),count}); }
async function process(db,caseId,changes={},omitEvent=false) {
  const ref=doc(db,'reports',caseId), old=(await getDoc(ref)).data();
  const next={status:'investigating',internalNote:'內部備註 <script>literal</script>',resolution:'',closeReason:'',...changes,handledBy:adminUid,handledAt:serverTimestamp(),revision:old.revision+1};
  const batch=writeBatch(db);batch.update(ref,next);
  if(!omitEvent) batch.set(doc(db,'reports',caseId,'events',String(next.revision)),{caseId,revision:next.revision,actorUid:adminUid,at:serverTimestamp(),beforeStatus:old.status,afterStatus:next.status,note:next.internalNote,resolution:next.resolution,closeReason:next.closeReason});
  return batch.commit();
}
async function discipline(caseId,kind='temporary',seconds=3600,options={}) {
  const db=dbFor(adminUid),ref=doc(db,'reports',caseId),old=(await getDoc(ref)).data(),target=old.opponentId;
  const previous=(await getDoc(doc(db,'accountRestrictions',target))).data();
  const changesRestriction=kind!=='clear'||Boolean(previous&&previous.caseId===caseId&&previous.kind!=='cleared');
  const reason='人工審查：違反公平對戰規則',revision=old.revision+1,at=serverTimestamp(),batch=writeBatch(db);
  const changes={status:kind==='clear'?'dismissed':'upheld',internalNote:'只有管理員能看到',resolution:reason,closeReason:reason,handledBy:adminUid,handledAt:at,revision};
  batch.update(ref,changes);
  batch.set(doc(db,'reports',caseId,'events',String(revision)),{caseId,revision,actorUid:adminUid,at,beforeStatus:old.status,afterStatus:changes.status,note:changes.internalNote,resolution:reason,closeReason:reason,moderation:{kind,reason,durationSeconds:seconds,changesRestriction}});
  if(changesRestriction){
    const notice={kind:kind==='clear'?'cleared':kind,reason,durationSeconds:seconds,issuedAt:options.forgedTime?Timestamp.fromMillis(1):at,version:(previous?.version||0)+1};
    batch.set(doc(db,'accountRestrictions',target),{...notice,uid:target,caseId,caseRevision:revision,handledBy:adminUid});
    if(!options.noNotice)batch.set(doc(db,'accountNotices',target),{...notice,...(options.wrongNotice?{reason:'不同原因'}:{})});
  }
  return batch.commit();
}
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-neoncard-rules',firestore:{host:'127.0.0.1',port:8085,rules:fs.readFileSync(new URL('../firebase/reporting.rules',import.meta.url),'utf8')}});});
beforeEach(async()=>{await env.clearFirestore();await seed('users/human-b',{uid:'human-b',displayName:'對手'});await seed('reportAdmins/'+adminUid,{enabled:true});for(const entry of JSON.parse(fs.readFileSync(new URL('../firebase/reporting-npc-registry.json',import.meta.url)))) await seed('reportNpcRegistry/'+entry.id,entry);});
after(async()=>env?.cleanup());
test('真人排位、休閒、好友案件、獨立收據與不可讀案件',async()=>{
  for(const [n,mode] of ['ranked','casual','friend'].entries()) await assertSucceeds(submit('player-'+n,n+1,{mode}));
  await assertSucceeds(getDoc(doc(dbFor('player-0'),'reportReceipts',id('player-0',1))));
  await assertFails(getDoc(doc(dbFor('player-0'),'reports',id('player-0',1))));
  await assertFails(getDocs(collection(dbFor(uid),'reports')));
  await assertFails(getDoc(doc(dbFor(uid),'reportReceipts',id('player-0',1))));
  await assertFails(getDocs(collection(dbFor(uid),'reportReceipts')));
});
test('全部50個NPC以排位及休閒相同流程真正收件；參戰聲明仍未驗證',async()=>{
  const entries=JSON.parse(fs.readFileSync(new URL('../firebase/reporting-npc-registry.json',import.meta.url)));
  for(const [index,entry] of entries.entries()) for(const mode of ['ranked','casual']) {
    const user='npc-reporter-'+index+'-'+mode;
    await assertSucceeds(submit(user,1,{opponentId:entry.id,mode,opponentType:'npc',classificationBasis:'protected_npc_registry_v1'}));
    const saved=(await getDoc(doc(dbFor(adminUid),'reports',id(user)))).data();
    assert.equal(saved.opponentType,'npc');assert.equal(saved.participation,'client_claim_only');
  }
});
test('無法確認不推定真人，假NPC、假真人及錯誤分類被拒絕',async()=>{
  await assertSucceeds(submit(uid,1,{opponentId:'unknown',opponentType:'unknown',classificationBasis:'no_registry_or_account'}));
  for(const extra of [{opponentId:'NPC_阿哲'},{opponentId:'invented',opponentType:'npc',classificationBasis:'protected_npc_registry_v1'},{opponentId:'invented'},{participation:'server_verified'},{isBot:true}]) await assertFails(submit('forger',2,extra));
});
test('未登入、冒用UID、管理員欄位、時間、欄位型別與超長內容會拒絕',async()=>{
  const anonymous=dbFor(null);await assertFails(setDoc(doc(anonymous,'reports',id()),data()));
  const invalid=[{reporterUid:'someone-else'},{internalNote:'fake'},{handledBy:adminUid},{resolution:'ban'},{receivedAt:Timestamp.fromMillis(1)},{description:'x'.repeat(501)},{opponentName:'x'.repeat(81)},{reason:'ban'},{status:'upheld'},{revision:1},{startedAtMs:'yesterday'},{endedAtMs:Date.now()+3600000},{mode:'pve'},{matchId:'ROOM'},{opponentId:'bad/path'}];
  for(const extra of invalid) await assertFails(submit(uid,1,extra));
});
test('三份寫入必須原子一致，不能省略收據或限流紀錄',async()=>{
  await assertFails(submit(uid,1,{}, {noLimit:true}));await assertFails(submit(uid,1,{}, {noReceipt:true}));
  await assertFails(setDoc(doc(dbFor(uid),'reportReceipts',id()),{caseId:id(),reporterUid:uid,receivedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(dbFor(uid),'reportLimits',uid),{lastAt:serverTimestamp(),lastCaseId:id(),windowStart:serverTimestamp(),count:1}));
});
test('連點及重送只能建立一件；已提交案件玩家不能改刪',async()=>{
  const result=await Promise.allSettled([submit(),submit()]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  await assertFails(submit());
  await assertFails(updateDoc(doc(dbFor(uid),'reports',id()),{description:'改寫'}));
  await assertFails(deleteDoc(doc(dbFor(uid),'reports',id())));
  await assertFails(deleteDoc(doc(dbFor(uid),'reportReceipts',id())));
});
test('雲端60秒限制、24小時10件上限、限制不能重設刪除',async()=>{
  await submit();await assertFails(submit(uid,2));
  await assertFails(deleteDoc(doc(dbFor(uid),'reportLimits',uid)));
  await ageLimit(uid,9);const old=(await getDoc(doc(dbFor(uid),'reportLimits',uid))).data();
  await assertSucceeds(submit(uid,2,{}, {count:10,windowStart:old.windowStart}));
  await ageLimit(uid,10);const full=(await getDoc(doc(dbFor(uid),'reportLimits',uid))).data();
  await assertFails(submit(uid,3,{}, {count:11,windowStart:full.windowStart}));
  await assertFails(submit(uid,3,{}, {count:1}));
  await ageLimit(uid,10,25);await assertSucceeds(submit(uid,3));
});
test('非管理員、users.admin偽造、NPC名單及管理員名單寫入皆被拒絕',async()=>{
  const player=dbFor(uid);await assertSucceeds(setDoc(doc(player,'users',uid),{uid,admin:true}));await submit();
  await assertFails(getDocs(collection(player,'reports')));await assertFails(updateDoc(doc(player,'reports',id()),{status:'upheld'}));
  await assertFails(setDoc(doc(player,'reportAdmins',uid),{enabled:true}));await assertFails(setDoc(doc(dbFor(adminUid),'reportAdmins',uid),{enabled:true}));
  await assertFails(getDoc(doc(player,'reportNpcRegistry','NPC_阿哲')));await assertFails(setDoc(doc(player,'reportNpcRegistry','fake'),{}));
  await assertFails(setDoc(doc(player,'reports',id(),'events','1'),{}));
});
test('管理員狀態與操作紀錄同步、結案必填、歷史不可覆寫或刪除',async()=>{
  await submit();const db=dbFor(adminUid);
  await assertFails(process(db,id(),{},true));await assertSucceeds(process(db,id()));
  await assertFails(process(db,id(),{status:'upheld'}));
  await assertSucceeds(process(db,id(),{status:'dismissed',resolution:'查無足夠證據',closeReason:'人工審查完成'}));
  const events=await getDocs(collection(db,'reports',id(),'events'));assert.equal(events.size,2);
  await assertFails(updateDoc(doc(db,'reports',id(),'events','1'),{note:'覆寫'}));await assertFails(deleteDoc(doc(db,'reports',id(),'events','1')));
  await assertFails(deleteDoc(doc(db,'reports',id())));
  await assertFails(updateDoc(doc(db,'reports',id()),{opponentType:'npc'}));
});
test('管理員查詢、四項count、狀態原因日期類型篩選及游標分頁',async()=>{
  for(let n=0;n<23;n++) await submit('list-'+n,1);
  const db=dbFor(adminUid), base=query(collection(db,'reports'),where('status','==','pending'),where('reason','==','cheating'),where('opponentType','==','human'),where('receivedAt','>=',Timestamp.fromMillis(Date.now()-60000)),orderBy('receivedAt','desc'));
  const first=await getDocs(query(base,limit(20))),second=await getDocs(query(base,startAfter(first.docs.at(-1)),limit(20)));
  assert.equal(first.size,20);assert.equal(second.size,3);assert.equal(new Set([...first.docs,...second.docs].map(d=>d.id)).size,23);
  assert.equal((await getCountFromServer(query(collection(db,'reports'),where('status','==','pending')))).data().count,23);
});
test('玩家改名、最近五場覆寫及NPC名單變動不影響案件快照',async()=>{
  await submit(uid,1,{opponentId:'NPC_阿哲',opponentType:'npc',classificationBasis:'protected_npc_registry_v1'});
  await seed('users/'+uid,{displayName:'新名稱',recentMatches:[]});
  await env.withSecurityRulesDisabled(ctx=>deleteDoc(doc(ctx.firestore(),'reportNpcRegistry','NPC_阿哲')));
  const report=(await getDoc(doc(dbFor(adminUid),'reports',id()))).data();assert.equal(report.reporterName,'墨線玩家');assert.equal(report.opponentType,'npc');assert.equal(report.opponentName,'對手快照');
});
test('暫停權原子保存、玩家只看自己原因；雲端拒絕資料讀寫及偽造解除',async()=>{
  await submit();await assertSucceeds(discipline(id()));
  const player=dbFor('human-b');
  const notice=(await assertSucceeds(getDoc(doc(player,'accountNotices','human-b')))).data();assert.equal(notice.kind,'temporary');assert.equal(notice.durationSeconds,3600);assert.equal(notice.handledBy,undefined);assert.equal(notice.caseId,undefined);
  await assertFails(getDoc(doc(player,'accountRestrictions','human-b')));await assertFails(getDoc(doc(dbFor(uid),'accountNotices','human-b')));
  await assertFails(getDoc(doc(player,'accountAccess','human-b')));await assertFails(getDoc(doc(player,'users','human-b')));await assertFails(updateDoc(doc(player,'users','human-b'),{displayName:'繞過'}));
  await assertFails(updateDoc(doc(player,'accountNotices','human-b'),{kind:'cleared'}));await assertFails(deleteDoc(doc(player,'accountRestrictions','human-b')));
  await assertFails(submit('human-b',2,{opponentId:'unknown',opponentType:'unknown',classificationBasis:'no_registry_or_account'}));
  await assertSucceeds(discipline(id(),'clear',0));await assertSucceeds(getDoc(doc(player,'users','human-b')));
  assert.equal((await getDoc(doc(player,'accountNotices','human-b'))).data().kind,'cleared');
});
test('永久停權、其他案件確認無違規不解除原停權、暫停權依伺服器時間到期',async()=>{
  await submit();await assertSucceeds(discipline(id(),'permanent',0));
  await submit('another-reporter',2);await assertSucceeds(discipline(id('another-reporter',2),'clear',0));
  await assertFails(getDoc(doc(dbFor('human-b'),'accountAccess','human-b')));
  await assertSucceeds(discipline(id(),'clear',0));await assertSucceeds(discipline(id(),'temporary',60));
  await env.withSecurityRulesDisabled(async ctx=>{for(const name of ['accountRestrictions','accountNotices'])await updateDoc(doc(ctx.firestore(),name,'human-b'),{issuedAt:Timestamp.fromMillis(Date.now()-61000)});});
  await assertSucceeds(getDoc(doc(dbFor('human-b'),'accountAccess','human-b')));await assertSucceeds(updateDoc(doc(dbFor('human-b'),'users','human-b'),{displayName:'期限已到'}));
});
test('處分時間、期限、玩家通知與案件必須一致；不允許對NPC套用帳號停權',async()=>{
  await submit();for(const [kind,seconds,options]of [['temporary',0,{}],['temporary',31536001,{}],['permanent',10,{}],['temporary',3600,{noNotice:true}],['temporary',3600,{wrongNotice:true}],['temporary',3600,{forgedTime:true}]])await assertFails(discipline(id(),kind,seconds,options));
  assert.equal((await getDoc(doc(dbFor(adminUid),'accountRestrictions','human-b'))).exists(),false);
  await submit('npc-case',2,{opponentId:'NPC_阿哲',opponentType:'npc',classificationBasis:'protected_npc_registry_v1'});await assertFails(discipline(id('npc-case',2),'permanent',0));await assertSucceeds(discipline(id('npc-case',2),'clear',0));
  await assertFails(setDoc(doc(dbFor(adminUid),'accountRestrictions','human-b'),{kind:'permanent'}));
});
test('管理權限僅接受帳密登入，Google與偽造管理者名稱不可繞過',async()=>{
  await submit();const google=env.authenticatedContext(adminUid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  await assertFails(getDocs(collection(google,'reports')));
  await seed('reportAdmins/'+adminUid,{enabled:true,displayName:'受保護管理者'});
  await assertFails(process(dbFor(adminUid),id(),{handledByName:'偽造管理者'}));
  await assertSucceeds(process(dbFor(adminUid),id()));
});
