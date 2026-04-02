export type ChatbridgeAppAuthType = 'internal' | 'external-public' | 'external-authenticated'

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
  artworkPath?: string
  artworkAlt?: string
}

export type ChatbridgeApprovedAppManifest = {
  id: string
  name: string
  description: string
  version: string
  authType: ChatbridgeAppAuthType
  entryUrl: string
  origin: string
  allowedOrigins: string[]
  suggestedDockHeight: number
  presentation?: ChatbridgeAppPresentation
  tools: ChatbridgeToolSchema[]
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
  capability: string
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
    capability: string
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
