const test=require("node:test");
const assert=require("node:assert/strict");
const {featureForPath,update,enforce}=require("../src/features");
const mongoose=require("mongoose");
test("feature rules protect public operations without locking admin access",()=>{
  for(const [path,key] of [["/api/auth/phone/verify","phoneLogin"],["/api/watch-party","watchTogether"],["/api/watch-party/rooms/example","watchTogether"],["/api/auth/google","googleLogin"],["/api/movies/embed/tv/1/1/1","playback"],["/api/auth/favorites/toggle","favorites"],["/api/ads/player/active","ads"]]) assert.equal(featureForPath(path),key);
  for(const path of ["/api/watch-party-extra","/api/admin/features","/api/auth/admin/login","/api/auth/logout","/api/ads/admin/ads"]) assert.equal(featureForPath(path),null);
});
test("settings reject unknown keys and nonboolean values before database access",async()=>{
  for(const req of [{params:{key:"adminLogin"},body:{enabled:false}},{params:{key:"ads"},body:{enabled:"false"}},{params:{key:"ads"},body:{enabled:true,role:"admin"}}]){
    let status;await update(req,{status(n){status=n;return this;},json(){}},()=>assert.fail("unexpected next"));assert.equal(status,400);
  }
});
test("disabled features block requests, enabled features continue, database errors fail closed",async(t)=>{
  const model=mongoose.model("Feature");
  let enabled=false;
  t.mock.method(model,"findById",()=>({lean:async()=>({enabled})}));
  let status,nextCalls=0;
  const res={status(n){status=n;return this;},json(body){assert.equal(body.code,"FEATURE_DISABLED");}};
  await enforce({path:"/api/auth/phone/request"},res,()=>nextCalls++);
  assert.equal(status,403);assert.equal(nextCalls,0);
  enabled=true;await enforce({path:"/api/auth/phone/request"},res,()=>nextCalls++);assert.equal(nextCalls,1);
  t.mock.method(model,"findById",()=>({lean:async()=>{throw Error("unavailable");}}));
  await enforce({path:"/api/auth/phone/request"},res,error=>assert.equal(error.message,"unavailable"));
});
