import { IconSymbol } from '@/components/ui/icon-symbol';
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

interface SearchResult {
  id: string;
  title: string;
  content: string;
  type: 'bulletin' | 'resource' | 'discussion' | 'assignment' | 'note';
  semester: string;
  unit: string;
  date: string;
  isArchived: boolean;
  relevanceScore: number;
  author?: string;
  category?: string;
}

interface Semester {
  id: string;
  name: string;
  year: string;
  isCurrent: boolean;
  isArchived: boolean;
}

interface GlobalSearchModalProps {
  isVisible: boolean;
  onClose: () => void;
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'flex-start',
  },
  modalContent: {
    backgroundColor: '#1a1a2e',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    maxHeight: '85%',
    flex: 1,
  },
  searchHeader: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#16213e',
  },
  searchTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#f8fafc',
    fontFamily: 'Georgia',
    marginBottom: 16,
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16213e',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  searchInput: {
    flex: 1,
    color: '#e8e8e8',
    fontSize: 16,
    marginLeft: 12,
  },
  searchButton: {
    backgroundColor: '#e94560',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginLeft: 8,
  },
  searchButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  filterSection: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#16213e',
  },
  filterTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
    marginBottom: 12,
  },
  semesterFilter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  semesterChip: {
    backgroundColor: '#16213e',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  semesterChipActive: {
    backgroundColor: '#e94560',
    borderColor: '#e94560',
  },
  semesterChipArchived: {
    backgroundColor: '#374151',
    borderColor: '#4b5563',
  },
  semesterChipText: {
    color: '#a0a0a0',
    fontSize: 12,
    fontWeight: '500',
  },
  semesterChipTextActive: {
    color: '#ffffff',
  },
  semesterChipTextArchived: {
    color: '#9ca3af',
  },
  typeFilter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    backgroundColor: '#16213e',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  typeChipActive: {
    backgroundColor: '#533483',
    borderColor: '#533483',
  },
  typeChipText: {
    color: '#a0a0a0',
    fontSize: 12,
    fontWeight: '500',
  },
  typeChipTextActive: {
    color: '#ffffff',
  },
  resultsSection: {
    flex: 1,
    padding: 20,
  },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  resultsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
  },
  resultsCount: {
    color: '#a0a0a0',
    fontSize: 14,
  },
  resultCard: {
    backgroundColor: '#16213e',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#e94560',
  },
  resultCardArchived: {
    borderLeftColor: '#6b7280',
    opacity: 0.8,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
    flex: 1,
    marginRight: 8,
  },
  resultTitleArchived: {
    color: '#9ca3af',
  },
  archivedBadge: {
    backgroundColor: '#374151',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  archivedBadgeText: {
    color: '#9ca3af',
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  resultMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  resultType: {
    backgroundColor: '#533483',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  resultTypeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
  },
  resultSemester: {
    color: '#a0a0a0',
    fontSize: 12,
  },
  resultContent: {
    color: '#a0a0a0',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  resultFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultDate: {
    color: '#6b7280',
    fontSize: 12,
  },
  resultAuthor: {
    color: '#6b7280',
    fontSize: 12,
  },
  relevanceIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  relevanceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  relevanceHigh: {
    backgroundColor: '#10b981',
  },
  relevanceMedium: {
    backgroundColor: '#f59e0b',
  },
  relevanceLow: {
    backgroundColor: '#ef4444',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    color: '#a0a0a0',
    textAlign: 'center',
    marginTop: 16,
  },
  closeButton: {
    position: 'absolute',
    top: 20,
    right: 20,
    padding: 8,
    backgroundColor: '#16213e',
    borderRadius: 8,
  },
});

export function GlobalSearchModal({ isVisible, onClose }: GlobalSearchModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSemesters, setSelectedSemesters] = useState<string[]>(['current']);
  const [selectedTypes, setSelectedTypes] = useState<string[]>(['all']);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Mock semester data
  const semesters: Semester[] = [
    { id: 'current', name: 'Fall 2024', year: '2024', isCurrent: true, isArchived: false },
    { id: 'summer2024', name: 'Summer 2024', year: '2024', isCurrent: false, isArchived: false },
    { id: 'spring2024', name: 'Spring 2024', year: '2024', isCurrent: false, isArchived: true },
    { id: 'fall2023', name: 'Fall 2023', year: '2023', isCurrent: false, isArchived: true },
    { id: 'summer2023', name: 'Summer 2023', year: '2023', isCurrent: false, isArchived: true },
  ];

  const contentTypes = [
    { key: 'all', label: 'All Types' },
    { key: 'bulletin', label: 'Bulletins' },
    { key: 'resource', label: 'Resources' },
    { key: 'discussion', label: 'Discussions' },
    { key: 'assignment', label: 'Assignments' },
    { key: 'note', label: 'Notes' },
  ];

  // Mock search results
  const performSearch = () => {
    if (!searchQuery.trim()) return;

    setIsSearching(true);

    // Simulate search delay
    setTimeout(() => {
      const mockResults: SearchResult[] = [
        {
          id: '1',
          title: 'Linear Algebra Final Exam',
          content: 'Comprehensive final examination covering vector spaces, eigenvalues, and linear transformations...',
          type: 'assignment',
          semester: 'spring2024',
          unit: 'Advanced Mathematics',
          date: '2024-05-15',
          isArchived: true,
          relevanceScore: 95,
          author: 'Prof. Johnson',
        },
        {
          id: '2',
          title: 'Quantum Physics Study Notes',
          content: 'Detailed notes on quantum mechanics principles, wave functions, and uncertainty principle...',
          type: 'note',
          semester: 'current',
          unit: 'Physics II',
          date: '2024-10-20',
          isArchived: false,
          relevanceScore: 88,
          author: 'Sarah Chen',
        },
        {
          id: '3',
          title: 'Chemistry Lab Report Guidelines',
          content: 'Standard format and requirements for chemistry laboratory reports including data analysis...',
          type: 'bulletin',
          semester: 'summer2024',
          unit: 'General Chemistry',
          date: '2024-07-10',
          isArchived: false,
          relevanceScore: 76,
          author: 'Dr. Williams',
        },
        {
          id: '4',
          title: 'Study Group for Calculus',
          content: 'Looking for study partners for calculus midterm preparation. Weekly meetings in library...',
          type: 'discussion',
          semester: 'fall2023',
          unit: 'Calculus I',
          date: '2023-10-05',
          isArchived: true,
          relevanceScore: 65,
          author: 'Mike Johnson',
        },
      ];

      // Filter results based on selected filters
      const filteredResults = mockResults.filter(result => {
        const matchesSemesters = selectedSemesters.includes('all') || 
          selectedSemesters.includes(result.semester);
        const matchesTypes = selectedTypes.includes('all') || 
          selectedTypes.includes(result.type);
        const matchesQuery = result.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          result.content.toLowerCase().includes(searchQuery.toLowerCase());

        return matchesSemesters && matchesTypes && matchesQuery;
      });

      setSearchResults(filteredResults);
      setIsSearching(false);
    }, 1500);
  };

  const toggleSemester = (semesterId: string) => {
    if (semesterId === 'all') {
      setSelectedSemesters(['all']);
    } else {
      const newSelection = selectedSemesters.includes('all') 
        ? [semesterId]
        : selectedSemesters.includes(semesterId)
        ? selectedSemesters.filter(id => id !== semesterId)
        : [...selectedSemesters, semesterId];
      
      setSelectedSemesters(newSelection.length === 0 ? ['all'] : newSelection);
    }
  };

  const toggleType = (type: string) => {
    if (type === 'all') {
      setSelectedTypes(['all']);
    } else {
      const newSelection = selectedTypes.includes('all') 
        ? [type]
        : selectedTypes.includes(type)
        ? selectedTypes.filter(t => t !== type)
        : [...selectedTypes, type];
      
      setSelectedTypes(newSelection.length === 0 ? ['all'] : newSelection);
    }
  };

  const getRelevanceColor = (score: number) => {
    if (score >= 80) return styles.relevanceHigh;
    if (score >= 60) return styles.relevanceMedium;
    return styles.relevanceLow;
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'bulletin': return '#ef4444';
      case 'resource': return '#3b82f6';
      case 'discussion': return '#10b981';
      case 'assignment': return '#f59e0b';
      case 'note': return '#8b5cf6';
      default: return '#6b7280';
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
          {/* Close Button */}
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <IconSymbol name="xmark" size={20} color="#a0a0a0" />
          </TouchableOpacity>

          {/* Search Header */}
          <View style={styles.searchHeader}>
            <Text style={styles.searchTitle}>Global Search & Archive</Text>
            <View style={styles.searchInputContainer}>
              <IconSymbol name="magnifyingglass" size={20} color="#6b7280" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search across all semesters..."
                placeholderTextColor="#6b7280"
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={performSearch}
              />
              <TouchableOpacity style={styles.searchButton} onPress={performSearch}>
                <Text style={styles.searchButtonText}>Search</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Filters */}
          <View style={styles.filterSection}>
            <Text style={styles.filterTitle}>Semesters</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.semesterFilter}>
                <TouchableOpacity
                  style={[
                    styles.semesterChip,
                    selectedSemesters.includes('all') && styles.semesterChipActive
                  ]}
                  onPress={() => toggleSemester('all')}
                >
                  <Text style={[
                    styles.semesterChipText,
                    selectedSemesters.includes('all') && styles.semesterChipTextActive
                  ]}>
                    All Time
                  </Text>
                </TouchableOpacity>
                {semesters.map(semester => (
                  <TouchableOpacity
                    key={semester.id}
                    style={[
                      styles.semesterChip,
                      selectedSemesters.includes(semester.id) && styles.semesterChipActive,
                      semester.isArchived && styles.semesterChipArchived
                    ]}
                    onPress={() => toggleSemester(semester.id)}
                  >
                    <Text style={[
                      styles.semesterChipText,
                      selectedSemesters.includes(semester.id) && styles.semesterChipTextActive,
                      semester.isArchived && styles.semesterChipTextArchived
                    ]}>
                      {semester.name} {semester.isArchived && '📦'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={[styles.filterTitle, { marginTop: 16 }]}>Content Types</Text>
            <View style={styles.typeFilter}>
              {contentTypes.map(type => (
                <TouchableOpacity
                  key={type.key}
                  style={[
                    styles.typeChip,
                    selectedTypes.includes(type.key) && styles.typeChipActive
                  ]}
                  onPress={() => toggleType(type.key)}
                >
                  <Text style={[
                    styles.typeChipText,
                    selectedTypes.includes(type.key) && styles.typeChipTextActive
                  ]}>
                    {type.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Results */}
          <View style={styles.resultsSection}>
            <View style={styles.resultsHeader}>
              <Text style={styles.resultsTitle}>
                {isSearching ? 'Searching...' : 'Results'}
              </Text>
              <Text style={styles.resultsCount}>
                {searchResults.length} items found
              </Text>
            </View>

            {isSearching ? (
              <View style={styles.emptyState}>
                <IconSymbol name="magnifyingglass" size={48} color="#6b7280" />
                <Text style={styles.emptyText}>Searching across semesters...</Text>
              </View>
            ) : searchResults.length > 0 ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                {searchResults.map(result => (
                  <TouchableOpacity
                    key={result.id}
                    style={[
                      styles.resultCard,
                      result.isArchived && styles.resultCardArchived
                    ]}
                  >
                    <View style={styles.resultHeader}>
                      <Text style={[
                        styles.resultTitle,
                        result.isArchived && styles.resultTitleArchived
                      ]}>
                        {result.title}
                      </Text>
                      {result.isArchived && (
                        <View style={styles.archivedBadge}>
                          <Text style={styles.archivedBadgeText}>Archived</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.resultMeta}>
                      <View style={[styles.resultType, { backgroundColor: getTypeColor(result.type) + '20' }]}>
                        <Text style={[styles.resultTypeText, { color: getTypeColor(result.type) }]}>
                          {result.type}
                        </Text>
                      </View>
                      <Text style={styles.resultSemester}>
                        {semesters.find(s => s.id === result.semester)?.name}
                      </Text>
                      <View style={styles.relevanceIndicator}>
                        <View style={[styles.relevanceDot, getRelevanceColor(result.relevanceScore)]} />
                        <Text style={styles.resultDate}>{result.relevanceScore}% match</Text>
                      </View>
                    </View>

                    <Text style={styles.resultContent}>{result.content}</Text>

                    <View style={styles.resultFooter}>
                      <Text style={styles.resultAuthor}>by {result.author}</Text>
                      <Text style={styles.resultDate}>{result.date}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.emptyState}>
                <IconSymbol name="doc.text" size={48} color="#475569" />
                <Text style={styles.emptyText}>
                  {searchQuery ? 'No results found. Try adjusting your filters.' : 'Enter a search query to begin.'}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
