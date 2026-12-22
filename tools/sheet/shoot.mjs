// Contact sheets of every drawn movement: node tools/sheet/shoot.mjs <out-dir> [from]
import puppeteer from "puppeteer-core";
const out=process.argv[2];
const b=await puppeteer.launch({executablePath:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true});
const p=await b.newPage();p.on("pageerror",e=>console.log(e.message));
await p.setViewport({width:1560,height:900});
for(let f=0;;f+=40){await p.goto(`http://localhost:5181/tools/sheet/moves.html?from=${f}&n=40`,{waitUntil:"networkidle0"});const t=await p.evaluate(()=>window.total);await p.screenshot({path:`${out}/m${f/40}.png`,fullPage:true});if(f+40>=t){console.log(t);break;}}
await b.close();
