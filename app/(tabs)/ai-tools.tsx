import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { aiTutorTools, AITool, ToolExecution } from '@/lib/ai-tutor-tools';
import { supabase } from '@/lib/supabase-client';
import Svg, { Path, Circle, Polyline, Line } from 'react-native-svg';

// ---------------------------------------------------------------------------
// SVG Icons
// ---------------------------------------------------------------------------

const ChevronLeft = ({ size = 16, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M15 18l-6-6 6-6" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const CheckIcon = ({ size = 10, color = '#000' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M5 12l5 5L19 7" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const ArrowUpRight = ({ size = 14, color = '#4b5563' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M7 17L17 7M17 7H7M17 7v10" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const BarChartIcon = ({ size = 14, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M18 20V10M12 20V4M6 20v-6" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
  </Svg>
);

const ClockIcon = ({ size = 12, color = '#6b7280' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.5} />
    <Path d="M12 7v5l3 3" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

const TerminalIcon = ({ size = 14, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 17l6-6-6-6M12 19h8" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const SparkIcon = ({ size = 14, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"
      stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
  </Svg>
);

const HistoryIcon = ({ size = 14, color = '#10b981' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M3 12a9 9 0 109-9 9 9 0 00-9 9z" stroke={color} strokeWidth={1.5} />
    <Path d="M12 7v5l3 3" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
);

// ---------------------------------------------------------------------------
// Shared sub-components
// ---------------------------------------------------------------------------

const SectionDivider = ({ label }: { label: string }) => (
  <View style={shared.dividerRow}>
    <View style={shared.dividerLine} />
    <Text style={shared.dividerLabel}>{label}</Text>
    <View style={shared.dividerLine} />
  </View>
);

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

export default function AIToolsScreen() {
  const [selectedTool, setSelectedTool] = useState<string | null>(null);
  const [toolHistory, setToolHistory] = useState<ToolExecution[]>([]);
  const [availableTools, setAvailableTools] = useState<AITool[]>([]);
  const [showExamples, setShowExamples] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const loadToolsData = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        setAvailableTools(aiTutorTools.getAllTools());
        setToolHistory(aiTutorTools.getExecutionHistory());
      } catch (error) {
        console.error('[AITools] Error loading tools data:', error);
      }
    };
    loadToolsData();
  }, []);

  const selectTool = (toolCommand: string) => {
    setSelectedTool(toolCommand);
    setShowExamples(true);
  };

  const executeTool = async (toolCommand: string, prompt: string) => {
    try {
      setIsLoading(true);
      const tool = aiTutorTools.getTool(toolCommand);
      if (!tool) return;

      await tool.handler(prompt, {
        unitId: 'demo',
        unitName: 'Demo Unit',
        messages: [],
        userFiles: [],
      });

      setToolHistory(aiTutorTools.getExecutionHistory());
      router.replace({
        pathname: '/(tabs)/ai-tutor',
        params: { tool: toolCommand, prompt },
      });
    } catch (error) {
      console.error(`[AITools] Tool ${toolCommand} failed:`, error);
    } finally {
      setIsLoading(false);
    }
  };

  const toolStats = aiTutorTools.getToolUsageStats();
  const totalUses = Object.values(toolStats).reduce((a, b) => a + b, 0);

  // ── Tool card ──────────────────────────────────────────────────────────────

  const ToolCard = ({ tool }: { tool: AITool }) => {
    const isSelected = selectedTool === tool.command;

    return (
      <TouchableOpacity
        style={[styles.toolCard, isSelected && styles.toolCardSelected]}
        onPress={() => {
          // Navigate back to AI tutor with the selected tool
          console.log('[AITools] Selected tool:', tool.command);
          router.push({
            pathname: '/(tabs)/ai-tutor',
            params: { selectedTool: tool.command }
          });
        }}
        activeOpacity={0.8}
      >
        {/* Left accent bar */}
        <View style={[styles.toolAccent, isSelected && styles.toolAccentActive]} />

        <View style={styles.toolBody}>
          {/* Top row */}
          <View style={styles.toolTop}>
            <View style={[styles.toolIconBox, isSelected && styles.toolIconBoxSelected]}>
              <SparkIcon size={16} color={isSelected ? '#10b981' : '#374151'} />
            </View>

            <View style={styles.toolMeta}>
              <Text style={[styles.toolTitle, isSelected && styles.toolTitleSelected]}>
                {tool.label}
              </Text>
              <View style={[styles.commandPill, isSelected && styles.commandPillSelected]}>
                <TerminalIcon size={10} color={isSelected ? '#10b981' : '#4b5563'} />
                <Text style={[styles.commandText, isSelected && styles.commandTextSelected]}>
                  {tool.command}
                </Text>
              </View>
            </View>

            {isSelected && (
              <View style={styles.checkBadge}>
                <CheckIcon size={9} color="#000" />
              </View>
            )}
          </View>

          {/* Description */}
          <Text style={styles.toolDesc}>{tool.description}</Text>

          {/* Usage stat if available */}
          {toolStats[tool.command] > 0 && (
            <View style={styles.toolUsageRow}>
              <BarChartIcon size={11} color="#374151" />
              <Text style={styles.toolUsageText}>
                Used {toolStats[tool.command]} time{toolStats[tool.command] !== 1 ? 's' : ''}
              </Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  // ── Example card ───────────────────────────────────────────────────────────

  const ExampleCard = ({ example, toolCommand }: { example: string; toolCommand: string }) => (
    <TouchableOpacity
      style={styles.exampleCard}
      onPress={() => executeTool(toolCommand, example)}
      activeOpacity={0.75}
    >
      <Text style={styles.exampleText} numberOfLines={2}>
        {example.replace(toolCommand + ' ', '')}
      </Text>
      <View style={styles.exampleArrow}>
        <ArrowUpRight size={13} color="#10b981" />
      </View>
    </TouchableOpacity>
  );

  // ── History item ───────────────────────────────────────────────────────────

  const HistoryItem = ({ execution }: { execution: ToolExecution }) => (
    <View style={styles.historyItem}>
      <View style={styles.historyDot} />
      <View style={styles.historyInfo}>
        <Text style={styles.historyTool}>{execution.tool}</Text>
        <View style={styles.historyTimeRow}>
          <ClockIcon size={10} color="#374151" />
          <Text style={styles.historyTime}>
            {new Date(execution.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
      </View>
    </View>
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ChevronLeft size={16} color="#10b981" />
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>SEMESTRA</Text>
          <Text style={styles.headerTitle}>AI Tools</Text>
          <Text style={styles.headerSubtitle}>Choose your AI assistant mode</Text>
        </View>

        {/* Total uses badge */}
        {totalUses > 0 && (
          <View style={styles.totalBadge}>
            <Text style={styles.totalBadgeNum}>{totalUses}</Text>
            <Text style={styles.totalBadgeLabel}>uses</Text>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >

        {/* ── Stats strip ── */}
        {Object.keys(toolStats).length > 0 && (
          <>
            <SectionDivider label="USAGE" />
            <View style={styles.statsStrip}>
              {Object.entries(toolStats).map(([tool, count]) => (
                <View key={tool} style={styles.statBlock}>
                  <Text style={styles.statCount}>{count}</Text>
                  <Text style={styles.statTool} numberOfLines={1}>
                    {tool.replace('/', '')}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}

        {/* ── Tools ── */}
        <SectionDivider label={`TOOLS · ${availableTools.length}`} />
        <View style={styles.toolsList}>
          {availableTools.map((tool) => (
            <ToolCard key={tool.command} tool={tool} />
          ))}
        </View>

        {/* ── Examples ── */}
        {selectedTool && showExamples && (
          <>
            <SectionDivider label="EXAMPLES" />
            <View style={styles.examplesList}>
              {aiTutorTools.getTool(selectedTool)?.examples?.slice(0, 4).map((ex, i) => (
                <ExampleCard key={i} example={ex} toolCommand={selectedTool} />
              ))}
            </View>
          </>
        )}

        {/* ── History ── */}
        {toolHistory.length > 0 && (
          <>
            <SectionDivider label="RECENT ACTIVITY" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.historyScroll}
            >
              {toolHistory.slice(0, 10).map((execution) => (
                <HistoryItem key={execution.id} execution={execution} />
              ))}
            </ScrollView>
          </>
        )}

      </ScrollView>

      {/* ── Loading overlay ── */}
      {isLoading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#10b981" />
          <Text style={styles.loadingText}>Processing...</Text>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Shared tokens
// ---------------------------------------------------------------------------

const shared = StyleSheet.create({
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
    marginTop: 4,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#141414',
  },
  dividerLabel: {
    fontSize: 10,
    color: '#374151',
    letterSpacing: 1.5,
    fontWeight: '600',
  },
});

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#111',
    gap: 14,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  headerText: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    fontSize: 10,
    color: '#10b981',
    letterSpacing: 3,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '500',
    color: '#fff',
    lineHeight: 26,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#4b5563',
  },
  totalBadge: {
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1f1f1f',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 2,
  },
  totalBadgeNum: {
    fontSize: 16,
    fontWeight: '600',
    color: '#10b981',
    lineHeight: 20,
  },
  totalBadgeLabel: {
    fontSize: 9,
    color: '#374151',
    letterSpacing: 1,
    fontWeight: '600',
    textTransform: 'uppercase',
  },

  // Scroll
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 60,
  },

  // Stats strip
  statsStrip: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 28,
  },
  statBlock: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRightWidth: 1,
    borderRightColor: '#1a1a1a',
  },
  statCount: {
    fontSize: 20,
    fontWeight: '600',
    color: '#10b981',
    marginBottom: 2,
  },
  statTool: {
    fontSize: 10,
    color: '#374151',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },

  // Tool list
  toolsList: {
    gap: 10,
    marginBottom: 28,
  },

  // Tool card
  toolCard: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#0a0a0a',
  },
  toolCardSelected: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.03)',
  },
  toolAccent: {
    width: 3,
    backgroundColor: '#1a1a1a',
  },
  toolAccentActive: {
    backgroundColor: '#10b981',
  },
  toolBody: {
    flex: 1,
    padding: 16,
    gap: 10,
  },
  toolTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toolIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#111',
    borderWidth: 1,
    borderColor: '#1f1f1f',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  toolIconBoxSelected: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: 'rgba(16,185,129,0.25)',
  },
  toolMeta: {
    flex: 1,
    gap: 5,
  },
  toolTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: '#9ca3af',
  },
  toolTitleSelected: {
    color: '#fff',
  },
  commandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: '#111',
    borderWidth: 1,
    borderColor: '#1f1f1f',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  commandPillSelected: {
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderColor: 'rgba(16,185,129,0.2)',
  },
  commandText: {
    fontSize: 11,
    color: '#4b5563',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
  },
  commandTextSelected: {
    color: '#10b981',
  },
  checkBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  toolDesc: {
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 18,
  },
  toolUsageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  toolUsageText: {
    fontSize: 11,
    color: '#374151',
  },

  // Examples
  examplesList: {
    gap: 8,
    marginBottom: 28,
  },
  exampleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 8,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  exampleText: {
    flex: 1,
    fontSize: 13,
    color: '#9ca3af',
    lineHeight: 18,
  },
  exampleArrow: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  // History
  historyScroll: {
    marginBottom: 28,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginRight: 10,
    minWidth: 130,
  },
  historyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
    flexShrink: 0,
  },
  historyInfo: {
    flex: 1,
    gap: 4,
  },
  historyTool: {
    fontSize: 12,
    color: '#9ca3af',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    fontWeight: '500',
  },
  historyTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  historyTime: {
    fontSize: 10,
    color: '#374151',
  },

  // Loading
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#6b7280',
  },
});