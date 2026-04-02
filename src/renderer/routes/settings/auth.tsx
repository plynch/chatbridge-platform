import { createFileRoute } from '@tanstack/react-router'
import SavedLoginsView from './-components/SavedLoginsView'

export const Route = createFileRoute('/settings/auth')({
  component: RouteComponent,
})

export function RouteComponent() {
  return <SavedLoginsView />
}
