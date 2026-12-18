import { normalizeSettings } from "./storage.js";
export const AWL_WORDS = new Set("analyse approach area assess assume authority available benefit concept consist constitute context contract create data define derive distribute economy environment establish estimate evident export factor finance formula function identify income indicate individual interpret involve issue labour legal legislate major method occur percent period policy principle proceed process require research respond role section sector significant similar source specific structure theory vary achieve acquire administrate affect appropriate aspect assist category chapter commission community complex compute conclude conduct consequent construct consume credit culture design distinct element equate evaluate feature final focus impact injure institute invest item journal maintain normal obtain participate perceive positive potential previous primary purchase range region regulate relevant reside resource restrict secure seek select site strategy survey text tradition transfer alternative circumstance comment compensate component consent considerable constant constrain contribute convene coordinate core corporate correspond criteria deduce demonstrate document dominate emphasis ensure exclude framework fund illustrate immigrate imply initial instance interact justify layer link locate maximise minor negate outcome partner philosophy physical proportion publish react register rely remove scheme sequence sex shift specify sufficient task technical technique technology valid volume access adequate annual apparent approximate attitude attribute civil code commit communicate concentrate confer contrast cycle debate despite dimension domestic emerge error ethnic goal grant hence hypothesis implement implicate impose integrate internal investigate job label mechanism obvious occupy option output overall parallel parameter phase predict principal prior professional project promote regime resolve retain series statistic status stress subsequent sum summary undertake academy adjust alter amend aware capacity challenge clause compound conflict consult contact decline discrete draft enable energy enforce entity equivalent evolve expand expose external facilitate fundamental generate generation image liberal licence logic margin medical mental modify monitor network notion objective orient perspective precise prime psychology pursue ratio reject revenue stable style substitute sustain symbol target transit trend version welfare whereas abstract accurate acknowledge aggregate allocate assign attach author bond brief capable cite cooperate discriminate display diverse domain edit enhance estate exceed expert explicit federal fee flexible furthermore gender ignorant incentive incidence incorporate index inhibit initiate input instruct intelligent interval lecture migrate minimum ministry motive neutral nevertheless overseas precede presume rational recover reveal scope subsidy tape trace transform transport underlie utilise adapt adult advocate aid channel chemical classic comprehensive comprise confirm contrary convert couple decade definite deny differentiate dispose dynamic eliminate empirical equip extract file finite foundation globe grade guarantee hierarchy identical ideology infer innovate insert intervene isolate media mode paradigm phenomenon priority prohibit publication quote release reverse simulate sole somewhat submit successor survive thesis topic transmit ultimate unique visible voluntary abandon accompany accumulate ambiguous append appreciate arbitrary automate bias chart clarify commodity complement conform contemporary contradict crucial currency denote detect deviate displace drama eventual exhibit exploit fluctuate guideline highlight implicit induce inevitable infrastructure inspect intense manipulate minimise nuclear offset paragraph plus practitioner predominant prospect radical random reinforce restore revise schedule tense terminate theme thereby uniform vehicle via virtual visual widespread accommodate analogy anticipate assure attain behalf bulk cease coherent coincide commence compatible concurrent confine controversy converse device devote diminish distort duration erode ethic format found inherent insight integral intermediate manual mature mediate medium military minimal mutual norm overlap passive portion preliminary protocol qualitative refine relax restrain revolution rigid route scenario sphere subordinate supplement suspend team temporary trigger unify violate vision adjacent albeit assemble collapse colleague compile conceive convince depress encounter enormous forthcoming incline integrity intrinsic invoke levy likewise nonetheless notwithstanding odd ongoing panel persist pose reluctance so-called straightforward undergo whereby".split(" "));
export const AWL_SIZE = AWL_WORDS.size;
export function isAcademicWord(lemma){return AWL_WORDS.has(keyText(lemma));}
export function academicScore(card){let n=0;if(isAcademicWord(card?.lemma))n+=2.2;if((card?.tags||[]).includes("IELTS"))n+=1.5;return n;}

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
  const checkpoint=v.handsFreeCheckpoint??0;if(![0,5,7].includes(checkpoint))throw Error("Проверка памяти: 0, 5 или 7 карточек.");
  const gradeMode=v.gradeMode??"swipe";if(!["swipe","classic"].includes(gradeMode))throw Error("Режим оценки: swipe или classic.");
  return {intervalsHours:validateIntervals(v.intervalsHours??[...DEFAULT_INTERVALS]),dailyLimit:bounded("dailyLimit",20,0,10000,true),
    history:datedMap(v.history),newHistory:datedMap(v.newHistory,true),newCardsPerDay:bounded("newCardsPerDay",10,5,30,true),dailyNewWordTarget:bounded("dailyNewWordTarget",10,1,50,true),
    desiredRetention:bounded("desiredRetention",.9,.8,.95),learningStepsMinutes:[...steps],autoDifficulty:v.autoDifficulty!==false,
    showTabBadge:v.showTabBadge===true,leechThreshold:bounded("leechThreshold",4,2,20,true),handsFreePauseSeconds:pause,gradeMode,
    handsFreeExample:v.handsFreeExample===true,handsFreeCheckpoint:checkpoint,handsFreeNightReviewOnly:v.handsFreeNightReviewOnly!==false,responseTimes:(Array.isArray(v.responseTimes)?v.responseTimes:[]).filter(x=>Number.isFinite(x)&&x>=300&&x<=120000).slice(-31),
    bonusNew:plain(v.bonusNew)&&typeof v.bonusNew.date==="string"?{date:v.bonusNew.date,count:clamp(int(v.bonusNew.count),0,1000)}:{date:"",count:0}};
}
export function intervalAt(stage,intervals){const i=int(stage);return i<intervals.length?intervals[i]:Math.min(MAX_HOURS,intervals.at(-1)*1.5**Math.min(100,i-intervals.length+1));}
const migrateCache=new WeakMap();
const MIGRATE_KEYS=["updated_at","due_at","last_review_at","fsrs_state","stability","difficulty","status","repetitions","lapses","consecutive_good","active_passes","step_index","interval_days"];
export function migrateCard(raw,now=Date.now()){
  /* v2.7: результат кэшируется по ссылке на исходный объект (проверяются поля, влияющие на результат). */
  const cacheable=raw&&typeof raw==="object"&&Number.isFinite(raw.due_at);
  if(cacheable){const hit=migrateCache.get(raw);
    if(hit&&MIGRATE_KEYS.every(k=>Object.is(hit.k[k],raw[k])))return {...hit.v};}
  const v=migrateCardRaw(raw,now);
  if(cacheable){const k={};for(const f of MIGRATE_KEYS)k[f]=raw[f];migrateCache.set(raw,{k,v:{...v}});}
  return v;
}
function migrateCardRaw(raw,now){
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
/* v2.7: опорное время последнего повторения. Правка заметки (updated_at) его не двигает. */
export function reviewAnchor(card){
  const last=Number(card?.last_review_at);if(last>0)return last;
  const due=Number(card?.due_at),iv=Number(card?.interval_days);
  if(due>0&&iv>0)return due-iv*DAY;
  const created=Number(card?.created_at);if(created>0)return created;
  return Number(card?.updated_at)||0;
}
export function retrievability(card,now=Date.now()){
  const c=migrateCard(card,now),anchor=reviewAnchor(card||{}),t=anchor>0?Math.max(0,now-anchor)/DAY:0;
  return 1/(1+t/(9*c.stability));
}
export const intervalDays = (S,R=.9) => clamp(Math.round(9*S*(1/R-1)),1,3650);
const ACTIVE_STAGES=new Set(["active","l1_to_l2"]);
export function studyStage(card,mode="auto",options=null){
  if(mode!=="auto")return mode;
  const matureActive=!options||options.autoDifficulty===true;
  if(matureActive&&((Number(card.stability)||0)>=7||(Number(card.interval_days)||0)>=7)&&int(card.active_passes)<2)return "active";
  const cg=int(card.consecutive_good);return cg<2?"passive":cg%2===0?"active":"audio";
}
const ratingName = r => ({forgot:"again",remember:"good"}[r]||r);
function reviewIntervals(c,opts,now,trainingMode="auto"){
  const R=retrievability(c,now),D=c.difficulty;
  const growth=(11-D)*.14*(.18+1-R);
  const good=clamp(intervalDays(c.stability*(1+growth),opts.desiredRetention),2,3649);
  const hard=clamp(Math.min(good-1,intervalDays(c.stability*(1+growth*.35)*.8,opts.desiredRetention)),1,3648);
  const easy=clamp(Math.max(good+1,intervalDays(c.stability*(1+growth*1.8)*1.3,opts.desiredRetention)),3,3650);
  const futurePasses=c.active_passes+(ACTIVE_STAGES.has(studyStage(c,trainingMode,opts))?1:0);
  if(c.fsrs_state==="mastered"||(futurePasses>=2&&good/(9*(1/opts.desiredRetention-1))>=90))return {hard:120,good:240,easy:365};
  return {hard,good,easy};
}
// Deliberately lightweight DSR heuristic, not official FSRS weights/training.
export function scheduleCard(raw,rating,settings={},now=Date.now(),trainingMode="auto",typedExact=false){
  if(typedExact&&typeof typedExact==="object")typedExact=typedExact.typedExact===true;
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
  if(success&&(ACTIVE_STAGES.has(studyStage(c,trainingMode,opts))||(trainingMode==="audio"&&typedExact===true)))next.active_passes=c.active_passes+1;
  let ms;
  const steps=opts.learningStepsMinutes;
  if(rating==="again"){
    next.fsrs_state=long||c.fsrs_state==="relearning"?"relearning":"learning";
    next.step_index=0;ms=steps[0]*MINUTE;
    if(long)next.active_passes=0;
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
const SCHEDULE_FIELDS=["status","fsrs_state","due_at","stability","difficulty","step_index","repetitions","lapses","consecutive_good","active_passes"];
export function sameSchedule(a,b){if(!a||!b||a.updated_at!==b.updated_at)return false;return SCHEDULE_FIELDS.every(f=>a[f]===b[f]);}
export function senseSlug(text){return String(text||"").normalize("NFKC").toLocaleLowerCase("ru").replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-+|-+$/g,"").slice(0,40)||"sense";}
export function senseCardKey(lemma,meaning){return `card:${keyText(lemma)}::${senseSlug(meaning)}`;}
const stripAccents=s=>String(s||"").normalize("NFD").replace(/\u0301/g,"").normalize("NFC");
export function normalizeRu(s){return stripAccents(s).toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/\([^)]*\)/g," ").replace(/\s+/g," ").trim().replace(/^\d{1,2}\s*[).]\s*/,"");}
export function splitMeanings(text){return String(text||"").split(/[,;\/]/).map(normalizeRu).map(x=>x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"")).filter(Boolean);}
export function extractAltMeanings(ruCore,limit=12){const out=[];for(const m of splitMeanings(ruCore)){if(m.length<2||m.length>40||out.includes(m))continue;out.push(m);if(out.length>=limit)break;}return out;}
function lev(a,b){const n=a.length,m=b.length;if(!n)return m;if(!m)return n;let p=Array.from({length:m+1},(_,j)=>j);for(let i=1;i<=n;i++){const c=[i];for(let j=1;j<=m;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=c;}return p[m];}
const ruMatch=(x,y)=>x===y||(Math.min(x.length,y.length)>=5&&lev(x,y)<=1);
const commonPrefix=(x,y)=>{let n=0;while(n<x.length&&n<y.length&&x[n]===y[n])n++;return n;};
const ruClose=(x,y)=>x!==y&&((ruMatch(x,y)&&!(x.length!==y.length&&commonPrefix(x,y)<2))||(Math.min(x.length,y.length)>=9&&lev(x,y)<=2&&commonPrefix(x,y)>=3));
const UKUS_KEEP=new Set(["four","hour","tour","pour","sour","your","flour","rise","wise","prise","guise","raise","praise","noise","poise","arise","precise","promise","bruise","cruise","revise","expertise"]);
const normEnWord=w=>{if(w.length<5||UKUS_KEEP.has(w))return w;
  if(w.length>=6&&/ising$/.test(w))return w.replace(/ising$/,"izing");
  if(w.length>=6&&/ised$/.test(w))return w.replace(/ised$/,"ized");
  if(w.length>=6&&/ise$/.test(w))return w.replace(/ise$/,"ize");
  if(/[a-z]{2,}our$/.test(w))return w.replace(/our$/,"or");
  if(/[a-z]{2,}tre$/.test(w))return w.replace(/tre$/,"ter");
  if(/[a-z]{2,}bre$/.test(w))return w.replace(/bre$/,"ber");
  return w;};
const normEn=s=>{let x=String(s||"").normalize("NFKC").toLocaleLowerCase("en").replace(/[’‘ʼ]/g,"'").replace(/\s+/g," ").trim();
  const m=x.match(/^to\s+(.+)$/);if(m)x=m[1];
  return x.split(" ").map(normEnWord).join(" ");};
export {normEn};
export function checkMeaningAnswer(userInput,card,{activeSense=null,direction="ru"}={}){
  if(direction==="en"){
    const u=normEn(userInput);if(!u)return {status:"miss",expected:card.lemma||""};
    const forms=[card.lemma,card.surface,activeSense?.lemma,...(card.synonyms_en||[])].filter(Boolean).map(normEn);
    if(forms.includes(u))return {status:"exact"};
    if(forms.some(f=>Math.min(f.length,u.length)>=4&&lev(f,u)<=1))return {status:"close",expected:card.lemma};
    return {status:"miss",expected:card.lemma};
  }
  const answers=splitMeanings(userInput);const target=activeSense?.meaning_ru||card.translation||"";const targets=splitMeanings(target);
  const all=[...(card.senses||[]).map(s=>({m:s.meaning_ru,list:splitMeanings(s.meaning_ru)})),{m:card.translation,list:splitMeanings(card.translation)},...(card.alt_meanings||[]).map(a=>({m:a,list:[normalizeRu(a)]}))];
  const whole=normalizeRu(userInput).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"");
  const isKnown=a=>all.some(o=>o.list.includes(a));
  if(targets.includes(whole)&&whole)return {status:"exact"};
  const hit=answers.filter(a=>targets.includes(a));
  if(hit.length){
    const junk=answers.filter(a=>!isKnown(a)&&!all.some(o=>o.list.some(t=>ruClose(a,t))));
    if(junk.length)return {status:"close",partial:true,target,junk};
    return {status:"exact"};
  }
  for(const a of answers)for(const o of all)if(o.list.includes(a))return {status:"other_sense",matched:o.m,target};
  for(const a of answers){
    if(targets.some(t=>ruClose(a,t)))return {status:"close",target};
    for(const o of all)if(o.list.some(t=>ruClose(a,t)))return {status:"close",matched:o.m,target};
  }
  const known=[...new Set([target,...(card.senses||[]).map(s=>s.meaning_ru),card.translation].filter(Boolean))];
  return {status:"miss",target,all:known};
}
const normCtx=s=>String(s||"").replace(/\s+/g," ").trim().toLocaleLowerCase("en");
export function isMature(card){return int(card.repetitions)>=3||num(card.stability)>=7||num(card.interval_days)>=7;}
const lastTransfer=new Map();
export function pickTransferContext(card){
  const base={context:card.context||"",context_ru:card.context_ru||"",transfer:false,audio:null,senseId:null};
  if(!(int(card.repetitions)>=2||num(card.stability)>=5||isMature(card)))return base;
  const cur=normCtx(card.context);
  const ok=t=>{const x=String(t||"");return x.trim()&&normCtx(x)!==cur&&makeCloze({...card,context:x}).matched;};
  const cands=[...(card.contexts||[]).map(c=>({...c,senseId:c.senseId||c.sense_id||null})),...(card.senses||[]).filter(s=>s.context).map(s=>({context:s.context,context_ru:s.context_ru,senseId:s.id||null,book_id:s.book_id,chapter_id:s.chapter_id,chunk_id:s.chunk_id,audio_start_ms:s.audio_start_ms,audio_end_ms:s.audio_end_ms})),
    ...(card.en_example?[{context:card.en_example,context_ru:""}]:[]),...(card.transfer_example?[{context:card.transfer_example,context_ru:""}]:[])];
  const seen=new Set(),pool=[];
  for(const c of cands){const n=normCtx(c.context);if(seen.has(n)||!ok(c.context))continue;seen.add(n);pool.push(c);}
  if(!pool.length)return base;
  const last=lastTransfer.get(card.key);
  const c=pool.find(x=>normCtx(x.context)!==last)||pool[0];
  lastTransfer.set(card.key,normCtx(c.context));
  return {context:c.context,context_ru:c.context_ru||"",transfer:true,senseId:c.senseId||null,audio:c.audio_end_ms>c.audio_start_ms?{book_id:c.book_id,chapter_id:c.chapter_id,chunk_id:c.chunk_id,audio_start_ms:c.audio_start_ms,audio_end_ms:c.audio_end_ms}:null};
}
export function contextLabel(p){return p.transfer?"Новый контекст (перенос)":"Контекст из книги";}
export function addSenseToCard(card,{meaning_ru,context,context_ru,book_id,chapter_id,chunk_id,audio_start_ms,audio_end_ms},now=Date.now()){
  const c={...card};const LIM=20;
  const push=(list,item)=>{const out=[...list,item];if(out.length<=LIM)return out;const i=out.findIndex(x=>x.source!=="manual"&&x!==item);out.splice(i>=0?i:0,1);return out;};
  if(meaning_ru){c.senses=push(c.senses||[],{id:senseSlug(meaning_ru)+"-"+now.toString(36),meaning_ru,context,context_ru,book_id,chapter_id,chunk_id,audio_start_ms,audio_end_ms,source:"manual"});c.alt_meanings=extractAltMeanings([...(c.alt_meanings||[]),meaning_ru].join(", "),20);}
  if(context&&normCtx(context)!==normCtx(c.context)&&!(c.contexts||[]).some(x=>normCtx(x.context)===normCtx(context)))c.contexts=push(c.contexts||[],{context,context_ru,book_id,chapter_id,chunk_id,audio_start_ms,audio_end_ms,added_at:now});
  c.updated_at=now;return c;
}
export function contrastPair(card,cards){
  const lem=keyText(card.lemma),t=keyText(card.confusable_with);let other=null;
  if(t&&t!==lem)other=cards.find(c=>c.key!==card.key&&keyText(c.lemma)===t)||{lemma:card.confusable_with,virtual:true};
  else{
    const tags=new Set(card.tags||[]);let best=null,bs=1e9;
    for(const c of cards){
      if(c.key===card.key||c.status==="known"||keyText(c.lemma)===lem||c.lemma===card.lemma)continue;
      if(card.pos&&c.pos!==card.pos)continue;
      const l=keyText(c.lemma),d=lev(lem,l),lim=Math.min(lem.length,l.length)<=4?1:2;if(d>lim)continue;
      const shared=(c.tags||[]).filter(x=>tags.has(x)).length,score=d*10-shared*2;
      if(score<bs){bs=score;best=c;}
    }
    other=best;
  }
  return other?{a:card,b:other}:null;
}
export function initialGridPatch(){return null;}
export function deckMatches(c,deck="Все слова"){
  if(["Все","Все слова",null,undefined].includes(deck))return true;
  const book=Boolean(c.book_id)||c.tags?.some(t=>t==="Книга"||t==="C2 Оригинал");
  if(deck==="Книга")return book;
  if(deck==="IELTS")return !book||c.tags?.includes("IELTS");
  return c.tags?.includes(deck)||false;
}
export function ieltsPool(cards,now=Date.now()){
  return cards.map(c=>migrateCard(c,now)).filter(c=>c.status!=="known"&&c.lemma&&(deckMatches(c,"IELTS")||deckMatches(c,"Книга"))&&(c.translation||c.en_def));
}
export function newAllowance(options,now=Date.now()){
  const date=dayKey(new Date(now));return Math.max(0,options.newCardsPerDay+(options.bonusNew.date===date?options.bonusNew.count:0)-(options.newHistory[date]?.length||0));
}
export function buildQueue(cards,options,deck="Все слова",now=Date.now(),session="day"){
  const active=cards.map(c=>migrateCard(c,now)).filter(c=>c.status!=="known"&&deckMatches(c,deck));
  const due=active.filter(c=>c.fsrs_state!=="new"&&c.due_at<=now).sort((a,b)=>a.due_at-b.due_at);
  const fresh=active.filter(c=>c.fsrs_state==="new").sort((a,b)=>((b.zipf??0)+academicScore(b))-((a.zipf??0)+academicScore(a))||num(a.created_at)-num(b.created_at)||a.key.localeCompare(b.key)).slice(0,newAllowance(options,now));
  if(session==="morning")return due;
  if(session==="return")return due.sort((a,b)=>(b.zipf??-Infinity)-(a.zipf??-Infinity)||retrievability(b,now)-retrievability(a,now)).slice(0,12);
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
function wordForms(b){const f=new Set([b]);
  if(/[^aeiou]y$/.test(b)){const x=b.slice(0,-1);f.add(x+"ies");f.add(x+"ied");f.add(b+"ing");f.add(b+"s");}
  else{f.add(b+"s");f.add(b+"es");f.add(b+"ed");f.add(b+"ing");f.add(b+"d");if(b.endsWith("e"))f.add(b.slice(0,-1)+"ing");
    if(/[^aeiou][aeiou][^aeiouwxy]$/.test(b)){const l=b.slice(-1);f.add(b+l+"ed");f.add(b+l+"ing");}}
  return [...f];}
function escaped(v){return v.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}
export function makeCloze(card){
  const context=String(card.context||"");if(!context.trim())return {text:"",matched:false,noContext:true,answer:card.surface||card.lemma||""};
  const targets=[...new Set([card.surface,card.lemma].filter(Boolean).map(String))].sort((a,b)=>b.length-a.length);
  for(const rawTarget of targets){const target=rawTarget.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"");if(!target)continue;
    const parts=target.split(/\s+/).map(p=>escaped(p).replace(/[’']/g,"['’]"));
    const re=new RegExp(`(^|[^\\p{L}\\p{N}])(${parts.join("\\s+")})(?=$|[^\\p{L}\\p{N}])`,"giu");
    let matched=false;const text=context.replace(re,(_,prefix)=>{matched=true;return prefix+"______";});
    if(matched)return {text,matched:true,noContext:false,answer:target};
  }
  for(const rawTarget of targets){const target=rawTarget.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"");if(!target||target.length<3)continue;
    const words=target.split(/\s+/),first=words[0].toLowerCase();if(!/^[a-z]+$/.test(first))continue;
    const forms=wordForms(first).sort((a,b)=>b.length-a.length).map(escaped);
    const rest=words.slice(1).map(p=>escaped(p).replace(/[’']/g,"['’]"));
    const re=new RegExp(`(^|[^\\p{L}\\p{N}])((?:${forms.join("|")})${rest.map(r=>"\\s+"+r).join("")})(?=$|[^\\p{L}\\p{N}])`,"iu");
    const m=re.exec(context);if(!m)continue;
    return {text:context.slice(0,m.index)+m[1]+"______"+context.slice(m.index+m[0].length),matched:true,noContext:false,answer:m[2],inflected:true};
  }
  return {text:context,matched:false,noContext:false,answer:card.surface||card.lemma||""};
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
const csvRows=cards=>{const r=[["Word","IPA","Translation","Context","Context_RU","Note","Tags"]];
  for(const c of cards){const extra=(c.senses?.length||0)>1||(c.senses?.length||0)>0?[...new Set((c.senses||[]).map(x=>x.meaning_ru).filter(m=>m&&m!==c.translation))]:[];
    const tr=[c.translation,...extra].filter(Boolean).join(" | ");
    r.push([c.lemma,c.ipa,tr,c.context,c.context_ru,c.note,(c.tags||[]).map(t=>String(t).trim().replace(/\s+/g,"_")).join(" ")]);}
  return r;};
export function ankiCSV(cards){const q=v=>'"'+String(v??"").replaceAll('"','""')+'"';return "\uFEFF"+csvRows(cards).map(row=>row.map(q).join(";")).join("\r\n")+"\r\n";}
export function safeCell(v){let x=String(v??"");if(/^[\s\u00A0]*[=+\-@\t\r\n]/.test(x))x="'"+x;return x;}
export function safeSpreadsheetCSV(cards){const q=v=>'"'+safeCell(v).replaceAll('"','""')+'"';return "\uFEFF"+csvRows(cards).map(row=>row.map(q).join(";")).join("\r\n")+"\r\n";}
export function downloadText(text,filename,type){const url=URL.createObjectURL(new Blob([text],{type})),a=node("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}

function renderImportChecklist(host,r){
  const ul=(title,items)=>{const box=node("div");box.append(node("strong",title));const l=node("ul");for(const t of items)l.append(node("li",t));box.append(l);return box;};
  host.replaceChildren(
    ul("Восстановлено:",[`Карточки: ${r.cards}`,`Прогресс книг: ${r.books}`,`Закладки: ${r.bookmarks}`,`Настройки и профиль: ${r.settings}`,`Пропущено более новых: ${r.skipped}`]),
    ul("Нужно добавить вручную на новом устройстве:",["Файлы книг .zip и аудио .m4b (на Полке)","API-ключи ИИ (Настройки → Система и ИИ)","При желании — файл ИИ-заметок"]),
    node("p","Для применения всех настроек перезапустите приложение.","srs-muted"));
}
function needActiveBadge(c){const passes=int(c.active_passes);if(c.fsrs_state==="mastered"||!(Number(c.stability)>=90)||passes>=2)return null;return node("span",`Нужен активный повтор (${passes}/2)`,"srs-need-active");}
const SETTINGS_KEYS=["app","dictionary","srs","learning","profile","ai"];
export function validateBackup(input){
  if(!plain(input)||input.type!=="ear_full_backup"||input.schema_version!=="1.0"||!finiteNonnegative(input.exported_at))throw Error("Это не ear_full_backup версии 1.0.");
  const out={type:input.type,schema_version:input.schema_version,exported_at:input.exported_at};
  for(const store of STORE_NAMES){
    if(!Array.isArray(input[store])||input[store].length>100000)throw Error("Неверный раздел: "+store);const seen=new Set();
    out[store]=input[store].filter(raw=>store!=="settings"||!plain(raw)||SETTINGS_KEYS.includes(raw.key)).map(raw=>{
      if(!plain(raw)||typeof raw.key!=="string"||!raw.key||raw.key.length>1000||seen.has(raw.key))throw Error("Неверный/повторный key: "+store);
      seen.add(raw.key);const r=clone(raw);
      if(store==="settings"){
        if(!plain(r.value))throw Error("Неверные настройки");
        if(r.key==="app")r.value=normalizeSettings(r.value);
        if(["profile","learning","ai"].includes(r.key))scanSafe(r.value);
        if(r.key==="profile")validateZoneProfile(r.value);
        if(r.key==="srs")r.value=normalizeSRSSettings(r.value);
        if(r.key==="dictionary"&&typeof r.value.autoPauseOnWordTap!=="boolean")throw Error("Неверная автопауза");
      }
      if(store==="progress"&&(r.book_id!==r.key||!Number.isInteger(r.chapter_index)||r.chapter_index<0||!finiteNonnegative(r.current_time_ms)||!finiteNonnegative(r.updated_at)))throw Error("Неверный прогресс");
      if(store==="bookmarks"&&typeof r.book_id!=="string")throw Error("Неверная закладка");
      if(store==="bookmarks"&&r.inboxStatus!==undefined&&!["pending","done"].includes(r.inboxStatus))throw Error("Неверный inboxStatus");
      if(store==="srs_cards"){
        if(!/^card:[^\s].*/.test(r.key)||typeof r.lemma!=="string"||!r.lemma.trim()||!finiteNonnegative(r.due_at)||!finiteNonnegative(r.updated_at))throw Error("Неверная SRS-карточка");
        if(r.status!==undefined&&!["active","known"].includes(r.status))throw Error("Неверный status");
        r.status=r.status||"active";
        if(r.fsrs_state!==undefined&&!["new","learning","review","relearning","mastered"].includes(r.fsrs_state))throw Error("Неверный fsrs_state");
        for(const f of ["stage_index","repetitions","lapses","step_index","consecutive_good","active_passes"])if(r[f]!==undefined&&(!Number.isInteger(r[f])||r[f]<0))throw Error("Неверное целое: "+f);
        for(const f of ["interval_days","ease","audio_start_ms","audio_end_ms","created_at","last_review_at"])if(r[f]!==undefined&&!finiteNonnegative(r[f]))throw Error("Неверное время/число: "+f);
        if(r.stability!==undefined&&(!Number.isFinite(r.stability)||r.stability<=0))throw Error("Неверная стабильность");
        if(r.difficulty!==undefined&&(!Number.isFinite(r.difficulty)||r.difficulty<1||r.difficulty>10))throw Error("Неверная сложность");
        if(r.colorHex!==undefined&&(typeof r.colorHex!=="string"||!/^#[0-9a-fA-F]{6}$/.test(r.colorHex)))throw Error("Неверный colorHex");
        if(r.imageUrl!==undefined&&(typeof r.imageUrl!=="string"||r.imageUrl.length>500||!/^https:\/\//.test(r.imageUrl)))throw Error("Неверный imageUrl");
        if(r.zipf!==undefined&&r.zipf!==null&&(!Number.isFinite(r.zipf)||r.zipf<0||r.zipf>10))throw Error("Неверная частотность");
        if(r.tags!==undefined&&(!Array.isArray(r.tags)||r.tags.some(t=>typeof t!=="string")))throw Error("Неверные теги");
        for(const f of ["translation","surface","ipa","ipa_us","pos","context","context_ru","note","book_id","chapter_id","chunk_id","en_def","en_example","confusable_with","transfer_example"])if(r[f]!==undefined&&typeof r[f]!=="string")throw Error("Неверный текст: "+f);
        if(r.alt_meanings!==undefined){if(!Array.isArray(r.alt_meanings)||r.alt_meanings.length>50||r.alt_meanings.some(t=>typeof t!=="string"||t.length>120))throw Error("Неверные alt_meanings");r.alt_meanings=[...new Set(r.alt_meanings.map(t=>t.trim()).filter(Boolean))].slice(0,20);}
        if(r.synonyms_en!==undefined&&(!Array.isArray(r.synonyms_en)||r.synonyms_en.length>20||r.synonyms_en.some(t=>typeof t!=="string"||t.length>120)))throw Error("Неверные synonyms_en");
        const LIMITS={meaning_ru:300,context:1000,context_ru:1000,en_def:400,id:80};
        for(const f of ["senses","contexts"])if(r[f]!==undefined){
          if(!Array.isArray(r[f])||r[f].length>50||r[f].some(x=>!plain(x)||(f==="senses"?typeof x.meaning_ru!=="string":typeof x.context!=="string")))throw Error("Неверный список: "+f);
          for(const x of r[f]){
            for(const [k,max]of Object.entries(LIMITS))if(x[k]!==undefined&&(typeof x[k]!=="string"||x[k].length>max))throw Error(`Неверное поле ${f}.${k}`);
            for(const k of ["audio_start_ms","audio_end_ms"])if(x[k]!==undefined&&!finiteNonnegative(x[k]))throw Error(`Неверное время ${f}.${k}`);
            if(x.audio_start_ms!==undefined&&x.audio_end_ms!==undefined&&x.audio_start_ms>x.audio_end_ms)throw Error(`Неверный диапазон аудио ${f}`);
          }
          r[f]=r[f].slice(0,20);
        }
      }
      return r;
    });
  }return out;
}
const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;

function validateZoneProfile(v){
  if(!plain(v))throw Error("Неверный профиль");
  const list=(key,max)=>{
    const x=v[key];if(x===undefined)return null;
    if(!Array.isArray(x)||x.length>max)throw Error("Неверный список профиля: "+key);
    return x;
  };
  const text=(x,max,label)=>{if(typeof x!=="string"||!x||x.length>max)throw Error("Неверное поле профиля: "+label);return x;};
  const phrases=list("phraseArchive",150);
  if(phrases)for(const x of phrases){if(!plain(x))throw Error("Неверная фраза");text(x.id,160,"phraseArchive.id");text(x.text,1500,"phraseArchive.text");if(x.sourceType!==undefined&&!["book","ai","ielts","manual"].includes(x.sourceType))throw Error("Неверный sourceType");for(const k of ["source","bookTitle","chapterTitle","firstAttempt","note","date","cardKey"])if(x[k]!==undefined&&typeof x[k]!=="string")throw Error("Неверный текст фразы: "+k);if(x.targetLemmas!==undefined&&(!Array.isArray(x.targetLemmas)||x.targetLemmas.length>20||x.targetLemmas.some(t=>typeof t!=="string"||t.length>120)))throw Error("Неверные targetLemmas");}
  const journal=list("zoneJournal",120);
  if(journal)for(const x of journal){if(!plain(x)||typeof x.id!=="string"||!x.id||x.id.length>160||typeof x.date!=="string"||!DATE_RE.test(x.date)||typeof x.text!=="string"||x.text.length>1000)throw Error("Неверная запись журнала");if(x.artifactId!==undefined&&typeof x.artifactId!=="string")throw Error("Неверный artifactId");}
  const stashes=list("stashesFound",120);
  if(stashes)for(const x of stashes){if(!plain(x)||typeof x.id!=="string"||!x.id||x.id.length>180)throw Error("Неверный тайник");for(const k of ["bookId","chapterId"])if(x[k]!==undefined&&typeof x[k]!=="string")throw Error("Неверный текст тайника: "+k);for(const k of ["rare","oldFriends"])if(x[k]!==undefined&&(!Array.isArray(x[k])||x[k].length>6||x[k].some(t=>typeof t!=="string"||t.length>120)))throw Error("Неверный список тайника: "+k);}
  const snaps=list("monthlySnapshots",24);
  if(snaps)for(const x of snaps){if(!plain(x)||typeof x.month!=="string"||!/^\d{4}-\d{2}$/.test(x.month))throw Error("Неверный месячный срез");if(x.samplePhraseId!==undefined&&typeof x.samplePhraseId!=="string")throw Error("Неверный samplePhraseId");}
  const belt=list("artifactBelt",2);
  if(belt&&belt.some(x=>typeof x!=="string"||!x||x.length>120))throw Error("Неверный пояс артефактов");
  const artifacts=v.zoneArtifacts;
  if(artifacts!==undefined){if(!plain(artifacts))throw Error("Неверные артефакты");for(const [k,t]of Object.entries(artifacts))if(POLLUTION.has(k)||!Number.isFinite(Number(t))||Number(t)<=0)throw Error("Неверный артефакт");}
  const surprises=list("zoneSurprises",80);
  if(surprises)for(const x of surprises)if(!plain(x)||typeof x.id!=="string"||!x.id||typeof x.date!=="string"||!DATE_RE.test(x.date))throw Error("Неверный сюрприз");
}
const POLLUTION=new Set(["__proto__","constructor","prototype"]),RAW_KEYS=new Set(["geminiKey","groqKey","openrouterKey"]);
function scanSafe(v,depth=0){
  if(depth>8)throw Error("Слишком глубокая вложенность настроек");
  if(Array.isArray(v)){if(v.length>100000)throw Error("Слишком длинный список");for(const x of v)scanSafe(x,depth+1);return;}
  if(v&&typeof v==="object"){for(const k of Object.keys(v)){if(POLLUTION.has(k)||RAW_KEYS.has(k))throw Error("Недопустимый ключ в настройках: "+k);scanSafe(v[k],depth+1);}}
}
const uniqArr=(a,b,max)=>[...new Set([...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])].filter(x=>typeof x==="string"&&x&&x.length<200))].slice(-max);
const maxMap=(a,b,keep=null,dateKeys=false)=>{const out={};for(const src of [a,b])if(plain(src))for(const [k,v]of Object.entries(src)){if(POLLUTION.has(k)||!Number.isFinite(Number(v))||Number(v)<=0)continue;out[k]=Math.max(out[k]||0,Number(v));}
  let e=Object.entries(out);if(keep){e=dateKeys?e.sort((x,y)=>x[0]<y[0]?-1:1).slice(-keep):e.sort((x,y)=>y[1]-x[1]).slice(0,keep);}return Object.fromEntries(e);};
const minStampMap=(a,b)=>{const out={};for(const src of [a,b])if(plain(src))for(const [k,v]of Object.entries(src)){const t=Number(v);if(POLLUTION.has(k)||!Number.isFinite(t)||t<=0)continue;out[k]=k in out?Math.min(out[k],t):t;}return out;};
export function mergeOutputWords(a,b){
  const map=new Map();
  for(const x of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])]){
    if(!plain(x)||typeof x.lemma!=="string")continue;const lemma=x.lemma.trim().toLowerCase().slice(0,80);if(!lemma)continue;
    const e={lemma,cardKey:typeof x.cardKey==="string"?x.cardKey.slice(0,300):"",lastUsedDate:DATE_RE.test(x.lastUsedDate)?x.lastUsedDate:"",count:Math.max(1,Math.floor(Number(x.count))||1)};
    const ex=map.get(lemma);
    map.set(lemma,ex?{lemma,cardKey:ex.cardKey||e.cardKey,lastUsedDate:ex.lastUsedDate>e.lastUsedDate?ex.lastUsedDate:e.lastUsedDate,count:Math.max(ex.count,e.count)}:e);
  }
  return [...map.values()].sort((x,y)=>x.lastUsedDate<y.lastUsedDate?-1:x.lastUsedDate>y.lastUsedDate?1:0).slice(-500);
}
export function mergeFluencyRuns(a,b){
  const seen=new Set(),out=[];
  for(const x of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])]){
    if(!plain(x)||!DATE_RE.test(x.date))continue;
    const r={date:x.date,bookId:typeof x.bookId==="string"?x.bookId.slice(0,120):"",chapterIndex:Math.max(0,Math.floor(Number(x.chapterIndex))||0),words:Math.max(0,Math.floor(Number(x.words))||0),sec:Math.max(0,Math.floor(Number(x.sec))||0),wpm:Math.max(0,Math.floor(Number(x.wpm))||0)};
    if(!r.words||!r.sec)continue;const k=`${r.date}|${r.bookId}|${r.chapterIndex}|${r.wpm}`;if(seen.has(k))continue;seen.add(k);out.push(r);
  }
  return out.sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:0).slice(-30);
}
const mergeZoneRecords=(a,b,max,key)=>{const out=new Map();for(const src of [Array.isArray(b)?b:[],Array.isArray(a)?a:[]])for(const x of src){if(!plain(x)||typeof x[key]!=="string"||!x[key])continue;out.set(x[key],x);}return [...out.values()].slice(-max);};
export function mergeProfileValue(local,imported){
  const L=plain(local)?local:{},I=plain(imported)?imported:{};
  const maxN=f=>Math.max(0,Number(L[f])||0,Number(I[f])||0);
  const awards=new Map();for(const x of [...(Array.isArray(I.comebackAwards)?I.comebackAwards:[]),...(Array.isArray(L.comebackAwards)?L.comebackAwards:[])])if(plain(x)&&DATE_RE.test(x.date))awards.set(x.date,{date:x.date,gapDays:Math.max(1,Math.floor(Number(x.gapDays))||1)});
  const dates=[L.lastActiveDate,I.lastActiveDate].filter(d=>typeof d==="string"&&DATE_RE.test(d)).sort();
  const out={...I,...L,
    unlockedRelics:minStampMap(L.unlockedRelics,I.unlockedRelics),
    comebackAwards:[...awards.values()].sort((x,y)=>x.date<y.date?-1:1).slice(-50),
    chaptersCompleted:uniqArr(I.chaptersCompleted,L.chaptersCompleted,2000),
    goldenDays:uniqArr(I.goldenDays,L.goldenDays,180).sort(),frozenDates:uniqArr(I.frozenDates,L.frozenDates,180).sort(),
    themesTried:uniqArr(I.themesTried,L.themesTried,6),leechKeys:uniqArr(I.leechKeys,L.leechKeys,300),
    booksCompleted:uniqArr(I.booksCompleted,L.booksCompleted,500),pendingReveals:uniqArr(I.pendingReveals,L.pendingReveals,60),
    listenByDay:maxMap(L.listenByDay,I.listenByDay,180,true),listenByBook:maxMap(L.listenByBook,I.listenByBook,200),
    listenByPeriod:{...maxMap(L.listenByPeriod,I.listenByPeriod)},
    casesOpened:minStampMap(L.casesOpened,I.casesOpened),
    lastActiveDate:dates.length?dates[dates.length-1]:"",
    whiteDoorTriggered:L.whiteDoorTriggered===true||I.whiteDoorTriggered===true,backfilled:L.backfilled===true||I.backfilled===true,
    pendingComeback:plain(L.pendingComeback)?L.pendingComeback:null,
    outputWordsUsed:mergeOutputWords(L.outputWordsUsed,I.outputWordsUsed),outputSessionsDone:maxN("outputSessionsDone"),
    fluencyRuns:mergeFluencyRuns(L.fluencyRuns,I.fluencyRuns),
    zoneArtifacts:minStampMap(L.zoneArtifacts,I.zoneArtifacts),
    artifactBelt:(Array.isArray(L.artifactBelt)&&L.artifactBelt.length?uniqArr(L.artifactBelt,[],50).slice(0,2):uniqArr(I.artifactBelt,[],50).slice(0,2)),
    zoneJournal:mergeZoneRecords(L.zoneJournal,I.zoneJournal,120,"id"),
    phraseArchive:mergeZoneRecords(L.phraseArchive,I.phraseArchive,150,"id"),
    monthlySnapshots:mergeZoneRecords(L.monthlySnapshots,I.monthlySnapshots,24,"month"),
    zoneSurprises:mergeZoneRecords(L.zoneSurprises,I.zoneSurprises,80,"id"),
    zoneSurpriseBag:(Array.isArray(L.zoneSurpriseBag)&&L.zoneSurpriseBag.length?uniqArr(L.zoneSurpriseBag,[],48):uniqArr(I.zoneSurpriseBag,[],48)),
    zoneLastSurpriseDate:[L.zoneLastSurpriseDate,I.zoneLastSurpriseDate].filter(d=>typeof d==="string"&&DATE_RE.test(d)).sort().pop()||"",
    stashesFound:mergeZoneRecords(L.stashesFound,I.stashesFound,120,"id")};
  for(const f of ["listenSecTotal","handsFreeSecTotal","blurParagraphsRevealed","loopOrShadowUses","quickWarmupsDone","leechesTamed","nightListenSessions"])out[f]=maxN(f);
  return out;
}
export function mergeSrsSettingsValue(local,imported){
  const L=plain(local)?local:{},I=plain(imported)?imported:{};
  const nh={};for(const src of [L.newHistory,I.newHistory])if(plain(src))for(const [d,list]of Object.entries(src)){if(POLLUTION.has(d)||!Array.isArray(list))continue;nh[d]=[...new Set([...(nh[d]||[]),...list.filter(x=>typeof x==="string")])];}
  const nhKeys=Object.keys(nh).sort().slice(-35);
  return {...L,...I,history:Object.fromEntries(Object.entries(maxMap(L.history,I.history,35,true))),newHistory:Object.fromEntries(nhKeys.map(k=>[k,nh[k]]))};
}
export function mergeAiValue(local,imported){
  const I=plain(imported)?{...imported}:{},L=plain(local)?local:{};
  for(const k of RAW_KEYS)delete I[k];
  const state=["accepted","declined","unset"].includes(L.consentState)?L.consentState:"unset";
  I.consentState=state;I.consentAccepted=L.consentAccepted===true&&state==="accepted";
  return I;
}
const dedupeBy=(list,keyFn,max)=>{const seen=new Set(),out=[];for(const x of list){if(!plain(x))continue;const keys=keyFn(x).filter(Boolean);if(keys.some(k=>seen.has(k)))continue;keys.forEach(k=>seen.add(k));out.push(x);if(out.length>=max)break;}return out;};
const stable=v=>JSON.stringify(v,(k,x)=>plain(x)?Object.fromEntries(Object.entries(x).sort((a,b)=>a[0]<b[0]?-1:1)):x);
export function mergeCardRecords(before,incoming){
  const newer=(before.updated_at||before.created_at||0)>(incoming.updated_at||incoming.created_at||0)?before:incoming,older=newer===before?incoming:before;
  const out={...older,...newer};
  if(Array.isArray(newer.senses))out.senses=dedupeBy([...newer.senses,...(Array.isArray(older.senses)?older.senses:[])],x=>[x.id,normalizeRu(x.meaning_ru)],20);else delete out.senses;
  if(Array.isArray(newer.contexts))out.contexts=dedupeBy([...newer.contexts,...(Array.isArray(older.contexts)?older.contexts:[])],x=>[normCtx(x.context)],20);else delete out.contexts;
  if(Array.isArray(newer.alt_meanings))out.alt_meanings=[...new Set([...newer.alt_meanings,...(Array.isArray(older.alt_meanings)?older.alt_meanings:[])].map(x=>String(x).trim()).filter(Boolean))].slice(0,20);else delete out.alt_meanings;
  return out;
}
export function planMerge(incoming,existing){
  const writes=Object.fromEntries(STORE_NAMES.map(s=>[s,[]]));let skipped=0;
  for(const s of STORE_NAMES){const old=new Map((existing[s]||[]).map(r=>[r.key,r]));
    for(const r of incoming[s]){
      if(s==="settings"&&!SETTINGS_KEYS.includes(r.key))continue;const before=old.get(r.key);
      if(s==="settings"){
        const rec={...before,...r};
        if(r.key==="profile")rec.value=mergeProfileValue(before?.value,r.value);
        else if(r.key==="srs")rec.value=mergeSrsSettingsValue(before?.value,r.value);
        else if(r.key==="ai")rec.value=mergeAiValue(before?.value,r.value);
        writes[s].push(rec);continue;
      }
      if(s==="srs_cards"&&before){
        const merged=mergeCardRecords(before,r);
        if(stable(merged)===stable(before)){skipped++;continue;}
        writes[s].push(merged);continue;
      }
      if(before&&(before.updated_at||before.created_at||0)>(r.updated_at||r.created_at||0)){skipped++;continue;}
      writes[s].push({...before,...r});
    }}
  return {writes,summary:{cards:writes.srs_cards.length,books:new Set(writes.progress.map(r=>r.book_id)).size,bookmarks:writes.bookmarks.length,settings:writes.settings.length,skipped}};
}
async function openExistingDB(storage){
  if(storage.backend!=="indexeddb"||!globalThis.indexedDB)return null;
  return new Promise((resolve,reject)=>{const r=indexedDB.open("ear_pwa_db",1);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error("Ошибка открытия базы"));r.onblocked=()=>reject(Error("Закройте другие вкладки"));});
}
async function databaseSnapshot(storage){const db=await openExistingDB(storage);if(!db)return Object.fromEntries(await Promise.all(STORE_NAMES.map(async s=>[s,await storage.all(s)])));try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE_NAMES,"readonly"),out={};for(const s of STORE_NAMES){const r=tx.objectStore(s).getAll();r.onsuccess=()=>out[s]=r.result;}tx.oncomplete=()=>resolve(out);tx.onerror=tx.onabort=()=>reject(tx.error||Error("Ошибка чтения базы"));});}finally{db.close();}}
/* v2.7: одно переиспользуемое соединение для частых записей (оценки карточек); сбрасывается при close/versionchange. */
let sharedDb=null;
export function resetSharedDb(){const p=sharedDb;sharedDb=null;p?.then(db=>{try{db.close();}catch{/* ok */}}).catch(()=>{});}
function getSharedDB(storage){
  if(storage.backend!=="indexeddb"||!globalThis.indexedDB)return null;
  if(!sharedDb)sharedDb=openExistingDB(storage).then(db=>{db.onversionchange=()=>{try{db.close();}catch{/* ok */}sharedDb=null;};db.onclose=()=>{sharedDb=null;};return db;}).catch(e=>{sharedDb=null;throw e;});
  return sharedDb;
}
async function writeRecords(storage,writes){
  const names=Object.keys(writes);
  const attempt=async()=>{const db=await getSharedDB(storage);if(!db)return false;
    await new Promise((resolve,reject)=>{const tx=db.transaction(names,"readwrite");for(const s of names)for(const r of writes[s])tx.objectStore(s).put(r);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error("Запись отменена"));});return true;};
  if(storage.backend==="indexeddb"&&globalThis.indexedDB){
    try{if(await attempt())return;}catch(e){if(e?.name!=="InvalidStateError")throw e;sharedDb=null;if(await attempt())return;}
  }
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
  stop(){this.token++;clearInterval(this.timer);this.timer=null;this.pendingCancel?.();this.pendingCancel=null;try{this.el.pause();}catch{}this.el.ontimeupdate=null;this.el.onended=null;this.el.onerror=null;}
  release(){this.stop();this.el.removeAttribute("src");this.el.load();for(const u of this.urls.values())URL.revokeObjectURL(u);this.urls.clear();this.bookId=null;}
  destroy(){this.release();this.app.audio.el.removeEventListener("play",this.onMainPlay);}
  async play(card,{rate=null,quiet=false}={}){
    const start=card.audio_start_ms;if(!card.book_id||!finiteNonnegative(start)||!(card.audio_end_ms>start)){if(!quiet)this.app.notify("У карточки нет книжного аудиоотрывка.");return false;}
    if(this.bookId!==card.book_id)this.release();else this.stop();const token=this.token;this.bookId=card.book_id;let ok=false;
    try{let url=this.urls.get(card.book_id);if(!url){const source=await this.app.storage.getAudio(card.book_id);if(token!==this.token)return false;if(!source?.file){if(!quiet)this.app.notify("Подключите .m4b в Библиотеке, чтобы слушать голос из книги");return false;}url=URL.createObjectURL(source.file.slice(0,source.file.size,"audio/mp4"));this.urls.set(card.book_id,url);}
      if(this.app.audio.playing)this.app.audio.pause();globalThis.speechSynthesis?.cancel();
      if(this.el.getAttribute("src")!==url||this.el.readyState<1){await new Promise((resolve,reject)=>{
        let timer;const clean=()=>{clearTimeout(timer);this.el.removeEventListener("loadedmetadata",loaded);this.el.removeEventListener("error",failed);if(this.pendingCancel===cancel)this.pendingCancel=null;};
        const loaded=()=>{clean();resolve();},failed=()=>{clean();reject(Error("Не удалось прочитать аудиоотрывок"));},cancel=()=>{clean();reject(new DOMException("Отменено","AbortError"));};
        this.pendingCancel=cancel;this.el.addEventListener("loadedmetadata",loaded);this.el.addEventListener("error",failed);timer=setTimeout(failed,15000);this.el.src=url;this.el.load();});}
      if(token!==this.token)return false;const duration=this.el.duration*1000,end=Math.min(card.audio_end_ms+80,Number.isFinite(duration)?duration:Infinity);if(start>=end)throw Error("Отрывок вне длительности аудио");
      this.el.currentTime=start/1000;this.el.playbackRate=Number.isFinite(rate)&&rate>0?clamp(rate,.5,1.2):this.app.audio.el.playbackRate||1;
      const check=()=>{if(this.el.currentTime*1000>=end)this.stop();};this.el.ontimeupdate=check;this.el.onended=()=>this.stop();this.el.onerror=()=>{this.stop();if(!quiet)this.app.notify("Ошибка воспроизведения отрывка");};this.timer=setInterval(check,25);await this.el.play();ok=token===this.token;return ok;
    }catch(e){if(token===this.token&&e.name!=="AbortError"){this.stop();if(!quiet)this.app.notify(e.message);}return false;}
    finally{if(!ok&&token===this.token){clearInterval(this.timer);this.timer=null;this.pendingCancel=null;this.el.ontimeupdate=null;this.el.onended=null;this.el.onerror=null;}}
  }
}
export function filterHandsFreeQueue(cards,options,now=Date.now()){const hour=new Date(now).getHours();if(!options?.handsFreeNightReviewOnly||hour<22&&hour>=5)return [...cards];return cards.filter(c=>c.fsrs_state!=="new");}
export class HandsFreePlayer {
  constructor(app,service,{excerpt=null}={}){this.app=app;this.service=service;this.excerpt=excerpt||new ExcerptPlayer(app);this.running=false;this.paused=false;this.generation=0;this.lock=null;this.wakePending=null;this.listeners=new Set();this.mediaOwned=false;this.controller=null;this.queue=[];this.index=0;this.onMainPlay=()=>{if(app.audio.playing)this.stop();};app.audio.el.addEventListener("play",this.onMainPlay);
    /* v1.9: аварийный выход (pagehide, возврат на вкладку книги, возврат на страницу) всегда возвращает обработчики MediaSession книги. */
    this.onPageHide=()=>{if(this.running)this.stop();else this.restoreMedia();};
    this.onNavigate=e=>{if(e?.detail?.view==="reader"){if(this.running)this.stop();else this.restoreMedia();}};
    this.onVisible=()=>{if(document.hidden)return;if(this.mediaOwned&&!this.running)this.restoreMedia();if(this.running&&!this.paused)void this.wake();};
    globalThis.addEventListener?.("pagehide",this.onPageHide);document.addEventListener?.("ear:navigate",this.onNavigate);document.addEventListener?.("visibilitychange",this.onVisible);}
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
    this.queue=filterHandsFreeQueue((cards||buildQueue(this.service.cards,this.service.options,deck)),this.service.options).map(clone);this.index=0;this.pauseSeconds=[2,3,4,5].includes(pauseSeconds)?pauseSeconds:3;this.includeExample=includeExample;this.running=!!this.queue.length;this.paused=false;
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
  destroy(){this.stop();this.excerpt.destroy();this.app.audio.el.removeEventListener("play",this.onMainPlay);globalThis.removeEventListener?.("pagehide",this.onPageHide);document.removeEventListener?.("ear:navigate",this.onNavigate);document.removeEventListener?.("visibilitychange",this.onVisible);this.listeners.clear();}
}

