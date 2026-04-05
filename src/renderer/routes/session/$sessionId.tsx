import NiceModal from '@ebay/nice-modal-react'
import { Button } from '@mantine/core'
import type { Message, ModelProvider } from '@shared/types'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'
import MessageList, { type MessageListRef } from '@/components/chat/MessageList'
import AppDock from '@/components/chatbridge/AppDock'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import InputBox from '@/components/InputBox/InputBox'
import Header from '@/components/layout/Header'
import ThreadHistoryDrawer from '@/components/session/ThreadHistoryDrawer'
import { resetLocalChatbridgeData } from '@/lib/resetLocalChatbridgeData'
import { useChatbridgeAppStore } from '@/stores/chatbridgeAppStore'
import * as remote from '@/packages/remote'
import { updateSession as updateSessionStore, useSession } from '@/stores/chatStore'
import { lastUsedModelStore } from '@/stores/lastUsedModelStore'
import * as scrollActions from '@/stores/scrollActions'
import { getAllMessageList } from '@/stores/sessionHelpers'
import { modifyMessage, submitNewUserMessage } from '@/stores/session/messages'
import { removeCurrentThread, startNewThread } from '@/stores/session/threads'
import { useUIStore } from '@/stores/uiStore'

export const Route = createFileRoute('/session/$sessionId')({
  component: RouteComponent,
})

