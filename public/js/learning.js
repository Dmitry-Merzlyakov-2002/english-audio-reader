import { fetchJSON, resolvePath } from "./storage.js";
import { normalizeKey, lemmaCandidates } from "./dictionary.js";
import { scheduleCard, downloadText } from "./srs.js";
import { icon, setIcon } from "./icons.js";

const DAY = 86400000;
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const button = (text, callback, className) => {
  const node = el("button", text, className); node.type = "button";
  node.addEventListener("click", () => {
    try { Promise.resolve(callback()).catch(reportError); } catch (error) { reportError(error); }
  });
  return node;
};
let notifyError = error => console.error(error);
function reportError(error) { notifyError(error); }
const ownObject = value => value && typeof value === "object" && !Array.isArray(value);
const cleanTokens = value => normalizeKey(value).split(" ").filter(Boolean);
const dateKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const timeText = ms => `${Math.floor(Math.max(0,ms)/60000)}:${String(Math.floor(Math.max(0,ms)/1000)%60).padStart(2,"0")}`;

export function normalizeLearningSettings(value = {}) {
  value = ownObject(value) ? value : {};
  const integer = (key, fallback = 0) => Number.isFinite(value[key]) ? Math.max(0, Math.round(value[key])) : fallback;
  const shadow = value.shadowingPause;
  const shadowFactor = Number(value.shadowingFactor);
  const journal = Object.create(null);
  if (ownObject(value.chapterJournal)) for (const [book, chapters] of Object.entries(value.chapterJournal).slice(-10)) {
    if (!ownObject(chapters)) continue;
    const records = Object.create(null);
    for (const [id, record] of Object.entries(chapters).slice(-200)) {
      if (!ownObject(record)) continue;
      Object.defineProperty(records, id, { enumerable: true, configurable: true, writable: true, value: {
        count: Number.isFinite(Number(record.count)) ? Math.max(0, Math.min(1000000000, Math.trunc(Number(record.count)))) : 0,
        words: [...new Set((Array.isArray(record.words)?record.words:[]).filter(w=>typeof w==="string").map(normalizeKey))].slice(-300),
        chapter_index: Math.max(0, Math.trunc(Number(record.chapter_index)||0)),
        updated_at: Number.isFinite(Number(record.updated_at)) ? Math.max(0, Number(record.updated_at)) : 0
      }});
    }
    Object.defineProperty(journal, book, { value: records, enumerable: true, configurable: true, writable: true });
  }
  return {
    highlightSrsWords: value.highlightSrsWords !== false,
    blurTextMode: value.blurTextMode === true,
    blurAutoHide: value.blurAutoHide !== false,
    shadowingPause: shadow === "auto" ? "auto" : [2,3,4].includes(Number(shadow)) ? Number(shadow) : "off",
    shadowingFactor: [0.7,1,1.2].includes(shadowFactor) ? shadowFactor : 1,
    loopRate: value.loopRate === 1 ? 1 : 0.8,
    lastBackupAt: integer("lastBackupAt"), cardsAtLastBackup: integer("cardsAtLastBackup"),
    backupSnoozeUntil: integer("backupSnoozeUntil"), chapterJournal: journal
  };
}

export function backupReminder(settings, cardCount, now = Date.now()) {
  const added = Math.max(0, cardCount - settings.cardsAtLastBackup);
  return { added, show: cardCount >= 10 && now >= settings.backupSnoozeUntil &&
    ((!settings.lastBackupAt || now-settings.lastBackupAt >= 14*DAY) || added >= 25) };
}

export class LearningStore {
  constructor(storage) {
    this.storage = storage; this.options = normalizeLearningSettings(); this.queue = Promise.resolve();
    this.listeners = new Set();
    this.ready = storage.get("settings","learning").then(record => { this.options = normalizeLearningSettings(record?.value); });
  }
  subscribe(callback) { this.listeners.add(callback); return () => this.listeners.delete(callback); }
  async update(patch) {
    await this.ready;
    this.queue = this.queue.catch(()=>{}).then(async()=>{
      const current = normalizeLearningSettings((await this.storage.get("settings","learning"))?.value || this.options);
      const next = normalizeLearningSettings({...current,...(typeof patch==="function"?patch(current):patch)});
      await this.storage.put("settings",{key:"learning",value:next}); this.options=next;
      for(const listener of this.listeners)listener(next);
      return next;
    });
    return this.queue;
  }
  async reload() {
    await this.queue.catch(()=>{});
    this.options = normalizeLearningSettings((await this.storage.get("settings","learning"))?.value);
    for (const listener of this.listeners) listener(this.options);
    return this.options;
  }
  async logTap({bookId,chapterId,word,chapterIndex=0}) {
    return this.update(current=>{
      const chapters={...(current.chapterJournal[bookId]||{})};
      const before=Object.hasOwn(chapters,chapterId)?chapters[chapterId]:{count:0,words:[]};
      Object.defineProperty(chapters,chapterId,{value:{count:before.count+1,words:[...new Set([...before.words,normalizeKey(word)])],chapter_index:chapterIndex,updated_at:Date.now()},enumerable:true});
      const chapterJournal={...current.chapterJournal};
      delete chapterJournal[bookId];
      Object.defineProperty(chapterJournal,bookId,{value:chapters,enumerable:true});
      return {chapterJournal};
    });
  }
  async recordBackup(count, timestamp=Date.now()) {
    const value=await this.update({lastBackupAt:timestamp,cardsAtLastBackup:count,backupSnoozeUntil:0});
    document.dispatchEvent(new CustomEvent("ear:backupdone",{detail:{lastBackupAt:timestamp,cardsAtLastBackup:count}}));
    return value;
  }
}

export function chunkTokens(chunk) {
  const result=[];
  (chunk.words||[]).forEach((word,wi)=>{for(const text of cleanTokens(word[0]))result.push({text,wi,display:word[0]});});
  return result;
}

