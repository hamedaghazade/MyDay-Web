import test from "node:test";
import assert from "node:assert/strict";
import {sanitizeBlockedBy,wouldCreateDependencyCycle,unresolvedBlockers} from "../dist/dependencyGraph.js";
test("sanitizes self, blanks and duplicate blockers",()=>assert.deepEqual(sanitizeBlockedBy("a",["a"," b ","b","","c"]),["b","c"]));
test("detects self-dependency and indirect cycles",()=>{
 const tasks=[{id:"a",blockedBy:[],completed:false},{id:"b",blockedBy:["a"],completed:false}];
 assert.equal(wouldCreateDependencyCycle("a",["b"],tasks),true);
 assert.equal(wouldCreateDependencyCycle("a",["a"],tasks),true);
 assert.equal(wouldCreateDependencyCycle("a",["c"],tasks),false);
});
test("returns only unresolved existing prerequisites",()=>{
 const tasks=[{id:"a",completed:false},{id:"b",completed:true}];
 assert.deepEqual(unresolvedBlockers({id:"c",blockedBy:["a","b","missing"],completed:false},tasks).map(x=>x.id),["a"]);
});
