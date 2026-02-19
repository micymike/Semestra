import { IconSymbol } from '@/components/ui/icon-symbol';
import React, { useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

interface ReadingItem {
  id: string;
  title: string;
  author: string;
  pages: number;
  priority: 'high' | 'medium' | 'low';
  completed: boolean;
  dueDate: string;
  estimatedTime: string;
  category: 'required' | 'recommended' | 'supplementary';
}

interface AITutorModalProps {
  isVisible: boolean;
  onClose: () => void;
  unitName: string;
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1a1a2e',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#16213e',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#f8fafc',
    fontFamily: 'Georgia',
  },
  closeButton: {
    padding: 8,
  },
  modalBody: {
    flex: 1,
    padding: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
    marginBottom: 16,
  },
  chatContainer: {
    backgroundColor: '#0a0a0f',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  chatInput: {
    backgroundColor: '#16213e',
    borderRadius: 8,
    padding: 12,
    color: '#e8e8e8',
    fontSize: 16,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  sendButton: {
    backgroundColor: '#e94560',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    marginTop: 12,
  },
  sendButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  checklistContainer: {
    marginTop: 20,
  },
  checklistHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressText: {
    color: '#a0a0a0',
    fontSize: 14,
  },
  progressBar: {
    flex: 1,
    height: 8,
    backgroundColor: '#16213e',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#10b981',
    borderRadius: 4,
  },
  readingItem: {
    backgroundColor: '#16213e',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#e94560',
  },
  readingItemCompleted: {
    borderLeftColor: '#10b981',
    opacity: 0.7,
  },
  readingItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  readingTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
    flex: 1,
    marginRight: 8,
  },
  readingTitleCompleted: {
    textDecorationLine: 'line-through',
    color: '#a0a0a0',
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  priorityHigh: {
    backgroundColor: '#ef4444',
  },
  priorityMedium: {
    backgroundColor: '#f59e0b',
  },
  priorityLow: {
    backgroundColor: '#22c55e',
  },
  priorityText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  readingMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  metaText: {
    color: '#a0a0a0',
    fontSize: 12,
  },
  categoryBadge: {
    backgroundColor: '#533483',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  categoryText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#6b7280',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  checkboxChecked: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  checkboxContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  loadingContainer: {
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    color: '#a0a0a0',
    fontSize: 16,
    marginTop: 8,
  },
});

export function AITutorModal({ isVisible, onClose, unitName }: AITutorModalProps) {
  const [chatInput, setChatInput] = useState('');
  const [readingList, setReadingList] = useState<ReadingItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'checklist'>('chat');

  // Mock AI-generated reading list
  const generateReadingList = () => {
    setIsLoading(true);
    
    // Simulate AI processing
    setTimeout(() => {
      const mockReadingList: ReadingItem[] = [
        {
          id: '1',
          title: 'Introduction to Quantum Mechanics',
          author: 'Prof. Sarah Johnson',
          pages: 45,
          priority: 'high',
          completed: false,
          dueDate: '2024-02-25',
          estimatedTime: '2h 30m',
          category: 'required',
        },
        {
          id: '2',
          title: 'Linear Algebra: Vector Spaces',
          author: 'Dr. Michael Chen',
          pages: 32,
          priority: 'high',
          completed: false,
          dueDate: '2024-02-26',
          estimatedTime: '1h 45m',
          category: 'required',
        },
        {
          id: '3',
          title: 'Supplementary Calculus Problems',
          author: 'Prof. Emily Davis',
          pages: 28,
          priority: 'medium',
          completed: false,
          dueDate: '2024-02-28',
          estimatedTime: '1h 30m',
          category: 'recommended',
        },
        {
          id: '4',
          title: 'Physics Laboratory Techniques',
          author: 'Dr. Robert Wilson',
          pages: 15,
          priority: 'low',
          completed: false,
          dueDate: '2024-03-01',
          estimatedTime: '45m',
          category: 'supplementary',
        },
        {
          id: '5',
          title: 'Statistical Analysis Methods',
          author: 'Prof. Lisa Anderson',
          pages: 38,
          priority: 'medium',
          completed: false,
          dueDate: '2024-02-27',
          estimatedTime: '2h',
          category: 'required',
        },
      ];
      
      setReadingList(mockReadingList);
      setIsLoading(false);
      setActiveTab('checklist');
    }, 2000);
  };

  const toggleReadingComplete = (id: string) => {
    setReadingList(prev => prev.map(item => 
      item.id === id ? { ...item, completed: !item.completed } : item
    ));
  };

  const sendChatMessage = () => {
    if (!chatInput.trim()) return;
    
    Alert.alert(
      'AI Tutor',
      `Your message "${chatInput}" has been sent to the AI tutor for ${unitName}.`,
      [{ text: 'OK', onPress: () => setChatInput('') }]
    );
  };

  const completedCount = readingList.filter(item => item.completed).length;
  const progressPercentage = readingList.length > 0 ? (completedCount / readingList.length) * 100 : 0;

  const getPriorityStyle = (priority: string) => {
    switch (priority) {
      case 'high': return styles.priorityHigh;
      case 'medium': return styles.priorityMedium;
      case 'low': return styles.priorityLow;
      default: return styles.priorityMedium;
    }
  };

  if (!isVisible) return null;

  return (
    <Modal
      visible={isVisible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Semestra AI Tutor</Text>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <IconSymbol name="xmark" size={24} color="#a0a0a0" />
            </TouchableOpacity>
          </View>

          {/* Body */}
          <ScrollView style={styles.modalBody}>
            {/* Tab Navigation */}
            <View style={styles.checklistHeader}>
              <TouchableOpacity onPress={() => setActiveTab('chat')}>
                <Text style={[styles.sectionTitle, activeTab !== 'chat' && { color: '#a0a0a0' }]}>
                  AI Chat
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setActiveTab('checklist')}>
                <Text style={[styles.sectionTitle, activeTab !== 'checklist' && { color: '#a0a0a0' }]}>
                  Reading Checklist
                </Text>
              </TouchableOpacity>
            </View>

            {activeTab === 'chat' ? (
              /* AI Chat Section */
              <View style={styles.chatContainer}>
                <TextInput
                  style={styles.chatInput}
                  placeholder="Ask your AI tutor about this unit..."
                  placeholderTextColor="#6b7280"
                  value={chatInput}
                  onChangeText={setChatInput}
                  multiline={true}
                />
                <TouchableOpacity style={styles.sendButton} onPress={sendChatMessage}>
                  <Text style={styles.sendButtonText}>Send to AI Tutor</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.sendButton} 
                  onPress={generateReadingList}
                  disabled={isLoading}
                >
                  <Text style={styles.sendButtonText}>
                    {isLoading ? 'Generating...' : 'Generate Weekly Reading List'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              /* Reading Checklist Section */
              <View style={styles.checklistContainer}>
                {/* Progress */}
                <View style={styles.checklistHeader}>
                  <Text style={styles.sectionTitle}>Weekly Reading Progress</Text>
                  <View style={styles.progressContainer}>
                    <Text style={styles.progressText}>{completedCount}/{readingList.length}</Text>
                    <View style={styles.progressBar}>
                      <View style={[styles.progressFill, { width: `${progressPercentage}%` }]} />
                    </View>
                  </View>
                </View>

                {/* Reading List */}
                {isLoading ? (
                  <View style={styles.loadingContainer}>
                    <IconSymbol name="sparkles" size={32} color="#e94560" />
                    <Text style={styles.loadingText}>AI is generating your personalized reading list...</Text>
                  </View>
                ) : (
                  readingList.map(item => (
                    <View 
                      key={item.id} 
                      style={[
                        styles.readingItem,
                        item.completed && styles.readingItemCompleted
                      ]}
                    >
                      <View style={styles.readingItemHeader}>
                        <View style={styles.checkboxContent}>
                          <TouchableOpacity
                            style={[
                              styles.checkbox,
                              item.completed && styles.checkboxChecked
                            ]}
                            onPress={() => toggleReadingComplete(item.id)}
                          >
                            {item.completed && (
                              <IconSymbol name="checkmark" size={12} color="#ffffff" />
                            )}
                          </TouchableOpacity>
                          <Text style={[
                            styles.readingTitle,
                            item.completed && styles.readingTitleCompleted
                          ]}>
                            {item.title}
                          </Text>
                        </View>
                        <View style={[styles.priorityBadge, getPriorityStyle(item.priority)]}>
                          <Text style={styles.priorityText}>{item.priority}</Text>
                        </View>
                      </View>
                      
                      <Text style={styles.metaText}>by {item.author}</Text>
                      
                      <View style={styles.readingMeta}>
                        <Text style={styles.metaText}>{item.pages} pages • {item.estimatedTime}</Text>
                        <View style={styles.categoryBadge}>
                          <Text style={styles.categoryText}>{item.category}</Text>
                        </View>
                      </View>
                      
                      <View style={styles.readingMeta}>
                        <Text style={styles.metaText}>Due: {item.dueDate}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
