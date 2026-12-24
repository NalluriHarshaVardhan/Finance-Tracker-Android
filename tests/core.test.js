// Core logic tests — run with: node tests/core.test.js
const assert = require("assert");
const core = require("../app/src/main/assets/app.js");
const { defaultData, sanitizeData, accountBalance, totalBalance, monthTotals,
        categoryTotals, validateTransaction, formatMoney, toCSV, shiftMonth, isValidDateStr } = core;

let passed = 0;
function check(name, fn) { fn(); passed++; console.log("ok -", name); }

check("default data has Cash and Bank/UPI, no transactions", () => {
  const d = defaultData();
  assert.strictEqual(d.accounts.length, 2);
  assert.strictEqual(d.transactions.length, 0);
  assert.strictEqual(totalBalance(d), 0);
});

check("income, expense and transfer balances", () => {
  const d = defaultData();
  d.accounts[0].opening = 500; // cash
  d.transactions = [
    {id:"1",type:"income",amount:10000,category:"Pocket Money",accountId:"bank",toAccountId:null,date:"2026-12-01",note:"",createdAt:1},
    {id:"2",type:"expense",amount:250,category:"Food",accountId:"bank",toAccountId:null,date:"2026-12-02",note:"Lunch",createdAt:2},
    {id:"3",type:"transfer",amount:1000,category:"Transfer",accountId:"bank",toAccountId:"cash",date:"2026-12-03",note:"",createdAt:3},
    {id:"4",type:"expense",amount:100,category:"Transport",accountId:"cash",toAccountId:null,date:"2026-12-04",note:"",createdAt:4},
  ];
  assert.strictEqual(accountBalance(d,"bank"), 8750);
  assert.strictEqual(accountBalance(d,"cash"), 1400);
  assert.strictEqual(totalBalance(d), 10150);
  const tot = monthTotals(d,"2026-12");
  assert.deepStrictEqual(tot,{income:10000,expense:350,net:9650}); // transfer excluded
  assert.deepStrictEqual(categoryTotals(d,"2026-12","expense"),{Food:250,Transport:100});
  assert.deepStrictEqual(monthTotals(d,"2026-11"),{income:0,expense:0,net:0});
});

check("validation rejects bad transactions", () => {
  const d = defaultData();
  assert.ok(validateTransaction(d,{type:"expense",amount:0,date:"2026-12-01",accountId:"cash"}));
  assert.ok(validateTransaction(d,{type:"expense",amount:-5,date:"2026-12-01",accountId:"cash"}));
  assert.ok(validateTransaction(d,{type:"expense",amount:10,date:"2026-02-30",accountId:"cash"}));
  assert.ok(validateTransaction(d,{type:"expense",amount:10,date:"2026-12-01",accountId:"nope"}));
  assert.ok(validateTransaction(d,{type:"transfer",amount:10,date:"2026-12-01",accountId:"cash",toAccountId:"cash"}));
  assert.strictEqual(validateTransaction(d,{type:"transfer",amount:10,date:"2026-12-01",accountId:"cash",toAccountId:"bank"}),null);
  assert.strictEqual(validateTransaction(d,{type:"income",amount:10.5,date:"2026-12-01",accountId:"bank"}),null);
});

check("sanitize drops junk and keeps good data (backup restore safety)", () => {
  const d = sanitizeData({
    currency:"₹",
    accounts:[{id:"a",name:"SBI",type:"Bank",opening:"2000"},{bad:true}],
    transactions:[
      {id:"1",type:"expense",amount:99.999,category:"Food",accountId:"a",date:"2026-12-01",note:"x"},
      {id:"2",type:"hack",amount:100,category:"Food",accountId:"a",date:"2026-12-01"},
      {id:"3",type:"expense",amount:-100,category:"Food",accountId:"a",date:"2026-12-01"},
      {id:"4",type:"expense",amount:100,category:"Food",accountId:"a",date:"not-a-date"},
    ],
    budgets:{overall:8000,byCategory:{Food:3000,Junk:-1}},
    goals:[{id:"g",name:"Phone",target:15000,saved:2000}],
    recurring:[{id:"r",type:"expense",amount:499,category:"Bills",accountId:"a",day:99,note:"Recharge"}],
  });
  assert.strictEqual(d.accounts.length,1);
  assert.strictEqual(d.transactions.length,1);
  assert.strictEqual(d.transactions[0].amount,100);
  assert.strictEqual(d.budgets.overall,8000);
  assert.deepStrictEqual(d.budgets.byCategory,{Food:3000});
  assert.strictEqual(d.recurring[0].day,28); // clamped
  assert.deepStrictEqual(sanitizeData(null).transactions,[]);
  assert.deepStrictEqual(sanitizeData("garbage").accounts.length,2);
});

check("money formatting uses Indian numbering", () => {
  const d = defaultData();
  assert.strictEqual(formatMoney(d,100000),"₹1,00,000");
  assert.strictEqual(formatMoney(d,1234.5),"₹1,234.50");
  assert.strictEqual(formatMoney(d,-500),"-₹500");
  assert.strictEqual(formatMoney(d,0),"₹0");
});

check("CSV export escapes quotes and commas", () => {
  const d = defaultData();
  d.transactions=[{id:"1",type:"expense",amount:120,category:"Food",accountId:"cash",toAccountId:null,date:"2026-12-01",note:'Tea, "special"',createdAt:1}];
  const csv = toCSV(d);
  assert.ok(csv.startsWith("Date,Type,Category,Account,To Account,Amount,Note"));
  assert.ok(csv.includes('"Tea, ""special"""'));
});

check("month shifting across year boundary", () => {
  assert.strictEqual(shiftMonth("2026-12",1),"2027-01");
  assert.strictEqual(shiftMonth("2026-01",-1),"2025-12");
  assert.ok(isValidDateStr("2028-02-29"));
  assert.ok(!isValidDateStr("2026-02-29"));
});

console.log("\nAll " + passed + " tests passed.");
