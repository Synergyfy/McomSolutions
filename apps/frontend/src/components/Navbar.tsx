import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, X, ChevronDown, LayoutGrid, LogOut, Ticket, AppWindow, GraduationCap, Tag } from 'lucide-react';
import { cn } from '../lib/utils';
import { getAuthUserDisplay, readStoredAuthUser, type StoredAuthUser } from '../lib/authUser';
import { useLogout } from '../services/auth/hooks';
import { useEcosystemApps } from '../services/business/hooks';
import type { RegisteredPlatform } from '../types/platform';

import CHSLogo from './CHSLogo';
import NavbarUserMenu, { UserAvatar, getUserShortcuts, type UserShortcut } from './NavbarUserMenu';

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<StoredAuthUser | null>(() => readStoredAuthUser());
  const [hasSession, setHasSession] = useState<boolean>(
    () => typeof window !== 'undefined' && Boolean(localStorage.getItem('auth_token'))
  );
  const location = useLocation();
  const logout = useLogout();

  const isLoggedIn = hasSession || Boolean(authUser);
  const userDisplay = getAuthUserDisplay(authUser);
  const mobileShortcuts: UserShortcut[] = authUser
    ? getUserShortcuts(authUser.role)
    : [{ label: 'Dashboard', description: 'Your workspace', to: '/dashboard', icon: LayoutGrid }];

  const planLinks = [
    {
      label: 'Membership',
      description: 'Plans & subscriptions',
      to: '/membership',
      icon: LayoutGrid,
      iconClass: 'bg-purple-100 text-purple-600',
    },
    {
      label: 'Access Pass',
      description: 'One-off platform passes',
      to: '/access-passes',
      icon: Ticket,
      iconClass: 'bg-orange-100 text-orange-600',
    },
    {
      label: 'Foundational Access',
      description: 'Structured 30/60/90-day programme',
      to: '/foundational-access',
      icon: GraduationCap,
      iconClass: 'bg-amber-100 text-amber-700',
    },
    {
      label: 'Compare plans',
      description: 'Pricing for every route',
      to: '/pricing',
      icon: Tag,
      iconClass: 'bg-sky-100 text-sky-600',
    },
  ];

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setIsOpen(false);
    setActiveDropdown(null);
    setAuthUser(readStoredAuthUser());
    setHasSession(Boolean(localStorage.getItem('auth_token')));
  }, [location]);

  const handleLogout = () => {
    setIsOpen(false);
    setAuthUser(null);
    setHasSession(false);
    logout('/');
  };

  const { data: ecosystemApps = [], isLoading: platformsLoading } = useEcosystemApps();
  const platforms = (ecosystemApps ?? []).filter((app) => app?.isActive !== false);

  return (
    <nav className={cn(
      "site-chrome fixed top-0 left-0 right-0 z-50 transition-all duration-300 px-6 py-4",
      scrolled ? "bg-white/80 backdrop-blur-lg shadow-sm py-3" : "bg-transparent"
    )}>
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <Link to="/" className="flex items-center group">
          <CHSLogo variant="full" size="md" imageClassName="h-9 group-hover:scale-105 transition-transform" />
        </Link>

        {/* Desktop Nav */}
        <div className="hidden md:flex items-center gap-8">
          <div className="relative group" 
               onMouseEnter={() => setActiveDropdown('products')}
               onMouseLeave={() => setActiveDropdown(null)}>
            <button className="flex items-center gap-1 font-medium text-gray-600 hover:text-brand-blue transition-colors py-2">
              Products <ChevronDown className={cn("w-4 h-4 transition-transform", activeDropdown === 'products' && "rotate-180")} />
            </button>
            
            <AnimatePresence>
              {activeDropdown === 'products' && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute top-full left-1/2 -translate-x-1/2 w-[600px] glass rounded-2xl shadow-2xl p-6 mt-2"
                >
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Registered Platforms</h3>
                  {platformsLoading ? (
                    <p className="text-xs text-gray-500">Loading platforms…</p>
                  ) : platforms.length === 0 ? (
                    <p className="text-xs text-gray-500">No platforms have been registered yet.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-6">
                      {platforms.map((app) => (
                        <PlatformMenuLink key={app.id ?? app.clientId} app={app} />
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Link to="/about" className="font-medium text-gray-600 hover:text-brand-blue transition-colors">About</Link>
          <div className="relative group" 
               onMouseEnter={() => setActiveDropdown('pricing')}
               onMouseLeave={() => setActiveDropdown(null)}>
            <button className="flex items-center gap-1 font-medium text-gray-600 hover:text-brand-blue transition-colors py-2">
              Plans <ChevronDown className={cn("w-4 h-4 transition-transform", activeDropdown === 'pricing' && "rotate-180")} />
            </button>
            <AnimatePresence>
              {activeDropdown === 'pricing' && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute top-full left-1/2 -translate-x-1/2 w-64 glass rounded-2xl shadow-2xl p-3 mt-2"
                >
                  {planLinks.map((link) => (
                    <Link
                      key={link.to}
                      to={link.to}
                      className="flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors group/item"
                    >
                      <div className={cn('p-2 rounded-lg', link.iconClass)}>
                        <link.icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-gray-900 group-hover/item:text-brand-blue transition-colors text-sm">
                          {link.label}
                        </div>
                        <div className="text-xs text-gray-500">{link.description}</div>
                      </div>
                    </Link>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <Link to="/contact" className="font-medium text-gray-600 hover:text-brand-blue transition-colors">Contact</Link>
        </div>

        <div className="hidden md:flex items-center gap-4">
          {isLoggedIn ? (
            authUser ? (
              <NavbarUserMenu user={authUser} onLoggedOut={() => { setAuthUser(null); setHasSession(false); }} />
            ) : (
              <Link to="/dashboard" className="bg-brand-blue text-white px-5 py-2 rounded-full font-semibold hover:bg-blue-600 transition-all shadow-lg shadow-blue-500/20 active:scale-95">
                Dashboard
              </Link>
            )
          ) : (
            <>
              <Link to="/login" className="font-medium text-gray-600 hover:text-brand-blue transition-colors">Sign In</Link>
              <Link to="/register" className="bg-brand-blue text-white px-5 py-2 rounded-full font-semibold hover:bg-blue-600 transition-all shadow-lg shadow-blue-500/20 active:scale-95">
                Get Started
              </Link>
            </>
          )}
        </div>

      {/* Mobile Toggle */}
        <button 
          className="md:hidden p-2 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors" 
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? "Close menu" : "Open menu"}
        >
          {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="md:hidden bg-white/95 backdrop-blur-xl border border-gray-100 mt-3 rounded-2xl shadow-2xl overflow-hidden max-h-[calc(100dvh-5rem)] flex flex-col"
          >
            <div className="flex flex-col p-5 gap-5 overflow-y-auto overscroll-contain">
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest">Products</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {platformsLoading ? (
                    <p className="text-xs text-gray-500">Loading platforms…</p>
                  ) : platforms.length === 0 ? (
                    <p className="text-xs text-gray-500">No platforms have been registered yet.</p>
                  ) : (
                    platforms.map((app) => (
                      <PlatformMenuLink
                        key={app.id ?? app.clientId}
                        app={app}
                        compact
                        onClick={() => setIsOpen(false)}
                      />
                    ))
                  )}
                </div>
              </div>
              <hr className="border-gray-100" />
              <div className="flex flex-col gap-2">
                <Link 
                  to="/about" 
                  onClick={() => setIsOpen(false)}
                  className="font-medium text-gray-700 hover:text-brand-blue py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  About
                </Link>
                <Link 
                  to="/contact" 
                  onClick={() => setIsOpen(false)}
                  className="font-medium text-gray-700 hover:text-brand-blue py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Contact
                </Link>
              </div>
              <hr className="border-gray-100" />
              <div>
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2.5">Plans</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {planLinks.map((link) => (
                    <Link
                      key={link.to}
                      to={link.to}
                      onClick={() => setIsOpen(false)}
                      className="flex items-center gap-3 p-2 rounded-xl hover:bg-gray-50 active:bg-gray-100 transition-colors font-medium text-sm"
                    >
                      <div className={cn('p-2 rounded-lg shrink-0', link.iconClass)}>
                        <link.icon className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-gray-900 block">{link.label}</span>
                        <span className="text-xs text-gray-500 block">{link.description}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
              <div className="pt-2">
                {isLoggedIn ? (
                  <div className="rounded-2xl border border-gray-100 bg-gray-50/60 p-3">
                    {userDisplay && (
                      <div className="flex items-center gap-3 px-1 pb-3">
                        <UserAvatar initials={userDisplay.initials} className="h-11 w-11 text-sm" />
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-bold text-gray-900">{userDisplay.name}</span>
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                            {userDisplay.roleLabel}
                          </span>
                        </div>
                      </div>
                    )}
                    <div className="flex flex-col gap-1">
                      {mobileShortcuts.map(shortcut => {
                        const Icon = shortcut.icon;
                        const content = (
                          <>
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-gray-500">
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-gray-900">{shortcut.label}</span>
                              <span className="block truncate text-xs text-gray-500">{shortcut.description}</span>
                            </span>
                          </>
                        );
                        return shortcut.external ? (
                          <a
                            key={shortcut.label}
                            href={shortcut.to}
                            onClick={() => setIsOpen(false)}
                            className="flex items-center gap-3 rounded-xl bg-white p-2 transition-colors hover:bg-gray-100"
                          >
                            {content}
                          </a>
                        ) : (
                          <Link
                            key={shortcut.label}
                            to={shortcut.to}
                            onClick={() => setIsOpen(false)}
                            className="flex items-center gap-3 rounded-xl bg-white p-2 transition-colors hover:bg-gray-100"
                          >
                            {content}
                          </Link>
                        );
                      })}
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="mt-1 flex items-center gap-3 rounded-xl bg-white p-2 text-left transition-colors hover:bg-red-50"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-500">
                          <LogOut className="h-4 w-4" />
                        </span>
                        <span>
                          <span className="block text-sm font-semibold text-red-600">Log out</span>
                          <span className="block text-xs text-gray-500">End this session</span>
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <Link 
                      to="/login" 
                      onClick={() => setIsOpen(false)}
                      className="block w-full py-2.5 text-center font-medium text-gray-700 hover:text-brand-blue rounded-xl border border-gray-200 hover:bg-gray-50 transition-colors"
                    >
                      Sign In
                    </Link>
                    <Link 
                      to="/register"
                      onClick={() => setIsOpen(false)}
                      className="block w-full bg-brand-blue text-white py-3 rounded-xl font-semibold text-center hover:bg-blue-600 transition-colors shadow-lg shadow-blue-500/20"
                    >
                      Get Started
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

function PlatformMenuLink({
  app,
  compact = false,
  onClick,
}: {
  app: RegisteredPlatform;
  compact?: boolean;
  onClick?: () => void;
  key?: string | number;
}) {
  const icon = app.logoUrl ? (
    <img src={app.logoUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
  ) : (
    <AppWindow className={compact ? 'w-4 h-4' : 'w-5 h-5'} aria-hidden="true" />
  );
  const body = (
    <>
      <div
        className={cn(
          'flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-orange-50 text-brand-blue',
          compact ? 'p-2' : 'p-2.5',
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <div
          className={cn(
            'font-semibold text-gray-900 group-hover/item:text-brand-blue transition-colors',
            compact ? 'text-sm truncate' : '',
          )}
        >
          {app.name}
        </div>
        <div className="text-xs text-gray-500 line-clamp-1">
          {app.description || app.platformSlug || 'Connected platform'}
        </div>
      </div>
    </>
  );
  const className = cn(
    'group/item flex items-start gap-3 rounded-xl transition-colors',
    compact ? 'items-center p-2 hover:bg-gray-50 active:bg-gray-100' : 'hover:bg-gray-50/70 p-1',
  );

  return app.appUrl ? (
    <a
      href={app.appUrl}
      target="_blank"
      rel="noreferrer"
      onClick={onClick}
      className={className}
    >
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  );
}
