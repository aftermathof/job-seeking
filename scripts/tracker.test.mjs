import { test } from "node:test";
import assert from "node:assert/strict";
import { flow } from "../apps/flow.ts";
import { today, resultSequence, toggleOffer, toggleRound, validOutcome } from "../apps/tracking.ts";
process.env.NODE_ENV = "test";
const { db, list, save, writeState } =
  await import("../apps/server/src/tracker/store.ts");
test("手动投递和变更阶段只推送本次事件，修改平台不重发，失败保留本地进度", async () => {
  const { sendQueued } = await import("../apps/server/src/tracker/notify.ts");
  const messages = [];
  const deliver = async message => { messages.push(message); };
  writeState("notify", "on");
  try {
    const initial = save({ company: "测试公司", position: "运营", platform: "官网" });
    const id = initial.id;
    assert.equal(await sendQueued(initial.notificationId, deliver), true);
    assert.equal(await sendQueued(initial.notificationId, deliver), false);
    assert.equal(save({id, platform: "实习僧"}).notificationId, undefined);
    const next = save({ id, stage: "interview" });
    assert.equal(await sendQueued(next.notificationId, deliver), true);
    assert.equal(save({id, stage: "interview"}).notificationId, undefined);
    assert.deepEqual(messages, [
      "官网 测试公司-运营 已投递 " + today(),
      "实习僧 测试公司-运营 面试 " + today(),
    ]);
    const final = save({ id, stage: "offer" });
    assert.equal(await sendQueued(final.notificationId, async () => { throw Error(); }), false);
    assert.equal(list().rows.find(r => r.id === id).stage, "offer");
  } finally {
    writeState("notify", "off");
  }
});
test("全部在册岗位计入投递，右侧进度和历史不影响看板", () => {
  const rows = ["pending_confirm","applied","assessed","interview","offer","withdrawn","rejected"]
    .map((stage, id) => ({id,stage,outcome:"",history:[{stage:"offer"}]}));
  const chart = flow(rows);
  assert.deepEqual(chart.ids.get("applied"),rows.map(r => r.id));
  assert.equal(chart.edges.length,0);
  assert.equal(chart.ids.get("offer").length,0);
});
test("各轮通过进入下一轮，失败从对应轮次流向已挂，三面过不自动计 Offer", () => {
  const rows = ["","F","P","PF","PP","PPF","PPP","PPPO"].map((outcome,id)=>({id,outcome}));
  const {ids,edges,columns} = flow(rows);
  assert.deepEqual([...ids.values()].map(group => group.length),[8,7,6,4,3,1]);
  assert.deepEqual(Object.fromEntries(edges.map(e => [e.key,e.ids])), {
    "applied/first":[1,2,3,4,5,6,7], "first/rejected":[1], "first/second":[2,3,4,5,6,7],
    "second/rejected":[3], "second/third":[4,5,6,7], "third/rejected":[5], "third/offer":[7]
  });
  for (const node of columns.flat()) {
    const incoming = edges.filter(e => e.to===node).flatMap(e => e.ids);
    if(node.depth) assert.deepEqual(incoming.sort(),[...node.ids].sort());
    const outgoing = edges.filter(e => e.from===node).flatMap(e => e.ids);
    assert.equal(outgoing.length, new Set(outgoing).size);
  }
});
test("每轮互斥，撤销前序结果同步清除后续结果", () => {
  assert.equal(toggleRound("",3,"F"),"PPF");
  assert.equal(toggleRound("PPF",3,"P"),"PPP");
  assert.equal(toggleRound("PPPO",2,"F"),"PF");
  assert.equal(toggleRound("PPPO",0,"P"),"");
  assert.equal(toggleOffer("PPPO"),"PPP");
  assert.equal(toggleOffer("PPP"),"PPPO");
  for (const bad of ["PFO","FO","PPPF","FP","PPPP",null,5]) assert.equal(validOutcome(bad),false);
});
test("简历独立分流，撤销面试保留简历，旧的一面挂仍计入一面", () => {
  const passed = toggleRound("", 0, "P");
  const failed = toggleRound(passed, 0, "F");
  assert.equal(passed, "R");
  assert.equal(failed, "X");
  assert.equal(toggleRound(failed, 0, "F"), "");
  assert.equal(toggleRound("F", 1, "F"), passed);
  assert.equal(toggleRound(passed, 1, "P"), "P");
  assert.equal(toggleRound(passed, 1, "F"), "F");
  assert.equal(toggleRound("PPPO", 0, "F"), failed);
  assert.equal(toggleOffer("F"), "RO");
  assert.equal(toggleOffer("RO"), passed);
  assert.equal(resultSequence("PF"), "PPF");
  for (const code of ["XO","RF","RP","XF"]) assert.equal(validOutcome(code),false);
  const {ids,edges}=flow([failed,passed,"F","P","PF","PP","PPF","PPP","PPPO"].map((outcome,id)=>({id,outcome,stage:"offer"})));
  assert.deepEqual(ids.get("first"),[1,2,3,4,5,6,7,8]);
  assert.deepEqual(ids.get("rejected"),[0,2,4,6]);
  assert.deepEqual(ids.get("offer"),[8]);
  assert.deepEqual(edges.filter(e=>e.to.stage==="rejected").map(e=>[e.key,e.ids]),[
    ["applied/rejected",[0]],["first/rejected",[2]],["second/rejected",[4]],["third/rejected",[6]]
  ]);
});
test("直接或提前收到 Offer 不虚构额外轮次", () => {
  const {ids}=flow([{id:1,outcome:"O"},{id:2,outcome:"PO"},{id:3,outcome:"PPO"}]);
  assert.deepEqual(ids.get("offer"),[1,2,3]);
  assert.deepEqual(ids.get("first"),[2,3]);
  assert.deepEqual(ids.get("second"),[3]);
  assert.deepEqual(ids.get("third"),[]);
});
test("面试结果独立持久化，保留进度、日期、历史和飞书队列", async () => {
  const {setOutcome}=await import("../apps/server/src/tracker/store.ts");
  const row=save({company:"轮次测试",position:"岗位",stage:"applied"});
  const read=()=>list().rows.find(r=>r.id===row.id);
  const count=()=>db.prepare("SELECT COUNT(*) n FROM notify_logs").get().n;
  const before=count();
  assert.equal(read().outcome,"");
  assert.equal(setOutcome(row.id,"","X"),1);
  assert.equal(read().outcome,"X");
  assert.equal(setOutcome(row.id,"X","R"),1);
  assert.equal(read().outcome,"R");
  assert.equal(setOutcome(row.id,"R","PF"),1);
  assert.equal(setOutcome(row.id,"","O"),0);
  assert.throws(()=>setOutcome(row.id,"PF","FF"));
  assert.equal(read().stage,"applied");
  assert.equal(read().date,row.date);
  assert.deepEqual(read().history,row.history);
  assert.equal(count(),before);
  save({id:row.id,stage:"offer"});
  assert.equal(read().outcome,"PF");
  assert.equal(flow([read()]).ids.get("offer").length,0);
  assert.equal(setOutcome(row.id,"PF",""),1);
  assert.equal(read().outcome,"");
});
test("官网可手动登记测评进度，不影响面试结果", () => {
  const company = "样例科技", position = "海外运营";
  const row = save({ company, position, platform: "官网", stage: "oa_hr" });
  save({ id: row.id, stage: "assessed" });
  const saved = list().rows.find(r => r.id === row.id);
  assert.equal(saved.stage, "assessed");
  assert.equal(saved.outcome, "");
});
test("DDL 独立保存到分钟，不改变原进度、日期或通知队列", async () => {
  const { setDeadline } = await import("../apps/server/src/tracker/store.ts");
  const { deadlineLabel } = await import("../apps/tracking.ts");
  const row = save({company:"测试DDL",position:"分析",date:"2026-03-02"});
  const read = () => list().rows.find(r => r.id === row.id);
  const deadline = "2026-11-01T19:30";
  const count = () => db.prepare("SELECT COUNT(*) n FROM notify_logs").get().n;
  const before = count();
  assert.equal(row.deadline, "");
  assert.equal(setDeadline(row.id, "", deadline), 1);
  assert.equal(deadlineLabel(read().deadline), "11.1 - 19:30");
  assert.equal(read().date, row.date);
  assert.deepEqual(read().history, row.history);
  assert.equal(count(), before);
  assert.equal(setDeadline(row.id, "", ""), 0);
  for (const invalid of ["2026-02-29T19:30", "2026-11-01T24:00", "2026-11-01T10:60"])
    assert.throws(() => setDeadline(row.id, deadline, invalid));
  assert.equal(save({id:row.id, stage:"interview"}).deadline, deadline);
  assert.equal(setDeadline(row.id, deadline, ""), 1);
  assert.equal(read().deadline, "");
  const leap = save({ company:"跨年", position:"产品", deadline:"2028-02-29T09:05" });
  assert.equal(deadlineLabel(leap.deadline), "2.29 - 09:05");
});
test("拒绝危险链接与无效日期", () => {
  const row = { company: "样例", position: "岗位" };
  for (const field of [
    { date: "2026-02-30" },
    { url: "javascript:void(0)" },
    { stage: "__proto__" },
  ])
    assert.throws(() => save({ ...row, ...field }));
});

test("权重按比例折算，缺失维度不当成零", async () => {
  const { weighted } = await import("../apps/tracking.ts");
  const ratings = { 1: [9, 6, null, 10] };
  assert.equal(weighted({ weights: [1, 1, 1, 1], ratings }, 1), null);
  assert.equal(weighted({ weights: [2, 1, 0, 0], ratings }, 1), 8);
});
