"use strict";
/* Finance Tracker — offline-first, data stays on the phone.
   Storage: Android bridge writes a JSON file in app-private storage.
   No database, no account, no internet permission. */

const EXPENSE_CATEGORIES = ["Food","Groceries","Transport","Rent","Bills","Shopping","Health","Education","Entertainment","Travel","EMI / Loan","Family","Other"];
const INCOME_CATEGORIES = ["Pocket Money","Salary","Freelance","Business","Interest","Gift","Refund","Other"];
const CATEGORY_ICONS = {Food:"🍔",Groceries:"🛒",Transport:"🚌",Rent:"🏠",Bills:"💡",Shopping:"🛍️",Health:"💊",Education:"📚",Entertainment:"🎬",Travel:"✈️", "EMI / Loan":"🏦",Family:"👨‍👩‍👧",Other:"📦","Pocket Money":"👛",Salary:"💼",Freelance:"🧑‍💻",Business:"🏪",Interest:"📈",Gift:"🎁",Refund:"↩️",Transfer:"⇄"};

function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,9);}
function round2(n){return Math.round((Number(n)+Number.EPSILON)*100)/100;}
function todayStr(d){d=d||new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function monthOf(dateStr){return String(dateStr||"").slice(0,7);}
function shiftMonth(ym,delta){const p=ym.split("-").map(Number);const d=new Date(p[0],p[1]-1+delta,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}
function monthName(ym){const p=ym.split("-").map(Number);return new Date(p[0],p[1]-1,1).toLocaleDateString("en-IN",{month:"short",year:"numeric"});}
function isValidDateStr(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||""))return false;const p=s.split("-").map(Number);const d=new Date(p[0],p[1]-1,p[2]);return d.getFullYear()===p[0]&&d.getMonth()===p[1]-1&&d.getDate()===p[2];}

