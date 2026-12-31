// Synchronous in <head>, before styles and first paint. Never read practice data.
(() => {
  const key = 'interview-ai.theme.v1'
  const root = document.documentElement
  function apply(mode) {
    const light = mode === 'light'
    root.dataset.theme = light ? 'light' : 'dark'
    root.style.colorScheme = root.dataset.theme
    document.querySelector('meta[name="theme-color"]').content = light ? '#f6f8fc' : '#0c1220'
    for (const button of document.querySelectorAll('[data-theme-switch]')) {
      button.textContent = light ? '☾ 深色' : '☀ 浅色'
      button.setAttribute('aria-label', light ? '切换到深色主题' : '切换到浅色主题')
    }
  }
  let mode
  try { mode = localStorage.getItem(key) } catch {}
  apply(mode)
  window.refreshTheme = () => apply(root.dataset.theme)
  document.addEventListener('DOMContentLoaded', window.refreshTheme)
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-theme-switch]')) return
    apply(root.dataset.theme === 'dark' ? 'light' : 'dark')
    try { localStorage.setItem(key, root.dataset.theme) } catch {}
  })
  window.addEventListener('storage', event => {
    if (event.key === key) apply(event.newValue)
  })
})()
