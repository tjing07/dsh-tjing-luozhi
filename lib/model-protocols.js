// Shared, public protocol metadata. Never put a credential in these defaults.
export const BASE_URLS = Object.freeze({
  magpie:'http://127.0.0.1:3425/v1',
  openai:'https://api.openai.com/v1',
  deepseek:'https://api.deepseek.com/v1',
  gemini:'https://generativelanguage.googleapis.com/v1beta',
})

export const imageSizes = protocol => protocol==='gemini'
  ? ['', '1:1','16:9','9:16','3:2','2:3']
  : ['', '1024x1024','1536x1024','1024x1536']
export const imageQualities = ['', 'low','medium','high']
export const protocolsFor = kind => kind==='image'
  ? ['openai','gemini','compat'] : ['openai','deepseek','gemini','compat']
