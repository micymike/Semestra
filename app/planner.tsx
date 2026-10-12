/**
 * Study Planner screen — weekly plan from class + personal work.
 *
 * Flow: load tasks → AI proposes draft → student approves → track blocks.
 * AI never auto-ships a plan; approval is always required.
 */

import { IconSymbol } from '@/components/ui/icon-symbol';
import {
  addPersonalTask,
  approvePlan,
  buildWeekPlan,
  cancelAllPlanNotifications,
  cancelBlockNotification,
  completeBlock,
  fetchAllPlannerTasks,
  formatDuration,
  groupPlanByDay,
  loadActivePlan,
  planStats,
  removePersonalTask,
  replanMissedBlocks,
  saveActivePlan,
  schedulePlanNotifications,
  skipBlock,
} from '@/lib/planner';
import type { PlanBlock, PlannerTask, TaskPriority, WeeklyPlan } from '@/lib/planner/types';
import {
  ensureAgentNotificationSetup,
  getDayPlan,
  handleUserText,
  loadChat,
  loadPendingTurns,
  loadReminders,
  setChat as persistChat,
  type ChatMessage,
  type DayPlan,
  type ReminderCommand,
  formatLocalDay,
} from '@/lib/agent';
import { flushPendingAgentTurns } from '@/lib/agent/notification-actions';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const EM = '#10b981';

const KIND_LABEL: Record<PlanBlock['kind'], string> = {
  class: 'CLASS',
  study: 'STUDY',
  assignment: 'ASSIGN',
  exam: 'EXAM',
  personal: 'PERSONAL',
  review: 'REVIEW',
  break: 'BREAK',
};

const KIND_TINT: Record<PlanBlock['kind'], string> = {
  class: '#3b82f6',
  study: '#a78bfa',
  assignment: '#f59e0b',
  exam: '#ef4444',
  personal: '#10b981',
  review: '#8b5cf6',
  break: '#6b7280',
};

function priorityDot(p: TaskPriority): string {
  if (p === 'high') return '#ef4444';
  if (p === 'medium') return '#f59e0b';
  return '#6b7280';
}

