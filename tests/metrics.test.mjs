import {test} from "node:test";
import assert from "node:assert/strict";
import {record,delta,summarize,escapeWifi} from "../src/metrics.ts";
test("WAN counter reset",()=>{
 assert.equal(delta(123,456),333);
 assert.equal(delta(456,123),0);
});
test("merge observations but keep separate failures",()=>{
 const p={t:61000,rx:12,tx:2,count:1,fail:0,temp:31,ram:55,load:0.1};
 const r=record([p],{...p,t:62000,rx:0,tx:0,count:0,fail:1});
 assert.deepEqual([r.length,r[0].rx,r[0].count,r[0].fail],[1,12,1,1]);
 assert.equal(record(r,{...p,t:p.t+31*86400000}).length,1)
});
test("exclude SSH errors from packet loss and weight averages by replies",()=>{
 const rows=[{sent:5,received:4,avg:15,max:20},{sent:5,received:1,avg:40,max:40},{sent:0,received:0,avg:0,max:0}];
 assert.deepEqual(summarize(rows),{sent:10,received:5,avg:20,max:40,loss:50,errors:1});
 assert.equal(summarize([]).loss,null);
 assert.equal(summarize([{sent:5,received:0,avg:0,max:0}]).avg,null);
});
test("Wi-Fi QR delimiters",()=>{
 assert.equal(escapeWifi("a;b:c,d"),"a\\;b\\:c\\,d")
});
