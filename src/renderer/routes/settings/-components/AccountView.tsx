import { Avatar, Badge, Button, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { IconBrandGoogle, IconLogout2, IconUserCircle } from '@tabler/icons-react'
import { useEffect } from 'react'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { initializeShellAuth, useShellAuthStore } from '@/stores/shellAuthStore'

function statusTone(status: string) {
  switch (status) {
    case 'signed-in':
      return { color: 'green', label: 'Signed in' }
    case 'signing-in':
      return { color: 'yellow', label: 'Signing in' }
    case 'loading':
      return { color: 'gray', label: 'Checking' }
    case 'error':
      return { color: 'red', label: 'Needs attention' }
    default:
      return { color: 'gray', label: 'Signed out' }
  }
}

export default function AccountView() {
  const enabled = useShellAuthStore((state) => state.enabled)
  const initialized = useShellAuthStore((state) => state.initialized)
  const status = useShellAuthStore((state) => state.status)
  const user = useShellAuthStore((state) => state.user)
  const provider = useShellAuthStore((state) => state.provider)
  const error = useShellAuthStore((state) => state.error)
  const signInWithGoogle = useShellAuthStore((state) => state.signInWithGoogle)
  const signOutFromShell = useShellAuthStore((state) => state.signOutFromShell)

  useEffect(() => {
    void initializeShellAuth()
  }, [])

  const tone = statusTone(status)
  const displayName = user?.displayName || user?.email || 'ChatBridge student'

  return (
    <Paper withBorder radius="xl" p="xl">
      <Stack gap="lg">
        <Stack gap={4}>
          <Title order={4}>Account</Title>
          <Text c="dimmed" size="sm">
            Sign in to ChatBridge with Google. Right now, that same Google sign-in also powers approved Google-backed tools like Calendar reminders.
          </Text>
        </Stack>

        <Group justify="space-between" align="flex-start" wrap="wrap">
          <Group gap="md" align="flex-start" wrap="nowrap">
            <Avatar
              src={user?.photoURL || undefined}
              radius="xl"
              size={46}
              color="blue"
              variant={user?.photoURL ? 'filled' : 'light'}
            >
              {!user?.photoURL && <ScalableIcon icon={IconUserCircle} size={22} />}
            </Avatar>
            <Stack gap={6}>
              <Group gap="sm" wrap="wrap">
                <Text fw={700}>ChatBridge account</Text>
                <Badge radius="xl" variant="light" color={tone.color}>
                  {tone.label}
                </Badge>
                <Badge radius="xl" variant="light" color="blue">
                  Google is the first sign-in provider
                </Badge>
              </Group>
              {status === 'signed-in' ? (
                <>
                  <Text size="sm" fw={600}>
                    {displayName}
                  </Text>
                  {provider && (
                    <Text size="sm" c="dimmed">
                      Signed in with {provider === 'google' ? 'Google' : provider}
                    </Text>
                  )}
                  {user?.email && (
                    <Text size="sm" c="dimmed">
                      {user.email}
                    </Text>
                  )}
                </>
              ) : (
                <Text size="sm" c="dimmed">
                  Sign in with Google once. That signs you into ChatBridge and connects Google for approved reminder tools.
                </Text>
              )}
              {error && (
                <Text size="sm" c="red">
                  {error}
                </Text>
              )}
            </Stack>
          </Group>

          {status === 'signed-in' ? (
            <Button
              variant="default"
              radius="xl"
              leftSection={<ScalableIcon icon={IconLogout2} size={16} />}
              onClick={() => void signOutFromShell()}
            >
              Sign out of ChatBridge
            </Button>
          ) : (
            <Button
              radius="xl"
              leftSection={<ScalableIcon icon={IconBrandGoogle} size={16} />}
              loading={status === 'signing-in' || status === 'loading'}
              onClick={() => void signInWithGoogle()}
              disabled={!enabled && initialized}
            >
              Sign in with Google
            </Button>
          )}
        </Group>

        <Text size="sm" c="dimmed">
          Your ChatBridge account controls who you are in the platform. For now, Google is the default sign-in and reminder provider. Future providers can still show up below without changing the platform model.
        </Text>
      </Stack>
    </Paper>
  )
}
