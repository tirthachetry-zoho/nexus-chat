// Simple encryption using Web Crypto API
export class MessageEncryption {
  private static generateKey(chatId: string): string {
    // Generate a consistent key based on chatId
    const seed = chatId.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
    return `nexus-chat-key-${seed}-${chatId.length}`
  }

  private static xorCipher(text: string, key: string): string {
    let result = ''
    for (let i = 0; i < text.length; i++) {
      const textChar = text.charCodeAt(i)
      const keyChar = key.charCodeAt(i % key.length)
      result += String.fromCharCode(textChar ^ keyChar)
    }
    return result
  }

  static encrypt(text: string, chatId: string): string {
    if (!text || !chatId) return text
    
    try {
      const key = this.generateKey(chatId)
      const encrypted = this.xorCipher(text, key)
      // Convert to base64 for safe storage
      return btoa(encrypted)
    } catch (error) {
      console.error('Encryption failed:', error)
      return text // Fallback to plain text
    }
  }

  static decrypt(encryptedText: string, chatId: string): string {
    if (!encryptedText || !chatId) return encryptedText
    
    try {
      const key = this.generateKey(chatId)
      // Decode from base64
      const decoded = atob(encryptedText)
      return this.xorCipher(decoded, key)
    } catch (error) {
      console.error('Decryption failed:', error)
      return encryptedText // Fallback to plain text
    }
  }

  // Generate a unique key for global chat
  static getGlobalChatKey(): string {
    return 'nexus-global-chat-2024'
  }
}

// Alternative stronger encryption using Web Crypto API (for future enhancement)
export class AdvancedEncryption {
  private static async generateKey(): Promise<CryptoKey> {
    return await crypto.subtle.generateKey(
      {
        name: 'AES-GCM',
        length: 256
      },
      true,
      ['encrypt', 'decrypt']
    )
  }

  private static async deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
    const encoder = new TextEncoder()
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits', 'deriveKey']
    )

    // Create a proper ArrayBuffer from the salt
    const saltBuffer = new ArrayBuffer(salt.length)
    const saltView = new Uint8Array(saltBuffer)
    saltView.set(salt)

    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBuffer,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )
  }

  static async encrypt(text: string, password: string): Promise<{ encrypted: string; iv: string }> {
    const encoder = new TextEncoder()
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const key = await this.deriveKey(password, salt)
    const iv = crypto.getRandomValues(new Uint8Array(12))

    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv
      },
      key,
      encoder.encode(text)
    )

    // Convert Uint8Array to string properly
    const encryptedArray = new Uint8Array(encrypted)
    const encryptedString = String.fromCharCode.apply(null, Array.from(encryptedArray))
    const ivString = String.fromCharCode.apply(null, Array.from(iv))

    return {
      encrypted: btoa(encryptedString),
      iv: btoa(ivString)
    }
  }

  static async decrypt(encryptedData: { encrypted: string; iv: string }, password: string): Promise<string> {
    const decoder = new TextDecoder()
    const salt = new Uint8Array(16) // In production, store and use actual salt
    const key = await this.deriveKey(password, salt)
    
    // Convert base64 strings back to Uint8Array properly
    const ivString = atob(encryptedData.iv)
    const ivArray = new Uint8Array(ivString.split('').map(c => c.charCodeAt(0)))
    
    const encryptedString = atob(encryptedData.encrypted)
    const encryptedArray = new Uint8Array(encryptedString.split('').map(c => c.charCodeAt(0)))

    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivArray
      },
      key,
      encryptedArray
    )

    return decoder.decode(decrypted)
  }
}
