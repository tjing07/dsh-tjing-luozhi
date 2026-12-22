// Both protocols send credentials as headers only. Never resend prompts or keys
// on a redirect; provider response bodies are not safe error messages.
export async function modelRequest(fetchImpl,url,init) {
  try {
    return await fetchImpl(url,{...init,redirect:'error'})
  } catch (err) {
    if (err?.name==='TimeoutError' || err?.name==='AbortError') throw new Error('模型请求超时，请稍后重试。')
    throw new Error('无法连接模型服务，请检查网络和「LLM 配置」中的接口地址。')
  }
}

export function providerError(status) {
  const reason=status===401||status===403?'请检查 API Key 和模型权限。'
    :status===429?'请检查服务额度或稍后重试。'
    :status===404?'请检查接口地址和模型 ID。'
    :status>=500?'服务暂时不可用，请稍后重试。':'请检查原生模型 ID 和请求参数。'
  return Object.assign(new Error(`模型服务返回 HTTP ${status}：${reason}`), { status });
}

export async function geminiParts(source,apiKey,{system,text,generationConfig},fetchImpl,timeout) {
  const model=source.model.trim()
  if (!/^[a-z\d._-]+$/i.test(model)) throw new Error('请填写原生 Gemini 模型 ID。')
  const url=`${source.endpoint}/models/${model}:generateContent`
  const result=await modelRequest(fetchImpl,url,{
    method:'POST',headers:{'content-type':'application/json','x-goog-api-key':apiKey},
    body:JSON.stringify({
      ...(system?{systemInstruction:{parts:[{text:system}]}}:{}),
      contents:[{role:'user',parts:[{text:String(text??'')}]}],generationConfig,
    }),signal:AbortSignal.timeout(timeout),
  })
  if(!result.ok)throw providerError(result.status)
  const payload=await result.json().catch(()=>null)
  const parts=payload?.candidates?.[0]?.content?.parts
  if(!Array.isArray(parts))throw new Error('Gemini 未返回生成结果，请检查模型能力和输入。')
  return parts.filter(part=>part && !part.thought)
}
