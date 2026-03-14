# Vault AI Context Integration

## 🎯 **Overview**

This integration connects your **Semestra vault notes** with the **UniConnect Learning Hub AI system**, providing the AI with rich context about your study materials for personalized assistance.

## 🔗 **How It Works**

### **1. Context Collection**
- **Vault Notes**: Automatically analyzes your uploaded notes, documents, and resources
- **Smart Scoring**: Prioritizes starred, pinned, and recent content
- **Category Analysis**: Understands your study patterns across different subjects
- **Content Extraction**: Processes OCR text, descriptions, and metadata

### **2. AI Context Generation**
```typescript
// Example generated context for AI:
STUDENT VAULT NOTES CONTEXT:

Categories Overview:
- NOTES: 15 notes
- ASSIGNMENTS: 8 notes  
- PAST_PAPERS: 5 notes
- CATS: 3 notes

Starred Notes (Important):
1. Machine Learning Fundamentals
   Comprehensive guide to ML algorithms and concepts...

2. Database Design Patterns
   Essential patterns for scalable database architecture...

Recent Notes:
1. React Hooks Deep Dive (NOTES)
   Complete guide to useEffect, useState, and custom hooks...

2. Calculus Integration Formulas (NOTES)
   Key integration rules with examples and applications...
```

### **3. Query-Specific Context**
When you ask the AI a question, it automatically:
1. **Analyzes your query** for keywords and topics
2. **Finds relevant notes** from your vault
3. **Provides targeted context** to the AI
4. **Delivers personalized answers** based on your materials

## 🛠️ **Technical Implementation**

### **Services Created**

#### **1. VaultAIContextService** (`lib/vault-ai-context.service.ts`)
- **Purpose**: Manages AI context for vault notes
- **Features**:
  - Automatic context updates when notes change
  - Smart relevance scoring for notes
  - Cached context for performance
  - Category-based organization

#### **2. AIContextBridgeService** (`lib/ai-context-bridge.service.ts`)
- **Purpose**: Bridges vault context with UniConnect AI system
- **Features**:
  - Combines multiple context sources
  - Query-specific note retrieval
  - Backend synchronization
  - Context persistence

### **Integration Points**

#### **Vault Tab Updates**
```typescript
// Auto-initialize AI context
useEffect(() => {
  if (user) {
    vaultAIContext.initialize(user.id);
  }
}, [user]);

// Sync context when notes change
useEffect(() => {
  if (user && resources.length > 0) {
    vaultAIContext.updateContext(resources);
  }
}, [resources, user]);
```

#### **Context Scoring Algorithm**
```typescript
// Notes are scored based on:
- Starred status: +10 points
- Pinned status: +8 points  
- Recent (≤7 days): +5 points
- Recent (≤30 days): +3 points
- Category importance: +2-4 points
- Content richness: +2 points
```

## 🚀 **Usage Examples**

### **Example 1: Study Query**
```
You: "Can you explain machine learning algorithms?"

AI Context Provided:
- Your starred ML notes
- Recent algorithm notes
- Related assignments
- Category: Machine Learning focus

AI Response: Personalized explanation using your specific materials and examples
```

### **Example 2: Assignment Help**
```
You: "Help me with my database assignment"

AI Context Provided:
- Your database design notes
- Previous SQL assignments
- Starred database patterns
- Related past papers

AI Response: Targeted help using your existing database knowledge
```

### **Example 3: Exam Preparation**
```
You: "What should I focus on for calculus exam?"

AI Context Provided:
- Your calculus notes and formulas
- Past paper performance
- Starred important concepts
- Recent study materials

AI Response: Personalized study plan based on your materials
```

## 📊 **Context Data Structure**

### **AI Context Object**
```typescript
{
  notes: VaultNote[],           // All processed notes
  recentNotes: VaultNote[],     // Last 10 notes
  starredNotes: VaultNote[],    // Top 5 starred
  categories: { [key: string]: number },  // Note counts by category
  lastSync: string             // Last update timestamp
}
```

### **Note Processing**
```typescript
{
  id: string,
  title: string,
  content: string,            // OCR text or description
  summary: string,            // AI-generated summary
  category: string,
  starred: boolean,
  pinned: boolean,
  uploadDate: string,
  relevanceScore: number       // Dynamic scoring
}
```

## 🔧 **Configuration**

### **Environment Variables**
```env
# Already configured in your app
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
```

### **Storage Keys**
```typescript
VAULT_AI_CONTEXT_${userId}     // Cached AI context
STUDENT_AI_CONTEXT           // Combined AI context
BACKEND_AI_CONTEXT          // Backend sync data
AI_CONTEXT_LAST_SYNC        // Last sync timestamp
```

## 🎯 **Benefits**

### **For Students**
1. **Personalized Learning**: AI understands your specific materials
2. **Contextual Answers**: Responses based on your actual notes
3. **Smart Recommendations**: Relevant material suggestions
4. **Study Efficiency**: Quick access to important information

### **For AI System**
1. **Rich Context**: Comprehensive student data
2. **Relevance Scoring**: Prioritized information
3. **Query Optimization**: Targeted context retrieval
4. **Performance**: Cached and optimized data

## 🔄 **Sync Flow**

```
1. User uploads/updates note
   ↓
2. Vault tab updates local state
   ↓
3. AI context service processes changes
   ↓
4. Context scored and categorized
   ↓
5. Bridge service combines contexts
   ↓
6. Backend synchronization
   ↓
7. AI has updated context for queries
```

## 🚀 **Future Enhancements**

### **Planned Features**
1. **Semantic Search**: Advanced content matching
2. **Learning Path Integration**: Connect with study schedules
3. **Performance Analytics**: Track AI-assisted learning
4. **Collaborative Context**: Group study materials
5. **Multimodal Processing**: Image and video content analysis

### **Advanced AI Features**
1. **Concept Mapping**: Visual knowledge graphs
2. **Personalized Tutoring**: Adaptive learning styles
3. **Predictive Assistance**: Anticipate learning needs
4. **Cross-Reference Analysis**: Connect related concepts

## 📱 **Mobile Integration**

The system is fully integrated into your React Native app:

- **Automatic**: No manual setup required
- **Real-time**: Context updates instantly
- **Offline**: Cached context available
- **Performance**: Optimized for mobile
- **Privacy**: Secure local storage

## 🎉 **Ready to Use!**

Your vault notes are now automatically integrated with the AI system. The AI will:

1. **Learn from your materials** as you upload them
2. **Provide contextual help** based on your notes
3. **Offer personalized recommendations** 
4. **Adapt to your learning patterns**

**Start using the AI chat to see your vault context in action!** 🚀

---

**Integration Status**: ✅ **Complete and Active**
**Last Updated**: 2026-03-14
**Version**: 1.0.0
