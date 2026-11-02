import { IconSymbol } from '@/components/ui/icon-symbol';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface ChartData {
  label: string;
  value: number;
  color: string;
}

interface ProgressData {
  week: string;
  completed: number;
  total: number;
  percentage: number;
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    flex: 1,
  },
  gradient: { flex: 1 },
  content: {
    padding: 20,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#11181C',
    letterSpacing: -0.8,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 11,
    color: '#4B5563',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  chartContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  chartTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 16,
  },
  barChartContainer: {
    height: 200,
    marginBottom: 16,
  },
  barItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  barLabel: {
    width: 80,
    fontSize: 11,
    color: '#4B5563',
  },
  barTrack: {
    flex: 1,
    height: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
    marginLeft: 12,
  },
  barFill: {
    height: '100%',
    borderRadius: 12,
  },
  barValue: {
    fontSize: 11,
    color: '#11181C',
    fontWeight: '600',
    marginLeft: 8,
    minWidth: 40,
    textAlign: 'right',
  },
  pieChartContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  pieChart: {
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  legendContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 16,
    marginBottom: 8,
  },
  legendColor: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 6,
  },
  legendText: {
    fontSize: 11,
    color: '#4B5563',
  },
  progressContainer: {
    marginBottom: 20,
  },
  progressItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  progressTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
  },
  progressPercentage: {
    fontSize: 14,
    color: '#0F766E',
    fontWeight: 'bold',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  statCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    width: (Dimensions.get('window').width - 60) / 2,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#0F766E',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 11,
    color: '#4B5563',
  },
  insightCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#14B8A6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  insightTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 8,
  },
  insightText: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 20,
  },
  actionButton: {
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    marginTop: 12,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});

