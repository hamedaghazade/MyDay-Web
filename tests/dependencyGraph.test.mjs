import test from "node:test";
import assert from "node:assert/strict";
import {sanitizeBlockedBy,wouldCreateDependencyCycle,unresolvedBlockers} from "../src/dependencyGraph.mjs";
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
import { isTaskCompletedForOccurrence } from "../src/taskCompletionState.mjs";

test("after-completion recurring task uses its task document completion flag",()=>{
 const task={id:"after_1",recurrence:"DAILY",recurrenceMode:"AFTER_COMPLETION",completed:true};
 assert.equal(isTaskCompletedForOccurrence(task,{},"2026-12-27"),true);
 assert.equal(isTaskCompletedForOccurrence({...task,completed:false},{},"2026-12-27"),false);
});
test("fixed recurring task uses the canonical occurrence completion record",()=>{
 const task={id:"fixed_1",recurrence:"DAILY",recurrenceMode:"FIXED",completed:false};
 assert.equal(isTaskCompletedForOccurrence(task,{"fixed_1_2026-12-27":true},"2026-12-27"),true);
 assert.equal(isTaskCompletedForOccurrence(task,{},"2026-12-27"),false);
});
test("non-recurring task uses its task document completion flag",()=>{
 const task={id:"single_1",recurrence:"NONE",completed:true};
 assert.equal(isTaskCompletedForOccurrence(task,{},"2026-12-27"),true);
});
