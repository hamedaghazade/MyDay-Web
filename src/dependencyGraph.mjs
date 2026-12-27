export type DependencyTask = {id:string;blockedBy?:string[];completed:boolean};
export const MAX_BLOCKERS=10;
export function sanitizeBlockedBy(taskId:string,raw:string[]):string[] {
  return [...new Set(raw.map(x=>x.trim()).filter(x=>x&&x!==taskId))].slice(0,MAX_BLOCKERS);
}
export function wouldCreateDependencyCycle(taskId:string,proposed:string[],tasks:DependencyTask[]):boolean {
  if(!taskId) return false;
  if(proposed.includes(taskId)) return true;
  const graph=new Map(tasks.map(t=>[t.id,t.blockedBy??[]]));
  graph.set(taskId,proposed);
  const visited=new Set<string>(),queue=[...proposed];
  while(queue.length) {
    const current=queue.shift()!;
    if(current===taskId) return true;
    if(visited.has(current)) continue;
    visited.add(current);
    for(const next of graph.get(current)??[]) {
      if(next===taskId) return true;
      if(!visited.has(next)) queue.push(next);
    }
  }
  return false;
}
export function unresolvedBlockers(task:DependencyTask,tasks:DependencyTask[]):DependencyTask[] {
  const byId=new Map(tasks.map(t=>[t.id,t]));
  return (task.blockedBy??[]).map(id=>byId.get(id)).filter((item):item is DependencyTask=>!!item&&!item.completed);
}
