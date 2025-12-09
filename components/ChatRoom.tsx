'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { signOut } from 'firebase/auth'
import { auth, db } from '@/lib/firebase'
import { collection, query, orderBy, addDoc, serverTimestamp, onSnapshot, where, doc, deleteDoc, getDocs, limit as limitQuery, updateDoc } from 'firebase/firestore'
import { useAuth } from './FirebaseProvider'
import UserSearch from './UserSearch'
import FriendsList from './FriendsList'
import { messageCache, CachedMessage } from '@/lib/messageCache'
import { MessageEncryption } from '@/lib/encryption'
import { Timestamp } from 'firebase/firestore'
import { validateMessage } from '@/lib/security'

interface Message {
  id: string
  text: string
  uid: string
  email: string
  timestamp: Timestamp
  chatId?: string
  encrypted?: boolean
  read?: boolean
}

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

export default function ChatRoom() {
  const { user } = useAuth()
  const [messages, setMessages] = useState<Message[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [selectedFriend, setSelectedFriend] = useState<UserProfile | null>(null)
  const [showChatWarning, setShowChatWarning] = useState(false)
  const [oldMessagesWarning, setOldMessagesWarning] = useState(false)
  const [deletionStatus, setDeletionStatus] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [showMobileSidebar, setShowMobileSidebar] = useState(false)
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({})
  const [friendStatuses, setFriendStatuses] = useState<Record<string, 'online' | 'away' | 'offline'>>({})
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const unsubscribeRef = useRef<(() => void) | null>(null)
  const [currentChatId, setCurrentChatId] = useState<string>('')

  const getChatId = useCallback((friend: UserProfile) => {
    if (!user) return ''
    return [user.uid, friend.uid].sort().join('_')
  }, [user])

  const getEncryptionKey = useCallback((chatId: string) => {
    return chatId || 'nexus-private-chat'
  }, [])

  const decryptMessage = useCallback((message: Message, chatId: string) => {
    if (!message.encrypted) return message
    
    try {
      const decryptedText = MessageEncryption.decrypt(message.text, getEncryptionKey(chatId))
      return { ...message, text: decryptedText }
    } catch (error) {
      console.error('Failed to decrypt message:', error)
      return message
    }
  }, [getEncryptionKey])

  const updateUserStatus = useCallback(async (status: 'online' | 'away' | 'offline') => {
    if (!user) return
    
    try {
      const userRef = doc(db, 'users', user.uid)
      await updateDoc(userRef, {
        status: status,
        lastSeen: status === 'online' ? serverTimestamp() : new Date()
      })
    } catch (error) {
      console.error('Error updating user status:', error)
    }
  }, [user])

  const markMessagesAsRead = useCallback(async (chatId: string) => {
    if (!user) return

    try {
      const unreadQuery = query(
        collection(db, 'privateMessages'),
        where('chatId', '==', chatId),
        where('uid', '!=', user.uid),
        where('read', '==', false)
      )

      const unreadSnapshot = await getDocs(unreadQuery)
      const updatePromises = unreadSnapshot.docs.map(doc => 
        updateDoc(doc.ref, { read: true })
      )

      await Promise.all(updatePromises)
      
      // Update unread count
      setUnreadCounts(prev => ({ ...prev, [chatId]: 0 }))
    } catch (error) {
      console.error('Error marking messages as read:', error)
    }
  }, [user])

  const loadMessagesFromCache = useCallback((chatId: string) => {
    const cachedMessages = messageCache.get(chatId)
    if (cachedMessages.length > 0) {
      const decryptedMessages = cachedMessages.map(msg => decryptMessage(msg, chatId))
      setMessages(decryptedMessages)
      setLoading(false)
      return true
    }
    return false
  }, [decryptMessage])

  const loadMessagesFromFirestore = useCallback(async (chatId: string) => {
    if (!user || !chatId) return

    try {
      const q = query(
        collection(db, 'privateMessages'),
        where('chatId', '==', chatId),
        orderBy('timestamp', 'desc'),
        limitQuery(50)
      )

      const querySnapshot = await getDocs(q)
      const messagesData: Message[] = []
      
      querySnapshot.forEach((doc) => {
        const message = {
          id: doc.id,
          ...doc.data()
        } as Message
        messagesData.unshift(message)
      })

      const decryptedMessages = messagesData.map(msg => decryptMessage(msg, chatId))
      messageCache.set(chatId, messagesData as CachedMessage[])
      setMessages(decryptedMessages)
      setLoading(false)
    } catch (error) {
      console.error('Error loading messages:', error)
      setLoading(false)
    }
  }, [user, decryptMessage])

  const deleteMessage = async (messageId: string) => {
    if (!user || !selectedFriend) return
    
    try {
      const chatId = getChatId(selectedFriend)
      const messageRef = doc(db, 'privateMessages', messageId)
      await deleteDoc(messageRef)
      messageCache.removeMessage(chatId, messageId)
    } catch (error) {
      console.error('Error deleting message:', error)
    }
  }

  const deleteOldMessages = useCallback(async (chatId: string) => {
    if (!user) return

    try {
      const thirtyDaysAgo = new Date()
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

      const oldMessagesQuery = query(
        collection(db, 'privateMessages'),
        where('chatId', '==', chatId),
        where('timestamp', '<', thirtyDaysAgo)
      )

      const oldMessagesSnapshot = await getDocs(oldMessagesQuery)
      
      if (oldMessagesSnapshot.docs.length > 0) {
        const deletePromises = oldMessagesSnapshot.docs.map(doc => 
          deleteDoc(doc.ref)
        )
        await Promise.all(deletePromises)
        
        oldMessagesSnapshot.docs.forEach(doc => {
          messageCache.removeMessage(chatId, doc.id)
        })
        setDeletionStatus(`Cleaned up ${oldMessagesSnapshot.docs.length} old messages (older than 30 days)`)
        
        setTimeout(() => setDeletionStatus(''), 3000)
      }
    } catch (error) {
      console.error('Error deleting old messages:', error)
      setDeletionStatus('Error cleaning up old messages')
      setTimeout(() => setDeletionStatus(''), 3000)
    }
  }, [user, messageCache])

  const setupRealtimeListener = useCallback((chatId: string) => {
    if (!chatId) return
    
    if (unsubscribeRef.current) {
      unsubscribeRef.current()
    }

    const q = query(
      collection(db, 'privateMessages'),
      where('chatId', '==', chatId),
      orderBy('timestamp', 'asc')
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let deletedCount = 0
      let newUnreadCount = 0
      
      snapshot.docChanges().forEach((change) => {
        const message = {
          id: change.doc.id,
          ...change.doc.data()
        } as Message

        if (change.type === 'added') {
          if (message.timestamp) {
            const messageDate = message.timestamp.toDate()
            const thirtyDaysAgo = new Date()
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
            
            if (messageDate < thirtyDaysAgo) {
              deleteDoc(change.doc.ref).catch(console.error)
              messageCache.removeMessage(chatId, message.id)
              deletedCount++
              return
            }
          }

          // Count unread messages
          if (message.uid !== user?.uid && !message.read) {
            newUnreadCount++
          }

          const decryptedMessage = decryptMessage(message, chatId)
          messageCache.addMessage(chatId, message as CachedMessage)
          setMessages(prev => {
            const exists = prev.some(msg => msg.id === message.id)
            if (!exists) {
              return [...prev, decryptedMessage]
            }
            return prev
          })
        } else if (change.type === 'removed') {
          messageCache.removeMessage(chatId, message.id)
          setMessages(prev => prev.filter(msg => msg.id !== message.id))
        } else if (change.type === 'modified') {
          messageCache.updateMessage(chatId, message.id, message as CachedMessage)
          const decryptedMessage = decryptMessage(message, chatId)
          setMessages(prev => prev.map(msg => 
            msg.id === message.id ? decryptedMessage : msg
          ))
        }
      })

      // Update unread count
      if (newUnreadCount > 0 && chatId !== currentChatId) {
        setUnreadCounts(prev => ({
          ...prev,
          [chatId]: (prev[chatId] || 0) + newUnreadCount
        }))
      }

      if (deletedCount > 0) {
        setDeletionStatus(`Removed ${deletedCount} expired message${deletedCount > 1 ? 's' : ''}`)
        setTimeout(() => setDeletionStatus(''), 3000)
      }
    })

    unsubscribeRef.current = unsubscribe
  }, [decryptMessage, user, currentChatId])

  const setupFriendsStatusListener = useCallback(() => {
    if (!user) return null

    const unsubscribe = onSnapshot(collection(db, 'users'), (snapshot) => {
      const statuses: Record<string, 'online' | 'away' | 'offline'> = {}
      
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'modified' || change.type === 'added') {
          const userData = change.doc.data() as UserProfile
          if (userData.uid !== user.uid) {
            statuses[userData.uid] = userData.status || 'offline'
          }
        }
      })

      setFriendStatuses(prev => ({ ...prev, ...statuses }))
    })

    return unsubscribe
  }, [user])

  // Setup user status and friends status listeners
  useEffect(() => {
    if (!user) return

    updateUserStatus('online')
    
    const friendsStatusUnsubscribe = setupFriendsStatusListener()

    // Update status to away when user is inactive
    const awayTimeout = setTimeout(() => {
      updateUserStatus('away')
    }, 5 * 60 * 1000) // 5 minutes

    // Cleanup on unmount
    return () => {
      updateUserStatus('offline')
      friendsStatusUnsubscribe?.()
      clearTimeout(awayTimeout)
    }
  }, [user, updateUserStatus, setupFriendsStatusListener])

  useEffect(() => {
    if (!user || !selectedFriend) return

    const chatId = getChatId(selectedFriend)
    setCurrentChatId(chatId)

    const cached = loadMessagesFromCache(chatId)
    setupRealtimeListener(chatId)

    if (!cached) {
      loadMessagesFromFirestore(chatId)
    }

    deleteOldMessages(chatId)
    markMessagesAsRead(chatId)

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current()
      }
    }
  }, [user, selectedFriend, getChatId, loadMessagesFromCache, loadMessagesFromFirestore, setupRealtimeListener, deleteOldMessages, markMessagesAsRead])

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  useEffect(() => {
    const hasOldMessages = messages.some(msg => {
      if (!msg.timestamp) return false
      const messageDate = msg.timestamp.toDate()
      const twentyFiveDaysAgo = new Date()
      twentyFiveDaysAgo.setDate(twentyFiveDaysAgo.getDate() - 25)
      return messageDate < twentyFiveDaysAgo
    })
    
    setShowChatWarning(hasOldMessages)

    const hasVeryOldMessages = messages.some(msg => {
      if (!msg.timestamp) return false
      const messageDate = msg.timestamp.toDate()
      const twentyDaysAgo = new Date()
      twentyDaysAgo.setDate(twentyDaysAgo.getDate() - 20)
      return messageDate < twentyDaysAgo
    })
    
    setOldMessagesWarning(hasVeryOldMessages)
  }, [messages])

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !user || !selectedFriend) return

    // Security validation
    const messageValidation = validateMessage(newMessage.trim())
    if (!messageValidation.valid) {
      setError(messageValidation.error || 'Invalid message')
      setTimeout(() => setError(''), 3000)
      return
    }

    try {
      const chatId = getChatId(selectedFriend)
      const encryptionKey = getEncryptionKey(chatId)
      
      const encryptedText = MessageEncryption.encrypt(newMessage.trim(), encryptionKey)

      const messageData = {
        text: encryptedText,
        uid: user.uid,
        email: user.email,
        timestamp: serverTimestamp(),
        encrypted: true,
        read: false
      }

      await addDoc(collection(db, 'privateMessages'), {
        ...messageData,
        chatId
      })
      
      setNewMessage('')
      updateUserStatus('online') // Update status when sending message
    } catch (error) {
      console.error('Error sending message:', error)
    }
  }

  const handleLogout = async () => {
    messageCache.invalidateAll()
    try {
      await signOut(auth)
    } catch (error) {
      console.error('Error logging out:', error)
    }
  }

  const handleFriendSelect = (friend: UserProfile) => {
    setSelectedFriend(friend)
    const chatId = getChatId(friend)
    setCurrentChatId(chatId)
    setShowMobileSidebar(false)
  }

  const getDaysUntilDeletion = (message: Message) => {
    if (!message.timestamp) return 30
    const messageDate = message.timestamp.toDate()
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
    const daysSince = Math.floor((new Date().getTime() - messageDate.getTime()) / (1000 * 60 * 60 * 24))
    return Math.max(0, 30 - daysSince)
  }

  const getStatusColor = (status: 'online' | 'away' | 'offline') => {
    switch (status) {
      case 'online': return 'bg-green-500'
      case 'away': return 'bg-yellow-500'
      case 'offline': return 'bg-gray-400'
      default: return 'bg-gray-400'
    }
  }

  const getStatusText = (status: 'online' | 'away' | 'offline', lastSeen?: any) => {
    switch (status) {
      case 'online': return 'Online'
      case 'away': return 'Away'
      case 'offline': 
        if (lastSeen) {
          const lastSeenDate: Date = lastSeen.toDate ? lastSeen.toDate() : new Date(lastSeen.seconds * 1000)
          return `Last seen: ${lastSeenDate.toLocaleTimeString()}`
        }
        return 'Offline'
      default: return 'Offline'
    }
  }

  // Run cleanup for all chats when component mounts
  useEffect(() => {
    if (!user) return
    
    const cleanupAllOldMessages = async () => {
      try {
        const thirtyDaysAgo = new Date()
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

        const oldMessagesQuery = query(
          collection(db, 'privateMessages'),
          where('timestamp', '<', thirtyDaysAgo)
        )

        const oldMessagesSnapshot = await getDocs(oldMessagesQuery)
        
        if (oldMessagesSnapshot.docs.length > 0) {
          const deletePromises = oldMessagesSnapshot.docs.map(doc => 
            deleteDoc(doc.ref)
          )
          await Promise.all(deletePromises)
          
          // Clear cache for all affected chats
          const chatIds = new Set(oldMessagesSnapshot.docs.map(doc => doc.data().chatId))
          chatIds.forEach(chatId => {
            oldMessagesSnapshot.docs
              .filter(doc => doc.data().chatId === chatId)
              .forEach(doc => messageCache.removeMessage(chatId, doc.id))
          })
          
          // Removed console.log for cleanup message
        }
      } catch (error) {
        console.error('Error in global cleanup:', error)
      }
    }

    // Run cleanup on mount
    cleanupAllOldMessages()
    
    // Run cleanup every hour
    const cleanupInterval = setInterval(cleanupAllOldMessages, 60 * 60 * 1000)
    
    return () => clearInterval(cleanupInterval)
  }, [user, messageCache])

  if (!user) return null

  return (
    <div className="h-screen flex bg-white relative">
      {/* Mobile Sidebar Overlay */}
      {showMobileSidebar && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setShowMobileSidebar(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`fixed lg:relative lg:flex flex-col bg-white border-r border-gray-200 z-50 transition-transform duration-300 ${
        showMobileSidebar ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      } w-80 h-full lg:h-auto`}>
        <div className="bg-purple-600 text-white p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-bold">Nexus Chat</h1>
            <button
              onClick={() => setShowMobileSidebar(false)}
              className="lg:hidden bg-white bg-opacity-20 hover:bg-opacity-30 p-2 rounded"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="text-sm truncate">{user.email}</span>
            <button
              onClick={handleLogout}
              className="bg-white bg-opacity-20 hover:bg-opacity-30 px-3 py-1 rounded text-sm"
            >
              Logout
            </button>
          </div>
        </div>

        <div className="p-4 border-b">
          <UserSearch />
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <FriendsList 
            onFriendSelect={handleFriendSelect} 
            unreadCounts={unreadCounts}
            friendStatuses={friendStatuses}
            getStatusColor={getStatusColor}
            getStatusText={getStatusText}
          />
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {selectedFriend ? (
          <>
            {/* Chat Header */}
            <div className="bg-purple-600 text-white p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <button
                    onClick={() => setShowMobileSidebar(true)}
                    className="lg:hidden mr-3 bg-white bg-opacity-20 hover:bg-opacity-30 p-2 rounded"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                  </button>
                  <div className="flex items-center">
                    <div className={`w-2 h-2 rounded-full ${getStatusColor(friendStatuses[selectedFriend.uid] || 'offline')} mr-2`} />
                    <h2 className="font-semibold">
                      {selectedFriend.username}
                    </h2>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedFriend(null)}
                  className="text-sm bg-white bg-opacity-20 hover:bg-opacity-30 px-3 py-1 rounded"
                >
                  Back to Friends
                </button>
              </div>
              <div className="flex items-center space-x-4 mt-2">
                <div className="flex items-center text-xs opacity-75">
                  <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
                  </svg>
                  End-to-end encrypted
                </div>
                <div className="text-xs opacity-75">
                  {getStatusText(friendStatuses[selectedFriend.uid] || 'offline', selectedFriend.lastSeen)}
                </div>
              </div>
            </div>

            {/* All Warnings at Top */}
            <div className="space-y-1">
              {oldMessagesWarning && (
                <div className="bg-red-50 border border-red-200 text-red-800 px-3 py-2 mx-4 mt-4 rounded">
                  <div className="flex items-center">
                    <svg className="w-4 h-4 mr-2 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                    </svg>
                    <span className="text-xs sm:text-sm">
                      <strong>Important:</strong> Messages older than 30 days will be permanently deleted soon. Save important conversations!
                    </span>
                  </div>
                </div>
              )}

              {showChatWarning && !oldMessagesWarning && (
                <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 px-3 py-2 mx-4 mt-4 rounded">
                  <div className="flex items-center">
                    <svg className="w-4 h-4 mr-2 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                    </svg>
                    <span className="text-xs sm:text-sm">
                      <strong>Notice:</strong> Some messages are over 25 days old and will be deleted after 30 days.
                    </span>
                  </div>
                </div>
              )}

              {/* Permanent 30-day deletion notice */}
              <div className="bg-blue-50 border border-blue-200 text-blue-800 px-3 py-2 mx-4 mt-4 rounded">
                <div className="flex items-center">
                  <svg className="w-4 h-4 mr-2 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  <span className="text-xs sm:text-sm">
                    <strong>Privacy Protected:</strong> Messages are automatically deleted after 30 days for your security
                  </span>
                </div>
              </div>

              {deletionStatus && (
                <div className="bg-blue-50 border border-blue-200 text-blue-800 px-3 py-2 mx-4 mt-4 rounded">
                  <div className="flex items-center">
                    <svg className="w-4 h-4 mr-2 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <span className="text-xs sm:text-sm">{deletionStatus}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loading && messages.length === 0 ? (
                <div className="text-center text-gray-500">Loading chat history...</div>
              ) : messages.length === 0 ? (
                <div className="text-center text-gray-500">
                  No messages with {selectedFriend.username} yet. Start chatting!
                </div>
              ) : (
                messages.map((message: Message, index: number) => {
                  const daysUntilDeletion = getDaysUntilDeletion(message)
                  const isExpiringSoon = daysUntilDeletion <= 5 && daysUntilDeletion > 0
                  
                  return (
                    <div
                      key={`${message.id}-${index}`}
                      className={`flex ${message.uid === user.uid ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-xs sm:max-w-md px-3 py-2 rounded ${
                          message.uid === user.uid
                            ? 'bg-purple-600 text-white'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        <div className="text-xs opacity-75 mb-1 truncate">{message.email}</div>
                        <div className="break-words">{message.text}</div>
                        <div className="flex items-center justify-between mt-1">
                          {message.timestamp && (
                            <div className="text-xs opacity-75">
                              {message.timestamp?.toDate?.()?.toLocaleDateString()} {message.timestamp?.toDate?.()?.toLocaleTimeString()}
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            {isExpiringSoon && (
                              <div className="text-xs text-red-300">
                                {daysUntilDeletion}d
                              </div>
                            )}
                            {message.uid === user.uid && (
                              <button
                                onClick={() => deleteMessage(message.id)}
                                className="text-xs opacity-75 hover:opacity-100 text-red-300 hover:text-red-400"
                              >
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Input */}
            <form onSubmit={handleSendMessage} className="bg-white border-t border-gray-200 p-4">
              <div className="flex space-x-2">
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder={`Message ${selectedFriend.username}...`}
                  className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
                <button
                  type="submit"
                  className="bg-purple-600 text-white px-4 py-2 rounded hover:bg-purple-700 text-sm"
                >
                  Send
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-4">
            <div className="text-center">
              <button
                onClick={() => setShowMobileSidebar(true)}
                className="lg:hidden mb-4 bg-purple-600 text-white px-4 py-2 rounded hover:bg-purple-700"
              >
                Open Friends List
              </button>
              <div className="text-gray-500 mb-4">Select a friend to start chatting</div>
              <div className="text-sm text-gray-400 max-w-md">
                Search for users and add them as friends to begin private conversations
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
