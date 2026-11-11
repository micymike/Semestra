import { Menu, X } from 'lucide-react'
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
    <div className="min-h-screen bg-white text-[#11181C]">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-lg border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link to="/" className="flex items-center space-x-2">
              <img src="/semestra-mark.png" alt="" className="w-8 h-8 object-contain" />
              <span className="font-bold text-xl gradient-text">Semestra</span>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center space-x-8">
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`text-sm font-medium transition-colors hover:text-[#0F766E] ${
                    location.pathname === item.href ? 'text-[#0F766E]' : 'text-[#4B5563]'
                  }`}
                >
                  {item.name}
                </Link>
              ))}
              <a href="https://app.semestra.co.ke"
                 className="inline-flex items-center justify-center px-5 py-2 bg-emerald-500 text-white font-bold rounded-lg hover:bg-emerald-400 transition-all duration-200 text-sm">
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
          <div className="md:hidden bg-white/95 backdrop-blur-lg border-b border-[#E5E7EB]">
            <div className="px-2 pt-2 pb-3 space-y-1">
              {navigation.map((item) => (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`block px-3 py-2 rounded-md text-base font-medium transition-colors hover:text-[#0F766E] hover:bg-emerald-500/10 ${
                    location.pathname === item.href ? 'text-[#0F766E] bg-emerald-500/10' : 'text-[#4B5563]'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  {item.name}
                </Link>
              ))}
              <a href="https://app.semestra.co.ke"
                 className="block px-3 py-2 rounded-md text-base font-bold text-white bg-emerald-500 hover:bg-emerald-400 transition-colors"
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
      <footer className="bg-[#F0FDFA] border-t border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center">
            <div className="flex items-center justify-center space-x-2 mb-4">
               <img src="/semestra-mark.png" alt="" className="w-6 h-6 object-contain" />
              <span className="font-bold text-lg gradient-text">Semestra</span>
            </div>
            <p className="text-[#4B5563] text-sm">
              © {new Date().getFullYear()} Semestra. All rights reserved.
            </p>
            <div className="flex justify-center space-x-6 mt-4">
              <Link to="/terms" className="text-[#4B5563] hover:text-[#0F766E] text-sm transition-colors">
                Terms
              </Link>
              <Link to="/privacy" className="text-[#4B5563] hover:text-[#0F766E] text-sm transition-colors">
                Privacy
              </Link>
              <a href="https://app.semestra.co.ke" className="text-[#4B5563] hover:text-[#0F766E] text-sm transition-colors">
                Web App
              </a>
              <a href="https://play.google.com/store/apps/details?id=com.semestra.app" target="_blank" rel="noopener noreferrer" className="text-[#4B5563] hover:text-[#0F766E] text-sm transition-colors">
                Google Play
              </a>
              <a href="mailto:info@semestra.co.ke" className="text-[#4B5563] hover:text-[#0F766E] text-sm transition-colors">
                Contact
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default Layout
