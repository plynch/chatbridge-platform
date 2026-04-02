import { Badge, Box, Divider, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { IconApps, IconMessages, IconShieldLock } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import Page from '@/components/layout/Page'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { approvedAppCatalog } from '@/features/chatbridge/approvedCatalog'
import useVersion from '@/hooks/useVersion'

export const Route = createFileRoute('/about')({
  component: RouteComponent,
})

function RouteComponent() {
  const version = useVersion()

  return (
    <Page title="About">
      <Stack maw={920} mx="auto" p="md" gap="xl">
        <Paper radius="xl" p="xl" withBorder>
          <Stack gap="md">
            <Stack gap={4}>
              <Text fw={700} size="xs" tt="uppercase" c="chatbox-tertiary">
                ChatBridge
              </Text>
              <Title order={2}>A chat platform for interactive learning apps</Title>
              <Text c="chatbox-secondary" maw={700}>
                ChatBridge combines AI chat, approved third-party app tools, and platform-managed provider logins so
                students can move between conversation and focused learning activities.
              </Text>
            </Stack>

            <Group gap="sm">
              <Badge radius="md" variant="light">
                Version {version.version}
              </Badge>
              <Badge radius="md" variant="light">
                {approvedAppCatalog.length} installed apps
              </Badge>
            </Group>
          </Stack>
        </Paper>

        <Stack gap="md">
          <Title order={3}>What ChatBridge includes</Title>
          <FeatureCard
            icon={IconMessages}
            title="Chat-first workflow"
            body="Students can ask for help in chat, launch an app when interaction makes more sense, and come back with the result still in context."
          />
          <FeatureCard
            icon={IconApps}
            title="Approved learning apps"
            body="Chess, Vocab Builder, and Math Defender all run through the same platform contract for launch, embedding, and completion."
          />
          <FeatureCard
            icon={IconShieldLock}
            title="Saved provider logins"
            body="ChatBridge stores external logins once, then lets approved apps request provider-backed actions safely through the platform."
          />
        </Stack>

        <Paper radius="xl" p="xl" withBorder>
          <Stack gap="md">
            <Title order={3}>Installed apps</Title>
            <Divider />
            <Stack gap="sm">
              {approvedAppCatalog.map((app) => (
                <Group key={app.id} justify="space-between" align="flex-start">
                  <Box>
                    <Text fw={600}>{app.name}</Text>
                    <Text size="sm" c="chatbox-tertiary">
                      {app.description}
                    </Text>
                  </Box>
                  <Badge variant="light" radius="md">
                    {app.authType === 'external-authenticated' ? 'Uses Saved Logins' : 'No login required'}
                  </Badge>
                </Group>
              ))}
            </Stack>
          </Stack>
        </Paper>
      </Stack>
    </Page>
  )
}

function FeatureCard({
  icon,
  title,
  body,
}: {
  icon: ComponentType<{ size?: number; className?: string }>
  title: string
  body: string
}) {
  return (
    <Paper radius="xl" p="lg" withBorder>
      <Group align="flex-start" wrap="nowrap">
        <Box
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            display: 'grid',
            placeItems: 'center',
            background: 'var(--chatbox-background-gray-secondary)',
          }}
        >
          <ScalableIcon icon={icon} size={20} />
        </Box>
        <Stack gap={2}>
          <Text fw={600}>{title}</Text>
          <Text c="chatbox-tertiary">{body}</Text>
        </Stack>
      </Group>
    </Paper>
  )
}
