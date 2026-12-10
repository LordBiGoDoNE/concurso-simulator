import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ExamImport, { skillDownloadUrl } from './ExamImport';
import { maxPackageBytes } from './exam-package';
import { examSummary, jsonResponse, packageText } from '../test/exam-fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});
const csrf = () => jsonResponse({ token: 'csrf-test', headerName: 'X-CSRF-TOKEN' });
function setup(...responses: (Response | Error)[]) {
  const fetchMock = vi.fn();
  responses.forEach((r) =>
    r instanceof Error ? fetchMock.mockRejectedValueOnce(r) : fetchMock.mockResolvedValueOnce(r),
  );
  vi.stubGlobal('fetch', fetchMock);
  const props = { onImported: vi.fn(), onOpen: vi.fn(), onAccessLost: vi.fn(() => false) };
  render(<ExamImport {...props} />);
  return { fetchMock, ...props };
}
const choose = (content: BlobPart, name = 'pacote.json') =>
  fireEvent.change(screen.getByLabelText('Pacote da prova (.json, até 12 MiB)'), {
    target: { files: [new File([content], name, { type: 'application/json' })] },
  });
const posts = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/v1/me/taken-exams'));

describe('importação de prova', () => {
  it('oferece a skill para baixar e explica o uso fora do app, sem dados reais', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Baixar a skill de extração (.zip)' })).toHaveAttribute(
      'href',
      skillDownloadUrl,
    );
    expect(skillDownloadUrl).toMatch(/downloads\/taken-exam-extraction\.zip$/);
    expect(screen.getByText(/Nunca os publique em repositórios públicos/)).toBeInTheDocument();
    expect(screen.getByText(/Fora do app, entregue ao assistente/)).toBeInTheDocument();
  });

  it('recusa acima de 12 MiB antes de ler ou enviar', async () => {
    const { fetchMock } = setup();
    const reader = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer');
    const big = new File(['x'], 'grande.json');
    Object.defineProperty(big, 'size', { value: maxPackageBytes + 1 });
    fireEvent.change(screen.getByLabelText('Pacote da prova (.json, até 12 MiB)'), { target: { files: [big] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('limite é 12 MiB');
    expect(reader).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    reader.mockRestore();
  });

  it('recusa arquivo que não é pacote, sem enviar', async () => {
    const { fetchMock } = setup();
    choose('{"format":"outro"}');
    expect(await screen.findByRole('alert')).toHaveTextContent('taken-exam-package/v1');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Escolher outro arquivo' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mostra o resumo, envia só depois de confirmar e oferece o diagnóstico', async () => {
    const text = packageText();
    const { fetchMock, onImported, onOpen } = setup(
      csrf(),
      jsonResponse({ exam: examSummary(), replayed: false }, 201),
    );
    choose(text);
    const heading = await screen.findByRole('heading', { name: 'Confira antes de importar' });
    expect(heading).toHaveFocus();
    for (const [term, value] of [
      ['Prova', 'Prova objetiva sintética de exemplo'],
      ['Concurso', 'Concurso Exemplo 01/2026'],
      ['Banca', 'Banca Fictícia'],
      ['Ano', '2026'],
      ['Cargo', 'Auxiliar Administrativo'],
      ['Questões', '5'],
      ['Fotos das páginas', 'nenhuma (as questões ficam sem fonte)'],
    ])
      expect(screen.getByText(term, { selector: 'dt' }).nextElementSibling).toHaveTextContent(value);
    expect(screen.getByText('Gabarito não oficial: confira com o gabarito da banca')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByRole('heading', { name: 'Prova importada' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Prova importada.');
    expect((posts(fetchMock)[0][1] as RequestInit).body).toBe(text);
    expect(onImported).toHaveBeenCalledWith({ exam: examSummary(), replayed: false });
    fireEvent.click(screen.getByRole('button', { name: 'Ver diagnóstico' }));
    expect(onOpen).toHaveBeenCalledWith(examSummary().id);
  });

  it('cancelar não envia nada', async () => {
    const { fetchMock } = setup();
    choose(packageText());
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('heading', { name: 'Confira antes de importar' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('replay informa que nada foi gravado de novo', async () => {
    setup(csrf(), jsonResponse({ exam: examSummary(), replayed: true }, 200));
    choose(packageText());
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByRole('heading', { name: 'Esta prova já estava importada' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('nada foi gravado de novo');
  });

  it('conflito de catálogo mostra as chaves e não oferece reenvio', async () => {
    setup(csrf(), jsonResponse({ error: 'CATALOG_CONFLICT', conflicts: ['subject:crase'] }, 409));
    choose(packageText());
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('assunto “crase”');
    expect(screen.queryByRole('button', { name: 'Tentar de novo com o mesmo arquivo' })).not.toBeInTheDocument();
  });

  it('429 e falha de rede permitem reenviar o mesmo arquivo', async () => {
    const text = packageText();
    const { fetchMock } = setup(
      csrf(),
      jsonResponse({ error: 'IMPORT_BUSY' }, 429, { 'Retry-After': '2' }),
      new TypeError('offline'),
      csrf(),
      jsonResponse({ exam: examSummary(), replayed: true }, 200),
    );
    choose(text);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('em 2 segundos');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo com o mesmo arquivo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Reenvie o mesmo arquivo');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo com o mesmo arquivo' }));
    await screen.findByRole('heading', { name: 'Esta prova já estava importada' });
    expect(posts(fetchMock).every(([, init]) => (init as RequestInit).body === text)).toBe(true);
    expect(posts(fetchMock)).toHaveLength(2);
  });

  it('401 entrega a limpeza à área, sem mensagem local', async () => {
    const { onAccessLost } = setup(csrf(), jsonResponse({ error: 'UNAUTHENTICATED' }, 401));
    onAccessLost.mockReturnValue(true);
    choose(packageText());
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar importação' }));
    await waitFor(() => expect(onAccessLost).toHaveBeenCalledWith(expect.objectContaining({ status: 401 }), 'import'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
