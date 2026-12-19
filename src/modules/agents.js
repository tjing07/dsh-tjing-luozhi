// 落纸 v2 Agent 作战室模块：编队 + 任务卡 + 阶段线 + 日志 + 派单。
//
// 落纸没有会话权限：派单产物是「任务卡 + 可复制的派单提示词」，
// 人在对话里粘贴即驱动 DSH 的真实 Agent 执行；Agent 用
// agents op=record 回写阶段与日志，作战室就能看到进展。
// 状态机 queued → running → done | blocked。

import { uiStyles } from '../appearance.js'

export const AGENTS_CSS = uiStyles(`
.lz-agents{flex:1;min-height:0;display:grid;grid-template-columns:264px minmax(0,1fr);min-width:0}
.lz-agents-side{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--lz-separator-soft);background:var(--lz-bg)}
.lz-agents-side-head{padding:16px 16px 6px}
.lz-agents-side-head b{font-size:15px;font-weight:700}
.lz-agents-side-head .n{font-size:11px;color:var(--lz-label-3);margin-left:8px}
.lz-agents-roles{padding:6px 12px 12px}
.lz-agents-role{position:relative;display:flex;gap:10px;align-items:flex-start;width:100%;border:1px solid var(--lz-separator-soft);border-radius:12px;padding:10px 12px;margin-bottom:7px;background:var(--lz-bg-cell);font:inherit;text-align:left}
.lz-agents-role:hover{border-color:var(--lz-separator)}
.lz-agents-role[data-selected="true"]{border-color:var(--lz-accent);background:var(--lz-accent-soft)}
.lz-agents-role .av{width:32px;height:32px;border-radius:9px;background:var(--lz-accent-soft);display:flex;align-items:center;justify-content:center;flex:none;font-size:15px}
.lz-agents-role .tx{font-size:12.5px;font-weight:600;color:var(--lz-label)}
.lz-agents-role .ds{font-size:10.5px;color:var(--lz-label-2);margin-top:1px;line-height:1.5}
.lz-agents-role .led{position:absolute;top:12px;right:12px;width:7px;height:7px;border-radius:50%;background:var(--lz-fill)}
.lz-agents-role[data-has-running="true"] .led{background:var(--lz-accent)}
.lz-agents-dispatch{padding:12px 14px;border-top:1px solid var(--lz-separator-soft)}
.lz-agents-dispatch textarea{
  width:100%;min-height:76px;resize:vertical;border:1px solid var(--lz-separator);border-radius:11px;
  background:var(--lz-bg-cell);color:var(--lz-label);font:inherit;font-size:13px;line-height:1.6;padding:11px 13px;margin-bottom:9px;
}
.lz-agents-dispatch textarea:focus{outline:2px solid var(--lz-accent);outline-offset:0}
.lz-agents-main{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:auto;padding:20px 26px 36px;background:var(--lz-bg-cell)}
.lz-agents-main .head{display:flex;align-items:center;gap:10px;margin-bottom:16px}
.lz-agents-main .head h3{font-size:16px;font-weight:700;margin:0}
.lz-agents-main .head .n{font-size:12px;color:var(--lz-label-2)}
.lz-agents-card{border:1px solid var(--lz-separator-soft);border-radius:14px;background:var(--lz-bg);padding:16px 18px;margin-bottom:14px}
.lz-agents-card .hd{display:flex;align-items:center;gap:10px}
.lz-agents-card .tag{font-size:10.5px;padding:2px 10px;border-radius:99px;flex:none}
.lz-agents-card .tag[data-status="queued"]{background:var(--lz-fill-2);color:var(--lz-label-2)}
.lz-agents-card .tag[data-status="running"]{background:var(--lz-accent-soft);color:var(--lz-accent-text);font-weight:600}
.lz-agents-card .tag[data-status="done"]{background:var(--lz-fill-2);color:var(--lz-label-2)}
.lz-agents-card .tag[data-status="blocked"]{background:rgba(200,80,70,.12);color:#b0483d}
.lz-agents-card .t{font-size:14px;font-weight:600;color:var(--lz-label);flex:1;min-width:0}
.lz-agents-card .when{font-size:11px;color:var(--lz-label-3);flex:none}
.lz-agents-stages{display:flex;flex-wrap:wrap;gap:4px 16px;margin:12px 0 4px}
.lz-agents-stage{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--lz-label-2)}
.lz-agents-stage .tick{width:17px;height:17px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font-size:10px;background:var(--lz-fill-2);color:var(--lz-label-3)}
.lz-agents-stage[data-state="done"] .tick{background:var(--lz-accent-soft);color:var(--lz-accent-text)}
.lz-agents-stage[data-state="done"]{color:var(--lz-label)}
.lz-agents-stage[data-state="run"] .tick{background:var(--lz-accent);color:var(--lz-bg-cell)}
.lz-agents-stage[data-state="run"]{color:var(--lz-accent-text);font-weight:600}
.lz-agents-logs{background:var(--lz-bg-sunken);border-radius:11px;padding:11px 14px;margin-top:10px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;line-height:1.9;color:var(--lz-label-2);max-height:150px;overflow:auto}
.lz-agents-logs .ln{white-space:pre-wrap}
.lz-agents-logs .at{color:var(--lz-label-3);margin-right:8px}
.lz-agents-ops{display:flex;gap:7px;margin-top:12px;flex-wrap:wrap}
.lz-agents-ops .lz-btn{min-height:30px;padding:0 12px;font-size:12px}
.lz-agents-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:var(--lz-label-3);padding:60px 20px;text-align:center}
.lz-agents-empty h3{font-size:15px;font-weight:600;color:var(--lz-label-2);margin:0}
.lz-agents-empty p{font-size:12.5px;margin:0;line-height:1.8;max-width:340px}
.lz-agents-busy{width:18px;height:18px;border:2.5px solid var(--lz-fill);border-top-color:var(--lz-accent);border-radius:50%;animation:lz-aspin 1s linear infinite}
@keyframes lz-aspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.lz-agents-busy{animation-duration:2s}}
@media (max-width: 940px){.lz-agents{grid-template-columns:minmax(0,1fr)}.lz-agents-side{display:none}}
`)

