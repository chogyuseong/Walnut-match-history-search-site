/**
 * 서버 호출과 실패 분류(docs/P2 P2-8).
 * - offline: 요청이 나가지 않았다 → 미저장 유지.
 * - unknown: 보냈으나 응답이 없거나 해석할 수 없다 → 저장됐는지 확인 불가.
 * - api: 서버가 이유와 함께 거절했다.
 */
export class ApiFailure extends Error {
  constructor(
    public readonly kind: "offline" | "unknown" | "api",
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 15000;

/**
 * 모임 세대(백업 복원이 끝날 때마다 오름). 마지막으로 받은 스냅숏의 값을 기억했다가
 * 그 모임의 쓰기 요청에 X-Group-Generation으로 실어 보낸다. 복원 전에 열린 탭의 요청은 서버가 거절한다.
 */
const generations = new Map<string, number>();
const GROUP_PATH = /^\/api\/groups\/([^/]+)(\/|$)/;

function rememberGeneration(path: string, parsed: unknown): void {
  const match = /^\/api\/groups\/([^/]+)\/snapshot$/.exec(path);
  const generation = (parsed as { group?: { generation?: unknown } } | null)?.group?.generation;
  if (match && typeof generation === "number") generations.set(match[1]!, generation);
}

/** 로그아웃 때 부른다. 다음에 로그인한 계정이 앞 계정이 받은 세대를 실어 보내지 않게 한다. */
export function clearGenerations(): void {
  generations.clear();
}

function requestHeaders(method: string, path: string, hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasBody) headers["Content-Type"] = "application/json";
  const gid = GROUP_PATH.exec(path)?.[1];
  if (method !== "GET" && gid && generations.has(gid)) {
    headers["X-Group-Generation"] = String(generations.get(gid));
  }
  return headers;
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await send<T>(method, path, body)).data;
}

/**
 * GET과 함께 응답의 ETag를 돌려준다. 브라우저가 304를 받으면 캐시 본문을 200처럼 주므로 화면은 304를 직접 볼 수 없다.
 * 대신 ETag가 지난번과 같으면 내용이 같으니, 부르는 쪽이 이전 객체를 그대로 두어 다시 그리기를 줄인다.
 * ETag에는 serverTime이 들어가지 않는다(같은 ETag면 serverTime만 다를 수 있다. 304라면 어차피 이전 값이다).
 */
export async function getWithEtag<T>(path: string): Promise<{ data: T; etag: string | null }> {
  return send<T>("GET", path);
}

async function send<T>(method: string, path: string, body?: unknown): Promise<{ data: T; etag: string | null }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ApiFailure("offline", "인터넷에 연결돼 있지 않아요.");
  }
  // 시간 제한은 응답 머리를 받을 때까지만 건다(finally에서 푼다). AbortSignal.timeout으로 바꾸지 않는다: 그건 본문(json)을
  // 읽는 동안에도 시간을 세서, 느린 회선에서 큰 스냅숏을 받다가 끊긴다. 백업 파일 올리기는 크기가 커서 더 기다린다.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), path.includes("/restore") ? TIMEOUT_MS * 4 : TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: requestHeaders(method, path, body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      // GET은 늘 서버에 다시 확인한다(no-cache = 캐시를 쓰되 쓰기 전에 매번 검증). 서버가 ETag를 주면 브라우저가
      // If-None-Match를 붙이고 304를 받아 캐시 본문을 200처럼 돌려준다. 서버 응답에 Cache-Control이 빠져도
      // 브라우저가 추측으로 캐시해 옛 스냅숏을 검증 없이 보여 주는 일이 없게 한다.
      cache: method === "GET" ? "no-cache" : undefined,
    });
  } catch {
    throw new ApiFailure("unknown", "서버 응답을 받지 못했어요.");
  } finally {
    clearTimeout(timer);
  }
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new ApiFailure("unknown", "서버 응답을 읽지 못했어요.", response.status);
  }
  if (!response.ok) {
    // 서버 오류 본문은 { error: { code, message, details } }다(src/server/index.ts onError). 다른 모양이면 기본 문구로 둔다.
    const error =
      (parsed as { error?: { message?: unknown; code?: unknown; details?: Record<string, unknown> } } | null)?.error ?? {};
    throw new ApiFailure(
      "api",
      typeof error.message === "string" ? error.message : "요청을 처리하지 못했어요.",
      response.status,
      typeof error.code === "string" ? error.code : undefined,
      error.details,
    );
  }
  if (method === "GET") rememberGeneration(path, parsed);
  return { data: parsed as T, etag: response.headers?.get("ETag") ?? null };
}

