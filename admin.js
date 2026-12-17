(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const labels = { pending: '待處理', investigating: '調查中', upheld: '成立', dismissed: '不成立', human: '真人', npc: 'NPC', unknown: '無法確認', cheating: '疑似作弊', afk: '惡意拖延／掛機', name: '不當暱稱', other: '其他', ranked: '排位', casual: '休閒', friend: '好友對戰' };
    const decisionLabels = { temporary: '暫時停權', permanent: '永久停權', clear: '確認無違規', cleared: '已解除本案停權' };
    let pendingDecision = null;
    let signedOutMessage = '', searchSequence = 0, playerSequence = 0, searchCursor = null, playerCaseCursor = null, searchTerm = '', searchType = '', currentPlayer = null;
    let authorized = false, generation = 0, detailGeneration = 0, pageIndex = 0, cursors = [null], filters = { queue: 'pending' }, selected, historyCursor, eventCursor;
    let directorySequence=0,directoryIndex=0,directoryCursors=[null],directoryLoaded=false;
    let appealSequence=0,appealDetailSequence=0,appealIndex=0,appealCursors=[null],appealQueue='pending',appealLoaded=false,selectedAppeal=null,appealEventCursor=null;
    const date = value => value?.toDate ? value.toDate().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : typeof value === 'number' ? new Date(value).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }) : '—';
    function errorText(error) { return error.code === 'permission-denied' ? '權限不足，請確認管理員資格。' : error.code === 'failed-precondition' ? '查詢索引尚未建立，請依部署文件完成索引。' : ['unavailable','deadline-exceeded'].includes(error.code) ? '連線失敗，請檢查網路後重試。' : error.message || '查詢失敗，請重試。'; }
    function safeNode(tag, text) { const node = document.createElement(tag); node.textContent = text; return node; }
    const number=value=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('zh-TW'):'—';
    function rankName(index){if(!Number.isInteger(index)||index<0||index>18)return '—';return index===18?'永劫之顛':['骸','隱','刃','暗','魘','虛'][Math.floor(index/3)]+(index%3+1);}
    function factsInto(id,values){for(const [key,value]of Object.entries(values))$(id).append(safeNode('dt',key),safeNode('dd',String(value)));}
    async function loadDirectory(reset=false){
        if(!authorized)return;if(reset){directoryIndex=0;directoryCursors=[null];}
        const ticket=++directorySequence;for(const id of ['refreshDirectory','nextPlayers','previousPlayers'])$(id).disabled=true;
        $('directoryStatus').textContent='正在載入玩家資料…';$('directoryRows').replaceChildren();
        if(reset)$('playerTotal').textContent='—';
        try{
            const [result,total]=await Promise.all([AdminStore.players(directoryCursors[directoryIndex]),reset?AdminStore.playerCount():null]);
            if(ticket!==directorySequence||!authorized)return;
            for(const row of result.rows){
                const button=safeNode('button','');button.className='player-row';
                const title=safeNode('span','');title.append(safeNode('strong',row.displayName),safeNode('small',row.uid));
                button.append(title,safeNode('span','等級 '+number(row.level)+' · EXP '+number(row.exp)),safeNode('span','排位 '+rankName(row.ranked?.tierIdx)+' · 角色 '+number(row.characterCount)),safeNode('span','錢錢 '+number(row.inventory.money)+' · 地契 '+number(row.inventory.landDeed)));
                button.onclick=()=>showPlayer(row);$('directoryRows').append(button);
            }
            if(total!==null)$('playerTotal').textContent=number(total);
            directoryCursors[directoryIndex+1]=result.cursor;directoryLoaded=true;
            $('directoryPage').textContent='第 '+(directoryIndex+1)+' 頁';$('directoryStatus').textContent=result.rows.length?'點選玩家查看完整數據與檢舉紀錄。':'目前沒有玩家資料。';
            $('previousPlayers').disabled=directoryIndex===0;$('nextPlayers').disabled=!result.full;
        }catch(error){if(ticket===directorySequence){$('directoryStatus').textContent=errorText(error);$('previousPlayers').disabled=directoryIndex===0;}}
        finally{if(ticket===directorySequence)$('refreshDirectory').disabled=false;}
    }
    function showPane(pane){for(const [button,panel]of [['showInbox','inboxPanel'],['showDirectory','directoryPanel'],['showAppeals','appealsPanel']]){$(panel).hidden=panel!==pane;$(button).setAttribute('aria-pressed',String(panel===pane));}}
    $('showInbox').onclick=()=>showPane('inboxPanel');
    $('showDirectory').onclick=()=>{if(!authorized)return;showPane('directoryPanel');if(!directoryLoaded)loadDirectory(true);};
    $('showAppeals').onclick=()=>{if(!authorized)return;showPane('appealsPanel');if(!appealLoaded)loadAppeals(true);};
    const appealLabels={pending:'待處理',investigating:'調查中',closed:'已結案'};
    async function loadAppeals(reset=false){
        if(!authorized)return;if(reset){appealIndex=0;appealCursors=[null];}
        const ticket=++appealSequence;
        for(const id of ['refreshAppeals','previousAppeals','nextAppeals'])$(id).disabled=true;
        $('appealRows').replaceChildren();$('appealListStatus').textContent='正在載入申訴…';
        try{
            const [page,counts]=await Promise.all([AdminStore.appealPage(appealQueue,appealCursors[appealIndex]),reset?AdminStore.appealCounts():null]);
            if(ticket!==appealSequence||!authorized)return;
            for(const row of page.rows){const button=safeNode('button','');button.className='case-row';button.append(safeNode('strong',row.uid),safeNode('span',(decisionLabels[row.restriction.kind]||'停權')+' · '+appealLabels[row.status]),safeNode('span',date(row.submittedAt)));button.onclick=()=>openAppeal(row.id);$('appealRows').append(button);}
            if(counts)for(const [key,label]of [['pending','Pending'],['investigating','Investigating'],['closed','Closed']])$('appeal'+label+'Count').textContent=counts[key];
            appealCursors[appealIndex+1]=page.cursor;appealLoaded=true;
            $('appealPageLabel').textContent='第 '+(appealIndex+1)+' 頁';$('appealListStatus').textContent=page.rows.length?'':'目前沒有此分類的申訴。';
            $('previousAppeals').disabled=appealIndex===0;$('nextAppeals').disabled=!page.full;
        }catch(error){if(ticket===appealSequence){$('appealListStatus').textContent=errorText(error);$('previousAppeals').disabled=appealIndex===0;}}
        finally{if(ticket===appealSequence)$('refreshAppeals').disabled=false;}
    }
    async function loadAppealEvents(ticket=appealDetailSequence){
        if(!selectedAppeal)return;$('moreAppealEvents').disabled=true;
        try{const page=await AdminStore.appealEvents(selectedAppeal.id,appealEventCursor);if(ticket!==appealDetailSequence||!authorized)return;
            for(const row of page.rows)$('appealEvents').append(safeNode('p',date(row.at)+' · '+row.actorName+' / '+row.actorUid+'\n'+appealLabels[row.beforeStatus]+' → '+appealLabels[row.afterStatus]+'\n審查結果：'+(row.response||'—')+'\n內部備註：'+(row.internalNote||'—')));
            appealEventCursor=page.cursor;$('moreAppealEvents').hidden=!page.full;
            if(!$('appealEvents').children.length)$('appealEvents').textContent='尚無處理紀錄。';
        }catch(error){if(ticket===appealDetailSequence)$('appealEvents').append(safeNode('p',errorText(error)));}
        finally{if(ticket===appealDetailSequence)$('moreAppealEvents').disabled=false;}
    }
    async function openAppeal(id){
        if(!authorized)return;const ticket=++appealDetailSequence;selectedAppeal=null;appealEventCursor=null;
        $('appealFacts').replaceChildren();$('appealEvents').replaceChildren();$('appealProcess').hidden=true;$('appealOriginalCase').hidden=true;$('moreAppealEvents').hidden=true;$('appealDetailStatus').textContent='正在讀取申訴…';
        if(!$('appealDetail').open)$('appealDetail').showModal();
        try{
            const row=await AdminStore.getAppeal(id);const [profile,restriction]=await Promise.all([AdminStore.profile(row.uid),AdminStore.restriction(row.uid)]);
            if(ticket!==appealDetailSequence||!authorized)return;selectedAppeal=row;
            const n=row.restriction,expiry=n.kind==='temporary'?n.issuedAt.toMillis()+n.durationSeconds*1000:null;
            factsInto('appealFacts',{'申訴編號':row.appealId,'玩家':(profile?.displayName||'未命名玩家')+' / '+row.uid,'申訴原因':row.reason,'伺服器收件':date(row.submittedAt),'停權類型':decisionLabels[n.kind],'停權原因':n.reason,'停權版本':row.restrictionVersion,'停權開始':date(n.issuedAt),'停權期限':expiry?date(expiry):'永久','最後處理人':row.handledByName||'—','最後處理時間':date(row.handledAt)});
            if(restriction?.version===row.restrictionVersion){$('appealOriginalCase').hidden=false;$('appealOriginalCase').onclick=()=>{$('appealDetail').close();openCase(restriction.caseId);};}
            for(const key of ['status','response','internalNote'])$('appealProcess').elements[key].value=row[key]||'';
            $('appealProcess').hidden=false;$('appealDetailStatus').textContent='';await loadAppealEvents(ticket);
        }catch(error){if(ticket===appealDetailSequence)$('appealDetailStatus').textContent=errorText(error);}
    }
    $('refreshAppeals').onclick=()=>loadAppeals(true);$('previousAppeals').onclick=()=>{appealIndex--;loadAppeals();};$('nextAppeals').onclick=()=>{appealIndex++;loadAppeals();};
    for(const button of document.querySelectorAll('[data-appeal-queue]'))button.onclick=()=>{appealQueue=button.dataset.appealQueue;for(const b of document.querySelectorAll('[data-appeal-queue]'))b.setAttribute('aria-pressed',String(b===button));loadAppeals(true);};
    $('closeAppeal').onclick=()=>{$('appealDetail').close();};$('appealDetail').addEventListener('close',()=>{appealDetailSequence++;selectedAppeal=null;});
    $('moreAppealEvents').onclick=()=>loadAppealEvents();
    $('appealProcess').onsubmit=async event=>{
        event.preventDefault();if(!authorized||!selectedAppeal||$('saveAppeal').disabled)return;
        const changes=Object.fromEntries(new FormData($('appealProcess')));if(changes.status==='closed'&&!changes.response.trim()){$('appealDetailStatus').textContent='結案時請填寫審查結果。';return;}
        const id=selectedAppeal.id,ticket=appealDetailSequence;$('saveAppeal').disabled=true;$('appealDetailStatus').textContent='正在保存申訴處理…';
        try{await AdminStore.saveAppeal(id,selectedAppeal.revision,changes);if(ticket!==appealDetailSequence||!authorized)return;await openAppeal(id);$('appealDetailStatus').textContent='已保存申訴處理與操作紀錄。';await loadAppeals(true);}
        catch(error){if(ticket===appealDetailSequence)$('appealDetailStatus').textContent='保存失敗：'+errorText(error);}
        finally{$('saveAppeal').disabled=false;}
    };
    $('refreshDirectory').onclick=()=>loadDirectory(true);$('nextPlayers').onclick=()=>{directoryIndex++;loadDirectory();};$('previousPlayers').onclick=()=>{directoryIndex--;loadDirectory();};
    function renderGameData(profile){
        if(!profile)return;$('playerGameData').hidden=false;
        factsInto('gameFacts',{'等級':number(profile.level),'累計 EXP':number(profile.exp),'角色數量':number(profile.characterCount),'目前稱號':profile.activeTitle||'—','目前排位':rankName(profile.ranked?.tierIdx),'星數／積分':number(profile.ranked?.stars)+' / '+number(profile.ranked?.points),'最高排位':rankName(profile.ranked?.peakTierIdx),'最高排位賽季':profile.ranked?.peakSeason||'—','建立時間':date(profile.createdAt),'資料設定':profile.isProfileSetup?'已完成':'未完成','通行證點數':number(profile.battlePass?.points),'進階通行證':profile.battlePass?(profile.battlePass.premiumActive?'已啟用':'未啟用'):'—'});
        const modes={pve:'人機',pvp:'本機雙人',online:'好友連線',competitive:'休閒匹配',ranked:'排位'};
        for(const [mode,label]of Object.entries(modes)){const s=profile.stats[mode];const played=s&&s.wins!==null&&s.losses!==null?s.wins+s.losses:null;const text=label+'：'+number(s?.wins)+' 勝 / '+number(s?.losses)+' 敗'+(played>0?' · 勝率 '+(s.wins/played*100).toFixed(1)+'%':'');$('gameStats').append(safeNode('p',text));}
        const items={money:'錢錢',landDeed:'地契',drawNormal:'普通抽獎券',drawPremium:'高級抽獎券',drawSpecial:'特殊抽獎券',passToken:'通行證兌換券',forgiveToken:'贖罪券'};
        factsInto('inventoryFacts',Object.fromEntries(Object.entries(items).map(([key,label])=>[label,number(profile.inventory[key])])));
    }
    function busyList(busy) { for (const id of ['next', 'previous', 'refresh']) $(id).disabled = busy; $('filters').querySelector('button').disabled = busy; for (const button of document.querySelectorAll('[data-queue]')) button.disabled = busy; }
    async function loadPage(reset = false) {
        if (!authorized) return;
        if (reset) { pageIndex = 0; cursors = [null]; $('cases').replaceChildren(); }
        const ticket = ++generation;
        busyList(true); $('listStatus').textContent = '正在載入案件…';
        try {
            const result = await AdminStore.page(filters, cursors[pageIndex]);
            if (ticket !== generation || !authorized) return;
            $('cases').replaceChildren();
            for (const row of result.rows) {
                const button = safeNode('button', ''); button.className = 'case-row';
                const target = safeNode('span', ''); target.append(safeNode('strong', row.opponentName), safeNode('span', labels[row.reason]));
                button.append(target, safeNode('span', (labels[row.opponentType] || '無法確認') + ' · ' + labels[row.status]), safeNode('span', date(row.receivedAt)));
                button.onclick = () => openCase(row.id); $('cases').append(button);
            }
            cursors[pageIndex + 1] = result.cursor;
            $('listStatus').textContent = result.rows.length ? '' : '目前沒有符合條件的案件。';
            busyList(false); $('previous').disabled = pageIndex === 0; $('next').disabled = !result.full;
            $('pageLabel').textContent = '第 ' + (pageIndex + 1) + ' 頁';
        } catch (error) {
            if (ticket !== generation) return;
            $('listStatus').textContent = errorText(error); busyList(false); $('previous').disabled = pageIndex === 0; $('next').disabled = true;
        }
    }
    async function summary() {
        const ticket = generation;
        try { const counts = await AdminStore.counts(); if (!authorized || ticket !== generation) return; for (const key of ['pending','investigating','closed']) $(key + 'Count').textContent = counts[key]; $('notice').textContent = '人工審查 · 不依檢舉次數自動處分'; }
        catch (error) { if (authorized && ticket === generation) $('notice').textContent = '摘要更新失敗：' + errorText(error); }
    }
    async function refresh() { await loadPage(true); await summary(); }
    async function openCase(id) {
        if (!authorized) return;
        const ticket = ++detailGeneration;
        $('detailStatus').textContent = '載入案件詳情…'; $('facts').replaceChildren(); $('history').replaceChildren(); $('events').replaceChildren();
        $('process').hidden = true; $('moreHistory').hidden = $('moreEvents').hidden = true;
        $('discipline').hidden = true; selected = null;
        if (!$('detail').open) $('detail').showModal();
        try {
            const row = await AdminStore.get(id);
            if (ticket !== detailGeneration || !authorized) return;
            selected = row; historyCursor = eventCursor = null;
            const facts = { '案件編號': row.caseId, '唯一對局': row.matchId, '檢舉人': row.reporterName + ' / ' + row.reporterUid, '被檢舉人': row.opponentName + ' / ' + row.opponentId,
                '模式／原因': labels[row.mode] + ' / ' + labels[row.reason], '補充說明': row.description || '（未填寫）', '對手分類': labels[row.opponentType], '分類依據': row.classificationBasis,
                '參戰驗證': '客戶端聲明，未確認', '對局開始': date(row.startedAtMs), '對局結束': date(row.endedAtMs), '伺服器收件': date(row.receivedAt), '遊戲／平台': row.gameVersion + ' / ' + row.platform,
                '資料來源': row.source, '最後處理人': row.handledByName ? row.handledByName + ' / ' + row.handledBy : row.handledBy || '—', '最後處理時間': date(row.handledAt) };
            for (const [key, value] of Object.entries(facts)) $('facts').append(safeNode('dt', key), safeNode('dd', value));
            for (const key of ['status', 'internalNote', 'resolution', 'closeReason']) $('process').elements[key].value = row[key] || '';
            $('process').hidden = false; $('detailStatus').textContent = '';
            $('disciplineReason').value = ''; $('suspensionDuration').value = '86400'; $('customDuration').hidden = true;
            $('temporaryBan').disabled = $('permanentBan').disabled = row.opponentType !== 'human';
            $('restrictionStatus').textContent = row.opponentType === 'human' ? '正在讀取帳號處置…' : '目標尚未確認為真人帳號；可審查本案，停權僅適用已確認的玩家帳號。';
            if (row.opponentType === 'human') {
                const restriction = await AdminStore.restriction(row.opponentId);
                if (ticket !== detailGeneration || !authorized) return;
                const expiry = restriction?.kind === 'temporary' ? restriction.issuedAt.toMillis() + restriction.durationSeconds * 1000 : null;
                $('restrictionStatus').textContent = restriction ? (decisionLabels[restriction.kind] || restriction.kind) + (expiry ? '，至 ' + date(expiry) : '') + '\n原因：' + restriction.reason : '目前沒有帳號處置紀錄。';
            }
            $('discipline').hidden = false;
            await Promise.all([loadHistory(ticket), loadEvents(ticket)]);
        } catch (error) { if (ticket === detailGeneration) $('detailStatus').textContent = errorText(error); }
    }
    async function loadHistory(ticket = detailGeneration) {
        $('moreHistory').disabled = true;
        try {
            const result = await AdminStore.page({ opponentId: selected.opponentId }, historyCursor);
            if (ticket !== detailGeneration || !authorized) return;
            for (const row of result.rows) { const p = safeNode('p', labels[row.status] + ' · ' + labels[row.reason] + ' · ' + date(row.receivedAt) + '\n' + row.caseId); $('history').append(p); }
            historyCursor = result.cursor; $('moreHistory').hidden = !result.full;
            if (!result.rows.length && !$('history').children.length) $('history').textContent = '沒有歷史案件。';
        } catch (error) { if (ticket === detailGeneration) $('history').append(safeNode('p', errorText(error))); }
        finally { $('moreHistory').disabled = false; }
    }
    async function loadEvents(ticket = detailGeneration) {
        $('moreEvents').disabled = true;
        try {
            const result = await AdminStore.events(selected.id, eventCursor);
            if (ticket !== detailGeneration || !authorized) return;
            if (!$('events').children.length) $('events').textContent = '';
            for (const row of result.rows) $('events').append(safeNode('p', date(row.at) + ' · ' + (row.actorName ? row.actorName + ' / ' : '') + row.actorUid + '\n' + labels[row.beforeStatus] + ' → ' + labels[row.afterStatus] + '\n備註：' + row.note + '\n結果：' + row.resolution + '\n結案原因：' + row.closeReason + (row.moderation ? '\n帳號處置：' + decisionLabels[row.moderation.kind] + '\n處置原因：' + row.moderation.reason + (row.moderation.kind === 'temporary' ? '\n時長：' + row.moderation.durationSeconds / 3600 + ' 小時' : '') : '')));
            eventCursor = result.cursor; $('moreEvents').hidden = !result.full;
            if (!result.rows.length && !$('events').children.length) $('events').textContent = '尚無處理紀錄。';
        } catch (error) { if (ticket === detailGeneration) $('events').append(safeNode('p', errorText(error))); }
        finally { $('moreEvents').disabled = false; }
    }
    $('process').onsubmit = async event => {
        event.preventDefault(); if (!authorized || $('save').disabled) return;
        const changes = Object.fromEntries(new FormData($('process')));
        if (['upheld','dismissed'].includes(changes.status) && (!changes.resolution.trim() || !changes.closeReason.trim())) { $('detailStatus').textContent = '結案時請填寫處理結果與結案原因。'; return; }
        $('save').disabled = true; $('detailStatus').textContent = '正在保存處理紀錄…';
        const id = selected.id;
        try { await AdminStore.save(id, selected.revision, changes); if (!authorized) return; await openCase(id); $('detailStatus').textContent = '已保存，操作紀錄已同步新增。'; await refresh(); }
        catch (error) { $('detailStatus').textContent = '保存失敗：' + errorText(error); }
        finally { $('save').disabled = false; }
    };
    $('closeDetail').onclick = () => { detailGeneration++; $('detail').close(); };
    $('suspensionDuration').onchange = () => { $('customDuration').hidden = $('suspensionDuration').value !== 'custom'; };
    function prepareDecision(kind) {
        if (!authorized || !selected || $('save').disabled) return;
        const reason = $('disciplineReason').value.trim();
        let durationSeconds = kind === 'temporary' ? Number($('suspensionDuration').value) : 0;
        if (kind === 'temporary' && $('suspensionDuration').value === 'custom') durationSeconds = Number($('durationValue').value) * Number($('durationUnit').value);
        if (!reason || reason.length > 500) { $('detailStatus').textContent = '請填寫 1～500 字處置原因。'; return; }
        if (kind === 'temporary' && (!Number.isInteger(durationSeconds) || durationSeconds < 60 || durationSeconds > 31536000)) { $('detailStatus').textContent = '暫時停權需介於 1 分鐘至 365 天。'; return; }
        pendingDecision = { kind, reason, durationSeconds, caseId: selected.id, revision: selected.revision };
        $('confirmDisciplineText').textContent = '對象：' + selected.opponentName + '\n帳號：' + selected.opponentId + '\n處置：' + decisionLabels[kind] + (kind === 'temporary' ? '\n時長：' + durationSeconds / 3600 + ' 小時' : '') + '\n原因：' + reason;
        $('disciplineSaveStatus').textContent = ''; $('confirmDiscipline').showModal();
    }
    $('temporaryBan').onclick = () => prepareDecision('temporary'); $('permanentBan').onclick = () => prepareDecision('permanent'); $('clearCase').onclick = () => prepareDecision('clear');
    $('cancelDiscipline').onclick = () => { pendingDecision = null; $('confirmDiscipline').close(); };
    $('confirmDiscipline').addEventListener('cancel', event => { if ($('commitDiscipline').disabled) event.preventDefault(); else pendingDecision = null; });
    $('commitDiscipline').onclick = async () => {
        if (!authorized || !pendingDecision || $('commitDiscipline').disabled) return;
        const { caseId, revision, ...decision } = pendingDecision;
        $('commitDiscipline').disabled = $('cancelDiscipline').disabled = true; $('disciplineSaveStatus').textContent = '正在保存處置與通知…';
        try {
            const saved = await AdminStore.save(caseId, revision, { status: decision.kind === 'clear' ? 'dismissed' : 'upheld', internalNote: $('process').elements.internalNote.value, resolution: decision.reason, closeReason: decision.reason }, decision);
            pendingDecision = null; $('confirmDiscipline').close(); if (!authorized) return;
            await openCase(caseId); $('detailStatus').textContent = saved.notified ? '處置已保存，玩家下次登入可查看通知。' : '本案已確認無違規；其他案件的帳號處分維持原狀。'; await refresh();
        } catch (error) { $('disciplineSaveStatus').textContent = '保存失敗：' + errorText(error); }
        finally { $('commitDiscipline').disabled = $('cancelDiscipline').disabled = false; }
    };
    $('detail').addEventListener('cancel', () => detailGeneration++);
    $('moreHistory').onclick = () => loadHistory(); $('moreEvents').onclick = () => loadEvents();
    for (const button of document.querySelectorAll('[data-queue]')) button.onclick = () => {
        if (!authorized || button.disabled) return;
        const queue = button.dataset.queue;
        if (queue === filters.queue) return;
        filters = { ...filters, queue, status: '' }; $('filters').elements.status.value = '';
        $('closedResultFilter').hidden = queue !== 'closed';
        $('queueTitle').textContent = queue === 'closed' ? '已結案' : labels[queue];
        for (const tab of document.querySelectorAll('[data-queue]')) tab.setAttribute('aria-pressed', String(tab.dataset.queue === queue));
        loadPage(true);
    };
    $('filters').onsubmit = event => { event.preventDefault(); const next = Object.fromEntries(new FormData($('filters'))); if (next.from && next.to && next.from > next.to) { $('listStatus').textContent = '起始日期不能晚於結束日期。'; return; } filters = { ...next, queue: filters.queue }; loadPage(true); };
    $('refresh').onclick = refresh;
    $('next').onclick = () => { pageIndex++; loadPage(); }; $('previous').onclick = () => { pageIndex--; loadPage(); };
    function authError(error) {
        if (error.code === 'auth/too-many-requests') return '嘗試次數過多，請稍後再試。';
        if (error.code === 'auth/network-request-failed') return '登入服務連線失敗，請檢查網路後重試。';
        if (error.code === 'auth/operation-not-allowed') return '管理員帳密登入尚未啟用。';
        if (error.code === 'auth/weak-password') return '新密碼不符合要求，請重新設定。';
        return '帳號或密碼不正確，或目前無法完成驗證。';
    }
    $('loginForm').onsubmit = async event => {
        event.preventDefault(); if ($('login').disabled) return;
        $('login').disabled = true; $('notice').textContent = '正在驗證管理員帳號…';
        try { await AdminStore.login($('loginUsername').value,$('loginPassword').value); }
        catch (error) { $('notice').textContent = authError(error); }
        finally { $('login').disabled = false; $('loginPassword').value = ''; }
    };
    $('changePassword').onclick = () => { $('passwordForm').reset(); $('passwordStatus').textContent = ''; $('passwordDialog').showModal(); };
    $('cancelPassword').onclick = () => { if (!$('savePassword').disabled) { $('passwordForm').reset(); $('passwordDialog').close(); } };
    $('passwordDialog').addEventListener('cancel',event=>{ if($('savePassword').disabled)event.preventDefault();else $('passwordForm').reset(); });
    $('passwordForm').onsubmit = async event => {
        event.preventDefault(); if(!authorized || $('savePassword').disabled)return;
        if($('newPassword').value!==$('confirmPassword').value){$('passwordStatus').textContent='兩次新密碼不一致。';return;}
        const ticket=generation;
        $('savePassword').disabled=$('cancelPassword').disabled=true; $('passwordStatus').textContent='正在更新密碼…';
        try {
            await AdminStore.changePassword($('currentPassword').value,$('newPassword').value);
            if(ticket!==generation)return;
            $('passwordForm').reset();$('passwordDialog').close();signedOutMessage='密碼已更新，請使用新密碼重新登入。';await AdminStore.logout();
        }catch(error){if(ticket===generation){$('passwordStatus').textContent=authError(error);$('passwordForm').reset();}}
        finally{$('savePassword').disabled=$('cancelPassword').disabled=false;}
    };
    async function searchPlayers(more=false) {
        if(!authorized)return;
        if(!more){searchTerm=$('playerSearchTerm').value.trim();searchType=$('playerSearchType').value;searchCursor=null;$('playerResults').replaceChildren();}
        const ticket=++searchSequence;$('searchPlayers').disabled=$('morePlayers').disabled=true;$('playerSearchStatus').textContent='正在查詢玩家…';
        try{
            const result=await AdminStore.searchPlayers(searchTerm,searchType,more?searchCursor:null);
            if(ticket!==searchSequence||!authorized)return;
            for(const row of result.rows){const button=safeNode('button',row.displayName+' · '+(labels[row.type]||'無法確認')+'\nUID：'+row.uid);button.type='button';button.onclick=()=>showPlayer(row);$('playerResults').append(button);}
            searchCursor=result.cursor;$('morePlayers').hidden=!result.full;
            $('playerSearchStatus').textContent=$('playerResults').children.length?'點選玩家查看檢舉統計、處分狀態及歷史案件。':'沒有符合條件的玩家。';
        }catch(error){if(ticket===searchSequence)$('playerSearchStatus').textContent=errorText(error);}
        finally{if(ticket===searchSequence){$('searchPlayers').disabled=$('morePlayers').disabled=false;}}
    }
    async function appendPlayerCases(ticket=playerSequence) {
        $('morePlayerCases').disabled=true;
        try{
            const result=await AdminStore.page({opponentId:currentPlayer.uid},playerCaseCursor);
            if(ticket!==playerSequence||!authorized)return;
            for(const row of result.rows){const button=safeNode('button',row.opponentName+' · '+labels[row.reason]+' · '+labels[row.status]+'\n'+date(row.receivedAt));button.className='case-row';button.onclick=()=>openCase(row.id);$('playerCases').append(button);}
            playerCaseCursor=result.cursor;$('morePlayerCases').hidden=!result.full;
            if(!$('playerCases').children.length)$('playerCases').textContent='此識別碼目前沒有檢舉紀錄。';
        }catch(error){if(ticket===playerSequence)$('playerDetailStatus').textContent=errorText(error);}
        finally{$('morePlayerCases').disabled=false;}
    }
    async function showPlayer(row) {
        if(!authorized)return;currentPlayer=row;playerCaseCursor=null;const ticket=++playerSequence;
        $('playerTitle').textContent='玩家紀錄 · '+row.displayName;$('playerDetailStatus').textContent='正在讀取玩家紀錄…';$('playerFacts').replaceChildren();$('playerCounts').replaceChildren();$('playerCases').replaceChildren();$('morePlayerCases').hidden=true;
        $('playerGameData').hidden=true;for(const id of ['gameFacts','gameStats','inventoryFacts'])$(id).replaceChildren();
        if(!$('playerDetail').open)$('playerDetail').showModal();
        try{
            const [counts,restriction,profile]=await Promise.all([AdminStore.counts(row.uid),AdminStore.restriction(row.uid),row.type==='npc'?null:AdminStore.profile(row.uid)]);
            if(ticket!==playerSequence||!authorized)return;
            const expiry=restriction?.kind==='temporary'?restriction.issuedAt.toMillis()+restriction.durationSeconds*1000:null;
            const facts={'玩家名稱':row.displayName,'UID／識別碼':row.uid,'對象分類':labels[row.type]||'無法確認','目前處置':restriction?(decisionLabels[restriction.kind]||restriction.kind)+(expiry?'，至 '+date(expiry):''):'無處分紀錄','處置原因':restriction?.reason||'—'};
            for(const [key,value]of Object.entries(facts))$('playerFacts').append(safeNode('dt',key),safeNode('dd',value));
            renderGameData(profile);
            for(const [name,count]of [['待處理',counts.pending],['調查中',counts.investigating],['已結案',counts.closed]]){const box=document.createElement('div');box.append(safeNode('span',name),safeNode('strong',String(count)));$('playerCounts').append(box);}
            $('playerDetailStatus').textContent='歷史檢舉共 '+counts.total+' 件，成立 '+counts.upheld+' 件，不成立 '+counts.dismissed+' 件。檢舉次數不代表違規成立。';
            await appendPlayerCases(ticket);
        }catch(error){if(ticket===playerSequence)$('playerDetailStatus').textContent=errorText(error);}
    }
    $('playerSearchForm').onsubmit=event=>{event.preventDefault();searchPlayers();};$('morePlayers').onclick=()=>searchPlayers(true);$('morePlayerCases').onclick=()=>appendPlayerCases();
    $('closePlayer').onclick=()=>{playerSequence++;$('playerDetail').close();};$('playerDetail').addEventListener('cancel',()=>playerSequence++);
    $('detail').addEventListener('close',()=>{if(authorized&&$('playerDetail').open&&currentPlayer)showPlayer(currentPlayer);});
    $('logout').onclick = () => AdminStore.logout();
    try {
        AdminStore.init();
        AdminStore.watch(async user => {
            authorized = false; generation++; detailGeneration++; $('workspace').hidden = true;
            appealSequence++;appealDetailSequence++;appealLoaded=false;appealIndex=0;appealCursors=[null];selectedAppeal=null;$('appealDetail').close();$('appealRows').replaceChildren();$('appealFacts').replaceChildren();$('appealEvents').replaceChildren();$('appealProcess').reset();showPane('inboxPanel');
            directorySequence++;directoryIndex=0;directoryCursors=[null];directoryLoaded=false;$('directoryRows').replaceChildren();$('playerTotal').textContent='—';$('inboxPanel').hidden=false;$('directoryPanel').hidden=true;$('showInbox').setAttribute('aria-pressed','true');$('showDirectory').setAttribute('aria-pressed','false');for(const id of ['gameFacts','gameStats','inventoryFacts'])$(id).replaceChildren();$('playerGameData').hidden=true;
            $('cases').replaceChildren(); $('facts').replaceChildren(); $('history').replaceChildren(); $('events').replaceChildren(); $('process').reset(); $('detail').close(); selected = null;
            $('confirmDiscipline').close(); pendingDecision = null;
            searchSequence++;playerSequence++;currentPlayer=null;$('playerDetail').close();$('playerCases').replaceChildren();$('playerFacts').replaceChildren();$('playerCounts').replaceChildren();$('playerResults').replaceChildren();$('passwordForm').reset();$('passwordDialog').close();
            $('loginPanel').hidden = !!user; $('logout').hidden = !user; $('changePassword').hidden=true;
            $('identity').textContent = '管理員專用';
            $('notice').textContent = user ? '正在確認管理權限…' : signedOutMessage || '請使用管理員帳號密碼登入。';if(!user)signedOutMessage='';
            if (!user) return;
            const ticket = generation;
            try {
                const profile = await AdminStore.adminProfile(user.uid);
                if (ticket !== generation) return;
                if (!profile) { $('notice').textContent = '權限不足：請登出並使用指定管理員帳號密碼登入。'; return; }
                authorized = true; $('identity').textContent=profile.displayName||profile.username||'管理員';$('changePassword').hidden=false;$('workspace').hidden = false; $('notice').textContent = '人工審查 · 不依檢舉次數自動處分'; await refresh();
            } catch (error) { if (ticket === generation) $('notice').textContent = errorText(error); }
        });
    } catch (error) { $('notice').textContent = errorText(error); $('login').disabled = true; }
})();
