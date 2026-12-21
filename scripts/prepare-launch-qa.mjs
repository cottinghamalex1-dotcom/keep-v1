// QA-only build. Never merge this branch into main.
import fs from "node:fs";
import path from "node:path";
const qaBranch="keep-launch-qa-app";
const kitBranch="keep-creation-kit-integrated-qa";
const branch=process.env.VERCEL_GIT_COMMIT_REF;
const kitPreview=branch===kitBranch;
if(process.env.VERCEL_ENV!=="preview" || (branch!==qaBranch&&!kitPreview)) throw new Error("Launch QA must build only on its assigned preview branch.");
const host=process.env.VERCEL_URL;
if(!host || !/^keep-v1-[a-z0-9-]+-keep23\.vercel\.app$/.test(host) || ["keep-v1-keep23.vercel.app","keep-v1-git-main-keep23.vercel.app"].includes(host)) throw new Error("Missing isolated preview URL.");
// Vercel deployment URLs are immutable snapshots. Generated customer-facing
// links must use the branch alias so they resolve to the newest QA build.
const baselineOrigin="https://keep-v1-git-keep-launch-qa-app-keep23.vercel.app";
const origin=kitPreview?"https://keep-v1-git-keep-creation-kit-integrated-qa-keep23.vercel.app":baselineOrigin;
const prodRef="lwkzhpwugtosbidxvdcr";
const qaRef="fypbcagmxsxghsuurpeg";
const prodKey="sb_publishable_K8_SWJByLhV78h7gY4NySw_4sgjEVTi";
const knownKitPreviewKey="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
const qaKey=kitPreview?knownKitPreviewKey:process.env.VITE_KEEP_QA_PUBLISHABLE_KEY;
if (!qaKey || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(qaKey)) throw new Error("Missing sandbox publishable key.");
const previousQaKey="sb_publishable_G8YT9GP-7dNJ_md8WVwTKg_QJwJqOPF";
const prodHosts=["app.mykeepcard.com","open.mykeepcard.com","admin.mykeepcard.com","mykeepcard.com","keep-v1.vercel.app","keep-v1-keep23.vercel.app","keep-v1-git-main-keep23.vercel.app"];
for(const [name,value] of Object.entries(process.env)){
 if(name.startsWith("VITE_") && (value?.includes(prodRef)||value?.includes(prodKey)||prodHosts.some(h=>value?.includes(h)))) throw new Error("Production frontend env rejected: "+name);
}
function translate(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const f=path.join(dir,entry.name);
  if(entry.isDirectory()){translate(f);continue}
  if(!/\.(tsx?|jsx?|css|html|json|mjs|svg|txt|xml|webmanifest)$/.test(f))continue;
  let content=fs.readFileSync(f,"utf8"), before=content;
  content=content.replaceAll(prodRef,qaRef).replaceAll(prodKey,qaKey).replaceAll(previousQaKey,qaKey);
  for(const h of prodHosts)content=content.replaceAll("https://"+h,origin).replaceAll("http://"+h,origin);
  // Only the isolated preview can be used for product links; don't redirect into live support.
  content=content.replaceAll("@mykeepcard.com","@example.invalid");
  if(kitPreview){
   content=content.replaceAll(baselineOrigin,origin)
    .replaceAll("/functions/v1/keep-stripe-commerce","/functions/v1/keep-kit-qa-commerce-dark")
    .replaceAll("import.meta.env.VITE_KEEP_QA_CREATION_KIT_UI","false")
    .replaceAll("import.meta.env.VITE_KEEP_QA_CREATION_METRICS","false")
    .replaceAll("import.meta.env.VITE_KEEP_ADMIN_KIT_METRICS","false");
   if(content.includes("/functions/v1/keep-stripe-commerce")||content.includes(baselineOrigin))throw new Error("Baseline commerce or alias remains in "+f);
  }
  if(prodHosts.some(h=>content.includes("https://"+h)||content.includes("http://"+h)))throw new Error("Production origin remains in "+f);
  if(content.includes(prodRef)||content.includes(prodKey))throw new Error("Production backend reference remains in "+f);
  if(before!==content)fs.writeFileSync(f,content);
 }
}
translate("src");translate("public");
console.log("Launch QA endpoints isolated; production deployment prohibited.");
