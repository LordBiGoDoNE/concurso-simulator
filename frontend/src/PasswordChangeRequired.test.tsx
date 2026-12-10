import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { emptyQuestionResponse, response } from '../test/question-fixtures';
import { overview } from '../test/subject-review-fixtures';

// Regressão (2026-12-10): ADM com senha temporária recebe 403 PASSWORD_CHANGE_REQUIRED nas rotas privadas, mas a
// sessão continua válida em /me. Tratar a recusa como sessão perdida reconferia a sessão, remontava Simulados e
// Práticas e repetia a recusa: ~1.000 requisições em 6 s e o formulário "Trocar senha" sem chance de enviar.
const admin = '12345678-1234-1234-1234-123456789abc';
const privateRoutes = ['/me/attempts', '/me/lesson-practices', '/me/subject-review', '/lesson-practices', '/attempts'];
const isPrivate = (url: string) => privateRoutes.some((route) => new URL(url).pathname.startsWith(`/api/v1${route}`));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function api() {
  let mustChange = true;
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.includes('/question-bank/')) return emptyQuestionResponse(url);
    if (url.endsWith('/status')) return response({ status: 'UP' });
    if (url.endsWith('/auth/config')) return response({ googleEnabled: false });
    if (url.endsWith('/api/v1/me')) return response({ id: admin });
    if (url.endsWith('/csrf')) return response({ token: 'fresh', headerName: 'X-CSRF-TOKEN' });
    if (url.endsWith('/admin/account'))
      return response({
        username: 'admin',
        mustChangePassword: mustChange,
        googleEnabled: false,
        googleLinked: false,
        questionImportAvailable: false,
      });
    if (url.endsWith('/admin/account/password') && options?.method === 'POST') {
      mustChange = false;
      return response(null, 204);
    }
    if (isPrivate(url)) {
      if (mustChange) return response({ error: 'PASSWORD_CHANGE_REQUIRED' }, 403);
      if (url.includes('/me/attempts') || url.includes('/me/lesson-practices'))
        return response({ page: 0, size: 20, items: [] });
      if (url.includes('/me/subject-review')) return response(overview(true, new URL(url).searchParams.get('roleId')!));
      if (url.includes('/lesson-practices/availability'))
        return response({ topicId: new URL(url).searchParams.get('topicId'), available: 5, maximum: 5 });
    }
    throw new Error(`unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const calls = (match: (url: string) => boolean) => fetchMock.mock.calls.filter(([url]) => match(url)).length;
  return {
    privateCalls: () => calls(isPrivate),
    sessionChecks: () => calls((url) => url.endsWith('/api/v1/me')),
  };
}
const notice = /Simulados e Práticas ficam bloqueados até a troca da senha temporária/;
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
}

it('ADM com senha temporária não entra em laço de sessão em Simulados e Práticas e mostra aviso estável', async () => {
  const fixture = api();
  const rechecks = vi.fn();
  window.addEventListener('identity-recheck', rechecks);
  try {
    render(<App />);
    await screen.findByText('Você está conectado.');
    fireEvent.click(screen.getByRole('button', { name: 'Simulados' }));
    expect(await screen.findByText(notice)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Práticas' }));
    await settle();

    expect(screen.getByText(notice)).toBeInTheDocument();
    expect(screen.queryByText(/Tentativa ou sessão indisponível/)).not.toBeInTheDocument();
    expect(screen.getByText('Conta conectada')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Histórico de simulados' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Suas práticas' })).not.toBeInTheDocument();
    expect(rechecks).not.toHaveBeenCalled();
    expect(fixture.sessionChecks()).toBe(1);
    // Só a primeira montagem pede: histórico, revisão por assunto e histórico de práticas não remontam.
    const blocked = fixture.privateCalls();
    expect(blocked).toBeGreaterThan(0);
    expect(blocked).toBeLessThanOrEqual(5);
    await settle();
    expect(fixture.privateCalls()).toBe(blocked);

    // "Tentar de novo" faz uma única nova rodada, sem reconferir a sessão.
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(notice)).toBeInTheDocument();
    await settle();
    expect(fixture.privateCalls()).toBeLessThanOrEqual(blocked * 2);
    expect(rechecks).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener('identity-recheck', rechecks);
  }
});

it('depois da troca da senha temporária, Simulados e Práticas carregam normalmente', async () => {
  const fixture = api();
  render(<App />);
  await screen.findByText('Você está conectado.');
  fireEvent.click(screen.getByRole('button', { name: 'Simulados' }));
  expect(await screen.findByText(notice)).toBeInTheDocument();

  fireEvent.click(screen.getByText('Acesso administrativo'));
  fireEvent.change(await screen.findByLabelText('Senha atual'), { target: { value: 'temporaria-123456' } });
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'nova-senha-segura-123' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Trocar senha' }).closest('form')!);

  expect(await screen.findByRole('heading', { name: 'Histórico de simulados' })).toBeInTheDocument();
  expect(screen.queryByText(notice)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Práticas' }));
  expect(await screen.findByRole('heading', { name: 'Suas práticas' })).toBeInTheDocument();
  await waitFor(() => expect(fixture.sessionChecks()).toBe(2));
});
