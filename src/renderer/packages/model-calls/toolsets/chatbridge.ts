import { tool } from 'ai'
import z from 'zod'
import { getToolDiscoveryApps } from '@/features/chatbridge/approvedCatalog'
import { traceChatbridgeToolDiscovery, traceChatbridgeToolRequested } from '@/features/chatbridge/trace'
import { chatbridgeAppStore } from '@/stores/chatbridgeAppStore'

const toolSetDescription = `
Use these tools to open approved educational apps inside ChatBridge when the task needs an interactive UI.

- Prefer an app tool when the user needs to play, practice, or work through something visually.
- App tools open an app in the dock and return an app session handle.
- The app will continue working in the dock and report completion back to the conversation later.
- For simple intents like "study vocab", open the app immediately instead of asking extra setup questions in chat.
- Let the app collect follow-up details inside the workspace when the tool description says it will.
- If the request is ambiguous across multiple apps, do not open one yet. Offer a short list of relevant activities and ask the user to choose.
- Example: for "I want to play a game", suggest options like Chess or Math Defender instead of opening Chess automatically.
- Only auto-open an app when the user intent clearly points to that specific app.
`

function schemaFromParameterDefinition(definition: Record<string, unknown> | undefined) {
  const properties = (definition?.properties as Record<string, Record<string, unknown>> | undefined) || {}
  const shape: Record<string, z.ZodTypeAny> = {}

  for (const [key, value] of Object.entries(properties)) {
    if (Array.isArray(value.enum) && value.enum.every((item) => typeof item === 'string')) {
      const enumValues = value.enum as [string, ...string[]]
      shape[key] = z.enum(enumValues).optional()
      continue
    }

    switch (value.type) {
      case 'number':
      case 'integer':
        shape[key] = z.number().optional()
        break
      case 'boolean':
        shape[key] = z.boolean().optional()
        break
      case 'string':
      default:
        shape[key] = z.string().optional()
        break
    }
  }

  return z.object(shape)
}

export function getChatbridgeToolSet(sessionId: string) {
  const manifests = getToolDiscoveryApps()
  if (!manifests.length) {
    return { description: '', tools: {} }
  }

  traceChatbridgeToolDiscovery(sessionId, manifests)

  const tools = Object.fromEntries(
    manifests.flatMap((manifest) =>
      manifest.tools.map((toolSchema) => [
        toolSchema.name,
        tool({
          description: `${toolSchema.description} Opens ${manifest.name} in the ChatBridge dock.`,
          inputSchema: schemaFromParameterDefinition(toolSchema.parameters),
          execute: async (input: Record<string, unknown>) => {
            const existingSession = chatbridgeAppStore.getState().conversations[sessionId]?.appSessions[manifest.id]
            const shouldDefaultResume =
              Object.prototype.hasOwnProperty.call(toolSchema.parameters?.properties || {}, 'resume') &&
              input.resume === undefined &&
              existingSession &&
              existingSession.status !== 'complete' &&
              existingSession.status !== 'error'

            const nextInput = shouldDefaultResume ? { ...input, resume: true } : input
            const invokedSession = chatbridgeAppStore
              .getState()
              .invokeTool(sessionId, manifest, toolSchema.name, nextInput)

            traceChatbridgeToolRequested(sessionId, manifest, invokedSession?.appSessionId, toolSchema.name, nextInput)

            return {
              appId: manifest.id,
              appName: manifest.name,
              appSessionId: invokedSession?.appSessionId,
              status: 'opened',
              toolName: toolSchema.name,
              resumedExistingSession: shouldDefaultResume,
            }
          },
        }),
      ])
    )
  )

  return {
    description: `${toolSetDescription}\n${manifests
      .map(
        (manifest) =>
          `## ${manifest.name}\n${manifest.tools
            .map((toolSchema) => `- ${toolSchema.name}: ${toolSchema.description}`)
            .join('\n')}`
      )
      .join('\n\n')}\n`,
    tools,
  }
}
