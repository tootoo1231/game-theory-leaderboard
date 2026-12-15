import type { ListResponse, ManageRequest, MutationResponse, ProfileResponse } from './types'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function decodeError(response: Response): Promise<never> {
  let message = `请求失败（${response.status}）`
  try {
    const body = await response.json() as { error?: string }
    if (body.error) message = body.error
  } catch {
    // Keep the HTTP fallback message when the response is not JSON.
  }
  throw new ApiError(message, response.status)
}

export async function listEntries(signal?: AbortSignal): Promise<ListResponse> {
  const response = await fetch('/api/leaderboard', { signal, headers: { Accept: 'application/json' } })
  if (!response.ok) return decodeError(response)
  return response.json() as Promise<ListResponse>
}

export async function getPublicProfile(id: string): Promise<ProfileResponse> {
  const response = await fetch(`/api/leaderboard/player/${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } })
  if (!response.ok) return decodeError(response)
  return response.json() as Promise<ProfileResponse>
}

export async function manageEntries<T = MutationResponse>(request: ManageRequest, token: string): Promise<T> {
  const response = await fetch('/api/leaderboard/manage', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(request),
  })
  if (!response.ok) return decodeError(response)
  return response.json() as Promise<T>
}
