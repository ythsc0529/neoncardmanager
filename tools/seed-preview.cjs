// Seed only the fixed localhost demo emulator, without touching production data.
const fs = require('node:fs');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, Timestamp } = require('firebase/firestore');
(async () => {
  const playerPayload = Buffer.from(JSON.stringify({ sub: 'preview-player-sanction', email: 'preview-player-sanction@example.invalid', email_verified: true, name: '處置測試玩家' })).toString('base64url');
  const playerResponse = await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestUri: 'http://127.0.0.1', returnSecureToken: true, postBody: 'providerId=google.com&id_token=' + encodeURIComponent('eyJhbGciOiJub25lIn0.' + playerPayload + '.') }) });
  if (!playerResponse.ok) throw new Error('Local demo player authentication is unavailable.');
  const playerUid = (await playerResponse.json()).localId;
  const env = await initializeTestEnvironment({ projectId: 'demo-neoncard-reporting', firestore: { host: '127.0.0.1', port: 8085 } });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'human-b'), { uid: 'human-b', displayName: '測試玩家',level:12,exp:3000,isProfileSetup:true,createdAt:Timestamp.fromMillis(Date.now()-86400000*40),activeTitle:'初到新星',ranked:{tierIdx:7,stars:4,points:0,peakTierIdx:9,peakSeason:'S1'},inventory:{money:12345,landDeed:18,drawNormal:30,drawPremium:4,drawSpecial:2,passToken:1,forgiveToken:2},unlockedCharacters:['戰士','灰塵','抽卡員'],stats:{pve:{wins:30,losses:4},ranked:{wins:18,losses:6},competitive:{wins:9,losses:5},online:{wins:2,losses:1}},battlePass:{points:600,premiumActive:true} });
      for(let i=1;i<=24;i++)await setDoc(doc(db,'users','demo-directory-'+String(i).padStart(2,'0')),{displayName:'示範玩家 '+String(i).padStart(2,'0'),level:i,exp:i*120,ranked:{tierIdx:i%19,stars:3,points:0},unlockedCharacters:['戰士','灰塵'],inventory:{money:i*150,landDeed:i},isProfileSetup:true});
      await setDoc(doc(db, 'users', playerUid), { uid: playerUid, displayName: '處置測試玩家' });
      for (const entry of JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '../firebase/reporting-npc-registry.json')))) await setDoc(doc(db, 'reportNpcRegistry', entry.id), entry);
      for (let i = 1; i <= 3; i++) {
        const caseId = 'demo-preview-' + i, ref = doc(db, 'reports', caseId);
        if ((await getDoc(ref)).exists()) continue;
        const type = ['human', 'npc', 'unknown'][i - 1], now = Date.now();
        await setDoc(ref, {
          caseId, matchId: 'm_' + i.toString(16).padStart(32, '0'), reporterUid: 'preview-reporter', reporterName: '測試檢舉人',
          opponentId: ['human-b', 'NPC_阿哲', 'unknown'][i - 1], opponentName: ['測試玩家', '阿哲', '另一位對手'][i - 1],
          mode: ['ranked', 'casual', 'friend'][i - 1], reason: ['cheating', 'afk', 'name'][i - 1], description: '這是本機示範案件，可以練習調查、填寫備註與結案。',
          startedAtMs: now - 120000, endedAtMs: now - 60000, receivedAt: Timestamp.fromMillis(now - i * 1000), gameVersion: '2.8.28', platform: 'web',
          opponentType: type, classificationBasis: ['existing_account', 'protected_npc_registry_v1', 'no_registry_or_account'][i - 1],
          participation: 'client_claim_only', source: 'client_snapshot', status: 'pending', revision: 0
        });
      }
      const playerCase = doc(db, 'reports', 'demo-discipline-player');
      if (!(await getDoc(playerCase)).exists()) await setDoc(playerCase, {
        caseId: 'demo-discipline-player', matchId: 'm_' + 'f'.repeat(32), reporterUid: 'preview-reporter', reporterName: '測試檢舉人', opponentId: playerUid, opponentName: '處置測試玩家', mode: 'ranked', reason: 'cheating', description: '可對此隔離帳號測試停權，再開玩家通知預覽查看結果。', startedAtMs: Date.now()-120000, endedAtMs: Date.now()-60000, receivedAt: Timestamp.now(), gameVersion: '2.8.28', platform: 'web', opponentType: 'human', classificationBasis: 'existing_account', participation: 'client_claim_only', source: 'client_snapshot', status: 'pending', revision: 0
      });
    });
    console.log('Local demo cases ready, including a player notice demo; admin accounts unchanged, production untouched.');
  } finally { await env.cleanup(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
