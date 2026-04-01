import type {
  ChatbridgeAppToPlatformMessage,
  ChatbridgePlatformInitMessage,
  ChatbridgePlatformToAppMessage,
} from '@shared/chatbridge/contract'
import { createMessage } from '@shared/types'
import { IconApps, IconChevronDown, IconChevronUp, IconPlayerPause, IconReload, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { approvedAppCatalog, getApprovedAppManifest } from '@/features/chatbridge/approvedCatalog'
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
  const [iframeNonce, setIframeNonce] = useState(0)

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
      }
    }

    window.addEventListener('message', handleAppMessage)
    return () => window.removeEventListener('message', handleAppMessage)
  }, [activeManifest, activeSession, completeApp, markError, markReady, sessionId, updateState])

  const onLoadIframe = useCallback(() => {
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
  }, [activeManifest, activeSession, markInvocationDelivered, platformInitMessage, postToActiveApp, sessionId])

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
              <button
                key={app.id}
                type="button"
                className={cn(
                  'rounded-full border px-3 py-1 text-xs transition-colors',
                  isActive
                    ? 'border-[var(--mantine-color-blue-5)] bg-[var(--mantine-color-blue-0)] text-[var(--mantine-color-blue-8)]'
                    : 'border-[var(--mantine-color-gray-3)] bg-transparent text-[var(--mantine-color-dimmed)] hover:text-[var(--mantine-color-text)]'
                )}
                onClick={() => openSelectedApp(app.id)}
              >
                {app.name}
              </button>
            )
          })}
        </div>

        <div className="ml-auto flex items-center gap-2 text-xs text-[var(--mantine-color-dimmed)]">
          {activeSession && <span>{getStatusLabel(activeSession.status)}</span>}
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
            onClick={toggleDock}
          >
            {conversation?.dockOpen ? <IconChevronDown size={14} /> : <IconChevronUp size={14} />}
            {conversation?.dockOpen ? 'Hide app' : 'Show app'}
          </button>
        </div>
      </div>

      {conversation?.dockOpen && (
        <div className="border-t border-[var(--mantine-color-gray-3)] bg-[var(--mantine-color-default)]">
          {activeManifest && activeSession ? (
            <>
              <div className="flex items-start justify-between gap-4 px-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span className="rounded-full bg-[var(--mantine-color-blue-0)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--mantine-color-blue-8)]">
                      Active app
                    </span>
                    <span>{activeManifest.name}</span>
                    {activeManifest.authType === 'external-authenticated' && (
                      <span className="rounded-full bg-[var(--mantine-color-yellow-0)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--mantine-color-yellow-8)]">
                        Auth
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--mantine-color-dimmed)]">{activeManifest.description}</p>
                  {activeSession.latestSummary && (
                    <p className="mt-2 text-xs text-[var(--mantine-color-text)]">Latest: {activeSession.latestSummary}</p>
                  )}
                </div>

                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--mantine-color-gray-3)] px-3 py-1 text-xs hover:text-[var(--mantine-color-text)]"
                  onClick={() => setIframeNonce((value) => value + 1)}
                >
                  <IconReload size={14} />
                  Reload
                </button>
              </div>

              <div className="border-t border-[var(--mantine-color-gray-3)] px-3 py-2 text-[11px] text-[var(--mantine-color-dimmed)]">
                <div className="flex flex-wrap items-center gap-3">
                  <span>Session: {activeSession.appSessionId.slice(0, 8)}</span>
                  <span>{activeManifest.tools.length} registered tool{activeManifest.tools.length === 1 ? '' : 's'}</span>
                  {activeSession.status === 'paused' && (
                    <span className="inline-flex items-center gap-1 text-[var(--mantine-color-orange-7)]">
                      <IconPlayerPause size={12} />
                      Paused until resumed
                    </span>
                  )}
                </div>
              </div>

              <div className="border-t border-[var(--mantine-color-gray-3)] bg-[#faf8f3]" style={{ height: conversation.dockHeight }}>
                <iframe
                  key={`${activeManifest.id}-${iframeNonce}`}
                  ref={iframeRef}
                  title={activeManifest.name}
                  src={buildAppUrl(activeManifest.entryUrl, sessionId, activeSession.appSessionId)}
                  className="h-full w-full bg-white"
                  sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
                  allow="clipboard-read; clipboard-write"
                  onLoad={onLoadIframe}
                />
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 px-4 py-6 text-sm text-[var(--mantine-color-dimmed)]">
              <IconSparkles size={16} />
              <span>Pick an approved app to open it in the dock.</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
