import { Alert, Badge, Box, Button, Code, Group, Paper, Select, SimpleGrid, Stack, Text, TextInput, Textarea, Title } from '@mantine/core'
import type { ChatbridgeRegistrationRecord } from '@shared/chatbridge/contract'
import { IconAlertCircle } from '@tabler/icons-react'
import { createFileRoute, Navigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { refreshApprovedCatalog } from '@/features/chatbridge/approvedCatalog'
import { useShellAuthStore } from '@/stores/shellAuthStore'
import { featureFlags } from '@/utils/feature-flags'

const ADMIN_TOKEN_STORAGE_KEY = 'chatbridge_admin_token'

export const Route = createFileRoute('/settings/reviews')({
  component: RouteComponent,
})

function statusColor(status: ChatbridgeRegistrationRecord['status']) {
  switch (status) {
    case 'approved':
      return 'green'
    case 'published':
      return 'blue'
    case 'disabled':
      return 'gray'
    case 'rejected':
      return 'red'
    default:
      return 'yellow'
  }
}

function RouteComponent() {
  if (!featureFlags.internalPluginReview) {
    return <Navigate to="/settings" />
  }

  const accountUser = useShellAuthStore((state) => state.user)
  const [adminToken, setAdminToken] = useState('')
  const [requests, setRequests] = useState<ChatbridgeRegistrationRecord[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reviewNotes, setReviewNotes] = useState('')
  const [publishNotes, setPublishNotes] = useState('')
  const [disableNotes, setDisableNotes] = useState('')
  const [snapshotEntryPath, setSnapshotEntryPath] = useState('')
  const [environment, setEnvironment] = useState<'staging' | 'production'>('production')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const storedToken = window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || ''
    setAdminToken(storedToken)
  }, [])

  const loadRequests = useCallback(async () => {
    if (!adminToken) {
      setRequests([])
      return
    }

    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/chatbridge/registrations', {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      })

      const payload = (await response.json().catch(() => ({ error: 'Failed to load registrations.' }))) as {
        error?: string
        requests?: ChatbridgeRegistrationRecord[]
      }

      if (!response.ok) {
        throw new Error(payload.error || 'Failed to load registrations.')
      }

      setRequests(payload.requests || [])
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to load registrations.')
    } finally {
      setLoading(false)
    }
  }, [adminToken])

  useEffect(() => {
    void loadRequests()
  }, [loadRequests])

  const selectedRequest = useMemo(
    () => requests.find((request) => request.id === selectedId) || requests[0] || null,
    [requests, selectedId]
  )

  useEffect(() => {
    if (!selectedRequest) {
      setReviewNotes('')
      setPublishNotes('')
      setDisableNotes('')
      setSnapshotEntryPath('')
      return
    }

    setSelectedId(selectedRequest.id)
    setReviewNotes(selectedRequest.review?.notes || '')
    setPublishNotes(selectedRequest.publication?.notes || '')
    setDisableNotes(selectedRequest.disablement?.notes || '')
    setSnapshotEntryPath(selectedRequest.publication?.snapshotEntryPath || `/reviewed-apps/${selectedRequest.manifest.id}/index.html`)
    setEnvironment(selectedRequest.publication?.environment || selectedRequest.requestedEnvironment || 'production')
  }, [selectedRequest])

  const reviewerName = accountUser?.displayName || accountUser?.email || 'ChatBridge Reviewer'

  const saveAdminToken = useCallback(() => {
    window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, adminToken)
    void loadRequests()
  }, [adminToken, loadRequests])

  const performReviewAction = useCallback(
    async (decision: 'approve' | 'reject') => {
      if (!selectedRequest || !adminToken) {
        return
      }

      setLoading(true)
      setError(null)
      try {
        const response = await fetch(`/api/chatbridge/registrations/${selectedRequest.id}/review`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            decision,
            reviewNotes,
            reviewerName,
          }),
        })

        const payload = (await response.json().catch(() => ({ error: 'Review update failed.' }))) as { error?: string }
        if (!response.ok) {
          throw new Error(payload.error || 'Review update failed.')
        }

        await loadRequests()
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : 'Review update failed.')
      } finally {
        setLoading(false)
      }
    },
    [adminToken, loadRequests, reviewNotes, reviewerName, selectedRequest]
  )

  const publishRequest = useCallback(async () => {
    if (!selectedRequest || !adminToken) {
      return
    }

    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/chatbridge/registrations/${selectedRequest.id}/publish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          environment,
          snapshotEntryPath,
          publishNotes,
          reviewerName,
        }),
      })

        const payload = (await response.json().catch(() => ({ error: 'Publish failed.' }))) as { error?: string }
        if (!response.ok) {
          throw new Error(payload.error || 'Publish failed.')
        }

        await loadRequests()
        await refreshApprovedCatalog()
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : 'Publish failed.')
      } finally {
      setLoading(false)
    }
  }, [adminToken, environment, loadRequests, publishNotes, reviewerName, selectedRequest, snapshotEntryPath])

  const disableRequest = useCallback(async () => {
    if (!selectedRequest || !adminToken) {
      return
    }

    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/chatbridge/registrations/${selectedRequest.id}/disable`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          disableNotes,
          reviewerName,
        }),
      })

      const payload = (await response.json().catch(() => ({ error: 'Disable failed.' }))) as { error?: string }
      if (!response.ok) {
        throw new Error(payload.error || 'Disable failed.')
      }

      await loadRequests()
      await refreshApprovedCatalog()
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Disable failed.')
    } finally {
      setLoading(false)
    }
  }, [adminToken, disableNotes, loadRequests, reviewerName, selectedRequest])

  return (
    <Stack gap="lg" p="md">
      <Stack gap={4}>
        <Title order={4}>Internal Plugin Review</Title>
        <Text c="dimmed" size="sm">
          Internal reviewer queue for candidate plugins. These tools are free for students. Review a submitted manifest, record a decision, and bind publication to a reviewed platform-hosted snapshot.
        </Text>
      </Stack>

      <Paper withBorder radius="xl" p="lg">
        <Stack gap="sm">
          <TextInput
            label="Admin reviewer token"
            description="Stored locally in this browser so reviewers can inspect and publish submitted apps."
            value={adminToken}
            onChange={(event) => setAdminToken(event.currentTarget.value)}
          />
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              Reviewer name: {reviewerName}
            </Text>
            <Button radius="xl" onClick={saveAdminToken}>
              Load review queue
            </Button>
          </Group>
        </Stack>
      </Paper>

      {error && (
        <Alert color="red" icon={<ScalableIcon icon={IconAlertCircle} size={16} />}>
          {error}
        </Alert>
      )}

      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Stack gap="md">
          {(requests || []).map((request) => (
            <Paper
              key={request.id}
              withBorder
              radius="xl"
              p="lg"
              style={{
                cursor: 'pointer',
                borderColor: request.id === selectedRequest?.id ? 'var(--mantine-color-blue-4)' : undefined,
              }}
              onClick={() => setSelectedId(request.id)}
            >
              <Stack gap="xs">
                <Group justify="space-between" align="flex-start">
                  <Stack gap={2}>
                    <Text fw={700}>{request.manifest.name}</Text>
                    <Text size="sm" c="dimmed">
                      {request.manifest.id} · {request.manifest.version}
                    </Text>
                  </Stack>
                  <Badge radius="xl" variant="light" color={statusColor(request.status)}>
                    {request.status}
                  </Badge>
                </Group>
                <Text size="sm" c="dimmed">
                  {request.manifest.description}
                </Text>
                <Text size="xs" c="dimmed">
                  Requested for {request.requestedEnvironment} · submitted {new Date(request.createdAt).toLocaleString()}
                </Text>
              </Stack>
            </Paper>
          ))}
          {!requests.length && !loading && (
            <Paper withBorder radius="xl" p="lg">
              <Text size="sm" c="dimmed">
                No registration requests loaded yet.
              </Text>
            </Paper>
          )}
        </Stack>

        <Paper withBorder radius="xl" p="lg">
          {selectedRequest ? (
            <Stack gap="md">
              <Stack gap={4}>
                <Title order={5}>{selectedRequest.manifest.name}</Title>
                <Text size="sm" c="dimmed">
                  {selectedRequest.manifest.id} · {selectedRequest.manifest.version}
                </Text>
              </Stack>

              <Code block>{selectedRequest.manifestUrl}</Code>

              <Stack gap={4}>
                <Text fw={600}>Submitter</Text>
                <Text size="sm" c="dimmed">
                  {selectedRequest.submitterName || 'Unknown'} · {selectedRequest.submitterEmail || 'No email'}
                </Text>
              </Stack>

              <Stack gap={4}>
                <Text fw={600}>Notes</Text>
                <Text size="sm" c="dimmed">
                  {selectedRequest.notes || 'No submitter notes.'}
                </Text>
              </Stack>

              <Textarea
                label="Review notes"
                minRows={3}
                value={reviewNotes}
                onChange={(event) => setReviewNotes(event.currentTarget.value)}
              />
              <Group>
                <Button radius="xl" variant="light" color="green" onClick={() => void performReviewAction('approve')} loading={loading}>
                  Approve
                </Button>
                <Button radius="xl" variant="light" color="red" onClick={() => void performReviewAction('reject')} loading={loading}>
                  Reject
                </Button>
              </Group>

              <Box h={1} bg="var(--mantine-color-gray-2)" />

              <Select
                label="Publish environment"
                data={[
                  { value: 'staging', label: 'Staging' },
                  { value: 'production', label: 'Production' },
                ]}
                value={environment}
                onChange={(value) => setEnvironment((value as 'staging' | 'production') || 'production')}
              />
              <TextInput
                label="Reviewed snapshot entry path"
                description="Must point at a platform-hosted reviewed snapshot under /reviewed-apps/."
                value={snapshotEntryPath}
                onChange={(event) => setSnapshotEntryPath(event.currentTarget.value)}
              />
              <Textarea
                label="Publish notes"
                minRows={2}
                value={publishNotes}
                onChange={(event) => setPublishNotes(event.currentTarget.value)}
              />
              <Group>
                <Button
                  radius="xl"
                  onClick={() => void publishRequest()}
                  loading={loading}
                  disabled={
                    selectedRequest.status !== 'approved' &&
                    selectedRequest.status !== 'published' &&
                    selectedRequest.status !== 'disabled'
                  }
                >
                  {selectedRequest.status === 'disabled' ? 'Republish reviewed snapshot' : 'Publish reviewed snapshot'}
                </Button>
                <Button
                  radius="xl"
                  variant="light"
                  color="red"
                  onClick={() => void disableRequest()}
                  loading={loading}
                  disabled={selectedRequest.status !== 'published' && selectedRequest.status !== 'disabled'}
                >
                  Disable published app
                </Button>
              </Group>

              <Textarea
                label="Disable notes"
                minRows={2}
                value={disableNotes}
                onChange={(event) => setDisableNotes(event.currentTarget.value)}
              />

              {selectedRequest.publication && (
                <Stack gap={4}>
                  <Text fw={600}>Published snapshot</Text>
                  <Text size="sm" c="dimmed">
                    {selectedRequest.publication.environment} · {selectedRequest.publication.snapshotEntryPath}
                  </Text>
                </Stack>
              )}

              {selectedRequest.disablement && (
                <Stack gap={4}>
                  <Text fw={600}>Disablement</Text>
                  <Text size="sm" c="dimmed">
                    Disabled {new Date(selectedRequest.disablement.disabledAt).toLocaleString()}
                    {selectedRequest.disablement.reviewerName ? ` by ${selectedRequest.disablement.reviewerName}` : ''}
                  </Text>
                  {selectedRequest.disablement.notes && (
                    <Text size="sm" c="dimmed">
                      {selectedRequest.disablement.notes}
                    </Text>
                  )}
                </Stack>
              )}
            </Stack>
          ) : (
            <Text size="sm" c="dimmed">
              Select a registration request to review.
            </Text>
          )}
        </Paper>
      </SimpleGrid>
    </Stack>
  )
}
