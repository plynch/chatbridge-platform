export function trackEvent(event: string, props: Record<string, unknown> = {}) {
  if (typeof (window as any).plausible === 'function') {
    ;(window as any).plausible(event, { props })
  }
}
