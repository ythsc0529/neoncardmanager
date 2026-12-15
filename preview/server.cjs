// Local-only backend preview. The production build never copies this server.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),sdk=['firebase-app-compat.js','firebase-auth-compat.js','firebase-firestore-compat.js'];
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:4175');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/preview/report-admin.html'||url.pathname==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    if(url.searchParams.has('mobile')){res.end('<!doctype html><html><body style="margin:0;background:#ccc;display:grid;justify-content:center"><iframe title="390px backend preview" src="/preview/report-admin.html" style="width:390px;height:844px;border:0"></iframe></body></html>');return;}
    let html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<head>','<head><base href="/">').replace(/<script src="https:[^"]+"><\/script>/g,'');
    html=html.replace('<script src="config.js"></script>',sdk.map(name=>'<script src="/preview/report-sdk/'+name+'"></script>').join('')+'<script>window.NEONCARD_ADMIN_CONFIG={firebase:{apiKey:"demo-key",projectId:"demo-neoncard-reporting",authDomain:"demo-neoncard-reporting.firebaseapp.com"},emulator:true};</script>');res.end(html);return;
  }
  const name=url.pathname.slice(1);
  if(['admin.js','store.js','admin.css'].includes(name)){res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(path.join(root,name)));return;}
  if(url.pathname.startsWith('/preview/report-sdk/')&&sdk.includes(path.basename(url.pathname))){res.setHeader('Content-Type','application/javascript');res.end(fs.readFileSync(path.join(root,'node_modules/firebase',path.basename(url.pathname))));return;}
  res.writeHead(404);res.end('Not found');
}).listen(4175,'127.0.0.1',()=>console.log('Local backend preview: http://127.0.0.1:4175/preview/report-admin.html'));
