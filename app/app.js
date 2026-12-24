const $ = s => document.querySelector(s)
const main = $('main'), key = 'leaf-study-v1'
const icons = {
 settings:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 v:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 t:'M2 5h13M8 2v3M5 8q2 5 7 7M12 5Q11 13 3 17M12 21l5-12 5 12m-8-4h6',
 star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
 sound:'M11 4L5 9H2v6h3l6 5ZM15 8q4 4 0 8m3-11q7 7 0 14',
 arrow:'M3 12h17m-6-6 6 6-6 6'
}
function icon(name,fill=false){
 return `<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="${fill?'currentColor':'none'}" aria-hidden="true"><path d="${icons[name]}"/></svg>`
}
$('#settings').innerHTML=icon('settings')
$('#settings').onclick=()=>$('dialog').showModal()
const engine=FSRS.fsrs({request_retention:.9})
const titles={v:'单词背诵',t:'翻译练习'}
const day=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')
const today=()=>day(new Date())
let db=JSON.parse(localStorage.getItem(key)||'{"cards":{},"stars":{},"days":{},"reverse":false}')
function save(){
 try{localStorage.setItem(key,JSON.stringify(db))}
 catch{alert('浏览器无法保存进度，请先导出备份。')}
}
let courses
try {
 courses=await (await fetch('data/courses.json')).json()
} catch {
 main.textContent='题库加载失败，请通过网站打开或刷新重试。'
 throw Error('Cannot load courses')
}
const cards=courses.flatMap(course=>course.cards.map(c=>({...c,course})))
const due=c=>!db.cards[c.id]||Date.parse(db.cards[c.id].due)<=Date.now()
const pending=()=>cards.filter(due).sort((a,b)=>(Date.parse(db.cards[a.id]?.due)||Infinity)-(Date.parse(db.cards[b.id]?.due)||Infinity))
const source=c=>`<a class="meta" target="_blank" rel="noopener" href="${c.course.url}#l${c.lesson}">${c.course.day} · 第 ${c.lesson} 课 ↗</a>`
const star=c=>`<button aria-label="收藏" aria-pressed="${!!db.stars[c.id]}" data-star="${c.id}">${icon('star',db.stars[c.id])}</button>`
const audio=text=>`<button aria-label="朗读英文" data-say="${encodeURIComponent(text)}">${icon('sound')}</button>`
const esc=s=>s.replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
const numWords={zero:'0',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',ten:'10',eleven:'11',twelve:'12'}
const canon=w=>numWords[w]||w
function tokenize(text){
 const re=/[A-Za-z0-9]+(?:['’‘`-][A-Za-z0-9]+)*/g,tokens=[]
 let lead='',last=0,m
 while((m=re.exec(text))){
  if(!tokens.length)lead=text.slice(0,m.index)
  else tokens.at(-1).after=text.slice(last,m.index)
  const raw=m[0],norm=raw.toLowerCase().replace(/[’‘`]/g,"'")
  tokens.push({raw,norm,after:''})
  last=m.index+raw.length
 }
 if(tokens.length)tokens.at(-1).after=text.slice(last)
 else lead=text
 return {lead,tokens}
}
function isWordEqual(a,b){
 return a===b||canon(a)===canon(b)||(a==="can't"&&b==='cannot')||(a==='cannot'&&b==="can't")
}
function isContraction(short,w1,w2){
 if(short==="won't")return w1==='will'&&w2==='not'
 if(short==="can't")return w1==='can'&&w2==='not'
 if(short==="shan't")return w1==='shall'&&w2==='not'
 if(short==="let's")return w1==='let'&&w2==='us'
 if(short.endsWith("n't")&&w2==='not')return short.slice(0,-3)===w1
 const i=short.indexOf("'")
 if(i<1)return false
 const base=short.slice(0,i),suf=short.slice(i)
 if(base!==w1)return false
 if(suf==="'m")return w2==='am'
 if(suf==="'re")return w2==='are'
 if(suf==="'ve")return w2==='have'
 if(suf==="'ll")return w2==='will'
 if(suf==="'d")return w2==='would'||w2==='had'
 if(suf==="'s")return ['he','she','it','that','there','here','what','who','where','how'].includes(base)&&(w2==='is'||w2==='has')
 return false
}
function editDist(a,b){
 const m=a.length,n=b.length
 const d=Array.from({length:m+1},(_,i)=>Array.from({length:n+1},(_,j)=>i?j?0:i:j))
 for(let i=1;i<=m;i++)for(let j=1;j<=n;j++){
  d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1))
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1)
 }
 return d[m][n]
}
function sameStem(a,b){
 const [s,l]=a.length<=b.length?[a,b]:[b,a]
 if(s.length<3)return false
 if(l.startsWith(s)&&/^(s|es|d|ed|ing|er|est|ly)$/.test(l.slice(s.length)))return true
 if(s.endsWith('e')&&l.startsWith(s.slice(0,-1))&&/^(ing|ed|er|est)$/.test(l.slice(s.length-1)))return true
 if(s.endsWith('y')&&l.startsWith(s.slice(0,-1))&&/^(ies|ied|ier|iest|ily)$/.test(l.slice(s.length-1)))return true
 if(l.length===s.length+4&&l.startsWith(s)&&l[s.length]===s.at(-1)&&l.endsWith('ing'))return true
 if(l.length===s.length+3&&l.startsWith(s)&&l[s.length]===s.at(-1)&&l.endsWith('ed'))return true
 return false
}
function isSpellClose(a,b){
 if(a===b)return false
 const na=a.replace(/'/g,''),nb=b.replace(/'/g,'')
 if(a.includes("'")||b.includes("'"))return na===nb&&na.length>=2
 if(sameStem(a,b))return true
 const min=Math.min(a.length,b.length),max=Math.max(a.length,b.length)
 if(max-min>2||min<4)return false
 const dist=editDist(a,b)
 if(min===4)return dist===1&&[...a].sort().join('')===[...b].sort().join('')
 return dist===1||(min>=7&&dist<=2)
}
function isCompoundClose(comp,w1,w2){
 const p=comp.split('-')
 return p.length===2&&(isWordEqual(w1,p[0])||isSpellClose(w1,p[0]))&&(isWordEqual(w2,p[1])||isSpellClose(w2,p[1]))
}
function paintTokens(lead,tokens,gaps=new Map()){
 let out=esc(lead)
 for(let i=0;i<tokens.length;i++){
  if(gaps.has(i)){
   if(out&&!/\s$/.test(out))out+=' '
   out+=`<span class="gap" title="漏写：${esc(gaps.get(i))}" aria-label="漏写"></span>`
  }
  const tok=tokens[i]
  if(!tok.tag){out+=esc(tok.raw)+esc(tok.after);continue}
  let group=esc(tok.raw)
  while(i+1<tokens.length&&tokens[i+1].tag===tok.tag&&!gaps.has(i+1)&&/^[ \t]+$/.test(tokens[i].after)){
   group+=esc(tokens[i].after)+esc(tokens[i+1].raw);i++
  }
  out+=`<mark class="${tok.tag}">${group}</mark>${esc(tokens[i].after)}`
 }
 if(gaps.has(tokens.length)){
  if(out&&!/\s$/.test(out))out+=' '
  out+=`<span class="gap" title="漏写：${esc(gaps.get(tokens.length))}" aria-label="漏写"></span>`
 }
 return out
}
function compareTranslation(input,ref){
 const u=tokenize(input.trim()),r=tokenize(ref),U=u.tokens,R=r.tokens,m=U.length,n=R.length
 const dp=Array.from({length:m+1},()=>Array(n+1).fill(0)),step=Array.from({length:m+1},()=>Array(n+1))
 for(let i=m;i>=0;i--)for(let j=n;j>=0;j--){
  if(i===m&&j===n)continue
  let best={cost:Infinity}
  const pick=cand=>{if(cand.cost<best.cost)best=cand}
  if(i<m&&j<n&&isWordEqual(U[i].norm,R[j].norm))pick({cost:dp[i+1][j+1],type:'ok',du:1,dr:1})
  if(i<m&&j+1<n&&isContraction(U[i].norm,R[j].norm,R[j+1].norm))pick({cost:.05+dp[i+1][j+2],type:'ok',du:1,dr:2})
  if(i+1<m&&j<n&&isContraction(R[j].norm,U[i].norm,U[i+1].norm))pick({cost:.05+dp[i+2][j+1],type:'ok',du:2,dr:1})
  if(i+1<m&&j<n&&R[j].norm.includes('-')&&isCompoundClose(R[j].norm,U[i].norm,U[i+1].norm))pick({cost:.35+dp[i+2][j+1],type:'spell',du:2,dr:1})
  if(i<m&&j+1<n&&U[i].norm.includes('-')&&isCompoundClose(U[i].norm,R[j].norm,R[j+1].norm))pick({cost:.35+dp[i+1][j+2],type:'spell',du:1,dr:2})
  if(i<m&&j<n&&isSpellClose(U[i].norm,R[j].norm))pick({cost:.45+dp[i+1][j+1],type:'spell',du:1,dr:1})
  if(j<n)pick({cost:1+dp[i][j+1],type:'diff',du:0,dr:1})
  if(i<m)pick({cost:1+dp[i+1][j],type:'diff',du:1,dr:0})
  dp[i][j]=best.cost;step[i][j]=best
 }
 const segs=[];let i=0,j=0
 while(i<m||j<n){
  const s=step[i][j],uSlice=U.slice(i,i+s.du),rSlice=R.slice(j,j+s.dr)
  if(s.type==='diff'&&segs.at(-1)?.type==='diff'){
   segs.at(-1).u.push(...uSlice);segs.at(-1).r.push(...rSlice)
  }else segs.push({type:s.type,u:uSlice,r:rSlice,uAt:i})
  i+=s.du;j+=s.dr
 }
 const gaps=new Map()
 let okRef=0,spellRef=0,spells=0,hasMiss=false,hasFix=false,hasGap=false
 for(const seg of segs){
  if(seg.type==='ok')okRef+=seg.r.length
  else if(seg.type==='spell'){
   spellRef+=seg.r.length;spells++
   seg.u.forEach(t=>t.tag='spell');seg.r.forEach(t=>t.tag='spell')
  }else if(!seg.u.length&&seg.r.length){
   hasGap=hasFix=true
   gaps.set(seg.uAt,seg.r.map(t=>t.raw).join(' '))
   seg.r.forEach(t=>t.tag='fix')
  }else{
   if(seg.u.length){hasMiss=true;seg.u.forEach(t=>t.tag='miss')}
   if(seg.r.length){hasFix=true;seg.r.forEach(t=>t.tag='fix')}
  }
 }
 const normAll=s=>s.trim().replace(/[’‘`]/g,"'").replace(/\s+/g,' ')
 const allWordsOk=okRef===n&&!hasMiss&&!hasFix&&!hasGap&&!spells
 const exact=allWordsOk&&normAll(input)===normAll(ref)
 const hasVariant=allWordsOk&&segs.some(s=>s.u.length!==s.r.length||s.u[0]?.norm!==s.r[0]?.norm)
 const sameCase=allWordsOk&&segs.every(s=>s.u.length!==s.r.length||s.u[0]?.raw.replace(/[’‘`]/g,"'")===s.r[0]?.raw.replace(/[’‘`]/g,"'"))
 const endPunc=s=>/[.?!]$/.exec(s.trim())?.[0]||''
 const needPuncOrCase=allWordsOk&&!exact&&(!sameCase||endPunc(input)!==endPunc(ref))
 const onlySpell=!hasMiss&&!hasFix&&!hasGap&&spells>0&&okRef+spellRef===n
 const pct=Math.max(0,Math.round(((okRef+.5*spellRef)/Math.max(m,n,1))*100))
 const hintText=needPuncOrCase?'词句正确，可留意大小写或标点':hasVariant?'缩略与完整写法均可':''
 const badge=exact?'<span class="badge perfect">✓ 完全一致</span>':allWordsOk?`<span class="badge perfect">✓ 表达一致</span>${hintText?`<span class="hint">${hintText}</span>`:''}`:onlySpell?`<span class="badge close">接近正确 · ${spells} 处拼写或词形差异</span>`:`<span class="badge partial">匹配度 ${pct}%</span>`
 const keys=[hasMiss&&'<mark class="miss">有出入</mark>',hasGap&&'<span><span class="gap"></span>漏写</span>',hasFix&&'<mark class="fix">参考表达</mark>',spells&&'<mark class="spell">拼写 / 词形</mark>'].filter(Boolean).join('')
 return `<div class="compare"><div class="compare-head">${badge}${keys?`<div class="legend">${keys}</div>`:''}<button id="edit" type="button">重新修改</button></div>
 <div class="compare-row"><span class="label">我的翻译</span><div class="diff-text">${paintTokens(u.lead,U,gaps)}</div></div>
 <div class="compare-row answer"><span class="label">参考答案</span><div class="diff-text">${paintTokens(r.lead,R)}${audio(ref)}</div></div></div>`
}
let page, session, filter='', favorites=false
function courseRow(c){
 const i=courses.indexOf(c)
 return `<div class="row course"><div class="film">▶</div><div class="grow"><small>${c.day}　·　${c.cards.length} 张卡片</small><h3>${c.title}</h3><small>${c.subtitle}</small></div>
 <div class="actions"><button data-practice="${i}">复习本课</button><a class="outline" href="${c.url}" target="_blank" rel="noopener">打开课程 ↗</a></div></div>`
}
function home(){
 const list=pending(), now=new Date(), done=Object.keys(db.days[today()]||{}).length
 const total=done+list.filter(c=>!db.days[today()]?.[c.id]).length
 const week=Array.from({length:7},(_,i)=>{
  const d=new Date(now);d.setDate(now.getDate()-(now.getDay()+6)%7+i)
  const hit=db.days[day(d)]
  return `<div><small>${'日一二三四五六'[d.getDay()]}</small><i class="${hit?'hit':day(d)===today()?'current':''}">${hit?'✓':d.getDate()}</i></div>`
 }).join('')
 const waiting=cards.filter(c=>!due(c)).map(c=>Date.parse(db.cards[c.id].due)).sort((a,b)=>a-b)[0]
 const estimate=list.reduce((sum,c)=>sum+(c.kind==='v'?18:50),0)
 main.innerHTML=`<section class="hero"><div class="date">${now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</div>
 <h1>${list.length?'今天有 <em>'+list.length+'</em> 张卡片待复习':'当前复习已完成'}</h1>
 <p>${list.length?'预计需要 '+Math.ceil(estimate/60)+' 分钟':waiting?'下次复习 '+new Date(waiting).toLocaleString('zh-CN'):'暂无任务'}</p>
 <div class="progress"><progress max="${total||1}" value="${done}"></progress>今日已练　${done} / ${total}</div></section>
 <div class="grid">${['v','t'].map(k=>{
 const n=list.filter(c=>c.kind===k).length
 return `<button class="task ${k}" data-start="${k}" ${n?'':'disabled'}><span class="tile">${icon(k)}</span><span class="grow"><b>${titles[k]}</b><small>${n?n+(k==='v'?' 个单词和短语':' 个句子')+'待复习':'本轮已完成'}</small></span><span class="go">${icon('arrow')}</span></button>`
 }).join('')}</div>
 <div class="bottom"><section><h2>最近课程</h2>${courseRow(courses.at(-1))}</section><section><h2>本周记录</h2><div class="week">${week}</div></section></div>`
}
function library(){
 main.innerHTML=`<h1>${page==='v'?'单词本':'翻译本'}</h1><div class="row tools"><input class="grow" type="search" placeholder="搜索中文或英文" aria-label="搜索"><button id="only" aria-pressed="${favorites}">★ 收藏</button><button class="primary" id="drill">自由练习</button></div><div id="list"></div>`
 $('input[type=search]').value=filter
 $('input[type=search]').oninput=e=>{filter=e.target.value;rows()}
 $('#only').onclick=()=>{favorites=!favorites;library()}
 rows()
}
function rows(){
 const list=cards.filter(c=>c.kind===page&&(!favorites||db.stars[c.id])&&(c.en+c.zh).toLowerCase().includes(filter.toLowerCase()))
 $('#drill').disabled=!list.length
 $('#drill').onclick=()=>start(list,true)
 $('#list').innerHTML=`<p>共 ${list.length} 张 · 自由练习不改变复习计划</p>`+list.map(c=>`<section class="row entry"><div class="grow"><b>${page==='v'?c.en:c.zh}</b><p>${page==='v'?c.zh:c.en}</p><details><summary>学习笔记</summary>${c.example||''} ${c.note}</details>${source(c)}　<small>${!db.cards[c.id]?'新卡':due(c)?'待复习':'下次 '+new Date(db.cards[c.id].due).toLocaleDateString()}</small></div>${audio(c.en)}${star(c)}</section>`).join('')
}
function render(){
 if(session)return
 if(page==='home')home()
 else if(page==='courses')main.innerHTML='<h1>我的课程</h1>'+courses.map(courseRow).join('')
 else library()
}
function route(){
 session=null;filter='';favorites=false
 page=location.hash.slice(1)
 if(!['v','t','courses'].includes(page))page='home'
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+page))
 render();scrollTo(0,0)
}
function start(list,free=false){
 session={list,free,index:0,draft:''}
 showCard()
}
function showCard(editing=false){
 const {list,index,free}=session,c=list[index]
 session.open=false
 scrollTo(0,0)
 if(!c){
  main.innerHTML=`<section class="study"><h1>本轮完成</h1><p>已练习 ${index} 张卡片${free?'，复习计划保持不变':'，已安排下次复习'}。</p><button class="primary" id="exit">返回</button></section>`
  return
 }
 const word=c.kind==='v',english=word&&!db.reverse,draft=session.draft||''
 main.innerHTML=`<section class="study"><div class="row"><button id="exit">← 返回</button><span class="grow">${free?'自由练习':titles[c.kind]}　${index+1} / ${list.length}</span>${star(c)}</div>
 <progress value="${index}" max="${list.length}"></progress>
 ${word?`<button id="direction">${english?'英 → 中':'中 → 英'} ⇄</button>`:'<small>中 → 英</small>'}
 <h1>${english?c.en+audio(c.en):c.zh}</h1>
 ${word?'':'<textarea placeholder="输入英文翻译后提交对比，也可口头说后直接看答案…" aria-label="我的翻译"></textarea>'}
 <div id="solution">${word?'<button id="reveal" class="primary">查看答案</button><p class="meta">空格翻卡 · 数字键 1–4 评分</p>':`<div class="submit-row"><button id="submit" class="primary" ${/[a-z0-9]/i.test(draft)?'':'disabled'}>提交对比</button><button id="reveal" class="outline">直接看答案</button></div><p class="meta">输入后按 Enter 提交（Shift + Enter 换行）· 留空按空格直接看答案</p>`}</div></section>`
 const box=$('textarea')
 if(box){
  box.value=draft
  box.oninput=()=>{
   session.draft=box.value
   const btn=$('#submit')
   if(btn)btn.disabled=!/[a-z0-9]/i.test(box.value)
  }
  if(editing){box.focus();box.setSelectionRange(draft.length,draft.length)}
 }
 const openAnswer=compare=>{
  session.open=true
  if(word)$('#direction').disabled=true
  else if(box)box.hidden=true
  const results=free?null:engine.repeat(db.cards[c.id]||FSRS.createEmptyCard(),new Date())
  const head=word?`<h2>${english?c.zh:c.en+audio(c.en)}</h2>`:compare?compareTranslation(box.value,c.en):`<h2>${c.en+audio(c.en)}</h2><p><button id="edit" class="outline" type="button">写一遍对比</button></p>`
  $('#solution').innerHTML=`${head}
  ${c.example?'<p>'+c.example+audio(c.example)+'</p>':''}<aside>${c.note}<br>${source(c)}</aside>
  ${free?'<button class="primary" data-grade="3">下一张 →</button>':'<div class="ratings">'+['忘记','困难','记得','熟练'].map((label,i)=>`<button data-grade="${i+1}">${i+1}　${label}<small>${interval(results[i+1].card.due)}</small></button>`).join('')+'</div>'}`
 }
 if($('#submit'))$('#submit').onclick=()=>openAnswer(true)
 $('#reveal').onclick=()=>openAnswer(false)
}
function interval(date){
 const minutes=Math.max(1,Math.round((date-Date.now())/60000))
 return minutes<60?minutes+' 分钟':minutes<1440?Math.round(minutes/60)+' 小时':Math.round(minutes/1440)+' 天'
}
function rate(n){
 if(!session?.open)return
 const c=session.list[session.index++]
 session.draft=''
 if(!session.free){
  db.cards[c.id]=engine.repeat(db.cards[c.id]||FSRS.createEmptyCard(),new Date())[n].card
  ;(db.days[today()]??={})[c.id]=true
  save()
 }
 showCard()
}
main.onclick=e=>{
 const b=e.target.closest('button')
 if(!b)return
 const {start:k,practice,grade,star:id,say}=b.dataset
 if(k)start(pending().filter(c=>c.kind===k))
 if(practice)start(courses[practice].cards,true)
 if(grade)rate(Number(grade))
 if(b.id==='exit')route()
 if(b.id==='edit')showCard(true)
 if(b.id==='direction'){db.reverse=!db.reverse;save();showCard()}
 if(id){
  db.stars[id]=!db.stars[id];save()
  if(session)b.outerHTML=star({id})
  else rows()
 }
 if(say){
  if(!window.speechSynthesis)return alert('当前浏览器不支持朗读')
  const u=new SpeechSynthesisUtterance(decodeURIComponent(say));u.lang='en-US'
  speechSynthesis.cancel();speechSynthesis.speak(u)
 }
}
document.onkeydown=e=>{
 if(!session||$('dialog').open||e.repeat||e.isComposing)return
 if(e.target.tagName==='TEXTAREA'&&!e.target.hidden){
  if(e.key==='Enter'&&!e.shiftKey){
   e.preventDefault()
   const hasText=/[a-z0-9]/i.test(e.target.value)
   if(hasText)$('#submit')?.click()
   else if(e.ctrlKey||e.metaKey)$('#reveal')?.click()
  }
  return
 }
 if(!session.open&&e.code==='Space'){
  const submit=$('#submit')
  if(submit&&!submit.disabled){e.preventDefault();submit.click()}
  else if($('#reveal')){e.preventDefault();$('#reveal').click()}
  return
 }
 if(/^[1-4]$/.test(e.key))rate(+e.key)
 else if(session.open&&session.free&&e.key==='Enter'&&e.target.tagName!=='BUTTON')rate(3)
}
$('#backup').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,db})],{type:'application/json'}))
 a.download='leaf-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('#restore').onclick=()=>$('#file').click()
$('#file').onchange=async e=>{
 try{
  const {version,db:next}=JSON.parse(await e.target.files[0].text())
  if(version!==1||![next.days,next.cards,next.stars].every(x=>x&&x.constructor===Object))throw Error()
  for(const c of Object.values(next.cards)){
   if(!Number.isFinite(Date.parse(c.due))||!Number.isFinite(c.stability))throw Error()
   engine.repeat(c,new Date())
  }
  if(confirm('用备份替换当前浏览器的复习进度和收藏？')){
   db=next;save();$('dialog').close();route()
  }
 }catch{alert('无法读取备份，请选择 Leaf 导出的 JSON 文件。')}
 e.target.value=''
}
window.onhashchange=route
document.querySelector('header').addEventListener('click',e=>{if(e.target.closest('a')?.hash===location.hash)route()})
setInterval(()=>{if(!session&&page==='home')home()},15000)
route()
