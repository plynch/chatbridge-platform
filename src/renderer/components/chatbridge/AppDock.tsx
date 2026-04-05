import type {
  ChatbridgeAppRecoveryAction,
  ChatbridgeAppSessionStatus,
  ChatbridgeAppToPlatformMessage,
  ChatbridgeCapabilityRequestMessage,
  ChatbridgeCapabilityResultMessage,
  ChatbridgeAuthRequestMessage,
  ChatbridgeAuthStatusMessage,
  ChatbridgePlatformInitMessage,
  ChatbridgePlatformToAppMessage,
} from '@shared/chatbridge/contract'
import { sanitizeAppErrorMessage, sanitizeAppSummary } from '@shared/chatbridge/sanitize'
import { createMessage } from '@shared/types'
import { IconApps, IconChevronDown, IconPlayerPause, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { getApprovedAppManifest, useApprovedAppCatalog } from '@/features/chatbridge/approvedCatalog'
import { traceChatbridgeAppComplete, traceChatbridgeAppReady, traceChatbridgeToolDelivered } from '@/features/chatbridge/trace'
import { insertMessage } from '@/stores/session/messages'
import { add as addToast } from '@/stores/toastActions'
import { chatbridgeAppStore, useChatbridgeAppStore } from '@/stores/chatbridgeAppStore'

type AppDockProps = {
  sessionId: string
  showStarterChips?: boolean
}

type WorkspaceRecoveryState = {
  status: ChatbridgeAppSessionStatus
  message: string
  nextAction?: ChatbridgeAppRecoveryAction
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
  const approvedAppCatalog = useApprovedAppCatalog()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const readyWorkspaceKeyRef = useRef<string | null>(null)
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
  const [workspaceRecoveryState, setWorkspaceRecoveryState] = useState<WorkspaceRecoveryState | null>(null)

  const conversation = useChatbridgeAppStore((state) => state.conversations[sessionId])
  const ensureConversation = useChatbridgeAppStore((state) => state.ensureConversation)
  const openApp = useChatbridgeAppStore((state) => state.openApp)
  const setDockOpen = useChatbridgeAppStore((state) => state.setDockOpen)
  const markReady = useChatbridgeAppStore((state) => state.markReady)
  const updateState = useChatbridgeAppStore((state) => state.updateState)
  const completeApp = useChatbridgeAppStore((state) => state.completeApp)
  const markInvocationDelivered = useChatbridgeAppStore((state) => state.markInvocationDelivered)
  const pauseActiveApp = useChatbridgeAppStore((state) => state.pauseActiveApp)
  const setSessionStatus = useChatbridgeAppStore((state) => state.setSessionStatus)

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
  const activeAppSessionId = activeSession?.appSessionId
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
    [approvedAppCatalog]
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
  }, [activeManifest?.id, activeManifest?.tools, activeManifest?.version, activeSession?.appSessionId, sessionId])

  useEffect(() => {
    if (!activeWorkspaceKey) {
      readyWorkspaceKeyRef.current = null
    }
  }, [activeWorkspaceKey])

  const postToActiveApp = useCallback(
    (message: ChatbridgePlatformToAppMessage) => {
      if (!activeManifest || !iframeRef.current?.contentWindow) {
        return false
      }

      try {
        const frameOrigin = iframeRef.current.contentWindow.location.origin
        if (frameOrigin !== activeManifest.origin && frameOrigin !== 'null') {
          return false
        }
      } catch {
        // Cross-origin access throws once the app iframe is actually loaded.
        // In that state, it is safe to post to the known app origin.
      }

      // Reviewed apps run in sandboxed iframes without allow-same-origin, so their
      // runtime origin is opaque (`null`). Posting with a concrete origin silently
      // drops parent->app bridge messages like auth.status and capability.result.
      // We still target the exact iframe window reference, so using `*` here
      // preserves delivery without broadening which window receives the message.
      iframeRef.current.contentWindow.postMessage(message, '*')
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

  const updateWorkspaceState = useCallback(
    (status: ChatbridgeAppSessionStatus, message: string, nextAction?: ChatbridgeAppRecoveryAction) => {
      if (!activeManifest?.id) {
        return
      }
      setWorkspaceRecoveryState({ status, message, nextAction })
      setSessionStatus(sessionId, activeManifest.id, status, message)
    },
    [activeManifest?.id, sessionId, setSessionStatus]
  )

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
            updateWorkspaceState('error', 'Google is not configured on the platform yet.')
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
          if (!connected && (payload as { accountRequired?: boolean }).accountRequired) {
            updateWorkspaceState('auth-required', 'Sign in to ChatBridge first, then reconnect Google in Saved Logins.', 'sign-in')
          }
          sendAuthStatus({
            type: 'auth.status',
            payload: {
              requestId: message.payload.requestId,
              provider: 'google',
              status: connected ? 'connected' : 'disconnected',
              connected,
              accountRequired: Boolean((payload as { accountRequired?: boolean }).accountRequired),
              needsReconnect: Boolean((payload as { needsReconnect?: boolean }).needsReconnect),
            },
          })
        } catch (error) {
          setPlatformGoogleStatus('error')
          updateWorkspaceState('error', error instanceof Error ? error.message : 'Failed to read Google connection status.')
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
      updateWorkspaceState('auth-required', 'Reconnect Google in Saved Logins to keep going.', 'open-saved-logins')
      sendAuthStatus({
        type: 'auth.status',
        payload: {
          requestId: message.payload.requestId,
          provider: 'google',
          status: 'connecting',
          connected: false,
        },
      })
      const authUrl = new URL('/api/google/start', window.location.origin)
      authUrl.searchParams.set('appOrigin', window.location.origin)
      authUrl.searchParams.set('returnTo', `${window.location.pathname}${window.location.search}`)
      window.location.assign(authUrl.toString())
    },
    [clearGoogleAuthWatch, getAppSessionToken, sendAuthStatus, updateWorkspaceState]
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
        updateWorkspaceState('capability-pending', 'Creating your Google Calendar reminder...')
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
          if (payload.code === 'google_reconnect_required') {
            updateWorkspaceState('auth-required', payload.error || 'Reconnect Google in Saved Logins to keep going.', 'open-saved-logins')
          } else {
            updateWorkspaceState('error', payload.error || 'Failed to create reminder', 'retry')
          }
          sendCapabilityResult({
            type: 'capability.result',
            payload: {
              requestId: message.payload.requestId,
              capability: message.payload.capability,
              ok: false,
              error: payload.error || 'Failed to create reminder',
              code: payload.code as ChatbridgeCapabilityResultMessage['payload']['code'],
              nextAction: payload.code === 'google_reconnect_required' ? 'open-saved-logins' : 'retry',
            },
          })
          return
        }

        setWorkspaceRecoveryState(null)
        setSessionStatus(sessionId, manifest.id, 'active')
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
        updateWorkspaceState('error', error instanceof Error ? error.message : 'Failed to create reminder', 'retry')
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
    [getAppSessionToken, sendCapabilityResult, updateWorkspaceState]
  )

  const startPlatformGoogleConnect = useCallback(() => {
    clearGoogleAuthWatch()
    setPlatformGoogleStatus('connecting')
    broadcastGoogleStatus('connecting')
    const authUrl = new URL('/api/google/start', window.location.origin)
    authUrl.searchParams.set('appOrigin', window.location.origin)
    authUrl.searchParams.set('returnTo', `${window.location.pathname}${window.location.search}`)
    window.location.assign(authUrl.toString())
  }, [broadcastGoogleStatus, clearGoogleAuthWatch])

  useEffect(() => {
    if (!workspaceRequested || !activeManifest || !activeAppSessionId || !activeWorkspaceKey) {
      setIsVerifyingRemoteApp(false)
      setWorkspaceRecoveryState(null)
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
    updateWorkspaceState('verifying', `Checking approved ${activeManifest.name} app...`)

    void verifyRemoteManifestSnapshot(activeManifest)
      .then(() => {
        if (cancelled) {
          return
        }
        setVerifiedRemoteAppKey(activeWorkspaceKey)
        setIsVerifyingRemoteApp(false)
        updateWorkspaceState('loading', `Opening ${activeManifest.name}...`)
      })
      .catch((error) => {
        if (cancelled) {
          return
        }
        setVerifiedRemoteAppKey(null)
        setIsVerifyingRemoteApp(false)
        const message = error instanceof Error ? error.message : `${activeManifest.name} failed approval verification.`
        setIframeLoadError(message)
        updateWorkspaceState('blocked', message, 'open-apps')
      })

    return () => {
      cancelled = true
    }
  }, [activeAppSessionId, activeManifest, activeWorkspaceKey, updateWorkspaceState, verifiedRemoteAppKey, workspaceRequested])

  useEffect(() => {
    if (!canRenderActiveApp || !activeManifest?.id || !activeSession?.appSessionId) {
      return
    }

    setIframeLoadError(null)
    clearIframeLoadTimeout()
    updateWorkspaceState('loading', `Loading ${activeManifest.name}...`)
    iframeLoadTimeoutRef.current = window.setTimeout(() => {
      const message = `${activeManifest.name} took too long to load. Try reloading the app.`
      setIframeLoadError(message)
      updateWorkspaceState('timeout', message, 'retry')
    }, 15000)

    return () => {
      clearIframeLoadTimeout()
    }
  }, [activeManifest?.id, activeSession?.appSessionId, canRenderActiveApp, clearIframeLoadTimeout, iframeNonce, updateWorkspaceState])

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
          setWorkspaceRecoveryState(null)
          readyWorkspaceKeyRef.current = activeWorkspaceKey
          traceChatbridgeAppReady({
            chatSessionId: sessionId,
            manifest,
            appSessionId: activeSession.appSessionId,
            summary: message.payload?.summary,
          })
          markReady(sessionId, manifest.id, message.payload?.summary)
          break
        case 'app.state.update':
          clearIframeLoadTimeout()
          setIframeLoadError(null)
          setWorkspaceRecoveryState(null)
          updateState(sessionId, manifest.id, message.payload)
          break
        case 'app.complete':
          {
          const safeSummary = sanitizeAppSummary(message.payload.summary) || `${manifest.name} session completed.`
          clearIframeLoadTimeout()
          setIframeLoadError(null)
          setWorkspaceRecoveryState(null)
          traceChatbridgeAppComplete({
            chatSessionId: sessionId,
            manifest,
            appSessionId: activeSession.appSessionId,
            summary: safeSummary,
            metadata: {
              result: message.payload.result || 'completed',
            },
          })
          completeApp(sessionId, manifest.id, {
            ...message.payload,
            summary: safeSummary,
          })
          void insertMessage(sessionId, createMessage('assistant', `${manifest.name}: ${safeSummary}`))
          addToast(`${manifest.name}: ${safeSummary}`)
          setDockOpen(sessionId, false)
          break
          }
        case 'app.error':
          {
          const safeMessage = sanitizeAppErrorMessage(message.payload.message) || `${manifest.name} hit an error.`
          updateWorkspaceState(
            message.payload.code === 'auth-required'
              ? 'auth-required'
              : message.payload.code === 'blocked'
                ? 'blocked'
                : message.payload.code === 'timeout'
                  ? 'timeout'
                  : 'error',
            safeMessage,
            message.payload.nextAction
          )
          addToast(`${manifest.name}: ${safeMessage}`)
          break
          }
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
  }, [activeManifest, activeSession, activeWorkspaceKey, clearIframeLoadTimeout, completeApp, handleCapabilityRequest, handleGoogleAuthRequest, markReady, sessionId, updateState, updateWorkspaceState])

  useEffect(() => {
    if (!supportsGoogleCalendarConnection) {
      setPlatformGoogleStatus('unknown')
      return
    }

    void readPlatformGoogleStatus()
  }, [readPlatformGoogleStatus, supportsGoogleCalendarConnection])

  useEffect(() => {
    const currentUrl = new URL(window.location.href)
    const authState = currentUrl.searchParams.get('googleAuth')
    if (!authState) {
      return
    }

    currentUrl.searchParams.delete('googleAuth')
    window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`)

    if (authState === 'connected') {
      setPlatformGoogleStatus('connected')
      setWorkspaceRecoveryState(null)
      broadcastGoogleStatus('connected')
      addToast('Google saved in platform logins.')
      void readPlatformGoogleStatus()
      return
    }

    pendingGoogleAuthRef.current = null
    clearGoogleAuthWatch()
    setPlatformGoogleStatus('error')
    if (authState === 'accountRequired') {
      updateWorkspaceState('auth-required', 'Sign in to ChatBridge first, then reconnect Google in Saved Logins.', 'sign-in')
      broadcastGoogleStatus('error', 'Sign in to ChatBridge first.')
      addToast('Sign in to ChatBridge first.')
      return
    }
    updateWorkspaceState('auth-required', 'Reconnect Google in Saved Logins to keep going.', 'open-saved-logins')
    broadcastGoogleStatus('error', 'Google connection failed.')
    addToast('Google connection failed.')
  }, [broadcastGoogleStatus, clearGoogleAuthWatch, readPlatformGoogleStatus, updateWorkspaceState])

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
      if (isConnected) {
        setWorkspaceRecoveryState(null)
      } else {
        updateWorkspaceState('auth-required', message.payload?.message || 'Google connection failed.', 'open-saved-logins')
      }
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
  }, [broadcastGoogleStatus, clearGoogleAuthWatch, sendAuthStatus, updateWorkspaceState])

  const onLoadIframe = useCallback(() => {
    clearIframeLoadTimeout()
    setIframeLoadError(null)
    readyWorkspaceKeyRef.current = null
    if (activeManifest) {
      setSessionStatus(sessionId, activeManifest.id, 'loading', `Loading ${activeManifest.name}...`)
    }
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
          traceChatbridgeToolDelivered({
            chatSessionId: sessionId,
            manifest: activeManifest,
            appSessionId: activeSession.appSessionId,
            toolName: activeSession.pendingToolInvocation!.toolName,
            invocationId: activeSession.pendingToolInvocation!.invocationId,
          })
          markInvocationDelivered(sessionId, activeManifest.id, activeSession.pendingToolInvocation!.invocationId)
        }
      }, 50)
    }
  }, [activeManifest, activeSession, clearIframeLoadTimeout, markInvocationDelivered, platformInitMessage, postToActiveApp, sessionId, setSessionStatus])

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
      traceChatbridgeToolDelivered({
        chatSessionId: sessionId,
        manifest: activeManifest,
        appSessionId: activeSession.appSessionId,
        toolName: activeSession.pendingToolInvocation.toolName,
        invocationId: activeSession.pendingToolInvocation.invocationId,
      })
      markInvocationDelivered(sessionId, activeManifest.id, activeSession.pendingToolInvocation.invocationId)
    }
  }, [activeManifest, activeSession, markInvocationDelivered, postToActiveApp, sessionId])

  useEffect(() => {
    if (!canRenderActiveApp || !platformInitMessage || !activeWorkspaceKey) {
      return
    }

    let attempts = 0
    const maxAttempts = 10

    const sendInit = () => {
      if (readyWorkspaceKeyRef.current === activeWorkspaceKey) {
        return false
      }
      postToActiveApp(platformInitMessage)
      return true
    }

    if (!sendInit()) {
      return
    }

    const retryTimer = window.setInterval(() => {
      if (readyWorkspaceKeyRef.current === activeWorkspaceKey) {
        window.clearInterval(retryTimer)
        return
      }
      attempts += 1
      sendInit()
      if (attempts >= maxAttempts) {
        window.clearInterval(retryTimer)
      }
    }, 500)

    return () => {
      window.clearInterval(retryTimer)
    }
  }, [activeWorkspaceKey, canRenderActiveApp, platformInitMessage, postToActiveApp])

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

  const runRecoveryAction = useCallback(
    (action?: ChatbridgeAppRecoveryAction) => {
      switch (action) {
        case 'retry':
          setIframeLoadError(null)
          setWorkspaceRecoveryState(null)
          if (activeManifest) {
            setSessionStatus(sessionId, activeManifest.id, 'loading', `Retrying ${activeManifest.name}...`)
          }
          setIframeNonce((value) => value + 1)
          return
        case 'open-apps':
          void navigate({ to: '/apps' })
          return
        case 'back-to-chat':
          setDockOpen(sessionId, false)
          return
        case 'open-saved-logins':
        case 'sign-in':
          void navigate({ to: '/settings' })
          return
        default:
          return
      }
    },
    [activeManifest, navigate, sessionId, setDockOpen, setSessionStatus]
  )

  const renderGoogleConnectionControl = () => {
    if (!supportsGoogleCalendarConnection) {
      return null
    }

    if (platformGoogleStatus === 'connected') {
      return (
        <span className="rounded-full border border-[var(--mantine-color-green-4)] bg-[var(--mantine-color-green-0)] px-3 py-1 text-[var(--mantine-color-green-8)]">
          Google access ready
        </span>
      )
    }

    return (
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
        onClick={startPlatformGoogleConnect}
      >
        {platformGoogleStatus === 'connecting' ? 'Refreshing Google...' : 'Refresh Google access'}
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
      : workspaceRecoveryState?.message
        ? workspaceRecoveryState.message
        : !activeSession
          ? `Starting ${activeManifest.name}...`
          : isVerifyingRemoteApp
            ? `Checking approved ${activeManifest.name} app...`
            : canRenderActiveApp
              ? ''
              : `Opening ${activeManifest.name}...`
    const workspaceStatus = workspaceRecoveryState?.status || activeSession?.status || (isVerifyingRemoteApp ? 'verifying' : 'launching')
    const showBlockingWorkspaceOverlay =
      !canRenderActiveApp || ['auth-required', 'capability-pending', 'timeout', 'blocked', 'error'].includes(workspaceStatus)

    return (
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--mantine-color-body)]">
        <div className="min-h-0 flex-1 bg-[#f5efe3]">
          {iframeLoadError && (
            <div className="border-b border-[var(--mantine-color-red-3)] bg-[var(--mantine-color-red-0)] px-4 py-2 text-sm text-[var(--mantine-color-red-8)]">
              {iframeLoadError}
            </div>
          )}
          {canRenderActiveApp && activeSession ? (
            <div className="relative h-full w-full">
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
                  const message = `${activeManifest.name} failed to load.`
                  setIframeLoadError(message)
                  updateWorkspaceState('error', message, 'retry')
                }}
              />
              {showBlockingWorkspaceOverlay && (
                <div className="absolute inset-0 flex items-center justify-center px-6 py-10">
                  <div className="flex w-full max-w-xl flex-col items-center rounded-[32px] border border-[rgba(27,31,35,0.08)] bg-[rgba(255,255,255,0.9)] px-8 py-10 text-center shadow-[0_24px_60px_rgba(28,35,59,0.12)] backdrop-blur-sm">
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--mantine-color-blue-7)]">
                      {workspaceStatus === 'auth-required'
                        ? 'Action needed'
                        : workspaceStatus === 'capability-pending'
                          ? 'Working'
                          : workspaceStatus === 'timeout'
                            ? 'Timeout'
                            : workspaceStatus === 'blocked'
                              ? 'Blocked'
                              : workspaceStatus === 'error'
                                ? 'Something went wrong'
                                : 'Opening app'}
                    </div>
                    <h2 className="text-[30px] font-extrabold tracking-[-0.04em] text-[var(--mantine-color-text)]">
                      {activeManifest.name}
                    </h2>
                    <p className="mt-3 max-w-md text-sm leading-6 text-[var(--mantine-color-dimmed)]">{launchMessage}</p>
                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      {(workspaceRecoveryState?.nextAction === 'retry' || workspaceStatus === 'timeout' || workspaceStatus === 'error') && (
                        <button
                          type="button"
                          className="rounded-full bg-[var(--mantine-color-dark-8)] px-4 py-2 text-sm font-medium text-white"
                          onClick={() => runRecoveryAction('retry')}
                        >
                          Retry
                        </button>
                      )}
                      {(workspaceRecoveryState?.nextAction === 'open-saved-logins' || workspaceRecoveryState?.nextAction === 'sign-in' || workspaceStatus === 'auth-required') && (
                        <button
                          type="button"
                          className="rounded-full border border-[var(--mantine-color-gray-3)] px-4 py-2 text-sm font-medium"
                          onClick={() => runRecoveryAction(workspaceRecoveryState?.nextAction || 'open-saved-logins')}
                        >
                          {workspaceRecoveryState?.nextAction === 'sign-in' ? 'Open Account' : 'Open Saved Logins'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="rounded-full border border-[var(--mantine-color-gray-3)] px-4 py-2 text-sm font-medium"
                        onClick={() => runRecoveryAction(workspaceRecoveryState?.nextAction === 'open-apps' ? 'open-apps' : 'back-to-chat')}
                      >
                        {workspaceRecoveryState?.nextAction === 'open-apps' ? 'Open Apps' : 'Back to chat'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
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

                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  {(workspaceRecoveryState?.nextAction === 'retry' || workspaceStatus === 'timeout' || workspaceStatus === 'error') && (
                    <button
                      type="button"
                      className="rounded-full bg-[var(--mantine-color-dark-8)] px-4 py-2 text-sm font-medium text-white"
                      onClick={() => runRecoveryAction('retry')}
                    >
                      Retry
                    </button>
                  )}
                  {(workspaceRecoveryState?.nextAction === 'open-saved-logins' || workspaceRecoveryState?.nextAction === 'sign-in' || workspaceStatus === 'auth-required') && (
                    <button
                      type="button"
                      className="rounded-full border border-[var(--mantine-color-gray-3)] px-4 py-2 text-sm font-medium"
                      onClick={() => runRecoveryAction(workspaceRecoveryState?.nextAction || 'open-saved-logins')}
                    >
                      {workspaceRecoveryState?.nextAction === 'sign-in' ? 'Open Account' : 'Open Saved Logins'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="rounded-full border border-[var(--mantine-color-gray-3)] px-4 py-2 text-sm font-medium"
                    onClick={() => runRecoveryAction(workspaceRecoveryState?.nextAction === 'open-apps' ? 'open-apps' : 'back-to-chat')}
                  >
                    {workspaceRecoveryState?.nextAction === 'open-apps' ? 'Open Apps' : 'Back to chat'}
                  </button>
                </div>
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
