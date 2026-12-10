// Troca de senha pendente do ADM (403 `PASSWORD_CHANGE_REQUIRED` do `ActiveAccountFilter`). A sessão continua
// válida em `/api/v1/me`: reconferi-la não muda nada e, se o conteúdo privado for remontado, a recusa se repete.
// Por isso a recusa é distinguida da sessão perdida, sem esperar indefinidamente por um corpo ausente ou lento.

export const passwordChangeRequiredCode = 'PASSWORD_CHANGE_REQUIRED';
const codePattern = /^[A-Z][A-Z0-9_]*$/;
/** Tempo máximo para ler o corpo de um 403: a recusa já veio no status e não pode reter o conteúdo privado. */
export const rejectionBodyTimeout = 1000;

/** Código `error` do corpo de uma recusa; corpo ausente, inválido ou lento resulta em `undefined`. */
export async function rejectionCode(response: { json: () => Promise<unknown> }): Promise<string | undefined> {
  let timer: number | undefined;
  try {
    const body = await Promise.race([
      response.json(),
      new Promise<undefined>((resolve) => {
        timer = window.setTimeout(resolve, rejectionBodyTimeout);
      }),
    ]);
    const code = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
    return typeof code === 'string' && codePattern.test(code) ? code : undefined;
  } catch {
    return undefined;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Erro de API (com `status` e `code`) que só pede a troca da senha temporária, sem perda de sessão. */
export function passwordChangeRequired(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { status, code } = error as Error & { status?: unknown; code?: unknown };
  return status === 403 && code === passwordChangeRequiredCode;
}
