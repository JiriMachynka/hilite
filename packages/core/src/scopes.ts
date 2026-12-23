export interface Scope {
  /** Scope string ids from the root down to this node. Shared, never mutate. */
  readonly ids: number[]
  readonly parent: Scope | null
  kids: Map<number, Scope>
  /** Children whose name came from matched text, held weakly so unique names can be collected. */
  weak?: Map<number, WeakRef<Scope>>
  /** Where each static name, which may list several scopes, leads from here. */
  pushed?: Map<string, Scope>
}

const table: string[] = []
const idOf = new Map<string, number>()
// Live nodes per id. Names a grammar uses as written are Infinity and never freed.
const uses: number[] = []
const free: number[] = []
// Tokens and frames keep only `ids`; this keeps the node, its ancestors and their ids alive exactly as long.
const owners = new WeakMap<number[], Scope>()
const release = new FinalizationRegistry<number>((id) => {
  if (--uses[id]! > 0) return
  idOf.delete(table[id]!)
  free.push(id)
})

/** A name stays valid while a token or state that carries its id is alive; ids of collected text-derived names are reused. */
export const scopeName = (id: number) => table[id]!

const intern = (name: string) => {
  let id = idOf.get(name)
  if (id === undefined) {
    id = free.pop() ?? table.length
    table[id] = name
    idOf.set(name, id)
    uses[id] = 0
  }
  return id
}

export const emptyScope: Scope = { ids: [], parent: null, kids: new Map() }

const node = (parent: Scope, id: number) => {
  const scope: Scope = { ids: [...parent.ids, id], parent, kids: new Map() }
  owners.set(scope.ids, scope)
  return scope
}

// Nodes for names a grammar writes out are kept for reuse, and each lists all of its ancestors. Real code needs a few
// thousand short ones, but every new way of nesting brackets adds more. So past this many ids the tree starts over;
// what tokens still hold stays valid.
const KEPT_IDS = 1_000_000
let kept = 0

const child = (parent: Scope, id: number) => {
  let kid = parent.kids.get(id)
  if (!kid) {
    parent.kids.set(id, (kid = node(parent, id)))
    kept += kid.ids.length
    if (kept > KEPT_IDS) {
      kept = 0
      emptyScope.kids = new Map()
      emptyScope.pushed = undefined
    }
  }
  return kid
}

const dynamicChild = (parent: Scope, id: number) => {
  if (uses[id] === Infinity) return child(parent, id)
  let kid = parent.weak?.get(id)?.deref()
  if (!kid) {
    ;(parent.weak ??= new Map()).set(id, new WeakRef((kid = node(parent, id))))
    uses[id]!++
    release.register(kid, id)
  }
  return kid
}

/** Push a possibly space separated list of scope names; `dynamic` marks names interpolated from matched text. */
export const pushScope = (parent: Scope, name: string | null, dynamic = false) => {
  if (!name) return parent
  const known = dynamic ? undefined : parent.pushed?.get(name)
  if (known) return known
  let scope = parent
  for (const part of name.split(' ')) {
    const id = intern(part)
    if (dynamic) scope = dynamicChild(scope, id)
    else {
      uses[id] = Infinity
      scope = child(scope, id)
    }
  }
  if (!dynamic) (parent.pushed ??= new Map()).set(name, scope)
  return scope
}
