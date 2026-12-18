import { MongoClient } from 'mongodb';
import { isDeepStrictEqual } from 'node:util';
const readCollections = ['clients','users','opportunities','selectedCandidates','candidateMovements','opportunityIntakes','intakeNotifications','intakeRuntime'];
const writeCollections = ['opportunities','selectedCandidates','candidateMovements','opportunityIntakes','intakeNotifications','intakeRuntime'];
const clean = ({_id,...row}) => row;
// This adapter never replaces an entire collection or deletes unrelated records.
export function createMongoIntakeAdapter({ env=process.env, loadTalent, searchCandidates, clientFactory=url=>new MongoClient(url,{serverSelectionTimeoutMS:10000}) }) {
  let connection;
  async function connect() {
    if (!connection) connection=(async()=>{
      const url=env.MONGODB_URL || env.MONGODB_URI;
      if(!url)throw Error('MongoDB obrigatório para solicitações DTT em produção.');
      const client=await clientFactory(url).connect();
      const db=client.db(env.MONGODB_DB || 'Banco_de_Talentos'); const prefix=env.MONGODB_APP_COLLECTION_PREFIX || '';
      const collection=name=>db.collection(prefix+name);
      for(const name of ['opportunityIntakes','intakeNotifications','intakeRuntime','intakeSearchResults'])await collection(name).createIndex({id:1},{unique:true});
      await collection('intakeLocks').updateOne({_id:'transactions'},{$setOnInsert:{version:0}},{upsert:true});
      return {client,collection};
    })().catch(e=>{connection=null;throw e;});
    return connection;
  }
  async function snapshot(collection,session,{draftId,collections,skipSearchResults=false,searchDraftId,notificationFilter}={}) {
    const state={};
    for(const name of readCollections) {
      const excluded = collections
        ? !collections.includes(name)
        : draftId && ['selectedCandidates','candidateMovements','intakeNotifications','intakeRuntime'].includes(name);
      if(excluded){state[name]=[];continue;}
      let query={};
      if (name==='opportunityIntakes' && draftId) query={id:draftId};
      if (name==='intakeNotifications') query=notificationFilter || (draftId ? {draftId} : {});
      state[name]=(await collection(name).find(query,{session}).toArray()).map(clean);
    }
    if(skipSearchResults){state.curriculums=[];return state;}
    const resultDraft = draftId || searchDraftId;
    const results=searchDraftId==='' ? [] : (await collection('intakeSearchResults').find(resultDraft?{draftId:resultDraft}:{}, {
      session,
      ...(draftId?{}:{projection:{'candidate.cvText':0}})
    }).toArray()).map(clean);
    for(const draft of state.opportunityIntakes) {
      if(draft.search && (searchDraftId===undefined || draft.id===searchDraftId)) {
        draft.search.candidates=results.filter(r=>r.draftId===draft.id).sort((a,b)=>a.position-b.position).map(r=>r.candidate);
      }
    }
    state.curriculums=results.length ? await loadTalent([...new Set(results.map(r=>String(r.candidate.id)))]) : [];
    return state;
  }
  function documents(state,{skipSearchResults=false},copy=false) {
    const output={};
    for(const name of writeCollections) output[name]=copy ? structuredClone(state[name] || []) : (state[name] || []);
    if(skipSearchResults) return output;
    output.intakeSearchResults=[];
    output.opportunityIntakes=output.opportunityIntakes.map(draft=>{
      if(!draft.search) return draft;
      const {candidates,...search}=draft.search;
      for(const [position,candidate] of (candidates || []).entries()) output.intakeSearchResults.push({id:`${draft.id}:${candidate.id}`,draftId:draft.id,position,candidate});
      return {...draft,search};
    });
    return output;
  }
  return {
    searchCandidates,
    async readRuntime(){const {collection}=await connect();const row=await collection('intakeRuntime').findOne({id:'hourly'});return row?clean(row):null;},
    async read(){const {collection}=await connect();return snapshot(collection);},
    async readDraft(id){const {collection}=await connect();return snapshot(collection,undefined,{draftId:id});},
    async readForReceipt(){
      const {collection}=await connect();
      return snapshot(collection,undefined,{collections:['clients','opportunities','opportunityIntakes'],skipSearchResults:true});
    },
    async readPendingReminders(){
      const {collection}=await connect();
      return collection('opportunityIntakes').find({status:'pending'},{projection:{_id:0,id:1,receivedAt:1,status:1}}).toArray();
    },
    async readReminderDraft(id){
      const {collection}=await connect();
      return collection('opportunityIntakes').findOne({id},{projection:{_id:0,id:1,status:1}});
    },
    async readSummary(){const {collection}=await connect();return {opportunityIntakes:(await collection('opportunityIntakes').find({}).toArray()).map(clean)};},
    async transaction(operation,scope={}){
      const {client,collection}=await connect();const session=client.startSession();let result,phase='lock',timings={};
      try {await session.withTransaction(async()=>{
        const started=Date.now();timings={};phase='lock';
        // All DTT writes acquire the same transactional document before reading.
        await collection('intakeLocks').updateOne({_id:'transactions'},{$inc:{version:1}},{session});
        timings.lock=Date.now()-started;
        phase='snapshot';const state=await snapshot(collection,session,scope), before=documents(state,scope,true);
        timings.snapshot=Date.now()-started;
        phase='operation';result=await operation(state);timings.operation=Date.now()-started;const after=documents(state,scope);
        timings.documents=Date.now()-started;
        for(const [name,rows] of Object.entries(after)) {
          const old=new Map(before[name].map(row=>[row.id,row]));
          // Bound network round trips without parallel commands on one session.
          // All batches still belong to the same atomic transaction.
          phase=`write:${name}`;let batch=[];
          for(const row of rows)if(!isDeepStrictEqual(old.get(row.id),row)) {
            batch.push({replaceOne:{filter:{id:row.id},replacement:row,upsert:true}});
            if(batch.length===100){await collection(name).bulkWrite(batch,{ordered:true,session});batch=[];}
          }
          if(batch.length)await collection(name).bulkWrite(batch,{ordered:true,session});
          if(name==='intakeSearchResults'){
            const ids=new Set(rows.map(row=>row.id));const removed=before[name].filter(row=>!ids.has(row.id)).map(row=>row.id);
            if(removed.length)await collection(name).deleteMany({id:{$in:removed}},{session});
          }
        }
        phase='commit';
      },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});return result;
      }catch(error){if(!error.statusCode || error.statusCode>=500)error.message=`DTT Mongo [${phase}; ms=${JSON.stringify(timings)}]: ${error.message}`;throw error;}
      finally{await session.endSession();}
    }
  };
}
