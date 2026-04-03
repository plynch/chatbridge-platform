import type {
  ChatbridgeAppToPlatformMessage,
  ChatbridgeCapabilityRequestMessage,
  ChatbridgeCapabilityResultMessage,
  ChatbridgeAuthRequestMessage,
  ChatbridgeAuthStatusMessage,
  ChatbridgePlatformInitMessage,
  ChatbridgePlatformToAppMessage,
} from '@shared/chatbridge/contract'
import { createMessage } from '@shared/types'
import { IconApps, IconChevronDown, IconPlayerPause, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { approvedAppCatalog, getApprovedAppManifest } from '@/features/chatbridge/approvedCatalog'
import { insertMessage } from '@/stores/session/messages'
import { add as addToast } from '@/stores/toastActions'
import { chatbridgeAppStore, useChatbridgeAppStore } from '@/stores/chatbridgeAppStore'

type AppDockProps = {
  sessionId: string
  showStarterChips?: boolean
}

function buildAppUrl(entryUrl: string, chatSessionId: string, appSessionId: string) {
  const url = new URL(entryUrl, window.location.origin)
  url.searchParams.set('chatSessionId', chatSessionId)
  url.searchParams.set('appSessionId', appSessionId)
  return url.toString()
}

function normalizeToolSchemas(tools: { name: string; description: string; parameters: Record<string, unknown> }[]) {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters || {},
  }))
}

async function verifyRemoteManifestSnapshot(manifest: NonNullable<ReturnType<typeof getApprovedAppManifest>>) {
  // Resolve against the app entry file so reviewed snapshots under /reviewed-apps/<app>/
  // verify their colocated manifest instead of falling back to the site root shell.
  const manifestUrl = new URL('./manifest.json', manifest.entryUrl).toString()
  const response = await fetch(manifestUrl, {
    cache: 'no-store',
    credentials: 'omit',
  })

  if (!response.ok) {
    throw new Error(`${manifest.name} could not be verified before launch.`)
  }

  const payload = (await response.json()) as {
    id?: string
    name?: string
    description?: string
    version?: string
    runtime?: string
    authType?: string
    authProviders?: string[]
    allowedCapabilities?: string[]
    origin?: string
    tools?: { name: string; description?: string; parameters?: Record<string, unknown> }[]
  }

  if (
    payload.id !== manifest.id ||
    payload.name !== manifest.name ||
    payload.version !== manifest.version ||
    payload.authType !== manifest.authType ||
    (payload.runtime && payload.runtime !== manifest.runtime)
  ) {
    throw new Error(`${manifest.name} no longer matches its approved snapshot.`)
  }

  const approvedAuthProviders = JSON.stringify([...(manifest.authProviders || [])].sort())
  const remoteAuthProviders = JSON.stringify([...(payload.authProviders || [])].sort())
  if (payload.authProviders && approvedAuthProviders !== remoteAuthProviders) {
    throw new Error(`${manifest.name} changed its approved auth providers after review.`)
  }

  const approvedCapabilities = JSON.stringify([...(manifest.allowedCapabilities || [])].sort())
  const remoteCapabilities = JSON.stringify([...(payload.allowedCapabilities || [])].sort())
  if (payload.allowedCapabilities && approvedCapabilities !== remoteCapabilities) {
    throw new Error(`${manifest.name} changed its allowed platform capabilities after review.`)
  }

  if (payload.origin && new URL(payload.origin, manifest.entryUrl).origin !== manifest.origin) {
    throw new Error(`${manifest.name} changed its runtime origin after approval.`)
  }

  const approvedTools = JSON.stringify(normalizeToolSchemas(manifest.tools))
  const remoteTools = JSON.stringify(normalizeToolSchemas((payload.tools || []).map((tool) => ({
    name: tool.name,
    description: tool.description || '',
    parameters: tool.parameters || {},
  }))))

  if (approvedTools !== remoteTools) {
    throw new Error(`${manifest.name} changed its tool contract after approval.`)
  }
}

