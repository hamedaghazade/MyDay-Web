export type DependencyTask = {id:string;title:string;blockedBy?:string[];completed:boolean};
export const MAX_BLOCKERS:number;
export function sanitizeBlockedBy(taskId:string,raw:string[]):string[];
export function wouldCreateDependencyCycle(taskId:string,proposed:string[],tasks:DependencyTask[]):boolean;
export function unresolvedBlockers(task:DependencyTask,tasks:DependencyTask[]):DependencyTask[];
