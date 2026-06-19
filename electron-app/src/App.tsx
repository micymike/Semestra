import React, { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider, useWindowsAuth } from './contexts/AuthContext'
import LoginScreen from './screens/LoginScreen'
import AppShell from './components/AppShell'
import HomeScreen from './screens/HomeScreen'
import UnitsScreen from './screens/UnitsScreen'
import UnitDetailScreen from './screens/UnitDetailScreen'
import BulletinScreen from './screens/BulletinScreen'
import VaultScreen from './screens/VaultScreen'
import AITutorScreen from './screens/AITutorScreen'
import FlashcardsScreen from './screens/FlashcardsScreen'
import ExamPrepScreen from './screens/ExamPrepScreen'
import CommonsScreen from './screens/CommonsScreen'
import ExploreScreen from './screens/ExploreScreen'
import SearchScreen from './screens/SearchScreen'
import SettingsScreen from './screens/SettingsScreen'
import AdminScreen from './screens/AdminScreen'
import PollsScreen from './screens/PollsScreen'
import CourseChangeScreen from './screens/CourseChangeScreen'

function AppContent() {
  const { user, loading } = useWindowsAuth()
  const [currentView, setCurrentView] = useState('home')
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Semestra'
  }, [])

  if (loading) {
    return (
      <div style={{ flex: 1, height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
        <span className="spinner spinner-lg" />
      </div>
    )
  }

  if (!user) {
    return <LoginScreen />
  }

  const navigate = (view: string) => {
    setSelectedUnitId(null)
    setCurrentView(view)
  }

  const openUnit = (unitId: string) => {
    setSelectedUnitId(unitId)
    setCurrentView('unit-detail')
  }

  const renderScreen = () => {
    switch (currentView) {
      case 'home': return <HomeScreen onNavigate={navigate} />
      case 'units': return <UnitsScreen onUnitPress={openUnit} />
      case 'unit-detail': return <UnitDetailScreen unitId={selectedUnitId!} onBack={() => navigate('units')} />
      case 'bulletin': return <BulletinScreen />
      case 'vault': return <VaultScreen />
      case 'ai-tutor': return <AITutorScreen />
      case 'flashcards': return <FlashcardsScreen />
      case 'exam-prep': return <ExamPrepScreen />
      case 'commons': return <CommonsScreen />
      case 'explore': return <ExploreScreen />
      case 'search': return <SearchScreen />
      case 'settings': return <SettingsScreen onNavigate={navigate} />
      case 'admin': return <AdminScreen />
      case 'polls': return <PollsScreen />
      case 'course-change': return <CourseChangeScreen />
      default: return <HomeScreen onNavigate={navigate} />
    }
  }

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#000', minHeight: 0 }}>
      <AppShell currentView={currentView} onNavigate={navigate} />
      <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
        {renderScreen()}
      </div>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  )
}