export function AIChartsInterface() {
  const [selectedChart, setSelectedChart] = useState<'overview' | 'progress' | 'distribution'>('overview');

  // Mock data for charts
  const readingProgress: ProgressData[] = [
    { week: 'Week 1', completed: 8, total: 10, percentage: 80 },
    { week: 'Week 2', completed: 12, total: 15, percentage: 80 },
    { week: 'Week 3', completed: 6, total: 12, percentage: 50 },
    { week: 'Week 4', completed: 15, total: 18, percentage: 83 },
  ];

  const subjectDistribution: ChartData[] = [
    { label: 'Mathematics', value: 35, color: '#3b82f6' },
    { label: 'Physics', value: 28, color: '#0F766E' },
    { label: 'Chemistry', value: 22, color: '#f59e0b' },
    { label: 'Biology', value: 15, color: '#ef4444' },
  ];

  const studyTimeData: ChartData[] = [
    { label: 'Mon', value: 4.5, color: '#e94560' },
    { label: 'Tue', value: 3.2, color: '#e94560' },
    { label: 'Wed', value: 5.8, color: '#e94560' },
    { label: 'Thu', value: 2.1, color: '#e94560' },
    { label: 'Fri', value: 6.3, color: '#e94560' },
    { label: 'Sat', value: 7.2, color: '#e94560' },
    { label: 'Sun', value: 4.8, color: '#e94560' },
  ];

  const renderBarChart = (data: ProgressData[], title: string) => (
    <View style={styles.chartContainer}>
      <Text style={styles.chartTitle}>{title}</Text>
      <View style={styles.barChartContainer}>
        {data.map((item, index) => (
          <View key={index} style={styles.barItem}>
            <Text style={styles.barLabel}>{item.week}</Text>
            <View style={styles.barTrack}>
              <View 
                style={[
                  styles.barFill, 
                  { 
                    width: `${item.percentage}%`,
                    backgroundColor: item.percentage >= 80 ? '#14B8A6' : item.percentage >= 50 ? '#f59e0b' : '#ef4444'
                  }
                ]} 
              />
            </View>
            <Text style={styles.barValue}>{item.percentage}%</Text>
          </View>
        ))}
      </View>
    </View>
  );

  const renderPieChart = (data: ChartData[], title: string) => (
    <View style={styles.chartContainer}>
      <Text style={styles.chartTitle}>{title}</Text>
      <View style={styles.pieChartContainer}>
        <View style={[styles.pieChart, { backgroundColor: '#FFFFFF' }]}>
          <IconSymbol name="chart.pie.fill" size={80} color="#e94560" />
        </View>
        <View style={styles.legendContainer}>
          {data.map((item, index) => (
            <View key={index} style={styles.legendItem}>
              <View style={[styles.legendColor, { backgroundColor: item.color }]} />
              <Text style={styles.legendText}>{item.label} ({item.value})</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );

  const renderProgressCards = () => (
    <View style={styles.progressContainer}>
      <Text style={styles.chartTitle}>Current Week Progress</Text>
      
      <View style={styles.progressItem}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressTitle}>Reading Assignments</Text>
          <Text style={styles.progressPercentage}>75%</Text>
        </View>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: '75%', backgroundColor: '#14B8A6' }]} />
        </View>
      </View>

      <View style={styles.progressItem}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressTitle}>Practice Problems</Text>
          <Text style={styles.progressPercentage}>60%</Text>
        </View>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: '60%', backgroundColor: '#f59e0b' }]} />
        </View>
      </View>

      <View style={styles.progressItem}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressTitle}>Lab Reports</Text>
          <Text style={styles.progressPercentage}>90%</Text>
        </View>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: '90%', backgroundColor: '#14B8A6' }]} />
        </View>
      </View>
    </View>
  );

  const renderStatsGrid = () => (
    <View style={styles.statsGrid}>
      <View style={styles.statCard}>
        <Text style={styles.statValue}>87%</Text>
        <Text style={styles.statLabel}>Overall Progress</Text>
      </View>
      <View style={styles.statCard}>
        <Text style={styles.statValue}>24.5</Text>
        <Text style={styles.statLabel}>Avg. Study Hours/Week</Text>
      </View>
      <View style={styles.statCard}>
        <Text style={styles.statValue}>156</Text>
        <Text style={styles.statLabel}>Total Assignments</Text>
      </View>
      <View style={styles.statCard}>
        <Text style={styles.statValue}>12</Text>
        <Text style={styles.statLabel}>Days Until Finals</Text>
      </View>
    </View>
  );

  const renderAIInsights = () => (
    <View style={styles.chartContainer}>
      <Text style={styles.chartTitle}>AI Insights</Text>
      <View style={styles.insightCard}>
        <Text style={styles.insightTitle}>📊 Performance Trend</Text>
        <Text style={styles.insightText}>
          Your study performance has improved by 23% over the past 4 weeks. 
          Focus on Chemistry to maintain this upward trend.
        </Text>
      </View>
      <View style={styles.insightCard}>
        <Text style={styles.insightTitle}>⏰ Optimal Study Time</Text>
        <Text style={styles.insightText}>
          Based on your performance, Friday and Saturday show the highest retention rates. 
          Consider scheduling difficult topics during these days.
        </Text>
      </View>
      <TouchableOpacity style={styles.actionButton}>
        <Text style={styles.actionButtonText}>Generate Personalized Study Plan</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <ScrollView style={styles.container}>
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
        <View style={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Semestra AI Analytics</Text>
        <Text style={styles.subtitle}>Your personalized learning insights</Text>
      </View>

      {/* Chart Type Selector */}
      <View style={styles.statsGrid}>
        <TouchableOpacity 
          style={[styles.statCard, selectedChart === 'overview' && { borderColor: '#e94560' }]}
          onPress={() => setSelectedChart('overview')}
        >
          <Text style={styles.statValue}>📊</Text>
          <Text style={styles.statLabel}>Overview</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.statCard, selectedChart === 'progress' && { borderColor: '#e94560' }]}
          onPress={() => setSelectedChart('progress')}
        >
          <Text style={styles.statValue}>📈</Text>
          <Text style={styles.statLabel}>Progress</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.statCard, selectedChart === 'distribution' && { borderColor: '#e94560' }]}
          onPress={() => setSelectedChart('distribution')}
        >
          <Text style={styles.statValue}>🎯</Text>
          <Text style={styles.statLabel}>Distribution</Text>
        </TouchableOpacity>
      </View>

      {/* Render Selected Chart */}
      {selectedChart === 'overview' && (
        <>
          {renderStatsGrid()}
          {renderProgressCards()}
          {renderAIInsights()}
        </>
      )}
      
      {selectedChart === 'progress' && (
        <>
          {renderBarChart(readingProgress, 'Weekly Reading Progress')}
          {renderBarChart(studyTimeData.map(item => ({ 
            week: item.label, 
            completed: item.value, 
            total: 8, 
            percentage: (item.value / 8) * 100 
          })), 'Daily Study Hours')}
        </>
      )}
      
      {selectedChart === 'distribution' && (
        <>
          {renderPieChart(subjectDistribution, 'Subject Distribution')}
          {renderPieChart(readingProgress.slice(0, 4).map(item => ({
            label: item.week,
            value: item.completed,
            color: '#e94560'
          })), 'Weekly Completion')}
        </>
      )}
        </View>
      </LinearGradient>
    </ScrollView>
  );
}
