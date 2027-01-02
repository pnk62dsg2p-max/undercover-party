const socket=io();
const $=id=>document.getElementById(id);
const playerId=(()=>{let id=sessionStorage.getItem("undercover-player");if(!id){id=crypto.randomUUID();sessionStorage.setItem("undercover-player",id)}return id})();
let room=null,clockTimer=null;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const roleName=r=>({civilian:"平民",undercover:"臥底",blank:"白板"}[r]||"未知");
const allCats=Object.keys(window.UNDERCOVER_DECKS||{});
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600)}
function pairs(){return $("deck").value.split(/\n/).map(x=>x.split(/[，,]/).map(y=>y.trim())).filter(x=>x.length===2&&x[0]&&x[1])}
function selectedCats(){return [...document.querySelectorAll("#categories input:checked")].map(x=>x.value)}
function refreshCounts(){
 const n=Number($("playerCount").value),u=Number($("undercoverCount").value),b=Number($("blankCount").value);
 const maxU=Math.max(1,n-1);[...$("undercoverCount").options].forEach(o=>o.disabled=Number(o.value)>maxU);
 [...$("blankCount").options].forEach(o=>o.disabled=Number(o.value)>n-u-1);
 if(u+b>=n){$("blankCount").value=String(Math.max(0,n-u-1))}
 const civilians=n-Number($("undercoverCount").value)-Number($("blankCount").value);
 $("roleSummary").textContent=`配置結果：${civilians} 位平民、${$("undercoverCount").value} 位臥底、${$("blankCount").value} 位白板（共 ${n} 人）`;
 const count=selectedCats().reduce((sum,c)=>sum+(window.UNDERCOVER_DECKS[c]?.length||0),0);
 $("deckCount").textContent=`已選分類：${selectedCats().length} 類 · 內建題目 ${count} 組，另可加入自訂題目`;
}
$("categories").innerHTML=allCats.map((c,i)=>`<label class="checkcat"><input type="checkbox" value="${esc(c)}" ${i===0||c==="綜合"?"checked":""}><span>${esc(c)} <small>${window.UNDERCOVER_DECKS[c].length} 組</small></span></label>`).join("");
$("playerCount").onchange=refreshCounts;$("undercoverCount").onchange=refreshCounts;$("blankCount").onchange=refreshCounts;
$("categories").onchange=refreshCounts;refreshCounts();
$("toggleJoin").onclick=()=>$("joinBox").classList.toggle("hidden");
$("create").onclick=()=>{
 const playerCount=Number($("playerCount").value),undercoverCount=Number($("undercoverCount").value),blankCount=Number($("blankCount").value);
 if(undercoverCount+blankCount>=playerCount)return toast("平民至少要保留 1 位。");
 const categories=selectedCats();if(!categories.length)return toast("至少選擇一個題庫分類。");
 socket.emit("room:create",{name:$("name").value,playerId,settings:{playerCount,undercoverCount,blankCount,timerSeconds:Number($("timer").value),categories},customPairs:pairs()});
};
$("join").onclick=()=>socket.emit("room:join",{code:$("code").value,name:$("name").value,playerId});
$("code").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,5));
$("start").onclick=()=>socket.emit("game:start");$("endTalk").onclick=()=>socket.emit("game:endDiscussion");$("next").onclick=()=>socket.emit("game:next");
$("leave").onclick=()=>{sessionStorage.removeItem("undercover-room");location.reload()};
$("copy").onclick=async()=>{const invite=`一起玩誰是臥底 V6！\n房間代碼：${room.code}\n${location.href}`;try{await navigator.clipboard.writeText(invite);toast("邀請資訊已複製")}catch{toast("房間代碼："+room.code)}};
socket.on("connect",()=>{const saved=sessionStorage.getItem("undercover-room");if(saved)socket.emit("room:join",{code:saved,name:$("name").value,playerId})});
socket.on("session",s=>sessionStorage.setItem("undercover-room",s.code));socket.on("notice",toast);
socket.on("room:state",data=>{room=data;$("home").classList.add("hidden");$("game").classList.remove("hidden");render()});
function render(){
 $("roomCode").textContent=room.code;
 const names={lobby:"等待玩家",playing:"描述與討論",voting:"匿名投票",result:"本輪結果",finished:"遊戲結束"};
 $("phase").textContent=names[room.phase]||room.phase;
 $("title").textContent=({lobby:"玩家列表",playing:"輪流描述你的詞語",voting:"投票時間",result:"投票結果",finished:"勝負揭曉"})[room.phase];
 $("subtitle").textContent=room.phase==="lobby"?`目前 ${room.players.length}/${room.settings.playerCount} 人；臥底 ${room.settings.undercoverCount}、白板 ${room.settings.blankCount}、平民 ${room.settings.playerCount-room.settings.undercoverCount-room.settings.blankCount}。`:room.phase==="playing"?"不要直接說出自己的詞語，試著描述但別露餡。":room.phase==="voting"?`已收到 ${room.voteCount} / ${room.eligibleVotes} 票。`:"";
 $("players").innerHTML=room.players.map(p=>`<div class="player ${p.alive?"":"dead"}"><span>${esc(p.name)}${p.isHost?" 👑":""}</span><em>${p.connected?"在線":"離線"}${p.alive?"":" · 淘汰"}</em></div>`).join("");
 const showSecret=["playing","voting","result","finished"].includes(room.phase);$("secret").classList.toggle("hidden",!showSecret);
 if(showSecret&&room.me){$("role").textContent="你的身分："+roleName(room.me.role);$("word").textContent=room.me.word||"白板（沒有詞語）";$("secretHint").textContent=room.me.role==="blank"?"你是白板，沒有拿到詞語。從其他人的描述推理並融入討論。":"記住自己的詞語，不要讓別人猜出你的身分。"}
 $("start").classList.toggle("hidden",!(room.phase==="lobby"&&room.players.some(p=>p.isHost&&p.id===playerId)));$("start").disabled=room.players.length!==room.settings.playerCount;
 $("start").textContent=room.players.length===room.settings.playerCount?"開始遊戲":"等待玩家到齊";
 $("endTalk").classList.toggle("hidden",!(room.phase==="playing"&&room.players.some(p=>p.isHost&&p.id===playerId)));
 $("voteArea").classList.toggle("hidden",room.phase!=="voting");
 if(room.phase==="voting"){$("voteList").innerHTML=room.players.filter(p=>p.alive&&p.id!==playerId).map(p=>`<button data-id="${p.id}" ${room.me?.hasVoted?"disabled":""}>投給 ${esc(p.name)}</button>`).join("");$("voteList").querySelectorAll("button").forEach(b=>b.onclick=()=>socket.emit("game:vote",{targetId:b.dataset.id}))}
 $("result").classList.toggle("hidden",!["result","finished"].includes(room.phase));
 if(room.result){const r=room.result;$("result").innerHTML=r.tie?"平票！本輪無人淘汰。":`淘汰玩家：<b>${esc(r.eliminated)}</b><br>真實身分：<b>${roleName(r.eliminatedRole)}</b><br>${r.special?`<b>${esc(r.special)}</b>`:r.winner?`<b>${r.winner==="civilian"?"平民陣營獲勝！":r.winner==="undercover"?"臥底陣營獲勝！":"白板獲勝！"}</b>`:"本局尚未結束。"}`}
 $("next").classList.toggle("hidden",!(["result","finished"].includes(room.phase)&&room.players.some(p=>p.isHost&&p.id===playerId)));
 clearInterval(clockTimer);if(room.phase==="playing"&&room.deadline){$("clock").classList.remove("hidden");const tick=()=>{$("clock").textContent=`⏳ ${Math.max(0,Math.ceil((room.deadline-Date.now())/1000))} 秒`};tick();clockTimer=setInterval(tick,400)}else $("clock").classList.add("hidden");
}

