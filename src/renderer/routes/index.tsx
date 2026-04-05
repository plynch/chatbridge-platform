import NiceModal from '@ebay/nice-modal-react'
import { Avatar, Badge, Box, Button, Flex, Paper, ScrollArea, Space, Stack, Text, Title } from '@mantine/core'
import type { CopilotDetail, ImageSource, Session } from '@shared/types'
import { IconBrandGoogle, IconChevronLeft, IconChevronRight, IconLogout2, IconMessageCircle2Filled, IconUserCircle, IconX } from '@tabler/icons-react'
import { createFileRoute, useNavigate, useRouterState } from '@tanstack/react-router'
import { zodValidator } from '@tanstack/zod-adapter'
import clsx from 'clsx'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { v4 as uuidv4 } from 'uuid'
import { z } from 'zod'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { ImageInStorage } from '@/components/Image'
import InputBox, { type InputBoxPayload } from '@/components/InputBox/InputBox'
import Page from '@/components/layout/Page'
import { useMyCopilots } from '@/hooks/useCopilots'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import { resetLocalChatbridgeData } from '@/lib/resetLocalChatbridgeData'
import { router } from '@/router'
import { createSession as createSessionStore } from '@/stores/chatStore'
import { switchCurrentSession } from '@/stores/session/crud'
import { constructUserMessage, initEmptyChatSession } from '@/stores/sessionHelpers'
import { submitNewUserMessage } from '@/stores/session/messages'
import { initializeShellAuth, useShellAuthStore } from '@/stores/shellAuthStore'
import { useUIStore } from '@/stores/uiStore'

export const Route = createFileRoute('/')({
  component: Index,
  validateSearch: zodValidator(
    z.object({
      copilotId: z.string().optional(),
      copilot: z.string().optional(),
      settings: z.string().optional(),
      reset: z.string().optional(),
    })
  ),
})

