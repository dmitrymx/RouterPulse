import {test} from "node:test";
import assert from "node:assert/strict";
import {flowKey,route} from "../src/routes.ts";

const flow = {source_ip:"192.168.10.1",src_port:"38400",dst_port:"1248",dst_ip:"203.0.113.1",network:"udp"};
test("only identical endpoints and protocol match",()=>{
  assert.equal(flowKey(flow),flowKey({...flow,network:"UDP"}));
  for (const [k,v] of Object.entries(flow)) {
    assert.notEqual(flowKey(flow),flowKey({...flow,[k]:v+"1"}));
    assert.equal(flowKey({...flow,[k]:""}),"");
  }
});
test("use outbound type, never infer VPN from an arbitrary chain",()=>{
  const classify=(chains,type)=>route({chains},{nodes:{[chains[0]]:{proxy_type:type}}});
  assert.equal(classify(["node","Direct group"],"VLESS"),"VPN");
  assert.equal(classify(["node"],"Direct"),"Direct");
  assert.equal(classify(["node"],"Reject"),"Блок");
  assert.equal(classify(["undirected"],"Other"),"Неизвестно");
  assert.equal(route({chains:[]},null),"Неизвестно");
});