export default function PlannerScreen() {
  const params = useLocalSearchParams<{ autogenerate?: string }>();
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [showPersonalForm, setShowPersonalForm] = useState(false);
  const [personalTitle, setPersonalTitle] = useState('');
  const [personalMinutes, setPersonalMinutes] = useState('60');
  const [personalDue, setPersonalDue] = useState('');
  const [autogenDone, setAutogenDone] = useState(false);

  // Local-first AI chat (text → LLM tool calls)
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const sendBusyRef = useRef(false);
  const [dayPlan, setDayPlan] = useState<DayPlan | null>(null);
  const [reminders, setReminders] = useState<ReminderCommand[]>([]);

  const persist = useCallback(async (next: WeeklyPlan) => {
    setPlan(next);
    await saveActivePlan(next);
  }, []);

  const refreshAgent = useCallback(async () => {
    try {
      await ensureAgentNotificationSetup();
      const pending = await loadPendingTurns();
      if (pending.length) {
        await flushPendingAgentTurns(pending);
      }
      const [messages, day, rems] = await Promise.all([
        loadChat(),
        getDayPlan(formatLocalDay()),
        loadReminders(),
      ]);
      setChat(messages);
      setDayPlan(day);
      setReminders(
        rems
          .filter((r) => r.status !== 'done')
          .sort((a, b) => (a.fireAt < b.fireAt ? -1 : 1))
          .slice(0, 8),
      );
    } catch (err) {
      console.warn('[planner] agent refresh failed', err);
    }
  }, []);

  const generate = useCallback(
    async (opts?: { enhanceWithAi?: boolean }) => {
      setGenerating(true);
      try {
        await cancelAllPlanNotifications();
        const list = await fetchAllPlannerTasks(21);
        setTasks(list);
        const next = await buildWeekPlan({
          tasks: list,
          enhanceWithAi: opts?.enhanceWithAi !== false,
        });
        await persist(next);
      } catch (err) {
        console.warn('[planner] generate failed', err);
        Alert.alert('Plan failed', 'Could not build a plan right now. Try again.');
      } finally {
        setGenerating(false);
      }
    },
    [persist],
  );

  const sendChat = useCallback(
    async (raw?: unknown) => {
      // Enter / onPress / onSubmitEditing can race — ref blocks double-send
      if (sendBusyRef.current) return;
      const source = typeof raw === 'string' ? raw : chatInput;
      const text = source.replace(/\n/g, ' ').trim();
      if (!text || chatBusy) return;
      sendBusyRef.current = true;
      setChatInput('');
      setChatBusy(true);
      try {
        const result = await handleUserText(text, {
          history: chat,
          openWeekPlan: () => generate(),
        });
        setChat(result.chat);
        await persistChat(result.chat);
        await refreshAgent();
      } catch (err) {
        console.warn('[planner] chat failed', err);
        Alert.alert('AI unavailable', 'Could not reach the model. Your text was not lost — try again.');
        setChatInput(text);
      } finally {
        sendBusyRef.current = false;
        setChatBusy(false);
      }
    },
    [chat, chatBusy, chatInput, generate, refreshAgent],
  );

  const refreshTasks = useCallback(async () => {
    const list = await fetchAllPlannerTasks(21);
    setTasks(list);
    return list;
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          const [active, list] = await Promise.all([loadActivePlan(), fetchAllPlannerTasks(21)]);
          if (cancelled) return;
          setPlan(active);
          setTasks(list);
          await refreshAgent();
          if (!active && params.autogenerate && !autogenDone) {
            setAutogenDone(true);
            await generate();
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [params.autogenerate, autogenDone, generate, refreshAgent]),
  );

  const onApprove = async () => {
    if (!plan) return;
    const next = approvePlan(plan);
    await persist(next);
    await schedulePlanNotifications(next);
    Alert.alert('Plan locked in', 'Blocks are active. Miss one? We will replan without the guilt.');
  };

  const onComplete = async (blockId: string) => {
    if (!plan) return;
    await persist(completeBlock(plan, blockId));
    await cancelBlockNotification(blockId);
  };

  const onSkip = async (blockId: string) => {
    if (!plan) return;
    await persist(skipBlock(plan, blockId));
    await cancelBlockNotification(blockId);
  };

  const onReplan = async () => {
    if (!plan) return;
    const next = replanMissedBlocks(plan);
    await persist(next);
    await schedulePlanNotifications(next);
  };

  const onAddPersonal = async () => {
    const title = personalTitle.trim();
    if (!title) return;
    const minutes = Math.max(15, parseInt(personalMinutes, 10) || 60);
    try {
      await addPersonalTask({
        title,
        durationMin: minutes,
        dueDate: personalDue.trim() || undefined,
        priority: 'medium',
      });
      setPersonalTitle('');
      setPersonalDue('');
      setPersonalMinutes('60');
      setShowPersonalForm(false);
      await refreshTasks();
    } catch {
      Alert.alert('Could not save', 'Personal task was not saved.');
    }
  };

  const onRemovePersonal = async (taskId: string) => {
    await removePersonalTask(taskId);
    await refreshTasks();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.center}>
          <ActivityIndicator color={EM} />
          <Text style={styles.muted}>Loading your week…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const stats = plan ? planStats(plan) : null;
  const days = plan ? groupPlanByDay(plan) : [];
  const personalTasks = tasks.filter((t) => t.source === 'personal');
  const classTasks = tasks.filter((t) => t.source !== 'personal');
  const isDraft = plan?.status === 'draft';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)'); }} hitSlop={10}>
          <Ionicons name="chevron-back" size={18} color={EM} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>STUDY PLANNER</Text>
          <Text style={styles.headerTitle}>This week</Text>
        </View>
        <TouchableOpacity
          style={styles.ghostBtn}
          onPress={() => generate()}
          disabled={generating}
          activeOpacity={0.8}
        >
          {generating ? (
            <ActivityIndicator size="small" color={EM} />
          ) : (
            <Text style={styles.ghostBtnText}>{plan ? 'Rebuild' : 'Plan my week'}</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        {/* AI command chat — LLM tool-calling, local persistence */}
        <View style={styles.chatCard}>
          <View style={styles.chatHeader}>
            <Text style={styles.poolTitle}>Ask Semestra AI</Text>
            <Text style={styles.chatHint}>text · reminders · day plan</Text>
          </View>
          {chat.length === 0 && (
            <Text style={styles.dayEmpty}>
              Try: “remind me at 3pm to search for a class” or “plan my day: gym, revise DB, call mum”
            </Text>
          )}
          {chat.slice(-12).map((m) => (
            <View
              key={m.id}
              style={[styles.chatBubble, m.role === 'user' ? styles.chatUser : styles.chatAi]}
            >
              <Text style={m.role === 'user' ? styles.chatUserText : styles.chatAiText}>
                {m.text}
              </Text>
              {m.toolCalls && m.toolCalls.length > 0 && (
                <Text style={styles.chatTools}>
                  {m.toolCalls.map((t) => t.name).join(' · ')}
                </Text>
              )}
            </View>
          ))}
          <View style={styles.chatRow}>
            <TextInput
              style={styles.chatInput}
              placeholder="Tell the AI what to schedule… (Enter to send)"
              placeholderTextColor="#4b5563"
              value={chatInput}
              editable={!chatBusy}
              multiline
              blurOnSubmit={false}
              onSubmitEditing={() => sendChat()}
              onKeyPress={({ nativeEvent }) => {
                if (nativeEvent.key === 'Enter') {
                  sendChat();
                }
              }}
              onChangeText={(value) => {
                // Multiline inserts \n on Enter — send instead of stacking newlines
                if (value.includes('\n')) {
                  const body = value.replace(/\n/g, ' ');
                  void sendChat(body);
                  return;
                }
                setChatInput(value);
              }}
            />
            <TouchableOpacity
              style={[styles.chatSend, chatBusy && styles.chatSendDisabled]}
              onPress={() => sendChat()}
              disabled={chatBusy || !chatInput.trim()}
              activeOpacity={0.85}
            >
              {chatBusy ? (
                <ActivityIndicator size="small" color="#042f1e" />
              ) : (
                <Ionicons name="send" size={16} color="#042f1e" />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Today's plan (from LLM tools) */}
        {dayPlan && dayPlan.items.length > 0 && (
          <View style={styles.dayCard}>
            <View style={styles.dayHeader}>
              <View>
                <Text style={styles.dayLabel}>Today</Text>
                <Text style={styles.dayDate}>
                  {dayPlan.date} · rev {dayPlan.revision} · {dayPlan.status}
                </Text>
              </View>
              <Text style={styles.dayTotal}>
                {dayPlan.items.filter((i) => i.status === 'done').length}/{dayPlan.items.length}
              </Text>
            </View>
            {dayPlan.summary ? <Text style={styles.summaryText}>{dayPlan.summary}</Text> : null}
            {dayPlan.items.map((item) => (
              <View key={item.id} style={[styles.blockRow, item.status === 'done' && styles.blockDone]}>
                <View
                  style={[
                    styles.kindBar,
                    { backgroundColor: item.status === 'done' ? '#10b981' : '#f59e0b' },
                  ]}
                />
                <View style={styles.blockBody}>
                  <Text style={styles.blockMetaLine}>
                    {item.start ? `${item.start} · ` : ''}
                    {item.durationMin ? `${item.durationMin}m · ` : ''}
                    {item.status.toUpperCase()}
                  </Text>
                  <Text style={[styles.blockTitle, item.status === 'done' && styles.strike]}>
                    {item.title}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Upcoming agent reminders */}
        {reminders.length > 0 && (
          <View style={styles.poolCard}>
            <Text style={styles.poolTitle}>Reminders</Text>
            {reminders.map((r) => (
              <View key={r.id} style={styles.taskRow}>
                <View style={styles.taskInfo}>
                  <Text style={styles.taskTitle} numberOfLines={1}>
                    {r.text}
                  </Text>
                  <Text style={styles.taskMeta}>
                    {new Date(r.fireAt).toLocaleString()} · {r.status}
                    {r.lastReply ? ` · reply: ${r.lastReply}` : ''}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {!plan && !generating && (
          <View style={styles.emptyCard}>
            <IconSymbol name="calendar.badge.exclamationmark" size={36} color={EM} />
            <Text style={styles.emptyTitle}>No plan yet</Text>
            <Text style={styles.emptyBody}>
              Pull your deadlines and personal tasks into one week view. You approve every block —
              nothing runs on autopilot.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => generate()} activeOpacity={0.85}>
              <Text style={styles.primaryBtnText}>Build my week</Text>
            </TouchableOpacity>
          </View>
        )}

        {plan && (
          <>
            <View style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <Text style={styles.summaryRange}>
                  {plan.weekStart} → {plan.weekEnd}
                </Text>
                <View style={[styles.statusPill, isDraft ? styles.statusDraft : styles.statusActive]}>
                  <Text style={styles.statusPillText}>
                    {isDraft ? 'NEEDS APPROVAL' : plan.status.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text style={styles.summaryText}>{plan.summary}</Text>
              {stats && (
                <View style={styles.statRow}>
                  <Stat label="Planned" value={formatDuration(stats.totalMin)} />
                  <Stat label="Done" value={formatDuration(stats.doneMin)} />
                  <Stat label="Class" value={formatDuration(stats.classMin)} />
                  <Stat label="Personal" value={formatDuration(stats.personalMin)} />
                  <Stat label="Complete" value={`${stats.completionPct}%`} />
                </View>
              )}
              <View style={styles.summaryActions}>
                {isDraft && (
                  <TouchableOpacity style={styles.primaryBtn} onPress={onApprove} activeOpacity={0.85}>
                    <Text style={styles.primaryBtnText}>Approve plan</Text>
                  </TouchableOpacity>
                )}
                {!isDraft && (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={onReplan} activeOpacity={0.85}>
                    <Text style={styles.secondaryBtnText}>Replan missed blocks</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => router.push('/study-timer')}
                  activeOpacity={0.85}
                >
                  <Text style={styles.secondaryBtnText}>Open timer</Text>
                </TouchableOpacity>
              </View>
              {plan.source !== 'heuristic' && (
                <Text style={styles.sourceNote}>
                  Titles coached by AI · schedule validated locally · you stay in charge
                </Text>
              )}
            </View>

            {days.map((day) => (
              <View key={day.day} style={styles.dayCard}>
                <View style={styles.dayHeader}>
                  <View>
                    <Text style={styles.dayLabel}>{day.label}</Text>
                    <Text style={styles.dayDate}>{day.dateLabel}</Text>
                  </View>
                  <Text style={styles.dayTotal}>
                    {day.totalMin > 0 ? formatDuration(day.totalMin) : 'open'}
                  </Text>
                </View>
                {day.blocks.length === 0 ? (
                  <Text style={styles.dayEmpty}>Nothing scheduled — buffer intact.</Text>
                ) : (
                  day.blocks.map((block) => (
                    <View
                      key={block.id}
                      style={[
                        styles.blockRow,
                        block.status === 'done' && styles.blockDone,
                        block.status === 'skipped' && styles.blockSkipped,
                      ]}
                    >
                      <View style={[styles.kindBar, { backgroundColor: KIND_TINT[block.kind] }]} />
                      <View style={styles.blockBody}>
                        <View style={styles.blockMeta}>
                          <Text style={[styles.kindLabel, { color: KIND_TINT[block.kind] }]}>
                            {KIND_LABEL[block.kind]}
                          </Text>
                          {block.unitCode ? <Text style={styles.unitCode}>{block.unitCode}</Text> : null}
                          <View style={styles.prioWrap}>
                            <View style={[styles.prioDot, { backgroundColor: priorityDot(block.priority) }]} />
                          </View>
                          <Text style={styles.blockTime}>
                            {block.start}–{block.end} · {block.durationMin}m
                          </Text>
                        </View>
                        <Text style={styles.blockTitle} numberOfLines={2}>
                          {block.title}
                        </Text>
                        <View style={styles.blockActions}>
                          <Text style={styles.blockStatus}>{block.status.toUpperCase()}</Text>
                          {block.status !== 'done' && block.status !== 'skipped' && (
                            <>
                              <TouchableOpacity
                                style={styles.tinyBtn}
                                onPress={() => onComplete(block.id)}
                                hitSlop={6}
                              >
                                <Text style={styles.tinyBtnText}>Done</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.tinyBtn}
                                onPress={() => onSkip(block.id)}
                                hitSlop={6}
                              >
                                <Text style={styles.tinyBtnMuted}>Skip</Text>
                              </TouchableOpacity>
                            </>
                          )}
                        </View>
                      </View>
                    </View>
                  ))
                )}
              </View>
            ))}
          </>
        )}

        {/* Unified task pool */}
        <View style={styles.poolCard}>
          <View style={styles.poolHeader}>
            <Text style={styles.poolTitle}>Task pool</Text>
            <TouchableOpacity onPress={() => setShowPersonalForm((v) => !v)} hitSlop={8}>
              <Text style={styles.poolAction}>+ Personal</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.poolHint}>
            Class + personal land in the same plan. Rebuild after adding work.
          </Text>

          {showPersonalForm && (
            <View style={styles.form}>
              <TextInput
                style={styles.input}
                placeholder="e.g. Gym, side project, family time"
                placeholderTextColor="#4b5563"
                value={personalTitle}
                onChangeText={setPersonalTitle}
              />
              <View style={styles.formRow}>
                <TextInput
                  style={[styles.input, styles.inputNarrow]}
                  placeholder="min"
                  placeholderTextColor="#4b5563"
                  keyboardType="number-pad"
                  value={personalMinutes}
                  onChangeText={setPersonalMinutes}
                />
                <TextInput
                  style={[styles.input, styles.inputWide]}
                  placeholder="due YYYY-MM-DD (optional)"
                  placeholderTextColor="#4b5563"
                  value={personalDue}
                  onChangeText={setPersonalDue}
                />
              </View>
              <TouchableOpacity style={styles.primaryBtn} onPress={onAddPersonal} activeOpacity={0.85}>
                <Text style={styles.primaryBtnText}>Add to pool</Text>
              </TouchableOpacity>
            </View>
          )}

          {classTasks.length === 0 && personalTasks.length === 0 && (
            <Text style={styles.dayEmpty}>No tasks yet — add personal work or open a unit with deadlines.</Text>
          )}
          {classTasks.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
          {personalTasks.map((t) => (
            <TaskRow key={t.id} task={t} onRemove={() => onRemovePersonal(t.id)} />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function TaskRow({ task, onRemove }: { task: PlannerTask; onRemove?: () => void }) {
  return (
    <View style={styles.taskRow}>
      <View style={styles.taskInfo}>
        <Text style={styles.taskTitle} numberOfLines={1}>
          {task.title}
        </Text>
        <Text style={styles.taskMeta}>
          {task.unitCode ? `${task.unitCode} · ` : ''}
          {task.kind}
          {task.dueDate ? ` · due ${task.dueDate.slice(0, 10)}` : ''}
          {' · '}
          {task.durationMin}m
        </Text>
      </View>
      {onRemove ? (
        <TouchableOpacity onPress={onRemove} hitSlop={8}>
          <Ionicons name="close" size={16} color="#6b7280" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  muted: { color: '#6b7280', fontSize: 13 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#111',
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: EM, letterSpacing: 2, fontWeight: '700' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#fff' },
  ghostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    minWidth: 96,
    alignItems: 'center',
  },
  ghostBtnText: { color: EM, fontSize: 12, fontWeight: '700' },
  page: { padding: 16, paddingBottom: 40, gap: 12 },

  emptyCard: {
    borderWidth: 1,
    borderColor: '#161616',
    backgroundColor: '#080808',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  emptyBody: { color: '#9ca3af', fontSize: 13, lineHeight: 19, textAlign: 'center' },

  summaryCard: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.25)',
    backgroundColor: 'rgba(16,185,129,0.04)',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryRange: { color: '#d1d5db', fontSize: 12, fontWeight: '600' },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusDraft: { backgroundColor: 'rgba(245,158,11,0.15)' },
  statusActive: { backgroundColor: 'rgba(16,185,129,0.15)' },
  statusPillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8, color: '#f59e0b' },
  summaryText: { color: '#e5e7eb', fontSize: 13, lineHeight: 19 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    backgroundColor: '#0a0a0a',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 64,
    borderWidth: 1,
    borderColor: '#161616',
  },
  statValue: { color: '#fff', fontSize: 13, fontWeight: '800' },
  statLabel: { color: '#6b7280', fontSize: 9, fontWeight: '600', marginTop: 2 },
  summaryActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sourceNote: { color: '#4b5563', fontSize: 10 },

  primaryBtn: {
    backgroundColor: EM,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#042f1e', fontWeight: '800', fontSize: 13 },
  secondaryBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1f2937',
    backgroundColor: '#0a0a0a',
  },
  secondaryBtnText: { color: '#d1d5db', fontWeight: '700', fontSize: 12 },

  dayCard: {
    borderWidth: 1,
    borderColor: '#141414',
    backgroundColor: '#070707',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dayLabel: { color: '#fff', fontSize: 14, fontWeight: '800' },
  dayDate: { color: '#6b7280', fontSize: 11, marginTop: 1 },
  dayTotal: { color: EM, fontSize: 12, fontWeight: '700' },
  dayEmpty: { color: '#4b5563', fontSize: 12, fontStyle: 'italic', paddingVertical: 4 },

  blockRow: {
    flexDirection: 'row',
    backgroundColor: '#0c0c0c',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#151515',
    marginBottom: 6,
  },
  blockDone: { opacity: 0.55 },
  blockSkipped: { opacity: 0.4 },
  kindBar: { width: 3 },
  blockBody: { flex: 1, padding: 10, gap: 4 },
  blockMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  kindLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  unitCode: { color: '#9ca3af', fontSize: 10, fontWeight: '700' },
  prioWrap: { flexDirection: 'row', alignItems: 'center' },
  prioDot: { width: 6, height: 6, borderRadius: 3 },
  blockTime: { color: '#6b7280', fontSize: 10, marginLeft: 'auto' },
  blockTitle: { color: '#f3f4f6', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  blockActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  blockStatus: { color: '#4b5563', fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  tinyBtn: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tinyBtnText: { color: EM, fontSize: 10, fontWeight: '700' },
  tinyBtnMuted: { color: '#6b7280', fontSize: 10, fontWeight: '700' },

  poolCard: {
    borderWidth: 1,
    borderColor: '#141414',
    backgroundColor: '#070707',
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  poolHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  poolTitle: { color: '#fff', fontSize: 14, fontWeight: '800' },
  poolAction: { color: EM, fontSize: 12, fontWeight: '700' },
  poolHint: { color: '#4b5563', fontSize: 11, marginBottom: 4 },

  chatCard: {
    borderWidth: 1,
    borderColor: '#141414',
    backgroundColor: '#070707',
    borderRadius: 14,
    padding: 14,
    gap: 8,
    marginBottom: 10,
  },
  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  chatHint: { color: '#4b5563', fontSize: 11 },
  chatBubble: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: '92%',
  },
  chatUser: { alignSelf: 'flex-end', backgroundColor: '#064e3b' },
  chatAi: { alignSelf: 'flex-start', backgroundColor: '#111827' },
  chatUserText: { color: '#d1fae5', fontSize: 13, lineHeight: 18 },
  chatAiText: { color: '#e5e7eb', fontSize: 13, lineHeight: 18 },
  chatTools: { color: '#10b981', fontSize: 10, marginTop: 4, fontWeight: '700' },
  chatRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 4 },
  chatInput: {
    flex: 1,
    backgroundColor: '#0c0c0c',
    borderWidth: 1,
    borderColor: '#1f2937',
    borderRadius: 10,
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    maxHeight: 100,
  },
  chatSend: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: EM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatSendDisabled: { opacity: 0.5 },
  blockMetaLine: { color: '#6b7280', fontSize: 11, marginBottom: 2 },
  strike: { textDecorationLine: 'line-through', color: '#6b7280' },
  form: { gap: 8, marginBottom: 6 },
  formRow: { flexDirection: 'row', gap: 8 },
  input: {
    backgroundColor: '#0c0c0c',
    borderWidth: 1,
    borderColor: '#1f2937',
    borderRadius: 10,
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  inputNarrow: { width: 80 },
  inputWide: { flex: 1 },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#121212',
  },
  taskInfo: { flex: 1 },
  taskTitle: { color: '#e5e7eb', fontSize: 13, fontWeight: '600' },
  taskMeta: { color: '#6b7280', fontSize: 11, marginTop: 2 },
});
