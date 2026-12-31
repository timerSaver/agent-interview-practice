// Local HTTPS bridge. All identity and inference responses are fixtures in this test only.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {once} = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const https = require('node:https')
const http = require('node:http')
;(async()=>{
  const {makeServer}=await import('../server/main.mjs')
  const {questions}=await import('../bank.js')
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'interview-test-'))
  const id=questions[0].id
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{})
  let app, proxy, uid=4, scenario='ok', count=0
  try {
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-subj','/CN=localhost','-keyout','key.pem','-out','cert.pem'],{cwd:dir,stdio:'ignore'})
    proxy=https.createServer({key:fs.readFileSync(dir+'/key.pem'),cert:fs.readFileSync(dir+'/cert.pem')},(req,res)=>{
      const upstream=http.request({host:'127.0.0.1',port:app.address().port,
        path:req.url,method:req.method,headers:req.headers},r=>{
          res.writeHead(r.statusCode,r.headers);r.pipe(res)
        })
      req.pipe(upstream)
    })
    proxy.listen(0,'127.0.0.1')
    await once(proxy,'listening')
    const origin='https://127.0.0.1:'+proxy.address().port
    app=makeServer({JUDGE_ENABLED:'true',JUDGE_ORIGIN:origin,GITHUB_CLIENT_ID:'local',
      GITHUB_CLIENT_SECRET:'local',OPENAI_API_KEY:'local',QUOTA_DB:dir+'/db.sqlite'},{
      request:async url=>{
        if(url==='https://github.com/login/oauth/access_token')return Response.json({access_token:'fixture'})
        if(url==='https://api.github.com/user')return Response.json({id:uid,login:'timerSaver'})
        assert.equal(url,'https://api.openai.com/v1/responses')
        count++
        if(scenario==='error')return Response.json({status:'incomplete'})
        const text=JSON.stringify({first:'hit',second:'miss',design:'partial',check:'hit',
          errors:['<b>fixture</b>'],advice:['检查边界条件']})
        return Response.json({status:'completed',output:[{type:'message',role:'assistant',status:'completed',
          content:[{type:'output_text',text}]}]})
      }
    })
    app.listen(0,'127.0.0.1')
    await once(app,'listening')
    const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:350,height:780}})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(5500)
    await p.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(u.origin===origin)return route.continue()
      if(u.origin==='https://github.com' && u.pathname==='/login/oauth/authorize'){
        const dest=origin+'/oauth/callback?code=fixture&state='+u.searchParams.get('state')
        return route.fulfill({contentType:'text/html',body:'<a id="authorize" href="'+dest+'">test</a>'})
      }
      return route.abort()
    })
    const theme=()=>p.getAttribute('html','data-theme')
    const login=async()=>{
      await p.goto(origin+'/practice/'+id)
      assert.equal(await p.locator('textarea').count(),0)
      await p.click('#login')
      await p.click('#authorize')
    }
    await login()
    await p.getByText('无权访问',{exact:false}).waitFor()
    assert.equal(count,0)
    uid=113508448
    await login()
    await p.waitForSelector('#answer')
    assert.equal(await theme(),'dark')
    await p.click('[data-theme-switch]')
    await p.reload()
    assert.equal(await theme(),'light')
    await p.click('[data-theme-switch]')
    await p.fill('#answer','synthetic-test-123')
    const submit=async expected=>{
      const response=p.waitForResponse(r=>r.url()===origin+'/grade')
      await p.click('#submit')
      assert.equal((await response).status(),expected)
      await p.locator('#submit:enabled').waitFor()
    }
    await submit(200)
    assert.equal(await p.locator('#result h2').count(),5)
    assert.match(await p.innerText('[role=status]'),/60 \/ 100/)
    assert.equal(await p.locator('#result b').count(),0)
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    assert(!await p.evaluate(()=>JSON.stringify(localStorage).includes('synthetic-test-123')))
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/judge.png',fullPage:true})
    scenario='error'
    await submit(502)
    assert.equal(await p.locator('#result h2').count(),0)
    await submit(502);await submit(502);await submit(429)
    assert.match(await p.innerText('[role=status]'),/上限/)
    await p.click('#logout')
    await p.waitForSelector('#login')
    assert.equal(await p.locator('textarea').count(),0)
    assert.deepEqual(errors,[])
    console.log('OK browser: anonymous, wrong ID, owner, themes, score, text safety, failure, quota, logout')
  } finally {
    await browser.close();proxy?.close();app?.close()
    fs.rmSync(dir,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
