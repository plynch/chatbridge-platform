import { Badge, Box, Button, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import type { ChatbridgeApprovedAppManifest } from '@shared/chatbridge/contract'
import { IconArrowRight, IconLock } from '@tabler/icons-react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback } from 'react'
import Page from '@/components/layout/Page'
import { approvedAppCatalog } from '@/features/chatbridge/approvedCatalog'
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
        <Stack gap={4}>
          <Title order={2}>Apps</Title>
          <Text c="chatbox-tertiary">
            Open any approved learning app directly. Each one still runs through the same ChatBridge platform contract.
          </Text>
        </Stack>

        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg" verticalSpacing="lg">
          {approvedAppCatalog.map((app) => (
            <AppLauncherCard key={app.id} app={app} onLaunch={() => void launchApp(app)} />
          ))}
        </SimpleGrid>
      </Stack>
    </Page>
  )
}

function AppLauncherCard({ app, onLaunch }: { app: ChatbridgeApprovedAppManifest; onLaunch: () => void }) {
  const requiresSavedLogin = app.authType === 'external-authenticated'
  const iconLabel = app.presentation?.iconLabel || app.name.slice(0, 2).toUpperCase()
  const iconBackground = app.presentation?.iconBackground || 'linear-gradient(145deg, #dfe7f5 0%, #6f8bbd 100%)'
  const iconForeground = app.presentation?.iconForeground || '#10203b'

  return (
    <Paper
      radius="xl"
      p="lg"
      withBorder
      shadow="sm"
      style={{
        minHeight: 280,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background:
          'linear-gradient(180deg, color-mix(in srgb, var(--mantine-color-body) 92%, white 8%) 0%, var(--mantine-color-body) 100%)',
      }}
    >
      <Stack gap="md">
        <Box
          style={{
            width: 92,
            height: 92,
            borderRadius: 28,
            display: 'grid',
            placeItems: 'center',
            background: iconBackground,
            color: iconForeground,
            fontSize: 32,
            fontWeight: 800,
            letterSpacing: '-0.05em',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35), 0 14px 24px rgba(0,0,0,0.12)',
          }}
        >
          {iconLabel}
        </Box>

        <Stack gap={6}>
          <Title order={3}>{app.name}</Title>
          <Text size="sm" c="chatbox-secondary">
            {app.description}
          </Text>
        </Stack>

        <Stack gap="xs">
          <Badge variant="light" radius="md" color={requiresSavedLogin ? 'yellow' : 'blue'} w="fit-content">
            {requiresSavedLogin ? 'Uses Saved Logins' : 'No login required'}
          </Badge>
          <Text size="xs" c="chatbox-tertiary">
            {requiresSavedLogin
              ? 'This app can ask ChatBridge to use a saved provider login when it needs it.'
              : 'This app can launch right away without any saved login.'}
          </Text>
        </Stack>
      </Stack>

      <Button
        mt="lg"
        radius="xl"
        size="md"
        variant="light"
        onClick={onLaunch}
        rightSection={<ScalableIcon icon={IconArrowRight} size={16} />}
        leftSection={requiresSavedLogin ? <ScalableIcon icon={IconLock} size={16} /> : undefined}
      >
        {app.presentation?.launchLabel || `Open ${app.name}`}
      </Button>
    </Paper>
  )
}
