import { createServer } from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { questions } from '../bank.js'
import { contract, validate } from './model.mjs'

const OWNER = 113508448
const random = () => randomBytes(32).toString('base64url')
const digest = s => createHash('sha256').update(s).digest('base64url')
const byID = new Map(questions.map(q=>[q.id,q]))
const asset = file => readFileSync(new URL(file, import.meta.url))
const assets = new Map([
  ['/theme.js',asset('../theme.js')],['/theme.css',asset('../theme.css')],
  ['/judge.js',asset('judge.js')],['/judge.css',asset('judge.css')]
])
const esc = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const cookie = (name,id,age) => '__Host-'+name+'='+id+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age
function read(req,name) {
  const value=req.headers.cookie?.split(/; */).find(x=>x.startsWith('__Host-'+name+'='))?.split('=')[1]
  return value?.length===43 ? digest(value) : ''
}

class Failure extends Error {
  constructor(status) { super(); this.status=status }
}
function ensure(ok,status=400) { if(!ok) throw new Failure(status) }
async function parse(stream,cap,status) {
  const chunks=[]
  let bytes=0
  for await (const c of stream) {
    bytes+=c.length
    ensure(bytes<=cap,status)
    chunks.push(c)
  }
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) }
  catch { throw new Failure(status===413?400:502) }
}
const format = (v,fields) => v && Object.getPrototypeOf(v)===Object.prototype &&
  Object.keys(v).length===fields.length && fields.every(k=>Object.hasOwn(v,k)&&typeof v[k]==='string')

function html(question,session) {
  const ui=session ?
   '<form autocomplete="off"><label for="answer">你的回答</label>'+
   '<textarea required maxlength="3000" id="answer" spellcheck="false" autocomplete="off"></textarea>'+
   '<p>仅在提交后发送本题和回答给 OpenAI。请勿填写敏感资料。评分仅供练习，不会修改自评记录。</p>'+
   '<button id="submit">提交 AI 判题</button><button type="button" id="logout">退出登录</button></form>' :
   '<p>AI 判题仅限站主。其他访客可返回自习室查看参考答案和自评。</p><button id="login">使用 GitHub 登录</button>'
  return '<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8">'+
   '<meta name="color-scheme" content="dark light"><meta name="theme-color" content="#0c1220">'+
   '<meta name="viewport" content="width=device-width,initial-scale=1"><title>AI 判题 · 面试自习室</title>'+
   '<script src="/theme.js"></script><link rel="stylesheet" href="/judge.css"><link rel="stylesheet" href="/theme.css">'+
   '<script src="/judge.js" defer></script></head><body><main data-id="'+question.id+'" data-csrf="'+(session?.csrf||'')+'">'+
   '<nav><a href="https://timersaver.github.io/agent-interview-practice/">返回自习室</a><button data-theme-switch></button></nav>'+
   '<article><h1>'+esc(question.q)+'</h1><p>追问 · '+esc(question.f)+'</p>'+ui+
   '<p role="status"></p><div id="result"></div></article></main></body></html>'
}