/** 角色图标。 */
const ROLE_GLYPHS = { write: '墨', research: '星', image: '采', deck: '简' }
const STATUS_LABELS = { queued: '排队', running: '执行中', done: '完成', blocked: '受阻' }

/**
 * Agent 模块工厂。
 * @param {object} React - 宿主 React。
 * @param {object} deps - { api: { get, post } }。
 */
export function createAgentsModule(React, deps) {
  const { useState, useEffect, useCallback, useRef } = React
  const h = React.createElement
  const { api } = deps

  function AgentsView({
    tasks = [], roles = [], selectedRole = 'write', goal = '', notice = '', busy = '',
    onRole, onGoal, onDispatch, onCopyPrompt, onAdvance, onRemove,
  }) {
    const runningCount = tasks.filter((t) => t.status === 'running').length
    return h('div', { className: 'lz-agents' },
      h('style', null, AGENTS_CSS),
      h('aside', { className: 'lz-agents-side', 'aria-label': 'Agent 编队' },
        h('div', { className: 'lz-agents-side-head' },
          h('b', null, '编队'), h('span', { className: 'n' }, `${runningCount} 执行中`),
        ),
        h('div', { className: 'lz-agents-roles' },
          (roles || []).map((role) => h('button', {
            key: role.id, type: 'button', className: 'lz-agents-role',
            'data-selected': String(role.id === selectedRole),
            'data-has-running': String(tasks.some((t) => t.role === role.id && t.status === 'running')),
            'aria-pressed': String(role.id === selectedRole),
            onClick: () => onRole?.(role.id),
          },
            h('span', { className: 'led', 'aria-hidden': true }),
            h('span', { className: 'av' }, ROLE_GLYPHS[role.id] ?? '墨'),
            h('span', null,
              h('span', { className: 'tx', style: { display: 'block' } }, role.label),
              h('span', { className: 'ds', style: { display: 'block' } }, role.desc),
            ),
          )),
        ),
        h('div', { className: 'lz-agents-dispatch' },
          h('textarea', {
            'aria-label': '任务目标', placeholder: '要 Agent 做什么？例如「把《量化综述》第 4 节补一节激活量化对比」',
            value: goal, onChange: (event) => onGoal?.(event.target.value),
          }),
          h('button', {
            className: 'lz-btn lz-btn--prominent', type: 'button', style: { width: '100%' },
            disabled: Boolean(busy) || !goal.trim(), onClick: onDispatch,
          }, busy ? busy : '派发任务'),
        ),
      ),
      h('div', { className: 'lz-agents-main' },
        h('div', { className: 'head' },
          h('h3', null, '任务'), h('span', { className: 'n' }, `${tasks.length} 个进行中`),
        ),
        tasks.length ? tasks.map((task) => h('div', { key: task.id, className: 'lz-agents-card' },
          h('div', { className: 'hd' },
            h('span', { className: 'tag', 'data-status': task.status }, STATUS_LABELS[task.status] ?? task.status),
            h('span', { className: 't' }, task.goal),
            h('span', { className: 'when' }, `${ROLE_GLYPHS[task.role] ?? ''} · ${task.updatedAt?.slice(11, 16) ?? ''}`),
          ),
          task.stages?.length ? h('div', { className: 'lz-agents-stages', role: 'list', 'aria-label': '任务阶段' },
            task.stages.map((stage, index) => h('span', {
              key: index, className: 'lz-agents-stage', 'data-state': stage.state, role: 'listitem',
            },
              h('span', { className: 'tick' }, stage.state === 'done' ? '✓' : stage.state === 'run' ? '▸' : '·'),
              h('span', null, stage.label),
            )),
          ) : null,
          task.logs?.length ? h('div', { className: 'lz-agents-logs', 'aria-label': '任务日志' },
            task.logs.slice(-8).map((line, index) => h('div', { key: index, className: 'ln' },
              h('span', { className: 'at' }, line.at?.slice(11, 19) ?? ''),
              line.text,
            )),
          ) : null,
          h('div', { className: 'lz-agents-ops' },
            h('button', { className: 'lz-btn lz-btn--tinted', type: 'button', onClick: () => onCopyPrompt?.(task) }, '复制派单提示词'),
            task.status !== 'done' ? h('button', { className: 'lz-btn lz-btn--tinted', type: 'button', onClick: () => onAdvance?.(task) }, '标记完成') : null,
            h('button', { className: 'lz-btn', type: 'button', style: { marginLeft: 'auto' }, onClick: () => onRemove?.(task) }, '移除'),
          ),
        )) : h('div', { className: 'lz-agents-empty' },
          h('h3', null, '还没有进行中的任务'),
          h('p', null, '左侧写下目标派发；提示词复制到对话里，DSH 的 Agent 就会开工，进展会回到这里。'),
        ),
        notice ? h('div', { role: 'status', style: { fontSize: '.86em', color: 'var(--lz-label-2)', padding: '6px 2px' } }, notice) : null,
      ),
    )
  }

  function AgentsModule() {
    const [tasks, setTasks] = useState([])
    const [roles, setRoles] = useState([])
    const [selectedRole, setSelectedRole] = useState('write')
    const [goal, setGoal] = useState('')
    const [busy, setBusy] = useState('')
    const [notice, setNotice] = useState('')
    const alive = useRef(true)

    const refresh = useCallback(async () => {
      try {
        const data = await api.get('/agents')
        if (alive.current) {
          setTasks(data.tasks || [])
          setRoles(data.roles || [])
        }
      } catch { /* 台账暂不可读时保持现有视图。 */ }
    }, [])

    useEffect(() => {
      alive.current = true
      refresh()
      return () => { alive.current = false }
    }, [refresh])

    const dispatch = useCallback(async () => {
      const text = goal.trim()
      if (!text) return
      setBusy('派发中…')
      setNotice('')
      try {
        const result = await api.post('/agents', { op: 'dispatch', goal: text, role: selectedRole })
        if (alive.current) {
          setNotice('任务已创建；把派单提示词粘到对话即可开工')
          setGoal('')
          await refresh()
        }
        return result
      } catch (caught) {
        if (alive.current) setNotice(`派发失败：${String(caught?.message ?? caught)}`)
        return null
      } finally {
        if (alive.current) setBusy('')
      }
    }, [goal, selectedRole, refresh])

    const copyPrompt = useCallback(async (task) => {
      try {
        const result = await api.post('/agents', { op: 'read', id: task.id })
        if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(result.prompt)
        if (alive.current) setNotice('派单提示词已复制到剪贴板')
      } catch (caught) {
        if (alive.current) setNotice(`复制失败：${String(caught?.message ?? caught)}`)
      }
    }, [])

    const advance = useCallback(async (task) => {
      try {
        await api.post('/agents', { op: 'record', id: task.id, status: 'done', log: '标记完成（作战室手动）' })
        await refresh()
      } catch (caught) {
        if (alive.current) setNotice(`更新失败：${String(caught?.message ?? caught)}`)
      }
    }, [refresh])

    const remove = useCallback(async (task) => {
      try {
        await api.post('/agents', { op: 'remove', id: task.id })
        await refresh()
      } catch (caught) {
        if (alive.current) setNotice(`移除失败：${String(caught?.message ?? caught)}`)
      }
    }, [refresh])

    return h(AgentsView, {
      tasks, roles, selectedRole, goal, notice, busy,
      onRole: setSelectedRole, onGoal: setGoal,
      onDispatch: dispatch, onCopyPrompt: copyPrompt, onAdvance: advance, onRemove: remove,
    })
  }

  return { AgentsModule, AgentsView, ROLE_GLYPHS, STATUS_LABELS }
}
