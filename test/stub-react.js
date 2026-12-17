// 测试共享：桩 React 的类组件实例化。
// React.Component 子类在 new 时 super(props) 已设 this.props；桩只需 new + 兜底 render。
export function instantiateClass(type, props) {
  const instance = new type(props)
  if (!instance.props) instance.props = props
  if (instance.state === undefined) instance.state = {}
  return instance
}

export function isClassComponent(type) {
  return typeof type === 'function'
    && (type.prototype instanceof Object)
    && typeof type.prototype.render === 'function'
}
