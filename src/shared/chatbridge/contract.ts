export type ChatbridgeAppAuthType = 'internal' | 'external-public' | 'external-authenticated'

export type ChatbridgeToolSchema = {
  name: string
  description: string
  parameters: Record<string, unknown>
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

export type ChatbridgePlatformToAppMessage = ChatbridgePlatformInitMessage | ChatbridgeToolInvokeMessage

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

export type ChatbridgeAppToPlatformMessage =
  | ChatbridgeAppReadyMessage
  | ChatbridgeAppStateUpdateMessage
  | ChatbridgeAppCompleteMessage
  | ChatbridgeAppErrorMessage
