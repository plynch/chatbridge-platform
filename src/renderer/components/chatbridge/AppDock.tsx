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
import { IconApps, IconChevronDown, IconChevronUp, IconPlayerPause, IconReload, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { approvedAppCatalog, getApprovedAppManifest } from '@/features/chatbridge/approvedCatalog'
import { getActivityHints } from '@/features/chatbridge/activityHints'
import { insertMessage } from '@/stores/session/messages'
import { add as addToast } from '@/stores/toastActions'
import { chatbridgeAppStore, useChatbridgeAppStore } from '@/stores/chatbridgeAppStore'

type AppDockProps = {
  sessionId: string
}

function getStatusLabel(status: string | undefined) {
  switch (status) {
    case 'ready':
      return 'Ready'
    case 'active':
      return 'Running'
    case 'paused':
      return 'Paused'
    case 'complete':
      return 'Complete'
    case 'error':
      return 'Error'
    default:
      return 'Idle'
  }
}

function buildAppUrl(entryUrl: string, chatSessionId: string, appSessionId: string) {
  const url = new URL(entryUrl)
  url.searchParams.set('chatSessionId', chatSessionId)
  url.searchParams.set('appSessionId', appSessionId)
  return url.toString()
}

export default function AppDock({ sessionId }: AppDockProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const pendingGoogleAuthRef = useRef<{ appId: string; requestId: string } | null>(null)
  const googleAuthWatchRef = useRef<number | null>(null)
  const [iframeNonce, setIframeNonce] = useState(0)
  const [iframeLoadError, setIframeLoadError] = useState<string | null>(null)
  const iframeLoadTimeoutRef = useRef<number | null>(null)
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
  const workspaceVisible = Boolean(conversation?.dockOpen && activeManifest && activeSession)
  const supportsGoogleCalendarConnection = approvedAppCatalog.some((app) => app.authType === 'external-authenticated')
  const activityHints = useMemo(() => getActivityHints(approvedAppCatalog), [])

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
    async (message: ChatbridgeAuthRequestMessage, appId: string) => {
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

      if (message.payload.action === 'status') {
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

      pendingGoogleAuthRef.current = { appId, requestId: message.payload.requestId }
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
    [clearGoogleAuthWatch, sendAuthStatus]
  )

  const handleCapabilityRequest = useCallback(
    async (message: ChatbridgeCapabilityRequestMessage) => {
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
        const response = await fetch('/api/google/calendar/create', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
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
    [sendCapabilityResult]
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
    if (!activeManifest || !activeSession) {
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
  }, [activeManifest, activeSession, clearIframeLoadTimeout, iframeNonce])

  useEffect(() => {
    if (!activeManifest || !activeSession) {
      return
    }

    const manifest = activeManifest

    function handleAppMessage(event: MessageEvent<unknown>) {
      if (event.source !== iframeRef.current?.contentWindow) {
        return
      }
      if (!manifest.allowedOrigins.includes(event.origin)) {
        return
      }
      if (!event.data || typeof event.data !== 'object' || !('type' in event.data)) {
        return
      }

      const message = event.data as ChatbridgeAppToPlatformMessage

      switch (message.type) {
        case 'app.ready':
          markReady(sessionId, manifest.id, message.payload?.summary)
          break
        case 'app.state.update':
          updateState(sessionId, manifest.id, message.payload)
          break
        case 'app.complete':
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
          void handleGoogleAuthRequest(message, manifest.id)
          break
        case 'capability.request':
          void handleCapabilityRequest(message)
          break
      }
    }

    window.addEventListener('message', handleAppMessage)
    return () => window.removeEventListener('message', handleAppMessage)
  }, [activeManifest, activeSession, completeApp, handleCapabilityRequest, handleGoogleAuthRequest, markError, markReady, sessionId, updateState])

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

  const pillClassName = (isActive: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-xs transition-colors',
      isActive
        ? 'border-[var(--mantine-color-blue-5)] bg-[var(--mantine-color-blue-0)] text-[var(--mantine-color-blue-8)]'
        : 'border-[var(--mantine-color-gray-3)] bg-transparent text-[var(--mantine-color-dimmed)] hover:text-[var(--mantine-color-text)]'
    )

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

  if (workspaceVisible && activeManifest && activeSession) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--mantine-color-body)]">
        <div className="flex items-center gap-3 border-b border-[var(--mantine-color-gray-3)] px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            <div className="flex items-center gap-2 pr-1 text-sm font-medium text-[var(--mantine-color-text)]">
              <IconApps size={16} />
              <span>Apps</span>
            </div>

            {approvedAppCatalog.map((app) => {
              const isActive = conversation?.activeAppId === app.id
              return (
                <button key={app.id} type="button" className={pillClassName(isActive)} onClick={() => openSelectedApp(app.id)}>
                  {app.name}
                </button>
              )
            })}
          </div>

          <div className="hidden min-w-0 flex-1 items-center gap-2 text-xs text-[var(--mantine-color-dimmed)] md:flex">
            <span className="font-medium text-[var(--mantine-color-text)]">{activeManifest.name}</span>
            <span className="truncate">{activeSession.latestSummary || activeManifest.description}</span>
          </div>

          <div className="ml-auto flex items-center gap-2 text-xs text-[var(--mantine-color-dimmed)]">
            {renderGoogleConnectionControl()}
            <span>{getStatusLabel(activeSession.status)}</span>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
              onClick={() => setIframeNonce((value) => value + 1)}
            >
              <IconReload size={14} />
              Reload
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
              onClick={toggleDock}
            >
              <IconChevronDown size={14} />
              Return to chat
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 bg-[#f5efe3]">
          {iframeLoadError && (
            <div className="border-b border-[var(--mantine-color-red-3)] bg-[var(--mantine-color-red-0)] px-4 py-2 text-sm text-[var(--mantine-color-red-8)]">
              {iframeLoadError}
            </div>
          )}
          <iframe
            key={`${activeManifest.id}-${iframeNonce}`}
            ref={iframeRef}
            title={activeManifest.name}
            src={buildAppUrl(activeManifest.entryUrl, sessionId, activeSession.appSessionId)}
            className="h-full w-full bg-transparent"
            sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin"
            allow="clipboard-read; clipboard-write"
            onLoad={onLoadIframe}
            onError={() => {
              clearIframeLoadTimeout()
              setIframeLoadError(`${activeManifest.name} failed to load.`)
            }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="border-b border-[var(--mantine-color-gray-3)] bg-[var(--mantine-color-body)]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <div className="flex items-center gap-2 text-sm font-medium text-[var(--mantine-color-text)]">
          <IconApps size={16} />
          <span>Apps</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {approvedAppCatalog.map((app) => {
            const isActive = conversation?.activeAppId === app.id
            return (
              <button key={app.id} type="button" className={pillClassName(isActive)} onClick={() => openSelectedApp(app.id)}>
                {app.name}
              </button>
            )
          })}
        </div>

        {activeManifest && activeSession && (
          <div className="min-w-0 flex-1 text-xs text-[var(--mantine-color-dimmed)]">
            <span className="font-medium text-[var(--mantine-color-text)]">{activeManifest.name}</span>
            <span className="mx-2 text-[var(--mantine-color-gray-4)]">/</span>
            <span className="truncate">{activeSession.latestSummary || activeManifest.description}</span>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2 text-xs text-[var(--mantine-color-dimmed)]">
          {renderGoogleConnectionControl()}
          {activeSession && <span>{getStatusLabel(activeSession.status)}</span>}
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

      {!conversation?.dockOpen && !activeSession && (
        <div className="space-y-4 px-4 py-4">
          <div className="flex items-center gap-2 text-sm text-[var(--mantine-color-dimmed)]">
            <IconSparkles size={16} />
            <span>Choose an activity to start.</span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {activityHints.map((hint) =>
              hint.apps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--mantine-color-gray-3)] bg-[var(--mantine-color-body)] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md"
                  onClick={() => openSelectedApp(app.id)}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="rounded-full bg-[var(--mantine-color-gray-1)] px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--mantine-color-dimmed)]">
                      {hint.label}
                    </span>
                    <span className="text-xs text-[var(--mantine-color-dimmed)]">Open</span>
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--mantine-color-text)]">{app.name}</div>
                    <div className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--mantine-color-dimmed)]">{app.description}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