function defaultData(){
  return {
    version:1, currency:"₹",
    accounts:[
      {id:"cash",name:"Cash",type:"Cash",opening:0},
      {id:"bank",name:"Bank / UPI",type:"Bank",opening:0}
    ],
    transactions:[],
    budgets:{overall:0,byCategory:{}},
    goals:[],
    recurring:[],
    customCategories:{expense:[],income:[]}
  };
}
function sanitizeData(raw){
  const d=defaultData();
  if(!raw||typeof raw!=="object")return d;
  if(typeof raw.currency==="string"&&raw.currency.length<=3)d.currency=raw.currency;
  if(Array.isArray(raw.accounts)&&raw.accounts.length){
    d.accounts=raw.accounts.filter(a=>a&&a.id&&a.name).map(a=>({id:String(a.id),name:String(a.name),type:String(a.type||"Account"),opening:round2(a.opening||0)}));
  }
  if(Array.isArray(raw.transactions)){
    d.transactions=raw.transactions.filter(t=>t&&t.id&&["expense","income","transfer"].includes(t.type)&&Number(t.amount)>0&&isValidDateStr(t.date))
      .map(t=>({id:String(t.id),type:t.type,amount:round2(t.amount),category:String(t.category||"Other"),accountId:String(t.accountId||"cash"),toAccountId:t.toAccountId?String(t.toAccountId):null,date:t.date,note:String(t.note||""),createdAt:Number(t.createdAt||0)}));
  }
  if(raw.budgets&&typeof raw.budgets==="object"){
    d.budgets.overall=Math.max(0,round2(raw.budgets.overall||0));
    if(raw.budgets.byCategory&&typeof raw.budgets.byCategory==="object"){
      for(const k of Object.keys(raw.budgets.byCategory)){const v=Math.max(0,round2(raw.budgets.byCategory[k]||0));if(v>0)d.budgets.byCategory[k]=v;}
    }
  }
  if(Array.isArray(raw.goals))d.goals=raw.goals.filter(g=>g&&g.id&&g.name).map(g=>({id:String(g.id),name:String(g.name),target:Math.max(0,round2(g.target||0)),saved:Math.max(0,round2(g.saved||0))}));
  if(Array.isArray(raw.recurring))d.recurring=raw.recurring.filter(r=>r&&r.id&&["expense","income"].includes(r.type)&&Number(r.amount)>0)
    .map(r=>({id:String(r.id),type:r.type,amount:round2(r.amount),category:String(r.category||"Other"),accountId:String(r.accountId||"cash"),day:Math.min(28,Math.max(1,parseInt(r.day,10)||1)),note:String(r.note||""),lastPosted:String(r.lastPosted||"")}));
  if(raw.customCategories&&typeof raw.customCategories==="object"){
    for(const k of ["expense","income"])if(Array.isArray(raw.customCategories[k]))d.customCategories[k]=raw.customCategories[k].filter(x=>typeof x==="string"&&x.trim()).map(x=>x.trim());
  }
  return d;
}
function accountBalance(data,accountId){
  const acc=data.accounts.find(a=>a.id===accountId);
  let bal=acc?Number(acc.opening||0):0;
  for(const t of data.transactions){
    if(t.type==="income"&&t.accountId===accountId)bal+=t.amount;
    else if(t.type==="expense"&&t.accountId===accountId)bal-=t.amount;
    else if(t.type==="transfer"&&t.accountId===accountId)bal-=t.amount;
    else if(t.type==="transfer"&&t.toAccountId===accountId)bal+=t.amount;
  }
  return round2(bal);
}
function totalBalance(data){return round2(data.accounts.reduce((s,a)=>s+accountBalance(data,a.id),0));}
function monthTotals(data,ym){
  let income=0,expense=0;
  for(const t of data.transactions){
    if(monthOf(t.date)!==ym)continue;
    if(t.type==="income")income+=t.amount;
    else if(t.type==="expense")expense+=t.amount;
  }
  return {income:round2(income),expense:round2(expense),net:round2(income-expense)};
}
function categoryTotals(data,ym,type){
  const out={};
  for(const t of data.transactions){
    if(monthOf(t.date)!==ym||t.type!==type)continue;
    out[t.category]=round2((out[t.category]||0)+t.amount);
  }
  return out;
}
function validateTransaction(data,t){
  if(!["expense","income","transfer"].includes(t.type))return "Choose expense, income or transfer.";
  if(!(Number(t.amount)>0))return "Enter an amount greater than 0.";
  if(!isValidDateStr(t.date))return "Pick a valid date.";
  if(!data.accounts.some(a=>a.id===t.accountId))return "Choose an account.";
  if(t.type==="transfer"){
    if(!data.accounts.some(a=>a.id===t.toAccountId))return "Choose the account receiving the money.";
    if(t.accountId===t.toAccountId)return "Transfer needs two different accounts.";
  }
  return null;
}
function formatMoney(data,n){
  const sign=n<0?"-":"";
  const abs=Math.abs(round2(n));
  const txt=abs.toLocaleString("en-IN",{minimumFractionDigits:abs%1?2:0,maximumFractionDigits:2});
  return sign+(data?data.currency:"₹")+txt;
}
function toCSV(data){
  const esc=v=>'"'+String(v==null?"":v).replace(/"/g,'""')+'"';
  const accName=id=>{const a=data.accounts.find(x=>x.id===id);return a?a.name:id;};
  const rows=[["Date","Type","Category","Account","To Account","Amount","Note"].join(",")];
  const sorted=[...data.transactions].sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
  for(const t of sorted)rows.push([t.date,t.type,esc(t.category),esc(accName(t.accountId)),esc(t.toAccountId?accName(t.toAccountId):""),t.amount,esc(t.note)].join(","));
  return rows.join("\n");
}
if(typeof module!=="undefined"&&module.exports){
  module.exports={defaultData,sanitizeData,accountBalance,totalBalance,monthTotals,categoryTotals,validateTransaction,formatMoney,toCSV,shiftMonth,isValidDateStr,round2};
}

/* ---------- App (browser / WebView only) ---------- */
if(typeof document!=="undefined"){
let data=defaultData();
let currentMonth=monthOf(todayStr());
let currentView="home";
let txFilter={q:"",type:"all"};

const $=id=>document.getElementById(id);
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function money(n){return formatMoney(data,n);}
function accName(id){const a=data.accounts.find(x=>x.id===id);return a?a.name:"Account";}
function categoriesFor(type){
  if(type==="income")return [...INCOME_CATEGORIES,...data.customCategories.income];
  return [...EXPENSE_CATEGORIES,...data.customCategories.expense];
}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.remove("hidden");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.add("hidden"),2600);}

function loadData(){
  try{
    let raw=null;
    if(window.AndroidBridge&&AndroidBridge.loadData)raw=AndroidBridge.loadData();
    else raw=localStorage.getItem("financeTrackerV1");
    if(raw)data=sanitizeData(JSON.parse(raw));
  }catch(e){data=defaultData();}
}
function saveData(){
  const json=JSON.stringify(data);
  try{
    if(window.AndroidBridge&&AndroidBridge.saveData){
      if(!AndroidBridge.saveData(json))toast("Could not save. Export a backup from More.");
    }else localStorage.setItem("financeTrackerV1",json);
  }catch(e){toast("Could not save. Export a backup from More.");}
}
function exportFile(filename,content,mime){
  if(window.AndroidBridge&&AndroidBridge.exportFile){AndroidBridge.exportFile(filename,content,mime);return;}
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([content],{type:mime}));
  a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
