import { GraduationCap, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

const Layout = ({ children }: { children: React.ReactNode }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const location = useLocation()

  const navigation = [
    { name: 'Home', href: '/' },
    { name: 'About', href: '/about' },
    { name: 'Terms', href: '/terms' },
    { name: 'Privacy', href: '/privacy' },
  ]

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-black/80 backdrop-blur-lg border-b border-emerald-500/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link to="/" className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center">
                <GraduationCap className="w-5 h-5 text-black" />
              </div>
              <span className="font-bold text-xl gradient-text">Semestra</span>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center space-x-8">
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`text-sm font-medium transition-colors hover:text-emerald-400 ${
                    location.pathname === item.href ? 'text-emerald-400' : 'text-gray-300'
                  }`}
                >
                  {item.name}
                </Link>
              ))}
              <a href="https://app.semestra.co.ke"
                 className="inline-flex items-center justify-center px-5 py-2 bg-emerald-500 text-black font-bold rounded-lg hover:bg-emerald-400 transition-all duration-200 text-sm">
                Get Started
              </a>
            </nav>

            {/* Mobile menu button */}
            <button
              className="md:hidden"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
            >
              {isMenuOpen ? (
                <X className="w-6 h-6 text-emerald-400" />
              ) : (
                <Menu className="w-6 h-6 text-emerald-400" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {isMenuOpen && (
          <div className="md:hidden bg-black/95 backdrop-blur-lg border-b border-emerald-500/20">
            <div className="px-2 pt-2 pb-3 space-y-1">
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`block px-3 py-2 rounded-md text-base font-medium transition-colors hover:text-emerald-400 hover:bg-emerald-500/10 ${
                    location.pathname === item.href ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-300'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  {item.name}
                </Link>
              ))}
              <a href="https://app.semestra.co.ke"
                 className="block px-3 py-2 rounded-md text-base font-bold text-black bg-emerald-500 hover:bg-emerald-400 transition-colors"
                 onClick={() => setIsMenuOpen(false)}>
                Get Started
              </a>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main>{children}</main>

      {/* Footer */}
      <footer className="bg-dark-light border-t border-emerald-500/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center">
            <div className="flex items-center justify-center space-x-2 mb-4">
              <div className="w-6 h-6 bg-emerald-500 rounded-lg flex items-center justify-center">
                <GraduationCap className="w-4 h-4 text-black" />
              </div>
              <span className="font-bold text-lg gradient-text">Semestra</span>
            </div>
            <p className="text-gray-400 text-sm">
              © {new Date().getFullYear()} Semestra. All rights reserved.
            </p>
            <div className="flex justify-center space-x-6 mt-4">
              <Link to="/terms" className="text-gray-400 hover:text-emerald-400 text-sm transition-colors">
                Terms
              </Link>
              <Link to="/privacy" className="text-gray-400 hover:text-emerald-400 text-sm transition-colors">
                Privacy
              </Link>
              <a href="https://app.semestra.co.ke" className="text-gray-400 hover:text-emerald-400 text-sm transition-colors">
                Web App
              </a>
              <a href="https://play.google.com/store/apps/details?id=com.semestra.app" target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-emerald-400 text-sm transition-colors">
                Google Play
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default Layout
