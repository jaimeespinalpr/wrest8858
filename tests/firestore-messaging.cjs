const fs = require('node:fs');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, collection, query, where, updateDoc, deleteDoc } = require('firebase/firestore');
(async () => {
 const env = await initializeTestEnvironment({ projectId:'demo-wpl-rules', firestore:{rules:fs.readFileSync('firestore.rules','utf8')} });
 const users = {c1:{role:'coach'},c2:{role:'coach'},a1:{role:'athlete',linkedCoachUid:'c1'},a2:{role:'athlete'},p1:{role:'parent',status:'verified',linkedCoachUid:'c1'}};
 try {
  await env.withSecurityRulesDisabled(async ctx => {
   const db=ctx.firestore();
   for(const [id,data] of Object.entries(users)) await setDoc(doc(db,'users',id),{...data,email:id+'@example.test'});
   await setDoc(doc(db,'message_threads','team-chat'),{threadKind:'team',participantIds:['c1','a1']});
  });
  const db=id=>env.authenticatedContext(id,{email:id+'@example.test'}).firestore();
  const data=(coach,user)=>({threadKind:'direct',participantIds:[coach,user].sort(),coachUid:coach,userUid:user});
  await assertSucceeds(getDocs(collection(db('c1'),'users')));
  await assertSucceeds(getDocs(query(collection(db('a1'),'users'),where('role','==','coach'))));
  await assertFails(getDocs(collection(db('a1'),'users')));
  await assertFails(getDoc(doc(db('a1'),'users','a2')));
  await assertSucceeds(setDoc(doc(db('a1'),'message_threads','a1__c2'),data('c2','a1')));
  await assertSucceeds(setDoc(doc(db('c1'),'message_threads','a2__c1'),data('c1','a2')));
  await assertSucceeds(setDoc(doc(db('c2'),'message_threads','c2__p1'),data('c2','p1')));
  await assertFails(setDoc(doc(db('a1'),'message_threads','a1__a2'),data('a1','a2')));
  await assertFails(setDoc(doc(db('a1'),'message_threads','a1__p1'),data('a1','p1')));
  await assertFails(getDoc(doc(db('a1'),'message_threads','team-chat')));
  await assertSucceeds(setDoc(doc(db('a1'),'message_threads','a1__c2','messages','m1'),{threadId:'a1__c2',senderUid:'a1',text:'Test'}));
  await assertFails(setDoc(doc(db('a1'),'message_threads','team-chat','messages','m1'),{threadId:'team-chat',senderUid:'a1',text:'Test'}));
  await assertSucceeds(getDoc(doc(db('c2'),'message_threads','a1__c2','messages','m1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'message_threads','a1__c2')));
  await assertFails(getDoc(doc(db('a2'),'message_threads','a1__c2','messages','m1')));
  await assertFails(setDoc(doc(db('a2'),'message_threads','a1__c2','messages','intruder'),{threadId:'a1__c2',senderUid:'a2',text:'No'}));
  await assertFails(setDoc(doc(db('a1'),'message_threads','a1__c2','messages','spoof'),{threadId:'a1__c2',senderUid:'c2',text:'No'}));
  await assertFails(setDoc(doc(db('a1'),'message_threads','a1__c2','messages','oversize'),{threadId:'a1__c2',senderUid:'a1',text:'x'.repeat(1001)}));
  await assertFails(updateDoc(doc(db('a2'),'message_threads','a1__c2'),{participantIds:['a2','c2']}));
  await assertFails(deleteDoc(doc(db('a2'),'message_threads','a1__c2')));
  await assertSucceeds(getDocs(query(collection(db('c2'),'message_threads'),where('participantIds','array-contains','c2'))));
  await assertFails(getDocs(collection(db('c2'),'message_threads')));
  await assertFails(getDocs(query(collection(db('a1'),'message_threads'),where('participantIds','array-contains','a1'))));
  await assertSucceeds(getDoc(doc(db('c1'),'message_threads','team-chat')));
  await assertSucceeds(setDoc(doc(db('c1'),'message_threads','team-chat','messages','coach'),{threadId:'team-chat',senderUid:'c1',text:'Coach test'}));
  await assertFails(getDoc(doc(db('a1'),'message_threads','team-chat','messages','coach')));
  console.log('Messaging role tests passed (27 assertions)');
 } finally {await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
