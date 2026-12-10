import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { examErrorMessage, examErrorRetryable, importTakenExam, type TakenExamImported } from './exam-diagnosis-api';
import { formatMiB, packageSizeProblem, readPackageFile, type PackagePreview } from './exam-package';
import { AnswerKeyBadge, type ExamAccessLost } from './ExamDiagnosisView';

/** Zip público da skill (D11), versionado em frontend/public/downloads. */
export const skillDownloadUrl = `${import.meta.env.BASE_URL}downloads/taken-exam-extraction.zip`;

interface Selected {
  name: string;
  size: number;
  text: string;
  preview: PackagePreview;
}
type Phase =
  | { kind: 'idle' }
  | { kind: 'reading'; name: string }
  | { kind: 'preview'; selected: Selected }
  | { kind: 'sending'; selected: Selected }
  | { kind: 'done'; result: TakenExamImported }
  | { kind: 'failed'; message: string; retry?: Selected };

export default function ExamImport({
  onImported,
  onOpen,
  onAccessLost,
}: {
  onImported: (result: TakenExamImported) => void;
  onOpen: (id: string) => void;
  onAccessLost: ExamAccessLost;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [inputVersion, setInputVersion] = useState(0);
  const reading = useRef<(() => void) | null>(null);
  const sending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  useEffect(
    () => () => {
      reading.current?.();
      sending.current?.abort();
    },
    [],
  );
  useLayoutEffect(() => {
    if (phase.kind === 'preview' || phase.kind === 'done') heading.current?.focus();
  }, [phase.kind]);

  function reset() {
    reading.current?.();
    reading.current = null;
    setPhase({ kind: 'idle' });
    setInputVersion((v) => v + 1);
  }
  function choose(file: File | undefined) {
    reading.current?.();
    reading.current = null;
    if (!file) return setPhase({ kind: 'idle' });
    const problem = packageSizeProblem(file.size);
    if (problem) return setPhase({ kind: 'failed', message: problem });
    const job = readPackageFile(file);
    reading.current = job.abort;
    setPhase({ kind: 'reading', name: file.name });
    job.result.then(
      (result) => {
        if (reading.current !== job.abort) return;
        reading.current = null;
        setPhase(
          result.ok
            ? {
                kind: 'preview',
                selected: { name: file.name, size: file.size, text: result.text, preview: result.preview },
              }
            : { kind: 'failed', message: result.message },
        );
      },
      () => undefined,
    );
  }
  async function send(selected: Selected) {
    const controller = new AbortController();
    sending.current = controller;
    setPhase({ kind: 'sending', selected });
    try {
      const result = await importTakenExam(selected.text, controller.signal);
      if (controller.signal.aborted) return;
      setPhase({ kind: 'done', result });
      onImported(result);
    } catch (error) {
      if (controller.signal.aborted || lost.current(error, 'import')) return;
      setPhase({
        kind: 'failed',
        message: examErrorMessage(error, 'import'),
        retry: examErrorRetryable(error) ? selected : undefined,
      });
    } finally {
      if (sending.current === controller) sending.current = null;
    }
  }

  const busy = phase.kind === 'reading' || phase.kind === 'sending';
  const shown = phase.kind === 'preview' || phase.kind === 'sending' ? phase.selected : null;
  return (
    <section className="exam-import" aria-labelledby="exam-import-title">
      <h3 id="exam-import-title">Importar prova</h3>
      <p>
        Traga uma prova que você já fez para ver acertos, erros e os assuntos que pedem revisão. A extração acontece
        fora do app, com a skill de extração; aqui você só importa o pacote pronto.
      </p>
      <details className="exam-howto">
        <summary>Como gerar o pacote</summary>
        <ol>
          <li>
            Baixe a skill e instale no seu assistente (Claude Code, Claude.ai, OpenCode, Codex ou como instruções de um
            GPT personalizado). O README dentro do zip explica cada caso.
          </li>
          <li>
            Fora do app, entregue ao assistente o PDF ou as fotos da prova, as suas marcações e o gabarito, se tiver. A
            skill gera o pacote <code>taken-exam-package/v1</code> e o confere com o script <code>validate</code>.
          </li>
          <li>Revise a checklist da skill e escolha o arquivo abaixo. O app mostra um resumo antes de enviar.</li>
        </ol>
        <p>
          Privacidade: fotos, provas e pacotes com dados reais ficam guardados com você, em pasta privada. Nunca os
          publique em repositórios públicos. Aqui, a prova importada fica visível só para a sua conta.
        </p>
      </details>
      <p>
        <a className="material-link" href={skillDownloadUrl} download>
          Baixar a skill de extração (.zip)
        </a>
      </p>
      <label htmlFor="exam-package-file">Pacote da prova (.json, até 12 MiB)</label>
      <input
        key={inputVersion}
        id="exam-package-file"
        type="file"
        accept="application/json,.json"
        disabled={busy}
        onChange={(event) => choose(event.currentTarget.files?.[0])}
      />
      <p role="status" aria-live="polite" className="exam-meta">
        {phase.kind === 'reading'
          ? `Lendo ${phase.name}…`
          : phase.kind === 'sending'
            ? 'Enviando a prova… Não feche a página.'
            : phase.kind === 'done'
              ? phase.result.replayed
                ? 'Este pacote já estava importado; nada foi gravado de novo.'
                : 'Prova importada.'
              : ''}
      </p>
      {phase.kind === 'failed' && (
        <div className="exam-import-failure">
          <p role="alert">{phase.message}</p>
          <div className="actions">
            {phase.retry && <button onClick={() => void send(phase.retry!)}>Tentar de novo com o mesmo arquivo</button>}
            <button className="secondary" onClick={reset}>
              Escolher outro arquivo
            </button>
          </div>
        </div>
      )}
      {shown && (
        <div className="exam-preview">
          <h4 ref={heading} tabIndex={-1}>
            Confira antes de importar
          </h4>
          <dl>
            <dt>Prova</dt>
            <dd>{shown.preview.title}</dd>
            <dt>Concurso</dt>
            <dd>{shown.preview.contest}</dd>
            <dt>Banca</dt>
            <dd>{shown.preview.board}</dd>
            <dt>Ano</dt>
            <dd>{shown.preview.year}</dd>
            <dt>Cargo</dt>
            <dd>{shown.preview.role}</dd>
            <dt>Questões</dt>
            <dd>{shown.preview.questions}</dd>
            <dt>Fotos das páginas</dt>
            <dd>{shown.preview.photos === 0 ? 'nenhuma (as questões ficam sem fonte)' : shown.preview.photos}</dd>
            <dt>Arquivo</dt>
            <dd>
              {shown.name} ({formatMiB(shown.size)} MiB)
            </dd>
          </dl>
          <AnswerKeyBadge source={shown.preview.answerKeySource} />
          {shown.preview.answerKeyNote && (
            <p className="exam-meta">Observação do gabarito: {shown.preview.answerKeyNote}</p>
          )}
          <p className="exam-meta">
            O servidor confere o pacote inteiro antes de gravar. Reenviar o mesmo arquivo não duplica a prova.
          </p>
          <div className="actions">
            <button disabled={busy} onClick={() => void send(shown)}>
              {phase.kind === 'sending' ? 'Importando…' : 'Confirmar importação'}
            </button>
            <button className="secondary" disabled={busy} onClick={reset}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {phase.kind === 'done' && (
        <div className="exam-result">
          <h4 ref={heading} tabIndex={-1}>
            {phase.result.replayed ? 'Esta prova já estava importada' : 'Prova importada'}
          </h4>
          <p>
            {phase.result.exam.title}: {phase.result.exam.questionCount} questões.{' '}
            {phase.result.replayed
              ? 'O mesmo pacote já tinha sido importado nesta conta; nada foi gravado de novo.'
              : 'O diagnóstico já está disponível.'}
          </p>
          <div className="actions">
            <button
              onClick={() => {
                const id = phase.result.exam.id;
                reset();
                onOpen(id);
              }}
            >
              Ver diagnóstico
            </button>
            <button className="secondary" onClick={reset}>
              Importar outro arquivo
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
