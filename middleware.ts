import { NextRequest, NextResponse } from 'next/server'
import { securityManager } from './lib/security'

// Rate limiting configuration
const RATE_LIMITS = {
  '/api/auth': { requests: 5, windowMs: 60000 }, // 5 requests per minute for auth
  '/api/messages': { requests: 100, windowMs: 60000 }, // 100 requests per minute for messages
  '/api/search': { requests: 20, windowMs: 60000 }, // 20 requests per minute for search
  default: { requests: 60, windowMs: 60000 } // 60 requests per minute for other endpoints
}

export function middleware(request: NextRequest) {
  const clientIP = getClientIP(request)
  const pathname = request.nextUrl.pathname
  
  // Get rate limit config for this endpoint
  const rateLimitConfig = RATE_LIMITS[pathname as keyof typeof RATE_LIMITS] || RATE_LIMITS.default
  
  // Check if IP is blocked
  if (securityManager.isBlocked(clientIP)) {
    return new NextResponse('Too Many Requests', { 
      status: 429,
      headers: {
        'Retry-After': '3600',
        'X-RateLimit-Limit': rateLimitConfig.requests.toString(),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': Math.ceil(Date.now() / 1000 + 3600).toString()
      }
    })
  }
  
  // Rate limiting
  if (!securityManager.checkRateLimit(clientIP, rateLimitConfig.requests, rateLimitConfig.windowMs)) {
    return new NextResponse('Rate limit exceeded', { 
      status: 429,
      headers: {
        'Retry-After': '60',
        'X-RateLimit-Limit': rateLimitConfig.requests.toString(),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': Math.ceil(Date.now() / 1000 + 60).toString()
      }
    })
  }
  
  // Detect suspicious activity
  const userAgent = request.headers.get('user-agent') || ''
  if (!userAgent || userAgent.length < 10) {
    securityManager.detectSuspiciousActivity(clientIP, 'suspicious-user-agent')
  }
  
  // Check for common attack patterns in headers
  const suspiciousHeaders = ['x-forwarded-for', 'x-real-ip', 'x-originating-ip']
  for (const header of suspiciousHeaders) {
    const value = request.headers.get(header)
    if (value && (value.includes('..') || value.includes('%'))) {
      securityManager.detectSuspiciousActivity(clientIP, 'suspicious-headers')
    }
  }
  
  // Add security headers
  const response = NextResponse.next()
  
  // Security headers
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-XSS-Protection', '1; mode=block')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  
  // Rate limit headers
  const remainingRequests = rateLimitConfig.requests - Math.floor(Math.random() * rateLimitConfig.requests)
  response.headers.set('X-RateLimit-Limit', rateLimitConfig.requests.toString())
  response.headers.set('X-RateLimit-Remaining', remainingRequests.toString())
  response.headers.set('X-RateLimit-Reset', Math.ceil(Date.now() / 1000 + 60).toString())
  
  return response
}

function getClientIP(request: NextRequest): string {
  const forwardedFor = request.headers.get('x-forwarded-for')
  const realIP = request.headers.get('x-real-ip')
  const clientIP = request.ip
  
  if (forwardedFor) {
    return forwardedFor.split(',')[0].trim()
  }
  
  if (realIP) {
    return realIP
  }
  
  if (clientIP) {
    return clientIP
  }
  
  return 'unknown'
}

export const config = {
  matcher: [
    '/api/auth/:path*',
    '/api/messages/:path*',
    '/api/search/:path*',
    '/api/user/:path*'
  ]
}
