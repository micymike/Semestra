import React, { useEffect, useState, useMemo } from 'react'
import { AuthProvider, useWindowsAuth } from './contexts/AuthContext'
import LoginScreen from './screens/LoginScreen'
import AppShell from './components/AppShell'
import AdBanner from './components/AdBanner'
import GlobalSearchModal from './components/GlobalSearchModal'
import OnboardingTour from './components/OnboardingTour'
import HomeScreen from './screens/HomeScreen'
import UnitsScreen from './screens/UnitsScreen'
import UnitDetailScreen from './screens/UnitDetailScreen'
import BulletinScreen from './screens/BulletinScreen'
import VaultScreen from './screens/VaultScreen'
import AITutorScreen from './screens/AITutorScreen'
import FlashcardsScreen from './screens/FlashcardsScreen'
import ExamPrepScreen from './screens/ExamPrepScreen'
import ExploreScreen from './screens/ExploreScreen'
import SearchScreen from './screens/SearchScreen'
import SettingsScreen from './screens/SettingsScreen'
import AdminScreen from './screens/AdminScreen'
import CourseChangeScreen from './screens/CourseChangeScreen'
import ClassCreationScreen from './screens/ClassCreationScreen'
import CreateUnitScreen from './screens/CreateUnitScreen'
import ImportUnitsScreen from './screens/ImportUnitsScreen'
import StudyHubScreen from './screens/StudyHubScreen'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { initElectronNotifications, cleanupNotifications } from './services/electron-notifications'
import { windowsStorage } from './services/electron-storage'

// Desktop-only screens (NOT in mobile tabs, kept for keyboard shortcuts / admin)
// CommonsScreen + PollsScreen removed (dead code — not in mobile, not in sidebar)

function AppContent() {
  const { user, loading, hasClass } = useWindowsAuth()
  const [currentView, setCurrentView] = useState('home')
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [onboardingComplete, setOnboardingComplete] = useState(true)
  const [studySection, setStudySection] = useState<'notes' | 'flashcards'>('notes')

  useEffect(() => { document.title = 'Semestra' }, [])

  // Check onboarding
  useEffect(() => {
    windowsStorage.getData<boolean>('onboarding_complete').then(v => {
      if (v !== true) setOnboardingComplete(false)
    })
  }, [])

  // Init notifications when user logs in
  useEffect(() => {
    if (user?.id) {
      initElectronNotifications(user.id)
      return () => cleanupNotifications()
    }
  }, [user?.id])

  // Listen for notification click navigation
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (detail?.view) setCurrentView(detail.view)
    }
    window.addEventListener('semestra-navigate', handler)
    return () => window.removeEventListener('semestra-navigate', handler)
  }, [])

  // Listen for deep links
  useEffect(() => {
    // @ts-ignore
    window.semastra?.onDeepLink?.((url: string) => {
      const match = url.match(/semestra:\/\/(\w+)\/(.+)/)
      if (match) {
        const [, type, id] = match
        if (type === 'unit') { setSelectedUnitId(id); setCurrentView('unit-detail') }
        else if (type === 'invite') { setCurrentView('class-creation') }
      }
    })
  }, [])

  // Keyboard shortcuts — mirror mobile's 4-tab structure
  const shortcuts = useMemo(() => ({
    'Ctrl+K': () => setSearchOpen(true),
    'Ctrl+N': () => { if (hasClass) setCurrentView('create-unit') },
    'Ctrl+I': () => { if (hasClass) setCurrentView('import-units') },
    'Ctrl+/': () => setCurrentView('ai-tutor'),
    'Ctrl+,': () => setCurrentView('settings'),
    'Ctrl+1': () => setCurrentView('home'),
    'Ctrl+2': () => setCurrentView('units'),
    'Ctrl+3': () => { setStudySection('notes'); setCurrentView('study-hub') },
    'Ctrl+4': () => { setStudySection('flashcards'); setCurrentView('study-hub') },
    'Escape': () => { if (searchOpen) setSearchOpen(false) },
  }), [searchOpen, hasClass])

  useKeyboardShortcuts(shortcuts)

  if (loading) {
    return (
      <div style={{ flex: 1, height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
        <span className="spinner spinner-lg" />
      </div>
    )
  }

  if (!user) return <LoginScreen />

  // Onboarding
  if (!onboardingComplete) {
    return <OnboardingTour onComplete={() => setOnboardingComplete(true)} />
  }

  // Class creation if no enrollment
  if (currentView === 'class-creation' || (!hasClass && currentView === 'home')) {
    return <ClassCreationScreen onComplete={() => setCurrentView('home')} />
  }

  const navigate = (view: string) => {
    setSelectedUnitId(null)
    if (view === 'notes' || view === 'flashcards') {
      setStudySection(view)
      setCurrentView('study-hub')
      return
    }
    setCurrentView(view)
  }
  const openUnit = (unitId: string) => { setSelectedUnitId(unitId); setCurrentView('unit-detail') }

  const renderScreen = () => {
    switch (currentView) {
      // ── Mobile Tab 1: Home ──────────────────────────────────────────
      case 'home': return <HomeScreen onNavigate={navigate} />
      // ── Mobile Tab 2: Class Mgmt ────────────────────────────────────
      case 'units': return <UnitsScreen onUnitPress={openUnit} onNavigate={navigate} />
      case 'unit-detail': return <UnitDetailScreen unitId={selectedUnitId!} onBack={() => navigate('units')} />
      case 'bulletin': return <BulletinScreen />
      case 'vault': return <VaultScreen />
      case 'explore': return <ExploreScreen />
      case 'create-unit': return <CreateUnitScreen onBack={() => navigate('units')} onCreated={() => navigate('units')} />
      case 'import-units': return <ImportUnitsScreen onBack={() => navigate('units')} onCreated={() => navigate('units')} />
      // ── Mobile Tab 3: Study Hub ─────────────────────────────────────
      case 'study-hub': return <StudyHubScreen initialSection={studySection} key={studySection} />
      // Kept for deep links and older notifications; normal navigation resolves
      // these into the single mobile-equivalent Study Hub tab above.
      case 'notes': return <StudyHubScreen initialSection="notes" />
      case 'flashcards': return <StudyHubScreen initialSection="flashcards" />
      // ── Mobile Tab 4: Account ───────────────────────────────────────
      case 'settings': return <SettingsScreen onNavigate={navigate} />
      case 'course-change': return <CourseChangeScreen />
      // ── Desktop-only (kept for shortcuts / admin, not in mobile tabs)
      case 'ai-tutor': return <AITutorScreen />
      case 'exam-prep': return <ExamPrepScreen />
      case 'search': return <SearchScreen />
      case 'admin': return <AdminScreen />
      default: return <HomeScreen onNavigate={navigate} />
    }
  }

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#000', minHeight: 0 }}>
      <AppShell currentView={currentView} onNavigate={navigate} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <AdBanner currentView={currentView} onNavigate={navigate} />
        <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
          {renderScreen()}
        </div>
      </div>
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={navigate} />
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
