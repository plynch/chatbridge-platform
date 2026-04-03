import platform from '@/platform'
import { CHATBRIDGE_ENABLE_INTERNAL_PLUGIN_REVIEW, NODE_ENV } from '@/variables'

export const featureFlags = {
  mcp: platform.type === 'desktop',
  knowledgeBase: platform.type === 'desktop',
  skills: false,
  taskMode: false,
  internalPluginReview: NODE_ENV === 'development' || CHATBRIDGE_ENABLE_INTERNAL_PLUGIN_REVIEW === 'true',
}