// One loopback process behind TLS. Only quota timestamps go to disk.
export function makeServer(env,{request=fetch,now=Date.now}={}) {
  const {JUDGE_ORIGIN:origin,GITHUB_CLIENT_ID:client,GITHUB_CLIENT_SECRET:secret,OPENAI_API_KEY:key,QUOTA_DB:path}=env
  if(env.JUDGE_ENABLED!=='true'||!client?.trim()||!secret?.trim()||!key?.trim()||
    !path||!isAbsolute(path)||!origin?.startsWith('https://')||new URL(origin).origin!==origin)
    throw Error('Judge disabled or incomplete configuration')
  const callback=origin+'/oauth/callback'
  const db=new DatabaseSync(path)
  db.exec('CREATE TABLE IF NOT EXISTS uses (ts INTEGER NOT NULL)')
  const prune=db.prepare('DELETE FROM uses WHERE ts<=?')
  const reserve=db.prepare('INSERT INTO uses SELECT ? WHERE (SELECT count(*) FROM uses WHERE ts>?)<30 AND (SELECT count(*) FROM uses WHERE ts>?)<4')
  const pending=new Map(), sessions=new Map(), starts=[]
  let busy=false

  async function upstream(url,options,ms=7000) {
    const signal=AbortSignal.timeout(ms)
    try {
      const r=await request(url,{...options,signal,redirect:'error'})
      if(!r.ok) {
        await r.body?.cancel()
        throw new Failure(r.status===429?503:502)
      }
      return await parse(r.body,128*1024,502)
    } catch(e) {
      if(signal.aborted||e.name==='TimeoutError')throw new Failure(504)
      if(e instanceof Failure)throw e
      throw new Failure(502)
    }
  }

  async function handle(req,res) {
    const headers={
      'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      'Strict-Transport-Security':'max-age=31536000',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Opener-Policy':'same-origin',
      'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'
    }
    for(const [k,v] of Object.entries(headers)) res.setHeader(k,v)
    const send=(payload,type='application/json')=>{
      res.setHeader('Content-Type',type+'; charset=utf-8')
      res.end(type==='application/json'?JSON.stringify(payload):payload)
    }
    ensure(req.headers.host===new URL(origin).host && req.url.startsWith('/') && req.url.length<=2048,400)
    const url=new URL(req.url,origin), route=url.pathname, t=now()
    ensure(url.origin===origin)
    const sid=read(req,'judge')
    for(const map of [pending,sessions]) for(const [id,s] of map) if(s.exp<=t)map.delete(id)
    const viewer=sessions.get(sid)
    if(req.method==='GET'){
      if(assets.has(route))return send(assets.get(route),route.endsWith('.js')?'text/javascript':'text/css')
      if(route==='/oauth/callback'){
        const flow=read(req,'flow'), item=pending.get(flow)
        const code=url.searchParams.get('code')
        ensure(item && item.state===url.searchParams.get('state') && code && code.length<512,403)
        pending.delete(flow)
        res.setHeader('Set-Cookie',cookie('flow','',0))
        const token=await upstream('https://github.com/login/oauth/access_token',{
          method:'POST',headers:{Accept:'application/json'},
          body:new URLSearchParams({client_id:client,client_secret:secret,code,redirect_uri:callback,code_verifier:item.verifier})
        })
        ensure(typeof token?.access_token==='string' && token.access_token.length>0,403)
        const user=await upstream('https://api.github.com/user',{headers:{
          Accept:'application/vnd.github+json',Authorization:'Bearer '+token.access_token,'User-Agent':'interview-practice-judge'
        }})
        ensure(user?.id===OWNER,403)
        const id=random()
        sessions.clear()
        sessions.set(digest(id),{owner:user.id,csrf:random(),exp:now()+1800000})
        res.setHeader('Set-Cookie',[cookie('flow','',0),cookie('judge',id,1800)])
        res.writeHead(303,{Location:'/practice/'+item.qid}).end()
        return
      }
      const question=byID.get(/^\/practice\/([a-f0-9]{10})$/.exec(route)?.[1])
      ensure(question,404)
      return send(html(question,viewer?.owner===OWNER?viewer:null),'text/html')
    }

    ensure(req.method==='POST',405)
    ensure(req.headers.origin===origin && (!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin'),403)
    ensure(/^application\/json(?:; *charset=utf-8)?$/i.test(req.headers['content-type']||''),415)
    ensure(!req.headers['content-encoding'] && Number(req.headers['content-length']||0)<=16384,413)
    if(route==='/start'){
      const body=await parse(req,16384,413)
      ensure(format(body,['id']) && byID.has(body.id))
      while(starts.length && starts[0]<=now()-60000)starts.shift()
      ensure(starts.length<12 && pending.size<60,429)
      starts.push(now())
      const flow=random(), state=random(), verifier=random()
      pending.set(digest(flow),{state,verifier,qid:body.id,exp:now()+300000})
      res.setHeader('Set-Cookie',cookie('flow',flow,300))
      const qs=new URLSearchParams({client_id:client,redirect_uri:callback,state,scope:'',
        code_challenge:digest(verifier),code_challenge_method:'S256'})
      return send({url:'https://github.com/login/oauth/authorize?'+qs})
    }
    ensure(viewer?.owner===OWNER,401)
    ensure(req.headers['x-csrf-token']===viewer.csrf,403)
    if(route==='/logout'){
      sessions.delete(sid)
      res.setHeader('Set-Cookie',cookie('judge','',0))
      return send({ok:true})
    }
    ensure(route==='/grade',404)
    const body=await parse(req,16384,413)
    ensure(format(body,['id','answer']) && byID.has(body.id) &&
      body.answer.trim().length && body.answer.length<=3000 && body.answer.isWellFormed() &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body.answer))
    const q=byID.get(body.id), stamp=now()
    ensure(sessions.get(sid)===viewer && viewer.exp>stamp,401)
    ensure(!busy,429)
    prune.run(stamp-86400000)
    ensure(reserve.run(stamp,stamp-86400000,stamp-60000).changes===1,429)
    busy=true
    try {
      const result=await upstream('https://api.openai.com/v1/responses',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify(contract(q,body.answer.trim()))
      },25000)
      ensure(sessions.get(sid)===viewer && viewer.exp>now(),401)
      let value
      try { value=validate(q,result) } catch { throw new Failure(502) }
      send(value)
    } finally { busy=false }
  }
  const server=createServer({maxHeaderSize:8192,headersTimeout:8000,requestTimeout:12000},(req,res)=>{
    handle(req,res).catch(e=>{
      if(res.headersSent)return res.destroy()
      const status=e instanceof Failure?e.status:503
      res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'})
      res.end(status===403?'无权访问或登录已失效。请返回自习室。':'请求未完成，请稍后重试。')
    })
  })
  server.maxConnections=64
  server.setTimeout(35000,s=>s.destroy())
  server.on('close',()=>db.close())
  return server
}

if(import.meta.main) {
  process.umask(0o077)
  makeServer(process.env).listen(8787,'127.0.0.1')
}
