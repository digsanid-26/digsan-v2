'use client';

import { AuthProvider } from '@/components/providers/auth-provider';
import { ProtectedRoute } from '@/components/layout/protected-route';
import { ThemeProvider } from '@/app/components/ThemeProvider';
import AppHeader from '@/app/components/AppHeader';
import InstallPrompt from '@/app/components/InstallPrompt';
import BottomNav from '@/app/components/BottomNav';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ProtectedRoute>
          <div className="min-h-screen flex flex-col transition-colors bg-slate-50 text-slate-900 dark:bg-[#05050f] dark:text-white">
            <AppHeader />
            <main className="flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 overflow-auto">
              {children}
            <InstallPrompt />
            </main>
            <BottomNav />
          </div>
        </ProtectedRoute>
      </AuthProvider>
    </ThemeProvider>
  );
}
