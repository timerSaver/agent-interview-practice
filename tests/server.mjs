import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import http from 'node:http'
import {createHash} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {makeServer} from '../server/main.mjs'
import {questions} from '../bank.js'

const origin='https://judge.example.org'
const id=questions[0].id, answer='synthetic test input'
const config={JUDGE_ENABLED:'true',JUDGE_ORIGIN:origin,GITHUB_CLIENT_ID:'fixture',
  GITHUB_CLIENT_SECRET:'fixture',OPENAI_API_KEY:'fixture'}
const valid={first:'hit',second:'partial',design:'miss',check:'hit',errors:[],advice:['补充核验边界']}
function directory(t){
  const dir=mkdtempSync(join(tmpdir(),'judge-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return join(dir,'uses.sqlite')
}
function fixture(){
  const f={uid:113508448,now:Date.now(),models:0,auth:0,scenario:'ok'}
  f.request=async (url,opts)=>{
    assert.equal(opts.redirect,'error')
    assert(opts.signal instanceof AbortSignal)
    if(url==='https://github.com/login/oauth/access_token'){
      f.auth++
      f.challenge=createHash('sha256').update(opts.body.get('code_verifier')).digest('base64url')
      return Response.json({access_token:'fixture'})
    }
    if(url==='https://api.github.com/user'){
      assert.equal(opts.headers.Authorization,'Bearer fixture')
      return Response.json({id:f.uid,login:'timerSaver'})
    }
    assert.equal(url,'https://api.openai.com/v1/responses')
    const v=JSON.parse(opts.body)
    assert.equal(v.store,false)
    assert.equal(v.model,'gpt-6-luna')
    assert.equal(v.text.format.strict,true)
    assert.equal(v.tools,undefined)
    assert.equal(JSON.parse(v.input).question,questions[0].q)
    f.models++
    if(f.scenario==='timeout')throw new DOMException('','TimeoutError')
    if(f.scenario==='limit')return new Response(null,{status:429})
    if(f.scenario==='busy')await new Promise(r=>{f.release=r})
    const text=JSON.stringify(f.scenario==='bad'?{...valid,first:100}:valid)
    return Response.json({status:f.scenario==='short'?'incomplete':'completed',
      output:[{type:'message',status:'completed',role:'assistant',content:[{type:f.scenario==='refusal'?'refusal':'output_text',text}]}]})
  }
  return f
}

async function setup(t,path=directory(t)) {
  const f=fixture()
  const server=makeServer({...config,QUOTA_DB:path},{request:f.request,now:()=>f.now})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  f.call=(path,payload,cookie='',headers={})=>new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port:server.address().port,path,method:payload?'POST':'GET',
      headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie,'Content-Type':'application/json',...headers}},res=>{
      let body=''
      res.setEncoding('utf8').on('data',v=>body+=v).on('end',()=>resolve({code:res.statusCode,h:res.headers,body}))
    })
    req.on('error',reject)
    req.end(payload?JSON.stringify(payload):null)
  })
  f.start=async()=>{
    const start=await f.call('/start',{id})
    assert.equal(start.code,200)
    const url=new URL(JSON.parse(start.body).url)
    assert.equal(url.origin,'https://github.com')
    assert.equal(url.searchParams.get('code_challenge_method'),'S256')
    assert(!url.searchParams.get('scope'))
    const flow=start.h['set-cookie'][0].split(';')[0]
    const path='/oauth/callback?code=fixture&state='+url.searchParams.get('state')
    return {flow,path,challenge:url.searchParams.get('code_challenge')}
  }
  f.login=async()=>{
    const {flow,path,challenge}=await f.start()
    const logged=await f.call(path,null,flow)
    assert.equal(logged.code,303)
    assert.equal(f.challenge,challenge)
    assert.equal(logged.h.location,'/practice/'+id)
    const session=logged.h['set-cookie'][1]
    assert.match(session,/__Host-judge=.*Secure; HttpOnly; SameSite=Lax/)
    f.cookie=session.split(';')[0]
    const page=await f.call(logged.h.location,null,f.cookie)
    assert.equal(page.h['cache-control'],'no-store')
    f.csrf=/data-csrf="([^"]+)"/.exec(page.body)[1]
  }
  f.post=(payload={id,answer},headers={},path='/grade')=>f.call(path,payload,f.cookie,{'X-CSRF-Token':f.csrf,...headers})
  return f
}