window.__importData=function(text){
  try{
    const parsed=JSON.parse(text);
    if(!parsed||!Array.isArray(parsed.transactions)||!Array.isArray(parsed.accounts))throw new Error("bad");
    if(!confirm("Replace all current data with this backup?"))return;
    data=sanitizeData(parsed);saveData();render();toast("Backup restored ✓");
  }catch(e){toast("That file is not a valid Finance Tracker backup.");}
};
window.__exportDone=function(ok){toast(ok?"File saved ✓":"Export cancelled");};

function txRow(t){
  const icon=CATEGORY_ICONS[t.category]||"📦";
  const title=t.type==="transfer"?(accName(t.accountId)+" → "+accName(t.toAccountId)):(t.note||t.category);
  const sub=t.type==="transfer"?"Transfer":(t.category+" · "+accName(t.accountId));
  const amt=t.type==="income"?'<span class="pos">+'+money(t.amount)+"</span>":
            t.type==="expense"?'<span class="neg">-'+money(t.amount)+"</span>":money(t.amount);
  return '<div class="tx" data-tx="'+t.id+'"><div class="tx-icon">'+icon+'</div>'+
    '<div class="tx-main"><div class="tx-title">'+esc(title)+'</div><div class="tx-sub">'+esc(sub)+'</div></div>'+
    '<div class="tx-amt">'+amt+'</div></div>';
}
function dueRecurring(){
  const now=new Date();const ym=monthOf(todayStr());
  return data.recurring.filter(r=>r.lastPosted!==ym&&now.getDate()>=r.day);
}
function renderHome(){
  const tot=monthTotals(data,currentMonth);
  const cats=categoryTotals(data,currentMonth,"expense");
  const topCats=Object.entries(cats).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const maxCat=topCats.length?topCats[0][1]:1;
  const recent=[...data.transactions].sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt).slice(0,6);
  const due=dueRecurring();
  let budgetHtml="";
  if(data.budgets.overall>0){
    const pct=Math.min(100,tot.expense/data.budgets.overall*100);
    const left=round2(data.budgets.overall-tot.expense);
    const cls=pct>=100?"over":pct>=80?"near":"";
    let safe="";
    if(currentMonth===monthOf(todayStr())&&left>0){
      const now=new Date();const daysInMonth=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
      const daysLeft=daysInMonth-now.getDate()+1;
      safe='<div class="muted">Safe to spend: <b>'+money(round2(left/daysLeft))+"/day</b> for "+daysLeft+" days</div>";
    }
    budgetHtml='<div class="card"><div class="section-head"><h2>Monthly budget</h2><button data-go="budgets">Edit</button></div>'+
      '<div><b>'+money(tot.expense)+'</b> <span class="muted">of '+money(data.budgets.overall)+'</span></div>'+
      '<div class="progress"><div class="'+cls+'" style="width:'+pct+'%"></div></div>'+
      '<div class="'+(left<0?"neg":"pos")+'" style="font-weight:800;margin-bottom:4px">'+(left<0?money(-left)+" over budget":money(left)+" left")+"</div>"+safe+"</div>";
  }
  $("view").innerHTML=
    '<div class="card hero"><div class="label">Total balance · all accounts</div>'+
    '<div class="balance">'+money(totalBalance(data))+'</div>'+
    '<div class="row"><div class="stat"><div class="k">Income · '+monthName(currentMonth)+'</div><div class="v pos">+'+money(tot.income)+'</div></div>'+
    '<div class="stat"><div class="k">Expenses</div><div class="v neg">-'+money(tot.expense)+'</div></div></div>'+
    '<div class="muted" style="margin-top:12px;color:#bcd7ff">Net this month: <b>'+(tot.net<0?"-":"+")+money(Math.abs(tot.net))+"</b></div></div>"+
    (due.length?'<div class="card"><h2>Recurring due</h2><p class="muted">'+due.length+" recurring entr"+(due.length===1?"y is":"ies are")+' due this month.</p><button class="btn" id="postDue">Post due entries</button></div>':"")+
    budgetHtml+
    '<div class="card"><div class="section-head"><h2>Accounts</h2><button id="addAccountBtn">+ Add</button></div>'+
    data.accounts.map(a=>'<div class="account-row" data-account="'+a.id+'"><div><b>'+esc(a.name)+'</b><div class="muted">'+esc(a.type)+'</div></div><b>'+money(accountBalance(data,a.id))+"</b></div>").join("")+"</div>"+
    '<div class="card"><div class="section-head"><h2>Where it went</h2><button data-go="reports">Reports</button></div>'+
    (topCats.length?topCats.map(([c,v])=>'<div class="bar-row"><span>'+(CATEGORY_ICONS[c]||"📦")+" "+esc(c)+'</span><div class="bar-track"><div class="bar-fill" style="width:'+(v/maxCat*100)+'%"></div></div><span class="bar-amt">'+money(v)+"</span></div>").join("")
      :'<div class="empty">No expenses in '+monthName(currentMonth)+' yet.<br>Tap + to add your first one.</div>')+"</div>"+
    '<div class="card"><div class="section-head"><h2>Recent</h2><button data-go="txns">See all</button></div>'+
    (recent.length?recent.map(txRow).join(""):'<div class="empty">Nothing here yet.</div>')+"</div>";
  const pd=$("postDue");if(pd)pd.onclick=postDueRecurring;
  $("addAccountBtn").onclick=()=>openAccountSheet(null);
  bindCommon();
}
function postDueRecurring(){
  const ym=monthOf(todayStr());let n=0;
  for(const r of dueRecurring()){
    const date=ym+"-"+String(r.day).padStart(2,"0");
    data.transactions.push({id:uid(),type:r.type,amount:r.amount,category:r.category,accountId:r.accountId,toAccountId:null,date,note:r.note,createdAt:Date.now()});
    r.lastPosted=ym;n++;
  }
  saveData();render();toast(n+" recurring entr"+(n===1?"y":"ies")+" posted ✓");
}
function renderTxns(){
  let list=data.transactions.filter(t=>monthOf(t.date)===currentMonth);
  if(txFilter.type!=="all")list=list.filter(t=>t.type===txFilter.type);
  if(txFilter.q){
    const q=txFilter.q.toLowerCase();
    list=list.filter(t=>(t.category+" "+t.note+" "+accName(t.accountId)).toLowerCase().includes(q));
  }
  list.sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);
  const tot=monthTotals(data,currentMonth);
  let groups="",lastDate="";
  for(const t of list){
    if(t.date!==lastDate){lastDate=t.date;groups+='<div class="date-head">'+esc(new Date(t.date+"T00:00:00").toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short"}))+"</div>";}
    groups+=txRow(t);
  }
  $("view").innerHTML=
    '<div class="row" style="margin-bottom:14px"><div class="card" style="margin:0"><div class="muted">Income</div><b class="pos">+'+money(tot.income)+'</b></div>'+
    '<div class="card" style="margin:0"><div class="muted">Expenses</div><b class="neg">-'+money(tot.expense)+"</b></div></div>"+
    '<input id="txSearch" type="search" placeholder="Search category, note, account…" value="'+esc(txFilter.q)+'">'+
    '<div class="chips">'+["all","expense","income","transfer"].map(x=>'<button class="chip '+(txFilter.type===x?"active":"")+'" data-filter="'+x+'">'+x[0].toUpperCase()+x.slice(1)+"</button>").join("")+"</div>"+
    '<div class="card">'+(list.length?groups:'<div class="empty">No records match.<br>Tap + to add one.</div>')+"</div>";
  $("txSearch").oninput=e=>{txFilter.q=e.target.value;const pos=e.target.selectionStart;renderTxns();const s=$("txSearch");s.focus();s.setSelectionRange(pos,pos);};
  document.querySelectorAll("[data-filter]").forEach(b=>b.onclick=()=>{txFilter.type=b.dataset.filter;renderTxns();});
  bindCommon();
}
function renderBudgets(){
  const cats=categoryTotals(data,currentMonth,"expense");
  const tot=monthTotals(data,currentMonth);
  const overall=data.budgets.overall;
  const pct=overall>0?Math.min(100,tot.expense/overall*100):0;
  $("view").innerHTML=
    '<div class="card"><h2>Overall monthly budget</h2><p class="muted">Works with variable income: set it from a lean month, not your best month.</p>'+
    '<label>Budget for the month ('+esc(data.currency)+')</label><input id="overallBudget" type="number" inputmode="decimal" min="0" step="any" value="'+(overall||"")+'" placeholder="e.g. 8000">'+
    (overall>0?'<div class="progress"><div class="'+(pct>=100?"over":pct>=80?"near":"")+'" style="width:'+pct+'%"></div></div><div class="muted">Spent '+money(tot.expense)+" of "+money(overall)+" ("+Math.round(tot.expense/overall*100)+"%)</div>":"")+
    '<button class="btn" id="saveOverall">Save budget</button></div>'+
    '<div class="card"><h2>Category budgets</h2><p class="muted">Leave blank for no limit. Tap a category row after saving to check progress here.</p>'+
    categoriesFor("expense").map(c=>{
      const limit=data.budgets.byCategory[c]||0;const spent=cats[c]||0;
      const p=limit>0?Math.min(100,spent/limit*100):0;
      return '<label>'+(CATEGORY_ICONS[c]||"📦")+" "+esc(c)+(limit>0?' · spent '+money(spent)+" / "+money(limit):spent>0?' · spent '+money(spent):"")+'</label>'+
      (limit>0?'<div class="progress"><div class="'+(p>=100?"over":p>=80?"near":"")+'" style="width:'+p+'%"></div></div>':"")+
      '<input type="number" inputmode="decimal" min="0" step="any" data-cat-budget="'+esc(c)+'" value="'+(limit||"")+'" placeholder="No limit">';
    }).join("")+
    '<button class="btn" id="saveCatBudgets">Save category budgets</button></div>';
  $("saveOverall").onclick=()=>{
    const v=parseFloat($("overallBudget").value);
    data.budgets.overall=isNaN(v)?0:Math.max(0,round2(v));
    saveData();render();toast("Budget saved ✓");
  };
  $("saveCatBudgets").onclick=()=>{
    document.querySelectorAll("[data-cat-budget]").forEach(inp=>{
      const v=parseFloat(inp.value);
      if(isNaN(v)||v<=0)delete data.budgets.byCategory[inp.dataset.catBudget];
      else data.budgets.byCategory[inp.dataset.catBudget]=round2(v);
    });
    saveData();render();toast("Category budgets saved ✓");
  };
}
function renderReports(){
  const months=[];for(let i=5;i>=0;i--)months.push(shiftMonth(currentMonth,-i));
  const totals=months.map(m=>monthTotals(data,m));
  const max=Math.max(1,...totals.flatMap(t=>[t.income,t.expense]));
  const cats=Object.entries(categoryTotals(data,currentMonth,"expense")).sort((a,b)=>b[1]-a[1]);
  const catTotal=cats.reduce((s,[,v])=>s+v,0);
  const incCats=Object.entries(categoryTotals(data,currentMonth,"income")).sort((a,b)=>b[1]-a[1]);
  const bar=(label,rows,total)=>rows.length?rows.map(([c,v])=>'<div class="bar-row"><span>'+(CATEGORY_ICONS[c]||"📦")+" "+esc(c)+'</span><div class="bar-track"><div class="bar-fill" style="width:'+(total?v/total*100:0)+'%"></div></div><span class="bar-amt">'+money(v)+"</span></div>").join(""):'<div class="empty">No '+label+" in "+monthName(currentMonth)+".</div>";
  $("view").innerHTML=
    '<div class="card"><h2>Last 6 months</h2><div class="chart">'+
    months.map((m,i)=>'<div class="chart-col"><div class="chart-bars"><div class="chart-bar inc" style="height:'+Math.max(2,totals[i].income/max*110)+'px"></div><div class="chart-bar exp" style="height:'+Math.max(2,totals[i].expense/max*110)+'px"></div></div><div class="chart-lab">'+monthName(m).split(" ")[0]+"</div></div>").join("")+
    '</div><div class="legend"><span><span class="dot" style="background:var(--accent)"></span>Income</span><span><span class="dot" style="background:var(--danger)"></span>Expenses</span></div></div>'+
    '<div class="card"><h2>Spending by category · '+monthName(currentMonth)+"</h2>"+bar("expenses",cats,catTotal)+"</div>"+
    '<div class="card"><h2>Income by source · '+monthName(currentMonth)+"</h2>"+bar("income",incCats,incCats.reduce((s,[,v])=>s+v,0))+"</div>"+
    '<div class="card"><h2>Accounts</h2>'+data.accounts.map(a=>'<div class="account-row"><div><b>'+esc(a.name)+'</b><div class="muted">'+esc(a.type)+'</div></div><b>'+money(accountBalance(data,a.id))+"</b></div>").join("")+"</div>";
}
function renderMore(){
  $("view").innerHTML=
    '<div class="card"><h2>Savings goals</h2>'+
    (data.goals.length?data.goals.map(g=>{
      const p=g.target>0?Math.min(100,g.saved/g.target*100):0;
      return '<div style="margin:14px 0"><b>'+esc(g.name)+'</b><div class="muted">'+money(g.saved)+" of "+money(g.target)+" ("+Math.round(p)+"%)</div>"+
      '<div class="progress"><div style="width:'+p+'%"></div></div>'+
      '<div class="row"><button class="btn secondary" data-goal-add="'+g.id+'">Add money</button><button class="btn secondary" data-goal-del="'+g.id+'">Delete</button></div></div>';
    }).join(""):'<p class="muted">No goals yet. A small emergency fund is a good first one.</p>')+
    '<button class="btn" id="addGoal">+ New savings goal</button></div>'+
    '<div class="card"><h2>Recurring entries</h2>'+
    (data.recurring.length?data.recurring.map(r=>'<div class="account-row"><div><b>'+esc(r.note||r.category)+'</b><div class="muted">'+r.type+" · day "+r.day+" · "+accName(r.accountId)+'</div></div><div style="text-align:right"><b>'+money(r.amount)+'</b><br><button class="link-btn" data-rec-del="'+r.id+'">Delete</button></div></div>').join("")
      :'<p class="muted">Rent, recharge, subscriptions, pocket money — add once, post every month in one tap.</p>')+
    '<button class="btn secondary" id="addRecurring">+ New recurring entry</button></div>'+
    '<div class="card"><h2>Data & backup</h2><p class="muted">All data is stored only on this phone. No account, no server, no database. Export a backup before changing phones.</p>'+
    '<button class="menu-item" id="exportBackup"><span>Export backup<small>JSON file with everything — save it to Drive / Files</small></span><span>›</span></button>'+
    '<button class="menu-item" id="importBackup"><span>Restore backup<small>Replace current data from a backup file</small></span><span>›</span></button>'+
    '<button class="menu-item" id="exportCsv"><span>Export CSV<small>Open in Excel / Google Sheets</small></span><span>›</span></button></div>'+
    '<div class="card"><h2>Settings</h2><label>Currency symbol</label>'+
    '<select id="currencySel">'+["₹","$","€","£","¥"].map(c=>'<option '+(data.currency===c?"selected":"")+">"+c+"</option>").join("")+"</select>"+
    '<button class="menu-item" id="addCategory"><span>Add custom category<small>For expense or income</small></span><span>›</span></button>'+
    '<button class="btn danger" id="resetData">Delete all data</button></div>'+
    '<p class="muted" style="text-align:center">Finance Tracker v1.0.0 · Offline · Free</p>';
  $("addGoal").onclick=openGoalSheet;
  $("addRecurring").onclick=openRecurringSheet;
  document.querySelectorAll("[data-goal-add]").forEach(b=>b.onclick=()=>openGoalAddSheet(b.dataset.goalAdd));
  document.querySelectorAll("[data-goal-del]").forEach(b=>b.onclick=()=>{if(confirm("Delete this goal?")){data.goals=data.goals.filter(g=>g.id!==b.dataset.goalDel);saveData();render();}});
  document.querySelectorAll("[data-rec-del]").forEach(b=>b.onclick=()=>{if(confirm("Delete this recurring entry?")){data.recurring=data.recurring.filter(r=>r.id!==b.dataset.recDel);saveData();render();}});
  $("exportBackup").onclick=()=>exportFile("finance-tracker-backup-"+todayStr()+".json",JSON.stringify(data,null,2),"application/json");
  $("exportCsv").onclick=()=>exportFile("finance-tracker-"+todayStr()+".csv",toCSV(data),"text/csv");
  $("importBackup").onclick=()=>{
    if(window.AndroidBridge&&AndroidBridge.importFile)AndroidBridge.importFile();
    else $("importFile").click();
  };
  $("currencySel").onchange=e=>{data.currency=e.target.value;saveData();render();toast("Currency updated ✓");};
  $("addCategory").onclick=openCategorySheet;
  $("resetData").onclick=()=>{
    if(confirm("Delete ALL finance data on this phone? This cannot be undone.")&&confirm("Are you sure? Export a backup first if you might need it.")){
      data=defaultData();saveData();render();toast("All data deleted");
    }
  };
}
function bindCommon(){
  document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{currentView=b.dataset.go;render();});
  document.querySelectorAll("[data-tx]").forEach(el=>el.onclick=()=>openTxSheet(el.dataset.tx));
  document.querySelectorAll("[data-account]").forEach(el=>el.onclick=()=>openAccountSheet(el.dataset.account));
}
function render(){
  $("monthLabel").textContent=monthName(currentMonth);
  document.querySelectorAll("[data-nav]").forEach(b=>b.classList.toggle("active",b.dataset.nav===currentView));
  if(currentView==="home")renderHome();
  else if(currentView==="txns")renderTxns();
  else if(currentView==="budgets")renderBudgets();
  else if(currentView==="reports")renderReports();
  else renderMore();
  window.scrollTo(0,0);
}

