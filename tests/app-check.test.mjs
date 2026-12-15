import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../store.js',import.meta.url),'utf8');
function setup(config){const activations=[];let initialized=0;function appCheck(){return{activate:(...args)=>activations.push(args)};}appCheck.ReCaptchaEnterpriseProvider=class{constructor(key){this.siteKey=key;}};const firebase={initializeApp(){initialized++;},auth:()=>({}),firestore:()=>({}),appCheck};const window={NEONCARD_ADMIN_CONFIG:{firebase:{},emulator:false,...config}};vm.runInNewContext(source,{window,firebase,location:{hostname:'neoncardmanager.netlify.app'}});return{init:()=>window.AdminStore.init(),activations,initialized:()=>initialized};}
test('正式後台使用Enterprise公開key並開啟自動更新',()=>{const s=setup({appCheckProvider:'recaptcha-enterprise',appCheckSiteKey:'public-test-key'});s.init();assert.equal(s.activations[0][0].siteKey,'public-test-key');assert.equal(s.activations[0][1],true);});
test('保留既有v3 provider相容',()=>{const s=setup({appCheckProvider:'recaptcha-v3',appCheckSiteKey:'public-legacy-key'});s.init();assert.equal(s.activations[0][0],'public-legacy-key');});
test('缺少公開key或不支援provider時拒絕初始化',()=>{for(const config of [{appCheckSiteKey:''},{appCheckProvider:'unknown',appCheckSiteKey:'key'}]){const s=setup(config);assert.throws(s.init);assert.equal(s.initialized(),0);}});
