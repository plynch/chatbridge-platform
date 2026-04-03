import { Badge, Box, Button, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import type { ChatbridgeApprovedAppManifest } from '@shared/chatbridge/contract'
import { IconArrowRight, IconLock, IconSparkles } from '@tabler/icons-react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback } from 'react'
import Page from '@/components/layout/Page'
import { useApprovedAppCatalog } from '@/features/chatbridge/approvedCatalog'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { createSession as createSessionStore } from '@/stores/chatStore'
import { chatbridgeAppStore } from '@/stores/chatbridgeAppStore'
import { switchCurrentSession } from '@/stores/sessionActions'
import { initEmptyChatSession } from '@/stores/sessionHelpers'

export const Route = createFileRoute('/apps')({
  component: RouteComponent,
})

function RouteComponent() {
  const navigate = useNavigate()
  const approvedAppCatalog = useApprovedAppCatalog()

  const launchApp = useCallback(
    async (manifest: ChatbridgeApprovedAppManifest) => {
      const newSession = await createSessionStore({
        ...initEmptyChatSession(),
        name: manifest.name,
      })

      chatbridgeAppStore.getState().openApp(newSession.id, manifest)
      switchCurrentSession(newSession.id)

      navigate({
        to: '/session/$sessionId',
        params: { sessionId: newSession.id },
      })
    },
    [navigate]
  )

  return (
    <Page title="Apps">
      <Stack gap="xl" maw={1120} mx="auto" p="md">
        <Stack gap="sm">
          <Badge radius="xl" variant="light" color="blue" w="fit-content">
            Games and Tools
          </Badge>
          <Title order={2}>Pick something fun to do next.</Title>
          <Text c="chatbox-tertiary" maw={760}>
            Open a game, a study app, or a quick tool. When you’re done, ChatBridge can bring the result back into chat.
          </Text>
        </Stack>

        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="lg" verticalSpacing="lg">
          {approvedAppCatalog.map((app) => (
            <AppLauncherCard key={app.id} app={app} onLaunch={() => void launchApp(app)} />
          ))}
        </SimpleGrid>
      </Stack>
    </Page>
  )
}

function AppLauncherCard({ app, onLaunch }: { app: ChatbridgeApprovedAppManifest; onLaunch: () => void }) {
  const authProviderBadges = (app.authProviders || []).map((provider) =>
    `Uses ${provider.charAt(0).toUpperCase()}${provider.slice(1)}`
  )
  const iconLabel = app.presentation?.iconLabel || app.name.slice(0, 2).toUpperCase()
  const iconBackground = app.presentation?.iconBackground || 'linear-gradient(145deg, #dfe7f5 0%, #6f8bbd 100%)'
  const iconForeground = app.presentation?.iconForeground || '#10203b'
  const categoryLabel = app.presentation?.categoryLabel
  const artworkPath = app.presentation?.artworkPath

  return (
    <Paper
      radius="xl"
      p="lg"
      withBorder
      shadow="sm"
      style={{
        minHeight: 300,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background:
          'linear-gradient(180deg, color-mix(in srgb, var(--mantine-color-body) 92%, white 8%) 0%, var(--mantine-color-body) 100%)',
      }}
    >
      <Stack gap="md">
        {artworkPath ? (
          <Box
            style={{
              width: 116,
              height: 116,
              borderRadius: 32,
              backgroundImage: `url(${artworkPath})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              border: '1px solid rgba(18, 27, 45, 0.08)',
              boxShadow: '0 18px 32px rgba(20, 31, 57, 0.12)',
            }}
            aria-label={app.presentation?.artworkAlt || `${app.name} artwork`}
          />
        ) : (
          <Box
            style={{
              width: 96,
              height: 96,
              borderRadius: 30,
              display: 'grid',
              placeItems: 'center',
              background: iconBackground,
              color: iconForeground,
              fontSize: 34,
              fontWeight: 800,
              letterSpacing: '-0.05em',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35), 0 14px 24px rgba(0,0,0,0.12)',
            }}
          >
            {iconLabel}
          </Box>
        )}

        <Stack gap={6}>
          <Title order={3}>{app.name}</Title>
          <Group gap="xs">
            {categoryLabel && (
              <Badge variant="light" radius="xl" color="blue">
                {categoryLabel}
              </Badge>
            )}
            {authProviderBadges.map((label) => (
              <Badge key={label} variant="light" radius="xl" color="yellow">
                {label}
              </Badge>
            ))}
          </Group>
          <Text size="sm" c="chatbox-secondary">
            {app.description}
          </Text>
        </Stack>

        <Text size="xs" c="chatbox-tertiary">
          {authProviderBadges.length
            ? 'Launch it now. If it needs an account, ChatBridge will handle that through Saved Logins.'
            : 'Launch it now and jump right in.'}
        </Text>
      </Stack>

      <Button
        mt="lg"
        radius="xl"
        size="md"
        variant="light"
        onClick={onLaunch}
        rightSection={<ScalableIcon icon={IconArrowRight} size={16} />}
        leftSection={authProviderBadges.length ? <ScalableIcon icon={IconLock} size={16} /> : <ScalableIcon icon={IconSparkles} size={16} />}
      >
        {app.presentation?.launchLabel || `Open ${app.name}`}
      </Button>
    </Paper>
  )
}
