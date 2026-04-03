import { Badge, Box, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { createFileRoute } from '@tanstack/react-router'
import Page from '@/components/layout/Page'
import { useApprovedAppCatalog } from '@/features/chatbridge/approvedCatalog'

export const Route = createFileRoute('/about')({
  component: RouteComponent,
})

function RouteComponent() {
  const approvedAppCatalog = useApprovedAppCatalog()

  return (
    <Page title="About">
      <Stack maw={920} mx="auto" p="md" gap="xl">
        <Paper radius="xl" p="xl" withBorder>
          <Stack gap="md">
            <Stack gap={4}>
              <Text fw={700} size="xs" tt="uppercase" c="chatbox-tertiary">
                ChatBridge
              </Text>
              <Title order={2}>A learning hub that moves between chat and focused app work.</Title>
              <Text c="chatbox-secondary" maw={700}>
                ChatBridge keeps conversation, approved learning apps, and saved provider logins in one place so students can start quickly and stay oriented.
              </Text>
            </Stack>

            <Group gap="sm">
              <Badge radius="md" variant="light">{approvedAppCatalog.length} installed apps</Badge>
              <Badge radius="md" variant="light">Saved logins stay in the platform</Badge>
            </Group>
          </Stack>
        </Paper>

        <Paper radius="xl" p="xl" withBorder>
          <Stack gap="md">
            <Title order={3}>Installed apps</Title>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
              {approvedAppCatalog.map((app) => (
                <Paper key={app.id} radius="xl" p="lg" withBorder>
                  <Stack gap="sm">
                    <Group justify="space-between" align="flex-start">
                      {app.presentation?.artworkPath ? (
                        <Box
                          style={{
                            width: 54,
                            height: 54,
                            borderRadius: 18,
                            backgroundImage: `url(${app.presentation.artworkPath})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                            border: '1px solid rgba(18, 27, 45, 0.08)',
                          }}
                          aria-label={app.presentation?.artworkAlt || `${app.name} artwork`}
                        />
                      ) : (
                        <Box
                          style={{
                            width: 54,
                            height: 54,
                            borderRadius: 18,
                            display: 'grid',
                            placeItems: 'center',
                            background: app.presentation?.iconBackground || 'linear-gradient(145deg, #dfe7f5 0%, #6f8bbd 100%)',
                            color: app.presentation?.iconForeground || '#10203b',
                            fontSize: 20,
                            fontWeight: 800,
                            letterSpacing: '-0.05em',
                          }}
                        >
                          {app.presentation?.iconLabel || app.name.slice(0, 2).toUpperCase()}
                        </Box>
                      )}
                      <Group gap="xs">
                        {(app.authProviders || []).length > 0 ? (
                          (app.authProviders || []).map((provider) => (
                            <Badge key={provider} variant="light" radius="md" color="yellow">
                              {`Uses ${provider.charAt(0).toUpperCase()}${provider.slice(1)}`}
                            </Badge>
                          ))
                        ) : (
                          <Badge variant="light" radius="md">
                            {app.runtime === 'bundled' ? 'Built in' : 'No login required'}
                          </Badge>
                        )}
                      </Group>
                    </Group>
                    <div>
                      <Text fw={600}>{app.name}</Text>
                      <Text size="sm" c="chatbox-tertiary">
                        {app.description}
                      </Text>
                    </div>
                  </Stack>
                </Paper>
              ))}
            </SimpleGrid>
            <Text size="sm" c="chatbox-tertiary">
              Saved logins stay in ChatBridge. Apps can ask the platform for approved provider-backed actions, but they do not own the login flow themselves.
            </Text>
          </Stack>
        </Paper>
      </Stack>
    </Page>
  )
}
