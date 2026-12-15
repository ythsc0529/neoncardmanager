// Passwords arrive through stdin, remain in memory, and are never logged or saved.
// This tool is deliberately fixed to the localhost demo emulators.
const readline = require('node:readline');
const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDocs,collection,query,where}=require('firebase/firestore');
if(process.stdin.isTTY)process.stdin.setRawMode(true);
const input=readline.createInterface({input:process.stdin,terminal:false});
input.once('line',async line=>{
  input.close();let env;
  try{
    const accounts=JSON.parse(line);
    if(!Array.isArray(accounts)||accounts.length>10)throw Error('Invalid account input');
    env=await initializeTestEnvironment({projectId:'demo-neoncard-reporting',firestore:{host:'127.0.0.1',port:8085}});
    const configured=[];
    for(const account of accounts){
      const username=String(account.username||'').trim().toLowerCase(),displayName=String(account.displayName||'').trim();
      if(!/^[a-z0-9_]{3,40}$/.test(username)||!displayName||displayName.length>80||typeof account.password!=='string'||account.password.length<6||account.password.length>128)throw Error('Invalid account input');
      const email=username+'@admin.neoncard.invalid';let previousUid;
      await env.withSecurityRulesDisabled(async ctx=>{previousUid=(await getDocs(query(collection(ctx.firestore(),'reportAdmins'),where('username','==',username)))).docs[0]?.id;});
      const response=await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:account.password,returnSecureToken:true})});
      const result=await response.json();let uid=result.localId;
      if(!response.ok){
        if(result.error?.message!=='EMAIL_EXISTS')throw Error('Local account creation failed');
        uid=previousUid;
        if(!uid){const auth=await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:account.password,returnSecureToken:true})});if(!auth.ok)throw Error('Existing account requires manual verification');uid=(await auth.json()).localId;}
      }
      await env.withSecurityRulesDisabled(async ctx=>{
        await setDoc(doc(ctx.firestore(),'reportAdmins',uid),{enabled:true,username,displayName});
        if(previousUid&&previousUid!==uid)await setDoc(doc(ctx.firestore(),'reportAdmins',previousUid),{enabled:false},{merge:true});
      });
      configured.push(username);account.password='';
    }
    console.log(JSON.stringify({configured,savedPasswords:false,productionTouched:false}));
  }catch{console.error('Local admin setup failed. No credentials were written to source or logs.');process.exitCode=1;}
  finally{line='';await env?.cleanup();if(process.stdin.isTTY)process.stdin.setRawMode(false);process.stdin.pause();}
});
