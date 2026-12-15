import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,setDoc,deleteDoc,Timestamp} from 'firebase/firestore';
const require=createRequire(import.meta.url),firebase=require('firebase/compat/app').default;
require('firebase/compat/auth');require('firebase/compat/firestore');

test('真實Emulator帳密登入、本人改密碼、玩家查詢與UID歷史統計',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-neoncard-reporting',firestore:{host:'127.0.0.1',port:8085,rules:fs.readFileSync(new URL('../firebase/reporting.rules',import.meta.url),'utf8')}});
 const suffix=crypto.randomBytes(5).toString('hex'),username='test_'+suffix,initial=crypto.randomBytes(16).toString('base64url'),next=crypto.randomBytes(16).toString('base64url');
 const app=firebase.initializeApp({apiKey:'demo-key',projectId:'demo-neoncard-reporting',authDomain:'demo-neoncard-reporting.firebaseapp.com'},'admin-access-'+suffix);
 const auth=app.auth(),db=app.firestore();auth.useEmulator('http://127.0.0.1:9098',{disableWarnings:true});db.useEmulator('127.0.0.1',8085);
 const paths=[],prefix='查詢'+suffix;
 const seed=async(path,value)=>{paths.push(path);await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),path),value));};
 try{
  const created=await auth.createUserWithEmailAndPassword(username+'@admin.neoncard.invalid',initial),uid=created.user.uid;
  await seed('reportAdmins/'+uid,{enabled:true,username,displayName:'測試管理者'});
  const authProxy=new Proxy(auth,{get(target,key){if(key==='setPersistence')return async()=>{};const value=target[key];return typeof value==='function'?value.bind(target):value;}});
  const factory=Object.assign(()=>authProxy,{Auth:firebase.auth.Auth,EmailAuthProvider:firebase.auth.EmailAuthProvider});
  const window={NEONCARD_ADMIN_CONFIG:{firebase:{projectId:'demo-neoncard-reporting'},emulator:true}};
  const normalize=value=>Array.isArray(value)?Array.from(value,normalize):value?.constructor?.name==='Object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,normalize(item)])):value;
  const runTransaction=callback=>db.runTransaction(tx=>callback({get:ref=>tx.get(ref),set:(ref,data)=>tx.set(ref,normalize(data)),update:(ref,data)=>tx.update(ref,normalize(data))}));
  const firestoreFactory=Object.assign(()=>({useEmulator(){},collection:db.collection.bind(db),runTransaction}),{FieldValue:firebase.firestore.FieldValue,FieldPath:firebase.firestore.FieldPath});
  const sdk={initializeApp(){},auth:factory,firestore:firestoreFactory};
  vm.runInNewContext(fs.readFileSync(new URL('../store.js',import.meta.url),'utf8'),{window,firebase:sdk,location:{hostname:'127.0.0.1'},Date,fetch});
  const store=window.AdminStore;store.init();await auth.signOut();await store.login(username,initial);assert.equal((await store.adminProfile(uid)).displayName,'測試管理者');
  await assert.rejects(store.changePassword('invalid-current',next));await store.changePassword(initial,next);await auth.signOut();await assert.rejects(store.login(username,initial));await store.login(username,next);
  const beforeCount=await store.playerCount();
  for(let i=0;i<21;i++)await seed('users/lookup-'+suffix+'-'+i,{displayName:prefix+i.toString().padStart(2,'0')});
  const rich={uid:'forged-field',displayName:prefix+'00',level:8,exp:920,activeTitle:'初到新星',createdAt:Timestamp.now(),ranked:{tierIdx:4,stars:3,points:0,peakTierIdx:7,peakSeason:'S1'},inventory:{money:9876,landDeed:12,drawNormal:30},unlockedCharacters:['戰士','灰塵','灰塵'],stats:{ranked:{wins:18,losses:6}},battlePass:{points:300,premiumActive:true},privateUnrelated:'must not expose'};
  await seed('users/lookup-'+suffix+'-0',rich);await seed('users/nameless-'+suffix,{level:0});
  assert.equal(await store.playerCount(),beforeCount+22);
  const seen=new Set();let directory=await store.players();let directoryPages=0;while(true){directoryPages++;assert.ok(directory.rows.length<=20);for(const row of directory.rows){assert.ok(!seen.has(row.uid));seen.add(row.uid);}if(!directory.full)break;directory=await store.players(directory.cursor);}
  assert.equal(seen.size,beforeCount+22);assert.ok(seen.has('nameless-'+suffix));assert.ok(directoryPages>=2);
  const detailed=await store.profile('lookup-'+suffix+'-0');assert.equal(detailed.uid,'lookup-'+suffix+'-0');assert.equal(detailed.level,8);assert.equal(detailed.inventory.money,9876);assert.equal(detailed.characterCount,2);assert.equal(detailed.stats.ranked.wins,18);assert.equal(detailed.ranked.tierIdx,4);assert.equal(detailed.privateUnrelated,undefined);
  assert.equal((await store.profile('nameless-'+suffix)).exp,null);assert.equal(await store.profile('missing-'+suffix),null);
  const target='lookup-'+suffix+'-0',statuses=[...Array(5).fill('pending'),...Array(5).fill('investigating'),...Array(8).fill('upheld'),...Array(7).fill('dismissed')];
  for(const [i,status]of statuses.entries())await seed('reports/access-'+suffix+'-'+i,{caseId:'access-'+suffix+'-'+i,opponentId:target,opponentName:'改名前的名稱',status,revision:0,reason:'other',receivedAt:Timestamp.fromMillis(Date.now()-i*1000)});
  const found=await store.searchPlayers(prefix,'name');assert.equal(found.rows.length,20);const more=await store.searchPlayers(prefix,'name',found.cursor);assert.equal(more.rows.length,1);
  const lookup=await store.searchPlayers(target,'uid');assert.equal(lookup.rows[0].uid,target);
  const counts=await store.counts(target);assert.deepEqual(JSON.parse(JSON.stringify(counts)),{pending:5,investigating:5,closed:15,upheld:8,dismissed:7,total:25});
  const history=await store.page({opponentId:target}),historyNext=await store.page({opponentId:target},history.cursor);assert.equal(history.rows.length,20);assert.equal(historyNext.rows.length,5);assert.ok(history.rows.every(row=>row.opponentName==='改名前的名稱'));
  await store.save('access-'+suffix+'-0',0,{status:'investigating',internalNote:'測試備註',resolution:'',closeReason:''});
  const event=await db.collection('reports').doc('access-'+suffix+'-0').collection('events').doc('1').get();assert.equal(event.data().actorName,'測試管理者');paths.push('reports/access-'+suffix+'-0/events/1');
  await auth.signOut();const guest=await auth.createUserWithEmailAndPassword('guest_'+suffix+'@admin.neoncard.invalid',next);assert.equal(await store.isAdmin(guest.user.uid),false);await assert.rejects(db.collection('reports').limit(1).get({source:'server'}));
  await auth.signOut();const body=Buffer.from(JSON.stringify({sub:'legacy_'+suffix,email:'legacy_'+suffix+'@example.invalid'})).toString('base64url');const google=await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential('eyJhbGciOiJub25lIn0.'+body+'.'));
  await seed('reportAdmins/'+google.user.uid,{enabled:true,displayName:'舊Google管理員'});assert.equal(await store.isAdmin(google.user.uid),false);await assert.rejects(db.collection('reports').limit(1).get({source:'server'}));
 }finally{
  await env.withSecurityRulesDisabled(async ctx=>{for(const path of paths.reverse())await deleteDoc(doc(ctx.firestore(),path));});await app.delete();await env.cleanup();
 }
});
