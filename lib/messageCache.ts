interface CachedMessage {
  id: string
  text: string
  uid: string
  email: string
  timestamp: any
  chatId?: string
  cachedAt: number
}

interface CacheData {
  messages: CachedMessage[]
  lastUpdated: number
  chatId: string
}

class MessageCache {
  private cache = new Map<string, CacheData>()
  private maxAge = 5 * 60 * 1000 // 5 minutes
  private maxCacheSize = 1000

  get(chatId: string): CachedMessage[] {
    const cached = this.cache.get(chatId)
    if (!cached) return []

    const now = Date.now()
    if (now - cached.lastUpdated > this.maxAge) {
      this.cache.delete(chatId)
      return []
    }

    // Filter out messages older than 30 days
    const thirtyDaysAgo = now - (30 * 24 * 60 * 60 * 1000)
    return cached.messages.filter(msg => {
      if (!msg.timestamp) return true
      const messageTime = msg.timestamp instanceof Date ? 
        msg.timestamp.getTime() : 
        msg.timestamp.toDate().getTime()
      return messageTime > thirtyDaysAgo
    })
  }

  set(chatId: string, messages: CachedMessage[]): void {
    const now = Date.now()
    
    // Limit cache size
    if (this.cache.size >= this.maxCacheSize) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey) {
        this.cache.delete(oldestKey)
      }
    }

    this.cache.set(chatId, {
      messages: messages.map(msg => ({ ...msg, cachedAt: now })),
      lastUpdated: now,
      chatId
    })
  }

  invalidate(chatId: string): void {
    this.cache.delete(chatId)
  }

  invalidateAll(): void {
    this.cache.clear()
  }

  addMessage(chatId: string, message: CachedMessage): void {
    const cached = this.cache.get(chatId)
    if (cached) {
      // Check if message already exists to avoid duplicates
      const existingIndex = cached.messages.findIndex(msg => msg.id === message.id)
      if (existingIndex === -1) {
        cached.messages.push({ ...message, cachedAt: Date.now() })
        cached.lastUpdated = Date.now()
      }
    }
  }

  updateMessage(chatId: string, messageId: string, updates: Partial<CachedMessage>): void {
    const cached = this.cache.get(chatId)
    if (cached) {
      const messageIndex = cached.messages.findIndex(msg => msg.id === messageId)
      if (messageIndex !== -1) {
        cached.messages[messageIndex] = { ...cached.messages[messageIndex], ...updates }
        cached.lastUpdated = Date.now()
      }
    }
  }

  removeMessage(chatId: string, messageId: string): void {
    const cached = this.cache.get(chatId)
    if (cached) {
      cached.messages = cached.messages.filter(msg => msg.id !== messageId)
      cached.lastUpdated = Date.now()
    }
  }

  getStats() {
    return {
      cacheSize: this.cache.size,
      maxCacheSize: this.maxCacheSize,
      maxAge: this.maxAge
    }
  }
}

export const messageCache = new MessageCache()
export type { CachedMessage, CacheData }
