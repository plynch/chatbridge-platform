const CONTROL_OR_FORMATTING = /[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029]+/g
const HTMLISH_TAGS = /<[^>]*>/g
const MULTISPACE = /\s+/g
const SAFE_KEY_CHARS = /[^a-zA-Z0-9_.-]/g

function trimAndCollapse(value: string) {
  return value.replace(CONTROL_OR_FORMATTING, ' ').replace(HTMLISH_TAGS, ' ').replace(MULTISPACE, ' ').trim()
}

function truncate(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value
  }

  return `${value.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`
}

export function sanitizeAppText(value: unknown, maxLength = 240) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = trimAndCollapse(value)
  if (!normalized) {
    return undefined
  }

  return truncate(normalized, maxLength)
}

export function sanitizeAppSummary(value: unknown) {
  return sanitizeAppText(value, 220)
}

export function sanitizeAppErrorMessage(value: unknown) {
  return sanitizeAppText(value, 240)
}

export function sanitizeAppPromptValue(value: unknown) {
  if (typeof value === 'string') {
    return sanitizeAppText(value, 120)
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }

  return undefined
}

export function sanitizeAppPromptKey(value: string) {
  const cleaned = value.replace(SAFE_KEY_CHARS, '').slice(0, 40)
  return cleaned || 'field'
}
