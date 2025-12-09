'use client'

import { AuthProvider, useAuth } from '@/components/FirebaseProvider'
import AuthForms from '@/components/AuthForms'
import ChatRoom from '@/components/ChatRoom'

function HomeContent() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center gradient-bg">
        <div className="text-white text-xl">Loading...</div>
      </div>
    )
  }

  return user ? <ChatRoom /> : <AuthForms />
}

export default function Home() {
  return (
    <AuthProvider>
      <HomeContent />
    </AuthProvider>
  )
}
