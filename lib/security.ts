// Security utilities for rate limiting and DDOS protection

interface RateLimitEntry {
  count: number
  lastReset: number
  blocked: boolean
}

class SecurityManager {
  private static instance: SecurityManager
  private rateLimits = new Map<string, RateLimitEntry>()
  private blockedIPs = new Set<string>()
  private suspiciousActivities = new Map<string, number>()

  private constructor() {}

  static getInstance(): SecurityManager {
    if (!SecurityManager.instance) {
      SecurityManager.instance = new SecurityManager()
    }
    return SecurityManager.instance
  }

  // Rate limiting for API calls
  checkRateLimit(identifier: string, maxRequests: number = 100, windowMs: number = 60000): boolean {
    const now = Date.now()
    let entry = this.rateLimits.get(identifier)

    if (!entry) {
      entry = {
        count: 1,
        lastReset: now,
        blocked: false
      }
      this.rateLimits.set(identifier, entry)
      return true
    }

    // Reset if window expired
    if (now - entry.lastReset > windowMs) {
      entry.count = 1
      entry.lastReset = now
      entry.blocked = false
      return true
    }

    // Check if blocked
    if (entry.blocked) {
      return false
    }

    // Increment and check limit
    entry.count++
    if (entry.count > maxRequests) {
      entry.blocked = true
      this.blockedIPs.add(identifier)
      return false
    }

    return true
  }

  // Detect suspicious activity patterns
  detectSuspiciousActivity(identifier: string, activity: string): void {
    const key = `${identifier}:${activity}`
    const count = this.suspiciousActivities.get(key) || 0
    this.suspiciousActivities.set(key, count + 1)

    // Auto-block if too many suspicious activities
    if (count > 10) {
      this.blockedIPs.add(identifier)
    }
  }

  // Check if IP is blocked
  isBlocked(identifier: string): boolean {
    return this.blockedIPs.has(identifier)
  }

  // Validate input for security
  validateInput(input: string, maxLength: number = 1000): boolean {
    if (!input || typeof input !== 'string') return false
    if (input.length > maxLength) return false
    
    // Check for common attack patterns
    const dangerousPatterns = [
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      /javascript:/gi,
      /on\w+\s*=/gi,
      /eval\s*\(/gi,
      /document\./gi,
      /window\./gi,
      /<iframe/gi,
      /<object/gi,
      /<embed/gi,
      /<link/gi,
      /<meta/gi,
      /['"]\s*;\s*/gi,  // Catch quotes followed by semicolons
      /alert\s*\(/gi,    // Catch alert function calls
      /drop\s+table/gi,  // SQL injection patterns
      /union\s+select/gi,
      /or\s+1\s*=\s*1/gi,      // Catch OR 1=1 patterns
      /'[^']*'\s*or\s*'[^']*'\s*=\s*'[^']*'/gi,  // Handle quoted OR conditions
      /'\s*or\s*'1'\s*=\s*'1/gi,  // Specific for ' OR '1'='1
      /;\s*--/gi,
      /insert\s+into/gi,
      /select\s+\*/gi
    ]

    return !dangerousPatterns.some(pattern => pattern.test(input))
  }

  // Sanitize input
  sanitizeInput(input: string): string {
    return input
      .replace(/[<>]/g, '') // Remove HTML tags
      .replace(/javascript:/gi, '') // Remove javascript protocol
      .replace(/on\w+\s*=/gi, '') // Remove event handlers
      .trim()
  }

  // Generate secure random token
  generateSecureToken(length: number = 32): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    let result = ''
    for (let i = 0; i < length; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return result
  }

  // Clear old rate limit entries (cleanup)
  cleanup(): void {
    const now = Date.now()
    const oneHour = 60 * 60 * 1000

    for (const [key, entry] of Array.from(this.rateLimits.entries())) {
      if (now - entry.lastReset > oneHour) {
        this.rateLimits.delete(key)
      }
    }

    // Clear old suspicious activities
    for (const [key] of Array.from(this.suspiciousActivities.entries())) {
      if (now - parseInt(key.split(':')[1]) > oneHour) {
        this.suspiciousActivities.delete(key)
      }
    }
  }
}

export const securityManager = SecurityManager.getInstance()

// Security middleware for API routes
export function withSecurity(handler: Function) {
  return async (req: Request, ...args: any[]) => {
    const clientIP = req.headers.get('x-forwarded-for') || 
                   req.headers.get('x-real-ip') || 
                   'unknown'

    // Check if IP is blocked
    if (securityManager.isBlocked(clientIP)) {
      return new Response('Too Many Requests', { status: 429 })
    }

    // Rate limiting
    if (!securityManager.checkRateLimit(clientIP)) {
      return new Response('Rate limit exceeded', { status: 429 })
    }

    // Detect suspicious patterns
    const userAgent = req.headers.get('user-agent') || ''
    if (!userAgent || userAgent.length < 10) {
      securityManager.detectSuspiciousActivity(clientIP, 'suspicious-user-agent')
    }

    return handler(req, ...args)
  }
}

// Input validation utilities
export function validateMessage(message: string): { valid: boolean; error?: string } {
  if (!message || typeof message !== 'string') {
    return { valid: false, error: 'Message is required' }
  }

  if (message.length === 0) {
    return { valid: false, error: 'Message cannot be empty' }
  }

  if (message.length > 1000) {
    return { valid: false, error: 'Message is too long (max 1000 characters)' }
  }

  if (!securityManager.validateInput(message)) {
    return { valid: false, error: 'Message contains invalid content' }
  }

  return { valid: true }
}

export function validateUsername(username: string): { valid: boolean; error?: string } {
  if (!username || typeof username !== 'string') {
    return { valid: false, error: 'Username is required' }
  }

  if (username.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters' }
  }

  if (username.length > 30) {
    return { valid: false, error: 'Username is too long (max 30 characters)' }
  }

  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    return { valid: false, error: 'Username can only contain letters, numbers, and underscores' }
  }

  if (!securityManager.validateInput(username)) {
    return { valid: false, error: 'Username contains invalid content' }
  }

  return { valid: true }
}

export function validateEmail(email: string): { valid: boolean; error?: string } {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email is required' }
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) {
    return { valid: false, error: 'Invalid email format' }
  }

  if (email.length > 255) {
    return { valid: false, error: 'Email is too long' }
  }

  return { valid: true }
}

// Run cleanup periodically
if (typeof window === 'undefined') {
  setInterval(() => {
    securityManager.cleanup()
  }, 60 * 60 * 1000) // Every hour
}