function Index() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const isSmallScreen = useIsSmallScreen()
  const newSessionState = useUIStore((s) => s.newSessionState)
  const setNewSessionState = useUIStore((s) => s.setNewSessionState)
  const addSessionKnowledgeBase = useUIStore((s) => s.addSessionKnowledgeBase)
  const showCopilotsInNewSession = useUIStore((s) => s.showCopilotsInNewSession)
  const widthFull = useUIStore((s) => s.widthFull)
  const sessionWebBrowsingMap = useUIStore((s) => s.sessionWebBrowsingMap)
  const setSessionWebBrowsing = useUIStore((s) => s.setSessionWebBrowsing)
  const clearSessionWebBrowsing = useUIStore((s) => s.clearSessionWebBrowsing)
  const shellStatus = useShellAuthStore((state) => state.status)
  const shellUser = useShellAuthStore((state) => state.user)
  const shellAuthEnabled = useShellAuthStore((state) => state.enabled)
  const shellAuthInitialized = useShellAuthStore((state) => state.initialized)
  const shellAuthError = useShellAuthStore((state) => state.error)
  const signInWithGoogle = useShellAuthStore((state) => state.signInWithGoogle)
  const signOutFromShell = useShellAuthStore((state) => state.signOutFromShell)
  const [session, setSession] = useState<Session>({
    id: 'new',
    ...initEmptyChatSession(),
  })
  const [isResetting, setIsResetting] = useState(false)

  useEffect(() => {
    void initializeShellAuth()
  }, [])
  useEffect(() => {
    if (search.reset !== '1') {
      return
    }

    let cancelled = false
    setIsResetting(true)

    void (async () => {
      await resetLocalChatbridgeData()
      if (cancelled) {
        return
      }
      router.navigate({ to: '/', search: {}, replace: true })
      window.location.replace('/')
    })()

    return () => {
      cancelled = true
    }
  }, [search.reset])

  const selectedModel = useMemo(() => {
    if (session.settings?.provider && session.settings?.modelId) {
      return {
        provider: session.settings.provider,
        modelId: session.settings.modelId,
      }
    }
  }, [session.settings?.provider, session.settings?.modelId])

  const { copilots: myCopilots } = useMyCopilots()
  const selectedCopilotId = useMemo(() => session?.copilotId, [session?.copilotId])
  const selectedCopilot = useMemo(() => myCopilots.find((c) => c.id === selectedCopilotId), [myCopilots, selectedCopilotId])
  useEffect(() => {
    setSession((old) => ({
      ...old,
      assistantAvatarKey:
        selectedCopilot?.avatar?.type === 'storage-key' ? selectedCopilot.avatar.storageKey : undefined,
      picUrl: selectedCopilot?.avatar?.type === 'url' ? selectedCopilot.avatar.url : selectedCopilot?.picUrl,
      backgroundImage: selectedCopilot?.backgroundImage,
      name: selectedCopilot?.name || 'Untitled',
      messages: selectedCopilot
        ? [
            {
              id: uuidv4(),
              role: 'system',
              contentParts: [
                {
                  type: 'text',
                  text: selectedCopilot.prompt,
                },
              ],
            },
          ]
        : initEmptyChatSession().messages,
    }))
  }, [selectedCopilot])

  const routerState = useRouterState()
  useEffect(() => {
    const { copilotId, copilot } = routerState.location.search
    if (copilot) {
      let c: CopilotDetail | null = null
      try {
        c = JSON.parse(copilot) as CopilotDetail
      } catch (e) {
        return
      }

      setSession((old) => ({
        ...old,
        copilotId: c.id,
        assistantAvatarKey: c.avatar?.type === 'storage-key' ? c.avatar.storageKey : undefined,
        picUrl: c.avatar?.type === 'url' ? c.avatar.url : c.picUrl,
        backgroundImage: c.backgroundImage,
        name: c.name || 'Untitled',
        messages: [
          {
            id: uuidv4(),
            role: 'system',
            contentParts: [
              {
                type: 'text',
                text: c.prompt,
              },
            ],
          },
        ],
      }))
    } else if (copilotId) {
      setSession((old) => ({ ...old, copilotId }))
    }
  }, [routerState.location.search])

  const handleSubmit = useCallback(
    async ({ constructedMessage, needGenerating = true, onUserMessageReady }: InputBoxPayload) => {
      const newSession = await createSessionStore({
        name: session.name,
        type: 'chat',
        assistantAvatarKey: session.assistantAvatarKey,
        picUrl: session.picUrl,
        backgroundImage: session.backgroundImage,
        messages: session.messages,
        copilotId: session.copilotId,
        settings: session.settings,
      })

      // Transfer knowledge base from newSessionState to the actual session
      if (newSessionState.knowledgeBase) {
        addSessionKnowledgeBase(newSession.id, newSessionState.knowledgeBase)
        // Clear newSessionState after transfer
        setNewSessionState({})
      }

      // Transfer web browsing setting from "new" session to the actual session
      const newSessionWebBrowsing = sessionWebBrowsingMap['new']
      if (newSessionWebBrowsing !== undefined) {
        setSessionWebBrowsing(newSession.id, newSessionWebBrowsing)
        clearSessionWebBrowsing('new')
      }

      switchCurrentSession(newSession.id)

      void submitNewUserMessage(newSession.id, {
        newUserMsg: constructedMessage,
        needGenerating,
        onUserMessageReady,
      })
    },
    [
      session,
      addSessionKnowledgeBase,
      newSessionState.knowledgeBase,
      setNewSessionState,
      sessionWebBrowsingMap,
      setSessionWebBrowsing,
      clearSessionWebBrowsing,
    ]
  )

  const onSelectModel = useCallback((p: string, m: string) => {
    setSession((old) => ({
      ...old,
      settings: {
        ...(old.settings || {}),
        provider: p,
        modelId: m,
      },
    }))
  }, [])

  const onClickSessionSettings = useCallback(async () => {
    const res: Session = await NiceModal.show('session-settings', {
      session,
      disableAutoSave: true,
    })
    if (res) {
      setSession((old) => ({
        ...old,
        ...res,
      }))
    }
    return true
  }, [session])

  const homeUtilityNav = (
    <Flex gap={isSmallScreen ? 'sm' : 'md'} align="center" justify="center" wrap="wrap">
      <Button
        variant="subtle"
        radius="xl"
        size={isSmallScreen ? 'md' : 'lg'}
        fw={600}
        onClick={() => navigate({ to: '/apps' })}
      >
        Apps
      </Button>
      <Button
        variant="subtle"
        radius="xl"
        size={isSmallScreen ? 'md' : 'lg'}
        fw={600}
        onClick={() => navigate({ to: '/settings' })}
      >
        Settings
      </Button>
    </Flex>
  )

  const shellDisplayName = shellUser?.displayName || shellUser?.email || 'ChatBridge account'
  const shellIdentityDetail =
    shellStatus === 'signed-in'
      ? shellUser?.displayName && shellUser?.email
        ? shellUser.email
        : 'Signed in with Google'
      : shellAuthError || 'Sign in with Google to use ChatBridge and Google-backed reminders.'
  const shellSignedIn = shellStatus === 'signed-in'

  return (
    <Page title="">
      <div className="p-0 flex flex-col h-full">
        <Flex justify="center" px="md" pt="lg" pb="sm">
          {homeUtilityNav}
        </Flex>
        <Stack align="center" justify="center" gap="lg" flex={1} px="md">
          {!isResetting && (
            <Paper
              withBorder
              radius="xl"
              px={isSmallScreen ? 'md' : 'lg'}
              py={isSmallScreen ? 'md' : 'md'}
              maw={760}
              w="100%"
              shadow="sm"
              style={{
                background:
                  'linear-gradient(180deg, color-mix(in srgb, var(--mantine-color-body) 96%, white 4%) 0%, var(--mantine-color-body) 100%)',
              }}
            >
              <Flex align="center" justify="space-between" gap="md" wrap="wrap">
                <Flex align="center" gap="sm" style={{ minWidth: 0, flex: 1 }}>
                  <Avatar
                    radius="xl"
                    size={isSmallScreen ? 38 : 42}
                    src={shellUser?.photoURL || undefined}
                    color="blue"
                    variant={shellUser?.photoURL ? 'filled' : 'light'}
                  >
                    {shellUser?.photoURL ? null : <ScalableIcon icon={IconUserCircle} size={isSmallScreen ? 18 : 20} />}
                  </Avatar>
                  <Stack gap={2} style={{ minWidth: 0 }}>
                    <Flex align="center" gap="xs" wrap="wrap">
                      <Text size="xs" fw={700} c="chatbox-tertiary" tt="uppercase">
                        ChatBridge account
                      </Text>
                      <Badge radius="xl" variant="light" color={shellSignedIn ? 'green' : 'gray'}>
                        {shellSignedIn ? 'Signed in' : 'Signed out'}
                      </Badge>
                    </Flex>
                    <Text fw={700} size={isSmallScreen ? 'sm' : 'md'} truncate>
                      {shellSignedIn ? shellDisplayName : 'Not signed in'}
                    </Text>
                    <Text size="sm" c={shellAuthError ? 'red' : 'chatbox-secondary'} lineClamp={2}>
                      {shellIdentityDetail}
                    </Text>
                  </Stack>
                </Flex>
                {shellSignedIn ? (
                  <Button
                    variant="default"
                    radius="xl"
                    leftSection={<ScalableIcon icon={IconLogout2} size={16} />}
                    onClick={() => void signOutFromShell({ redirectTo: '/' })}
                  >
                    Sign out
                  </Button>
                ) : (
                  <Button
                    radius="xl"
                    leftSection={<ScalableIcon icon={IconBrandGoogle} size={16} />}
                    loading={shellStatus === 'signing-in' || shellStatus === 'loading'}
                    onClick={() => void signInWithGoogle()}
                    disabled={!shellAuthEnabled && shellAuthInitialized}
                  >
                    Sign in with Google
                  </Button>
                )}
              </Flex>
            </Paper>
          )}
          <Stack gap="sm" maw={760} align="center">
            <Badge radius="xl" variant="light" color="blue">
              Play and Learn
            </Badge>
            {isResetting ? (
              <>
                <Title order={1} ta="center" maw={820} style={{ letterSpacing: '-0.04em' }}>
                  Resetting ChatBridge...
                </Title>
                <Text c="chatbox-secondary" size={isSmallScreen ? 'sm' : 'md'} ta="center" maw={680}>
                  Clearing local app data and reloading a fresh session.
                </Text>
              </>
            ) : (
              <>
                <Paper
                  withBorder
                  radius="xl"
                  px={isSmallScreen ? 'md' : 'lg'}
                  py={isSmallScreen ? 'md' : 'lg'}
                  maw={640}
                  shadow="sm"
                  style={{
                    width: '100%',
                    background:
                      'linear-gradient(180deg, color-mix(in srgb, var(--mantine-color-body) 94%, white 6%) 0%, var(--mantine-color-body) 100%)',
                  }}
                >
                  <Flex align="flex-start" gap="sm">
                    <Avatar radius="xl" size={isSmallScreen ? 40 : 46} color="blue" variant="light">
                      <ScalableIcon icon={IconMessageCircle2Filled} size={isSmallScreen ? 20 : 22} />
                    </Avatar>
                    <Stack gap={4} style={{ flex: 1 }}>
                      <Text size="xs" fw={700} c="chatbox-tertiary" tt="uppercase">
                        ChatBridge
                      </Text>
                      <Text fw={700} size={isSmallScreen ? 'lg' : 'xl'} style={{ lineHeight: 1.25 }}>
                        Hello! What do you want to do today?
                      </Text>
                    </Stack>
                  </Flex>
                </Paper>
                <Text c="chatbox-secondary" size={isSmallScreen ? 'sm' : 'md'} ta="center" maw={680}>
                  Ask ChatBridge for help, or browse the full app directory when you want to launch a tool.
                </Text>
                <Button variant="subtle" radius="xl" onClick={() => navigate({ to: '/apps' })}>
                  Browse apps
                </Button>
              </>
            )}
          </Stack>
        </Stack>

        <Stack gap="sm">
          {session.copilotId ? (
            <Box px="md">
              <Stack gap="sm" className={widthFull ? 'w-full' : 'w-full max-w-4xl mx-auto'}>
                <Flex align="center" gap="sm">
                  <CopilotItem
                    name={session.name}
                    avatar={
                      session.assistantAvatarKey
                        ? { type: 'storage-key', storageKey: session.assistantAvatarKey }
                        : undefined
                    }
                    picUrl={session.picUrl}
                    selected
                    onClick={() => onClickSessionSettings?.()}
                  />
                  <ActionIcon
                    size={32}
                    radius={16}
                    c="chatbox-tertiary"
                    bg="#F1F3F5"
                    onClick={() => setSession((old) => ({ ...old, copilotId: undefined }))}
                  >
                    <ScalableIcon icon={IconX} size={24} />
                  </ActionIcon>
                </Flex>

                <Text c="chatbox-secondary" className="line-clamp-5">
                  {session.messages[0]?.contentParts?.map((part) => (part.type === 'text' ? part.text : '')).join('') ||
                    ''}
                </Text>
              </Stack>
            </Box>
          ) : (
            showCopilotsInNewSession && (
              <CopilotPicker onSelect={(copilot) => setSession((old) => ({ ...old, copilotId: copilot?.id }))} />
            )
          )}

          <InputBox
            sessionType="chat"
            sessionId="new"
            model={selectedModel}
            // fullWidth
            onSelectModel={onSelectModel}
            onClickSessionSettings={onClickSessionSettings}
            onSubmit={handleSubmit}
          />
        </Stack>
      </div>
    </Page>
  )
}