/** 요청 ID. 확인 창을 열 때 한 번 만들고 재시도에는 같은 값을 쓴다. */
export function newRequestId(): string {
  return crypto.randomUUID();
}

/**
 * 변경 요청. 응답을 받지 못하면 같은 요청 ID로 최대 2회 다시 보낸다.
 * 서버는 같은 요청 ID를 한 번만 처리하므로 다시 보내도 중복 저장되지 않는다.
 * POST·PUT·PATCH·DELETE 모두 같은 재시도를 쓴다(DELETE도 본문 { requestId }를 JSON으로 보낸다).
 * 2026-11-08부터 서버는 운영자 쓰기 전부에서 requestId를 필수로 받는다.
 */
export async function mutate<T>(
  path: string,
  body: { requestId: string } & Record<string, unknown>,
  method: "POST" | "PUT" | "PATCH" | "DELETE" = "POST",
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await call<T>(method, path, body);
    } catch (error) {
      lastError = error;
      if (!(error instanceof ApiFailure) || error.kind !== "unknown") throw error;
    }
  }
  throw lastError;
}

/**
 * 참가자 수정(PATCH /api/groups/:gid/participants/:pid). 요청 ID와 화면이 본 버전(운영자 스냅숏의
 * participants[].version → baseVersion)을 함께 보낸다. 다른 기기에서 먼저 고쳤으면 서버가 409 VERSION_CONFLICT로
 * 거절한다(덮어쓰지 않음). 부르는 쪽은 그 오류를 보여 주고 스냅숏을 새로 읽은 뒤, 입력은 그대로 둔다.
 */
export function patchParticipant(
  snapshot: { group: { id: string }; participants: { id: string; version?: number }[] },
  participantId: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const baseVersion = snapshot.participants.find((p) => p.id === participantId)?.version;
  return mutate(
    `/api/groups/${snapshot.group.id}/participants/${participantId}`,
    { requestId: newRequestId(), ...body, ...(baseVersion === undefined ? {} : { baseVersion }) },
    "PATCH",
  );
}

/**
 * 티어 추가·제거(POST /api/groups/:gid/tiers). 화면이 본 설정 버전을 실어 보내 그 사이 설정이 바뀌었으면 409.
 * 제거하면 맨 아래 티어 사람들이 바로 위 티어로 옮겨지고, 가중치는 어느 쪽이든 기본값(N…1)으로 다시 매겨진다.
 */
export function changeTierCount(
  snapshot: { group: { id: string; settingsVersionId?: string } },
  change: "add" | "remove",
): Promise<unknown> {
  return mutate(`/api/groups/${snapshot.group.id}/tiers`, {
    requestId: newRequestId(),
    baseSettingsVersionId: snapshot.group.settingsVersionId,
    change,
  });
}

/**
 * 여러 사람의 티어를 한 요청으로(POST /api/groups/:gid/participants/skill-groups). 사람마다 화면이 본 버전을
 * baseVersion으로 실어 보내므로, 한 사람이라도 그 사이 다른 기기에서 고쳤으면 409로 아무것도 저장되지 않는다.
 */
export function saveSkillGroups(
  snapshot: { group: { id: string }; participants: { id: string; version?: number }[] },
  changes: { participantId: string; skillGroup: number | null }[],
): Promise<unknown> {
  const versionOf = new Map(snapshot.participants.map((p) => [p.id, p.version]));
  return mutate(`/api/groups/${snapshot.group.id}/participants/skill-groups`, {
    requestId: newRequestId(),
    changes: changes.map((c) => {
      const baseVersion = versionOf.get(c.participantId);
      return baseVersion === undefined ? c : { ...c, baseVersion };
    }),
  });
}
