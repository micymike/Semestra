/**
 * Study Planner — public API barrel.
 */

export * from './types';
export * from './planner-service';
export {
  mergeAiIntoPlan,
  type AICoachOutput,
} from './plan-merge';
export {
  generateWeeklyPlan,
  buildWeekPlan,
} from './planner-ai';
export {
  saveActivePlan,
  loadActivePlan,
  clearActivePlan,
  archivePlan,
  loadPlanHistory,
} from './plan-storage';
export {
  fetchAllPlannerTasks,
  fetchClassTasks,
  fetchPersonalTasks,
  addPersonalTask,
  removePersonalTask,
} from './task-sources';
