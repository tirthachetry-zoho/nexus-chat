'use client'

import { useState, useEffect, useCallback } from 'react'
import { db } from '@/lib/firebase'
import { doc, getDoc, updateDoc, arrayRemove, arrayUnion, getDocs, collection, query, where } from 'firebase/firestore'
import { useAuth } from './FirebaseProvider'

interface UserProfile {
  uid: string
  email: string
  username: string
  createdAt: any
  friends: string[]
  friendRequests: string[]
  status?: 'online' | 'away' | 'offline'
  lastSeen?: any
}

interface FriendsListProps {
  onFriendSelect: (friend: UserProfile) => void
  unreadCounts: Record<string, number>
  friendStatuses: Record<string, 'online' | 'away' | 'offline'>
  getStatusColor: (status: 'online' | 'away' | 'offline') => string
  getStatusText: (status: 'online' | 'away' | 'offline', lastSeen?: any) => string
}

export default function FriendsList({ 
  onFriendSelect, 
  unreadCounts, 
  friendStatuses, 
  getStatusColor, 
  getStatusText 
}: FriendsListProps) {
  const { user } = useAuth()
  const [friends, setFriends] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)

  const loadFriendsAndRequests = useCallback(async () => {
    if (!user) return
    
    try {
      const userDocRef = doc(db, 'users', user.uid)
      const userDoc = await getDoc(userDocRef)
      
      if (!userDoc.exists()) return
      
      const userData = userDoc.data() as UserProfile
      
      const friendsData: UserProfile[] = []
      if (userData.friends.length > 0) {
        const friendsQuery = query(collection(db, 'users'), where('uid', 'in', userData.friends))
        const friendsSnapshot = await getDocs(friendsQuery)
        friendsSnapshot.forEach((doc) => {
          friendsData.push(doc.data() as UserProfile)
        })
      }
      
      setFriends(friendsData)
    } catch (error) {
      console.error('Error loading friends:', error)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (user) {
      loadFriendsAndRequests()
    }
  }, [user, loadFriendsAndRequests])

  useEffect(() => {
    // Listen for custom event when friends list is updated
    const handleFriendsUpdate = () => {
      loadFriendsAndRequests()
    }

    window.addEventListener('friendsListUpdated', handleFriendsUpdate)

    return () => {
      window.removeEventListener('friendsListUpdated', handleFriendsUpdate)
    }
  }, [loadFriendsAndRequests])

  const removeFriend = async (friendId: string) => {
    if (!user) return
    
    try {
      // Remove friend from current user's friends list
      const currentUserRef = doc(db, 'users', user.uid)
      await updateDoc(currentUserRef, {
        friends: arrayRemove(friendId)
      })
      
      // Remove current user from friend's friends list
      const friendRef = doc(db, 'users', friendId)
      await updateDoc(friendRef, {
        friends: arrayRemove(user.uid)
      })
      
      // Reload friends list
      await loadFriendsAndRequests()
    } catch (error) {
      console.error('Error removing friend:', error)
    }
  }

  const getChatId = (friend: UserProfile) => {
    if (!user) return ''
    return [user.uid, friend.uid].sort().join('_')
  }

  // Sort friends by status and unread count
  const sortedFriends = [...friends].sort((a, b) => {
    const aStatus = friendStatuses[a.uid] || 'offline'
    const bStatus = friendStatuses[b.uid] || 'offline'
    
    // Online friends first
    if (aStatus === 'online' && bStatus !== 'online') return -1
    if (bStatus === 'online' && aStatus !== 'online') return 1
    
    // Then by unread count
    const aUnread = unreadCounts[getChatId(a)] || 0
    const bUnread = unreadCounts[getChatId(b)] || 0
    if (aUnread > bUnread) return -1
    if (bUnread > aUnread) return 1
    
    // Then by username
    return a.username.localeCompare(b.username)
  })

  return (
    <div className="space-y-4">
      {loading ? (
        <div className="text-center text-gray-500 text-sm">Loading...</div>
      ) : (
        <>
          {sortedFriends.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-gray-900 mb-2">Friends</h3>
              <div className="space-y-1">
                {sortedFriends.map((friend) => {
                  const chatId = getChatId(friend)
                  const unreadCount = unreadCounts[chatId] || 0
                  const status = friendStatuses[friend.uid] || 'offline'
                  
                  return (
                    <div
                      key={friend.uid}
                      className="flex items-center justify-between p-2 border border-gray-200 rounded hover:bg-gray-50 cursor-pointer relative"
                      onClick={() => onFriendSelect(friend)}
                    >
                      <div className="flex items-center flex-1 min-w-0">
                        <div className={`w-2 h-2 rounded-full ${getStatusColor(status)} mr-2 flex-shrink-0`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-gray-900 truncate flex items-center">
                            {friend.username}
                            {unreadCount > 0 && (
                              <span className="ml-2 bg-red-500 text-white text-xs rounded-full px-2 py-0.5 min-w-[20px] text-center">
                                {unreadCount > 99 ? '99+' : unreadCount}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-500 truncate flex items-center">
                            {friend.email}
                            <span className="ml-2 text-xs text-gray-400">
                              {getStatusText(status, friend.lastSeen)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 ml-2">
                        <div className="text-xs text-purple-600">Chat</div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            removeFriend(friend.uid)
                          }}
                          className="text-xs px-2 py-1 bg-red-600 text-white rounded hover:bg-red-700"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          
          {!loading && sortedFriends.length === 0 && (
            <div className="text-center text-gray-500 text-sm">
              No friends yet. Search for users above to add friends!
            </div>
          )}
        </>
      )}
    </div>
  )
}
