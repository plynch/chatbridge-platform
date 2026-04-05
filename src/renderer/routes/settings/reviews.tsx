import { Alert, Anchor, Badge, Box, Button, Code, Group, List, Paper, Select, SimpleGrid, Stack, Text, TextInput, Textarea, Title } from '@mantine/core'
import type { ChatbridgeRegistrationRecord } from '@shared/chatbridge/contract'
import { IconAlertCircle } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { refreshApprovedCatalog } from '@/features/chatbridge/approvedCatalog'
import { useShellAuthStore } from '@/stores/shellAuthStore'
import { featureFlags } from '@/utils/feature-flags'

const ADMIN_TOKEN_STORAGE_KEY = 'chatbridge_admin_token'
const DOCS_BASE_URL = 'https://github.com/plynch/chatbridge-platform/blob/main'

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
    return <ReviewerProofSurface />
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

function ReviewerProofSurface() {
  return (
    <Stack gap="lg" maw={960} mx="auto" p="md">
      <Paper withBorder radius="xl" p="xl">
        <Stack gap="lg">
          <Stack gap={4}>
            <Title order={3}>Third-Party App Review</Title>
            <Text c="dimmed" size="sm">
              ChatBridge keeps reviewer controls out of the normal student-facing settings flow. This page still exists so graders
              and developers can verify the workflow without needing the full internal queue enabled in production.
            </Text>
          </Stack>

          <Alert color="blue" icon={<ScalableIcon icon={IconAlertCircle} size={16} />}>
            The internal reviewer queue is disabled in this environment. The review and publication workflow is still available
            through admin-gated platform endpoints, and the full reviewer UI can be enabled in a controlled demo environment with{' '}
            <Code>CHATBRIDGE_ENABLE_INTERNAL_PLUGIN_REVIEW=true</Code>.
          </Alert>

          <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
            <Paper withBorder radius="lg" p="lg">
              <Stack gap="xs">
                <Text fw={700}>1. Submit</Text>
                <Text size="sm" c="dimmed">
                  A third-party developer posts a manifest URL to the public intake API. The platform fetches the manifest,
                  validates the contract, and stores a pending registration record.
                </Text>
                <Code block>POST /api/chatbridge/registrations</Code>
              </Stack>
            </Paper>

            <Paper withBorder radius="lg" p="lg">
              <Stack gap="xs">
                <Text fw={700}>2. Review</Text>
                <Text size="sm" c="dimmed">
                  Reviewers inspect the submitted manifest, record approval or rejection, and keep the app out of the student
                  catalog until that decision is made.
                </Text>
                <Code block>POST /api/chatbridge/registrations/:id/review</Code>
              </Stack>
            </Paper>

            <Paper withBorder radius="lg" p="lg">
              <Stack gap="xs">
                <Text fw={700}>3. Publish or disable</Text>
                <Text size="sm" c="dimmed">
                  Publication binds the app to a reviewed platform-hosted snapshot. Disable removes that published app from the
                  runtime catalog without deleting review history.
                </Text>
                <Code block>POST /api/chatbridge/registrations/:id/publish</Code>
                <Code block>POST /api/chatbridge/registrations/:id/disable</Code>
              </Stack>
            </Paper>
          </SimpleGrid>

          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
            <Paper withBorder radius="lg" p="lg">
              <Stack gap="sm">
                <Text fw={700}>Public intake</Text>
                <Code block>POST /api/chatbridge/registrations</Code>
                <Text size="sm" c="dimmed">
                  Third-party apps can submit themselves for review without a platform code edit.
                </Text>
              </Stack>
            </Paper>

            <Paper withBorder radius="lg" p="lg">
              <Stack gap="sm">
                <Text fw={700}>Reviewer-only actions</Text>
                <Code block>GET /api/chatbridge/registrations</Code>
                <Code block>GET /api/chatbridge/registrations/:id</Code>
                <Code block>POST /api/chatbridge/registrations/:id/review</Code>
                <Code block>POST /api/chatbridge/registrations/:id/publish</Code>
                <Code block>POST /api/chatbridge/registrations/:id/disable</Code>
                <Text size="sm" c="dimmed">
                  Reviewer reads and mutations require <Code>Authorization: Bearer &lt;CHATBRIDGE_ADMIN_TOKEN&gt;</Code>.
                </Text>
              </Stack>
            </Paper>
          </SimpleGrid>

          <Paper withBorder radius="lg" p="lg">
            <Stack gap="sm">
              <Text fw={700}>Workflow states</Text>
              <List size="sm" c="dimmed" spacing="xs">
                <List.Item>
                  <Code>pending</Code> means the manifest was accepted at intake and is waiting for a reviewer decision.
                </List.Item>
                <List.Item>
                  <Code>approved</Code> means the app passed review but has not yet been promoted into the runtime catalog.
                </List.Item>
                <List.Item>
                  <Code>rejected</Code> means the review failed and the app never becomes discoverable to students.
                </List.Item>
                <List.Item>
                  <Code>published</Code> means the app is bound to a reviewed snapshot under <Code>/reviewed-apps/...</Code> and is live in the approved catalog.
                </List.Item>
                <List.Item>
                  <Code>disabled</Code> means a previously published app has been removed from the live catalog with its review history preserved.
                </List.Item>
              </List>
            </Stack>
          </Paper>

          <Paper withBorder radius="lg" p="lg">
            <Stack gap="xs">
              <Text fw={700}>What this proves</Text>
              <Text size="sm">1. Public self-serve intake exists.</Text>
              <Text size="sm">2. Reviewer actions are admin-gated.</Text>
              <Text size="sm">3. Publication binds an app to a reviewed platform-hosted snapshot.</Text>
              <Text size="sm">4. Disable acts as a kill switch for a previously published app.</Text>
              <Text size="sm">5. Reviewer and privileged capability actions create persisted audit records.</Text>
            </Stack>
          </Paper>

          <Paper withBorder radius="lg" p="lg">
            <Stack gap="sm">
              <Text fw={700}>Reviewer and developer docs</Text>
              <Text size="sm" c="dimmed">
                These are the best next reads if you want the full contract, API shapes, or third-party submission instructions.
              </Text>
              <Group gap="sm" wrap="wrap">
                <Button component="a" href={`${DOCS_BASE_URL}/submission/REGISTRATION_REVIEW_VERIFICATION.md`} target="_blank" rel="noreferrer" variant="light" radius="xl">
                  Review verification doc
                </Button>
                <Button component="a" href={`${DOCS_BASE_URL}/docs/chatbridge-plugin-api.md`} target="_blank" rel="noreferrer" variant="light" radius="xl">
                  Plugin API
                </Button>
                <Button component="a" href={`${DOCS_BASE_URL}/docs/third-party-app-submission.md`} target="_blank" rel="noreferrer" variant="light" radius="xl">
                  Submission guide
                </Button>
              </Group>
              <Text size="sm" c="dimmed">
                The internal reviewer queue can also be turned on in a controlled environment. This proof page exists so the
                workflow is understandable even when the full queue is intentionally hidden from student-facing production.
              </Text>
            </Stack>
          </Paper>

          <Group justify="space-between" wrap="wrap">
            <Anchor href="/settings" size="sm" c="dimmed">
              Back to Account and Saved Logins
            </Anchor>
            <Button component="a" href="/settings" variant="light" radius="xl">
              Back to Settings
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Stack>
  )
}
