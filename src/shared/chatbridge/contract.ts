export type ChatbridgeAppAuthType = 'internal' | 'external-public' | 'external-authenticated'
export type ChatbridgeAppRuntime = 'bundled' | 'remote'

export type ChatbridgeToolSchema = {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export type ChatbridgeAppPresentation = {
  launchLabel?: string
  iconLabel?: string
  iconBackground?: string
  iconForeground?: string
  categoryLabel?: string
  artworkPath?: string
  artworkAlt?: string
}

export type ChatbridgePlatformCapability = 'google-calendar.create-reminder'
export type ChatbridgeRegistrationStatus = 'pending' | 'approved' | 'rejected'
export type ChatbridgeRegistrationEnvironment = 'staging' | 'production'

export type ChatbridgeApprovedCatalogSnapshot = {
  id: string
  name: string
  description: string
  version: string
  runtime: ChatbridgeAppRuntime
  authType: ChatbridgeAppAuthType
  authProviders?: ChatbridgeAuthProvider[]
  allowedCapabilities?: ChatbridgePlatformCapability[]
  localUrl: string
  productionUrl?: string
  suggestedDockHeight: number
  presentation?: ChatbridgeAppPresentation
  tools: ChatbridgeToolSchema[]
}

export type ChatbridgeApprovedAppManifest = Omit<ChatbridgeApprovedCatalogSnapshot, 'localUrl' | 'productionUrl'> & {
  entryUrl: string
  origin: string
  allowedOrigins: string[]
}

export type ChatbridgeRegistrationCandidateManifest = Omit<ChatbridgeApprovedAppManifest, 'allowedOrigins'> & {
  allowedOrigins?: string[]
}

export type ChatbridgeRegistrationSubmission = {
  manifestUrl: string
  requestedEnvironment?: ChatbridgeRegistrationEnvironment
  submitterName?: string
  submitterEmail?: string
  notes?: string
}

export type ChatbridgeRegistrationRecord = {
  id: string
  status: ChatbridgeRegistrationStatus
  createdAt: string
  updatedAt: string
  manifestUrl: string
  requestedEnvironment: ChatbridgeRegistrationEnvironment
  manifest: ChatbridgeRegistrationCandidateManifest
  submitterName?: string
  submitterEmail?: string
  notes?: string
  reviewNotes?: string
}

export type ChatbridgeAppSessionStatus = 'idle' | 'ready' | 'active' | 'paused' | 'complete' | 'error'

export type ChatbridgeAppStateUpdatePayload = {
  summary?: string
  state?: Record<string, unknown>
}

export type ChatbridgeToolInvocation = {
  invocationId: string
  toolName: string
  args: Record<string, unknown>
  invokedAt: number
}

export type ChatbridgeAuthProvider = 'google' | 'microsoft'

export type ChatbridgeAuthRequestAction = 'status' | 'connect'

export type ChatbridgeAuthStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export type ChatbridgeCapabilityRequest = {
  requestId: string
  capability: ChatbridgePlatformCapability
  input?: Record<string, unknown>
}

export type ChatbridgeAppCompletePayload = {
  summary: string
  result?: Record<string, unknown>
}

export type ChatbridgePlatformInitMessage = {
  type: 'platform.init'
  payload: {
    chatSessionId: string
    appId: string
    appSessionId: string
    manifestVersion: string
    tools: ChatbridgeToolSchema[]
    latestSummary?: string
  }
}

export type ChatbridgeToolInvokeMessage = {
  type: 'tool.invoke'
  payload: ChatbridgeToolInvocation
}

export type ChatbridgeAuthStatusMessage = {
  type: 'auth.status'
  payload: {
    requestId?: string
    provider: ChatbridgeAuthProvider
    status: ChatbridgeAuthStatus
    connected: boolean
    message?: string
  }
}

export type ChatbridgeCapabilityResultMessage = {
  type: 'capability.result'
  payload: {
    requestId: string
    capability: ChatbridgePlatformCapability
    ok: boolean
    data?: Record<string, unknown>
    error?: string
  }
}

export type ChatbridgePlatformToAppMessage =
  | ChatbridgePlatformInitMessage
  | ChatbridgeToolInvokeMessage
  | ChatbridgeAuthStatusMessage
  | ChatbridgeCapabilityResultMessage

export type ChatbridgeAppReadyMessage = {
  type: 'app.ready'
  payload?: {
    summary?: string
  }
}

export type ChatbridgeAppStateUpdateMessage = {
  type: 'app.state.update'
  payload: ChatbridgeAppStateUpdatePayload
}

export type ChatbridgeAppCompleteMessage = {
  type: 'app.complete'
  payload: ChatbridgeAppCompletePayload
}

export type ChatbridgeAppErrorMessage = {
  type: 'app.error'
  payload: {
    message: string
  }
}

export type ChatbridgeAuthRequestMessage = {
  type: 'auth.request'
  payload: {
    requestId: string
    provider: ChatbridgeAuthProvider
    action: ChatbridgeAuthRequestAction
  }
}

export type ChatbridgeCapabilityRequestMessage = {
  type: 'capability.request'
  payload: ChatbridgeCapabilityRequest
}

export type ChatbridgeAppToPlatformMessage =
  | ChatbridgeAppReadyMessage
  | ChatbridgeAppStateUpdateMessage
  | ChatbridgeAppCompleteMessage
  | ChatbridgeAppErrorMessage
  | ChatbridgeAuthRequestMessage
  | ChatbridgeCapabilityRequestMessage
