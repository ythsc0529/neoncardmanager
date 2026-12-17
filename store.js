(function (root) {
    'use strict';
    const config = root.NEONCARD_ADMIN_CONFIG;
    let db, auth;
    function init() {
        const local = ['localhost', '127.0.0.1'].includes(location.hostname);
        if (config.emulator && !local) throw new Error('Emulator 只允許本機來源。');
        if (!config.emulator && !config.appCheckSiteKey) throw new Error('管理網站尚未設定 App Check 公開網站金鑰；目前不開放資料存取。');
        if (!config.emulator && config.appCheckProvider && !['recaptcha-v3','recaptcha-enterprise'].includes(config.appCheckProvider)) throw new Error('管理網站 App Check provider 設定不正確。');
        firebase.initializeApp(config.firebase);
        auth = firebase.auth(); db = firebase.firestore();
        if (config.emulator) {
            auth.useEmulator('http://127.0.0.1:9098', { disableWarnings: true });
            db.useEmulator('127.0.0.1', 8085);
        } else {
            const provider = config.appCheckProvider === 'recaptcha-enterprise' ? new firebase.appCheck.ReCaptchaEnterpriseProvider(config.appCheckSiteKey) : config.appCheckSiteKey;
            firebase.appCheck().activate(provider, true);
        }
    }
    function query(filters = {}) {
        let q = db.collection('reports');
        const status = filters.queue === 'closed' ? (['upheld','dismissed'].includes(filters.status) ? filters.status : null)
            : ['pending','investigating'].includes(filters.queue) ? filters.queue : filters.status;
        if (status) q = q.where('status', '==', status);
        else if (filters.queue === 'closed') q = q.where('status', 'in', ['upheld','dismissed']);
        for (const key of ['reason', 'opponentType', 'opponentId']) if (filters[key]) q = q.where(key, '==', filters[key]);
        if (filters.from) q = q.where('receivedAt', '>=', new Date(filters.from + 'T00:00:00+08:00'));
        if (filters.to) {
            const end = new Date(filters.to + 'T00:00:00+08:00'); end.setUTCDate(end.getUTCDate() + 1);
            q = q.where('receivedAt', '<', end);
        }
        return q.orderBy('receivedAt', 'desc');
    }
    async function page(filters, cursor) {
        let q = query(filters); if (cursor) q = q.startAfter(cursor);
        const result = await q.limit(20).get({ source: 'server' });
        return { rows: result.docs.map(doc => ({ id: doc.id, ...doc.data() })), cursor: result.docs.at(-1), full: result.size === 20 };
    }
    async function aggregate(collectionId,where) {
        // Compat queries do not expose count(). Use the official aggregation REST API
        // with the current Firebase Auth + App Check tokens; Security Rules still apply.
        const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await auth.currentUser.getIdToken() };
        if (!config.emulator) headers['X-Firebase-AppCheck'] = (await firebase.appCheck().getToken(false)).token;
        const origin = config.emulator ? 'http://127.0.0.1:8085' : 'https://firestore.googleapis.com';
        const endpoint = origin + '/v1/projects/' + encodeURIComponent(config.firebase.projectId) + '/databases/(default)/documents:runAggregationQuery';
            const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ structuredAggregationQuery: {
                structuredQuery: { from: [{ collectionId }], ...(where?{where}:{}) },
                aggregations: [{ alias: 'total', count: {} }]
            } }) });
            if (!response.ok) throw Object.assign(new Error('摘要查詢失敗，請重試。'), { code: response.status === 403 ? 'permission-denied' : 'unavailable' });
            const rows = await response.json();
            return Number(rows[0]?.result?.aggregateFields?.total?.integerValue || 0);
    }
    async function counts(opponentId = '') {
        const counts = await Promise.all(['pending', 'investigating', 'upheld', 'dismissed'].map(status => {
            const fields = [{ fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: status } } }];
            if (opponentId) fields.push({ fieldFilter: { field: { fieldPath: 'opponentId' }, op: 'EQUAL', value: { stringValue: opponentId } } });
            return aggregate('reports',fields.length===1?fields[0]:{compositeFilter:{op:'AND',filters:fields}});
        }));
        return { pending: counts[0], investigating: counts[1], closed: counts[2] + counts[3], upheld: counts[2], dismissed: counts[3], total: counts.reduce((sum,value)=>sum+value,0) };
    }
    function loginEmail(username) {
        const name = String(username).trim().toLowerCase();
        if (!/^[a-z0-9_]{3,40}$/.test(name)) throw new Error('帳號格式不正確。');
        return name + '@admin.neoncard.invalid';
    }
    function playerData(snapshot) {
        const d=snapshot.data(),number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
        const stats={};for(const mode of ['pve','pvp','online','competitive','ranked'])if(d.stats?.[mode])stats[mode]={wins:number(d.stats[mode].wins),losses:number(d.stats[mode].losses)};
        const inventory={};for(const key of ['money','landDeed','drawNormal','drawPremium','drawSpecial','passToken','forgiveToken'])inventory[key]=number(d.inventory?.[key]);
        return {uid:snapshot.id,displayName:typeof d.displayName==='string'?d.displayName:'未命名玩家',type:'human',level:number(d.level),exp:number(d.exp),
            createdAt:d.createdAt,activeTitle:typeof d.activeTitle==='string'?d.activeTitle:'',isProfileSetup:d.isProfileSetup===true,
            characterCount:Array.isArray(d.unlockedCharacters)?new Set(d.unlockedCharacters).size:null,
            ranked:d.ranked?{tierIdx:number(d.ranked.tierIdx),stars:number(d.ranked.stars),points:number(d.ranked.points),peakTierIdx:number(d.ranked.peakTierIdx),peakSeason:typeof d.ranked.peakSeason==='string'?d.ranked.peakSeason:''}:null,
            battlePass:d.battlePass?{points:number(d.battlePass.points),premiumActive:d.battlePass.premiumActive===true}:null,stats,inventory};
    }
    async function players(cursor=null) {
        let q=db.collection('users').orderBy(firebase.firestore.FieldPath.documentId());if(cursor)q=q.startAfter(cursor);
        const result=await q.limit(20).get({source:'server'});
        return {rows:result.docs.map(playerData),cursor:result.docs.at(-1),full:result.size===20};
    }
    async function profile(uid) {
        const snapshot=await db.collection('users').doc(uid).get({source:'server'});return snapshot.exists?playerData(snapshot):null;
    }
    async function login(username,password) {
        await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
        return auth.signInWithEmailAndPassword(loginEmail(username),password);
    }
    async function adminProfile(uid) {
        if (!auth.currentUser || auth.currentUser.uid !== uid) return null;
        const token = await auth.currentUser.getIdTokenResult();
        if (token.claims.firebase?.sign_in_provider !== 'password') return null;
        const profile = (await db.collection('reportAdmins').doc(uid).get({source:'server'})).data();
        return profile?.enabled === true ? profile : null;
    }
    async function changePassword(currentPassword,newPassword) {
        const user = auth.currentUser;
        if (!user || !await adminProfile(user.uid)) throw new Error('管理權限不足。');
        if (newPassword.length < 6 || newPassword.length > 128) throw new Error('新密碼需為 6～128 字元。');
        await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email,currentPassword));
        await user.updatePassword(newPassword);
    }
    async function searchPlayers(term,type='name',cursor=null) {
        const text = String(term).trim();
        if (!text || text.length > 160) throw new Error('請輸入玩家名稱或 UID。');
        if (type === 'uid') {
            if (text.includes('/')) throw new Error('UID 格式不正確。');
            const npc = await db.collection('reportNpcRegistry').doc(text).get({source:'server'});
            if (npc.exists) return {rows:[{uid:text,displayName:text.startsWith('NPC_')?text.slice(4):text,type:'npc'}],full:false};
            const user = await db.collection('users').doc(text).get({source:'server'});
            if (user.exists) return {rows:[{uid:text,displayName:user.data().displayName||'未命名玩家',type:'human'}],full:false};
            const history = await db.collection('reports').where('opponentId','==',text).limit(1).get({source:'server'});
            return {rows:history.empty?[]:[{uid:text,displayName:history.docs[0].data().opponentName||text,type:'unknown'}],full:false};
        }
        let q = db.collection('users').orderBy('displayName').startAt(text).endAt(text+'\uf8ff');
        if(cursor)q=q.startAfter(cursor);
        const result=await q.limit(20).get({source:'server'});
        return {rows:result.docs.map(doc=>({uid:doc.id,displayName:doc.data().displayName||'未命名玩家',type:'human'})),cursor:result.docs.at(-1),full:result.size===20};
    }
    async function get(id) { const doc = await db.collection('reports').doc(id).get({ source: 'server' }); if (!doc.exists) throw new Error('案件不存在。'); return { id, ...doc.data() }; }
    async function events(id, cursor) {
        let q = db.collection('reports').doc(id).collection('events').orderBy('revision', 'desc');
        if (cursor) q = q.startAfter(cursor);
        const result = await q.limit(20).get({ source: 'server' });
        return { rows: result.docs.map(doc => doc.data()), cursor: result.docs.at(-1), full: result.size === 20 };
    }
    async function restriction(uid) {
        const snapshot = await db.collection('accountRestrictions').doc(uid).get({ source: 'server' });
        return snapshot.exists ? snapshot.data() : null;
    }
    async function save(id, expectedRevision, changes, decision = null) {
        const ref = db.collection('reports').doc(id);
        return db.runTransaction(async tx => {
            const current = (await tx.get(ref)).data();
            if (!current || current.revision !== expectedRevision) throw new Error('案件已被其他操作更新，請重新開啟後再保存。');
            const restrictionRef = db.collection('accountRestrictions').doc(current.opponentId);
            const previous = decision ? (await tx.get(restrictionRef)).data() : null;
            const revision = current.revision + 1;
            const handledAt = firebase.firestore.FieldValue.serverTimestamp();
            const actorUid = auth.currentUser.uid;
            const operator = await adminProfile(actorUid);
            if (!operator) throw new Error('管理權限不足。');
            const actorName = operator.displayName || operator.username || '';
            let moderation = null;
            if (decision) {
                const changesRestriction = decision.kind !== 'clear' || Boolean(previous && previous.caseId === id && previous.kind !== 'cleared');
                moderation = { ...decision, changesRestriction };
                if (changesRestriction) {
                    const kind = decision.kind === 'clear' ? 'cleared' : decision.kind;
                    const version = (previous?.version || 0) + 1;
                    const notice = { kind, reason: decision.reason, durationSeconds: decision.durationSeconds, issuedAt: handledAt, version };
                    tx.set(restrictionRef, { ...notice, uid: current.opponentId, caseId: id, caseRevision: revision, handledBy: actorUid });
                    tx.set(db.collection('accountNotices').doc(current.opponentId), notice);
                }
            }
            tx.update(ref, { ...changes, revision, handledBy: actorUid, handledByName: actorName, handledAt });
            tx.set(ref.collection('events').doc(String(revision)), {
                caseId: id, revision, actorUid, actorName, at: handledAt, beforeStatus: current.status,
                afterStatus: changes.status, note: changes.internalNote, resolution: changes.resolution, closeReason: changes.closeReason,
                ...(moderation ? { moderation } : {})
            });
            return { notified: Boolean(moderation?.changesRestriction) };
        });
    }
    async function appealPage(status='pending',cursor=null) {
        let q=db.collection('appeals').where('status','==',status).orderBy('submittedAt','desc');if(cursor)q=q.startAfter(cursor);
        const result=await q.limit(20).get({source:'server'});
        return {rows:result.docs.map(doc=>({id:doc.id,...doc.data()})),cursor:result.docs.at(-1),full:result.size===20};
    }
    async function appealCounts() {
        const result=await Promise.all(['pending','investigating','closed'].map(status=>aggregate('appeals',{fieldFilter:{field:{fieldPath:'status'},op:'EQUAL',value:{stringValue:status}}})));
        return {pending:result[0],investigating:result[1],closed:result[2]};
    }
    async function getAppeal(id) {const doc=await db.collection('appeals').doc(id).get({source:'server'});if(!doc.exists)throw new Error('申訴不存在。');return {id,...doc.data()};}
    async function appealEvents(id,cursor=null) {
        let q=db.collection('appeals').doc(id).collection('events').orderBy('revision','desc');if(cursor)q=q.startAfter(cursor);
        const result=await q.limit(20).get({source:'server'});return {rows:result.docs.map(doc=>doc.data()),cursor:result.docs.at(-1),full:result.size===20};
    }
    async function saveAppeal(id,expectedRevision,changes) {
        const operator=await adminProfile(auth.currentUser.uid);if(!operator)throw new Error('管理權限不足。');
        const ref=db.collection('appeals').doc(id),actorUid=auth.currentUser.uid,actorName=operator.displayName||'';
        return db.runTransaction(async tx=>{
            const before=(await tx.get(ref)).data();if(!before||before.revision!==expectedRevision)throw new Error('申訴已被更新，請重新開啟後再保存。');
            const revision=before.revision+1,at=firebase.firestore.FieldValue.serverTimestamp();
            const update={status:changes.status,response:changes.response.trim(),internalNote:changes.internalNote.trim()};
            tx.update(ref,{...update,revision,handledBy:actorUid,handledByName:actorName,handledAt:at});
            tx.set(ref.collection('events').doc(String(revision)),{appealId:id,revision,actorUid,actorName,at,beforeStatus:before.status,afterStatus:update.status,response:update.response,internalNote:update.internalNote});
        });
    }
    root.AdminStore = { init, watch: callback => auth.onAuthStateChanged(callback), login, logout: () => auth.signOut(),
        isAdmin: async uid => Boolean(await adminProfile(uid)), adminProfile, changePassword, loginEmail,
        page, counts, get, events, save, restriction, searchPlayers, players, profile, playerCount:()=>aggregate('users'),
        appealPage,appealCounts,getAppeal,appealEvents,saveAppeal };
})(window);