function summarizeMessagePreview(message: Message) {
  const text = (message.contentParts || [])
    .map((part) => {
      if (part.type === 'text' || part.type === 'info' || part.type === 'reasoning') {
        return part.text
      }
      return ''
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (text) {
    return text
  }

  if (message.generating) {
    return 'Thinking...'
  }

  return message.role === 'assistant' ? 'Assistant response updated.' : 'Message sent.'
}

function RouteComponent() {
  const { t } = useTranslation()
  const { sessionId: currentSessionId } = Route.useParams()
  const navigate = useNavigate()
  const { session: currentSession, isFetching } = useSession(currentSessionId)
  const appConversation = useChatbridgeAppStore((state) =>
    currentSessionId ? state.conversations[currentSessionId] : undefined
  )
  const setLastUsedChatModel = useStore(lastUsedModelStore, (state) => state.setChatModel)
  const setLastUsedPictureModel = useStore(lastUsedModelStore, (state) => state.setPictureModel)
  const showSidebar = useUIStore((state) => state.showSidebar)
  const setShowSidebar = useUIStore((state) => state.setShowSidebar)
  const hasVisibleAppWorkspace = Boolean(appConversation?.dockOpen && appConversation?.activeAppId)

  const currentMessageList = useMemo(() => (currentSession ? getAllMessageList(currentSession) : []), [currentSession])
  const visibleMessages = useMemo(
    () => currentMessageList.filter((message) => message.role !== 'system'),
    [currentMessageList]
  )
  const compactTranscriptMessages = useMemo(
    () => currentMessageList.filter((message) => message.role !== 'system').slice(-2),
    [currentMessageList]
  )
  const shouldShowSessionStarterChips = useMemo(
    () => visibleMessages.length <= 1 && !hasVisibleAppWorkspace,
    [hasVisibleAppWorkspace, visibleMessages.length]
  )
  const lastGeneratingMessage = useMemo(
    () => currentMessageList.find((m: Message) => m.generating),
    [currentMessageList]
  )

  const messageListRef = useRef<MessageListRef>(null)
  const sidebarVisibilityBeforeAppRef = useRef<boolean | null>(null)

  const goHome = useCallback(() => {
    navigate({ to: '/', replace: true })
  }, [navigate])

  const resetLocalData = useCallback(async () => {
    await resetLocalChatbridgeData()
    navigate({ to: '/', search: { reset: '1' }, replace: true })
    window.location.replace('/?reset=1')
  }, [navigate])

  useEffect(() => {
    setTimeout(() => {
      scrollActions.scrollToBottom('auto') // 每次启动时自动滚动到底部
    }, 200)
  }, [])

  useEffect(() => {
    if (hasVisibleAppWorkspace) {
      if (sidebarVisibilityBeforeAppRef.current === null) {
        sidebarVisibilityBeforeAppRef.current = showSidebar
      }
      if (showSidebar) {
        setShowSidebar(false)
      }
      return
    }

    if (sidebarVisibilityBeforeAppRef.current !== null) {
      setShowSidebar(sidebarVisibilityBeforeAppRef.current)
      sidebarVisibilityBeforeAppRef.current = null
    }
  }, [hasVisibleAppWorkspace, setShowSidebar, showSidebar])

  // currentSession变化时（包括session settings变化），存下当前的settings作为新Session的默认值
  useEffect(() => {
    if (currentSession) {
      if (currentSession.type === 'chat' && currentSession.settings) {
        const { provider, modelId } = currentSession.settings
        if (provider && modelId) {
          setLastUsedChatModel(provider, modelId)
        }
      }
      if (currentSession.type === 'picture' && currentSession.settings) {
        const { provider, modelId } = currentSession.settings
        if (provider && modelId) {
          setLastUsedPictureModel(provider, modelId)
        }
      }
    }
  }, [currentSession?.settings, currentSession?.type, currentSession, setLastUsedChatModel, setLastUsedPictureModel])

  const onSelectModel = useCallback(
    (provider: ModelProvider, modelId: string) => {
      if (!currentSession) {
        return
      }
      void updateSessionStore(currentSession.id, {
        settings: {
          ...(currentSession.settings || {}),
          provider,
          modelId,
        },
      })
    },
    [currentSession]
  )

  const onStartNewThread = useCallback(() => {
    if (!currentSession) {
      return false
    }
    void startNewThread(currentSession.id)
    if (currentSession.copilotId) {
      void remote
        .recordCopilotUsage({ id: currentSession.copilotId, action: 'create_thread' })
        .catch((error) => console.warn('[recordCopilotUsage] failed', error))
    }
    return true
  }, [currentSession])

  const onRollbackThread = useCallback(() => {
    if (!currentSession) {
      return false
    }
    void removeCurrentThread(currentSession.id)
    return true
  }, [currentSession])

  const onSubmit = useCallback(
    async ({
      constructedMessage,
      needGenerating = true,
      onUserMessageReady,
    }: {
      constructedMessage: Message
      needGenerating?: boolean
      onUserMessageReady?: () => void
    }) => {
      messageListRef.current?.setIsNewMessage(true)

      if (!currentSession) {
        return
      }
      messageListRef.current?.scrollToBottom('instant')

      if (currentSession.copilotId) {
        void remote
          .recordCopilotUsage({ id: currentSession.copilotId, action: 'create_message' })
          .catch((error) => console.warn('[recordCopilotUsage] failed', error))
      }

      await submitNewUserMessage(currentSession.id, {
        newUserMsg: constructedMessage,
        needGenerating,
        onUserMessageReady,
      })
    },
    [currentSession]
  )

  const onClickSessionSettings = useCallback(() => {
    if (!currentSession) {
      return false
    }
    NiceModal.show('session-settings', {
      session: currentSession,
    })
    return true
  }, [currentSession])

  const onStopGenerating = useCallback(() => {
    if (!currentSession) {
      return false
    }
    if (lastGeneratingMessage?.generating) {
      lastGeneratingMessage?.cancel?.()
      void modifyMessage(currentSession.id, { ...lastGeneratingMessage, generating: false }, true)
    }
    return true
  }, [currentSession, lastGeneratingMessage])

  const model = useMemo(() => {
    if (!currentSession?.settings?.modelId || !currentSession?.settings?.provider) {
      return undefined
    }
    return {
      provider: currentSession.settings.provider,
      modelId: currentSession.settings.modelId,
    }
  }, [currentSession?.settings?.provider, currentSession?.settings?.modelId])

  return currentSession ? (
    <div className="flex h-full min-h-0 flex-col">
      {!hasVisibleAppWorkspace && <Header session={currentSession} />}

      <AppDock sessionId={currentSession.id} showStarterChips={shouldShowSessionStarterChips} />

      {!hasVisibleAppWorkspace && (
        <div className="min-h-0 flex-1">
          {/* MessageList 设置 key，确保每个 session 对应新的 MessageList 实例 */}
          <MessageList
            ref={messageListRef}
            key={`message-list${currentSessionId}`}
            currentSession={currentSession}
            className="h-full"
          />
        </div>
      )}

      {hasVisibleAppWorkspace && compactTranscriptMessages.length > 0 && (
        <div className="border-t border-[var(--mantine-color-gray-3)] bg-[var(--mantine-color-default)] px-3 py-2">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
            {compactTranscriptMessages.map((message) => (
              <div
                key={message.id}
                className="rounded-2xl border border-[var(--mantine-color-gray-2)] bg-[var(--mantine-color-body)] px-3 py-2"
              >
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--mantine-color-dimmed)]">
                  {message.role === 'assistant' ? 'Assistant' : 'You'}
                </div>
                <div className="line-clamp-2 text-sm text-[var(--mantine-color-text)]">
                  {summarizeMessagePreview(message)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ErrorBoundary name="session-inputbox">
        <InputBox
          key={`input-box${currentSession.id}`}
          sessionId={currentSession.id}
          sessionType={currentSession.type}
          model={model}
          fullWidth={hasVisibleAppWorkspace}
          onStartNewThread={onStartNewThread}
          onRollbackThread={onRollbackThread}
          onSelectModel={onSelectModel}
          onClickSessionSettings={onClickSessionSettings}
          generating={!!lastGeneratingMessage}
          onSubmit={onSubmit}
          onStopGenerating={onStopGenerating}
        />
      </ErrorBoundary>
      <ThreadHistoryDrawer session={currentSession} />
    </div>
  ) : (
    !isFetching && (
      <div className="flex flex-1 flex-col items-center justify-center min-h-[60vh]">
        <div className="text-2xl font-semibold text-gray-700 mb-4">{t('Conversation not found')}</div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="outline" onClick={goHome}>
            {t('Back to HomePage')}
          </Button>
          <Button onClick={() => void resetLocalData()}>Reset local ChatBridge data</Button>
        </div>
      </div>
    )
  )
}