// ===== Release v1.1B: EWA games, swipes, phrase breakdown (pure helpers) =====
export const SWIPE = Object.freeze({intent:14,ratio:1.35,stamp:28,commit:85,fastV:.55,fastMin:40});
export const swipeIntent = (dx,dy) => Math.abs(dx)>SWIPE.intent && Math.abs(dx)>Math.abs(dy)*SWIPE.ratio;
export const swipeStamp = dx => dx>SWIPE.stamp?"good":dx<-SWIPE.stamp?"again":"";
export const swipeOutcome = (dx,vx=0) => Math.abs(dx)>=SWIPE.commit||(Math.abs(dx)>=SWIPE.fastMin&&Math.abs(vx)>=SWIPE.fastV)?(dx>0?"good":"again"):null;
export const swipeTransform = dx => `translateX(${dx}px) rotate(${dx*0.04}deg)`;
const rotateTo = (list,n) => list.length?[...list.slice(n%list.length),...list.slice(0,n%list.length)]:[];
export function shuffle(list,rng=Math.random){const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const shortText=(t,max)=>{t=String(t||"").replace(/\s+/g," ").trim();if(t.length<=max)return t;const cut=t.slice(0,max),sp=cut.lastIndexOf(" ");return (sp>max*.6?cut.slice(0,sp):cut).replace(/[,;:\s]+$/,"")+"…";};
export const PHRASE_STOPWORDS = new Set("a an the to of in on at for with by and or my your his her its our their one's ones someone somebody something".split(" "));
const PARTICLES = new Set("up out off on in down over away back around through along apart about across after ahead aside forward into under together by with at for".split(" "));
const tokenize = text => String(text||"").normalize("NFKC").replace(/[’‘ʼ]/g,"'").split(/[^\p{L}\p{N}'-]+/u).map(w=>w.replace(/^[-']+|[-']+$/g,"")).filter(Boolean);
export function phraseParts(card){
  const tokens=tokenize(card?.lemma||card?.surface||"");const lower=tokens.map(t=>t.toLocaleLowerCase("en"));
  const pairs=[];for(let i=0;i<tokens.length-1;i++)if(!PHRASE_STOPWORDS.has(lower[i])&&PARTICLES.has(lower[i+1]))pairs.push({text:lower[i]+" "+lower[i+1],at:i});
  const words=[];lower.forEach((w,i)=>{if(!PHRASE_STOPWORDS.has(w)&&w.length>1)words.push({text:w,at:i});});
  return {tokens:lower,pairs,words};
}
const PHRASE_CACHE = new Map();
export function clearPhraseCache(){PHRASE_CACHE.clear();}
async function lookupPart(dictionary,text,cache,wantPhrase){
  const key=(wantPhrase?"p:":"w:")+text;
  if(!cache.has(key))cache.set(key,(async()=>{try{
    const info=await dictionary.lookupWord(text,{includeRu:false,includeExt:false});
    const def=typeof info?.enDef==="string"?shortText(info.enDef,180):"";
    if(!def)return "";
    if(wantPhrase&&typeof info.lemma==="string"&&info.lemma.trim()&&!/\s/.test(info.lemma.trim()))return "";
    return def;
  }catch{return "";}})());
  const p=cache.get(key);const def=await p;if(!def)cache.delete(key);return def;
}
export async function buildPhraseBreakdown(card,dictionary,{cache=PHRASE_CACHE,isCurrent=()=>true,max=4}={}){
  try{
    if(!card||!dictionary?.lookupWord)return [];
    const {pairs,words}=phraseParts(card);if(!pairs.length&&!words.length)return [];
    const pairDefs=await Promise.all(pairs.slice(0,2).map(p=>lookupPart(dictionary,p.text,cache,true)));if(!isCurrent())return [];
    const out=[],covered=new Set();
    pairs.slice(0,2).forEach((p,i)=>{if(pairDefs[i]&&out.length<max){out.push({part:p.text,def:pairDefs[i],kind:"phrase"});covered.add(p.at);covered.add(p.at+1);}});
    const rest=words.filter(w=>!covered.has(w.at)&&!out.some(o=>o.part===w.text)).slice(0,Math.max(0,max-out.length+2));
    const wordDefs=await Promise.all(rest.map(w=>lookupPart(dictionary,w.text,cache,false)));if(!isCurrent())return [];
    rest.forEach((w,i)=>{if(wordDefs[i]&&out.length<max)out.push({part:w.text,def:wordDefs[i],kind:"word"});});
    return out;
  }catch{return [];}
}
const FB=(s)=>s.split("|");
export const FALLBACK_EN = Object.freeze({
  n:FB("a place where people live or work|a tool used for a particular task|a feeling of strong interest or excitement|a person who helps others learn|a large area covered with trees|a piece of land surrounded by water|a written record of events|a small part of something larger|a journey made for pleasure|a sudden loud noise|a group of people working together|a rule made by an authority|a type of food made from grain|a long narrow road in a town|a plan for future action|a feeling of worry about the future|a way of doing something|a break from work or study|a container for carrying things|a person who lives next to you|a change from one state to another|a mistake that causes a problem|a reason for doing something|the money someone earns from work"),
  v:FB("to move quickly on foot|to make something clean|to ask for information|to join two things together|to give someone a gift|to look at something carefully|to stop something from happening|to say something in a loud voice|to put things in order|to get better at something by practice|to move from one place to another|to keep something for later|to take part in a game|to cut something into small pieces|to find the answer to a problem|to make something larger|to follow someone closely|to hold something and lift it up|to change into something else|to be present at an event|to give a reason for something|to make a sound with your voice|to wait for something to happen|to remove something from a place"),
  adj:FB("very large in size|not safe or secure|easy to understand|full of energy and activity|having a pleasant taste|not often found|happening very quickly|showing no fear|wet or covered with water|far away in space or time|ready to help others|having little weight|very cold in temperature|pleasing to look at|not clear or easy to see|likely to change suddenly|feeling tired and sleepy|needing a lot of effort|known by many people|not costing much money|firm and hard to bend|polite and considerate|happening again and again|complete and without gaps"),
  phr:FB("to begin doing something new|to stop trying and accept defeat|to wait patiently for a short time|to reach a place after a trip|to think about something carefully|to be responsible for something|to look for something you need|to become more familiar with|to continue without stopping|to deal with a difficult situation|to make a decision at last|to spend time with someone|to give up an old habit|to arrive without being expected|to be very pleased about something|to help someone in trouble|to make something ready in advance|to find out by chance|to pay attention to something|to cause something to happen|to change your mind about it|to fall behind in progress|to speak before thinking|to lose your way in a place")
});
export const FALLBACK_RU = Object.freeze({
  n:FB("река|окно|друг|город|книга|ошибка|привычка|причина|подарок|сосед|страх|правило|план|поездка|шум|лес|остров|отпуск|сумка|ужин|опыт|граница|доказательство|зарплата"),
  v:FB("бежать|мыть|спрашивать|соединять|дарить|рассматривать|предотвращать|кричать|упорядочивать|тренироваться|перемещаться|хранить|участвовать|нарезать|решать|увеличивать|преследовать|поднимать|превращаться|присутствовать|объяснять|петь|ждать|убирать"),
  adj:FB("огромный|опасный|понятный|энергичный|сладкий|редкий|быстрый|смелый|мокрый|далёкий|отзывчивый|лёгкий|холодный|красивый|неясный|переменчивый|сонный|трудный|известный|дешёвый|твёрдый|вежливый|повторяющийся|полный"),
  phr:FB("начать новое дело|сдаться|немного подождать|добраться до места|хорошенько обдумать|нести ответственность|искать нужное|привыкнуть к|продолжать без остановки|справиться с трудностью|наконец решиться|проводить время вместе|бросить привычку|нагрянуть без предупреждения|очень радоваться|выручить в беде|подготовить заранее|узнать случайно|обращать внимание|вызвать последствия|передумать|отставать|сболтнуть лишнее|заблудиться")
});
export function posClass(card){
  const p=keyText(card?.pos);if(/^adj/.test(p)||p==="a")return "adj";if(/^v/.test(p))return "v";if(/^n/.test(p))return "n";
  if(/^(phr|idiom|collocation)/.test(p))return "phr";return /\s/.test(String(card?.lemma||"").trim())?"phr":"";
}
export function meaningIn(card,lang){
  if(lang==="ru")return shortText(String(card?.translation||"").split(/\n/)[0],60);
  return shortText(card?.en_def,110);
}
const otherLang = l => l==="ru"?"en":"ru";
const fallbackPool = (pos,lang) => {const src=lang==="ru"?FALLBACK_RU:FALLBACK_EN;return pos&&src[pos]?src[pos]:Object.values(src).flat();};

/* ===== v3.3: Визуальный квиз (Dual Coding) ===== */
const HEX_RE=/^#[0-9a-fA-F]{6}$/;
export function cardVisual(c){
  if(!c||c.imageHidden===true)return null;
  const hex=typeof c.colorHex==="string"&&HEX_RE.test(c.colorHex)?c.colorHex.toLowerCase():"";
  const url=typeof c.imageUrl==="string"&&/^https:\/\//.test(c.imageUrl)&&c.imageUrl.length<=500?c.imageUrl:"";
  if(hex)return {kind:"color",hex,url:""};
  if(url)return {kind:"image",hex:"",url};
  return null;
}
export const visualCards=cards=>(Array.isArray(cards)?cards:[]).filter(c=>c&&c.status!=="known"&&cardVisual(c));
export function buildVisualQuizQuestions(cards,limit=8,rng=Math.random){
  const pool=visualCards(cards);if(pool.length<4)return [];
  const lemmaKey=c=>keyText(c.lemma),syn=c=>new Set((c.synonyms_en||[]).map(keyText));
  const info=c=>({key:c.key,lemma:c.lemma,...cardVisual(c)});
  const targets=shuffle(pool,rng).slice(0,Math.max(0,Math.min(Math.floor(limit)||0,pool.length)));const out=[];
  for(const t of targets){
    const type=out.length%2===0?"img_to_word":"word_to_img";
    const v=cardVisual(t),tl=lemmaKey(t),ts=syn(t),tr=keyText(t.translation||"");
    const sameKind=pool.filter(c=>cardVisual(c).kind===v.kind);
    const order=[...(sameKind.length>=4?shuffle(sameKind,rng):[]),...shuffle(pool,rng)];
    const used=new Set([tl]),usedVis=new Set([v.hex||v.url]),picked=[];
    for(const c of order){
      if(picked.length>=3)break;if(c.key===t.key)continue;
      const l=lemmaKey(c),cv=cardVisual(c);
      if(used.has(l)||ts.has(l)||syn(c).has(tl)||(tr&&keyText(c.translation||"")===tr)||usedVis.has(cv.hex||cv.url))continue;
      used.add(l);usedVis.add(cv.hex||cv.url);picked.push(c);
    }
    if(picked.length<3)continue;
    const options=shuffle([t,...picked],rng).map(info);
    out.push({type,cardKey:t.key,prompt:info(t),options,correctIndex:options.findIndex(o=>o.key===t.key)});
  }
  return out;
}
export async function resolveImageSrc(url){
  try{const c=globalThis.caches?await globalThis.caches.open("ear-dict-ext-v7b-1"):null,hit=c?await c.match(url):null;if(hit)return URL.createObjectURL(await hit.blob());}catch{/* прямая ссылка */}
  return url;
}
export function buildQuizOptions(card,cards,lang="en",rng=Math.random){
  const eff=meaningIn(card,lang)?lang:meaningIn(card,otherLang(lang))?otherLang(lang):lang;
  const correct=meaningIn(card,eff)||shortText(card?.context,110)||String(card?.lemma||"—");
  const used=new Set([keyText(correct)]),out=[],pos=posClass(card);
  const others=(cards||[]).filter(c=>c.key!==card.key&&c.status!=="known");
  const take=text=>{const k=keyText(text);if(!text||used.has(k)||out.length>=3)return;used.add(k);out.push(text);};
  for(const c of [...shuffle(others.filter(c=>posClass(c)===pos),rng),...shuffle(others.filter(c=>posClass(c)!==pos),rng)]){if(out.length>=3)break;take(meaningIn(c,eff));}
  for(const t of shuffle(fallbackPool(pos,eff),rng))take(t);
  for(const t of shuffle(Object.values(eff==="ru"?FALLBACK_RU:FALLBACK_EN).flat(),rng))take(t);
  const options=shuffle([correct,...out],rng);
  return {options,correct,correctIndex:options.indexOf(correct),lang:eff};
}
export function buildPairsRound(cards,lang="en",rng=Math.random,size=5){
  const pairs=[],seenEn=new Set(),seenRu=new Set(),seenKey=new Set();
  for(const c of cards||[]){
    if(pairs.length>=size)break;if(!c||c.status==="known"||seenKey.has(c.key))continue;
    const en=meaningIn(c,"en")||meaningIn(c,"ru"),ru=meaningIn(c,"ru")||meaningIn(c,"en");
    if(!en||!ru||!c.lemma||seenEn.has(keyText(en))||seenRu.has(keyText(ru)))continue;
    seenKey.add(c.key);seenEn.add(keyText(en));seenRu.add(keyText(ru));pairs.push({key:c.key,word:String(c.lemma),en,ru});
  }
  const idx=pairs.map((_,i)=>i);let right=shuffle(idx,rng);
  for(let t=0;t<6&&pairs.length>1&&right.every((v,i)=>v===i);t++)right=shuffle(idx,rng);
  return {pairs,right,lang};
}
const isLetterChar = ch => /[\p{L}\p{N}]/u.test(ch);
export const wordcraftLetters = text => Array.from(String(text||"").trim()).filter(isLetterChar).length;
export function createWordcraft(target,rng=Math.random){
  const chars=Array.from(String(target||"").trim().replace(/\s+/g," "));
  const slots=chars.map(ch=>({ch,auto:!isLetterChar(ch),tile:-1}));
  const letters=chars.filter(isLetterChar).map(c=>c.toLocaleLowerCase("en"));
  const tiles=letters.map((ch,id)=>({id,ch,slot:-1,decoy:false}));
  if(letters.length&&letters.length<=7){const pool=shuffle("abcdefghijklmnopqrstuvwxyz".split("").filter(l=>!letters.includes(l)),rng);for(const ch of pool.slice(0,2))tiles.push({id:tiles.length,ch,slot:-1,decoy:true});}
  let order=shuffle(tiles.map(t=>t.id),rng);
  for(let t=0;t<6&&order.length>2&&!tiles.some(x=>x.decoy)&&order.every((v,i)=>v===i);t++)order=shuffle(order,rng);
  const want=s=>s.ch.toLocaleLowerCase("en");
  const api={slots,tiles,order,hintsUsed:0,
    get filled(){return slots.every(s=>s.auto||s.tile>=0);},
    get text(){return slots.map(s=>s.auto?s.ch:tiles[s.tile]?.ch??"").join("");},
    get solved(){return api.filled&&letters.length>0&&api.text.toLocaleLowerCase("en")===chars.join("").toLocaleLowerCase("en");},
    place(id){const t=tiles[id],i=slots.findIndex(s=>!s.auto&&s.tile<0);if(!t||t.slot>=0||i<0)return false;slots[i].tile=id;t.slot=i;return true;},
    remove(i){const s=slots[i];if(!s||s.auto||s.tile<0)return false;tiles[s.tile].slot=-1;s.tile=-1;return true;},
    hint(){
      for(let i=0;i<slots.length;i++){const s=slots[i];if(s.auto)continue;const w=want(s);
        if(s.tile>=0&&tiles[s.tile].ch===w)continue;
        if(s.tile>=0){tiles[s.tile].slot=-1;s.tile=-1;}
        let t=tiles.find(x=>!x.decoy&&x.ch===w&&x.slot<0);
        if(!t){t=tiles.find(x=>!x.decoy&&x.ch===w&&x.slot>=0&&want(slots[x.slot])!==w)||tiles.find(x=>!x.decoy&&x.ch===w);if(t&&t.slot>=0){slots[t.slot].tile=-1;t.slot=-1;}}
        if(!t)return false;s.tile=t.id;t.slot=i;api.hintsUsed++;return true;
      }return false;
    },
    reveal(){for(const t of tiles)t.slot=-1;for(const s of slots)s.tile=-1;for(const s of slots){if(s.auto)continue;const t=tiles.find(x=>!x.decoy&&x.slot<0&&x.ch===want(s));if(t){s.tile=t.id;t.slot=slots.indexOf(s);}}}
  };
  return api;
}


/* ---------------- v1.4Б: чистый хаб «Слова» ---------------- */
export const RING_R = 42;
export const DECK_SEGMENTS = Object.freeze([["Все слова","Все"],["Книга","Книга"],["IELTS","IELTS"]]);
export const dayPartName = hour => hour >= 5 && hour < 12 ? "Утро" : hour >= 12 && hour < 19 ? "День" : "Вечер";
export function ringOffset(done, target, circumference) {
  const ratio = target > 0 ? Math.min(1, Math.max(0, done / target)) : 0;
  return circumference * (1 - ratio);
}
export function hubPlan({ queueLength = 0, overdue = 0, warmN = 0, idleDays = 0 } = {}) {
  return { state: queueLength > 0 ? "ready" : "done", showPortion: overdue > 30, showGentle: overdue > 15 || idleDays >= 5, showWarmup: warmN > 0 };
}

export function createSRSService(app){
  let cards=[],options=normalizeSRSSettings(),writes=Promise.resolve(),revision=0,lastUndo=null,enrichTask=null,enrichChecked=new Set();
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
    async setGradeMode(gradeMode){await ready;await serialize(async()=>{const next=normalizeSRSSettings({...options,gradeMode});await app.storage.put("settings",{key:"srs",value:next});options=next;if(lastUndo)lastUndo.options={...lastUndo.options,gradeMode:next.gradeMode};});publish();return api.options;},
    async rate(key,rating,{responseMs=null,mode="auto",typedExact=false}={}){
      await ready;let saved;
      await serialize(async()=>{
        const raw=await app.storage.get("srs_cards",key);if(!raw||raw.status==="known")throw Error("Карточка удалена или в архиве");
        const now=Date.now(),before=migrateCard(raw,now),r=ratingName(rating),next=scheduleCard(before,r,options,now,mode,typedExact);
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
        if(!current||!SCHEDULE_FIELDS.every(f=>current[f]===undo.after[f]))throw Error("Карточка изменилась после оценки; отмена недоступна");
        const merged={...current};for(const f of [...SCHEDULE_FIELDS,"updated_at","last_review_at","interval_days","stage_index"]){if(undo.raw[f]===undefined)delete merged[f];else merged[f]=undo.raw[f];}
        await saveState(merged,undo.options);restored=clone(merged);lastUndo=null;
      });await api.refresh();emit("ear:srschange",{action:"undo",key:restored.key,card:restored});return restored;
    },
    getIeltsPool(now=Date.now()){return ieltsPool(cards,now);},
    async updateNotes(key,patch){await ready;await serialize(async()=>{const c=await app.storage.get("srs_cards",key);if(!c)return;for(const f of ["note","confusable_with"])if(typeof patch[f]==="string")c[f]=patch[f].slice(0,4000);c.updated_at=Date.now();await app.storage.put("srs_cards",c);lastUndo=null;});await api.refresh();emit("ear:srschange",{action:"edit",key});},
    /* v2.5: мягкий возврат слова из Output: due_at → сейчас, без обнуления stability/repetitions/истории. */
    async flagOutputWeak(key){await ready;let changed=false;
      await serialize(async()=>{const c=await app.storage.get("srs_cards",key);if(!c||c.status==="known")return;const now=Date.now();
        if(c.fsrs_state==="new"||!Number.isFinite(c.due_at)||c.due_at<=now)return;
        c.due_at=Math.min(c.due_at,now);c.updated_at=now;await app.storage.put("srs_cards",c);lastUndo=null;changed=true;});
      if(changed){await api.refresh();emit("ear:srschange",{action:"edit",key});}
      return changed;},
    async patchCard(key,patch){await ready;await serialize(async()=>{const c=await app.storage.get("srs_cards",key);if(!c)return;let sched=false;
      if(typeof patch.transfer_example==="string")c.transfer_example=patch.transfer_example.slice(0,300);
      for(const f of ["senses","contexts","alt_meanings"])if(Array.isArray(patch[f])){c[f]=patch[f].slice(0,50);sched=true;}
      if(sched){c.updated_at=Date.now();lastUndo=null;}await app.storage.put("srs_cards",c);});await api.refresh();emit("ear:srschange",{action:"edit",key});},
    async enrichCardsFromDict(onProgress=()=>{}){
      if(enrichTask)return enrichTask;
      const task=(async()=>{await api.refresh();const needed=cards.filter(c=>(c.zipf==null||!c.en_def||!c.en_example||!c.ipa_us)&&!enrichChecked.has(c.key)).map(c=>c.key);let done=0,updated=0,failed=0;
        const progress=()=>{try{onProgress({completed:done,total:needed.length,updated,failed});}catch{}};progress();
        for(const key of needed){try{const old=await app.storage.get("srs_cards",key);if(!old){done++;progress();continue;}
          const info=await app.dictionary.lookupWord(old.lemma,{bookId:old.book_id||undefined,includeRu:false,includeExt:true});
          await serialize(async()=>{const c=await app.storage.get("srs_cards",key);if(!c)return;let changed=false;
            for(const [to,from]of [["zipf","zipf"],["en_def","enDef"],["en_example","enExample"],["ipa_us","ipaUs"]]){
              if((c[to]==null||c[to]==="")&&info[from]!=null&&info[from]!==""){c[to]=typeof info[from]==="string"?info[from].slice(0,240):info[from];changed=true;}
            }
            if(changed){c.updated_at=Date.now();await app.storage.put("srs_cards",c);updated++;lastUndo=null;}
            if(c.zipf==null||!c.ipa_us)enrichChecked.add(key);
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
    async exportSafeSpreadsheetCSV(){await api.refresh();return safeSpreadsheetCSV(cards);},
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
  const study=node("dialog",undefined,"srs-fullscreen srs-study-dialog"),hfDialog=node("dialog",undefined,"srs-fullscreen"),ewaDialog=node("dialog",undefined,"srs-fullscreen srs-ewa-dialog");study.id="srs-study-v8";hfDialog.id="srs-handsfree-v8";ewaDialog.id="srs-ewa-v11b";ewaDialog.setAttribute("aria-label","Тренировка как в EWA");
  study.setAttribute("aria-label","Учебная сессия");hfDialog.setAttribute("aria-label","Аудиоповтор");root.append(home,page,study,hfDialog,ewaDialog);container.replaceChildren(root);
  const excerpt=new ExcerptPlayer(app);let audioBadge=null,alive=true,activeView="home",session=null,audioToken=0,mode="auto",formToken=0,formTimer=null,hfUnsubscribe=null,localUndo=null,ratingBusy=false,selectedDeck="Все слова";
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
  const svgEl=(name,attrs={})=>{const e=document.createElementNS("http://www.w3.org/2000/svg",name);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  function ringSvg(done,target){
    const svg=svgEl("svg",{viewBox:"0 0 100 100",width:96,height:96,class:"srs-ring-svg","aria-hidden":"true",focusable:"false"});
    const circ=2*Math.PI*RING_R,track=svgEl("circle",{cx:50,cy:50,r:RING_R,class:"srs-ring-track",fill:"none","stroke-width":8});
    const bar=svgEl("circle",{cx:50,cy:50,r:RING_R,class:"srs-ring-bar",fill:"none","stroke-width":8,"stroke-linecap":"round",transform:"rotate(-90 50 50)"});
    bar.style.strokeDasharray=circ.toFixed(2);bar.style.strokeDashoffset=circ.toFixed(2);
    svg.append(track,bar);
    (globalThis.requestAnimationFrame||(f=>setTimeout(f,16)))(()=>{bar.style.strokeDashoffset=ringOffset(done,target,circ).toFixed(2);});
    return svg;
  }
  let walkCount=0;
  const refreshWalk=async()=>{if(!alive)return;try{const n=Number(await app.learning?.walkQueueCount?.())||0;if(n!==walkCount){walkCount=n;renderHome();}}catch{}};
  const onWalk=()=>{void refreshWalk();};
  const onIelts=()=>{if(activeView==="home")renderHome();};
  const ieltsLabel=()=>{const s=app.ielts?.statusSnapshot?.();return s&&s.total>0?`Готово офлайн: ${s.total} (Коллокации: ${s.collocation_cloze} · Перефраз: ${s.paraphrase_match})`:"Подготовьте пакет для офлайн-тренировки";};
  function contrastPairs(){const o=service.options,seen=new Set(),out=[];
    for(const c of service.cards){if(c.status==="known")continue;if(!(int(c.lapses)>=o.leechThreshold||c.confusable_with))continue;const p=contrastPair(c,service.cards);if(!p)continue;
      const id=[p.a.key,p.b.key||("virtual:"+keyText(p.b.lemma))].sort().join("|");if(seen.has(id))continue;seen.add(id);out.push(p);}
    return out;}
  function startL1L2(){return startStudy(selectedDeck,"day").then(()=>{if(!session||!session.queue.length)return;mode="l1_to_l2";renderStudy();});}
  function renderHome(){
    if(!alive)return;updateBadge();if(activeView!=="home"||study.open||hfDialog.open||ewaDialog.open)return;
    const o=service.options,now=Date.now(),date=dayKey(),done=o.history[date]||0,all=service.getDeckStats(now),todayAll=all[0];
    const cur=all.find(d=>d.name===selectedDeck)||todayAll,hour=new Date().getHours(),sess=sessionForHour(hour);
    const waitingAll=cur.learning+cur.review,dueToday=todayAll.new+todayAll.learning+todayAll.review,target=Math.max(1,done+dueToday);
    const queue=buildQueue(service.cards,o,selectedDeck,now,sess),warmN=buildQueue(service.cards,o,selectedDeck,now,"warmup").length;
    const overdue=service.cards.filter(c=>c.status!=="known"&&["review","mastered"].includes(c.fsrs_state)&&c.due_at<now).length;
    let idleDays=0;{const d=new Date(now);for(let n=0;n<30&&!(o.history[dayKey(d)]>0);n++){idleDays++;d.setDate(d.getDate()-1);}if(idleDays>=30&&!Object.values(o.history||{}).some(v=>v>0))idleDays=0;}
    const plan=hubPlan({queueLength:queue.length,overdue,warmN,idleDays});
    const hero=node("section",undefined,"srs-hero");
    const ring=node("div",undefined,"srs-ring");ring.setAttribute("role","img");ring.setAttribute("aria-label",`Сегодня оценок: ${done} из ${target}`);
    const center=node("div",undefined,"srs-ring-center");center.append(node("strong",String(done)),node("small","из "+target));
    ring.append(ringSvg(done,target),center);
    const info=node("div",undefined,"srs-hero-info");
    info.append(node("h2",dayPartName(hour),"srs-hero-title"),node("p","🔥 "+activityStreak(o.history)+" дн.","srs-muted srs-streak"),
      node("p",dueToday?`Сегодняшняя сессия: ${queue.length} · Всего ждёт: ${waitingAll} · ${minutesLabel(estimateMinutes(queue.length,o))}`:"Очередь на сегодня пуста","srs-muted"));
    const top=node("div",undefined,"srs-hero-top");top.append(ring,info);
    const cta=plan.state==="done"
      ?button("На сегодня всё · Ещё +5 новых",async()=>{const count=(o.bonusNew.date===date?o.bonusNew.count:0)+5;await service.setOptions({bonusNew:{date,count}});await startStudy(selectedDeck,"day");},"srs-cta srs-cta-done")
      :button(`Начать тренировку (${minutesLabel(estimateMinutes(queue.length,o))})`,()=>startStudy(selectedDeck,sess),"srs-cta");
    cta.dataset.state=plan.state;
    const pills=node("div",undefined,"srs-pills");
    if(plan.showGentle)pills.append(button("Мягкое возвращение · 12 слов",()=>startStudy(selectedDeck,"return"),"srs-pill srs-pill-gentle"));else if(plan.showPortion)pills.append(button("Порция 12",()=>startStudy(selectedDeck,"return"),"srs-pill"));
    if(plan.showWarmup)pills.append(button(`⚡ Быстрая разминка · ${Math.min(10,warmN)}`,()=>startStudy(selectedDeck,"warmup"),"srs-pill"));
    hero.append(top,cta);if(pills.children.length)hero.append(pills);
    const seg=node("div",undefined,"srs-segment");seg.setAttribute("role","radiogroup");seg.setAttribute("aria-label","Колода");
    for(const [name,label]of DECK_SEGMENTS){const b=button(label,()=>{selectedDeck=name;renderHome();},"srs-seg");b.setAttribute("role","radio");b.setAttribute("aria-checked",String(selectedDeck===name));if(selectedDeck===name)b.classList.add("is-active");seg.append(b);}
    const counts=node("p",`Новых: ${cur.new} · Повтор: ${cur.learning+cur.review} · Освоено: ${cur.mastered}`,"srs-muted srs-deck-counts");/* v2.0: освоено = интервал ≥ 90 дн. и ≥ 2 активных повтора */counts.title="Освоено = интервал ≥ 90 дн. и ≥ 2 активных повтора (Cloze или На слух)";counts.append(node("small","Освоено = интервал ≥ 90 дн. и ≥ 2 активных повтора (Cloze или На слух)","srs-mastered-rule"));
    const modes=node("section",undefined,"srs-modes"),carousel=node("div",undefined,"srs-carousel");carousel.setAttribute("aria-label","Режимы тренировки");
    const swipeSub=o.gradeMode==="classic"?"Классика":"Тиндер";
    const MODES=[["👆","Свайпы",swipeSub,()=>startStudy(selectedDeck,sess)],["🎯","1 из 4","Quiz EWA",()=>startEwa("quiz")],["🧩","Пары","Memento EWA",()=>startEwa("pairs")],
      ["🔤","Собери слово","Wordcraft EWA",()=>startEwa("word")],["👂","На слух","Audio-First",()=>startAudioFirst()],["🖼","Визуальный квиз",visualCount()>=4?"Картинка ↔ Слово · Dual Coding":`Нужно ≥ 4 слов с фото или цветом (сейчас ${visualCount()}/4)`,()=>startVisualQuiz()],["🔁","L1 → L2","Вспомни слово",()=>startL1L2()],["🎧","Hands-free","Аудиоповтор",()=>startHF({deck:selectedDeck})]];
    for(const [icon,name,sub,fn]of MODES){const b=button("",fn,"srs-mode-tile");b.append(node("span",icon,"srs-mode-icon"),node("strong",name),node("small",sub));carousel.append(b);}
    modes.append(carousel);
    const bar=node("div",undefined,"srs-hub-actions");
    bar.append(button("+ Добавить слово",()=>showForm(),"srs-hub-add"),button("Управление ⋯",showManage,"srs-hub-manage"));
    const extras=[];
    if(walkCount>0)extras.push(button(`🎧 Разобрать с прогулки · ${walkCount}`,()=>{if(app.learning?.openWalkQueue)app.learning.openWalkQueue();else app.notify("Учебный слой ещё загружается.");},"srs-walk-card"));
    {const il=button("🎓 IELTS · 3–5 мин",()=>{if(app.ielts?.open)app.ielts.open();else app.notify("IELTS Lab ещё загружается.");},"srs-ielts-card");il.append(node("small",ieltsLabel()));il.id="srs-ielts-entry";extras.push(il);}
    const cpairs=contrastPairs();
    if(cpairs.length){const ct=button(`Различение похожих (${cpairs.length})`,()=>runContrast(cpairs),"srs-contrast-tile");ct.id="srs-contrasts-v21";extras.push(ct);}
    home.replaceChildren(hero,...extras,seg,counts,modes,bar);
  }
  function startAudioFirst(){
    return startStudy(selectedDeck,"day").then(()=>{
      if(!session||!session.queue.length)return;mode="audio";renderStudy();
      const c=service.cards.find(x=>x.key===session.queue[0]);if(c&&isSrsVisible())void audioCard(c);
    });
  }
  const manageOpen=new Map([["activity",true]]);
  function manageFold(key,title,children,cls=""){
    const d=node("details",undefined,("srs-fold "+cls).trim());d.dataset.fold=key;d.open=manageOpen.get(key)===true;
    const sum=node("summary",title,"srs-fold-summary"),body=node("div",undefined,"srs-fold-body");body.append(...children);d.append(sum,body);
    d.addEventListener("toggle",()=>manageOpen.set(key,d.open));return d;
  }
  function showManage(){
    showPage("Управление");
    const o=service.options,list=node("div",undefined,"srs-manage");
    const calendar=node("div",undefined,"srs-calendar"),grid=node("div",undefined,"srs-heatmap");
    for(let i=29;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const key=dayKey(d),n=o.history[key]||0,sq=node("span",n?String(n):"·","srs-day");sq.dataset.level=String(n?Math.min(4,Math.ceil(n/5)):0);sq.title=`${key}: ${n}`;sq.setAttribute("aria-label",sq.title);grid.append(sq);}
    calendar.append(grid);
    list.append(
      manageFold("activity","Активность и календарь 30 дн.",[calendar]),
      manageFold("dictionary","Словарь и поиск",[button("Полный список слов и поиск",()=>showList(),"srs-manage-item")]),
      manageFold("enrich","Словарь v2 и обогащение",[button("Обогатить слова из словаря v2",showEnrichment,"srs-manage-item")]),
      manageFold("backup","Резервные копии и экспорт",[button("Полный JSON-бэкап / импорт и CSV для Anki",showBackup,"srs-manage-item")]),
      manageFold("fsrs","Интервалы и адаптивный алгоритм (DSR)",[button("Настройки тренажёра (Адаптивные интервалы, DSR)",showSettings,"srs-manage-item")]));
    page.append(list);
  }
  async function audioCard(card,{onlyWord=false,rate=null}={}){
    const token=++audioToken;const result=await playAudioFirst(card,{excerpt,dictionary:app.dictionary,storage:app.storage,mainAudio:app.audio,onlyWord,rate,isCurrent:()=>alive&&token===audioToken&&!!session&&study.open&&isSrsVisible()});if(audioBadge?.isConnected&&token===audioToken){if(result==="book")audioBadge.textContent="Источник звука: Голос книги";else if(result==="tts")audioBadge.textContent="Источник звука: TTS";}return result;
  }
  async function startStudy(deck="Все слова",kind="day"){
    const request=++viewRequest;stopAll();await service.refresh();if(!alive||request!==viewRequest||document.hidden)return;selectedDeck=deck;mode=service.options.autoDifficulty?"auto":"passive";
    session={deck,kind,queue:buildQueue(service.cards,service.options,deck,Date.now(),kind).map(c=>c.key),completed:0,repeat:false,startedAt:Date.now()};localUndo=null;
    app.audio.cancelShadowing?.("srs-study");app.audio.pause();renderStudy();openDialog(study);if(session.queue.length&&studyStage(service.cards.find(c=>c.key===session.queue[0]),mode,service.options)==="audio"&&isSrsVisible())void audioCard(service.cards.find(c=>c.key===session.queue[0]));
  }
  const fxSound=type=>{try{app.sound?.playUi?.(type);}catch{}};
  const fxVibe=(kind="pocket")=>{try{app.sound?.vibrate?.(kind);}catch{}};
  const reduceMotion=()=>!!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const iconButton=(text,title,fn,className="")=>{const b=button(text,fn,("srs-icon-btn "+className).trim());b.title=title;b.setAttribute("aria-label",title);return b;};
  const svgNS="http://www.w3.org/2000/svg";
  function completeIcon(){
    const svg=document.createElementNS(svgNS,"svg");svg.setAttribute("viewBox","0 0 48 48");svg.setAttribute("class","srs-complete-icon");svg.setAttribute("aria-hidden","true");
    for(const [tag,attrs]of [["circle",{cx:24,cy:24,r:20}],["circle",{cx:24,cy:24,r:15}],["path",{d:"M15 25l6 6 12-14"}],["path",{d:"M24 2v5M24 41v5M2 24h5M41 24h5"}]]){const e=document.createElementNS(svgNS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,String(v));svg.append(e);}
    return svg;
  }
  function renderStudy(){
    stopStudyAudio();try{activeDict?.dispose?.();}catch{}activeDict=null;if(!session||!alive)return;
    const byKey=new Map(service.cards.map(c=>[c.key,c]));
    session.queue=session.queue.filter(key=>byKey.has(key)&&byKey.get(key).status!=="known");
    const current=byKey.get(session.queue[0]),o=service.options,swipeMode=o.gradeMode!=="classic";
    const makeTop=(label,withKnown)=>{
      const top=node("header",undefined,"srs-study-top");
      top.append(iconButton("×","Закрыть",()=>study.close()),node("span",label,"srs-study-stats"));
      const undo=iconButton("↩","Отменить последнюю оценку",undoStudy,"srs-undo");undo.disabled=!localUndo;
      const toggle=iconButton(swipeMode?"👆":"▦",swipeMode?"Режим оценки: свайпы (Тиндер). Нажмите — 4 кнопки Anki":"Режим оценки: 4 кнопки (Anki). Нажмите — свайпы",async()=>{if(ratingBusy)return;await service.setGradeMode(swipeMode?"classic":"swipe");renderStudy();},"srs-mode-toggle");
      top.append(undo,toggle);if(withKnown)top.append(button("✓ Уже знаю",()=>grade("known"),"srs-known"));return top;
    };
    let grade=()=>{};
    if(!current){
      const mastered=service.getDeckStats().find(d=>d.name===session.deck)?.mastered??0;
      const end=node("section",undefined,"srs-complete"),stack=node("div",undefined,"srs-complete-actions");
      end.append(completeIcon(),node("h2","Сессия завершена"),node("p",`Пройдено: ${session.completed} · 🔥 ${activityStreak(o.history)} дн. · Освоено: ${mastered}`,"srs-complete-sum"));
      stack.append(button("К колодам",()=>study.close(),"srs-primary"));
      if(service.cards.some(c=>c.status!=="known"&&c.fsrs_state==="new"&&deckMatches(c,session.deck)))stack.append(button("Ещё +5 новых",async()=>{const date=dayKey(),count=(o.bonusNew.date===date?o.bonusNew.count:0)+5;await service.setOptions({bonusNew:{date,count}});await startStudy(session.deck,"day");},"srs-secondary"));
      end.append(stack);study.replaceChildren(makeTop(""),end);return;
    }
    const c=migrateCard(current),stage=studyStage(c,mode,service.options),cardKey=c.key;
    const L1=stage==="l1_to_l2",ACT=stage==="active"||L1;
    const pc=ACT?pickTransferContext(c):{context:c.context||"",context_ru:c.context_ru||"",transfer:false,audio:null};
    const ce=ACT?{...c,context:pc.context||c.context||"",context_ru:pc.transfer?(pc.context_ru||""):(c.context_ru||""),...(pc.transfer?(pc.audio||{book_id:"",chapter_id:"",chunk_id:"",audio_start_ms:0,audio_end_ms:0}):{})}:c;
    const activeSense=(pc.senseId&&(c.senses||[]).find(s=>s.id===pc.senseId))||(c.senses||[]).find(s=>s.context&&s.context===pc.context)||null;
    session.startedAt=Date.now();let revealed=false,hintUsed=false,answerMs=null,typed="",typedRu="";const gradeEls=new Map();
    const counts={new:0,learning:0,review:0};for(const key of session.queue){const q=byKey.get(key);counts[q.fsrs_state==="new"?"new":["learning","relearning"].includes(q.fsrs_state)?"learning":"review"]++;}
    const top=makeTop(`🔵 ${counts.new} · 🔴 ${counts.learning} · 🟢 ${counts.review} · ${minutesLabel(estimateMinutes(session.queue.length,o))}`,true);
    const modeSelect=node("select");modeSelect.setAttribute("aria-label","Режим этой сессии");for(const [v,t]of [["auto","Авто-усложнение"],["passive","Пассив"],["active","Актив"],["audio","На слух"],["l1_to_l2","L1 → L2"]]){const x=node("option",t);x.value=v;modeSelect.append(x);}modeSelect.value=mode;
    modeSelect.addEventListener("change",()=>{mode=modeSelect.value;renderStudy();if(mode==="audio")void audioCard(ce);});
    const wrap=node("div",undefined,"srs-card-wrap"),body=node("section",undefined,"srs-study-card");
    const stampGood=node("span","ПОМНЮ","srs-stamp srs-stamp-good"),stampAgain=node("span","СНОВА","srs-stamp srs-stamp-again");
    body.append(node("div",undefined,"srs-card-meta"));body.firstChild.append(zipfNode(c.zipf),node("span",stage==="passive"?"Пассив":stage==="active"?"Актив":L1?"L1 → L2":"На слух","srs-stage"));
    if(session.repeat)body.append(node("p","Закрепляем ещё раз","srs-muted"));
    const front=node("div",undefined,"srs-front"),back=node("section",undefined,"srs-answer"),grades=node("footer",undefined,"srs-grades");back.hidden=true;
    const sound=node("div",undefined,"srs-actions");sound.append(button("🔊 Только слово",()=>audioCard(ce,{onlyWord:true})));
    const srcBadge=node("span","Источник звука: TTS","srs-audio-source");sound.append(srcBadge);audioBadge=srcBadge;const hasBookRange=ce.book_id&&Number.isFinite(ce.audio_start_ms)&&Number.isFinite(ce.audio_end_ms)&&ce.audio_end_ms>ce.audio_start_ms&&ce.audio_start_ms>=0;let bookPhrase=null;
    if(hasBookRange){const bookButton=button("🎧 Из книги",()=>audioCard(ce));bookButton.hidden=true;sound.append(bookButton);bookPhrase=button("🎧 Услышать фразу из книги",()=>audioCard(ce),"srs-audio-big");bookPhrase.hidden=true;app.storage.getAudio(ce.book_id).then(a=>{if(alive&&study.open&&session?.queue[0]===cardKey&&a?.file){bookButton.hidden=false;bookPhrase.hidden=false;}}).catch(()=>{});}
    const wordEl=node("h2",c.lemma,"srs-word"),ipaEl=node("p",[c.ipa,c.ipa_us?"US "+c.ipa_us:""].filter(Boolean).join(" · "),"srs-ipa"),ctxText=ce.context||c.en_example||"",ctxEl=node("p",ctxText,"srs-context");
    ipaEl.hidden=!ipaEl.textContent;ctxEl.hidden=!ctxText;let clozeEl=null,promptKind="";
    if(stage==="passive")front.append(wordEl,ipaEl,ctxEl,sound);
    else if(stage==="active"){
      const prompt=activePrompt(ce);promptKind=prompt.kind;wordEl.hidden=true;ipaEl.hidden=true;ctxEl.hidden=true;clozeEl=node("p",prompt.text,"srs-cloze");
      front.append(wordEl,ipaEl,node("p",prompt.kind==="cloze"?"Восстановите пропуск":prompt.kind==="definition"?"Which word fits this meaning?":"Вспомните английское слово","srs-muted"),clozeEl,ctxEl);
      const hint=node("p",`${Array.from(prompt.answer)[0]||""}… · ${Array.from(prompt.answer).length} символов`,"srs-muted");hint.hidden=true;front.append(button("Подсказка (1-я буква)",()=>{hint.hidden=false;hintUsed=true;}),hint);if(bookPhrase)front.append(bookPhrase,srcBadge);
    }else if(L1){
      wordEl.hidden=true;ipaEl.hidden=true;ctxEl.hidden=true;
      const meaning=activeSense?.meaning_ru||c.translation||"Перевод не заполнен",cz=makeCloze(ce),ask=node("div",undefined,"srs-l1");
      ask.append(node("h2",meaning,"srs-l1-meaning"));if(c.pos)ask.append(node("p",c.pos,"srs-l1-pos"));if(cz.matched)ask.append(node("p",cz.text,"srs-cloze"));
      const hintDef=node("p",c.en_def?makeCloze({...c,context:c.en_def}).text:"Нет английского определения.","srs-muted"),hint1=node("p",`${Array.from(c.lemma)[0]||""}… · ${Array.from(c.lemma).length} символов`,"srs-muted");hintDef.hidden=true;hint1.hidden=true;
      const hintRow=node("div",undefined,"srs-hint-row");hintRow.append(button("EN определение",()=>{hintDef.hidden=false;hintUsed=true;}),button("1-я буква",()=>{hint1.hidden=false;hintUsed=true;}));front.append(ask,hintRow,hintDef,hint1);
    }else{
      wordEl.hidden=true;ipaEl.hidden=true;ctxEl.hidden=true;
      front.append(node("h2","Узнайте на слух","srs-audio-prompt"),node("p","1. Послушай и вспомни смысл/слово → 2. Проверь себя","srs-muted srs-audio-steps"),button("🎧 Послушать снова",()=>audioCard(ce),"srs-audio-big"),button("0.75× Медленнее",()=>audioCard(ce,{rate:.75})),sound,button("Подсказка (показать написание)",()=>{wordEl.hidden=false;}),wordEl,ipaEl,ctxEl,button("Стоп",stopStudyAudio));
    }
    {const nb=needActiveBadge(c);if(nb)front.prepend(nb);}
    const spelling=input();spelling.placeholder="Можно ввести слово — необязательно";spelling.maxLength=180;spelling.autocomplete="off";spelling.spellcheck=false;spelling.setAttribute("autocapitalize","none");
    spelling.addEventListener("input",()=>typed=spelling.value);if(L1){spelling.placeholder="Английское слово или выражение";front.append(field("Ваш ответ (EN)",spelling));const row=node("div",undefined,"srs-actions srs-mic-row"),mic=button("🎤 Надиктовать (EN)",()=>{},"srs-secondary");row.append(mic);front.append(row);attachMic(mic,spelling);}
    else if(stage!=="passive")front.append(field("Проверка орфографии",spelling));
    const ruIn=input();ruIn.placeholder="Свой перевод (необязательно)";ruIn.maxLength=120;ruIn.autocomplete="off";ruIn.addEventListener("input",()=>typedRu=ruIn.value);
    if(stage==="passive"||stage==="audio")front.append(field("Значение (RU)",ruIn));
    if((c.senses?.length||0)>0){front.prepend(node("p",`${c.pos?c.pos+" · ":""}несколько значений (${c.senses.length+1}) — смотрите на контекст`,"srs-sense-chip"));}
    if(ACT&&ce.context)front.prepend(node("p",contextLabel(pc),"srs-context-label"));
    const showBtn=button(L1?"Проверить / Показать ответ":"Показать ответ",()=>{if(L1||stage==="active")typed=spelling.value;reveal();},"srs-primary srs-show");
    if(L1||stage==="active"){spelling.setAttribute("enterkeyhint","done");spelling.addEventListener("focus",()=>{try{spelling.scrollIntoView({block:"center",behavior:"smooth"});}catch{}});spelling.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();typed=spelling.value;spelling.blur();reveal();}});}
    const ru=node("div",undefined,"srs-russian");ru.hidden=true;
    ru.append(node("p",c.translation||"Перевод не заполнен.","srs-translation"));if(ce.context_ru)ru.append(node("p",ce.context_ru,"srs-context-ru"));
    const ruToggle=button("Показать перевод (RU)",()=>setRu(ru.hidden),"srs-ru-toggle");ruToggle.setAttribute("aria-expanded","false");
    const setRu=on=>{ru.hidden=!on;ruToggle.textContent=on?"Скрыть перевод (RU)":"Показать перевод (RU)";ruToggle.setAttribute("aria-expanded",String(on));};
    const breakdown=node("div",undefined,"srs-breakdown");breakdown.hidden=true;
    if(c.en_def)back.append(node("p",c.en_def,"srs-en-definition"));
    back.append(breakdown);
    if(c.confusable_with)back.append(node("p","Не путать с: "+c.confusable_with,"srs-confusable"));
    if(c.note)back.append(node("p",c.note,"srs-note"));
    const verdict=node("p",undefined,"srs-verdict");verdict.hidden=true;back.prepend(verdict);
    if(pc.transfer&&c.context){const orig=node("p",c.context,"srs-orig-context");orig.hidden=true;back.append(button("Показать исходную фразу из книги",()=>{orig.hidden=!orig.hidden;},"srs-secondary"),orig);}
    if(c.senses?.length)back.append(node("p","Все значения: "+[...new Set([c.translation,...c.senses.map(s=>s.meaning_ru)].filter(Boolean))].join("; "),"srs-all-senses"));
    if(app.aiTutor?.options?.enabled&&app.aiTutor?.hasKeys?.()){const genOut=node("p",c.transfer_example||undefined,"srs-transfer-out srs-ai-example");genOut.hidden=!c.transfer_example;
      const gen=button("✦ Новый пример (ИИ)",async()=>{gen.disabled=true;try{const s=await app.aiTutor.generateTransferExample({lemma:c.lemma,meaning:activeSense?.meaning_ru||c.translation,pos:c.pos});await service.patchCard(c.key,{transfer_example:s});genOut.textContent=s;genOut.hidden=false;app.notify("Пример сохранён в карточке");}catch(e){app.notify(e?.message||"Не удалось получить пример");}finally{gen.disabled=false;}},"srs-secondary srs-ai-gen");
      back.append(gen,genOut);}
    back.append(ruToggle,ru);
    if(int(c.lapses)>=o.leechThreshold){
      back.append(node("p",`Трудное слово (${c.lapses} ошибок)`,"srs-leech"));
      for(const [key,label]of [["note","Личная ассоциация"],["confusable_with","Не путать с…"]]){const x=input(c[key]||"","textarea");let timer=null;
        const save=()=>{noteFlushers.delete(save);if(timer){clearTimeout(timer);noteTimers.delete(timer);timer=null;}return service.updateNotes(c.key,{[key]:x.value});};
        x.addEventListener("input",()=>{noteFlushers.add(save);if(timer){clearTimeout(timer);noteTimers.delete(timer);}timer=setTimeout(()=>{noteTimers.delete(timer);timer=null;void save().catch(report);},350);noteTimers.add(timer);});x.addEventListener("change",()=>void save().catch(report));back.append(field(label,x));}
    }
    function fillBreakdown(){
      if(c.en_def)return;const isCurrent=()=>alive&&study.open&&session?.queue[0]===cardKey;
      breakdown.hidden=false;breakdown.replaceChildren(node("h4","Разбор частей (EN)"),node("p","…","srs-muted"));
      buildPhraseBreakdown(c,app.dictionary,{isCurrent}).then(parts=>{
        if(!isCurrent())return;
        if(!parts.length){breakdown.hidden=true;breakdown.replaceChildren();setRu(true);return;}
        const list=node("ul",undefined,"srs-breakdown-list");
        for(const p of parts){const li=node("li");li.append(node("strong",p.part,"srs-part-term"),node("span"," — "),node("em",p.def,"srs-part-def"));list.append(li);}
        breakdown.replaceChildren(node("h4","Разбор частей (EN)"),list);
      }).catch(()=>{if(isCurrent()){breakdown.hidden=true;setRu(true);}});
    }
    function reveal(){
      if(revealed||session?.queue[0]!==cardKey)return;revealed=true;try{activeDict?.stop?.();}catch{}answerMs=Date.now()-session.startedAt;
      wordEl.hidden=false;if(ipaEl.textContent)ipaEl.hidden=false;if(ctxText){ctxEl.hidden=false;if(clozeEl&&promptKind==="cloze")clozeEl.hidden=true;}
      back.hidden=false;back.classList.add("srs-answer-in");showBtn.hidden=true;if(!swipeMode)classicRow.hidden=false;fxSound("flip");
      if(typed){const diff=node("p",undefined,"srs-spelling-diff");for(const part of spellingDiff(typed,stage==="active"?activePrompt(ce).answer:c.lemma)){const x=node("span",part.text,part.ok?"srs-letter-ok":"srs-letter-error");if(!part.ok)x.title="Ожидалось: "+(part.expected||"без символа");diff.append(x);}back.prepend(diff);}
      {let r=null;if(L1&&typed.trim())r=checkMeaningAnswer(typed,c,{activeSense,direction:"en"});else if((stage==="passive"||stage==="audio")&&typedRu.trim())r=checkMeaningAnswer(typedRu,c,{activeSense,direction:"ru"});
        if(r){verdict.hidden=false;verdict.dataset.status=r.status;
          if(r.status==="exact")verdict.textContent="Верно!";
          else if(r.status==="other_sense")verdict.textContent=`Тоже верное значение этого слова! В этом примере имелось в виду: «${r.target||c.translation||""}»`;
          else if(r.status==="close")verdict.textContent="Почти верно — проверьте написание.";
          else verdict.textContent=L1?`Ожидалось: ${c.lemma}`:`Значения: ${(r.all||[]).join("; ")||c.translation||"—"}`;}}
      suggestGrade();
      fillBreakdown();
    }
    /* v2.7: мягкая подсказка оценки (ничего не блокирует): промах → «Снова», успех с подсказкой → «Трудно». */
    function suggestGrade(){
      if(!(L1||stage==="active")||!typed.trim())return;
      const expected=L1?c.lemma:activePrompt(ce).answer,r=checkMeaningAnswer(typed,{lemma:expected,surface:c.surface},{direction:"en"});
      let want=null,note="";
      if(r.status==="miss"){want="again";}
      else if(hintUsed&&(r.status==="exact"||r.status==="other_sense")){want="hard";note="Использована подсказка";}
      if(!want)return;
      const el=gradeEls.get(want);
      if(el){el.classList.add("srs-grade-suggested");el.append(node("em","рекомендуем","srs-grade-hint"));}
      else if(note){verdict.hidden=false;verdict.textContent=(verdict.textContent?verdict.textContent+" ":"")+note+"."+" Оцените осторожнее.";}
    }
    const classicRow=node("div",undefined,"srs-grade-row srs-grade-row-4");classicRow.hidden=true;
    const label=r=>timeLabel(scheduleCard(c,r,o,Date.now(),mode).due_at-Date.now());
    grades.append(showBtn);
    if(swipeMode){
      const row=node("div",undefined,"srs-grade-row srs-grade-row-2");
      for(const [r,t,cls]of [["again","✕ Забыл","srs-grade-again"],["good","✓ Помню","srs-grade-good"]]){const b=button("",()=>commit(r),"srs-grade srs-grade-big "+cls);b.append(node("span",t),node("small",label(r)));gradeEls.set(r,b);row.append(b);}
      grades.append(row);
    }else{
      for(const [r,t]of [["again","Снова"],["hard","Трудно"],["good","Хорошо"],["easy","Легко"]]){const b=button("",()=>grade(r),"srs-grade srs-grade-"+r);b.append(node("span",t),node("small",label(r)));gradeEls.set(r,b);classicRow.append(b);}
      grades.append(classicRow);
    }
    body.append(front,back);wrap.append(body,stampGood,stampAgain);modeSelect.classList.add("srs-mode-bottom");study.replaceChildren(top,wrap,modeSelect,grades);
    function commit(rating){
      if(ratingBusy||session?.queue[0]!==cardKey)return;ratingBusy=true;const sign=rating==="good"?1:-1;
      fxSound("flip");fxVibe("pocket");body.classList.add("srs-flying");body.style.transform=swipeTransform(sign*(window.innerWidth+240));body.style.opacity="0";
      setTimeout(()=>{ratingBusy=false;void grade(rating).catch(report);},reduceMotion()?0:210);
    }
    if(swipeMode){
      let st=null;
      const reset=(animate=true)=>{body.classList.remove("srs-dragging");body.classList.toggle("srs-spring",animate);body.style.transform="";body.removeAttribute("data-swipe");stampGood.style.opacity="0";stampAgain.style.opacity="0";};
      body.addEventListener("pointerdown",e=>{if(ratingBusy||(e.pointerType==="mouse"&&e.button!==0))return;st={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),active:false,dx:0,dy:0,tap:!e.target.closest?.("button,input,textarea,select,a,summary,label")};body.classList.remove("srs-spring");});
      body.addEventListener("pointermove",e=>{
        if(!st||e.pointerId!==st.id)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;st.dx=dx;st.dy=dy;
        if(!st.active){if(Math.abs(dy)>10&&!swipeIntent(dx,dy)){st.tap=false;}if(!swipeIntent(dx,dy))return;st.active=true;st.tap=false;try{body.setPointerCapture(e.pointerId);}catch{}body.classList.add("srs-dragging");}
        body.style.transform=swipeTransform(dx);const s=swipeStamp(dx);if(s)body.dataset.swipe=s;else body.removeAttribute("data-swipe");
        const k=Math.min(1,Math.max(0,(Math.abs(dx)-SWIPE.stamp)/60));stampGood.style.opacity=dx>0?String(k):"0";stampAgain.style.opacity=dx<0?String(k):"0";
      });
      body.addEventListener("pointerup",e=>{
        if(!st||e.pointerId!==st.id)return;const s=st;st=null;try{body.releasePointerCapture(e.pointerId);}catch{}
        if(s.active){const out=swipeOutcome(s.dx,s.dx/Math.max(1,performance.now()-s.t));if(out){stampGood.style.opacity="0";stampAgain.style.opacity="0";body.classList.remove("srs-dragging");commit(out);}else reset(true);}
        else if(s.tap&&Math.abs(s.dx)<10&&Math.abs(s.dy)<10&&!revealed)reveal();
      });
      body.addEventListener("pointercancel",e=>{if(!st||e.pointerId!==st.id)return;const was=st.active;st=null;if(was)reset(true);});
    }else body.addEventListener("click",e=>{if(!revealed&&!e.target.closest?.("button,input,textarea,select,a,summary,label"))reveal();});
    grade=async function(rating){
      if(ratingBusy||session?.queue[0]!==cardKey)return;ratingBusy=true;stopStudyAudio();
      const before=clone(session);try{
        await flushNotes();const next=await service.rate(cardKey,rating,{responseMs:answerMs??Date.now()-session.startedAt,mode});
        if(!alive||!study.open||!session)return;
        localUndo=before;session.queue.shift();session.completed++;
        if(next.status!=="known"&&["learning","relearning"].includes(next.fsrs_state))session.queue=requeueLearning(session.queue,next.key);
        session.repeat=session.queue.length===1&&session.queue[0]===next.key;renderStudy();
        const nc=service.cards.find(c=>c.key===session?.queue[0]);if(nc&&studyStage(nc,mode,service.options)==="audio"&&isSrsVisible())void audioCard(nc);
      }finally{ratingBusy=false;}
    };
  }
  async function undoStudy(){if(!localUndo||ratingBusy)return;ratingBusy=true;stopStudyAudio();try{await service.undoLast();session=clone(localUndo);localUndo=null;renderStudy();}finally{ratingBusy=false;}}
  async function startHF(opts={}){
    const request=++viewRequest;stopStudyAudio();if(study.open)study.close();if(ewaDialog.open)ewaDialog.close();hfUnsubscribe?.();await service.startHandsFree(opts);if(!alive||request!==viewRequest)return;
    const draw=s=>{const box=node("section",undefined,"srs-hf");box.append(button("× Стоп",()=>hfDialog.close()),node("h2","Аудиоповтор"),node("p",`${Math.min(s.index+1,s.total)} / ${s.total}`,"srs-muted"),node("h3",s.card?.lemma||""),node("p",s.phase),node("p",s.remaining?String(s.remaining):"","srs-timer"));
      const controls=node("div",undefined,"srs-actions");controls.append(button(s.paused?"Продолжить":"Пауза",()=>s.paused?service.handsFree.resume():service.handsFree.pause()),button("Повторить",()=>service.handsFree.repeat()),button("Пропустить",()=>service.handsFree.skip()),button("Отметить трудным",()=>service.handsFree.markHard()));box.append(controls,node("p","Оценки автоматически не ставятся. Android может приостановить воспроизведение при блокировке экрана.","srs-muted"));hfDialog.replaceChildren(box);};
    hfUnsubscribe=service.handsFree.subscribe(draw);draw(service.handsFree.snapshot());openDialog(hfDialog);
  }


  // ===== Release v1.1B: EWA-style games (offline, on top of FSRS) =====
  let ewa=null,ewaGen=0;const ewaTimers=new Set();
  const ewaLater=(fn,ms)=>{const t=setTimeout(()=>{ewaTimers.delete(t);try{fn();}catch(e){report(e);}},ms);ewaTimers.add(t);};
  const clearEwa=()=>{for(const t of ewaTimers)clearTimeout(t);ewaTimers.clear();};
  ewaDialog.addEventListener("close",()=>{clearEwa();ewa=null;ewaGen++;stopStudyAudio();renderHome();});
  const ewaRate=async(key,rating)=>{try{await service.rate(key,rating,{mode:"auto"});}catch(e){report(e);}};
  function ewaOrdered(){
    const now=Date.now(),o=service.options,due=buildQueue(service.cards,o,ewa.deck,now,"day"),have=new Set(due.map(c=>c.key));
    const rest=service.cards.filter(c=>c.status!=="known"&&deckMatches(c,ewa.deck)&&!have.has(c.key)).sort((a,b)=>a.due_at-b.due_at);
    return {due,rest,all:[...due,...rest]};
  }
  function ewaCards(limit){const {due,rest}=ewaOrdered();return due.length?due.slice(0,limit):rest.slice(0,Math.min(limit,10));}
  function ewaFrame(title,{lang=false,progress=""}={}){
    const top=node("header",undefined,"srs-study-top");
    top.append(iconButton("×","Закрыть",()=>ewaDialog.close()),node("span",title+(progress?" · "+progress:""),"srs-study-stats"));
    ewa.langBtn=null;
    if(lang){const b=button(ewa.lang==="en"?"EN":"RU",()=>{ewa.lang=ewa.lang==="en"?"ru":"en";b.textContent=ewa.lang.toUpperCase();ewa.onLang?.();},"srs-lang-btn");b.title="Язык вариантов: EN-определения / RU-переводы";b.setAttribute("aria-label",b.title);ewa.langBtn=b;top.append(b);}
    const body=node("section",undefined,"srs-ewa-body");ewaDialog.replaceChildren(top,body);return body;
  }
  function ewaMessage(title,text){const body=ewaFrame(title),box=node("section",undefined,"srs-complete");box.append(completeIcon(),node("h2",text),node("div",undefined,"srs-complete-actions"));box.lastChild.append(button("К колодам",()=>ewaDialog.close(),"srs-primary"));body.append(box);}
  function ewaDone(title,summary,againLabel,again){
    const body=ewaFrame(title),box=node("section",undefined,"srs-complete"),stack=node("div",undefined,"srs-complete-actions");
    stack.append(button("К колодам",()=>ewaDialog.close(),"srs-primary"));if(again)stack.append(button(againLabel,again,"srs-secondary"));
    box.append(completeIcon(),node("h2","Раунд завершён"),node("p",summary,"srs-complete-sum"),stack);body.append(box);
  }
  async function startEwa(kind){
    const request=++viewRequest;stopAll();if(study.open)study.close();await service.refresh();if(!alive||request!==viewRequest||document.hidden)return;
    clearEwa();ewa={kind,deck:selectedDeck,lang:"en",gen:++ewaGen,onLang:null,langBtn:null,round:0};
    app.audio.cancelShadowing?.("srs-ewa");app.audio.pause();
    openDialog(ewaDialog);
    if(kind==="quiz")runQuiz();else if(kind==="pairs")runPairs();else if(kind==="visual")runVisual();else runWord();
  }
  const ewaAlive=gen=>alive&&ewa&&ewa.gen===gen&&ewaDialog.open;
  function speakWord(card){app.audio.pause();return app.dictionary.speak(card.lemma);}

  function visualCount(){return visualCards(service.cards).length;}
  function startVisualQuiz(){const n=visualCount();if(n<4){app.notify(`Нужно ≥ 4 слов с фото или цветом (сейчас ${n}/4)`);return;}return startEwa("visual");}
  function runVisual(){
    const gen=ewa.gen,qs=buildVisualQuizQuestions(service.cards,8);
    if(!qs.length)return ewaMessage("🖼 Визуальный квиз",`Нужно ≥ 4 слов с фото или цветом (сейчас ${visualCount()}/4)`);
    const st={i:0,right:0,answered:false},srcOf=async(v,el)=>{if(v.kind==="color"){el.style.backgroundColor=v.hex;return;}const img=node("img");img.alt="";img.decoding="async";img.referrerPolicy="no-referrer";el.append(img);img.src=await resolveImageSrc(v.url);};
    const draw=()=>{
      if(!ewaAlive(gen))return;st.answered=false;
      if(st.i>=qs.length)return ewaDone("🖼 Визуальный квиз",`С первой попытки: ${st.right} из ${qs.length}`,"Ещё раунд",()=>startEwa("visual"));
      const q=qs[st.i],body=ewaFrame("🖼 Визуальный квиз",{progress:`${st.i+1}/${qs.length}`}),card=service.cards.find(c=>c.key===q.cardKey);
      if(!card){st.i++;return draw();}
      const head=node("div",undefined,"srs-vq-head"),opts=node("div",undefined,q.type==="img_to_word"?"srs-options srs-vq-words":"srs-vq-grid"),next=button("Дальше",()=>{st.i++;draw();},"srs-primary"),sound=button("🔊 Озвучить",()=>speakWord(card),"srs-secondary srs-vq-sound");next.hidden=true;sound.hidden=true;
      const btns=[];
      if(q.type==="img_to_word"){const pv=node("div",undefined,"srs-vq-visual");pv.setAttribute("role","img");pv.setAttribute("aria-label","Картинка или цвет: какое это слово?");void srcOf(q.prompt,pv);head.append(pv,node("p","Какое это слово?","srs-muted"));}
      else head.append(node("h2",card.lemma,"srs-word"),node("p","Выберите подходящую картинку или цвет","srs-muted"));
      q.options.forEach((o,idx)=>{
        const b=button("",()=>choose(idx),q.type==="img_to_word"?"srs-option srs-vq-word":"srs-vq-cell");
        if(q.type==="img_to_word")b.textContent=o.lemma;else{b.setAttribute("aria-label","Вариант "+(idx+1));const v=node("span",undefined,"srs-vq-visual srs-vq-small");void srcOf(o,v);b.append(v);}
        btns.push(b);opts.append(b);
      });
      body.append(head,opts,sound,next);
      async function choose(idx){
        if(st.answered||!ewaAlive(gen))return;st.answered=true;const ok=idx===q.correctIndex;
        btns.forEach((b,i)=>{b.disabled=true;if(i===q.correctIndex)b.classList.add("srs-vq-ok");else if(i===idx)b.classList.add("srs-opt-bad");});
        if(q.type==="word_to_img"){const cap=node("p",card.lemma+(card.translation?" — "+card.translation:""),"srs-muted");head.append(cap);}
        fxSound(ok?"good":"again");if(ok){fxVibe("pocket");st.right++;}
        try{await service.rate(q.cardKey,ok?"good":"again",{mode:"l1_to_l2"});}catch(e){report(e);}
        if(!ewaAlive(gen))return;sound.hidden=false;
        if(ok)ewaLater(()=>{st.i++;draw();},1100);else next.hidden=false;
      }
    };draw();
  }
  function runQuiz(){
    const gen=ewa.gen,list=ewaCards(15);if(!list.length)return ewaMessage("🎯 Выбор","В этой колоде пока нет слов");
    const st={keys:list.map(c=>c.key),i:0,right:0,answered:false};
    const draw=()=>{
      if(!ewaAlive(gen))return;st.answered=false;
      if(st.i>=st.keys.length)return ewaDone("🎯 Выбор",`Верно: ${st.right} из ${st.keys.length}`,"Ещё раунд",()=>startEwa("quiz"));
      const card=service.cards.find(c=>c.key===st.keys[st.i]);if(!card||card.status==="known"){st.i++;return draw();}
      const q=buildQuizOptions(card,service.cards,ewa.lang),body=ewaFrame("🎯 Выбор",{lang:true,progress:`${st.i+1}/${st.keys.length}`});
      const head=node("div",undefined,"srs-quiz-head");head.append(node("h2",card.lemma,"srs-word"),node("p",[card.ipa,card.ipa_us?"US "+card.ipa_us:""].filter(Boolean).join(" · "),"srs-ipa"),button("🔊",()=>speakWord(card),"srs-quiz-sound"));
      if(card.context)head.append(node("p",card.context,"srs-context"));
      const opts=node("div",undefined,"srs-options"),next=button("Дальше",()=>{st.i++;draw();},"srs-primary");next.hidden=true;const btns=[];
      q.options.forEach((text,idx)=>{const b=button(text,()=>choose(idx),"srs-option");btns.push(b);opts.append(b);});
      body.append(head,opts,next);
      async function choose(idx){
        if(st.answered||!ewaAlive(gen))return;st.answered=true;if(ewa.langBtn)ewa.langBtn.disabled=true;const ok=idx===q.correctIndex;
        btns.forEach((b,i)=>{b.disabled=true;if(i===q.correctIndex)b.classList.add("srs-opt-ok");else if(i===idx)b.classList.add("srs-opt-bad");});
        fxSound(ok?"good":"again");if(ok){fxVibe("pocket");st.right++;}
        await ewaRate(card.key,ok?"good":"again");if(!ewaAlive(gen))return;
        if(ok)ewaLater(()=>{st.i++;draw();},650);else next.hidden=false;
      }
    };
    ewa.onLang=()=>{if(!st.answered)draw();};draw();
  }
  function runPairs(){
    const gen=ewa.gen,{all}=ewaOrdered();
    if(all.length<3)return ewaMessage("🧩 Пары","Добавьте хотя бы 3 слова для игры в пары");
    const round=buildPairsRound(rotateTo(all,ewa.round*5),ewa.lang);
    if(round.pairs.length<3)return ewaMessage("🧩 Пары","Для пар нужны хотя бы 3 слова с разными значениями");
    const body=ewaFrame("🧩 Пары",{lang:true,progress:`раунд ${ewa.round+1}`}),grid=node("div",undefined,"srs-pairs"),colL=node("div",undefined,"srs-pairs-col"),colR=node("div",undefined,"srs-pairs-col");
    const matched=new Set(),errors=new Set();let sel=null,finishing=false;const L=[],R=[];
    const meaning=i=>round.pairs[i][ewa.lang];
    round.pairs.forEach((p,i)=>{const b=button(p.word,()=>tap("L",i),"srs-pair");L[i]=b;colL.append(b);});
    round.right.forEach(i=>{const b=button(meaning(i),()=>tap("R",i),"srs-pair srs-pair-right");R[i]=b;colR.append(b);});
    grid.append(colL,colR);body.append(grid);
    ewa.onLang=()=>round.pairs.forEach((_,i)=>{R[i].textContent=meaning(i);});
    const mark=()=>{L.forEach((b,i)=>b.setAttribute("aria-pressed",String(sel?.side==="L"&&sel.i===i)));R.forEach((b,i)=>b.setAttribute("aria-pressed",String(sel?.side==="R"&&sel.i===i)));};
    function tap(side,i){
      if(!ewaAlive(gen)||finishing||matched.has(i))return;
      if(!sel||sel.side===side){sel={side,i};mark();return;}
      const li=side==="L"?i:sel.i,ri=side==="R"?i:sel.i;sel=null;mark();
      if(li===ri){matched.add(li);for(const b of [L[li],R[ri]]){b.classList.add("srs-matched");b.disabled=true;}fxSound("good");fxVibe("pocket");if(matched.size===round.pairs.length)finish();}
      else{errors.add(round.pairs[li].key);fxSound("again");for(const b of [L[li],R[ri]]){b.classList.add("srs-shake");ewaLater(()=>b.classList.remove("srs-shake"),420);}}
    }
    async function finish(){
      finishing=true;for(const p of round.pairs){await ewaRate(p.key,errors.has(p.key)?"again":"good");if(!ewaAlive(gen))return;}
      const clean=round.pairs.filter(p=>!errors.has(p.key)).length;
      ewaDone("🧩 Пары",`Без ошибок: ${clean} из ${round.pairs.length}`,"Ещё 5 пар",()=>{ewa.round++;ewa.gen=++ewaGen;runPairs();});
    }
  }
  function runWord(){
    const gen=ewa.gen,list=ewaCards(40).filter(c=>{const n=wordcraftLetters(c.lemma);return n>=1&&n<=20;}).slice(0,15);
    if(!list.length)return ewaMessage("🔤 Собери слово","Нет слов до 20 букв для этой игры");
    const st={i:0,solved:0};
    const draw=()=>{
      if(!ewaAlive(gen))return;
      if(st.i>=list.length)return ewaDone("🔤 Собери слово",`Собрано без пропуска: ${st.solved} из ${list.length}`,"Ещё раунд",()=>startEwa("word"));
      const card=service.cards.find(c=>c.key===list[st.i].key);if(!card||card.status==="known"){st.i++;return draw();}
      const wc=createWordcraft(card.lemma),body=ewaFrame("🔤 Собери слово",{progress:`${st.i+1}/${list.length}`});let locked=false;
      const cl=makeCloze(card);let text,label,isTranslation=false;
      if(cl.matched){text=cl.text;label="Вставьте пропущенное слово";}
      else if(card.en_def){text=makeCloze({...card,context:card.en_def}).text;label="Какое слово подходит к определению?";}
      else{text=card.translation||"Соберите слово, которое услышите";label="Соберите слово";isTranslation=!!card.translation;}
      const task=node("div",undefined,"srs-wc-task");task.append(node("p",label,"srs-muted"),node("p",text,"srs-cloze"));
      const tools=node("div",undefined,"srs-actions");tools.append(button("🔊 Послушать",()=>speakWord(card)));
      if(!isTranslation&&card.translation){const ruBox=node("p",card.translation,"srs-translation");ruBox.hidden=true;const t=button("Показать перевод RU",()=>{ruBox.hidden=!ruBox.hidden;});tools.append(t);task.append(tools,ruBox);}else task.append(tools);
      const slotsBox=node("div",undefined,"srs-slots"),tilesBox=node("div",undefined,"srs-tiles"),controls=node("div",undefined,"srs-actions"),next=button("Дальше",()=>{st.i++;draw();},"srs-primary");next.hidden=true;
      const hintBtn=button("💡 Подсказка",()=>{if(locked)return;if(wc.hint())paint();checkDone();}),skipBtn=button("Показать слово",()=>skip());controls.append(hintBtn,skipBtn);
      body.append(task,slotsBox,tilesBox,controls,next);
      function paint(){
        const groups=[];let g=node("div",undefined,"srs-slot-word");groups.push(g);
        wc.slots.forEach((s,i)=>{
          if(s.ch===" "){g=node("div",undefined,"srs-slot-word");groups.push(g);return;}
          if(s.auto){g.append(node("span",s.ch,"srs-slot srs-slot-auto"));return;}
          const b=button(s.tile>=0?wc.tiles[s.tile].ch:"",()=>{if(locked)return;if(wc.remove(i))paint();},"srs-slot");b.setAttribute("aria-label","Буква "+(i+1));if(s.tile>=0)b.classList.add("srs-slot-filled");slotsBox.dataset.n=String(wc.slots.length);g.append(b);
        });
        slotsBox.replaceChildren(...groups.filter(x=>x.childNodes.length));
        tilesBox.replaceChildren(...wc.order.map(id=>{const t=wc.tiles[id],b=button(t.ch,()=>{if(locked)return;if(wc.place(id)){paint();checkDone();}},"srs-tile");b.disabled=t.slot>=0||locked;return b;}));
      }
      function checkDone(){
        if(locked||!wc.filled)return;
        if(wc.solved)return win();
        slotsBox.classList.add("srs-shake");ewaLater(()=>slotsBox.classList.remove("srs-shake"),420);
      }
      async function win(){
        locked=true;slotsBox.classList.add("srs-slots-ok");fxSound("good");fxVibe("pocket");void speakWord(card);hintBtn.disabled=true;skipBtn.disabled=true;paint();
        if(!wc.hintsUsed)st.solved++;await ewaRate(card.key,wc.hintsUsed?"hard":"good");if(!ewaAlive(gen))return;ewaLater(()=>{st.i++;draw();},1100);
      }
      async function skip(){
        if(locked)return;locked=true;wc.reveal();slotsBox.classList.add("srs-slots-bad");fxSound("again");hintBtn.disabled=true;skipBtn.disabled=true;paint();
        await ewaRate(card.key,"again");if(!ewaAlive(gen))return;next.hidden=false;
      }
      paint();
    };
    ewa.onLang=null;draw();
  }

  function runContrast(pairs){
    showPage("Различение похожих");
    const order=shuffle(pairs).slice(0,10);let i=0,right=0;const box=node("div",undefined,"srs-contrast");page.append(box);
    const side=card=>{const a=node("article",undefined,"srs-contrast-side");a.append(node("h3",card.lemma));
      if(card.virtual){a.append(node("p","Нет карточки — слово из заметки «Не путать с…»","srs-muted"));return a;}
      if(card.pos)a.append(node("small",card.pos));a.append(node("p",card.translation||"Перевод не заполнен","srs-translation"));
      const ex=card.context||card.en_example;if(ex)a.append(node("p",ex,"srs-context"));
      if(card.note)a.append(node("p","Заметка: "+card.note,"srs-note"));if(card.confusable_with)a.append(node("p","Не путать с: "+card.confusable_with,"srs-confusable"));return a;};
    const step=()=>{
      if(i>=order.length){box.replaceChildren(node("h2","Готово"),node("p",`Верно: ${right} из ${order.length}`,"srs-muted"),button("К словам",goHome,"srs-primary"));return;}
      const {a,b}=order[i];let target=Math.random()<.5||b.virtual?a:b,cl=makeCloze(target);
      if(!cl.matched){const alt=target===a?b:a;if(!alt.virtual){const c2=makeCloze(alt);if(c2.matched){target=alt;cl=c2;}}}
      const other=target===a?b:a,prompt=cl.matched?cl.text:(target.en_def?makeCloze({...target,context:target.en_def}).text:(target.translation||"Выберите подходящее слово"));
      const head=node("p",`${i+1} / ${order.length}`,"srs-muted"),q=node("p",prompt,"srs-cloze"),row=node("div",undefined,"srs-contrast-choices"),out=node("div");
      const choose=word=>{const ok=keyText(word)===keyText(target.lemma);if(ok)right++;
        for(const b2 of row.querySelectorAll("button"))b2.disabled=true;
        const verdict=node("p",ok?"Верно!":"Не то — правильно: "+target.lemma,"srs-verdict");verdict.dataset.status=ok?"exact":"miss";
        const cmp=node("div",undefined,"srs-contrast-compare");cmp.append(side(a),side(b));
        out.replaceChildren(verdict,cmp,button(i+1>=order.length?"Завершить":"Дальше",()=>{i++;step();},"srs-primary"));};
      for(const w of shuffle([target.lemma,other.lemma]))row.append(button(w,()=>choose(w),"srs-contrast-choice"));
      box.replaceChildren(head,q,row,out);
    };
    step();
  }
  function askDuplicate(lemma){return new Promise(resolve=>{
    const dlg=node("dialog",undefined,"srs-dup-dialog");let settled=false;const done=v=>{if(!settled){settled=true;resolve(v);}try{dlg.close();}catch{}dlg.remove();};
    dlg.append(node("h3",`«${lemma}» уже есть в словаре`),node("p","Что сделать с новым значением или примером? Расписание повторов не сбрасывается.","srs-muted"),
      button("Добавить к существующей карточке",()=>done("append"),"srs-primary"),button("Создать отдельную карточку для этого значения",()=>done("separate"),"srs-secondary"),button("Отмена",()=>done(null),"srs-secondary"));
    dlg.addEventListener("close",()=>done(null));root.append(dlg);dlg.showModal();});}
  let activeDict=null;
  function attachMic(btn,target){
    if(app.aiTutor?.attachDictation){try{activeDict?.dispose?.();}catch{}activeDict=app.aiTutor.attachDictation(btn,target,{dialogEl:study,lang:"en-US",continuous:false});}
    else btn.addEventListener("click",()=>dictate(target));
  }
  function dictate(target){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){target.focus();app.notify("Распознавание недоступно: нажмите 🎤 на клавиатуре и надиктуйте слово.");return;}
    try{const r=new SR();r.lang="en-US";r.interimResults=false;r.maxAlternatives=3;r.onresult=e=>{target.value=String(e.results[0]?.[0]?.transcript||"").trim();target.dispatchEvent(new Event("input"));};r.onerror=()=>{target.focus();app.notify("Не удалось распознать. Используйте 🎤 клавиатуры.");};r.start();}catch{target.focus();}}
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
    let senses=[...(editing?.senses||[])],ctxs=[...(editing?.contexts||[])];
    if(editing){const ex=node("details",undefined,"srs-extras");ex.append(node("summary","Значения и примеры (дополнительные)"));const list=node("div");
      const paint=()=>{list.replaceChildren();senses.forEach((s,i)=>{const row=node("div",undefined,"srs-extra-row");row.append(node("span","Значение: "+s.meaning_ru),button("Удалить",()=>{senses.splice(i,1);paint();},"srs-secondary"));list.append(row);});
        ctxs.forEach((cx,i)=>{const row=node("div",undefined,"srs-extra-row");row.append(node("span","Пример: "+cx.context),button("Удалить",()=>{ctxs.splice(i,1);paint();},"srs-secondary"));list.append(row);});};
      const nm=input(),nc=input("","textarea");nm.placeholder="Новое значение (RU)";nc.placeholder="Новый пример (EN)";
      const add=button("+ Добавить",()=>{const m=nm.value.trim(),cx=nc.value.trim();if(m)senses.push({id:senseSlug(m)+"-"+Date.now().toString(36),meaning_ru:m,source:"manual"});if(cx)ctxs.push({context:cx,added_at:Date.now()});nm.value="";nc.value="";paint();},"srs-secondary");
      ex.append(list,field("Новое значение",nm),field("Новый пример",nc),add);form.append(ex);paint();}
    const submit=button("Сохранить слово",()=>save(),"srs-primary");form.append(submit);form.addEventListener("submit",e=>{e.preventDefault();void save().catch(report);});page.append(form);
    async function save(){
      if(formBusy||token!==formToken)return;const lemma=fields.lemma.value.trim();if(!lemma)throw Error("Введите английское слово");
      let key=app.dictionary.getCardKey(lemma),old=await app.storage.get("srs_cards",key);if(!alive||token!==formToken)return;
      if(editing&&keyText(editing.lemma)===keyText(lemma)){key=editing.key;old=await app.storage.get("srs_cards",key)||old;}
      let choice="";
      if(old&&!editing){choice=await askDuplicate(lemma);if(!choice||!alive||token!==formToken)return;
        if(choice==="separate"){const k2=senseCardKey(lemma,fields.translation.value||fields.pos.value||fields.context.value.slice(0,24));if(await app.storage.get("srs_cards",k2)){app.notify("Карточка для этого значения уже есть");return;}key=k2;old=null;}}
      if(editing&&editing.key!==key&&!window.confirm("Будет создана другая карточка. Исходная останется. Продолжить?"))return;
      formBusy=true;submit.disabled=true;request++;
      try{
        const now=Date.now(),tags=fields.tags.value.split(",").map(x=>x.trim()).filter(Boolean);let record;
        if(choice==="append"){
          const ctxVal=fields.context.value.trim(),tr=fields.translation.value.trim(),aud=payload?collocationAudioFields(payload,ctxVal):{};
          const known=splitMeanings([old.translation,...(old.alt_meanings||[]),...(old.senses||[]).map(s=>s.meaning_ru)].join(", "));
          record=addSenseToCard(old,{meaning_ru:tr&&!known.includes(normalizeRu(tr))?tr:"",context:ctxVal,context_ru:fields.context_ru.value.trim(),...aud},now);
          record.tags=[...new Set([...(old.tags||[]),...tags])];
        }else{
          record={...(old||{}),lemma,surface:editing?.surface||lemma,zipf:data.zipf,tags};
          for(const [name]of names)if(name!=="tags"&&name!=="lemma")record[name]=fields[name].value.trim();
          if(!old)Object.assign(record,{status:"active",fsrs_state:"new",stability:1,difficulty:5,step_index:0,consecutive_good:0,active_passes:0,last_review_at:0,due_at:now,repetitions:0,lapses:0,interval_days:0,created_at:now});
          if(payload)Object.assign(record,collocationAudioFields(payload,fields.context.value));
          else if(editing){if(fields.context.value.trim()!==String(editing.context||"").trim())Object.assign(record,{book_id:"",chapter_id:"",chunk_id:"",audio_start_ms:0,audio_end_ms:0});}
          else if(!old)Object.assign(record,{book_id:"",chapter_id:"",chunk_id:"",audio_start_ms:0,audio_end_ms:0});
          if(editing){if(senses.length)record.senses=senses;else delete record.senses;if(ctxs.length)record.contexts=ctxs;else delete record.contexts;}
        }
        record.key=key;
        const alt=extractAltMeanings([record.translation,...(record.senses||[]).map(s=>s.meaning_ru),...(record.alt_meanings||[])].filter(Boolean).join(", "));
        if(alt.length)record.alt_meanings=alt;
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
      for(const c of list.slice(0,limit)){const box=node("article",undefined,"srs-list-card");box.append(node("h3",c.lemma),...[needActiveBadge(c)].filter(Boolean),zipfNode(c.zipf),node("p",c.translation||"Перевод не заполнен"),node("small",`${c.status==="known"?"Архив":c.fsrs_state} · ${c.tags?.join(", ")||""}`));
        {const sb=[];if(c.senses?.length)sb.push(`${c.senses.length+1} знач.`);if(c.contexts?.length)sb.push(`${c.contexts.length+1} прим.`);if(sb.length)box.append(node("span",sb.join(" · "),"srs-multi-badge"));}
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
    file.addEventListener("change",async()=>{const f=file.files?.[0];file.value="";if(!f)return;try{if(f.size>25*1048576)throw Error("Файл больше 25 МиБ");const data=JSON.parse(await f.text());validateBackup(data);if(!window.confirm("Объединить бэкап с текущими данными без удаления новых записей?"))return;const r=await service.importFullBackup(data);renderImportChecklist(status,r);}catch(e){status.textContent=e.message;report(e);}});
    page.append(status,button("Сохранить полный JSON-бэкап",async()=>{const data=await service.exportFullBackup();downloadText(JSON.stringify(data,null,2),`ear_full_backup_${dayKey()}.json`,"application/json");status.textContent="Бэкап подготовлен. Убедитесь, что браузер сохранил файл вне PWA.";}),button("Импорт JSON",()=>file.click()),button("Экспорт CSV Anki",async()=>downloadText(await service.exportAnkiCSV(),`ear_srs_anki_${dayKey()}.csv`,"text/csv;charset=utf-8")),button("CSV для Excel (безопасный)",async()=>downloadText(await service.exportSafeSpreadsheetCSV(),`ear_srs_excel_safe_${dayKey()}.csv`,"text/csv;charset=utf-8")),file);
  }
  async function showEnrichment(){showPage("Дополнение слов из v2");const generation=formToken,p=node("p","Подготавливаем…");page.append(p);const r=await service.enrichCardsFromDict(v=>{if(alive&&generation===formToken)p.textContent=`Обработано ${v.completed} / ${v.total} · дополнено ${v.updated} · ошибок ${v.failed}`;});if(alive&&generation===formToken)p.textContent=`Готово: дополнено ${r.updated}, ошибок ${r.failed}. Расписание, переводы и ваши примеры не менялись.`;}
  function showSettings(){
    showPage("Настройки тренажёра");const o=service.options,form=node("form",undefined,"srs-form"),values={};
    for(const [key,label,min,max,step]of [["newCardsPerDay","Новых в день",5,30,1],["desiredRetention","Целевая запоминаемость",.8,.95,.01],["leechThreshold","Пиявка после ошибок",2,20,1]]){const x=input(o[key]);x.type="number";x.min=min;x.max=max;x.step=step;values[key]=x;form.append(field(label,x));}
    const steps=input(o.learningStepsMinutes.join(", "));form.append(field("Шаги заучивания, минуты через запятую",steps));
    const pause=node("select");for(const n of [2,3,4,5]){const x=node("option",n+" сек");x.value=String(n);pause.append(x);}pause.value=String(o.handsFreePauseSeconds);form.append(field("Пауза аудиоповтора",pause));
    const gm=node("select");for(const [v,t]of [["swipe","Свайпы (Тиндер)"],["classic","4 кнопки (Anki)"]]){const x=node("option",t);x.value=v;gm.append(x);}gm.value=o.gradeMode;form.append(field("Режим оценки",gm));
    const checks={};for(const [key,label]of [["autoDifficulty","Авто-усложнение"],["showTabBadge","Показывать число повторов на вкладке «Слова»"],["handsFreeExample","Озвучивать пример после EN-определения"]]){const x=input();x.type="checkbox";x.checked=o[key];checks[key]=x;form.append(field(label,x));}
    form.append(node("p","Модель DSR облегчённая: интервалы — ориентир, не гарантия запоминания. Изменения настроек не переносят назначенные due_at.","srs-muted"));
    const save=async()=>{const patch={learningStepsMinutes:steps.value.split(",").map(x=>Number(x.trim())),handsFreePauseSeconds:Number(pause.value),gradeMode:gm.value};for(const [k,e]of Object.entries(values))patch[k]=Number(e.value);for(const [k,e]of Object.entries(checks))patch[k]=e.checked;await service.setOptions(patch);goHome();};form.append(button("Сохранить",save,"srs-primary"));form.addEventListener("submit",e=>{e.preventDefault();void save().catch(report);});page.append(form);
  }
  const openAdd=async payload=>{stopAll();app.audio.cancelShadowing?.("srs-add");app.audio.pause();if(study.open)study.close();if(hfDialog.open)hfDialog.close();if(ewaDialog.open)ewaDialog.close();app.navigate("srs");showForm(payload);};service.openAddWithContext=openAdd;
  // Public API starts audio independently; UI button supplies its own dialog.
  const unsubscribe=service.subscribe(()=>{if(alive)renderHome();});
  const onNavigate=e=>{if(e.detail?.view!=="srs"){viewRequest++;stopAll();if(study.open)study.close();if(hfDialog.open)hfDialog.close();if(ewaDialog.open)ewaDialog.close();formToken++;clearTimeout(formTimer);activeView="home";page.hidden=true;home.hidden=false;}else if(alive)renderHome();};
  const onPagehide=()=>{viewRequest++;void flushNotes().catch(report);stopAll();if(study.open)study.close();if(hfDialog.open)hfDialog.close();if(ewaDialog.open)ewaDialog.close();};
  const onVisibility=()=>{if(document.hidden&&!service.handsFree?.running)stopStudyAudio();void service.handsFree?.wake();};
  const onChange=()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(alive)service.refresh().catch(report);},50);};
  document.addEventListener("ear:navigate",onNavigate);document.addEventListener("ear:srschange",onChange);document.addEventListener("ear:walkqueuechange",onWalk);document.addEventListener("ear:ieltsstatus",onIelts);document.addEventListener("ear:ieltsready",onIelts);void refreshWalk();document.addEventListener("visibilitychange",onVisibility);window.addEventListener("pagehide",onPagehide);
  tickTimer=setInterval(()=>{if(alive&&!document.hidden){renderHome();void refreshWalk();}},30000);renderHome();
  return ()=>{
    alive=false;viewRequest++;formToken++;void flushNotes().catch(report);clearTimeout(formTimer);clearTimeout(refreshTimer);clearInterval(tickTimer);for(const t of noteTimers)clearTimeout(t);noteTimers.clear();
    stopAll();hfUnsubscribe?.();excerpt.destroy();unsubscribe();if(study.open)study.close();if(hfDialog.open)hfDialog.close();if(ewaDialog.open)ewaDialog.close();clearEwa();
    app.audio.el.removeEventListener("play",onMainPlay);document.removeEventListener("ear:navigate",onNavigate);document.removeEventListener("ear:srschange",onChange);document.removeEventListener("ear:walkqueuechange",onWalk);document.removeEventListener("ear:ieltsstatus",onIelts);document.removeEventListener("ear:ieltsready",onIelts);document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("pagehide",onPagehide);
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


