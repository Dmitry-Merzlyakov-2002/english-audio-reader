import { normalizeSettings } from "./storage.js";

export const DEFAULT_INTERVALS = Object.freeze([1, 24, 168, 336, 720, 2160]);
const STORE_NAMES = ["settings", "progress", "bookmarks", "srs_cards"];
const DAY = 86400000, MINUTE = 60000, MAX_HOURS = 87600;
const clone = value => structuredClone(value);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const num = (x,f=0) => Number.isFinite(x) ? x : f;
const int = (x,f=0) => Math.max(0,Math.trunc(num(x,f)));
const keyText = value => String(value ?? "").normalize("NFKC").toLocaleLowerCase("en").replace(/[’‘ʼ]/g,"'").trim();
const plain = v => v && typeof v === "object" && !Array.isArray(v);
const finiteNonnegative = v => Number.isFinite(v) && v >= 0;
export const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const emit = (type,detail) => document.dispatchEvent(new CustomEvent(type,{detail}));
const node = (tag,text,className) => {const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(className)e.className=className;return e;};
const button = (text,fn,className) => {const e=node("button",text,className);e.type="button";e.addEventListener("click",()=>{try{Promise.resolve(fn()).catch(report);}catch(err){report(err);}});return e;};
const report = e => emit("ear:srserror",e);
export function validateIntervals(values) {
  if(!Array.isArray(values)||!values.length||values.length>30||values.some((v,i)=>!Number.isFinite(v)||v<=0||v>MAX_HOURS||(i&&v<=values[i-1])))throw Error("Нужны возрастающие положительные интервалы (до 10 лет).");
  return [...values];
}
function datedMap(source,arrays=false){
  const out={};
  if(plain(source))for(const [date,value]of Object.entries(source).sort().slice(-35)){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
    if(arrays&&Array.isArray(value))out[date]=[...new Set(value.filter(x=>typeof x==="string"))].slice(0,10000);
    else if(!arrays&&Number.isInteger(value)&&value>=0)out[date]=value;
  }
  return out;
}
export function normalizeSRSSettings(v={}){
  if(!plain(v))throw Error("Неверные настройки SRS.");
  const bounded=(name,f,a,b,integer=false)=>{const n=v[name]??f;if(!Number.isFinite(n)||n<a||n>b||(integer&&!Number.isInteger(n)))throw Error("Некорректная настройка: "+name);return n;};
  const steps=v.learningStepsMinutes??[1,10];
  if(!Array.isArray(steps)||!steps.length||steps.length>10||steps.some((x,i)=>!Number.isFinite(x)||x<=0||x>1440||(i&&x<=steps[i-1])))throw Error("Шаги заучивания: возрастающие минуты (1–10 шагов).");
  const pause=v.handsFreePauseSeconds??3;if(![2,3,4,5].includes(pause))throw Error("Пауза: 2, 3, 4 или 5 секунд.");
  return {intervalsHours:validateIntervals(v.intervalsHours??[...DEFAULT_INTERVALS]),dailyLimit:bounded("dailyLimit",20,0,10000,true),
    history:datedMap(v.history),newHistory:datedMap(v.newHistory,true),newCardsPerDay:bounded("newCardsPerDay",10,5,30,true),
    desiredRetention:bounded("desiredRetention",.9,.8,.95),learningStepsMinutes:[...steps],autoDifficulty:v.autoDifficulty!==false,
    showTabBadge:v.showTabBadge===true,leechThreshold:bounded("leechThreshold",4,2,20,true),handsFreePauseSeconds:pause,
    handsFreeExample:v.handsFreeExample===true,responseTimes:(Array.isArray(v.responseTimes)?v.responseTimes:[]).filter(x=>Number.isFinite(x)&&x>=300&&x<=120000).slice(-31),
    bonusNew:plain(v.bonusNew)&&typeof v.bonusNew.date==="string"?{date:v.bonusNew.date,count:clamp(int(v.bonusNew.count),0,1000)}:{date:"",count:0}};
}
export function intervalAt(stage,intervals){const i=int(stage);return i<intervals.length?intervals[i]:Math.min(MAX_HOURS,intervals.at(-1)*1.5**Math.min(100,i-intervals.length+1));}
export function migrateCard(raw,now=Date.now()){
  const c={...raw};c.status=c.status==="known"?"known":"active";
  const valid=["new","learning","review","relearning","mastered"];
  if(!valid.includes(c.fsrs_state))c.fsrs_state=int(c.repetitions)===0&&int(c.lapses)===0?"new":"review";
  c.stability=Math.max(.01,num(c.stability,Math.max(1,num(c.interval_days,1)||1)));
  c.difficulty=clamp(num(c.difficulty,5+int(c.lapses)*.7-int(c.repetitions)*.2),1,10);
  c.step_index=int(c.step_index);c.consecutive_good=int(c.consecutive_good);c.active_passes=int(c.active_passes);
  c.last_review_at=Math.max(0,num(c.last_review_at,0));c.confusable_with=typeof c.confusable_with==="string"?c.confusable_with:"";
  c.zipf=Number.isFinite(c.zipf)?c.zipf:null;
  c.due_at=Math.max(0,num(c.due_at,now));
  return c;
}
export function retrievability(card,now=Date.now()){
  const c=migrateCard(card,now),t=Math.max(0,now-(c.last_review_at||c.updated_at||now))/DAY;
  return 1/(1+t/(9*c.stability));
}
export const intervalDays = (S,R=.9) => clamp(Math.round(9*S*(1/R-1)),1,3650);
export function studyStage(card,mode="auto"){
  if(mode!=="auto")return mode;
  return int(card.consecutive_good)<2?"passive":int(card.consecutive_good)===2?"active":"audio";
}
const ratingName = r => ({forgot:"again",remember:"good"}[r]||r);
function reviewIntervals(c,opts,now,trainingMode="auto"){
  const R=retrievability(c,now),D=c.difficulty;
  const growth=(11-D)*.14*(.18+1-R);
  const good=clamp(intervalDays(c.stability*(1+growth),opts.desiredRetention),2,3649);
  const hard=clamp(Math.min(good-1,intervalDays(c.stability*(1+growth*.35)*.8,opts.desiredRetention)),1,3648);
  const easy=clamp(Math.max(good+1,intervalDays(c.stability*(1+growth*1.8)*1.3,opts.desiredRetention)),3,3650);
  const futurePasses=c.active_passes+(studyStage(c,trainingMode)!=="passive"?1:0);
  if(c.fsrs_state==="mastered"||(futurePasses>=2&&good/(9*(1/opts.desiredRetention-1))>=90))return {hard:120,good:240,easy:365};
  return {hard,good,easy};
}
// Deliberately lightweight DSR heuristic, not official FSRS weights/training.
export function scheduleCard(raw,rating,settings={},now=Date.now(),trainingMode="auto"){
  rating=ratingName(rating);
  if(!["again","hard","good","easy","known"].includes(rating))throw Error("Неизвестная оценка карточки.");
  const opts=normalizeSRSSettings(Array.isArray(settings)?{intervalsHours:settings}:settings);
  const c=migrateCard(raw,now),next={...c,updated_at:now};
  if(rating==="known")return {...next,status:"known"};
  next.status="active";next.last_review_at=now;
  const long=["review","mastered"].includes(c.fsrs_state),success=["good","easy"].includes(rating);
  next.difficulty=clamp(c.difficulty*.96+5*.04+({again:.8,hard:.25,good:-.1,easy:-.45}[rating]),1,10);
  next.consecutive_good=rating==="again"?0:success?c.consecutive_good+1:c.consecutive_good;
  next.repetitions=int(c.repetitions)+(success?1:0);next.lapses=int(c.lapses)+(rating==="again"&&long?1:0);
  if(success&&studyStage(c,trainingMode)!=="passive")next.active_passes=c.active_passes+1;
  let ms;
  const steps=opts.learningStepsMinutes;
  if(rating==="again"){
    next.fsrs_state=long||c.fsrs_state==="relearning"?"relearning":"learning";
    next.step_index=0;ms=steps[0]*MINUTE;
    if(long)next.stability=Math.max(.1,c.stability*(.3+.2*retrievability(c,now)));
  }else if(!long){
    if(rating==="easy"||(rating==="good"&&((c.fsrs_state!=="new"&&c.step_index>=steps.length-1)||steps.length===1))){
      next.fsrs_state="review";next.step_index=0;
      next.stability=c.fsrs_state==="relearning"?Math.max(1,c.stability):rating==="easy"?4:1;
      ms=(rating==="easy"?Math.max(4,intervalDays(next.stability,opts.desiredRetention)):c.fsrs_state==="relearning"?intervalDays(next.stability,opts.desiredRetention):1)*DAY;
    }else{
      next.fsrs_state=c.fsrs_state==="relearning"?"relearning":"learning";
      next.step_index=rating==="good"?Math.min(steps.length-1,c.fsrs_state==="new"?1:c.step_index+1):c.step_index;
      ms=(rating==="hard"?(steps[c.step_index]??steps[0])+((steps[Math.min(c.step_index+1,steps.length-1)]??steps[0])-(steps[c.step_index]??steps[0]))/2:steps[next.step_index])*MINUTE;
    }
  }else{
    const days=reviewIntervals(c,opts,now,trainingMode)[rating];
    // Derive S from the chosen interval using the requested inverse curve.
    next.stability=Math.max(.1,days/(9*(1/opts.desiredRetention-1)));
    next.fsrs_state="review";ms=days*DAY;
  }
  if(success&&next.fsrs_state==="review"&&next.stability>=90&&next.active_passes>=2){next.fsrs_state="mastered";ms=clamp(ms/DAY,120,365)*DAY;}
  next.interval_days=ms/DAY;next.due_at=Math.round(now+ms);next.stage_index=next.step_index;
  return next;
}
export function initialGridPatch(){return null;}
export function deckMatches(c,deck="Все слова"){
  if(["Все","Все слова",null,undefined].includes(deck))return true;
  const book=Boolean(c.book_id)||c.tags?.some(t=>t==="Книга"||t==="C2 Оригинал");
  if(deck==="Книга")return book;
  if(deck==="IELTS")return !book||c.tags?.includes("IELTS");
  return c.tags?.includes(deck)||false;
}
export function newAllowance(options,now=Date.now()){
  const date=dayKey(new Date(now));return Math.max(0,options.newCardsPerDay+(options.bonusNew.date===date?options.bonusNew.count:0)-(options.newHistory[date]?.length||0));
}
export function buildQueue(cards,options,deck="Все слова",now=Date.now(),session="day"){
  const active=cards.map(c=>migrateCard(c,now)).filter(c=>c.status!=="known"&&deckMatches(c,deck));
  const due=active.filter(c=>c.fsrs_state!=="new"&&c.due_at<=now).sort((a,b)=>a.due_at-b.due_at);
  const fresh=active.filter(c=>c.fsrs_state==="new").sort((a,b)=>(b.zipf??-Infinity)-(a.zipf??-Infinity)||num(a.created_at)-num(b.created_at)||a.key.localeCompare(b.key)).slice(0,newAllowance(options,now));
  if(session==="morning")return due;
  if(session==="return")return due.sort((a,b)=>(b.zipf??-Infinity)-(a.zipf??-Infinity)||retrievability(b,now)-retrievability(a,now)).slice(0,15);
  const result=session==="evening"?[...fresh,...due]:[...due,...fresh];
  return session==="warmup"?result.slice(0,10):result;
}
export function sessionForHour(hour){return hour>=5&&hour<12?"morning":hour>=12&&hour<19?"day":"evening";}
export function medianResponse(options){const a=[...options.responseTimes].sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:9000;}
export function estimateMinutes(count,options){return Math.max(0,count*medianResponse(options)/60000);}
export function activityStreak(history,now=Date.now()){
  const d=new Date(now);if(!history[dayKey(d)])d.setDate(d.getDate()-1);
  let n=0;while(history[dayKey(d)]>0&&n<366){n++;d.setDate(d.getDate()-1);}return n;
}
export function deckStatistics(cards,options,now=Date.now()){
  const normalized=cards.map(c=>migrateCard(c,now));
  return ["Все слова","Книга","IELTS"].map(name=>{
    const all=normalized.filter(c=>deckMatches(c,name)),active=all.filter(c=>c.status!=="known");
    const n=active.filter(c=>c.fsrs_state==="new").length;
    const learning=active.filter(c=>["learning","relearning"].includes(c.fsrs_state)&&c.due_at<=now).length;
    const review=active.filter(c=>["review","mastered"].includes(c.fsrs_state)&&c.due_at<=now).length;
    return {name,total:active.length,mastered:active.filter(c=>c.fsrs_state==="mastered").length,archived:all.length-active.length,
      new:Math.min(n,newAllowance(options,now)),newTotal:n,learning,review,minutes:estimateMinutes(Math.min(n,newAllowance(options,now))+learning+review,options)};
  });
}
export function requeueLearning(queue,key){const q=queue.filter(x=>x!==key);q.splice(Math.min(2,q.length),0,key);return q;}
function escaped(v){return v.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}
export function makeCloze(card){
  const context=String(card.context||"");if(!context.trim())return {text:"",matched:false,noContext:true,answer:card.surface||card.lemma||""};
  const targets=[...new Set([card.surface,card.lemma].filter(Boolean).map(String))].sort((a,b)=>b.length-a.length);
  for(const rawTarget of targets){const target=rawTarget.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"");if(!target)continue;
    const parts=target.split(/\s+/).map(p=>escaped(p).replace(/[’']/g,"['’]"));
    const re=new RegExp(`(^|[^\\p{L}\\p{N}])(${parts.join("\\s+")})(?=$|[^\\p{L}\\p{N}])`,"giu");
    let matched=false;const text=context.replace(re,(_,prefix)=>{matched=true;return prefix+"______";});
    if(matched)return {text,matched:true,noContext:false,answer:target};
  }return {text:context,matched:false,noContext:false,answer:card.surface||card.lemma||""};
}
export function activePrompt(card){
  const cloze=makeCloze(card);if(cloze.matched)return {kind:"cloze",text:cloze.text,answer:cloze.answer};
  if(card.en_def){const masked=makeCloze({...card,context:card.en_def});return {kind:"definition",text:masked.text,answer:card.lemma};}
  return {kind:"translation",text:card.translation||"Вспомните слово по смыслу",answer:card.lemma};
}
export function spellingDiff(input,answer){
  const a=Array.from(keyText(input)).slice(0,240),b=Array.from(keyText(answer)).slice(0,240);const n=a.length,m=b.length;
  const dp=Array.from({length:n+1},(_,i)=>Array.from({length:m+1},(_,j)=>i?j?0:i:j));
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(a[i-1]!==b[j-1]));
  const out=[];let i=n,j=m;while(i||j){if(i&&j&&dp[i][j]===dp[i-1][j-1]+(a[i-1]!==b[j-1])){out.push({text:a[--i],expected:b[--j],ok:a[i]===b[j]});}else if(i&&dp[i][j]===dp[i-1][j]+1){out.push({text:a[--i],expected:"",ok:false});}else out.push({text:"_",expected:b[--j],ok:false});}return out.reverse();
}
export function collocationSelection(chunk,wordIndex,left=wordIndex,right=wordIndex){const w=chunk?.words||[];if(!w.length||!Number.isInteger(wordIndex)||wordIndex<0||wordIndex>=w.length)return null;left=Math.max(0,Math.min(wordIndex,Math.trunc(left)));right=Math.min(w.length-1,Math.max(wordIndex,Math.trunc(right)));return {wordIndex,left,right,text:w.slice(left,right+1).map(w=>w[0]).join(" ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"")};}
export function expandCollocation(chunk,s,d){return !s?null:collocationSelection(chunk,s.wordIndex,d==="left"?s.left-1:d==="reset"?s.wordIndex:s.left,d==="right"?s.right+1:d==="reset"?s.wordIndex:s.right);}
export function collocationAudioFields(payload,editedContext){if(!payload?.chunk||String(editedContext).trim()!==String(payload.chunk.text).trim())return {book_id:"",chapter_id:"",chunk_id:"",audio_start_ms:0,audio_end_ms:0};return {book_id:payload.bookId||"",chapter_id:payload.chapterId||"",chunk_id:payload.chunk.id||"",audio_start_ms:payload.chunk.start_ms,audio_end_ms:payload.chunk.end_ms};}
export async function playAudioFirst(card,{excerpt,dictionary,storage,rate=null,onlyWord=false,mainAudio=null,isCurrent=()=>true}){
  if(!isCurrent())return "cancelled";if(mainAudio?.playing)mainAudio.pause();excerpt.stop();dictionary.cancelSpeech?.();
  if(!onlyWord&&card.book_id&&card.audio_end_ms>card.audio_start_ms){try{const a=await storage.getAudio(card.book_id);if(!isCurrent())return "cancelled";if(a?.file){const played=await excerpt.play(card,{rate,quiet:true});if(!isCurrent()){excerpt.stop();return "cancelled";}if(played)return "book";}}catch{}}
  if(!isCurrent())return "cancelled";return await dictionary.speak(card.lemma,rate?{rate}:{})?"tts":"unavailable";
}
export async function recordFullBackup(app,count,timestamp=Date.now()){
  if(app.learning?.recordBackup)return app.learning.recordBackup(count,timestamp);
  const r=await app.storage.get("settings","learning"),value={...(r?.value||{}),lastBackupAt:timestamp,cardsAtLastBackup:count};await app.storage.put("settings",{key:"learning",value});emit("ear:backupdone",{lastBackupAt:timestamp,cardsAtLastBackup:count});return value;
}
export function ankiCSV(cards){const q=v=>'"'+String(v??"").replaceAll('"','""')+'"';const r=[["Word","IPA","Translation","Context","Context_RU","Note","Tags"]];for(const c of cards)r.push([c.lemma,c.ipa,c.translation,c.context,c.context_ru,c.note,(c.tags||[]).map(t=>String(t).trim().replace(/\s+/g,"_")).join(" ")]);return "\uFEFF"+r.map(row=>row.map(q).join(";")).join("\r\n")+"\r\n";}
export function downloadText(text,filename,type){const url=URL.createObjectURL(new Blob([text],{type})),a=node("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}

export function validateBackup(input){
  if(!plain(input)||input.type!=="ear_full_backup"||input.schema_version!=="1.0"||!finiteNonnegative(input.exported_at))throw Error("Это не ear_full_backup версии 1.0.");
  const out={type:input.type,schema_version:input.schema_version,exported_at:input.exported_at};
  for(const store of STORE_NAMES){
    if(!Array.isArray(input[store])||input[store].length>100000)throw Error("Неверный раздел: "+store);const seen=new Set();
    out[store]=input[store].map(raw=>{
      if(!plain(raw)||typeof raw.key!=="string"||!raw.key||raw.key.length>1000||seen.has(raw.key))throw Error("Неверный/повторный key: "+store);
      seen.add(raw.key);const r=clone(raw);
      if(store==="settings"){
        if(!plain(r.value))throw Error("Неверные настройки");
        if(r.key==="app")r.value=normalizeSettings(r.value);
        if(r.key==="srs")r.value=normalizeSRSSettings(r.value);
        if(r.key==="dictionary"&&typeof r.value.autoPauseOnWordTap!=="boolean")throw Error("Неверная автопауза");
      }
      if(store==="progress"&&(r.book_id!==r.key||!Number.isInteger(r.chapter_index)||r.chapter_index<0||!finiteNonnegative(r.current_time_ms)||!finiteNonnegative(r.updated_at)))throw Error("Неверный прогресс");
      if(store==="bookmarks"&&typeof r.book_id!=="string")throw Error("Неверная закладка");
      if(store==="srs_cards"){
        if(!r.key.startsWith("card:")||typeof r.lemma!=="string"||!r.lemma.trim()||!finiteNonnegative(r.due_at)||!finiteNonnegative(r.updated_at))throw Error("Неверная SRS-карточка");
        if(r.status!==undefined&&!["active","known"].includes(r.status))throw Error("Неверный status");
        r.status=r.status||"active";
        if(r.fsrs_state!==undefined&&!["new","learning","review","relearning","mastered"].includes(r.fsrs_state))throw Error("Неверный fsrs_state");
        for(const f of ["stage_index","repetitions","lapses","step_index","consecutive_good","active_passes"])if(r[f]!==undefined&&(!Number.isInteger(r[f])||r[f]<0))throw Error("Неверное целое: "+f);
        for(const f of ["interval_days","ease","audio_start_ms","audio_end_ms","created_at","last_review_at"])if(r[f]!==undefined&&!finiteNonnegative(r[f]))throw Error("Неверное время/число: "+f);
        if(r.stability!==undefined&&(!Number.isFinite(r.stability)||r.stability<=0))throw Error("Неверная стабильность");
        if(r.difficulty!==undefined&&(!Number.isFinite(r.difficulty)||r.difficulty<1||r.difficulty>10))throw Error("Неверная сложность");
        if(r.zipf!==undefined&&r.zipf!==null&&(!Number.isFinite(r.zipf)||r.zipf<0||r.zipf>10))throw Error("Неверная частотность");
        if(r.tags!==undefined&&(!Array.isArray(r.tags)||r.tags.some(t=>typeof t!=="string")))throw Error("Неверные теги");
        for(const f of ["translation","surface","ipa","ipa_us","pos","context","context_ru","note","book_id","chapter_id","chunk_id","en_def","en_example","confusable_with"])if(r[f]!==undefined&&typeof r[f]!=="string")throw Error("Неверный текст: "+f);
      }
      return r;
    });
  }return out;
}
export function planMerge(incoming,existing){const writes=Object.fromEntries(STORE_NAMES.map(s=>[s,[]]));let skipped=0;for(const s of STORE_NAMES){const old=new Map((existing[s]||[]).map(r=>[r.key,r]));for(const r of incoming[s]){const before=old.get(r.key);if(s!=="settings"&&before&&(before.updated_at||before.created_at||0)>(r.updated_at||r.created_at||0)){skipped++;continue;}writes[s].push({...before,...r});}}return {writes,summary:{cards:writes.srs_cards.length,books:new Set(writes.progress.map(r=>r.book_id)).size,bookmarks:writes.bookmarks.length,settings:writes.settings.length,skipped}};}
async function openExistingDB(storage){
  if(storage.backend!=="indexeddb"||!globalThis.indexedDB)return null;
  return new Promise((resolve,reject)=>{const r=indexedDB.open("ear_pwa_db",1);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error("Ошибка открытия базы"));r.onblocked=()=>reject(Error("Закройте другие вкладки"));});
}
async function databaseSnapshot(storage){const db=await openExistingDB(storage);if(!db)return Object.fromEntries(await Promise.all(STORE_NAMES.map(async s=>[s,await storage.all(s)])));try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE_NAMES,"readonly"),out={};for(const s of STORE_NAMES){const r=tx.objectStore(s).getAll();r.onsuccess=()=>out[s]=r.result;}tx.oncomplete=()=>resolve(out);tx.onerror=tx.onabort=()=>reject(tx.error||Error("Ошибка чтения базы"));});}finally{db.close();}}
async function writeRecords(storage,writes){
  const names=Object.keys(writes),db=await openExistingDB(storage);
  if(db){try{await new Promise((resolve,reject)=>{const tx=db.transaction(names,"readwrite");for(const s of names)for(const r of writes[s])tx.objectStore(s).put(r);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error("Запись отменена"));});}finally{db.close();}return;}
  const undo=[];
  try{for(const s of names)for(const r of writes[s]){undo.push({s,key:r.key,old:await storage.get(s,r.key)});await storage.put(s,r);}}
  catch(e){let bad=false;for(const x of undo.reverse())try{if(x.old)await storage.put(x.s,x.old);else await storage.remove(x.s,x.key);}catch{bad=true;}throw Error(e.message+(bad?"; откат не завершён":"; изменения отменены"));}
}
async function mergeDatabase(storage,input){
  const db=await openExistingDB(storage);
  if(!db){const snap=await databaseSnapshot(storage),p=planMerge(input,snap);await writeRecords(storage,p.writes);return p.summary;}
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE_NAMES,"readwrite"),old={};let remaining=STORE_NAMES.length,plan;for(const s of STORE_NAMES){const r=tx.objectStore(s).getAll();r.onsuccess=()=>{old[s]=r.result;if(--remaining)return;try{plan=planMerge(input,old);for(const n of STORE_NAMES)for(const v of plan.writes[n])tx.objectStore(n).put(v);}catch{tx.abort();}};}tx.oncomplete=()=>resolve(plan.summary);tx.onerror=tx.onabort=()=>reject(tx.error||Error("Импорт отменён целиком"));});}finally{db.close();}
}
export class ExcerptPlayer {
  constructor(app){this.app=app;this.el=new Audio();this.el.preload="metadata";this.el.preservesPitch=true;this.urls=new Map();this.bookId=null;this.token=0;this.timer=null;this.pendingCancel=null;this.onMainPlay=()=>{if(app.audio.playing)this.stop();};app.audio.el.addEventListener("play",this.onMainPlay);}
  stop(){this.token++;clearInterval(this.timer);this.timer=null;this.pendingCancel?.();this.pendingCancel=null;this.el.pause();this.el.ontimeupdate=null;this.el.onended=null;this.el.onerror=null;}
  release(){this.stop();this.el.removeAttribute("src");this.el.load();for(const u of this.urls.values())URL.revokeObjectURL(u);this.urls.clear();this.bookId=null;}
  destroy(){this.release();this.app.audio.el.removeEventListener("play",this.onMainPlay);}
  async play(card,{rate=null,quiet=false}={}){
    const start=card.audio_start_ms;if(!card.book_id||!finiteNonnegative(start)||!(card.audio_end_ms>start)){if(!quiet)this.app.notify("У карточки нет книжного аудиоотрывка.");return false;}
    if(this.bookId!==card.book_id)this.release();else this.stop();const token=this.token;this.bookId=card.book_id;
    try{let url=this.urls.get(card.book_id);if(!url){const source=await this.app.storage.getAudio(card.book_id);if(token!==this.token)return false;if(!source?.file){if(!quiet)this.app.notify("Подключите .m4b в Библиотеке, чтобы слушать голос из книги");return false;}url=URL.createObjectURL(source.file.slice(0,source.file.size,"audio/mp4"));this.urls.set(card.book_id,url);}
      if(this.app.audio.playing)this.app.audio.pause();globalThis.speechSynthesis?.cancel();
      if(this.el.getAttribute("src")!==url||this.el.readyState<1){await new Promise((resolve,reject)=>{
        let timer;const clean=()=>{clearTimeout(timer);this.el.removeEventListener("loadedmetadata",loaded);this.el.removeEventListener("error",failed);if(this.pendingCancel===cancel)this.pendingCancel=null;};
        const loaded=()=>{clean();resolve();},failed=()=>{clean();reject(Error("Не удалось прочитать аудиоотрывок"));},cancel=()=>{clean();reject(new DOMException("Отменено","AbortError"));};
        this.pendingCancel=cancel;this.el.addEventListener("loadedmetadata",loaded);this.el.addEventListener("error",failed);timer=setTimeout(failed,15000);this.el.src=url;this.el.load();});}
      if(token!==this.token)return false;const duration=this.el.duration*1000,end=Math.min(card.audio_end_ms+80,Number.isFinite(duration)?duration:Infinity);if(start>=end)throw Error("Отрывок вне длительности аудио");
      this.el.currentTime=start/1000;this.el.playbackRate=Number.isFinite(rate)&&rate>0?clamp(rate,.5,1.2):this.app.audio.el.playbackRate||1;
      const check=()=>{if(this.el.currentTime*1000>=end)this.stop();};this.el.ontimeupdate=check;this.el.onended=()=>this.stop();this.el.onerror=()=>{this.stop();if(!quiet)this.app.notify("Ошибка воспроизведения отрывка");};this.timer=setInterval(check,25);await this.el.play();return token===this.token;
    }catch(e){if(token===this.token&&e.name!=="AbortError"){this.stop();if(!quiet)this.app.notify(e.message);}return false;}
  }
}
export class HandsFreePlayer {
  constructor(app,service,{excerpt=null}={}){this.app=app;this.service=service;this.excerpt=excerpt||new ExcerptPlayer(app);this.running=false;this.paused=false;this.generation=0;this.lock=null;this.wakePending=null;this.listeners=new Set();this.mediaOwned=false;this.controller=null;this.queue=[];this.index=0;this.onMainPlay=()=>{if(app.audio.playing)this.stop();};app.audio.el.addEventListener("play",this.onMainPlay);}
  publish(phase=this.phase){this.phase=phase;for(const f of this.listeners)try{f(this.snapshot());}catch(e){report(e);}}
  snapshot(){return {running:this.running,paused:this.paused,phase:this.phase||"",remaining:this.remaining||0,index:this.index,total:this.queue.length,card:this.queue[this.index]||null};}
  subscribe(fn){this.listeners.add(fn);return()=>this.listeners.delete(fn);}
  async wake(){
    if(!this.running||this.paused||document.hidden){const l=this.lock;this.lock=null;try{await l?.release();}catch{}return;}
    if(this.lock&&!this.lock.released||this.wakePending)return;
    const generation=this.generation;this.wakePending=(async()=>{try{const l=await navigator.wakeLock?.request("screen");if(!l)return;if(generation!==this.generation||!this.running||this.paused||document.hidden)await l.release();else {this.lock=l;l.addEventListener?.("release",()=>{if(this.lock===l)this.lock=null;},{once:true});}}catch{}})();
    try{await this.wakePending;}finally{this.wakePending=null;if(generation!==this.generation&&this.running&&!this.paused&&!document.hidden)void this.wake();}
  }
  ownMedia(){
    const media=navigator.mediaSession;if(!media?.setActionHandler)return;this.savedMetadata=media.metadata;this.mediaOwned=true;
    for(const [name,fn]of Object.entries({play:()=>this.resume(),pause:()=>this.pause(),stop:()=>this.stop(),nexttrack:()=>this.skip(),previoustrack:()=>this.repeat(),seekbackward:()=>this.repeat(),seekforward:()=>this.skip(),seekto:()=>{}}))try{media.setActionHandler(name,()=>{try{Promise.resolve(fn()).catch(report);}catch(e){report(e);}});}catch{}
    try{media.playbackState="playing";}catch{}
  }
  restoreMedia(){if(!this.mediaOwned)return;this.mediaOwned=false;const m=navigator.mediaSession;if(m){for(const k of ["play","pause","stop","nexttrack","previoustrack","seekbackward","seekforward","seekto"])try{m.setActionHandler(k,null);}catch{}m.metadata=this.savedMetadata;try{m.playbackState=this.app.audio.playing?"playing":"paused";}catch{}}this.app.audio.installMediaSession?.();this.app.audio.updateMetadata?.();this.app.audio.playbackState?.();}
  cancelTask(){this.controller?.abort();this.controller=null;this.excerpt.stop();this.app.dictionary.cancelSpeech?.();}
  async delay(ms,signal){if(signal.aborted)throw new DOMException("Отменено","AbortError");return new Promise((resolve,reject)=>{const end=()=>{clearTimeout(t);signal.removeEventListener("abort",cancel);resolve();};const cancel=()=>{clearTimeout(t);signal.removeEventListener("abort",cancel);reject(new DOMException("Отменено","AbortError"));};const t=setTimeout(end,ms);signal.addEventListener("abort",cancel,{once:true});});}
  async say(text,signal){if(!text||signal.aborted)return;await this.app.dictionary.speak(text);if(signal.aborted)return;const start=Date.now();await this.delay(150,signal);while((globalThis.speechSynthesis?.speaking||globalThis.speechSynthesis?.pending)&&Date.now()-start<45000)await this.delay(80,signal);}
  async start({deck="Все слова",cards=null,pauseSeconds=this.service.options.handsFreePauseSeconds,includeExample=this.service.options.handsFreeExample}={}){
    this.stop();const startup=this.generation;await this.service.ready;if(startup!==this.generation)return this.snapshot();this.app.audio.cancelShadowing?.("srs-handsfree");this.app.audio.setChunkLoop?.({enabled:false});this.app.audio.pause();
    this.queue=(cards||buildQueue(this.service.cards,this.service.options,deck)).map(clone);this.index=0;this.pauseSeconds=[2,3,4,5].includes(pauseSeconds)?pauseSeconds:3;this.includeExample=includeExample;this.running=!!this.queue.length;this.paused=false;
    if(!this.running){this.publish("Нет карточек для аудиоповтора");return this.snapshot();}
    this.ownMedia();void this.wake();this.run();return this.snapshot();
  }
  run(){
    this.cancelTask();if(!this.running||this.paused)return;
    const ctrl=new AbortController();this.controller=ctrl;const signal=ctrl.signal;const generation=this.generation;
    void(async()=>{while(this.running&&!this.paused&&!signal.aborted&&this.index<this.queue.length){
      const c=this.queue[this.index];this.publish("Слово");
      if(navigator.mediaSession&&globalThis.MediaMetadata)try{navigator.mediaSession.metadata=new MediaMetadata({title:c.lemma,artist:"Аудиоповтор слов"});}catch{}
      await this.say(c.lemma,signal);if(signal.aborted)return;
      if(c.book_id&&c.audio_end_ms>c.audio_start_ms){const played=await this.excerpt.play(c,{quiet:true});if(signal.aborted){this.excerpt.stop();return;}if(played){this.publish("Из книги");const start=Date.now(),limit=clamp(c.audio_end_ms-c.audio_start_ms+5000,1000,120000);while(!this.excerpt.el.paused&&Date.now()-start<limit)await this.delay(80,signal);this.excerpt.stop();}}
      this.publish("Вспомните смысл");for(let s=this.pauseSeconds;s>0;s--){this.remaining=s;this.publish();await this.delay(1000,signal);}
      this.remaining=0;this.publish("English definition");await this.say(c.en_def||"No definition available.",signal);
      if(this.includeExample)await this.say(c.en_example||c.context,signal);
      if(signal.aborted)return;this.index++;
    }if(!signal.aborted&&generation===this.generation)this.stop("Аудиоповтор завершён");})().catch(e=>{if(!signal.aborted&&generation===this.generation&&e.name!=="AbortError"){this.app.notify(e.message);this.stop("Ошибка аудиоповтора");}});
  }
  pause(){if(!this.running)return;this.paused=true;this.generation++;this.cancelTask();void this.wake();if(navigator.mediaSession)navigator.mediaSession.playbackState="paused";this.publish("Пауза");}
  resume(){if(!this.running||!this.paused)return;this.paused=false;this.generation++;void this.wake();if(navigator.mediaSession)navigator.mediaSession.playbackState="playing";this.run();}
  repeat(){if(!this.running)return;this.generation++;this.run();}
  skip(){if(!this.running)return;this.index++;this.generation++;if(this.index>=this.queue.length)this.stop("Аудиоповтор завершён");else this.run();}
  async markHard(){if(this.marking||!this.running)return;const c=this.queue[this.index],generation=this.generation;if(!c)return;this.marking=true;try{await this.service.rate(c.key,"hard");if(this.running&&generation===this.generation)this.skip();}finally{this.marking=false;}}
  stop(message="Остановлено"){this.running=false;this.paused=false;this.generation++;this.cancelTask();this.excerpt.release();const l=this.lock;this.lock=null;try{Promise.resolve(l?.release()).catch(()=>{});}catch{}this.restoreMedia();this.remaining=0;this.publish(message);}
  destroy(){this.stop();this.excerpt.destroy();this.app.audio.el.removeEventListener("play",this.onMainPlay);this.listeners.clear();}
}