function openSheet(title,html){$("sheetTitle").textContent=title;$("sheetBody").innerHTML=html;$("sheetBackdrop").classList.remove("hidden");}
function closeSheet(){$("sheetBackdrop").classList.add("hidden");$("sheetBody").innerHTML="";}
function accountOptions(selected){return data.accounts.map(a=>'<option value="'+a.id+'" '+(a.id===selected?"selected":"")+">"+esc(a.name)+"</option>").join("");}

function openTxSheet(id){
  const existing=id?data.transactions.find(t=>t.id===id):null;
  let type=existing?existing.type:"expense";
  const draw=()=>{
    const cats=categoriesFor(type==="income"?"income":"expense");
    openSheet(existing?"Edit record":"Add record",
      '<div class="type-toggle">'+["expense","income","transfer"].map(x=>'<button data-type="'+x+'" class="'+(type===x?"active-"+x:"")+'">'+x[0].toUpperCase()+x.slice(1)+"</button>").join("")+"</div>"+
      '<label>Amount ('+esc(data.currency)+')</label><input id="fAmount" type="number" inputmode="decimal" min="0" step="any" placeholder="0" value="'+(existing?existing.amount:"")+'">'+
      (type!=="transfer"?'<label>Category</label><select id="fCategory">'+cats.map(c=>'<option '+(existing&&existing.category===c?"selected":"")+">"+esc(c)+"</option>").join("")+"</select>":"")+
      '<label>'+(type==="transfer"?"From account":"Account")+'</label><select id="fAccount">'+accountOptions(existing?existing.accountId:"bank")+"</select>"+
      (type==="transfer"?'<label>To account</label><select id="fToAccount">'+accountOptions(existing?existing.toAccountId:"cash")+"</select>":"")+
      '<label>Date</label><input id="fDate" type="date" value="'+(existing?existing.date:todayStr())+'">'+
      '<label>Note (optional)</label><input id="fNote" type="text" placeholder="e.g. Lunch with friends" value="'+esc(existing?existing.note:"")+'">'+
      '<button class="btn" id="fSave">'+(existing?"Save changes":"Add "+type)+"</button>"+
      (existing?'<button class="btn danger" id="fDelete">Delete record</button>':""));
    document.querySelectorAll("[data-type]").forEach(b=>b.onclick=()=>{
      // Preserve what was typed when switching expense/income/transfer.
      const keep={amount:$("fAmount").value,date:$("fDate").value,note:$("fNote").value,account:$("fAccount").value};
      type=b.dataset.type;draw();
      $("fAmount").value=keep.amount;$("fDate").value=keep.date;$("fNote").value=keep.note;
      if([...$("fAccount").options].some(o=>o.value===keep.account))$("fAccount").value=keep.account;
    });
    $("fSave").onclick=()=>{
      const t={
        id:existing?existing.id:uid(),type,
        amount:round2(parseFloat($("fAmount").value)),
        category:type==="transfer"?"Transfer":$("fCategory").value,
        accountId:$("fAccount").value,
        toAccountId:type==="transfer"?$("fToAccount").value:null,
        date:$("fDate").value,note:$("fNote").value.trim(),
        createdAt:existing?existing.createdAt:Date.now()
      };
      const err=validateTransaction(data,t);
      if(err){toast(err);return;}
      if(existing)data.transactions=data.transactions.map(x=>x.id===t.id?t:x);
      else data.transactions.push(t);
      currentMonth=monthOf(t.date);
      saveData();closeSheet();render();toast(existing?"Record updated ✓":"Record added ✓");
    };
    const del=$("fDelete");
    if(del)del.onclick=()=>{if(confirm("Delete this record?")){data.transactions=data.transactions.filter(x=>x.id!==existing.id);saveData();closeSheet();render();toast("Record deleted");}};
    setTimeout(()=>{const a=$("fAmount");if(a&&!existing)a.focus();},80);
  };
  draw();
}
function openAccountSheet(id){
  const existing=id?data.accounts.find(a=>a.id===id):null;
  openSheet(existing?"Edit account":"Add account",
    '<label>Account name</label><input id="aName" type="text" placeholder="e.g. SBI, Cash, Paytm" value="'+esc(existing?existing.name:"")+'">'+
    '<label>Type</label><select id="aType">'+["Cash","Bank","UPI Wallet","Card","Savings"].map(x=>'<option '+(existing&&existing.type===x?"selected":"")+">"+x+"</option>").join("")+"</select>"+
    '<label>Opening balance ('+esc(data.currency)+')</label><input id="aOpening" type="number" inputmode="decimal" step="any" value="'+(existing?existing.opening:0)+'">'+
    '<p class="muted">Opening balance is what was already in the account before you started tracking.</p>'+
    '<button class="btn" id="aSave">Save account</button>'+
    (existing?'<button class="btn danger" id="aDelete">Delete account</button>':""));
  $("aSave").onclick=()=>{
    const name=$("aName").value.trim();
    if(!name){toast("Enter an account name.");return;}
    const acc={id:existing?existing.id:uid(),name,type:$("aType").value,opening:round2(parseFloat($("aOpening").value)||0)};
    if(existing)data.accounts=data.accounts.map(a=>a.id===acc.id?acc:a);else data.accounts.push(acc);
    saveData();closeSheet();render();toast("Account saved ✓");
  };
  const del=$("aDelete");
  if(del)del.onclick=()=>{
    if(data.accounts.length<=1){toast("Keep at least one account.");return;}
    if(data.transactions.some(t=>t.accountId===existing.id||t.toAccountId===existing.id)){toast("This account has records. Delete or move them first.");return;}
    if(confirm("Delete account "+existing.name+"?")){data.accounts=data.accounts.filter(a=>a.id!==existing.id);saveData();closeSheet();render();}
  };
}
function openGoalSheet(){
  openSheet("New savings goal",
    '<label>Goal name</label><input id="gName" type="text" placeholder="e.g. Emergency fund, New phone">'+
    '<label>Target amount ('+esc(data.currency)+')</label><input id="gTarget" type="number" inputmode="decimal" min="0" step="any" placeholder="10000">'+
    '<label>Already saved</label><input id="gSaved" type="number" inputmode="decimal" min="0" step="any" value="0">'+
    '<button class="btn" id="gSave">Create goal</button>');
  $("gSave").onclick=()=>{
    const name=$("gName").value.trim();const target=round2(parseFloat($("gTarget").value));
    if(!name){toast("Enter a goal name.");return;}
    if(!(target>0)){toast("Enter a target greater than 0.");return;}
    data.goals.push({id:uid(),name,target,saved:Math.max(0,round2(parseFloat($("gSaved").value)||0))});
    saveData();closeSheet();render();toast("Goal created ✓");
  };
}
function openGoalAddSheet(id){
  const g=data.goals.find(x=>x.id===id);if(!g)return;
  openSheet("Add to "+g.name,
    '<label>Amount ('+esc(data.currency)+')</label><input id="gaAmount" type="number" inputmode="decimal" min="0" step="any" placeholder="500">'+
    '<p class="muted">This updates the goal progress only. Add an expense record separately if the money left your account.</p>'+
    '<button class="btn" id="gaSave">Add money</button>');
  $("gaSave").onclick=()=>{
    const v=round2(parseFloat($("gaAmount").value));
    if(!(v>0)){toast("Enter an amount greater than 0.");return;}
    g.saved=round2(g.saved+v);saveData();closeSheet();render();toast("Goal updated ✓");
  };
}
function openRecurringSheet(){
  let type="expense";
  const draw=()=>{
    openSheet("New recurring entry",
      '<div class="type-toggle" style="grid-template-columns:1fr 1fr">'+["expense","income"].map(x=>'<button data-rtype="'+x+'" class="'+(type===x?"active-"+x:"")+'">'+x[0].toUpperCase()+x.slice(1)+"</button>").join("")+"</div>"+
      '<label>Amount ('+esc(data.currency)+')</label><input id="rAmount" type="number" inputmode="decimal" min="0" step="any" placeholder="0">'+
      '<label>Category</label><select id="rCategory">'+categoriesFor(type).map(c=>"<option>"+esc(c)+"</option>").join("")+"</select>"+
      '<label>Account</label><select id="rAccount">'+accountOptions("bank")+"</select>"+
      '<label>Day of month (1–28)</label><input id="rDay" type="number" min="1" max="28" value="1">'+
      '<label>Note</label><input id="rNote" type="text" placeholder="e.g. Hostel rent, Recharge">'+
      '<button class="btn" id="rSave">Save recurring entry</button>');
    document.querySelectorAll("[data-rtype]").forEach(b=>b.onclick=()=>{type=b.dataset.rtype;draw();});
    $("rSave").onclick=()=>{
      const amount=round2(parseFloat($("rAmount").value));
      const day=parseInt($("rDay").value,10);
      if(!(amount>0)){toast("Enter an amount greater than 0.");return;}
      if(!(day>=1&&day<=28)){toast("Day must be between 1 and 28.");return;}
      data.recurring.push({id:uid(),type,amount,category:$("rCategory").value,accountId:$("rAccount").value,day,note:$("rNote").value.trim(),lastPosted:""});
      saveData();closeSheet();render();toast("Recurring entry saved ✓");
    };
  };
  draw();
}
function openCategorySheet(){
  openSheet("Add custom category",
    '<label>For</label><select id="cKind"><option value="expense">Expense</option><option value="income">Income</option></select>'+
    '<label>Category name</label><input id="cName" type="text" placeholder="e.g. Gym, Protein, Printing">'+
    '<button class="btn" id="cSave">Add category</button>');
  $("cSave").onclick=()=>{
    const name=$("cName").value.trim();const kind=$("cKind").value;
    if(!name){toast("Enter a category name.");return;}
    if(categoriesFor(kind).some(c=>c.toLowerCase()===name.toLowerCase())){toast("That category already exists.");return;}
    data.customCategories[kind].push(name);saveData();closeSheet();render();toast("Category added ✓");
  };
}

document.querySelectorAll("[data-nav]").forEach(b=>b.onclick=()=>{currentView=b.dataset.nav;render();});
$("fab").onclick=()=>openTxSheet(null);
$("prevMonth").onclick=()=>{currentMonth=shiftMonth(currentMonth,-1);render();};
$("nextMonth").onclick=()=>{currentMonth=shiftMonth(currentMonth,1);render();};
$("sheetClose").onclick=closeSheet;
$("sheetBackdrop").addEventListener("click",e=>{if(e.target===$("sheetBackdrop"))closeSheet();});
$("importFile").addEventListener("change",e=>{
  const f=e.target.files[0];if(!f)return;
  f.text().then(t=>window.__importData(t));e.target.value="";
});
loadData();
render();
}