function createMatcher(patterns, forms=new Map()) {
  const first=new Map(), wildcard=[], cache=new Map();
  const variants=token=>{
    if(!cache.has(token)){
      const set=new Set([token]); const mapped=normalizeKey(forms.get(token)||"");
      if(mapped&&!mapped.includes(" "))set.add(mapped);
      for(const candidate of lemmaCandidates(token))set.add(candidate);
      cache.set(token,set);
    }
    return cache.get(token);
  };
  const isWild=token=>["one's","someone","somebody"].includes(token);
  for(const pattern of patterns){
    const tokens=cleanTokens(pattern.phrase);
    if(!tokens.length||tokens.length>5)continue;
    const prepared={...pattern,tokens};
    if(isWild(tokens[0]))wildcard.push(prepared);
    else for(const key of variants(tokens[0])){
      if(!first.has(key))first.set(key,new Set());first.get(key).add(prepared);
    }
  }
  const tokenMatches=(pattern,actual)=>{
    if(pattern==="someone"||pattern==="somebody")return Boolean(actual);
    if(pattern==="one's")return /^(?:my|your|his|her|its|our|their|one's)$/.test(actual)||actual.endsWith("'s");
    for(const key of variants(actual))if(variants(pattern).has(key))return true;
    return false;
  };
  return tokens=>{
    const hits=[];
    for(let start=0;start<tokens.length;start++){
      const candidates=new Set(wildcard);
      for(const key of variants(tokens[start].text))for(const item of first.get(key)||[])candidates.add(item);
      for(const item of candidates){
        if(start+item.tokens.length>tokens.length)continue;
        if(item.tokens.every((part,index)=>tokenMatches(part,tokens[start+index].text))){
          hits.push({item,start,end:start+item.tokens.length-1,wordIndices:[...new Set(tokens.slice(start,start+item.tokens.length).map(t=>t.wi))]});
        }
      }
    }
    return hits;
  };
}

export function findSrsOccurrences(chapter,cards,forms=new Map()) {
  const patterns=[];
  for(const card of cards)for(const phrase of new Set([card.lemma,card.surface].filter(Boolean)))patterns.push({phrase,card});
  const matcher=createMatcher(patterns,forms), hits=new Map(), archiveHits=new Map(), matchedCards=new Map(), locations=new Map();
  (chapter?.chunks||[]).forEach((chunk,ci)=>{
    for(const match of matcher(chunkTokens(chunk))){
      const card=match.item.card;matchedCards.set(card.key,card);
      if(!locations.has(card.key))locations.set(card.key,{ci,wi:match.wordIndices[0]});
      const target=card.status==="known"?archiveHits:hits;
      if(!target.has(ci))target.set(ci,new Set());
      for(const wi of match.wordIndices)target.get(ci).add(wi);
    }
  });
  return {hits,archiveHits,matchedCards,locations};
}

export function applySrsHighlight(container, occurrences, enabled=true) {
  for(const word of container.querySelectorAll(".w")){
    const active=enabled&&Boolean(occurrences.hits.get(Number(word.dataset.ci))?.has(Number(word.dataset.wi)));
    word.classList.toggle("word-srs-active",active);
  }
}

export function collectChapterVocabulary(chapter,context,cards,forms=new Map(),occurrences=null) {
  const units=new Map(), patterns=[];
  const entries=context?.entries instanceof Map?context.entries:new Map(Object.entries(context?.entries||{}));
  const contextForms=context?.forms instanceof Map?context.forms:new Map(Object.entries(context?.forms||{}));
  for(const [key,entry]of entries)patterns.push({phrase:key,key:normalizeKey(key),entry});
  for(const [form,rawKey]of contextForms){const key=normalizeKey(rawKey);if(entries.has(key))patterns.push({phrase:form,key,entry:entries.get(key)});}
  const matcher=createMatcher(patterns,forms);
  const put=(key,value)=>{
    const old=units.get(key); units.set(key,{...old,...value,key,srsCard:value.srsCard||old?.srsCard});
  };
  (chapter.chunks||[]).forEach((chunk,ci)=>{
    const tokens=chunkTokens(chunk);
    for(const match of matcher(tokens)){
      const {key,entry}=match.item;
      if(!units.has(key))put(key,{entry,ci,wi:match.wordIndices[0],surface:tokens.slice(match.start,match.end+1).map(t=>t.text).join(" "),kind:entry.k||"book"});
    }
    for(const replacement of chunk.replacements||[]){
      const key=normalizeKey(replacement.from).replace(/^(?:a|an|the)\s+/,"");
      const mapped=normalizeKey(contextForms.get(key)||key),entry=entries.get(mapped)||{};
      const to=cleanTokens(replacement.to), start=tokens.findIndex((t,i)=>to.every((part,j)=>tokens[i+j]?.text===part));
      put(key,{entry,ci,wi:start>=0?tokens[start].wi:0,surface:replacement.from,kind:"c2",replacement});
    }
  });
  const matched=occurrences||findSrsOccurrences(chapter,cards,forms);
  for(const card of matched.matchedCards.values()){
    if(card.status==="known")continue;
    const key=normalizeKey(card.lemma);
    const {ci=0,wi=0}=matched.locations.get(card.key)||{};
    const old=units.get(key);
    put(key,{entry:old?.entry||{i:card.ipa||"",s:[[card.pos||"",card.translation||""]],n:card.note||""},ci:old?.ci??ci,wi:old?.wi??wi,surface:card.surface||key,kind:old?.kind||"srs",srsCard:card});
  }
  const priority={c2:0,idiom:1,slang:2,srs:3,book:4};
  return [...units.values()].sort((a,b)=>(priority[a.kind]??4)-(priority[b.kind]??4)||Number(Boolean(b.srsCard))-Number(Boolean(a.srsCard))||a.ci-b.ci);
}

export function chapterUnderstanding(chapter,occurrences,tappedWords=[],forms=new Map()) {
  const observed=new Map(),active=new Set(),archive=new Set();
  const speakerNames=new Set((chapter.chunks||[]).map(chunk=>String(chunk.speaker||"").toLowerCase()).filter(s=>s&&!s.includes("_")&&s!=="narrator"));
  const canonical=word=>normalizeKey(forms.get(word)||word);
  (chapter.chunks||[]).forEach((chunk,ci)=>{
    const tokens=chunkTokens(chunk);let sentenceStart=true;
    for(const token of tokens){
      const raw=String(token.display).replace(/^[^\p{L}]+/u,"");const word=canonical(token.text);
      if(/^[a-z]+(?:['-][a-z]+)*$/.test(word)&&word.replaceAll("'","").length>=2){
        const info=observed.get(word)||{lower:false,midCapital:false,initial:false};
        if(/^[a-z]/.test(raw))info.lower=true;
        if(/^[A-Z]/.test(raw)){if(sentenceStart)info.initial=true;else info.midCapital=true;}
        observed.set(word,info);
        if(occurrences.hits.get(ci)?.has(token.wi))active.add(word);
        if(occurrences.archiveHits.get(ci)?.has(token.wi))archive.add(word);
      }
      sentenceStart=/[.!?…]["'’”\)\]]*$/.test(token.display);
    }
  });
  const unique=new Set([...observed].filter(([word,info])=>!speakerNames.has(word)&&!(!info.lower&&info.midCapital)).map(([word])=>word));
  const tapped=new Set(tappedWords.flatMap(cleanTokens).map(canonical));
  const unknown=new Set([...active,...tapped].filter(word=>unique.has(word)&&!(archive.has(word)&&!active.has(word))));
  return {total:unique.size,studying:[...active].filter(w=>unique.has(w)).length,archived:[...archive].filter(w=>unique.has(w)).length,
    opened:[...tapped].filter(w=>unique.has(w)).length,unfamiliar:unknown.size,percent:unique.size?Math.round((unique.size-unknown.size)/unique.size*100):null};
}

export function handleBlurClick(event,container,enabled) {
  if(!enabled)return false;
  const paragraph=event.target.closest?.("p");
  if(!paragraph||paragraph.parentElement!==container)return false;
  const hide=event.target.closest?.(".learning-hide-para");
  if(event.type === "dblclick") {
    event.preventDefault(); event.stopImmediatePropagation();
    paragraph.classList.add("learning-revealed"); return true;
  }
  if(hide||!paragraph.classList.contains("learning-revealed")){
    event.preventDefault();event.stopImmediatePropagation();
    paragraph.classList.toggle("learning-revealed",!hide);
    return true;
  }
  return false;
}

export async function createBookmark(storage,{book,chapter,chunk,timeMs,extra=null}) {
  if(!book||!chapter)throw new Error("Сначала откройте книгу.");
  const now=Date.now();
  const record={key:"bm:"+now+":"+(globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2)),
    book_id:book.book_id,chapter_id:chapter.chapter_id,chapter_index:chapter.chapter_index,
    chunk_id:chunk?.id||"",current_time_ms:Math.max(0,Math.round(timeMs)),text_snippet:chunk?.text||"",ru_snippet:chunk?.ru||"",note:"",created_at:now};
  if(extra)Object.assign(record,extra);
  await storage.put("bookmarks",record);return record;
}
export async function listBookmarks(storage,bookId){return(await storage.all("bookmarks")).filter(item=>item.book_id===bookId).sort((a,b)=>a.current_time_ms-b.current_time_ms);}

export class BookSearch {
  constructor({loadJSON=fetchJSON,resolve=resolvePath,batchSize=4}={}){this.loadJSON=loadJSON;this.resolve=resolve;this.batchSize=batchSize;this.bookId=null;this.index=new Map();this.generation=0;}
  reset(bookId=null){this.generation++;this.bookId=bookId;this.index.clear();}
  cancel(){this.generation++;}
  async search(query,book,meta,onProgress=()=>{}){
    query=String(query||"").normalize("NFKC").trim().toLocaleLowerCase();
    if([...query].length<2)throw new Error("Введите минимум 2 символа.");
    if(this.bookId!==book.book_id)this.reset(book.book_id);
    const generation=++this.generation,errors=[];
    for(let offset=0;offset<meta.chapters.length;offset+=this.batchSize){
      if(generation!==this.generation)return{cancelled:true,results:[],errors};
      await Promise.all(meta.chapters.slice(offset,offset+this.batchSize).map(async descriptor=>{
        if(this.index.has(descriptor.chapter_index))return;
        try{
          const chapter=await this.loadJSON(this.resolve(descriptor.file,book.meta_url));
          if(generation!==this.generation)return;
          const entries=(chapter.chunks||[]).filter(chunk=>chunk.text||chunk.ru||chunk.speaker).map(chunk=>({
            bookId:book.book_id,chapterIndex:descriptor.chapter_index,chapterId:descriptor.chapter_id,title:descriptor.m4b_title,
            chunkId:chunk.id,timeMs:chunk.start_ms,text:chunk.text||"",ru:chunk.ru||"",speaker:chunk.speaker||"",
            en:(chunk.text||"").normalize("NFKC").toLocaleLowerCase(),
            russian:(chunk.ru||"").normalize("NFKC").toLocaleLowerCase(),
            voice:(chunk.speaker||"").replaceAll("_"," ").toLocaleLowerCase()
          }));
          this.index.set(descriptor.chapter_index,entries);
        }catch(error){if(generation===this.generation)errors.push({chapter:descriptor.chapter_index,message:error.message});}
      }));
      if(generation!==this.generation)return{cancelled:true,results:[],errors};
      onProgress({completed:this.index.size,total:meta.chapters.length});
    }
    const results=[];
    for(const entries of this.index.values())for(const item of entries){
      const score=item.en.includes(query)?0:item.russian.includes(query)?1:item.voice.includes(query)?2:-1;
      if(score>=0)results.push({...item,score});
    }
    results.sort((a,b)=>a.score-b.score||a.chapterIndex-b.chapterIndex||a.timeMs-b.timeMs);
    return{cancelled:false,results,errors,query};
  }
}

export async function jumpToLearningMoment(app,{bookId,timeMs,chapterIndex=0,play=true}){
  const book=app.library.find(bookId);if(!book)throw new Error("Книга недоступна: импортируйте её ZIP в Библиотеке.");
  app.audio.cancelShadowing?.("jump");app.audio.setChunkLoop?.({enabled:false});
  app.closeSheets();
  const original=app.storage.getProgress;let used=false;
  const wrapper=function(id){if(id===bookId&&!used){used=true;return Promise.resolve({key:id,book_id:id,chapter_index:chapterIndex,current_time_ms:timeMs,updated_at:Date.now()});}return original.call(this,id);};
  app.storage.getProgress=wrapper;
  try{await app.openBook(bookId);}finally{if(app.storage.getProgress===wrapper)app.storage.getProgress=original;}
  if(app.reader.book?.book_id!==bookId)return;
  if(app.audio.loaded)app.audio.seekMs(timeMs);
  app.navigate("reader");app.reader.sync(timeMs);app.reader.returnToCurrent();
  if(play&&app.audio.loaded)await app.audio.play();
}

function addMarkedText(parent,text,query){
  const source=String(text);const lower=source.toLocaleLowerCase();const needle=String(query).toLocaleLowerCase();
  let offset=0,index=needle?lower.indexOf(needle):-1;
  while(index>=0){parent.append(document.createTextNode(source.slice(offset,index)),el("mark",source.slice(index,index+needle.length)));offset=index+needle.length;index=lower.indexOf(needle,offset);}
  parent.append(document.createTextNode(source.slice(offset)));
}

export async function installLearning(app){
  if(app.learning)return app.learning;
  if(typeof app.audio.setChunkLoop!=="function"||typeof app.audio.setShadowingPause!=="function"||typeof app.dictionary?.cancelSpeech!=="function"){
    app.notify("Для учебного режима v1.1 обновите приложение через баннер в Библиотеке.");return null;
  }
  notifyError=error=>app.notify(error.message||String(error));
  const store=new LearningStore(app.storage);await store.ready;
  document.body.classList.add("learning-enabled");
  const state={cards:[],bookId:null,chapterId:null,render:0,forms:new Map(),context:null,metric:null,occurrences:null,units:[],expanded:false,ritualDone:new Set(),lastParagraph:null,lastChunk:-1};
  const search=new BookSearch();
  const container=document.getElementById("reader-content");
  const api={
    ready:store.ready,get options(){return structuredClone(store.options);},
    setOptions:patch=>store.update(patch),recordBackup:(count,time)=>store.recordBackup(count,time),
    async refresh(){await refreshCards();await renderChapter();},
    async bookmark(opts){
      const book=app.reader.book;if(!book)throw new Error("Сначала откройте книгу.");
      const timeMs=app.audio.loaded?app.audio.timeMs:app.reader.lastTime;
      const index=app.reader.chapterAt(timeMs),descriptor=app.reader.meta.chapters[index];
      const chapter=app.reader.chapter?.chapter_index===index?app.reader.chapter:await app.reader.loadChapter(index);
      let chunk=null;for(const item of chapter.chunks)if(item.type!=="chapter_header"&&item.start_ms<=timeMs)chunk=item;
      const extra=opts?.inbox?{inbox:true,inboxStatus:"pending",source:"listen",chunk_start_ms:Number.isFinite(chunk?.start_ms)?chunk.start_ms:undefined,chunk_end_ms:Number.isFinite(chunk?.end_ms)?chunk.end_ms:undefined}:null;
      const record=await createBookmark(app.storage,{book,chapter:descriptor,chunk,timeMs,extra});
      if(extra)document.dispatchEvent(new CustomEvent("ear:walkqueuechange"));
      if(!opts?.silent)app.notify("Момент сохранён в закладки");return record;
    },
    listBookmarks:()=>listBookmarks(app.storage,app.reader.book?.book_id),
    async removeBookmark(key){await app.storage.remove("bookmarks",key);document.dispatchEvent(new CustomEvent("ear:walkqueuechange"));},
    async clearDoneWalks(){const done=(await app.storage.all("bookmarks")).filter(b=>b.inbox===true&&b.inboxStatus==="done");for(const b of done)await app.storage.remove("bookmarks",b.key);if(done.length)document.dispatchEvent(new CustomEvent("ear:walkqueuechange"));return done.length;},
    async walkQueue(){return(await app.storage.all("bookmarks")).filter(b=>b.inbox===true&&b.inboxStatus==="pending").sort((a,b)=>(b.created_at||0)-(a.created_at||0));},
    async walkQueueCount(){return(await api.walkQueue()).length;},
    async markWalkDone(key){const r=await app.storage.get("bookmarks",key);if(!r)return;await app.storage.put("bookmarks",{...r,inboxStatus:"done"});document.dispatchEvent(new CustomEvent("ear:walkqueuechange"));document.dispatchEvent(new CustomEvent("ear:walkdone",{detail:{key,bookId:r.book_id||""}}));},
    openWalkQueue(){bmFilter="walk";selectTocTab("bookmarks");app.openSheet("bottom-sheet-toc");},
    async searchBook(query,onProgress){if(!app.reader.book)throw new Error("Откройте книгу.");return search.search(query,app.reader.book,app.reader.meta,onProgress);},
    cancelSearch:()=>search.cancel(),getUnderstanding:()=>state.metric,
    openSearch:()=>openTocTab("search"),openBookmarks:()=>{bmFilter="all";openTocTab("bookmarks");}
  };
  app.learning=api;
  async function refreshCards(){state.cards=await app.storage.all("srs_cards");renderSummary();}
  async function contextData(bookId){
    if(!app.dictionary)return[null,new Map()];
    return Promise.all([app.dictionary.preloadBookContext(bookId).catch(error=>{app.notify("Контекстный словарь: "+error.message);return null;}),app.dictionary.preloadGeneralForms().catch(()=>new Map())]);
  }

  const header=document.getElementById("topbar-actions")||document.querySelector(".topbar");
  const iconButton=(name,label,callback,className)=>{const b=button("",callback,className);setIcon(b,name,{label,size:22});return b;};
  const blurButton=iconButton("blur","Размыть или показать текст — аудирование",()=>store.update({blurTextMode:!store.options.blurTextMode}),"learning-header-button tb-button tb-reader");
  const searchButton=iconButton("search","Поиск по книге",()=>openTocTab("search"),"learning-header-button tb-button tb-reader");
  const loopButton=iconButton("loop","Фраза по кругу — A-B",()=>{
    const enabled=app.audio.setChunkLoop({enabled:!app.audio.chunkLoop.enabled,rate:store.options.loopRate});
    if(!enabled&&!app.audio.chunk)app.notify("Дождитесь активной фразы.");
  },"learning-header-button tb-button tb-reader");
  const firstHeaderControl=header.firstElementChild;
  for(const control of [blurButton,loopButton,searchButton])header.insertBefore(control,firstHeaderControl);
  const chips=document.getElementById("player-chips")||document.querySelector("#player .player-controls");
  const bookmarkButton=iconButton("bookmark","Отметить момент",()=>api.bookmark(),"learning-control chip-button");
  chips.insertBefore(bookmarkButton,document.getElementById("player-more")||null);
  const moreBody=document.getElementById("learning-more-body");
  const shadowIndicator=button("",()=>app.audio.skipShadowingPause(),"learning-shadow-indicator");shadowIndicator.hidden=true;
  document.getElementById("player").append(shadowIndicator);
  const nightBookmark=button("Отметить момент",()=>api.bookmark(),"learning-night-bookmark");
  document.querySelector("#night-peek .night-controls").before(nightBookmark);
  app.audio.addEventListener("chunkloopchange",()=>loopButton.setAttribute("aria-pressed",String(app.audio.chunkLoop.enabled)));
  loopButton.setAttribute("aria-pressed","false");
  app.audio.addEventListener("shadowingchange",event=>{
    shadowIndicator.hidden=!event.detail.active;
    if(event.detail.active)shadowIndicator.textContent=`Пауза для повтора: ${(event.detail.remainingMs/1000).toFixed(1)} с (тап — пропустить)`;
  });

  const settings=el("section",undefined,"learning-settings");settings.append(el("h3","Учебный режим v1.1"));
  for(const[key,title]of[["highlightSrsWords","Подсвечивать слова из SRS"],["blurTextMode","Размыть текст (аудирование)"],["blurAutoHide","Снова скрывать текст при переходе к следующему абзацу"]]){
    const label=el("label",undefined,"check"),input=el("input");input.type="checkbox";input.dataset.learningSetting=key;
    input.addEventListener("change",()=>store.update({[key]:input.checked}).catch(reportError));label.append(input,document.createTextNode(title));settings.append(label);
  }
  const shadowSelect=el("select");
  for(const[value,title]of[["off","Выключены"],["auto","Авто — 1.5–4.5 с"],["2","2 секунды"],["3","3 секунды"],["4","4 секунды"]]){const option=el("option",title);option.value=value;shadowSelect.append(option);}
  shadowSelect.addEventListener("change",()=>store.update({shadowingPause:shadowSelect.value}).catch(reportError));
  const shadowLabel=el("label");shadowLabel.append(document.createTextNode("Повтор после фразы (пауза)"),shadowSelect);settings.append(shadowLabel);
  const rateSelect=el("select");for(const[value,title]of[["0.8","0.80×"],["1","1.00×"]]){const option=el("option",title);option.value=value;rateSelect.append(option);}
  rateSelect.addEventListener("change",()=>store.update({loopRate:Number(rateSelect.value)}).catch(reportError));
  const rateLabel=el("label");rateLabel.append(document.createTextNode("Скорость петли A-B"),rateSelect);settings.append(rateLabel);
  settings.append(el("p","Петля приоритетнее режима «Повтор после фразы». Для сна оставляйте его выключенным.","muted small"));
  (document.querySelector("#settings-group-study .settings-body")||document.querySelector("#bottom-sheet-settings .settings-grid")).append(settings);
  if(moreBody){
    const moreShadow=el("select");for(const[value,title]of[["off","Выкл"],["auto","Авто"],["2","2 с"],["3","3 с"],["4","4 с"]]){const option=el("option",title);option.value=value;moreShadow.append(option);}
    moreShadow.setAttribute("aria-label","Повтор после фразы (пауза)");
    moreShadow.addEventListener("change",()=>store.update({shadowingPause:moreShadow.value}).catch(reportError));
    const vocabButton=button("Словарь главы",()=>{
      const details=container.querySelector(".learning-chapter-vocab");
      if(!details){app.notify("Словарь главы появится после загрузки текста.");return;}
      app.closeSheets();details.open=true;app.reader.follow=false;app.reader.returnButton.hidden=false;
      app.reader.setChromeHidden?.(false);details.scrollIntoView({block:"start",behavior:"smooth"});
    });
    vocabButton.prepend(icon("list",{size:18}));
    const bookmarksButton=button("Закладки",()=>openTocTab("bookmarks"));bookmarksButton.prepend(icon("bookmark",{size:18}));
    moreBody.querySelectorAll(".phrase-training").forEach(n=>n.remove());
    const train=el("section",undefined,"phrase-training");train.setAttribute("aria-label","Тренировка фразы");
    train.append(el("h3","Тренировка фразы"));
    const loopRow=button("🔁 Петля текущей фразы (зациклить)",()=>loopButton.click(),"phrase-training-btn");loopRow.setAttribute("aria-pressed",String(app.audio.chunkLoop.enabled));
    app.audio.addEventListener("chunkloopchange",()=>loopRow.setAttribute("aria-pressed",String(app.audio.chunkLoop.enabled)));
    const shadowRow=el("label",undefined,"phrase-training-row");shadowRow.append(document.createTextNode("Повтор после фразы (пауза)"),moreShadow);
    const blurRow=el("label",undefined,"check phrase-training-row"),blurInput=el("input");blurInput.type="checkbox";
    blurInput.addEventListener("change",()=>store.update({blurTextMode:blurInput.checked}).catch(reportError));
    blurRow.append(blurInput,document.createTextNode("Размытый текст (тренировка слуха)"));api.moreBlurInput=blurInput;blurInput.checked=Boolean(store.options.blurTextMode);
    const speed=el("div",undefined,"phrase-training-speed");speed.append(el("span","Скорость воспроизведения"));
    const chipBtns=[];
    for(const r of[0.8,0.9,1,1.15]){const b=button(r.toFixed(r===1?1:r===1.15?2:1)+"×",()=>app.updateSettings({rate:r}),"phrase-chip");b.dataset.rate=String(r);chipBtns.push(b);speed.append(b);}
    const paintChips=()=>{const cur=Number(document.getElementById("setting-rate")?.value);for(const b of chipBtns)b.setAttribute("aria-pressed",String(Math.abs(Number(b.dataset.rate)-cur)<0.01));};
    document.addEventListener("ear:settingschange",paintChips);paintChips();
    train.append(loopRow,shadowRow,blurRow,speed,el("p","Петля повторяет фразу без конца; «Повтор после фразы» делает одну паузу, чтобы вы проговорили её вслух.","muted small"));
    moreBody.append(train,vocabButton,bookmarksButton);
    api.moreShadowSelect=moreShadow;
  }

  const toc=document.getElementById("bottom-sheet-toc"),tocList=document.getElementById("toc-list");
  const tocNav=el("nav",undefined,"learning-tabs"),panels={chapters:tocList,bookmarks:el("div"),search:el("div")},tocButtons=new Map();
  let tocTab="chapters";
  for(const[key,title]of[["chapters","Главы"],["bookmarks","Закладки"],["search","Поиск"]]){const btn=button(title,()=>selectTocTab(key));tocButtons.set(key,btn);tocNav.append(btn);}
  toc.querySelector(".sheet-heading").after(tocNav);toc.append(panels.bookmarks,panels.search);
  function selectTocTab(tab){tocTab=tab;for(const[key,panel]of Object.entries(panels))panel.hidden=key!==tab;for(const[key,btn]of tocButtons)btn.setAttribute("aria-pressed",String(key===tab));
    if(tab==="bookmarks")renderBookmarks().catch(reportError);if(tab!=="search")search.cancel();}
  function openTocTab(tab){if(!app.reader.book&&!(tab==="bookmarks"&&bmFilter==="walk")){app.notify("Сначала откройте книгу.");return;}selectTocTab(tab);app.openSheet("bottom-sheet-toc");}
  let bmFilter="all",walkPlayer=null,walkSaveTarget=null;
  document.addEventListener("ear:srschange",e=>{if(e.detail?.action==="save"&&walkSaveTarget){walkSaveTarget.hidden=false;walkSaveTarget=null;}});
  const isPending=b=>b.inbox===true&&b.inboxStatus==="pending";
  async function getWalkPlayer(){if(!walkPlayer){const {ExcerptPlayer}=await import("./srs.js");walkPlayer=new ExcerptPlayer(app);}return walkPlayer;}
  async function walkListen(item){
    const p=await getWalkPlayer(),start=Number.isFinite(item.chunk_start_ms)?item.chunk_start_ms:Math.max(0,(item.current_time_ms||0)-300),end=Number.isFinite(item.chunk_end_ms)&&item.chunk_end_ms>start?item.chunk_end_ms:start+9000;
    await p.play({book_id:item.book_id,audio_start_ms:start,audio_end_ms:end});
  }
  async function walkAI(item){
    if(!app.aiTutor?.openPhrase){app.notify("ИИ-репетитор ещё загружается.");return;}
    walkPlayer?.stop();
    const book=app.library.find(item.book_id);
    if(!book){app.notify("Книга недоступна: импортируйте её ZIP в Библиотеке.");return;}
    try{
      const metaUrl=book.meta_url,meta=await fetchJSON(metaUrl),idx=item.chapter_index||0;
      const desc=(meta.chapters||[]).find(c=>c.chapter_index===idx)||(meta.chapters||[]).find(c=>item.chapter_id&&c.chapter_id===item.chapter_id);
      if(!desc)throw new Error("Глава не найдена в книге.");
      const raw=await fetchJSON(resolvePath(desc.file,metaUrl)),chapter={...raw,chapter_id:raw.chapter_id||desc.chapter_id,chapter_index:desc.chapter_index};
      const norm=x=>String(x||"").replace(/\s+/g," ").trim().toLocaleLowerCase();
      let chunk=(chapter.chunks||[]).find(c=>c.id===item.chunk_id);
      if(!chunk&&item.text_snippet){const snip=norm(item.text_snippet).slice(0,80);chunk=(chapter.chunks||[]).find(c=>norm(c.text).includes(snip));}
      if(!chunk)throw new Error("Фраза не найдена в главе.");
      app.closeSheets();
      await app.aiTutor.openPhrase({bookId:item.book_id,chapter,chapterId:chapter.chapter_id,chapterIndex:desc.chapter_index,chunk,chunkId:chunk.id,text:chunk.text,readOnly:true});
    }catch(error){app.notify(error?.message||"Не удалось открыть разбор фразы.");}
  }
  async function walkAdd(item){
    if(!app.srs?.openAddWithContext){app.notify("Тренажёр SRS ещё загружается.");return;}
    walkPlayer?.stop();app.closeSheets();
    await app.srs.openAddWithContext({bookId:item.book_id,chapterId:item.chapter_id,chunk:{id:item.chunk_id,text:item.text_snippet||"",ru:item.ru_snippet||"",start_ms:Number.isFinite(item.chunk_start_ms)?item.chunk_start_ms:Math.max(0,(item.current_time_ms||0)-300),end_ms:Number.isFinite(item.chunk_end_ms)?item.chunk_end_ms:(item.current_time_ms||0)+9000,words:[]},wordIndex:-1,wordText:"",cleanWord:""});
  }
  async function renderBookmarks(){
    const bookId=app.reader.book?.book_id,all=await app.storage.all("bookmarks");if(app.reader.book?.book_id!==bookId)return;
    const pending=all.filter(isPending).sort((a,b)=>(b.created_at||0)-(a.created_at||0));
    const items=bmFilter==="walk"?pending:all.filter(item=>item.book_id===bookId).sort((a,b)=>a.current_time_ms-b.current_time_ms);
    const fragment=document.createDocumentFragment();
    const bar=el("div",undefined,"walk-filter");bar.setAttribute("role","group");bar.setAttribute("aria-label","Фильтр закладок");
    for(const[key,label]of[["all","Все закладки"],["walk",`С прогулки (${pending.length})`]]){const b=button(label,()=>{bmFilter=key;renderBookmarks().catch(reportError);},"walk-filter-btn");b.setAttribute("aria-pressed",String(bmFilter===key));bar.append(b);}
    fragment.append(bar);
    const doneWalks=all.filter(b=>b.inbox===true&&b.inboxStatus==="done");
    if(doneWalks.length)fragment.append(button(`Очистить разобранные (${doneWalks.length})`,async()=>{if(window.confirm(`Удалить разобранные закладки с прогулки (${doneWalks.length})? Ожидающие и обычные закладки останутся.`)){await api.clearDoneWalks();await renderBookmarks();}},"walk-clear-done"));
    if(!items.length)fragment.append(el("p",bmFilter==="walk"?"Очередь пуста: фразы, отложенные в режиме «Слушать», появятся здесь.":"Пока нет закладок. Кнопка 🔖 сохраняет момент без остановки аудио.","muted"));
    for(const item of items){
      const card=el("article",undefined,"learning-bookmark"+(bmFilter==="walk"?" walk-item":""));
      const meta=el("small",`Глава ${(item.chapter_index||0)+1} · ${timeText(item.current_time_ms)} · ${new Date(item.created_at).toLocaleString("ru-RU")}${item.inbox&&item.inboxStatus==="done"?" · разобрано":""}`);
      const translation=el("p",item.ru_snippet||"Перевод отсутствует.","learning-translation");translation.hidden=true;
      if(bmFilter==="walk"){
        const quote=button(item.text_snippet||"Момент без текста",()=>{translation.hidden=!translation.hidden;},"walk-quote");quote.setAttribute("aria-expanded","false");
        quote.addEventListener("click",()=>quote.setAttribute("aria-expanded",String(!translation.hidden)));
        const row=el("div",undefined,"walk-actions"),menu=el("div",undefined,"walk-more"),saved=el("span","✓ Сохранено","walk-saved");menu.hidden=true;saved.hidden=true;
        const more=button("Разобрать ▾",()=>{menu.hidden=!menu.hidden;more.textContent=menu.hidden?"Разобрать ▾":"Разобрать ▴";more.setAttribute("aria-expanded",String(!menu.hidden));},"walk-act walk-act-more");more.setAttribute("aria-expanded","false");
        const addBtn=button("+ В словарь",async()=>{walkSaveTarget=saved;await walkAdd(item);},"walk-act");
        menu.append(button("✦ С ИИ",()=>walkAI(item),"walk-act"),addBtn,button("↗ В книгу",()=>jumpToLearningMoment(app,{bookId:item.book_id,timeMs:item.current_time_ms,chapterIndex:item.chapter_index||0}),"walk-act"));
        row.append(button("🎧 Послушать",()=>walkListen(item),"walk-act"),button("✓ Готово",async()=>{await api.markWalkDone(item.key);await renderBookmarks();},"walk-act walk-act-done"),more);
        card.append(quote,meta,translation,row,menu,saved);
      }else{
        card.append(el("p",item.text_snippet||"Момент без текста"),meta);
        card.append(button("Перейти и послушать",()=>jumpToLearningMoment(app,{bookId:item.book_id,timeMs:item.current_time_ms,chapterIndex:item.chapter_index})),
          button("Показать перевод",()=>{translation.hidden=!translation.hidden;}),button("Удалить",async()=>{if(window.confirm("Удалить закладку?")){await api.removeBookmark(item.key);await renderBookmarks();}}),translation);
      }
      fragment.append(card);
    }
    panels.bookmarks.replaceChildren(fragment);
  }
  document.addEventListener("ear:walkqueuechange",()=>{if(toc.open&&tocTab==="bookmarks")renderBookmarks().catch(()=>{});});
  const searchInput=el("input");searchInput.type="search";searchInput.placeholder="Слово, перевод или имя спикера";searchInput.setAttribute("aria-label","Поиск по тексту книги");
  const searchStatus=el("p","Минимум 2 символа. Поиск по EN, RU и спикерам.","muted small"),searchResults=el("div");
  const searchCancel=button("Отмена",()=>{search.cancel();searchStatus.textContent="Сканирование отменено. Уже прочитанная часть индекса сохранена.";});
  let searchResultsData=[],searchQuery="",visible=50,searchRequest=0;
  const runSearch=async()=>{
    const request=++searchRequest;searchQuery=searchInput.value.trim();visible=50;
    const result=await api.searchBook(searchQuery,progress=>{if(request===searchRequest)searchStatus.textContent=`Просмотрено глав: ${progress.completed} / ${progress.total}`;});
    if(result.cancelled||request!==searchRequest||!toc.open||tocTab!=="search")return;
    searchResultsData=result.results;searchStatus.textContent=`Найдено: ${result.results.length}.`+(result.errors.length?` Не удалось прочитать глав: ${result.errors.length}. Повторите поиск для докачки.`:"");renderSearchResults();
  };
  const searchGo=button("Найти",runSearch);searchInput.addEventListener("keydown",event=>{if(event.key==="Enter")runSearch().catch(reportError);});
  function renderSearchResults(){
    const fragment=document.createDocumentFragment();
    for(const item of searchResultsData.slice(0,visible)){
      const card=el("article",undefined,"learning-search-result"),title=button(item.title,()=>jumpToLearningMoment(app,{bookId:item.bookId,timeMs:item.timeMs,chapterIndex:item.chapterIndex}));
      const voice=el("small");addMarkedText(voice,item.speaker.replaceAll("_"," "),searchQuery);
      const source=item.score===1?item.ru:item.text;const at=source.toLocaleLowerCase().indexOf(searchQuery.toLocaleLowerCase());const start=Math.max(0,at-70);
      const snippet=el("p");addMarkedText(snippet,(start?"…":"")+source.slice(start,start+220)+(source.length>start+220?"…":""),searchQuery);
      card.append(title,voice,snippet,button("К фразе",()=>jumpToLearningMoment(app,{bookId:item.bookId,timeMs:item.timeMs,chapterIndex:item.chapterIndex})));fragment.append(card);
    }
    if(searchResultsData.length>visible)fragment.append(button("Показать ещё 50",()=>{visible+=50;renderSearchResults();}));searchResults.replaceChildren(fragment);
  }
  panels.search.append(searchInput,searchGo,searchCancel,searchStatus,searchResults);selectTocTab("chapters");
  toc.addEventListener("close",()=>{search.cancel();searchRequest++;});

  const summary=el("section",undefined,"learning-srs-summary"),summaryMetric=el("p","Откройте главу для оценки словаря.","learning-metric"),summaryTaps=el("p","","muted small");
  const reminder=el("aside",undefined,"learning-backup-reminder"),reminderText=el("p");
  reminder.append(reminderText,button("Скачать бэкап",async()=>{if(!app.srs)throw new Error("SRS ещё загружается.");const data=await app.srs.exportFullBackup();downloadText(JSON.stringify(data,null,2),`ear_full_backup_${dateKey()}.json`,"application/json;charset=utf-8");}),button("Позже",()=>store.update({backupSnoozeUntil:Date.now()+7*DAY})));
  summary.append(summaryMetric,el("small","Оценка словарного покрытия, не тест понимания содержания.","muted"),summaryTaps,reminder);document.querySelector("#view-srs h1").after(summary);
  function metricText(metric){return metric?.percent==null?"Недостаточно слов для оценки главы.":`Словарь главы · Открыто: ${metric.opened??0} · В изучении: ${metric.studying} · Освоено: ${metric.archived}`;}
  function renderSummary(){
    summaryMetric.textContent=state.metric?metricText(state.metric):"Откройте главу для оценки словаря.";
    summaryMetric.title="Приближённое словарное покрытие, а не проверка фактического понимания смысла. Имена исключаются эвристически.";
    const records=Object.values(store.options.chapterJournal[state.bookId]||{}).sort((a,b)=>a.updated_at-b.updated_at),last=records.slice(-5);
    summaryTaps.textContent=records.length?`Обращений к словарю: в среднем ${(records.reduce((n,r)=>n+r.count,0)/records.length).toFixed(1)} на отмеченную главу · последние 5: ${last.map(r=>r.count).join(" / ")}`:"Журнал обращений к словарю пока пуст.";
    const status=backupReminder(store.options,state.cards.length);reminder.hidden=!status.show;
    reminderText.textContent=`Сохраните бэкап словаря (.json) — добавлено ${status.added} слов`;
  }

  async function saveUnit(unit,chapter){
    const bookId=chapter.book_id||state.bookId;
    const key=app.dictionary.getCardKey(unit.key);if(await app.dictionary.hasCard(key)){app.notify("Уже в словаре. Изменить карточку можно во вкладке «Слова».");return;}
    const chunk=chapter.chunks[unit.ci];const entry=unit.entry||{};
    await app.dictionary.saveCard({lemma:unit.key,surface:unit.surface||unit.key,ipa:entry.i||"",pos:entry.s?.[0]?.[0]||"",translation:entry.s?.[0]?.[1]||"",note:entry.n||"",
      book_id:bookId,chapter_id:chapter.chapter_id,chunk_id:chunk?.id||"",context:chunk?.text||"",context_ru:chunk?.ru||"",audio_start_ms:chunk?.start_ms||0,audio_end_ms:chunk?.end_ms||0,tags:unit.kind==="c2"?["C2 Оригинал"]:["Книга"]});
    app.notify("Добавлено в словарь (повтор через 1 ч)");
  }
  function vocabularyList(units,chapter,all=false){
    const list=el("div",undefined,"learning-vocabulary-list");
    for(const unit of units.slice(0,all?units.length:8)){
      const row=el("article",undefined,"learning-vocab-unit");
      const badges=[unit.kind==="c2"?"C2 Оригинал":unit.kind==="idiom"?"Идиома":unit.kind==="slang"?"Сленг":"Из книги",...(unit.srsCard?["Из вашего словаря"]:[])];
      row.append(el("strong",unit.key),el("small",badges.join(" · ")),el("span",unit.entry?.i||"","learning-ipa"),el("p",unit.entry?.s?.[0]?.[1]||"Перевод не найден в контекстном словаре."));
      const saved=state.cards.some(card=>card.key===app.dictionary.getCardKey(unit.key));
      row.append(button("🔊",async()=>{app.audio.pause();app.srs?.stopAudio?.();await app.dictionary.speak(unit.key);}),button(saved?"★ В словаре":"★ В словарь",()=>saveUnit(unit,chapter)));list.append(row);
    }
    return list;
  }

  let previewRequest=0;
  async function nextChapter(preview=false){
    const request=++previewRequest,origin=app.reader.chapter;
    const book=app.reader.book,index=(app.reader.chapter?.chapter_index??-1)+1,descriptor=app.reader.meta?.chapters[index];if(!descriptor)return;
    if(!preview)return jumpToLearningMoment(app,{bookId:book.book_id,timeMs:descriptor.start_ms,chapterIndex:index});
    const chapter=await app.reader.loadChapter(index);if(app.reader.book?.book_id!==book.book_id)return;
    const [context,forms]=await contextData(book.book_id);
    if(request!==previewRequest||app.reader.chapter!==origin||app.reader.book?.book_id!==book.book_id)return;
    const units=collectChapterVocabulary(chapter,context,state.cards,forms);
    const previous=document.getElementById("bottom-sheet-learning-preview");if(previous){previous.close();previous.remove();}
    const dialog=el("dialog",undefined,"bottom-sheet learning-preview");dialog.id="bottom-sheet-learning-preview";
    const heading=el("div",undefined,"sheet-heading");heading.append(el("h2","Редкие слова: "+descriptor.m4b_title),button("Закрыть",()=>dialog.close()));
    dialog.append(heading,vocabularyList(units,chapter,true));dialog.addEventListener("close",()=>setTimeout(()=>dialog.remove(),0),{once:true});
    dialog.addEventListener("click",event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientY<rect.top||event.clientY>rect.bottom||event.clientX<rect.left||event.clientX>rect.right)dialog.close();}});
    app.closeSheets();document.body.append(dialog);dialog.showModal();
  }

  function ritual(chapter,occurrences){
    const footer=el("section",undefined,"learning-injected learning-ritual");footer.append(el("h3","Закрепление (30 сек)"));
    const now=Date.now();const chapterKeys=new Set(occurrences.matchedCards.keys());
    const selected=state.cards.filter(card=>card.status!=="known"&&!state.ritualDone.has(card.key)&&(chapterKeys.has(card.key)||card.due_at<=now||now-(card.updated_at||0)<=30*DAY))
      .sort((a,b)=>Number(chapterKeys.has(b.key))-Number(chapterKeys.has(a.key))||Number(b.due_at<=now)-Number(a.due_at<=now)||(b.updated_at||0)-(a.updated_at||0)).slice(0,5);
    const slot=el("div");footer.append(slot);
    const renderMini=()=>{
      const current=selected.find(card=>!state.ritualDone.has(card.key));
      if(!current){slot.replaceChildren(el("p","На сейчас достаточно. Можно продолжить чтение.","muted"));return;}
      const answer=el("p",current.translation||"Перевод не задан","learning-translation");answer.hidden=true;
      const grades=el("div",undefined,"learning-mini-grades");grades.hidden=true;
      for(const[rating,title]of[["forgot","Забыл"],["hard","Трудно"],["remember","Помню"],["known","Уже знаю"]]){
        const preview=scheduleCard(current,rating,app.srs?.options.intervalsHours||[1,24,168,336,720,2160]);
        const btn=button(title,async()=>{
          if(!app.srs)throw new Error("SRS ещё загружается.");
          grades.querySelectorAll("button").forEach(b=>b.disabled=true);
          state.ritualDone.add(current.key);
          try{await app.srs.rate(current.key,rating);renderMini();}
          catch(error){state.ritualDone.delete(current.key);grades.querySelectorAll("button").forEach(b=>b.disabled=false);throw error;}
        });
        btn.title=rating==="known"?"В архив":new Date(preview.due_at).toLocaleString("ru-RU");grades.append(btn);
      }
      slot.replaceChildren(el("p",current.lemma,"learning-mini-word"),button("Показать ответ",()=>{app.audio.pause();app.srs?.stopAudio?.();app.dictionary.cancelSpeech?.();answer.hidden=false;grades.hidden=false;},"learning-act learning-act-primary"),answer,grades);
    };renderMini();
    const next=app.reader.meta?.chapters[chapter.chapter_index+1];
    if(next)footer.append(button("Следующая глава →",()=>nextChapter(false),"learning-act learning-act-primary"),button("Редкие слова следующей главы",()=>nextChapter(true),"learning-act"));
    return footer;
  }

  function applyBlur(){
    container.classList.toggle("learning-blur",store.options.blurTextMode);
    blurButton.setAttribute("aria-pressed",String(store.options.blurTextMode));
    for(const paragraph of container.querySelectorAll(":scope > p")){
      if(!paragraph.querySelector(".learning-hide-para")){
        const hide=button("Скрыть",()=>{},"learning-hide-para");hide.setAttribute("aria-label","Снова размыть этот абзац");paragraph.append(hide);
      }
      if(!store.options.blurTextMode)paragraph.classList.remove("learning-revealed");
    }
  }
  const capture=event=>handleBlurClick(event,container,store.options.blurTextMode);
  container.addEventListener("click",capture,true);container.addEventListener("dblclick",capture,true);
  app.audio.addEventListener("tick",()=>{
    const ci=app.reader.getActive().chunkIndex;if(ci===state.lastChunk)return;state.lastChunk=ci;
    const paragraph=app.reader.chunkElements[ci]?.closest("p");
    for(const old of container.querySelectorAll(".learning-current-paragraph"))if(old!==paragraph)old.classList.remove("learning-current-paragraph");
    paragraph?.classList.add("learning-current-paragraph");
    if(paragraph&&paragraph!==state.lastParagraph){
      if(store.options.blurAutoHide)for(const revealed of container.querySelectorAll(":scope > p.learning-revealed"))if(revealed!==paragraph)revealed.classList.remove("learning-revealed");
      state.lastParagraph=paragraph;
    }
  });

  async function renderChapter(){
    const chapter=app.reader.chapter,book=app.reader.book;if(!chapter||!book)return;
    const revision=++state.render;
    const identity=book.book_id+":"+chapter.chapter_id;
    if(identity!==state.bookId+":"+state.chapterId){state.expanded=false;state.ritualDone.clear();state.lastParagraph=null;state.lastChunk=-1;}
    if(state.bookId!==book.book_id)search.reset(book.book_id);
    state.bookId=book.book_id;state.chapterId=chapter.chapter_id;
    const existingDetails=container.querySelector(".learning-chapter-vocab");const open=Boolean(existingDetails?.open);
    const [context,forms]=await contextData(book.book_id);
    if(revision!==state.render||app.reader.chapter!==chapter)return;
    state.context=context;state.forms=forms;
    const occurrences=findSrsOccurrences(chapter,state.cards,forms);state.occurrences=occurrences;
    applySrsHighlight(container,occurrences,store.options.highlightSrsWords);
    const journal=store.options.chapterJournal[book.book_id]?.[chapter.chapter_id];
    state.metric=chapterUnderstanding(chapter,occurrences,journal?.words||[],forms);
    state.units=collectChapterVocabulary(chapter,context,state.cards,forms,occurrences);
    for(const injected of container.querySelectorAll(".learning-injected"))injected.remove();
    const top=el("section",undefined,"learning-injected learning-chapter-top");
    const metric=el("p",metricText(state.metric),"learning-metric");metric.title="Открыто — слова главы, на которые вы нажимали в словаре. Это не оценка понимания содержания.";
    const details=el("details",undefined,"learning-chapter-vocab");details.open=open;details.append(el("summary",`Словарь главы · ${state.units.length}`));
    const list=vocabularyList(state.units,chapter,state.expanded);details.append(list);
    if(state.units.length>8)details.append(button(state.expanded?"Свернуть список":"Показать все",()=>{state.expanded=!state.expanded;renderChapter().catch(reportError);}));
    if(!state.units.length)details.append(el("p","Для этой главы нет выделенных единиц.","muted"));
    top.append(metric,details);
    const title=container.querySelector("h2");if(title)title.after(top);else container.prepend(top);
    container.append(ritual(chapter,occurrences));applyBlur();renderSummary();
  }
  let refreshTimer;
  const queueRefresh=()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>api.refresh().catch(reportError),80);};
  const applyOptions=()=>{
    for(const input of settings.querySelectorAll("[data-learning-setting]"))input.checked=store.options[input.dataset.learningSetting];
    if(api.moreBlurInput)api.moreBlurInput.checked=Boolean(store.options.blurTextMode);shadowSelect.value=String(store.options.shadowingPause);rateSelect.value=String(store.options.loopRate);if(api.moreShadowSelect)api.moreShadowSelect.value=String(store.options.shadowingPause);
    if(app.audio.shadowMode!==store.options.shadowingPause)app.audio.setShadowingPause(store.options.shadowingPause);
    if(app.audio.chunkLoop.enabled&&app.audio.chunkLoop.rate!==store.options.loopRate)app.audio.setChunkLoop({enabled:true,rate:store.options.loopRate});
    if(state.occurrences)applySrsHighlight(container,state.occurrences,store.options.highlightSrsWords);
    applyBlur();renderSummary();
  };
  store.subscribe(()=>{applyOptions();if(app.reader.chapter)renderChapter().catch(reportError);});
  document.addEventListener("ear:chapterchange",()=>{
    app.audio.setLearningChunks(app.reader.chapter?.chunks||[]);
    renderChapter().catch(reportError);
  });
  document.addEventListener("ear:srschange",event=>{
    if(event.detail?.action==="import")store.reload().then(queueRefresh).catch(reportError);
    else queueRefresh();
  });
  document.addEventListener("ear:srsready",queueRefresh);
  document.addEventListener("ear:wordtap",event=>{
    const payload=event.detail;if(!payload?.bookId)return;
    store.logTap({bookId:payload.bookId,chapterId:payload.chapterId,word:payload.cleanWord||payload.wordText,chapterIndex:app.reader.chapter?.chapter_index||0}).catch(reportError);
  });
  document.addEventListener("ear:localbookschange",event=>{
    search.reset();
    if(event.detail.bookId===state.bookId&&event.detail.action==="delete"){state.render++;state.bookId=null;state.chapterId=null;state.metric=null;renderSummary();}
  });
  document.addEventListener("ear:bookchange",event=>{if(state.bookId!==event.detail.book.book_id)search.reset(event.detail.book.book_id);});
  window.addEventListener("pagehide",()=>{search.cancel();app.audio.cancelShadowing("pagehide");walkPlayer?.stop();});
  document.addEventListener("ear:backupdone",()=>renderSummary());
  await refreshCards();applyOptions();
  if(app.reader.chapter){app.audio.setLearningChunks(app.reader.chapter.chunks);await renderChapter();}
  document.dispatchEvent(new CustomEvent("ear:learningready",{detail:api}));
  document.dispatchEvent(new CustomEvent("ear:walkqueuechange"));
  return api;
}

function boot(app){installLearning(app).catch(error=>app.notify("Учебный слой: "+error.message));}
if(globalThis.window?.earApp)boot(window.earApp);
else if(globalThis.document)document.addEventListener("ear:ready",event=>boot(event.detail||window.earApp),{once:true});