export function createSRSService(app){
  let cards=[],options=normalizeSRSSettings(),writes=Promise.resolve(),revision=0,lastUndo=null,enrichTask=null;
  const listeners=new Set();const publish=()=>{for(const cb of listeners)try{cb();}catch(e){report(e);}};
  const ready=Promise.all([app.storage.get("settings","srs"),app.storage.all("srs_cards")]).then(([r,all])=>{if(r?.value)options=normalizeSRSSettings(r.value);cards=all.map(c=>migrateCard(c));}).catch(e=>{app.notify("Не удалось загрузить SRS: "+e.message);throw e;});
  const serialize=fn=>{const task=writes.catch(()=>{}).then(fn);writes=task;return task;};
  const saveState=async(card,opts)=>{await writeRecords(app.storage,{srs_cards:[card],settings:[{key:"srs",value:opts}]});options=opts;};
  let handsFree=null;
  const api={ready,get cards(){return cards;},get options(){return clone(options);},
    subscribe(cb){listeners.add(cb);return()=>listeners.delete(cb);},
    async refresh(){await ready;const r=++revision,all=await app.storage.all("srs_cards");if(r===revision){cards=all.map(c=>migrateCard(c));publish();}return cards;},
    getDueCount(deck="Все",now=Date.now()){return buildQueue(cards,options,deck,now).length;},
    getDeckStats(now=Date.now()){return deckStatistics(cards,options,now);},
    async setOptions(patch){await ready;const requested=clone(patch);await serialize(async()=>{const next=normalizeSRSSettings({...options,...requested});await app.storage.put("settings",{key:"srs",value:next});options=next;lastUndo=null;});publish();return api.options;},
    async rate(key,rating,{responseMs=null,mode="auto"}={}){
      await ready;let saved;
      await serialize(async()=>{
        const raw=await app.storage.get("srs_cards",key);if(!raw||raw.status==="known")throw Error("Карточка удалена или в архиве");
        const now=Date.now(),before=migrateCard(raw,now),r=ratingName(rating),next=scheduleCard(before,r,options,now,mode);
        const oldOptions=clone(options),date=dayKey(new Date(now)),patch={...options};
        if(r!=="known"){
          patch.history={...options.history,[date]:(options.history[date]||0)+1};
          if(before.fsrs_state==="new")patch.newHistory={...options.newHistory,[date]:[...new Set([...(options.newHistory[date]||[]),key])]};
          if(Number.isFinite(responseMs))patch.responseTimes=[...options.responseTimes,clamp(responseMs,300,120000)].slice(-31);
        }
        const opts=normalizeSRSSettings(patch);await saveState(next,opts);lastUndo={raw:clone(raw),options:oldOptions,after:clone(next)};saved=next;
      });
      await api.refresh();emit("ear:srschange",{action:"rate",key,card:saved});return saved;
    },
    async undoLast(){await ready;let restored;
      await serialize(async()=>{if(!lastUndo)throw Error("Нет оценки для отмены");const undo=lastUndo,current=await app.storage.get("srs_cards",undo.raw.key);
        if(JSON.stringify(current)!==JSON.stringify(undo.after))throw Error("Карточка изменилась после оценки; отмена недоступна");
        await saveState(undo.raw,undo.options);restored=clone(undo.raw);lastUndo=null;
      });await api.refresh();emit("ear:srschange",{action:"undo",key:restored.key,card:restored});return restored;
    },
    async updateNotes(key,patch){await ready;await serialize(async()=>{const c=await app.storage.get("srs_cards",key);if(!c)return;for(const f of ["note","confusable_with"])if(typeof patch[f]==="string")c[f]=patch[f].slice(0,4000);c.updated_at=Date.now();await app.storage.put("srs_cards",c);lastUndo=null;});await api.refresh();emit("ear:srschange",{action:"edit",key});},
    async enrichCardsFromDict(onProgress=()=>{}){
      if(enrichTask)return enrichTask;
      const task=(async()=>{await api.refresh();const needed=cards.filter(c=>c.zipf==null||!c.en_def||!c.en_example||!c.ipa_us).map(c=>c.key);let done=0,updated=0,failed=0;
        const progress=()=>{try{onProgress({completed:done,total:needed.length,updated,failed});}catch{}};progress();
        for(const key of needed){try{const old=await app.storage.get("srs_cards",key);if(!old){done++;progress();continue;}
          const info=await app.dictionary.lookupWord(old.lemma,{bookId:old.book_id||undefined,includeRu:false,includeExt:true});
          await serialize(async()=>{const c=await app.storage.get("srs_cards",key);if(!c)return;let changed=false;
            for(const [to,from]of [["zipf","zipf"],["en_def","enDef"],["en_example","enExample"],["ipa_us","ipaUs"]]){
              if((c[to]==null||c[to]==="")&&info[from]!=null&&info[from]!==""){c[to]=typeof info[from]==="string"?info[from].slice(0,240):info[from];changed=true;}
            }
            if(changed){c.updated_at=Date.now();await app.storage.put("srs_cards",c);updated++;lastUndo=null;}
          });
        }catch{failed++;}done++;progress();}
        await api.refresh();emit("ear:srschange",{action:"enrich",updated});return {completed:done,total:needed.length,updated,failed};
      })();enrichTask=task;try{return await task;}finally{if(enrichTask===task)enrichTask=null;}
    },
    async exportFullBackup(){
      await ready;return serialize(async()=>{
        const book=app.reader.book;if(book){const time=app.audio.loaded?app.audio.timeMs:app.reader.lastTime;await app.storage.saveProgress(book.book_id,{chapter_index:Math.max(0,app.reader.chapterAt(time)),current_time_ms:time});}
        const snap=await databaseSnapshot(app.storage),marked=await recordFullBackup(app,snap.srs_cards.length);
        snap.settings=snap.settings.filter(r=>r.key!=="learning");snap.settings.push({key:"learning",value:marked});return {type:"ear_full_backup",schema_version:"1.0",exported_at:Date.now(),...snap};
      });
    },
    async importFullBackup(input){const valid=validateBackup(input);await ready;let summary;
      await serialize(async()=>{api.stopAudio();app.audio.pause();const book=app.reader.book;if(book){const time=app.audio.loaded?app.audio.timeMs:app.reader.lastTime;await app.storage.saveProgress(book.book_id,{chapter_index:Math.max(0,app.reader.chapterAt(time)),current_time_ms:time});}
        summary=await mergeDatabase(app.storage,valid);options=normalizeSRSSettings((await app.storage.get("settings","srs"))?.value||{});lastUndo=null;});
      await api.refresh();emit("ear:srschange",{action:"import",summary});return summary;
    },
    async exportAnkiCSV(){await api.refresh();return ankiCSV(cards);},
    async startHandsFree(opts={}){api.stopStudyAudio?.();if(!handsFree)handsFree=new HandsFreePlayer(app,api);const before=handsFree.generation;await api.refresh();if(before!==handsFree.generation)return handsFree.snapshot();const state=await handsFree.start(opts);emit("ear:srshandsfree",state);return state;},
    stopHandsFree(){handsFree?.stop();},
    get handsFree(){return handsFree;},
    stopAudio(){api.stopStudyAudio?.();handsFree?.stop();app.dictionary.cancelSpeech?.();},
    destroy(){api.stopAudio();handsFree?.destroy();listeners.clear();}
  };
  return api;
}

