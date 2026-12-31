'use strict'
const $ = selector => document.querySelector(selector)
const {id,csrf} = $('main').dataset
const statusLine = $('[role=status]')
const messages = {
  400:'请检查回答和题号。',401:'登录已过期，请刷新后重新登录。',
  403:'授权无效，请重新登录。',413:'回答过长，请精简后重试。',
  429:'正在判题或已达到使用上限，请稍后再试。',
  502:'服务返回异常，没有可用评分。',503:'上游服务繁忙或额度不足，稍后再试。',
  504:'服务超时，本次没有评分。'
}
async function post(path,body) {
  const res=await fetch(path,{method:'POST',body:JSON.stringify(body),
    credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(32000),
    headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}})
  if(!res.ok)throw new Error(messages[res.status]||'请求失败，请稍后再试。')
  return res.json()
}
function run(button,action) {
  button.disabled=true
  action().catch(e=>{
    statusLine.textContent=Object.values(messages).includes(e.message)?e.message:'请求未完成，请稍后重试。'
  }).finally(()=>{button.disabled=false})
}
$('#login')?.addEventListener('click',e=>run(e.target,async()=>{
  location.assign((await post('/start',{id})).url)
}))
$('#logout')?.addEventListener('click',e=>run(e.target,async()=>{
  await post('/logout',{})
  $('#answer').value=''
  $('#result').replaceChildren()
  location.reload()
}))
$('form')?.addEventListener('submit',e=>{
  e.preventDefault()
  if($('#submit').disabled)return
  const answer=$('#answer').value.trim()
  if(!answer){statusLine.textContent='请先写下你的回答。';return}
  const result=$('#result')
  result.replaceChildren()
  statusLine.textContent='正在逐项核对…'
  run($('#submit'),async()=>{
    $('#answer').readOnly=true
    let value
    try {value=await post('/grade',{id,answer})}
    finally {$('#answer').readOnly=false}
    statusLine.textContent='本次评分 '+value.score+' / 100 · AI 可能出错，请结合原文复核。'
    for(const [key,title] of Object.entries({hits:'命中要点',missing:'遗漏与待补全',errors:'事实错误',advice:'改进建议',example:'示范答案'})){
      const h=document.createElement('h2'), ul=document.createElement('ul')
      h.textContent=title
      for(const item of value[key].length?value[key]:['无']){
        const line=document.createElement('li')
        line.textContent=item
        ul.append(line)
      }
      result.append(h,ul)
    }
  })
})
window.addEventListener('pagehide',()=>{
  if($('#answer'))$('#answer').value=''
  $('#result').replaceChildren()
  statusLine.textContent=''
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