export default function AppDock({ sessionId, showStarterChips = false }: AppDockProps) {
  const navigate = useNavigate()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const appSessionTokenRef = useRef<{ key: string; token: string } | null>(null)
  const pendingGoogleAuthRef = useRef<{ appId: string; requestId: string } | null>(null)
  const googleAuthWatchRef = useRef<number | null>(null)
  const [iframeNonce, setIframeNonce] = useState(0)
  const [iframeLoadError, setIframeLoadError] = useState<string | null>(null)
  const iframeLoadTimeoutRef = useRef<number | null>(null)
  const [verifiedRemoteAppKey, setVerifiedRemoteAppKey] = useState<string | null>(null)
  const [isVerifyingRemoteApp, setIsVerifyingRemoteApp] = useState(false)
  const [platformGoogleStatus, setPlatformGoogleStatus] = useState<'unknown' | 'disconnected' | 'connecting' | 'connected' | 'error'>(
    'unknown'
  )

  const conversation = useChatbridgeAppStore((state) => state.conversations[sessionId])
  const ensureConversation = useChatbridgeAppStore((state) => state.ensureConversation)
  const openApp = useChatbridgeAppStore((state) => state.openApp)
  const setDockOpen = useChatbridgeAppStore((state) => state.setDockOpen)
  const markReady = useChatbridgeAppStore((state) => state.markReady)
  const updateState = useChatbridgeAppStore((state) => state.updateState)
  const completeApp = useChatbridgeAppStore((state) => state.completeApp)
  const markError = useChatbridgeAppStore((state) => state.markError)
  const markInvocationDelivered = useChatbridgeAppStore((state) => state.markInvocationDelivered)
  const pauseActiveApp = useChatbridgeAppStore((state) => state.pauseActiveApp)

  useEffect(() => {
    ensureConversation(sessionId)
  }, [ensureConversation, sessionId])

  useEffect(() => {
    return () => {
      chatbridgeAppStore.getState().pauseActiveApp(sessionId)
    }
  }, [sessionId])

  const activeManifest = useMemo(
    () => (conversation?.activeAppId ? getApprovedAppManifest(conversation.activeAppId) : undefined),
    [conversation?.activeAppId]
  )
  const activeSession = activeManifest ? conversation?.appSessions[activeManifest.id] : undefined
  const workspaceRequested = Boolean(conversation?.dockOpen && activeManifest)
  const shouldShowCompactStarterRow = !conversation?.dockOpen && !activeSession && showStarterChips
  const shouldShowWorkbenchHeader = Boolean(activeManifest || activeSession || !showStarterChips)
  const activeWorkspaceKey = useMemo(
    () =>
      activeManifest && activeSession
        ? `${activeManifest.id}:${activeSession.appSessionId}:${activeManifest.version}:${activeManifest.entryUrl}`
        : null,
    [activeManifest, activeSession]
  )
  const canRenderActiveApp = Boolean(
    workspaceRequested &&
      activeManifest &&
      activeSession &&
      (activeManifest.runtime === 'bundled' || verifiedRemoteAppKey === activeWorkspaceKey)
  )
  const supportsGoogleCalendarConnection = approvedAppCatalog.some((app) => app.authType === 'external-authenticated')
  const sessionStarterApps = useMemo(
    () =>
      approvedAppCatalog.filter((app) =>
        ['calculator', 'chess', 'vocab-builder', 'math-defender'].includes(app.id)
      ),
    []
  )

  const platformInitMessage = useMemo<ChatbridgePlatformInitMessage | null>(() => {
    if (!activeManifest || !activeSession) {
      return null
    }
    return {
      type: 'platform.init',
      payload: {
        chatSessionId: sessionId,
        appId: activeManifest.id,
        appSessionId: activeSession.appSessionId,
        manifestVersion: activeManifest.version,
        tools: activeManifest.tools,
        latestSummary: activeSession.latestSummary,
      },
    }
  }, [activeManifest, activeSession, sessionId])

  const postToActiveApp = useCallback(
    (message: ChatbridgePlatformToAppMessage) => {
      if (!activeManifest || !iframeRef.current?.contentWindow) {
        return false
      }

      try {
        const frameOrigin = iframeRef.current.contentWindow.location.origin
        if (frameOrigin !== activeManifest.origin) {
          return false
        }
      } catch {
        // Cross-origin access throws once the app iframe is actually loaded.
        // In that state, it is safe to post to the known app origin.
      }

      iframeRef.current.contentWindow.postMessage(message, activeManifest.origin)
      return true
    },
    [activeManifest]
  )

  const sendAuthStatus = useCallback(
    (message: ChatbridgeAuthStatusMessage) => {
      postToActiveApp(message)
    },
    [postToActiveApp]
  )

  const sendCapabilityResult = useCallback(
    (message: ChatbridgeCapabilityResultMessage) => {
      postToActiveApp(message)
    },
    [postToActiveApp]
  )

  const getAppSessionToken = useCallback(async () => {
    if (!activeManifest || !activeSession) {
      throw new Error('No active app session is available.')
    }

    const tokenKey = `${activeManifest.id}:${activeSession.appSessionId}:${activeManifest.version}`
    if (appSessionTokenRef.current?.key === tokenKey) {
      return appSessionTokenRef.current.token
    }

    const response = await fetch('/api/chatbridge/app-session-token', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appId: activeManifest.id,
        appSessionId: activeSession.appSessionId,
      }),
    })

    const payload = (await response.json().catch(() => ({ error: 'Failed to authorize app session.' }))) as {
      token?: string
      error?: string
    }

    if (!response.ok || !payload.token) {
      throw new Error(payload.error || 'Failed to authorize app session.')
    }

    appSessionTokenRef.current = {
      key: tokenKey,
      token: payload.token,
    }

    return payload.token
  }, [activeManifest, activeSession])

  const clearGoogleAuthWatch = useCallback(() => {
    if (googleAuthWatchRef.current) {
      window.clearInterval(googleAuthWatchRef.current)
      googleAuthWatchRef.current = null
    }
  }, [])

  const clearIframeLoadTimeout = useCallback(() => {
    if (iframeLoadTimeoutRef.current) {
      window.clearTimeout(iframeLoadTimeoutRef.current)
      iframeLoadTimeoutRef.current = null
    }
  }, [])

  const readPlatformGoogleStatus = useCallback(async () => {
    try {
      const response = await fetch('/api/google/status', {
        credentials: 'include',
      })
      if (!response.ok) {
        throw new Error('Failed to read Google connection status.')
      }
      const payload = (await response.json()) as { connected?: boolean; configured?: boolean }
      if (payload.configured === false) {
        setPlatformGoogleStatus('error')
        return
      }
      setPlatformGoogleStatus(payload.connected ? 'connected' : 'disconnected')
    } catch {
      setPlatformGoogleStatus((current) => (current === 'connected' ? 'connected' : 'error'))
    }
  }, [])

  const broadcastGoogleStatus = useCallback(
    (status: 'disconnected' | 'connecting' | 'connected' | 'error', message?: string) => {
      sendAuthStatus({
        type: 'auth.status',
        payload: {
          provider: 'google',
          status,
          connected: status === 'connected',
          message,
        },
      })
    },
    [sendAuthStatus]
  )

  const handleGoogleAuthRequest = useCallback(
    async (message: ChatbridgeAuthRequestMessage, manifest: NonNullable<typeof activeManifest>) => {
      if (message.payload.provider !== 'google') {
        sendAuthStatus({
          type: 'auth.status',
          payload: {
            requestId: message.payload.requestId,
            provider: message.payload.provider,
            status: 'error',
            connected: false,
            message: 'Unsupported auth provider.',
          },
        })
        return
      }

      if (!(manifest.authProviders || []).includes('google')) {
        sendAuthStatus({
          type: 'auth.status',
          payload: {
            requestId: message.payload.requestId,
            provider: 'google',
            status: 'error',
            connected: false,
            message: `${manifest.name} is not allowed to use Google login.`,
          },
        })
        return
      }

      if (message.payload.action === 'status') {
        try {
          const appSessionToken = await getAppSessionToken()
          const response = await fetch('/api/chatbridge/auth/google/status', {
            credentials: 'include',
            headers: {
              'X-ChatBridge-App-Session': appSessionToken,
            },
          })
          if (!response.ok) {
            throw new Error('Failed to read Google connection status.')
          }
          const payload = (await response.json()) as { connected?: boolean; configured?: boolean }
          if (payload.configured === false) {
            setPlatformGoogleStatus('error')
            sendAuthStatus({
              type: 'auth.status',
              payload: {
                requestId: message.payload.requestId,
                provider: 'google',
                status: 'error',
                connected: false,
                message: 'Google is not configured on the platform yet.',
              },
            })
            return
          }
          const connected = Boolean(payload.connected)
          setPlatformGoogleStatus(connected ? 'connected' : 'disconnected')
          sendAuthStatus({
            type: 'auth.status',
            payload: {
              requestId: message.payload.requestId,
              provider: 'google',
              status: connected ? 'connected' : 'disconnected',
              connected,
            },
          })
        } catch (error) {
          setPlatformGoogleStatus('error')
          sendAuthStatus({
            type: 'auth.status',
            payload: {
              requestId: message.payload.requestId,
              provider: 'google',
              status: 'error',
              connected: false,
              message: error instanceof Error ? error.message : 'Failed to read Google connection status.',
            },
          })
        }
        return
      }

      try {
        const appSessionToken = await getAppSessionToken()
        const statusResponse = await fetch('/api/chatbridge/auth/google/status', {
          credentials: 'include',
          headers: {
            'X-ChatBridge-App-Session': appSessionToken,
          },
        })

        if (statusResponse.ok) {
          const statusPayload = (await statusResponse.json()) as { connected?: boolean; configured?: boolean }
          if (statusPayload.configured === false) {
            setPlatformGoogleStatus('error')
            sendAuthStatus({
              type: 'auth.status',
              payload: {
                requestId: message.payload.requestId,
                provider: 'google',
                status: 'error',
                connected: false,
                message: 'Google is not configured on the platform yet.',
              },
            })
            return
          }

          if (statusPayload.connected) {
            setPlatformGoogleStatus('connected')
            sendAuthStatus({
              type: 'auth.status',
              payload: {
                requestId: message.payload.requestId,
                provider: 'google',
                status: 'connected',
                connected: true,
              },
            })
            return
          }
        }
      } catch {
        // If this preflight check fails, fall through to the normal popup flow.
      }

      pendingGoogleAuthRef.current = { appId: manifest.id, requestId: message.payload.requestId }
      clearGoogleAuthWatch()
      setPlatformGoogleStatus('connecting')
      sendAuthStatus({
        type: 'auth.status',
        payload: {
          requestId: message.payload.requestId,
          provider: 'google',
          status: 'connecting',
          connected: false,
        },
      })

      const popup = window.open(
        `/api/google/start?appOrigin=${encodeURIComponent(window.location.origin)}`,
        'chatbridge-google-auth',
        'width=520,height=720'
      )

      if (!popup) {
        pendingGoogleAuthRef.current = null
        clearGoogleAuthWatch()
        setPlatformGoogleStatus('error')
        sendAuthStatus({
          type: 'auth.status',
          payload: {
            requestId: message.payload.requestId,
            provider: 'google',
            status: 'error',
            connected: false,
            message: 'Popup blocked. Allow popups and try again.',
          },
        })
        return
      }

      googleAuthWatchRef.current = window.setInterval(() => {
        if (!popup.closed) {
          return
        }

        const pendingRequest = pendingGoogleAuthRef.current
        if (!pendingRequest || pendingRequest.requestId !== message.payload.requestId) {
          clearGoogleAuthWatch()
          return
        }

        pendingGoogleAuthRef.current = null
        clearGoogleAuthWatch()
        setPlatformGoogleStatus('error')
        sendAuthStatus({
          type: 'auth.status',
          payload: {
            requestId: message.payload.requestId,
            provider: 'google',
            status: 'error',
            connected: false,
            message: 'Google connection was closed before it finished.',
          },
        })
      }, 500)
    },
    [clearGoogleAuthWatch, getAppSessionToken, sendAuthStatus]
  )

  const handleCapabilityRequest = useCallback(
    async (message: ChatbridgeCapabilityRequestMessage, manifest: NonNullable<typeof activeManifest>) => {
      if (!(manifest.allowedCapabilities || []).includes(message.payload.capability)) {
        sendCapabilityResult({
          type: 'capability.result',
          payload: {
            requestId: message.payload.requestId,
            capability: message.payload.capability,
            ok: false,
            error: `${manifest.name} is not allowed to use ${message.payload.capability}.`,
          },
        })
        return
      }

      if (message.payload.capability !== 'google-calendar.create-reminder') {
        sendCapabilityResult({
          type: 'capability.result',
          payload: {
            requestId: message.payload.requestId,
            capability: message.payload.capability,
            ok: false,
            error: 'Unsupported platform capability.',
          },
        })
        return
      }

      try {
        const appSessionToken = await getAppSessionToken()
        const response = await fetch('/api/chatbridge/capabilities/google-calendar/create', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-ChatBridge-App-Session': appSessionToken,
          },
          body: JSON.stringify(message.payload.input || {}),
        })

        const payload = (await response.json().catch(() => ({ error: 'Failed to create reminder' }))) as Record<string, unknown> & {
          error?: string
        }

        if (!response.ok) {
          sendCapabilityResult({
            type: 'capability.result',
            payload: {
              requestId: message.payload.requestId,
              capability: message.payload.capability,
              ok: false,
              error: payload.error || 'Failed to create reminder',
            },
          })
          return
        }

        sendCapabilityResult({
          type: 'capability.result',
          payload: {
            requestId: message.payload.requestId,
            capability: message.payload.capability,
            ok: true,
            data: payload,
          },
        })
      } catch (error) {
        sendCapabilityResult({
          type: 'capability.result',
          payload: {
            requestId: message.payload.requestId,
            capability: message.payload.capability,
            ok: false,
            error: error instanceof Error ? error.message : 'Failed to create reminder',
          },
        })
      }
    },
    [getAppSessionToken, sendCapabilityResult]
  )

  const startPlatformGoogleConnect = useCallback(() => {
    clearGoogleAuthWatch()
    setPlatformGoogleStatus('connecting')
    broadcastGoogleStatus('connecting')

    const popup = window.open(
      `/api/google/start?appOrigin=${encodeURIComponent(window.location.origin)}`,
      'chatbridge-google-auth',
      'width=520,height=720'
    )

    if (!popup) {
      setPlatformGoogleStatus('error')
      broadcastGoogleStatus('error', 'Popup blocked. Allow popups and try again.')
      addToast('Popup blocked. Allow popups and try again.')
      return
    }

    googleAuthWatchRef.current = window.setInterval(() => {
      if (!popup.closed) {
        return
      }

      clearGoogleAuthWatch()
      setPlatformGoogleStatus((current) => {
        if (current === 'connecting') {
          broadcastGoogleStatus('error', 'Google connection was closed before it finished.')
          return 'error'
        }
        return current
      })
    }, 500)
  }, [broadcastGoogleStatus, clearGoogleAuthWatch])

  useEffect(() => {
    if (!workspaceRequested || !activeManifest || !activeSession || !activeWorkspaceKey) {
      setIsVerifyingRemoteApp(false)
      return
    }

    if (activeManifest.runtime === 'bundled') {
      setVerifiedRemoteAppKey(activeWorkspaceKey)
      setIsVerifyingRemoteApp(false)
      return
    }

    if (verifiedRemoteAppKey === activeWorkspaceKey) {
      setIsVerifyingRemoteApp(false)
      return
    }

    let cancelled = false
    setIsVerifyingRemoteApp(true)
    setIframeLoadError(null)

    void verifyRemoteManifestSnapshot(activeManifest)
      .then(() => {
        if (cancelled) {
          return
        }
        setVerifiedRemoteAppKey(activeWorkspaceKey)
        setIsVerifyingRemoteApp(false)
      })
      .catch((error) => {
        if (cancelled) {
          return
        }
        setVerifiedRemoteAppKey(null)
        setIsVerifyingRemoteApp(false)
        setIframeLoadError(error instanceof Error ? error.message : `${activeManifest.name} failed approval verification.`)
      })

    return () => {
      cancelled = true
    }
  }, [activeManifest, activeSession, activeWorkspaceKey, verifiedRemoteAppKey, workspaceRequested])

  useEffect(() => {
    if (!canRenderActiveApp || !activeManifest?.id || !activeSession?.appSessionId) {
      return
    }

    setIframeLoadError(null)
    clearIframeLoadTimeout()
    iframeLoadTimeoutRef.current = window.setTimeout(() => {
      setIframeLoadError(`${activeManifest.name} took too long to load. Try reloading the app.`)
    }, 15000)

    return () => {
      clearIframeLoadTimeout()
    }
  }, [activeManifest?.id, activeSession?.appSessionId, canRenderActiveApp, clearIframeLoadTimeout, iframeNonce])

  useEffect(() => {
    if (!activeManifest || !activeSession) {
      return
    }

    const manifest = activeManifest

    function handleAppMessage(event: MessageEvent<unknown>) {
      if (event.source !== iframeRef.current?.contentWindow) {
        return
      }

      let trustedOpaqueOrigin = false
      if (event.origin === 'null') {
        const iframeSrc = iframeRef.current?.getAttribute('src')
        if (iframeSrc) {
          try {
            const iframeOrigin = new URL(iframeSrc, window.location.origin).origin
            trustedOpaqueOrigin = manifest.allowedOrigins.includes(iframeOrigin)
          } catch {
            trustedOpaqueOrigin = false
          }
        }
      }

      if (!manifest.allowedOrigins.includes(event.origin) && !trustedOpaqueOrigin) {
        return
      }
      if (!event.data || typeof event.data !== 'object' || !('type' in event.data)) {
        return
      }

      const message = event.data as ChatbridgeAppToPlatformMessage

      switch (message.type) {
        case 'app.ready':
          clearIframeLoadTimeout()
          setIframeLoadError(null)
          markReady(sessionId, manifest.id, message.payload?.summary)
          break
        case 'app.state.update':
          clearIframeLoadTimeout()
          setIframeLoadError(null)
          updateState(sessionId, manifest.id, message.payload)
          break
        case 'app.complete':
          clearIframeLoadTimeout()
          setIframeLoadError(null)
          completeApp(sessionId, manifest.id, message.payload)
          void insertMessage(sessionId, createMessage('assistant', `${manifest.name}: ${message.payload.summary}`))
          addToast(`${manifest.name}: ${message.payload.summary}`)
          setDockOpen(sessionId, false)
          break
        case 'app.error':
          markError(sessionId, manifest.id, message.payload.message)
          addToast(`${manifest.name}: ${message.payload.message}`)
          break
        case 'auth.request':
          void handleGoogleAuthRequest(message, manifest)
          break
        case 'capability.request':
          void handleCapabilityRequest(message, manifest)
          break
      }
    }

    window.addEventListener('message', handleAppMessage)
    return () => window.removeEventListener('message', handleAppMessage)
  }, [activeManifest, activeSession, clearIframeLoadTimeout, completeApp, handleCapabilityRequest, handleGoogleAuthRequest, markError, markReady, sessionId, updateState])

  useEffect(() => {
    if (!supportsGoogleCalendarConnection) {
      setPlatformGoogleStatus('unknown')
      return
    }

    void readPlatformGoogleStatus()
  }, [readPlatformGoogleStatus, supportsGoogleCalendarConnection])

  useEffect(() => {
    function handleGoogleAuthPopupMessage(event: MessageEvent<unknown>) {
      if (event.origin !== window.location.origin) {
        return
      }
      if (!event.data || typeof event.data !== 'object' || !('type' in event.data)) {
        return
      }

      const message = event.data as {
        type?: string
        payload?: { status?: 'connected' | 'error'; message?: string }
      }

      if (message.type !== 'chatbridge.google.auth.result') {
        return
      }

      const pendingRequest = pendingGoogleAuthRef.current
      clearGoogleAuthWatch()

      const isConnected = message.payload?.status === 'connected'
      setPlatformGoogleStatus(isConnected ? 'connected' : 'error')
      broadcastGoogleStatus(isConnected ? 'connected' : 'error', isConnected ? undefined : message.payload?.message || 'Google connection failed.')

      if (!pendingRequest) {
        return
      }
      pendingGoogleAuthRef.current = null
      sendAuthStatus({
        type: 'auth.status',
        payload: {
          requestId: pendingRequest.requestId,
          provider: 'google',
          status: isConnected ? 'connected' : 'error',
          connected: isConnected,
          message: isConnected ? undefined : message.payload?.message || 'Google connection failed.',
        },
      })
    }

    window.addEventListener('message', handleGoogleAuthPopupMessage)
    return () => {
      clearGoogleAuthWatch()
      window.removeEventListener('message', handleGoogleAuthPopupMessage)
    }
  }, [broadcastGoogleStatus, clearGoogleAuthWatch, sendAuthStatus])

  const onLoadIframe = useCallback(() => {
    clearIframeLoadTimeout()
    setIframeLoadError(null)
    if (platformInitMessage) {
      postToActiveApp(platformInitMessage)
    }
    if (
      activeManifest &&
      activeSession?.pendingToolInvocation &&
      activeSession.lastDeliveredInvocationId !== activeSession.pendingToolInvocation.invocationId
    ) {
      window.setTimeout(() => {
        const delivered = postToActiveApp({
          type: 'tool.invoke',
          payload: activeSession.pendingToolInvocation!,
        })
        if (delivered) {
          markInvocationDelivered(sessionId, activeManifest.id, activeSession.pendingToolInvocation!.invocationId)
        }
      }, 50)
    }
  }, [activeManifest, activeSession, clearIframeLoadTimeout, markInvocationDelivered, platformInitMessage, postToActiveApp, sessionId])

  useEffect(() => {
    if (
      !activeManifest ||
      !activeSession?.pendingToolInvocation ||
      activeSession.lastDeliveredInvocationId === activeSession.pendingToolInvocation.invocationId
    ) {
      return
    }
    if (!iframeRef.current?.contentWindow) {
      return
    }

    const delivered = postToActiveApp({
      type: 'tool.invoke',
      payload: activeSession.pendingToolInvocation,
    })
    if (delivered) {
      markInvocationDelivered(sessionId, activeManifest.id, activeSession.pendingToolInvocation.invocationId)
    }
  }, [activeManifest, activeSession, markInvocationDelivered, postToActiveApp, sessionId])

  const openSelectedApp = useCallback(
    (appId: string) => {
      const manifest = getApprovedAppManifest(appId)
      if (!manifest) {
        return
      }
      openApp(sessionId, manifest)
      setIframeNonce((value) => value + 1)
    },
    [openApp, sessionId]
  )

  const toggleDock = useCallback(() => {
    if (!conversation) {
      return
    }
    const nextOpen = !conversation.dockOpen
    setDockOpen(sessionId, nextOpen)
    if (!nextOpen) {
      pauseActiveApp(sessionId)
    }
  }, [conversation, pauseActiveApp, sessionId, setDockOpen])

  const renderGoogleConnectionControl = () => {
    if (!supportsGoogleCalendarConnection) {
      return null
    }

    if (platformGoogleStatus === 'connected') {
      return (
        <span className="rounded-full border border-[var(--mantine-color-green-4)] bg-[var(--mantine-color-green-0)] px-3 py-1 text-[var(--mantine-color-green-8)]">
          Google connected
        </span>
      )
    }

    return (
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
        onClick={startPlatformGoogleConnect}
      >
        {platformGoogleStatus === 'connecting' ? 'Connecting Google...' : 'Connect Google'}
      </button>
    )
  }

  const compactChipClassName =
    'inline-flex items-center gap-2 rounded-full border border-[var(--mantine-color-gray-3)] bg-[var(--mantine-color-body)] px-3 py-2 text-xs font-medium text-[var(--mantine-color-text)] transition hover:border-[var(--mantine-color-blue-3)] hover:bg-[var(--mantine-color-blue-0)]'

  if (workspaceRequested && activeManifest) {
    const iconLabel = activeManifest.presentation?.iconLabel || activeManifest.name.slice(0, 2).toUpperCase()
    const artworkPath = activeManifest.presentation?.artworkPath
    const iconBackground =
      activeManifest.presentation?.iconBackground || 'linear-gradient(145deg, #dfe7f5 0%, #6f8bbd 100%)'
    const iconForeground = activeManifest.presentation?.iconForeground || '#10203b'
    const launchMessage = iframeLoadError
      ? iframeLoadError
      : !activeSession
        ? `Starting ${activeManifest.name}...`
        : isVerifyingRemoteApp
          ? `Checking approved ${activeManifest.name} app...`
          : canRenderActiveApp
            ? ''
            : `Opening ${activeManifest.name}...`

    return (
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--mantine-color-body)]">
        <div className="min-h-0 flex-1 bg-[#f5efe3]">
          {iframeLoadError && (
            <div className="border-b border-[var(--mantine-color-red-3)] bg-[var(--mantine-color-red-0)] px-4 py-2 text-sm text-[var(--mantine-color-red-8)]">
              {iframeLoadError}
            </div>
          )}
          {canRenderActiveApp && activeSession ? (
            <iframe
              key={`${activeManifest.id}-${iframeNonce}`}
              ref={iframeRef}
              title={activeManifest.name}
              src={buildAppUrl(activeManifest.entryUrl, sessionId, activeSession.appSessionId)}
              className="h-full w-full bg-transparent"
              sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
              allow="clipboard-read; clipboard-write"
              onLoad={onLoadIframe}
              onError={() => {
                clearIframeLoadTimeout()
                setIframeLoadError(`${activeManifest.name} failed to load.`)
              }}
            />
          ) : (
            <div className="flex h-full items-center justify-center px-6 py-10">
              <div className="flex w-full max-w-xl flex-col items-center rounded-[32px] border border-[rgba(27,31,35,0.08)] bg-[rgba(255,255,255,0.78)] px-8 py-10 text-center shadow-[0_24px_60px_rgba(28,35,59,0.12)] backdrop-blur-sm">
                {artworkPath ? (
                  <div
                    className="mb-5 h-24 w-24 rounded-[28px] border border-[rgba(18,27,45,0.08)] bg-cover bg-center shadow-[0_18px_32px_rgba(20,31,57,0.12)]"
                    style={{ backgroundImage: `url(${artworkPath})` }}
                    aria-hidden="true"
                  />
                ) : (
                  <div
                    className="mb-5 grid h-24 w-24 place-items-center rounded-[28px] text-[32px] font-extrabold tracking-[-0.05em] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_18px_32px_rgba(20,31,57,0.12)]"
                    style={{ background: iconBackground, color: iconForeground }}
                    aria-hidden="true"
                  >
                    {iconLabel}
                  </div>
                )}

                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--mantine-color-blue-7)]">
                  Opening app
                </div>
                <h2 className="text-[30px] font-extrabold tracking-[-0.04em] text-[var(--mantine-color-text)]">
                  {activeManifest.name}
                </h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-[var(--mantine-color-dimmed)]">
                  {activeManifest.description}
                </p>

                <div className="mt-7 flex items-center gap-3 rounded-full border border-[rgba(27,31,35,0.08)] bg-[rgba(255,255,255,0.8)] px-4 py-3 text-sm text-[var(--mantine-color-text)]">
                  <span className="inline-flex h-3 w-3 animate-pulse rounded-full bg-[var(--mantine-color-blue-5)]" />
                  <span>{launchMessage || `${activeManifest.name} is ready.`}</span>
                </div>

                {!iframeLoadError && (
                  <p className="mt-4 text-xs text-[var(--mantine-color-dimmed)]">
                    Stay here for a moment while ChatBridge gets the workspace ready.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!shouldShowWorkbenchHeader && !shouldShowCompactStarterRow) {
    return null
  }

  return (
    <div className="border-b border-[var(--mantine-color-gray-3)] bg-[var(--mantine-color-body)]">
      {shouldShowWorkbenchHeader && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--mantine-color-text)]">
            <IconApps size={16} />
            <span>{activeManifest ? activeManifest.name : 'Session tools'}</span>
          </div>

          {activeManifest && activeSession ? (
            <div className="min-w-0 flex-1 text-xs text-[var(--mantine-color-dimmed)]">
              <span className="truncate">{activeSession.latestSummary || activeManifest.description}</span>
            </div>
          ) : (
            <div className="min-w-0 flex-1 text-xs text-[var(--mantine-color-dimmed)]">
              Pick a tool when you need one, or keep chatting here.
            </div>
          )}

          <div className="ml-auto flex items-center gap-2 text-xs text-[var(--mantine-color-dimmed)]">
            {renderGoogleConnectionControl()}
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
              onClick={() => void navigate({ to: '/apps' })}
            >
              All apps
            </button>
            {activeSession?.status === 'paused' && (
              <span className="inline-flex items-center gap-1 text-[var(--mantine-color-orange-7)]">
                <IconPlayerPause size={12} />
                Paused
              </span>
            )}
            {conversation?.dockOpen && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
                onClick={toggleDock}
              >
                <IconChevronDown size={14} />
                Hide app
              </button>
            )}
          </div>
        </div>
      )}

      {shouldShowCompactStarterRow && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="mr-1 flex items-center gap-2 text-xs font-medium text-[var(--mantine-color-dimmed)]">
            <IconSparkles size={14} />
            <span>Quick start</span>
          </div>
          {sessionStarterApps.map((app) => (
            <button key={app.id} type="button" className={compactChipClassName} onClick={() => openSelectedApp(app.id)}>
              <span>{app.name}</span>
            </button>
          ))}
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full border border-transparent px-3 py-2 text-xs font-medium text-[var(--mantine-color-blue-7)] transition hover:bg-[var(--mantine-color-blue-0)]"
            onClick={() => void navigate({ to: '/apps' })}
          >
            See all apps
          </button>
        </div>
      )}
    </div>
  )
}
