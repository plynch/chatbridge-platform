import { defaultSessionsForCN, defaultSessionsForEN } from '@/packages/initial_data'
import platform from '@/platform'
import storage from '@/storage'
import { StorageKey, StorageKeyGenerator } from '@/storage/StoreStorage'
import * as chatStore from '@/stores/chatStore'
import { getSessionMeta } from '@/stores/sessionHelpers'
import { migrateMessage } from '@/utils/message'
import type { Session } from '@shared/types'

export async function initData() {
  await initSessionsIfNeeded()
}

export function buildStarterSession(lang: string): Session {
  const assistantGreeting = lang.startsWith('zh')
    ? '你好！我是 ChatBridge。你可以先选一个活动，比如下棋、学单词，或者玩数学小游戏。下面也有活动卡片可以直接打开。'
    : "Hi! I'm ChatBridge. You can choose an activity like Chess, Vocab Builder, or Math Defender. The activity cards below are a quick way to start."

  return {
    id: lang.startsWith('zh') ? 'chatbridge-starter-session-zh' : 'chatbridge-starter-session-en',
    name: lang.startsWith('zh') ? '新对话' : 'New Chat',
    type: 'chat',
    messages: [
      {
        id: lang.startsWith('zh') ? 'chatbridge-starter-message-zh' : 'chatbridge-starter-message-en',
        role: 'system' as const,
        content: 'You are ChatBridge, a friendly learning guide for kids.',
      },
      {
        id: lang.startsWith('zh') ? 'chatbridge-starter-assistant-zh' : 'chatbridge-starter-assistant-en',
        role: 'assistant' as const,
        content: assistantGreeting,
      },
    ].map(migrateMessage),
    starred: true,
  }
}

async function initSessionsIfNeeded() {
  // 已经做过 migration，只需要检查是否存在 sessionList
  const sessionList = await chatStore.listSessionsMeta()
  if (sessionList.length > 0) {
    return
  }

  const newSessionList = await initPresetSessions()

  await chatStore.updateSessionList(() => {
    return newSessionList
  })
}

async function initPresetSessions() {
  const lang = await platform.getLocale().catch((e) => 'en')
  const defaultSessions = platform.type === 'web' ? [] : lang.startsWith('zh') ? defaultSessionsForCN : defaultSessionsForEN

  for (const session of defaultSessions) {
    await storage.setItemNow(StorageKeyGenerator.session(session.id), session)
  }

  const sessionList = defaultSessions.map(getSessionMeta)

  await storage.setItemNow(StorageKey.ChatSessionsList, sessionList)

  return sessionList
}
