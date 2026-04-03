import NiceModal from '@ebay/nice-modal-react'
import { Avatar, Badge, Box, Button, Divider, Flex, Paper, ScrollArea, SimpleGrid, Space, Stack, Text, Title } from '@mantine/core'
import type { CopilotDetail, ImageSource, Session } from '@shared/types'
import { IconChevronLeft, IconChevronRight, IconMessageCircle2Filled, IconArrowRight, IconX } from '@tabler/icons-react'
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
import { useApprovedAppCatalog } from '@/features/chatbridge/approvedCatalog'
import { useMyCopilots } from '@/hooks/useCopilots'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import { resetLocalChatbridgeData } from '@/lib/resetLocalChatbridgeData'
import { router } from '@/router'
import { createSession as createSessionStore } from '@/stores/chatStore'
import { initializeShellAuth, useShellAuthStore } from '@/stores/shellAuthStore'
import { submitNewUserMessage, switchCurrentSession } from '@/stores/sessionActions'
import { constructUserMessage, initEmptyChatSession } from '@/stores/sessionHelpers'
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
  const [session, setSession] = useState<Session>({
    id: 'new',
    ...initEmptyChatSession(),
  })
  const [isResetting, setIsResetting] = useState(false)
  const approvedAppCatalog = useApprovedAppCatalog()
  const shellStatus = useShellAuthStore((state) => state.status)
  const shellUser = useShellAuthStore((state) => state.user)
  const signInWithGoogle = useShellAuthStore((state) => state.signInWithGoogle)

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

  const starterActivities = useMemo(() => {
    const promptById: Record<string, string> = {
      chess: 'I want to play chess',
      'vocab-builder': 'study vocab',
      'math-defender': 'I want to practice math',
    }

    return approvedAppCatalog
      .filter((app) => app.id !== 'calculator')
      .filter((app) => Boolean(promptById[app.id]))
      .map((app) => ({
        id: app.id,
        title: app.name,
        subtitle: app.description,
        prompt: promptById[app.id],
        launchLabel: app.presentation?.launchLabel || `Open ${app.name}`,
        iconLabel: app.presentation?.iconLabel || app.name.slice(0, 2).toUpperCase(),
        artworkPath: app.presentation?.artworkPath,
        artworkAlt: app.presentation?.artworkAlt,
        categoryLabel: app.presentation?.categoryLabel,
        authProviderBadges: (app.authProviders || []).map((provider) =>
          `Uses ${provider.charAt(0).toUpperCase()}${provider.slice(1)}`
        ),
        iconBackground: app.presentation?.iconBackground || 'linear-gradient(145deg, #dfe7f5 0%, #6f8bbd 100%)',
        iconForeground: app.presentation?.iconForeground || '#10203b',
      }))
  }, [])

  const handleStarterPrompt = useCallback(
    async (prompt: string) => {
      const constructedMessage = constructUserMessage(prompt)
      await handleSubmit({ constructedMessage, needGenerating: true })
    },
    [handleSubmit]
  )

  const homeUtilityNav = (
    <Flex gap={isSmallScreen ? 'sm' : 'md'} align="center" justify="center" wrap="wrap">
      {shellStatus === 'signed-in' ? (
        <Button variant="light" radius="xl" size={isSmallScreen ? 'md' : 'lg'} fw={600} onClick={() => navigate({ to: '/settings' })}>
          {shellUser?.displayName || shellUser?.email || 'ChatBridge account'}
        </Button>
      ) : (
        <Button
          variant="light"
          radius="xl"
          size={isSmallScreen ? 'md' : 'lg'}
          fw={600}
          onClick={() => void signInWithGoogle()}
          loading={shellStatus === 'signing-in' || shellStatus === 'loading'}
        >
          Sign in
        </Button>
      )}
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
        Saved Logins
      </Button>
      <Button
        variant="subtle"
        radius="xl"
        size={isSmallScreen ? 'md' : 'lg'}
        fw={600}
        onClick={() => navigate({ to: '/about' })}
      >
        About
      </Button>
    </Flex>
  )

  return (
    <Page title="">
      <div className="p-0 flex flex-col h-full">
        <Flex justify="center" px="md" pt="lg" pb="sm">
          {homeUtilityNav}
        </Flex>
        <Stack align="center" justify="center" gap="xl" flex={1} px="md">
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
                  Pick a game below or type your own question to get started.
                </Text>
              </>
            )}
          </Stack>

          {!isResetting && (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg" verticalSpacing="lg" className={clsx(widthFull ? 'w-full px-0' : 'w-full max-w-5xl')}>
              {starterActivities.map((activity) => (
                <Paper
                  key={activity.id}
                  withBorder
                  radius="xl"
                  p="lg"
                  className="cursor-pointer transition-transform hover:-translate-y-0.5 hover:shadow-md"
                  onClick={() => void handleStarterPrompt(activity.prompt)}
                  style={{
                    minHeight: 220,
                    background:
                      'linear-gradient(180deg, color-mix(in srgb, var(--mantine-color-body) 92%, white 8%) 0%, var(--mantine-color-body) 100%)',
                  }}
                >
                  <Stack h="100%" justify="space-between">
                    <Stack gap="md">
                      <Flex justify="space-between" align="flex-start" gap="md">
                        {activity.artworkPath ? (
                          <Box
                            style={{
                              width: 76,
                              height: 76,
                              borderRadius: 24,
                              backgroundImage: `url(${activity.artworkPath})`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                              border: '1px solid rgba(18, 27, 45, 0.08)',
                              boxShadow: '0 14px 24px rgba(20, 31, 57, 0.12)',
                            }}
                            aria-label={activity.artworkAlt || `${activity.title} artwork`}
                          />
                        ) : (
                          <Box
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: 24,
                              display: 'grid',
                              placeItems: 'center',
                              background: activity.iconBackground,
                              color: activity.iconForeground,
                              fontSize: 28,
                              fontWeight: 800,
                              letterSpacing: '-0.05em',
                              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35), 0 14px 24px rgba(0,0,0,0.12)',
                            }}
                          >
                            {activity.iconLabel}
                          </Box>
                        )}
                        <Stack gap="xs" align="flex-end">
                          {activity.categoryLabel && (
                            <Badge variant="light" radius="xl" color="blue">
                              {activity.categoryLabel}
                            </Badge>
                          )}
                          {activity.authProviderBadges.map((label) => (
                            <Badge key={label} variant="light" radius="xl" color="yellow">
                              {label}
                            </Badge>
                          ))}
                        </Stack>
                      </Flex>
                      <Stack gap={6}>
                        <Text fw={700} size="lg">
                          {activity.title}
                        </Text>
                        <Text size="sm" c="chatbox-secondary">
                          {activity.subtitle}
                        </Text>
                      </Stack>
                    </Stack>

                    <Flex align="center" justify="space-between" gap="sm">
                      <Text size="xs" c="chatbox-tertiary">
                        {activity.launchLabel}
                      </Text>
                      <ScalableIcon icon={IconArrowRight} size={16} className="text-chatbox-tertiary" />
                    </Flex>
                  </Stack>
                </Paper>
              ))}
            </SimpleGrid>
          )}

          {!isResetting && (
            <Button variant="subtle" radius="xl" onClick={() => navigate({ to: '/apps' })}>
              See all games and tools
            </Button>
          )}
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
