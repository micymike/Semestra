/**
 * Study Planner — persistence layer.
 *
 * Active week plan lives in AsyncStorage so Home / Study Hub
 * can show "what next?" without a network round-trip.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { storage } from '../storage';
import type { WeeklyPlan } from './types';

const ACTIVE_PLAN_KEY = '@semestra_planner_active_plan';
const PLAN_HISTORY_KEY = '@semestra_planner_history';

export async function saveActivePlan(plan: WeeklyPlan): Promise<void> {
  await storage.saveRawData(ACTIVE_PLAN_KEY, plan);
}

export async function loadActivePlan(): Promise<WeeklyPlan | null> {
  try {
    const plan = await storage.getRawData<WeeklyPlan>(ACTIVE_PLAN_KEY);
    if (!plan || !Array.isArray(plan.blocks)) return null;
    return plan;
  } catch {
    return null;
  }
}

export async function clearActivePlan(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ACTIVE_PLAN_KEY);
  } catch {
    // best-effort
  }
}

/** Keep last 8 approved plans for "did I actually follow it?" review. */
export async function archivePlan(plan: WeeklyPlan): Promise<void> {
  try {
    const list = (await storage.getRawData<WeeklyPlan[]>(PLAN_HISTORY_KEY)) || [];
    const next = [plan, ...list.filter((p) => p.id === plan.id)].slice(0, 8);
    await storage.saveRawData(PLAN_HISTORY_KEY, next);
  } catch {
    // history is best-effort
  }
}

export async function loadPlanHistory(): Promise<WeeklyPlan[]> {
  try {
    const list = await storage.getRawData<WeeklyPlan[]>(PLAN_HISTORY_KEY);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
