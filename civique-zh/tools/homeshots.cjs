const http=require('http'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const SITE=process.argv[2], OUT=process.argv[3];
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';let f=path.join(SITE,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('no');}res.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);});
srv.listen(0,async()=>{const port=srv.address().port,b=await chromium.launch();
 for(const lv of ['','csp','cr','nat']){
  const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,colorScheme:'light'});const pg=await ctx.newPage();
  await pg.goto(`http://127.0.0.1:${port}/`);await pg.waitForSelector('[data-a="target"]');await pg.waitForTimeout(800);
  if(lv){await pg.click(`[data-a="target"][data-v="${lv}"]`);await pg.waitForTimeout(600);try{await pg.click('[data-a="date-none"]',{timeout:1500});}catch(e){} await pg.waitForTimeout(500);await pg.evaluate(()=>window.scrollTo(0,0));await pg.waitForTimeout(300);}
  await pg.screenshot({path:`${OUT}/home${lv?'-'+lv:''}.jpg`,type:'jpeg',quality:82});await ctx.close();}
 await b.close();srv.close();});
