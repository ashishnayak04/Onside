import assert from "node:assert/strict";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:14200";
let r = await fetch(origin + "/api/fixtures");
assert.equal(r.status,200);
let data = await r.json();
assert.ok(data.matches.some(m => m.home_team_name === "Demo Rovers" && m.predicted_outcome === "home_win"));
for(const [path,method] of [["/api/bets","GET"],["/api/bets","POST"],["/api/pipeline","GET"],["/api/pipeline/run","POST"],["/api/matches/33333333-3333-3333-3333-333333333333/odds","PATCH"]]){
  r=await fetch(origin+path,{method});assert.equal(r.status,401,path);
}
r=await fetch(origin+"/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"fixture@example.invalid",password:"temporary-fixture-not-real"})});
assert.equal(r.status,200);const cookie=r.headers.get("set-cookie").split(";")[0];
r=await fetch(origin+"/api/pipeline/run",{method:"POST",headers:{cookie,origin:"https://other.example"}});assert.equal(r.status,403);
r=await fetch(origin+"/api/pipeline/run",{method:"POST",headers:{cookie,origin}});assert.equal(r.status,503);
r=await fetch(origin+"/api/auth/me",{headers:{cookie}});assert.equal(r.status,200);
r=await fetch(origin+"/api/auth/logout",{method:"POST",headers:{cookie,origin}});assert.equal(r.status,200);
console.log("HTTP fixture, private endpoint, auth, cross-origin and disabled pipeline tests passed.");
