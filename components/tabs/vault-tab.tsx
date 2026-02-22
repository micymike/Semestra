import { IconSymbol } from '@/components/ui/icon-symbol';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

interface ResourceItem {
  id: string;
  title: string;
  description: string;
  category: 'notes' | 'cats' | 'assignments' | 'past-papers' | 'references';
  size: string;
  uploadDate: string;
  starred: boolean;
  cached: boolean;
  downloadUrl?: string;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: { flex: 1 },
  content: {
    padding: 20,
  },
  searchSection: {
    marginBottom: 16,
  },
  searchInput: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 12,
    color: '#ffffff',
    fontSize: 13,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    marginBottom: 12,
  },
  filterContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  filterButton: {
    backgroundColor: '#0a0a0f',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  filterButtonActive: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  filterText: {
    color: '#6b7280',
    fontSize: 11,
    fontWeight: '600',
  },
  filterTextActive: {
    color: '#ffffff',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  statCard: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 12,
    flex: 1,
    marginHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  statNumber: {
    color: '#10b981',
    fontSize: 18,
    fontWeight: '700',
  },
  statLabel: {
    color: '#6b7280',
    fontSize: 11,
    marginTop: 4,
  },
  resourceCard: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  resourceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  resourceTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  resourceDescription: {
    color: '#8a8a8a',
    fontSize: 13,
    marginBottom: 12,
    lineHeight: 20,
  },
  resourceMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryBadge: {
    backgroundColor: '#050505',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  categoryText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  resourceInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoText: {
    color: '#6b7280',
    fontSize: 11,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#050505',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 13,
  },
});

const mockResources: ResourceItem[] = [
  {
    id: '1',
    title: 'Linear Algebra Notes',
    description: 'Comprehensive notes on vector spaces, linear transformations, and eigenvalues.',
    category: 'notes',
    size: '2.4 MB',
    uploadDate: '2 days ago',
    starred: true,
    cached: true,
  },
  {
    id: '2',
    title: 'Calculus CAT 1',
    description: 'Continuous Assessment Test covering differentiation and integration.',
    category: 'cats',
    size: '1.2 MB',
    uploadDate: '1 week ago',
    starred: false,
    cached: false,
  },
  {
    id: '3',
    title: 'Physics Assignment 3',
    description: 'Quantum mechanics problem set with solutions.',
    category: 'assignments',
    size: '856 KB',
    uploadDate: '3 days ago',
    starred: true,
    cached: true,
  },
  {
    id: '4',
    title: 'Chemistry Past Papers 2022',
    description: 'Complete collection of past examination papers with marking schemes.',
    category: 'past-papers',
    size: '15.7 MB',
    uploadDate: '2 weeks ago',
    starred: false,
    cached: false,
  },
  {
    id: '5',
    title: 'Biology Reference Guide',
    description: 'Essential reference material for cell biology and genetics.',
    category: 'references',
    size: '3.1 MB',
    uploadDate: '5 days ago',
    starred: false,
    cached: true,
  },
];

export function VaultTab() {
  const [resources, setResources] = useState<ResourceItem[]>(mockResources);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showStarredOnly, setShowStarredOnly] = useState(false);

  const categories = [
    { key: 'all', label: 'All' },
    { key: 'notes', label: 'Notes' },
    { key: 'cats', label: 'CATs' },
    { key: 'assignments', label: 'Assignments' },
    { key: 'past-papers', label: 'Past Papers' },
    { key: 'references', label: 'References' },
  ];

  const filteredResources = useMemo(() => {
    return resources.filter(resource => {
      const matchesSearch = resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                           resource.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === 'all' || resource.category === selectedCategory;
      const matchesStarred = !showStarredOnly || resource.starred;
      
      return matchesSearch && matchesCategory && matchesStarred;
    });
  }, [resources, searchQuery, selectedCategory, showStarredOnly]);

  const stats = useMemo(() => {
    const total = resources.length;
    const starred = resources.filter(r => r.starred).length;
    const cached = resources.filter(r => r.cached).length;
    return { total, starred, cached };
  }, [resources]);

  const toggleStar = (id: string) => {
    setResources(prev => prev.map(resource => 
      resource.id === id ? { ...resource, starred: !resource.starred } : resource
    ));
  };

  const toggleCache = (id: string) => {
    Alert.alert(
      "Offline Cache",
      "Do you want to download this resource for offline access?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Download", 
          onPress: () => {
            setResources(prev => prev.map(resource => 
              resource.id === id ? { ...resource, cached: !resource.cached } : resource
            ));
          }
        }
      ]
    );
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'notes': return '#3b82f6';
      case 'cats': return '#f59e0b';
      case 'assignments': return '#10b981';
      case 'past-papers': return '#8b5cf6';
      case 'references': return '#ef4444';
      default: return '#6b7280';
    }
  };

  return (
    <ScrollView style={styles.container}>
      <LinearGradient colors={['#000000', '#064e3b', '#000000']} style={styles.gradient}>
        <View style={styles.content}>
        {/* Search Section */}
        <View style={styles.searchSection}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search resources..."
            placeholderTextColor="#6b7280"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          
          {/* Category Filters */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.filterContainer}>
              {categories.map(category => (
                <TouchableOpacity
                  key={category.key}
                  style={[
                    styles.filterButton,
                    selectedCategory === category.key && styles.filterButtonActive
                  ]}
                  onPress={() => setSelectedCategory(category.key)}
                >
                  <Text style={[
                    styles.filterText,
                    selectedCategory === category.key && styles.filterTextActive
                  ]}>
                    {category.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>

        {/* Stats Cards */}
        <View style={styles.statsContainer}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{stats.total}</Text>
            <Text style={styles.statLabel}>Total Files</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{stats.starred}</Text>
            <Text style={styles.statLabel}>Starred</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{stats.cached}</Text>
            <Text style={styles.statLabel}>Cached</Text>
          </View>
        </View>

        {/* Starred Toggle */}
        <TouchableOpacity
          style={[
            styles.filterButton,
            showStarredOnly && styles.filterButtonActive,
            { marginBottom: 16 }
          ]}
          onPress={() => setShowStarredOnly(!showStarredOnly)}
        >
          <Text style={[
            styles.filterText,
            showStarredOnly && styles.filterTextActive
          ]}>
            {showStarredOnly ? 'Show All' : 'Starred Only'}
          </Text>
        </TouchableOpacity>

        {/* Resource List */}
        {filteredResources.map(resource => (
          <View key={resource.id} style={styles.resourceCard}>
            <View style={styles.resourceHeader}>
              <Text style={styles.resourceTitle}>{resource.title}</Text>
              <View style={styles.actionButtons}>
                <TouchableOpacity
                  style={styles.actionButton}
                  onPress={() => toggleStar(resource.id)}
                >
                  <IconSymbol 
                    name={resource.starred ? "star.fill" : "star"} 
                    size={16} 
                    color={resource.starred ? "#e94560" : "#6b7280"} 
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionButton}
                  onPress={() => toggleCache(resource.id)}
                >
                  <IconSymbol 
                    name={resource.cached ? "arrow.down.circle.fill" : "arrow.down.circle"} 
                    size={16} 
                    color={resource.cached ? "#10b981" : "#6b7280"} 
                  />
                </TouchableOpacity>
              </View>
            </View>
            
            <Text style={styles.resourceDescription}>{resource.description}</Text>
            
            <View style={styles.resourceMeta}>
              <View style={[styles.categoryBadge, { backgroundColor: getCategoryColor(resource.category) + '20' }]}>
                <Text style={[styles.categoryText, { color: getCategoryColor(resource.category) }]}>
                  {resource.category}
                </Text>
              </View>
              
              <View style={styles.resourceInfo}>
                <Text style={styles.infoText}>{resource.size}</Text>
                <Text style={styles.infoText}>•</Text>
                <Text style={styles.infoText}>{resource.uploadDate}</Text>
              </View>
            </View>
          </View>
        ))}

        {/* Empty State */}
        {filteredResources.length === 0 && (
          <View style={styles.emptyState}>
            <IconSymbol name="doc.text" size={48} color="#475569" />
            <Text style={styles.emptyText}>
              {searchQuery ? 'No resources found matching your search.' : 'No resources available.'}
            </Text>
          </View>
        )}
        </View>
      </LinearGradient>
    </ScrollView>
  );
}
