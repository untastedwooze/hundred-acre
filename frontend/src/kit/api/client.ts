import type { paths } from './schema'

/** A non-2xx API response. `status` lets callers tell "not found" from "broken". */
export class ApiError extends Error {
  status: number
  constructor(status: number) {
    super(`API responded ${status}`)
    this.status = status
  }
}

type Method = 'get' | 'post'
type PathsWith<M extends Method> = { [P in keyof paths]: paths[P] extends Record<M, unknown> ? P : never }[keyof paths]
type Operation<P extends keyof paths, M extends Method> = paths[P] extends Record<M, infer O> ? O : never
type Json<O> = O extends { responses: { 200: { content: { 'application/json': infer B } } } } ? B : never
type Params<O> = O extends { parameters: { path?: infer Pa; query?: infer Q } }
  ? ([Pa] extends [never | undefined] ? unknown : { path: Pa }) & ([Q] extends [never | undefined] ? unknown : { query?: Q })
  : unknown
type Body<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? { body: B } : unknown

type Options<O> = Params<O> & Body<O>
type Args<O> = {} extends Options<O> ? [options?: Options<O>] : [options: Options<O>]

type Loose = { path?: Record<string, string | number>; query?: Record<string, unknown>; body?: unknown }

function url(path: string, { path: pathParams = {}, query = {} }: Loose): string {
  const filled = path.replace(/\{(\w+)\}/g, (_, name) => encodeURIComponent(String(pathParams[name])))
  const search = new URLSearchParams(
    Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== false)
      .map(([k, v]) => [k, String(v)]),
  ).toString()
  return search ? `${filled}?${search}` : filled
}

async function request(method: Method, path: string, options: Loose) {
  const target = url(path, options)
  const response =
    method === 'get'
      ? await fetch(target)
      : await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(options.body),
        })
  if (!response.ok) throw new ApiError(response.status)
  return response.json()
}

/** Typed GET against a path of the generated OpenAPI schema. The response type comes from the schema,
 *  so a backend response change fails the frontend typecheck. */
export function apiGet<P extends PathsWith<'get'>>(
  path: P,
  ...args: Args<Operation<P, 'get'>>
): Promise<Json<Operation<P, 'get'>>> {
  return request('get', path, (args[0] ?? {}) as Loose)
}

export function apiPost<P extends PathsWith<'post'>>(
  path: P,
  ...args: Args<Operation<P, 'post'>>
): Promise<Json<Operation<P, 'post'>>> {
  return request('post', path, (args[0] ?? {}) as Loose)
}
