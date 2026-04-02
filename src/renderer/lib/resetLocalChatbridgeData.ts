import storage from '@/storage'

export async function resetLocalChatbridgeData() {
  const [storeKeys, blobKeys] = await Promise.all([storage.getAllKeys().catch(() => []), storage.getBlobKeys().catch(() => [])])

  await Promise.all(storeKeys.map((key) => storage.removeItem(key).catch(() => undefined)))
  await Promise.all(blobKeys.map((key) => storage.delBlob(key).catch(() => undefined)))

  try {
    window.localStorage.clear()
  } catch {
    // Best effort only.
  }

  try {
    window.sessionStorage.clear()
  } catch {
    // Best effort only.
  }
}