const timeLabel = ms => ms<3600000?Math.max(1,Math.round(ms/MINUTE))+" мин":ms<DAY?Math.round(ms/3600000)+" ч":Math.round(ms/DAY)+" д";
const minutesLabel = n => "~"+Math.max(.1,n).toLocaleString("ru-RU",{maximumFractionDigits:1})+" мин";
const field = (label,input) => {const e=node("label",undefined,"srs-field");e.append(node("span",label),input);return e;};
const input = (value="",tag="input") => {const e=node(tag);if(tag==="input")e.type="text";e.value=String(value??"");return e;};
function zipfNode(z){return node("span",Number.isFinite(z)?"Zipf · "+z.toFixed(1):"Zipf —","srs-zipf");}
async function jumpToCard(app,c){
  if(!c.book_id||!app.library.find(c.book_id))throw Error("Импортируйте книгу в Библиотеке");
  const old=app.storage.getProgress;let used=false;
  const wrapper=function(id){if(id===c.book_id&&!used){used=true;return Promise.resolve({key:id,book_id:id,chapter_index:0,current_time_ms:c.audio_start_ms||0,updated_at:Date.now()});}return old.call(this,id);};
  app.storage.getProgress=wrapper;try{await app.openBook(c.book_id);}finally{if(app.storage.getProgress===wrapper)app.storage.getProgress=old;}
  if(app.reader.book?.book_id!==c.book_id)return;if(app.audio.loaded)app.audio.seekMs(c.audio_start_ms||0);app.navigate("reader");app.reader.sync(c.audio_start_ms||0);app.reader.returnToCurrent();
}
export function mountSRS(container,app,service){
  container.classList.remove("empty-state");container.classList.add("srs-root");
  const root=node("div",undefined,"srs-app"),home=node("section"),page=node("section");page.hidden=true;
  const study=node("dialog",undefined,"srs-fullscreen"),hfDialog=node("dialog",undefined,"srs-fullscreen");study.id="srs-study-v8";hfDialog.id="srs-handsfree-v8";
  study.setAttribute("aria-label","Учебная сессия");hfDialog.setAttribute("aria-label","Аудиоповтор");root.append(home,page,study,hfDialog);container.replaceChildren(root);
  const excerpt=new ExcerptPlayer(app);let alive=true,activeView="home",session=null,audioToken=0,mode="auto",formToken=0,formTimer=null,hfUnsubscribe=null,localUndo=null,ratingBusy=false,selectedDeck="Все слова";
  let tickTimer,refreshTimer,formBusy=false,viewRequest=0;const noteTimers=new Set(),noteFlushers=new Set();
  const flushNotes=()=>Promise.all([...noteFlushers].map(fn=>Promise.resolve().then(fn)));
  const isSrsVisible=()=>!document.getElementById("view-srs")?.hidden&&!document.hidden;
  const stopStudyAudio=()=>{audioToken++;excerpt.release();app.dictionary.cancelSpeech?.();};service.stopStudyAudio=stopStudyAudio;
  const stopAll=()=>{service.stopAudio();};
  const onMainPlay=()=>{if(app.audio.playing)stopAll();};app.audio.el.addEventListener("play",onMainPlay);
  const openDialog=d=>{if(!d.open)d.showModal();};
  const closeStudy=()=>{void flushNotes().catch(report);stopStudyAudio();session=null;localUndo=null;renderHome();};study.addEventListener("close",closeStudy);
  hfDialog.addEventListener("close",()=>{service.stopHandsFree();hfUnsubscribe?.();hfUnsubscribe=null;renderHome();});
  function goHome(){formToken++;clearTimeout(formTimer);stopAll();activeView="home";page.hidden=true;home.hidden=false;renderHome();}
  function showPage(title){formToken++;clearTimeout(formTimer);stopAll();activeView=title;home.hidden=true;page.hidden=false;page.replaceChildren(button("← Колоды",goHome),node("h2",title));}
  function updateBadge(){const b=document.querySelector('[data-view="srs"]');if(!b)return;if(service.options.showTabBadge)b.setAttribute("data-srs-count",String(service.getDueCount()));else b.removeAttribute("data-srs-count");}
  function renderHome(){
    if(!alive)return;updateBadge();if(activeView!=="home"||study.open||hfDialog.open)return;
    const o=service.options,now=Date.now(),date=dayKey(),done=o.history[date]||0,all=service.getDeckStats(now),today=all[0],total=today.new+today.learning+today.review;
    const header=node("header",undefined,"srs-home-head"),title=node("div");title.append(node("h2","Мои слова"),node("p","🔥 "+activityStreak(o.history)+" дн.","srs-muted"));
    const menu=node("details",undefined,"srs-menu"),summary=node("summary","⋮");summary.setAttribute("aria-label","Меню тренажёра");menu.append(summary);
    menu.append(button("Список всех слов и поиск",()=>showList()),button("Бэкап JSON / CSV Anki",showBackup),button("Обновить старые слова из словаря v2",showEnrichment),button("Настройки тренажёра",showSettings));
    header.append(title,button("+ Добавить слово",()=>showForm()),menu);
    const progress=node("progress");progress.max=Math.max(1,done+total);progress.value=done;progress.setAttribute("aria-label","Дневной прогресс");
    const stats=node("p",`Сегодня: ${total} карточек · ${minutesLabel(estimateMinutes(total,o))}. Пройдено: ${done}.`,"srs-muted");
    const calendar=node("details",undefined,"srs-calendar"),grid=node("div",undefined,"srs-heatmap");calendar.append(node("summary","Активность за 30 дней"));
    for(let i=29;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const date=dayKey(d),n=o.history[date]||0,sq=node("span",n?String(n):"·","srs-day");sq.dataset.level=String(n?Math.min(4,Math.ceil(n/5)):0);sq.title=`${date}: ${n}`;sq.setAttribute("aria-label",sq.title);grid.append(sq);}calendar.append(grid);
    const plan=node("section",undefined,"srs-day-plan");
    for(const [key,name]of [["morning","🌅 Утро"],["day","☀️ День"],["evening","🌙 Вечер"]]){const n=buildQueue(service.cards,o,selectedDeck,now,key).length,b=button(name+" · "+minutesLabel(estimateMinutes(n,o)),()=>startStudy(selectedDeck,key));b.setAttribute("aria-pressed",String(sessionForHour(new Date().getHours())===key));plan.append(b);}
    plan.append(node("p","Сон помогает закреплению новых слов. Можно пройти весь план за один раз.","srs-muted srs-plan-note"));
    const overdue=service.cards.filter(c=>c.status!=="known"&&["review","mastered"].includes(c.fsrs_state)&&c.due_at<now).length;
    const recovery=node("div");if(overdue>30){recovery.className="srs-panel";recovery.append(node("p",`Накопилось ${overdue} повторов — разберём порциями по 15`),button("Разобрать завал спокойно",()=>startStudy(selectedDeck,"return")));}
    const decks=node("section",undefined,"srs-decks");
    for(const d of all){const row=button("",()=>{selectedDeck=d.name;startStudy(d.name);},"srs-deck");
      const head=node("span",d.name,"srs-deck-name"),counts=node("span",undefined,"srs-counts");
      counts.append(node("span",d.new+" Новые","srs-count-new"),node("span",d.learning+" Доучить","srs-count-learn"),node("span",d.review+" Повтор","srs-count-review"));
      row.append(head,node("span",`Освоено: ${d.mastered} · ${minutesLabel(d.minutes)}`,"srs-muted"),counts);decks.append(row);}
    const hfDeck=node("select");hfDeck.setAttribute("aria-label","Колода аудиоповтора");for(const name of ["Все слова","Книга","IELTS"]){const op=node("option",name);op.value=name;hfDeck.append(op);}hfDeck.value=selectedDeck;hfDeck.addEventListener("change",()=>{selectedDeck=hfDeck.value;renderHome();});
    const actions=node("div",undefined,"srs-home-actions"),warmN=buildQueue(service.cards,o,selectedDeck,now,"warmup").length;
    actions.append(button(`⚡ Быстрая разминка (${warmN} карточек · ${minutesLabel(estimateMinutes(warmN,o))})`,()=>startStudy(selectedDeck,"warmup")),hfDeck,button("🎧 Повторять на слух без экрана",()=>startHF({deck:selectedDeck})));
    const hint=node("div");if(service.cards.some(c=>c.zipf==null||!c.en_def))hint.append(button("Есть старые слова — дополнить их из словаря v2",showEnrichment,"srs-subtle"));
    home.replaceChildren(header,progress,stats,calendar,plan,recovery,decks,actions,hint);
  }
  async function audioCard(card,{onlyWord=false,rate=null}={}){
    const token=++audioToken;return playAudioFirst(card,{excerpt,dictionary:app.dictionary,storage:app.storage,mainAudio:app.audio,onlyWord,rate,isCurrent:()=>alive&&token===audioToken&&!!session&&study.open&&isSrsVisible()});
  }
  async function startStudy(deck="Все слова",kind="day"){
    const request=++viewRequest;stopAll();await service.refresh();if(!alive||request!==viewRequest||document.hidden)return;selectedDeck=deck;mode=service.options.autoDifficulty?"auto":"passive";
    session={deck,kind,queue:buildQueue(service.cards,service.options,deck,Date.now(),kind).map(c=>c.key),completed:0,repeat:false,startedAt:Date.now()};localUndo=null;
    app.audio.cancelShadowing?.("srs-study");app.audio.pause();renderStudy();openDialog(study);if(session.queue.length&&studyStage(service.cards.find(c=>c.key===session.queue[0]),mode)==="audio"&&isSrsVisible())void audioCard(service.cards.find(c=>c.key===session.queue[0]));
  }
  function renderStudy(){
    stopStudyAudio();if(!session||!alive)return;
    const byKey=new Map(service.cards.map(c=>[c.key,c]));
    session.queue=session.queue.filter(key=>byKey.has(key)&&byKey.get(key).status!=="known");
    const current=byKey.get(session.queue[0]),o=service.options;
    if(!current){
      const end=node("section",undefined,"srs-complete");end.append(node("h2","Сессия завершена"),node("p",`Пройдено: ${session.completed} · 🔥 ${activityStreak(o.history)} дн.`));
      if(service.cards.some(c=>c.status!=="known"&&c.fsrs_state==="new"&&deckMatches(c,session.deck)))end.append(button("Ещё +5 новых",async()=>{const date=dayKey(),count=(o.bonusNew.date===date?o.bonusNew.count:0)+5;await service.setOptions({bonusNew:{date,count}});await startStudy(session.deck,"day");}));
      if(localUndo)end.append(button("↩️ Отменить последнюю оценку",undoStudy));end.append(button("К колодам",()=>study.close()));study.replaceChildren(end);return;
    }
    const c=migrateCard(current),stage=studyStage(c,mode),cardKey=c.key;
    session.startedAt=Date.now();let revealed=false,answerMs=null,typed="";
    const counts={new:0,learning:0,review:0};for(const key of session.queue){const q=byKey.get(key);counts[q.fsrs_state==="new"?"new":["learning","relearning"].includes(q.fsrs_state)?"learning":"review"]++;}
    const top=node("header",undefined,"srs-study-top");
    top.append(button("×",()=>study.close()),node("span",`🔵 ${counts.new} · 🔴 ${counts.learning} · 🟢 ${counts.review} · ${minutesLabel(estimateMinutes(session.queue.length,o))}`));
    const undo=button("↩️ Отменить",undoStudy);undo.disabled=!localUndo;top.append(undo,button("✓ Уже знаю",()=>grade("known")));
    const modeSelect=node("select");modeSelect.setAttribute("aria-label","Режим этой сессии");for(const [v,t]of [["auto","Авто-усложнение"],["passive","Пассив"],["active","Актив"],["audio","На слух"]]){const x=node("option",t);x.value=v;modeSelect.append(x);}modeSelect.value=mode;
    modeSelect.addEventListener("change",()=>{mode=modeSelect.value;renderStudy();if(mode==="audio")void audioCard(c);});
    const body=node("section",undefined,"srs-study-card");body.append(zipfNode(c.zipf),node("span",stage==="passive"?"Пассив":stage==="active"?"Актив":"На слух","srs-stage"));
    if(session.repeat)body.append(node("p","Закрепляем ещё раз","srs-muted"));
    const front=node("div",undefined,"srs-front"),back=node("section",undefined,"srs-answer"),grades=node("footer",undefined,"srs-grades");back.hidden=true;grades.hidden=true;
    const sound=node("div",undefined,"srs-actions");sound.append(button("🔊 Только слово",()=>audioCard(c,{onlyWord:true})));
    if(c.book_id&&c.audio_end_ms>c.audio_start_ms){const bookButton=button("🎧 Из книги",()=>audioCard(c));bookButton.hidden=true;sound.append(bookButton);const token=audioToken;app.storage.getAudio(c.book_id).then(a=>{if(alive&&study.open&&session?.queue[0]===cardKey&&a?.file)bookButton.hidden=false;}).catch(()=>{});}
    if(stage==="passive")front.append(node("h2",c.lemma,"srs-word"),node("p",c.ipa||"","srs-ipa"),node("p",c.context||c.en_example||"","srs-context"),sound);
    else if(stage==="active"){
      const prompt=activePrompt(c);front.append(node("p",prompt.kind==="cloze"?"Восстановите пропуск":prompt.kind==="definition"?"Which word fits this meaning?":"Вспомните английское слово","srs-muted"),node("p",prompt.text,"srs-cloze"));
      const hint=node("p",`${Array.from(prompt.answer)[0]||""}… · ${Array.from(prompt.answer).length} символов`,"srs-muted");hint.hidden=true;front.append(button("Подсказка: первая буква и длина",()=>{hint.hidden=false;}),hint);
    }else{
      front.append(node("h2","Узнайте на слух","srs-audio-prompt"),button("🎧 Послушать снова",()=>audioCard(c),"srs-audio-big"),button("0.75× Медленнее",()=>audioCard(c,{rate:.75})),sound);
      const hint=node("p",c.lemma,"srs-word");hint.hidden=true;front.append(button("Подсказка (показать написание)",()=>{hint.hidden=false;}),hint,button("Стоп",stopStudyAudio));
    }
    const spelling=input();spelling.placeholder="Можно ввести слово — необязательно";spelling.maxLength=180;spelling.autocomplete="off";spelling.spellcheck=false;spelling.setAttribute("autocapitalize","none");
    spelling.addEventListener("input",()=>typed=spelling.value);if(stage!=="passive")front.append(field("Проверка орфографии",spelling));
    const show=button("Показать ответ",()=>{
      if(revealed)return;revealed=true;answerMs=Date.now()-session.startedAt;back.hidden=false;grades.hidden=false;show.hidden=true;
      if(typed){const diff=node("p",undefined,"srs-spelling-diff");for(const part of spellingDiff(typed,stage==="active"?activePrompt(c).answer:c.lemma)){const x=node("span",part.text,part.ok?"srs-letter-ok":"srs-letter-error");if(!part.ok)x.title="Ожидалось: "+(part.expected||"без символа");diff.append(x);}back.prepend(diff);}
    },"srs-primary");
    back.append(node("h2",c.lemma,"srs-word"),node("p",[c.ipa,c.ipa_us?"US "+c.ipa_us:""].filter(Boolean).join(" · "),"srs-ipa"));
    if(c.en_def)back.append(node("p",c.en_def,"srs-en-definition"));
    if(c.context||c.en_example)back.append(node("p",c.context||c.en_example,"srs-context"));
    if(c.confusable_with)back.append(node("p","Не путать с: "+c.confusable_with,"srs-confusable"));
    if(c.note)back.append(node("p",c.note,"srs-note"));
    const ru=node("div",undefined,"srs-russian");ru.hidden=true;
    ru.append(node("p",c.translation||"Перевод не заполнен.","srs-translation"));if(c.context_ru)ru.append(node("p",c.context_ru,"srs-context-ru"));
    const ruToggle=button("Показать перевод (RU)",()=>{ru.hidden=!ru.hidden;ruToggle.textContent=ru.hidden?"Показать перевод (RU)":"Скрыть перевод (RU)";ruToggle.setAttribute("aria-expanded",String(!ru.hidden));});ruToggle.setAttribute("aria-expanded","false");back.append(ruToggle,ru);
    if(int(c.lapses)>=o.leechThreshold){
      back.append(node("p",`Трудное слово (${c.lapses} ошибок)`,"srs-leech"));
      for(const [key,label]of [["note","Личная ассоциация"],["confusable_with","Не путать с…"]]){const x=input(c[key]||"","textarea");let timer=null;
        const save=()=>{noteFlushers.delete(save);if(timer){clearTimeout(timer);noteTimers.delete(timer);timer=null;}return service.updateNotes(c.key,{[key]:x.value});};
        x.addEventListener("input",()=>{noteFlushers.add(save);if(timer){clearTimeout(timer);noteTimers.delete(timer);}timer=setTimeout(()=>{noteTimers.delete(timer);timer=null;void save().catch(report);},350);noteTimers.add(timer);});x.addEventListener("change",()=>void save().catch(report));back.append(field(label,x));}
    }
    for(const [r,t]of [["again","Снова"],["hard","Трудно"],["good","Хорошо"],["easy","Легко"]]){const next=scheduleCard(c,r,o,Date.now(),mode),b=button("",()=>grade(r),"srs-grade srs-grade-"+r);b.append(node("span",t),node("small",timeLabel(next.due_at-Date.now())));grades.append(b);}
    body.append(front,show,back);study.replaceChildren(top,modeSelect,body,grades);
    async function grade(rating){
      if(ratingBusy||session?.queue[0]!==cardKey)return;ratingBusy=true;stopStudyAudio();
      const before=clone(session);try{
        await flushNotes();const next=await service.rate(cardKey,rating,{responseMs:answerMs??Date.now()-session.startedAt,mode});
        if(!alive||!study.open||!session)return;
        localUndo=before;session.queue.shift();session.completed++;
        if(next.status!=="known"&&["learning","relearning"].includes(next.fsrs_state))session.queue=requeueLearning(session.queue,next.key);
        session.repeat=session.queue.length===1&&session.queue[0]===next.key;renderStudy();
        const nc=service.cards.find(c=>c.key===session?.queue[0]);if(nc&&studyStage(nc,mode)==="audio"&&isSrsVisible())void audioCard(nc);
      }finally{ratingBusy=false;}
    }
  }
  async function undoStudy(){if(!localUndo||ratingBusy)return;ratingBusy=true;stopStudyAudio();try{await service.undoLast();session=clone(localUndo);localUndo=null;renderStudy();}finally{ratingBusy=false;}}
  async function startHF(opts={}){
    const request=++viewRequest;stopStudyAudio();if(study.open)study.close();hfUnsubscribe?.();await service.startHandsFree(opts);if(!alive||request!==viewRequest)return;
    const draw=s=>{const box=node("section",undefined,"srs-hf");box.append(button("× Стоп",()=>hfDialog.close()),node("h2","Аудиоповтор"),node("p",`${Math.min(s.index+1,s.total)} / ${s.total}`,"srs-muted"),node("h3",s.card?.lemma||""),node("p",s.phase),node("p",s.remaining?String(s.remaining):"","srs-timer"));
      const controls=node("div",undefined,"srs-actions");controls.append(button(s.paused?"Продолжить":"Пауза",()=>s.paused?service.handsFree.resume():service.handsFree.pause()),button("Повторить",()=>service.handsFree.repeat()),button("Пропустить",()=>service.handsFree.skip()),button("Отметить трудным",()=>service.handsFree.markHard()));box.append(controls,node("p","Оценки автоматически не ставятся. Android может приостановить воспроизведение при блокировке экрана.","srs-muted"));hfDialog.replaceChildren(box);};
    hfUnsubscribe=service.handsFree.subscribe(draw);draw(service.handsFree.snapshot());openDialog(hfDialog);
  }

  function showForm(payload=null,editing=null){
    showPage(editing?"Изменить слово":"Добавить слово · IELTS");const token=++formToken;
    const form=node("form",undefined,"srs-form"),search=input(editing?.lemma||payload?.cleanWord||payload?.wordText||""),status=node("p","Поиск в офлайн/онлайн словаре v2","srs-muted");
    search.placeholder="Английское слово или выражение";const searchRow=node("div",undefined,"srs-actions");searchRow.append(field("Найти в словаре",search),button("Найти",()=>lookup()));form.append(searchRow,status);
    const fields={},dirty=new Set();let data={zipf:editing?.zipf??null},request=0,selection=payload?collocationSelection(payload.chunk,payload.wordIndex):null;
    const names=[["lemma","Слово / выражение"],["ipa","IPA UK"],["ipa_us","IPA US"],["pos","Часть речи"],["en_def","English definition"],["translation","Перевод RU"],["context","Пример EN"],["context_ru","Перевод примера RU"],["en_example","Готовый словарный пример"],["note","Личная ассоциация"],["confusable_with","Не путать с…"],["tags","Теги через запятую"]];
    const values={...editing};if(payload){values.context=payload.chunk.text||"";values.context_ru=payload.chunk.ru||"";values.lemma=selection?.text||payload.wordText;values.tags=["Книга"];}
    if(!values.tags)values.tags=["IELTS"];
    const zip=zipfNode(data.zipf);form.append(zip);
    let collocationBox=null;
    if(payload&&selection){collocationBox=node("div",undefined,"srs-collocation-tools");const selected=node("p",selection.text,"srs-selection");
      const expand=direction=>{selection=expandCollocation(payload.chunk,selection,direction);search.value=selection.text;fields.lemma.value=selection.text;dirty.delete("lemma");selected.textContent=selection.text;request++;clearTimeout(formTimer);formTimer=setTimeout(()=>lookup(),80);};
      collocationBox.append(selected,button("← +слово",()=>expand("left")),button("+слово →",()=>expand("right")),button("Сбросить",()=>expand("reset")));form.append(collocationBox);}
    for(const [key,label]of names){const val=key==="tags"?(values.tags||[]).join(", "):values[key]||"",x=input(val,["en_def","translation","context","context_ru","en_example","note","confusable_with"].includes(key)?"textarea":"input");x.name=key;
      x.addEventListener("input",()=>dirty.add(key));fields[key]=x;form.append(field(label,x));}
    search.addEventListener("input",()=>{request++;clearTimeout(formTimer);formTimer=setTimeout(()=>lookup(),350);});
    async function lookup(){
      const word=search.value.trim();if(!word||!alive||token!==formToken)return;const req=++request;
      status.textContent="Ищем…";
      try{const opts={includeRu:true,includeExt:true};if(payload?.bookId)opts.bookId=payload.bookId;
        const r=await app.dictionary.lookupWord(word,opts);if(!alive||token!==formToken||req!==request)return;
        const e=r.generalDirect||r.generalLemma,english=r.enCore||r.enExt,first=["sm","wn","wk","wb"].flatMap(f=>english?.[f]||[])[0];
        const auto={lemma:r.lemma||word,ipa:r.ipa||"",ipa_us:r.ipaUs||"",pos:first?.[0]||e?.s?.[0]?.[0]||"",en_def:r.enDef||"",translation:r.bestTranslation||"",en_example:r.enExample||"",context:r.enExample||""};
        if(payload||editing?.context)delete auto.context;
        for(const [key,v]of Object.entries(auto))if(!dirty.has(key))fields[key].value=v;
        data.zipf=Number.isFinite(r.zipf)?r.zipf:null;zip.textContent=Number.isFinite(data.zipf)?"Zipf · "+data.zipf.toFixed(1):"Zipf —";
        status.textContent=r.errors?.length?"Часть словарей недоступна. Поля можно заполнить вручную.":"Найденные поля заполнены; ваши изменения сохранены.";
      }catch(e){if(token===formToken&&req===request)status.textContent="Словарь недоступен: "+e.message;}
    }
    const submit=button("Сохранить слово",()=>save(),"srs-primary");form.append(submit);form.addEventListener("submit",e=>{e.preventDefault();void save().catch(report);});page.append(form);
    async function save(){
      if(formBusy||token!==formToken)return;const lemma=fields.lemma.value.trim();if(!lemma)throw Error("Введите английское слово");
      const key=app.dictionary.getCardKey(lemma),old=await app.storage.get("srs_cards",key);if(!alive||token!==formToken)return;
      if(old&&(!editing||editing.key!==key)&&!window.confirm("Слово уже есть. Дополнить существующую карточку без сброса расписания?"))return;
      if(editing&&editing.key!==key&&!window.confirm("Будет создана другая карточка. Исходная останется. Продолжить?"))return;
      formBusy=true;submit.disabled=true;request++;
      try{
        const now=Date.now(),record={...(old||{}),lemma,surface:editing?.surface||lemma,zipf:data.zipf,tags:fields.tags.value.split(",").map(x=>x.trim()).filter(Boolean)};
        for(const [name]of names)if(name!=="tags"&&name!=="lemma")record[name]=fields[name].value.trim();
        if(old&&!editing){record.tags=[...new Set([...(old.tags||[]),...record.tags])];if(!record.context)record.context=old.context||"";if(!record.translation)record.translation=old.translation||"";}
        if(!old)Object.assign(record,{status:"active",fsrs_state:"new",stability:1,difficulty:5,step_index:0,consecutive_good:0,active_passes:0,last_review_at:0,due_at:now,repetitions:0,lapses:0,interval_days:0,created_at:now});
        if(payload)Object.assign(record,collocationAudioFields(payload,fields.context.value));
        else if(editing){if(fields.context.value.trim()!==String(editing.context||"").trim())Object.assign(record,{book_id:"",chapter_id:"",chunk_id:"",audio_start_ms:0,audio_end_ms:0});}
        else if(!old)Object.assign(record,{book_id:"",chapter_id:"",chunk_id:"",audio_start_ms:0,audio_end_ms:0});
        await app.dictionary.saveCard(record);await service.refresh();if(alive&&token===formToken)goHome();app.notify("Слово сохранено");
      }finally{formBusy=false;submit.disabled=false;}
    }
    if(search.value.trim())void lookup();
  }
  function showList(){
    showPage("Все слова и поиск");const search=input();search.type="search";search.placeholder="Слово, перевод, тег";
    const deck=node("select"),status=node("select");for(const name of ["Все слова","Книга","IELTS"]){const op=node("option",name);op.value=name;deck.append(op);}for(const [v,t]of [["active","В изучении"],["known","Архив"],["all","Все состояния"]]){const op=node("option",t);op.value=v;status.append(op);}
    const rows=node("div");let limit=50;const render=()=>{
      const query=keyText(search.value),list=service.cards.filter(c=>deckMatches(c,deck.value)&&(status.value==="all"||c.status===status.value)&&keyText([c.lemma,c.surface,c.translation,...c.tags||[]].join(" ")).includes(query));
      const frag=document.createDocumentFragment();frag.append(node("p",`Найдено: ${list.length}`,"srs-muted"));
      for(const c of list.slice(0,limit)){const box=node("article",undefined,"srs-list-card");box.append(node("h3",c.lemma),zipfNode(c.zipf),node("p",c.translation||"Перевод не заполнен"),node("small",`${c.status==="known"?"Архив":c.fsrs_state} · ${c.tags?.join(", ")||""}`));
        const controls=node("div",undefined,"srs-actions");controls.append(button("Изменить",()=>showForm(null,c)),button("🔊",()=>{stopAll();app.audio.pause();return app.dictionary.speak(c.lemma);}));
        if(c.book_id)controls.append(button("К месту в книге",async()=>{stopAll();await jumpToCard(app,c);}));
        if(c.status==="known")controls.append(button("Вернуть в изучение",async()=>{await app.dictionary.saveCard({...c,status:"active",due_at:Date.now()});await service.refresh();render();}));
        else controls.append(button("Уже знаю",async()=>{await service.rate(c.key,"known");render();}));
        controls.append(button("Удалить",async()=>{if(window.confirm("Удалить карточку «"+c.lemma+"»?")){await app.dictionary.removeCard(c.key);await service.refresh();render();}}));box.append(controls);frag.append(box);
      }
      if(list.length>limit)frag.append(button("Показать ещё 50",()=>{limit+=50;render();}));rows.replaceChildren(frag);
    };
    for(const e of [search,deck,status])e.addEventListener(e===search?"input":"change",()=>{limit=50;render();});page.append(search,deck,status,rows);render();
  }
  function showBackup(){
    showPage("Бэкап и Anki");const status=node("p","JSON включает все настройки, карточки и прогресс; книги и .m4b храните отдельно.","srs-muted"),file=node("input");file.type="file";file.accept=".json,application/json";file.hidden=true;
    file.addEventListener("change",async()=>{const f=file.files?.[0];file.value="";if(!f)return;try{if(f.size>25*1048576)throw Error("Файл больше 25 МиБ");const data=JSON.parse(await f.text());validateBackup(data);if(!window.confirm("Объединить бэкап с текущими данными без удаления новых записей?"))return;const r=await service.importFullBackup(data);status.textContent=`Импорт: карточек ${r.cards}, настроек ${r.settings}, пропущено более новых ${r.skipped}. Для применения всех настроек перезапустите приложение.`;}catch(e){status.textContent=e.message;report(e);}});
    page.append(status,button("Сохранить полный JSON-бэкап",async()=>{const data=await service.exportFullBackup();downloadText(JSON.stringify(data,null,2),`ear_full_backup_${dayKey()}.json`,"application/json");status.textContent="Бэкап подготовлен. Убедитесь, что браузер сохранил файл вне PWA.";}),button("Импорт JSON",()=>file.click()),button("Экспорт CSV Anki",async()=>downloadText(await service.exportAnkiCSV(),`ear_srs_anki_${dayKey()}.csv`,"text/csv;charset=utf-8")),file);
  }
  async function showEnrichment(){showPage("Дополнение слов из v2");const generation=formToken,p=node("p","Подготавливаем…");page.append(p);const r=await service.enrichCardsFromDict(v=>{if(alive&&generation===formToken)p.textContent=`Обработано ${v.completed} / ${v.total} · дополнено ${v.updated} · ошибок ${v.failed}`;});if(alive&&generation===formToken)p.textContent=`Готово: дополнено ${r.updated}, ошибок ${r.failed}. Расписание, переводы и ваши примеры не менялись.`;}
  function showSettings(){
    showPage("Настройки тренажёра");const o=service.options,form=node("form",undefined,"srs-form"),values={};
    for(const [key,label,min,max,step]of [["newCardsPerDay","Новых в день",5,30,1],["desiredRetention","Целевая запоминаемость",.8,.95,.01],["leechThreshold","Пиявка после ошибок",2,20,1]]){const x=input(o[key]);x.type="number";x.min=min;x.max=max;x.step=step;values[key]=x;form.append(field(label,x));}
    const steps=input(o.learningStepsMinutes.join(", "));form.append(field("Шаги заучивания, минуты через запятую",steps));
    const pause=node("select");for(const n of [2,3,4,5]){const x=node("option",n+" сек");x.value=String(n);pause.append(x);}pause.value=String(o.handsFreePauseSeconds);form.append(field("Пауза аудиоповтора",pause));
    const checks={};for(const [key,label]of [["autoDifficulty","Авто-усложнение"],["showTabBadge","Показывать число повторов на вкладке «Слова»"],["handsFreeExample","Озвучивать пример после EN-определения"]]){const x=input();x.type="checkbox";x.checked=o[key];checks[key]=x;form.append(field(label,x));}
    form.append(node("p","Модель DSR облегчённая: интервалы — ориентир, не гарантия запоминания. Изменения настроек не переносят назначенные due_at.","srs-muted"));
    const save=async()=>{const patch={learningStepsMinutes:steps.value.split(",").map(x=>Number(x.trim())),handsFreePauseSeconds:Number(pause.value)};for(const [k,e]of Object.entries(values))patch[k]=Number(e.value);for(const [k,e]of Object.entries(checks))patch[k]=e.checked;await service.setOptions(patch);goHome();};form.append(button("Сохранить",save,"srs-primary"));form.addEventListener("submit",e=>{e.preventDefault();void save().catch(report);});page.append(form);
  }
  const openAdd=async payload=>{stopAll();app.audio.cancelShadowing?.("srs-add");app.audio.pause();if(study.open)study.close();if(hfDialog.open)hfDialog.close();app.navigate("srs");showForm(payload);};service.openAddWithContext=openAdd;
  // Public API starts audio independently; UI button supplies its own dialog.
  const unsubscribe=service.subscribe(()=>{if(alive)renderHome();});
  const onNavigate=e=>{if(e.detail?.view!=="srs"){viewRequest++;stopAll();if(study.open)study.close();if(hfDialog.open)hfDialog.close();formToken++;clearTimeout(formTimer);activeView="home";page.hidden=true;home.hidden=false;}else if(alive)renderHome();};
  const onPagehide=()=>{viewRequest++;void flushNotes().catch(report);stopAll();if(study.open)study.close();if(hfDialog.open)hfDialog.close();};
  const onVisibility=()=>{if(document.hidden&&!service.handsFree?.running)stopStudyAudio();void service.handsFree?.wake();};
  const onChange=()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(alive)service.refresh().catch(report);},50);};
  document.addEventListener("ear:navigate",onNavigate);document.addEventListener("ear:srschange",onChange);document.addEventListener("visibilitychange",onVisibility);window.addEventListener("pagehide",onPagehide);
  tickTimer=setInterval(()=>{if(alive&&!document.hidden)renderHome();},30000);renderHome();
  return ()=>{
    alive=false;viewRequest++;formToken++;void flushNotes().catch(report);clearTimeout(formTimer);clearTimeout(refreshTimer);clearInterval(tickTimer);for(const t of noteTimers)clearTimeout(t);noteTimers.clear();
    stopAll();hfUnsubscribe?.();excerpt.destroy();unsubscribe();if(study.open)study.close();if(hfDialog.open)hfDialog.close();
    app.audio.el.removeEventListener("play",onMainPlay);document.removeEventListener("ear:navigate",onNavigate);document.removeEventListener("ear:srschange",onChange);document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("pagehide",onPagehide);
    if(service.openAddWithContext===openAdd)delete service.openAddWithContext;if(service.stopStudyAudio===stopStudyAudio)delete service.stopStudyAudio;
    document.querySelector('[data-view="srs"]')?.removeAttribute("data-srs-count");root.remove();
  };
}
export async function installSRS(app){
  if(app.srs)return app.srs;
  if(!app.dictionary)await new Promise(resolve=>{const f=e=>{if(!e.detail||e.detail===app.dictionary){document.removeEventListener("ear:dictionaryready",f);resolve();}};document.addEventListener("ear:dictionaryready",f);});
  await app.dictionary.ready;const service=createSRSService(app);await service.ready;app.srs=service;
  app.registerSRS(container=>mountSRS(container,app,service));
  emit("ear:srsready",service);return service;
}
function boot(app){void installSRS(app).catch(e=>app.notify("SRS: "+e.message));}
if(globalThis.window?.earApp)boot(window.earApp);
else if(globalThis.document)document.addEventListener("ear:ready",e=>boot(e.detail||window.earApp),{once:true});
