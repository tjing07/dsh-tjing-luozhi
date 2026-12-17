// react-dom 内嵌 React 并导出共享实例（单实例，避免 hooks 失效）。
import * as ReactDOMClient from 'react-dom/client'
import * as React from 'react'

export const ReactShared = React
export const { createRoot, hydrateRoot } = ReactDOMClient
export default React
