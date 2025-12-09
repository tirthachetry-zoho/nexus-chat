'use client'

import { useState, useEffect, useCallback } from 'react'
import { db } from '@/lib/firebase'
import { collection, query, where, getDocs, doc, updateDoc, arrayUnion } from 'firebase/firestore'
import { useAuth } from './FirebaseProvider'

interface UserProfile {
  uid: string
  email: string
  username: string
  createdAt: any
  friends: string[]
  friendRequests: string[]
}

export default function UserSearch() {
  const { user } = useAuth()
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(false)
  const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null)

  const loadCurrentUserProfile = useCallback(async () => {
    if (!user) return
    
    try {
      const userDoc = await getDocs(query(collection(db, 'users'), where('uid', '==', user.uid)))
      if (!userDoc.empty) {
        setCurrentUserProfile(userDoc.docs[0].data() as UserProfile)
      }
    } catch (error) {
      console.error('Error loading user profile:', error)
    }
  }, [user])

  useEffect(() => {
    if (user) {
      loadCurrentUserProfile()
    }
  }, [user, loadCurrentUserProfile])

  const searchUsers = async () => {
    if (!searchQuery.trim() || loading) return
    
    setLoading(true)
    try {
      const queryLower = searchQuery.toLowerCase().trim()
      
      // Get all users and filter client-side for more reliable search
      const allUsersQuery = query(collection(db, 'users'))
      const querySnapshot = await getDocs(allUsersQuery)
      
      const allResults = new Map<string, UserProfile>()
      
      querySnapshot.forEach((doc) => {
        const userData = doc.data() as UserProfile
        if (userData.uid !== user?.uid) {
          // Check if username or email contains the search query (case insensitive)
          const usernameMatch = userData.username.toLowerCase().includes(queryLower)
          const emailMatch = userData.email.toLowerCase().includes(queryLower)
          
          if (usernameMatch || emailMatch) {
            allResults.set(userData.uid, userData)
          }
        }
      })
      
      setSearchResults(Array.from(allResults.values()))
    } catch (error) {
      console.error('Error searching users:', error)
    } finally {
      setLoading(false)
    }
  }

  const addFriendDirectly = async (targetUser: UserProfile) => {
    if (!user || !currentUserProfile) return
    
    try {
      // Add friend to current user's friends list
      const currentUserRef = doc(db, 'users', user.uid)
      await updateDoc(currentUserRef, {
        friends: arrayUnion(targetUser.uid)
      })
      
      // Add current user to target user's friends list
      const targetUserRef = doc(db, 'users', targetUser.uid)
      await updateDoc(targetUserRef, {
        friends: arrayUnion(user.uid)
      })
      
      // Remove from search results after adding
      setSearchResults(prev => prev.filter(u => u.uid !== targetUser.uid))
      
      // Reload current user profile to update friends list
      await loadCurrentUserProfile()
      
      // Trigger friends list refresh by emitting a custom event
      window.dispatchEvent(new CustomEvent('friendsListUpdated'))
    } catch (error) {
      console.error('Error adding friend:', error)
    }
  }

  const isAlreadyFriend = (userId: string) => {
    return currentUserProfile?.friends.includes(userId) || false
  }

  return (
    <div className="space-y-3">
      <div className="flex space-x-2">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && searchUsers()}
          placeholder="Search by username or email..."
          className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-purple-500"
        />
        <button
          onClick={searchUsers}
          disabled={loading || !searchQuery.trim()}
          className="px-4 py-2 text-sm bg-purple-600 text-white rounded hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? '...' : 'Search'}
        </button>
      </div>
      
      {searchResults.length > 0 && (
        <div className="border border-gray-200 rounded max-h-48 overflow-y-auto">
          {searchResults.map((userProfile) => (
            <div key={userProfile.uid} className="p-2 border-b border-gray-100 last:border-b-0">
              <div className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900 truncate">
                    {userProfile.username}
                  </div>
                  <div className="text-xs text-gray-500 truncate">
                    {userProfile.email}
                  </div>
                </div>
                <div className="ml-2">
                  {isAlreadyFriend(userProfile.uid) ? (
                    <span className="text-xs text-green-600">Friend</span>
                  ) : (
                    <button
                      onClick={() => addFriendDirectly(userProfile)}
                      className="text-xs px-2 py-1 bg-purple-600 text-white rounded hover:bg-purple-700"
                    >
                      Add
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
