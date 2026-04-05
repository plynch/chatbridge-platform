import { Button, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { createFileRoute } from '@tanstack/react-router'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { IconChecklist } from '@tabler/icons-react'
import { zodValidator } from '@tanstack/zod-adapter'
import { z } from 'zod'
import AccountView from './-components/AccountView'
import SavedLoginsView from './-components/SavedLoginsView'

const searchSchema = z.object({
  settings: z.string().optional(), // b64 encoded config
})

export const Route = createFileRoute('/settings/')({
  component: RouteComponent,
  validateSearch: zodValidator(searchSchema),
})

export function RouteComponent() {
  return (
    <Stack gap="lg">
      <AccountView />
      <SavedLoginsView />
      <Paper withBorder radius="xl" p="xl">
        <Stack gap="lg">
          <Stack gap={4}>
            <Title order={4}>Third-Party App Review</Title>
            <Text c="dimmed" size="sm">
              The student-facing product keeps reviewer controls out of the normal workflow. This proof surface shows how app
              registration, approval, publication, and disablement work without exposing the full internal queue by default.
            </Text>
          </Stack>

          <Group justify="space-between" align="center" wrap="wrap">
            <Text size="sm">
              Use the proof page to verify the admin API flow and the optional reviewer UI flag for a controlled demo environment.
            </Text>
            <Button
              component="a"
              href="/settings/reviews"
              variant="light"
              radius="xl"
              leftSection={<ScalableIcon icon={IconChecklist} size={16} />}
            >
              Review workflow proof
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Stack>
  )
}
