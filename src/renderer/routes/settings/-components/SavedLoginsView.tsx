import { Alert, Badge, Button, Divider, Group, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconAlertCircle, IconBrandGoogle, IconBrandWindows, IconLink, IconLinkOff, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { add as addToast } from '@/stores/toastActions'

type ProviderConnectionStatus = 'loading' | 'disconnected' | 'connecting' | 'connected' | 'error' | 'planned'

type SavedLoginProvider = {
  id: 'google' | 'microsoft'
  name: string
  description: string
  availability: 'live' | 'planned'
  status: ProviderConnectionStatus
  configured: boolean
  account?: {
    email?: string | null
    displayName?: string | null
    picture?: string | null
  } | null
  message?: string | null
  actionStartPath?: string | null
  actionDisconnectPath?: string | null
}

type SavedLoginsResponse = {
  providers: SavedLoginProvider[]
}

const PROVIDER_ICONS = {
  google: IconBrandGoogle,
  microsoft: IconBrandWindows,
} as const

const PROVIDER_COLORS = {
  google: 'red',
  microsoft: 'blue',
} as const

function getStatusTone(status: ProviderConnectionStatus) {
  switch (status) {
    case 'connected':
      return { color: 'green', label: 'Connected' }
    case 'connecting':
      return { color: 'yellow', label: 'Connecting' }
    case 'error':
      return { color: 'red', label: 'Needs attention' }
    case 'loading':
      return { color: 'gray', label: 'Checking' }
    case 'planned':
      return { color: 'gray', label: 'Planned' }
    default:
      return { color: 'gray', label: 'Not connected' }
  }
}

export default function SavedLoginsView() {
  const [providers, setProviders] = useState<SavedLoginProvider[]>([])
  const [pageError, setPageError] = useState<string | null>(null)
  const popupWatchRef = useRef<number | null>(null)

  const clearPopupWatch = useCallback(() => {
    if (popupWatchRef.current) {
      window.clearInterval(popupWatchRef.current)
      popupWatchRef.current = null
    }
  }, [])

  const refreshProviders = useCallback(async () => {
    setPageError(null)

    try {
      const response = await fetch('/api/auth/providers', {
        credentials: 'include',
      })

      if (!response.ok) {
        throw new Error('Failed to load saved logins.')
      }

      const payload = (await response.json()) as SavedLoginsResponse
      setProviders(payload.providers || [])
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Failed to load saved logins.')
    }
  }, [])

  useEffect(() => {
    void refreshProviders()
  }, [refreshProviders])

  useEffect(() => {
    function handleGoogleAuthMessage(event: MessageEvent<unknown>) {
      if (event.origin !== window.location.origin) {
        return
      }
      if (!event.data || typeof event.data !== 'object' || !('type' in event.data)) {
        return
      }

      const message = event.data as { type?: string; payload?: { status?: string; message?: string } }
      if (message.type !== 'chatbridge.google.auth.result') {
        return
      }

      clearPopupWatch()

      if (message.payload?.status === 'connected') {
        addToast('Google saved in platform logins.')
        void refreshProviders()
        return
      }

      setProviders((current) =>
        current.map((provider) =>
          provider.id === 'google'
            ? {
                ...provider,
                status: 'error',
                message: message.payload?.message || 'Google sign-in failed.',
              }
            : provider
        )
      )
    }

    window.addEventListener('message', handleGoogleAuthMessage)
    return () => {
      window.removeEventListener('message', handleGoogleAuthMessage)
      clearPopupWatch()
    }
  }, [clearPopupWatch, refreshProviders])

  const connectProvider = useCallback(
    (provider: SavedLoginProvider) => {
      if (!provider.actionStartPath) {
        return
      }

      clearPopupWatch()
      setProviders((current) =>
        current.map((entry) =>
          entry.id === provider.id
            ? {
                ...entry,
                status: 'connecting',
                message: `Opening ${provider.name}…`,
              }
            : entry
        )
      )

      const popup = window.open(provider.actionStartPath, `chatbridge-${provider.id}-auth`, 'width=520,height=720')

      if (!popup) {
        setProviders((current) =>
          current.map((entry) =>
            entry.id === provider.id
              ? {
                  ...entry,
                  status: 'error',
                  message: 'Popup blocked. Allow popups and try again.',
                }
              : entry
          )
        )
        return
      }

      popupWatchRef.current = window.setInterval(() => {
        if (!popup.closed) {
          return
        }

        clearPopupWatch()
        setProviders((current) =>
          current.map((entry) =>
            entry.id === provider.id && entry.status === 'connecting'
              ? {
                  ...entry,
                  status: 'error',
                  message: `${provider.name} sign-in was closed before it finished.`,
                }
              : entry
          )
        )
      }, 500)
    },
    [clearPopupWatch]
  )

  const disconnectProvider = useCallback(async (provider: SavedLoginProvider) => {
    if (!provider.actionDisconnectPath) {
      return
    }

    setProviders((current) =>
      current.map((entry) =>
        entry.id === provider.id
          ? {
              ...entry,
              status: 'loading',
              message: null,
            }
          : entry
      )
    )

    try {
      const response = await fetch(provider.actionDisconnectPath, {
        method: 'DELETE',
        credentials: 'include',
      })

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({ error: `Failed to forget ${provider.name}.` }))) as {
          error?: string
        }
        throw new Error(payload.error || `Failed to forget ${provider.name}.`)
      }

      addToast(`${provider.name} removed from saved logins.`)
      await refreshProviders()
    } catch (error) {
      setProviders((current) =>
        current.map((entry) =>
          entry.id === provider.id
            ? {
                ...entry,
                status: 'error',
                message: error instanceof Error ? error.message : `Failed to forget ${provider.name}.`,
              }
            : entry
        )
      )
    }
  }, [refreshProviders])

  const sortedProviders = useMemo(
    () =>
      [...providers].sort((left, right) => {
        if (left.availability === right.availability) {
          return left.name.localeCompare(right.name)
        }
        return left.availability === 'live' ? -1 : 1
      }),
    [providers]
  )

  return (
    <Stack gap="lg" p="md">
      <Stack gap={4}>
        <Title order={4}>Saved Logins</Title>
        <Text c="dimmed" size="sm">
          Save school-friendly provider logins here once, then let approved apps ask the platform to use them safely.
        </Text>
      </Stack>

      {pageError && (
        <Alert color="red" icon={<ScalableIcon icon={IconAlertCircle} size={16} />}>
          {pageError}
        </Alert>
      )}

      {sortedProviders.map((provider) => {
        const Icon = PROVIDER_ICONS[provider.id]
        const tone = getStatusTone(provider.status)
        const signedInLabel = provider.account?.displayName || provider.account?.email || null

        return (
          <Paper key={provider.id} withBorder radius="lg" p="lg">
            <Stack gap="md">
              <Group justify="space-between" align="flex-start" wrap="nowrap">
                <Stack gap={6} flex={1}>
                  <Group gap="sm" wrap="nowrap">
                    <ThemeIcon size={42} radius="xl" variant="light" color={PROVIDER_COLORS[provider.id]}>
                      <ScalableIcon icon={Icon} size={20} />
                    </ThemeIcon>
                    <div>
                      <Group gap="xs">
                        <Text fw={700}>{provider.name}</Text>
                        <Badge variant="light" color={tone.color}>
                          {tone.label}
                        </Badge>
                      </Group>
                      <Text size="sm" c="dimmed">
                        {provider.description}
                      </Text>
                    </div>
                  </Group>

                  {signedInLabel && provider.status === 'connected' && (
                    <Text size="sm" fw={600}>
                      Signed in as {signedInLabel}
                    </Text>
                  )}

                  {provider.message && <Text size="sm">{provider.message}</Text>}
                </Stack>

                {provider.availability === 'planned' ? (
                  <Button variant="default" disabled>
                    Coming later
                  </Button>
                ) : provider.status === 'connected' ? (
                  <Button
                    variant="default"
                    leftSection={<ScalableIcon icon={IconLinkOff} size={16} />}
                    onClick={() => void disconnectProvider(provider)}
                  >
                    Sign out
                  </Button>
                ) : (
                  <Button
                    leftSection={<ScalableIcon icon={provider.status === 'connecting' ? IconSparkles : IconLink} size={16} />}
                    loading={provider.status === 'connecting'}
                    onClick={() => connectProvider(provider)}
                    disabled={!provider.configured}
                  >
                    Sign in
                  </Button>
                )}
              </Group>

              <Divider />

              <Text size="sm" c="dimmed">
                {provider.availability === 'planned'
                  ? 'This provider is reserved now so platform auth grows by provider, not by one-off app hacks.'
                  : 'Approved apps can request provider-backed actions through the platform after this login is saved.'}
              </Text>
            </Stack>
          </Paper>
        )
      })}
    </Stack>
  )
}
