import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { randomBytes, randomInt } from "node:crypto";
import fs from "node:fs";

const app=express(), httpServer=createServer(app);
const io=new Server(httpServer,{cors:{origin:true}});
const PORT=process.env.PORT||3000;
app.use(express.static("public"));
app.get("/health",(_req,res)=>res.json({ok:true,service:"undercover-party-v5"}));

const DECKS=JSON.parse(fs.readFileSync(new URL("./public/decks.json",import.meta.url),"utf8"));
const makeCode=()=>randomBytes(4).toString("hex").slice(0,5).toUpperCase();
const clean=s=>String(s||"").trim().slice(0,16);
const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=randomInt(i+1);[b[i],b[j]]=[b[j],b[i]];}return b;};
const roleName=r=>({civilian:"平民",undercover:"臥底",blank:"白板"}[r]||"未知");
const allCategories=Object.keys(DECKS);
function publicState(room,player){
 const players=[...room.players.values()];
 return {code:room.code,phase:room.phase,round:room.round,settings:{...room.settings},
  deadline:room.deadline,players:players.map(p=>({id:p.id,name:p.name,alive:p.alive,connected:p.connected,isHost:p.id===room.hostId})),
  voteCount:room.votes.size,eligibleVotes:players.filter(p=>p.alive&&p.connected).length,
  me:player?{id:player.id,role:player.role||null,word:player.word??null,hasVoted:room.votes.has(player.id)}:null,
  result:room.result};
}
function broadcast(room){for(const p of room.players.values())if(p.socketId)io.to(p.socketId).emit("room:state",publicState(room,p));}
function notice(s,msg){s.emit("notice",msg);}
function clearTimer(room){if(room.timer)clearTimeout(room.timer);room.timer=null;}
function endDiscussion(room){if(room.phase!=="playing")return;clearTimer(room);room.phase="voting";room.deadline=null;broadcast(room);}
function choosePair(room){
 const available=room.settings.categories.flatMap(c=>(DECKS[c]||[]).map(pair=>({pair,category:c})));
 const custom=room.customPairs.map(pair=>({pair,category:"自訂"}));
 const pool=[...available,...custom];
 return pool[randomInt(pool.length)];
}
function startRound(room){
 clearTimer(room);
 const players=[...room.players.values()];
 const {playerCount,undercoverCount,blankCount}=room.settings;
 if(players.length!==playerCount)return;
 if(undercoverCount<1||blankCount<0||undercoverCount+blankCount>=playerCount)return;
 const roles=[...Array(playerCount-undercoverCount-blankCount).fill("civilian"),
  ...Array(undercoverCount).fill("undercover"),...Array(blankCount).fill("blank")];
 const shuffledRoles=shuffle(roles), selected=choosePair(room), [civilianWord,undercoverWord]=selected.pair;
 players.forEach((p,i)=>{p.role=shuffledRoles[i];p.alive=true;p.word=p.role==="undercover"?undercoverWord:p.role==="blank"?"":civilianWord;});
 room.round++;room.phase="playing";room.votes.clear();room.result=null;
 room.deadline=room.settings.timerSeconds?Date.now()+room.settings.timerSeconds*1000:null;
 broadcast(room);
 if(room.deadline)room.timer=setTimeout(()=>endDiscussion(room),room.settings.timerSeconds*1000);
}
function finishVote(room){
 const counts={};for(const target of room.votes.values())counts[target]=(counts[target]||0)+1;
 const max=Math.max(0,...Object.values(counts)),leaders=Object.keys(counts).filter(id=>counts[id]===max);
 if(leaders.length!==1){room.result={tie:true,counts};room.phase="result";broadcast(room);return;}
 const eliminated=room.players.get(leaders[0]);if(eliminated)eliminated.alive=false;
 const alive=[...room.players.values()].filter(p=>p.alive);
 const undercoverAlive=alive.filter(p=>p.role==="undercover").length;
 const civilianAlive=alive.filter(p=>p.role==="civilian").length;
 let winner=null,special=null;
 if(eliminated?.role==="blank"){winner="blank";special="白板被投出，白板獲勝！";}
 else if(undercoverAlive===0){winner="civilian";}
 else if(undercoverAlive>=civilianAlive){winner="undercover";}
 room.result={tie:false,counts,eliminated:eliminated?.name||"玩家",eliminatedRole:eliminated?.role,winner,special};
 room.phase=winner?"finished":"result";broadcast(room);
}
io.on("connection",socket=>{
 socket.on("room:create",({name,settings,customPairs,playerId}={})=>{
  const id=String(playerId||randomBytes(16).toString("hex"));
  let code;do{code=makeCode()}while(rooms.has(code));
  const playerCount=Math.max(4,Math.min(8,Number(settings?.playerCount)||6));
  const undercoverCount=Math.max(1,Math.min(playerCount-1,Number(settings?.undercoverCount)||1));
  const blankCount=Math.max(0,Math.min(playerCount-undercoverCount-1,Number(settings?.blankCount)||0));
  const cats=Array.isArray(settings?.categories)?settings.categories.filter(c=>allCategories.includes(c)):[];
  const categories=cats.length?cats:allCategories;
  const pairs=Array.isArray(customPairs)?customPairs.filter(p=>Array.isArray(p)&&p.length===2&&p.every(x=>String(x).trim())).map(p=>p.map(x=>String(x).trim().slice(0,30))).slice(0,500):[];
  const room={code,hostId:id,players:new Map(),phase:"lobby",round:0,
   settings:{playerCount,undercoverCount,blankCount,categories,timerSeconds:Math.max(0,Math.min(180,Number(settings?.timerSeconds)||0))},
   customPairs:pairs,votes:new Map(),result:null,timer:null,deadline:null};
  const player={id,name:clean(name)||"玩家1",socketId:socket.id,connected:true,alive:true};
  room.players.set(id,player);rooms.set(code,room);socket.data={code,playerId:id};socket.join(code);
  socket.emit("session",{code,playerId:id});broadcast(room);
 });
 socket.on("room:join",({code,name,playerId}={})=>{
  code=String(code||"").trim().toUpperCase();const room=rooms.get(code);
  if(!room)return notice(socket,"找不到房間，請確認代碼。");
  const id=String(playerId||randomBytes(16).toString("hex"));let player=room.players.get(id);
  if(player){if(player.socketId&&player.socketId!==socket.id)io.to(player.socketId).emit("notice","你的帳號已在另一個連線使用。");player.socketId=socket.id;player.connected=true;if(name)player.name=clean(name)||player.name;}
  else{
   if(room.phase!=="lobby")return notice(socket,"遊戲已開始，不能中途加入。");
   if(room.players.size>=room.settings.playerCount)return notice(socket,`房間已達設定人數 ${room.settings.playerCount} 人。`);
   player={id,name:clean(name)||`玩家${room.players.size+1}`,socketId:socket.id,connected:true,alive:true};room.players.set(id,player);
  }
  socket.data={code,playerId:id};socket.join(code);socket.emit("session",{code,playerId:id});broadcast(room);
 });
 socket.on("game:start",()=>{
  const room=rooms.get(socket.data.code);if(!room||room.hostId!==socket.data.playerId)return notice(socket,"只有房主可以開始。");
  if(room.players.size!==room.settings.playerCount)return notice(socket,`需要剛好 ${room.settings.playerCount} 位玩家才能開始，目前 ${room.players.size} 位。`);
  startRound(room);
 });
 socket.on("game:endDiscussion",()=>{const room=rooms.get(socket.data.code);if(room&&room.hostId===socket.data.playerId)endDiscussion(room);});
 socket.on("game:vote",({targetId}={})=>{
  const room=rooms.get(socket.data.code);if(!room||room.phase!=="voting")return notice(socket,"現在不是投票階段。");
  const voter=room.players.get(socket.data.playerId),target=room.players.get(targetId);
  if(!voter?.alive||!voter.connected||!target?.alive||target.id===voter.id||room.votes.has(voter.id))return notice(socket,"無法投給這位玩家。");
  room.votes.set(voter.id,target.id);broadcast(room);
  const eligible=[...room.players.values()].filter(p=>p.alive&&p.connected);
  if(eligible.every(p=>room.votes.has(p.id)))finishVote(room);
 });
 socket.on("game:next",()=>{const room=rooms.get(socket.data.code);if(!room||room.hostId!==socket.data.playerId||!["result","finished"].includes(room.phase))return;if(room.phase==="finished")for(const p of room.players.values())p.alive=true;startRound(room);});
 socket.on("disconnect",()=>{const room=rooms.get(socket.data.code);if(!room)return;const p=room.players.get(socket.data.playerId);if(p){p.connected=false;p.socketId=null;}if([...room.players.values()].every(x=>!x.connected)){clearTimer(room);rooms.delete(room.code);}else broadcast(room);});
});
const rooms=new Map();
httpServer.listen(PORT,()=>console.log(`Undercover Party V5 running on ${PORT}`));
