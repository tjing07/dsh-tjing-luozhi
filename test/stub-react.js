// 测试共享：桩 React 的组件展开器，兼容函数组件与类组件（ModuleBoundary）。
// 供各模块测试用，避免每个测试重复实现。
export function isClassComponent(type) {
  return typeof type === 'function' && type.prototype && typeof type.prototype.render === 'function'
}

/** 展开函数/类组件一层，返回元素树（不递归；配合 collect 使用）。 */
export function instantiate(type, props) {
  if (isClassComponent(type)) {
    const instance = new type(props)
    if (typeof type.getDerivedStateFromError === 'function' && !instance.state) {
      instance.state = { error: null }
    }
    return instance.render()
  }
  return type(props)
}