// 同一支手機輪流看牌模式：完全在本機執行，不影響 Socket.IO 連線模式。
let localGame=null;
$("localCategories").innerHTML=allCats.map((c,i)=>`<label class="checkcat"><input type="checkbox" value="${esc(c)}" ${i===0||c==="綜合"?"checked":""}><span>${esc(c)} <small>${window.UNDERCOVER_DECKS[c].length} 組</small></span></label>`).join("");
$("localStart").onclick=()=>{$("localSetup").classList.toggle("hidden");};
function localSelectedCats(){return [...document.querySelectorAll("#localCategories input:checked")].map(x=>x.value)}
function localShuffle(a){const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b}
$("localBegin").onclick=()=>{
 const names=$("localNames").value.split(/\n/).map(x=>x.trim()).filter(Boolean).slice(0,8);
 const u=Number($("localUndercover").value),b=Number($("localBlank").value),cats=localSelectedCats();
 if(names.length<3)return toast("單機模式至少需要 3 位玩家。");
 if(u<1||u+b>=names.length)return toast("請調整臥底與白板人數，並至少保留一位平民。");
 if(!cats.length)return toast("至少選擇一個題庫分類。");
 const pool=cats.flatMap(c=>window.UNDERCOVER_DECKS[c]||[]);
 const pair=pool[Math.floor(Math.random()*pool.length)];
 const roles=localShuffle([...Array(names.length-u-b).fill("civilian"),...Array(u).fill("undercover"),...Array(b).fill("blank")]);
 const players=localShuffle(names.map((name,i)=>({name,role:roles[i],word:roles[i]==="undercover"?pair[1]:roles[i]==="blank"?"":pair[0]})));
 localGame={players,index:0,revealed:false,votes:[],voteIndex:0,phase:"deal"};
 $("home").classList.add("hidden");$("game").classList.add("hidden");$("localGame").classList.remove("hidden");
 localRender();
};
function localRender(){
 const g=localGame;if(!g)return;
 $("localResult").classList.add("hidden");$("localVote").classList.add("hidden");
 if(g.phase==="deal"){
  const p=g.players[g.index];$("localTitle").textContent=`第 ${g.index+1} 位玩家：${p.name}`;
  $("localHint").textContent=`共 ${g.players.length} 位玩家。請把手機交給 ${p.name}，確認其他人沒有看螢幕。`;
  $("localCard").classList.toggle("revealed",g.revealed);
  $("localRole").textContent=g.revealed?`你的身分：${roleName(p.role)}`:"";
  $("localWord").textContent=g.revealed?(p.word||"白板（沒有詞語）"):"蓋牌中";
  $("localCardHint").textContent=g.revealed?(p.role==="blank"?"你是白板，沒有拿到詞語。":"記住自己的詞語，不要讓別人看見。"):"點擊下方按鈕查看你的身分與詞語";
  $("localReveal").classList.toggle("hidden",g.revealed);$("localNext").classList.toggle("hidden",!g.revealed);
  $("localNext").textContent=g.index===g.players.length-1?"全部看完，開始討論":"蓋牌，交給下一位";
 }else if(g.phase==="vote"){
  const p=g.players[g.voteIndex];$("localTitle").textContent=`${p.name}，請投票`;
  $("localHint").textContent=`第 ${g.voteIndex+1} / ${g.players.length} 位投票者。投票完成後請把手機交給下一位。`;
  $("localCard").classList.add("hidden");$("localReveal").classList.add("hidden");$("localNext").classList.add("hidden");
  $("localVote").classList.remove("hidden");
  $("localVoteControls").innerHTML=`<label>你認為誰是臥底？<select id="localTarget"><option value="">請選擇</option>${g.players.filter(x=>x.name!==p.name).map(x=>`<option value="${esc(x.name)}">${esc(x.name)}</option>`).join("")}</select></label>`;
  $("localVoteSubmit").textContent=g.voteIndex===g.players.length-1?"完成投票並揭曉":"確認投票，交給下一位";
 }else{
  const counts={};g.votes.forEach(v=>counts[v]=(counts[v]||0)+1);
  const max=Math.max(...Object.values(counts));const leaders=Object.keys(counts).filter(k=>counts[k]===max);
  const truth=g.players.filter(p=>p.role==="undercover").map(p=>p.name).join("、");
  $("localTitle").textContent="投票結果";
  $("localHint").textContent="本局身分揭曉";
  $("localCard").classList.add("hidden");$("localReveal").classList.add("hidden");$("localNext").classList.add("hidden");$("localVote").classList.add("hidden");
  $("localResult").classList.remove("hidden");
  $("localResult").innerHTML=`<b>臥底：</b>${esc(truth)}<br><b>平民詞語：</b>${esc(g.players.find(p=>p.role==="civilian")?.word||"")}<br><b>臥底詞語：</b>${esc(g.players.find(p=>p.role==="undercover")?.word||"")}<hr>${g.players.map(p=>`${esc(p.name)}（${roleName(p.role)}）：${counts[p.name]||0} 票`).join("<br>")}<br><br>${leaders.length===1?`最高票：${esc(leaders[0])}`:"最高票平手"}`;
 }
}
$("localReveal").onclick=()=>{localGame.revealed=true;localRender()};
$("localNext").onclick=()=>{const g=localGame;if(g.index<g.players.length-1){g.index++;g.revealed=false;localRender()}else{g.phase="vote";g.voteIndex=0;localRender()}};
$("localVoteSubmit").onclick=()=>{const target=$("localTarget").value;if(!target)return toast("請先選擇一位玩家。");localGame.votes.push(target);if(localGame.voteIndex<localGame.players.length-1){localGame.voteIndex++;localRender()}else{localGame.phase="result";localRender()}};
$("localReset").onclick=()=>location.reload();

socket.on("disconnect",()=>toast("連線中斷，正在嘗試重新連線…"));