const MAX_COPILOTS_TO_SHOW = 10

const CopilotPicker = ({ selectedId, onSelect }: { selectedId?: string; onSelect?(copilot?: CopilotDetail): void }) => {
  const { t } = useTranslation()
  const isSmallScreen = useIsSmallScreen()
  const widthFull = useUIStore((s) => s.widthFull)
  const { copilots: myCopilots } = useMyCopilots()
  const copilots = useMemo(() => myCopilots.slice(0, MAX_COPILOTS_TO_SHOW), [myCopilots])

  const viewportRef = useRef<HTMLDivElement>(null)
  const [scrollPosition, onScrollPositionChange] = useState({ x: 0, y: 0 })

  if (!copilots.length) {
    return null
  }

  return (
    <Box px="md">
      <Stack gap="xs" className={widthFull ? 'w-full' : 'w-full max-w-4xl mx-auto'}>
        <Flex align="center" justify="space-between">
          <Text size="xxs" c="chatbox-tertiary">
            {t('My Copilots').toUpperCase()}
          </Text>

          {!isSmallScreen && (
            <Flex align="center" gap="sm">
              <ActionIcon
                variant="transparent"
                color="chatbox-tertiary"
                // onClick={() => setPage((p) => Math.max(p - 1, 0))}
                onClick={() => {
                  if (viewportRef.current) {
                    // const scrollWidth = viewportRef.current.scrollWidth
                    const clientWidth = viewportRef.current.clientWidth
                    const newScrollPosition = Math.max(scrollPosition.x - clientWidth, 0)
                    viewportRef.current.scrollTo({ left: newScrollPosition, behavior: 'smooth' })
                    onScrollPositionChange({ x: newScrollPosition, y: 0 })
                  }
                }}
              >
                <ScalableIcon icon={IconChevronLeft} />
              </ActionIcon>
              <ActionIcon
                variant="transparent"
                color="chatbox-tertiary"
                // onClick={() => setPage((p) => p + 1)}
                onClick={() => {
                  if (viewportRef.current) {
                    const scrollWidth = viewportRef.current.scrollWidth
                    const clientWidth = viewportRef.current.clientWidth
                    const newScrollPosition = Math.min(scrollPosition.x + clientWidth, scrollWidth - clientWidth)
                    viewportRef.current.scrollTo({ left: newScrollPosition, behavior: 'smooth' })
                    onScrollPositionChange({ x: newScrollPosition, y: 0 })
                  }
                }}
              >
                <ScalableIcon icon={IconChevronRight} />
              </ActionIcon>
            </Flex>
          )}
        </Flex>

        <ScrollArea
          type={isSmallScreen ? 'never' : 'scroll'}
          mx="-md"
          scrollbars="x"
          offsetScrollbars="x"
          viewportRef={viewportRef}
          onScrollPositionChange={onScrollPositionChange}
          className="copilot-picker-scroll-area"
        >
          {scrollPosition.x > 8 && !isSmallScreen && (
            <div className="absolute top-0 left-0 w-8 h-full bg-gradient-to-r from-chatbox-background-primary to-transparent"></div>
          )}
          {!isSmallScreen && (
            <div className="absolute top-0 right-0 w-8 h-full bg-gradient-to-l from-chatbox-background-primary to-transparent"></div>
          )}
          <Flex wrap="nowrap" gap="xs">
            <Space w="xs" />
            {copilots.map((copilot) => (
              <CopilotItem
                key={copilot.id}
                name={copilot.name}
                avatar={copilot.avatar}
                picUrl={copilot.picUrl}
                selected={selectedId === copilot.id}
                onClick={() => {
                  onSelect?.(copilot)
                }}
              />
            ))}
            <Space w="xs" />
          </Flex>
        </ScrollArea>
      </Stack>
    </Box>
  )
}