test('disabled by default, no plaintext origin or missing credential',()=>{
  for(const change of [{JUDGE_ENABLED:'false'},{JUDGE_ORIGIN:'http://localhost'},{OPENAI_API_KEY:''}, {GITHUB_CLIENT_SECRET:''}]){
    assert.throws(()=>makeServer({...config,QUOTA_DB:'/unused',...change}),/disabled/)
  }
})
test('anonymous, invalid state, foreign ID with matching login, expired and replayed flows',async t=>{
  const f=await setup(t)
  assert.equal((await f.call('/grade',{id,answer})).code,401)
  assert(!((await f.call('/practice/'+id)).body.includes('textarea')))
  const {flow,path}=await f.start()
  assert.equal((await f.call(path,null)).code,403)
  assert.equal((await f.call(path+'x',null,flow)).code,403)
  f.uid=7
  assert.equal((await f.call(path,null,flow)).code,403)
  assert.equal((await f.call(path,null,flow)).code,403)
  const expired=await f.start()
  f.now+=300001
  assert.equal((await f.call(expired.path,null,expired.flow)).code,403)
  assert.equal(f.auth,1);assert.equal(f.models,0)
})
test('owner, CSRF, origin, schema, payload bounds, score, logout and expiry',async t=>{
  const f=await setup(t);await f.login()
  for(const headers of [{Origin:'https://example.org'},{'X-CSRF-Token':'bad'},{'Sec-Fetch-Site':'cross-site'}]) {
    const r=await f.post(undefined,headers)
    assert.equal(r.code,403);assert.equal(r.h['access-control-allow-origin'],undefined)
  }
  assert.equal((await f.post(undefined,{'Content-Type':'text/plain'})).code,415)
  for(const body of [{id,answer:' '},{id,answer,model:'extra'},{id:'bad',answer},{id,answer:'x'.repeat(3001)}])
    assert.equal((await f.post(body)).code,400)
  assert.equal((await f.post({id,answer:'x'.repeat(17500)})).code,413)
  const r=await f.post()
  assert.equal(r.code,200);assert.equal(f.models,1)
  assert(!r.body.includes(answer));assert.equal(JSON.parse(r.body).score,65)
  assert.equal((await f.post({}, {}, '/logout')).code,200)
  assert.equal((await f.post()).code,401)
  await f.login();f.now+=1800001;assert.equal((await f.post()).code,401)
})
test('upstream failure, invalid output and refusal never return a score',async t=>{
  const f=await setup(t);await f.login()
  for(const [scenario,expected] of Object.entries({bad:502,limit:503,short:502,timeout:504,refusal:502})){
    f.scenario=scenario;f.now+=61000
    const r=await f.post();assert.equal(r.code,expected)
    assert(!r.body.includes('score'))
  }
})
test('one model in flight, persistent rolling minute and day limits even across re-login and restart',async t=>{
  const path=directory(t)
  const f=await setup(t,path);await f.login()
  f.scenario='busy'
  const job=f.post()
  while(!f.release)await new Promise(r=>setTimeout(r,5))
  assert.equal((await f.post()).code,429)
  f.release();assert.equal((await job).code,200);f.scenario='ok'
  for(let i=1;i<30;i++){
    if(i%4===0){assert.equal((await f.post()).code,429);f.now+=61000}
    assert.equal((await f.post()).code,200)
  }
  const g=await setup(t,path);g.now=f.now+61000;await g.login()
  assert.equal((await g.post()).code,429)
  g.now+=86400001;await g.login()
  assert.equal((await g.post()).code,200)
})