const CopilotItem = ({
  name,
  avatar,
  picUrl,
  selected,
  onClick,
  noAvatar = false,
}: {
  name: string
  avatar?: ImageSource
  picUrl?: string
  selected?: boolean
  onClick?(): void
  noAvatar?: boolean
}) => {
  const isSmallScreen = useIsSmallScreen()
  return (
    <Flex
      align="center"
      gap={isSmallScreen ? 'xxs' : 'xs'}
      py="xs"
      px={isSmallScreen ? 'xs' : 'md'}
      bd={selected ? 'none' : '1px solid var(--chatbox-border-primary)'}
      bg={selected ? 'var(--chatbox-background-brand-secondary)' : 'transparent'}
      className={clsx(
        'max-w-[75vw] sm:max-w-[50vw] cursor-pointer shrink-0 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.04)]',
        isSmallScreen ? 'rounded-full' : 'rounded-md'
      )}
      onClick={onClick}
    >
      {!noAvatar &&
        (avatar?.type === 'storage-key' || avatar?.type === 'url' || picUrl ? (
          <Avatar
            src={avatar?.type === 'storage-key' ? '' : avatar?.url || picUrl}
            alt={name}
            size={isSmallScreen ? 20 : 24}
            radius="xl"
            className="flex-shrink-0 border border-solid border-chatbox-border-primary"
          >
            {avatar?.type === 'storage-key' ? (
              <ImageInStorage storageKey={avatar.storageKey} className="object-cover object-center w-full h-full" />
            ) : (
              name?.charAt(0)?.toUpperCase()
            )}
          </Avatar>
        ) : (
          <Stack
            w={isSmallScreen ? 20 : 24}
            h={isSmallScreen ? 20 : 24}
            align="center"
            justify="center"
            className="flex-shrink-0 rounded-full bg-chatbox-background-brand-secondary"
          >
            <ScalableIcon icon={IconMessageCircle2Filled} size={24} className="text-chatbox-tint-brand" />
          </Stack>
        ))}
      <Text fw="600" c={selected ? 'chatbox-brand' : 'chatbox-primary'} lineClamp={1}>
        {name}
      </Text>
    </Flex>
  )
}
