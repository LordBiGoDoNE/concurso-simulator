import { useEffect, useRef, useState } from 'react';
import { examErrorMessage, readExamImage, type ExamQuestionView, type ExamSourcePhoto } from './exam-diagnosis-api';
import type { ExamAccessLost } from './ExamDiagnosisView';
import './styles/exam-questions.css';

type State = { phase: 'loading' } | { phase: 'ready'; url: string; alt: string } | { phase: 'error'; message: string };

/** Aviso da questão sem nenhuma foto da página de origem: a transcrição não tem fonte para conferir. */
export const noSourceWarning = 'Sem foto da página de origem: confira a transcrição com a prova.';

/**
 * Foto original de uma página da prova (D3, D9): chega em JSON com Base64, vira um Blob local e a Blob URL é revogada
 * ao desmontar ou trocar de foto. Rótulo "Página N"; a descrição é o texto alternativo e fica visível enquanto carrega
 * ou se falhar. "Ampliar" mostra a foto no tamanho original, com rolagem, para ler o texto e as marcações.
 */
export function ExamPagePhoto({
  questionId,
  photo,
  onAccessLost,
}: {
  questionId: string;
  photo: ExamSourcePhoto;
  onAccessLost: ExamAccessLost;
}) {
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setState({ phase: 'loading' });
    readExamImage(questionId, photo.sha256, controller.signal)
      .then((content) => {
        if (controller.signal.aborted) return;
        const binary = atob(content.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        url = URL.createObjectURL(new Blob([bytes], { type: content.mediaType }));
        setState({ phase: 'ready', url, alt: content.description });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || lost.current(error, 'image')) return;
        setState({ phase: 'error', message: examErrorMessage(error, 'image') });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [questionId, photo.sha256, retry]);

  const label = `Página ${photo.page}`;
  return (
    <figure className={`exam-page-photo${expanded ? ' exam-page-photo-expanded' : ''}`}>
      <figcaption>
        <strong>{label}</strong>
        {state.phase === 'ready' && (
          <button
            className="secondary exam-page-photo-zoom"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? `Reduzir a foto da página ${photo.page}` : `Ampliar a foto da página ${photo.page}`}
          </button>
        )}
      </figcaption>
      {state.phase === 'ready' ? (
        <div className="exam-page-photo-frame">
          <img className="exam-image" src={state.url} alt={state.alt} />
        </div>
      ) : (
        <div className="exam-image-placeholder">
          {state.phase === 'loading' ? (
            <p>Carregando a foto. {photo.description}.</p>
          ) : (
            <>
              <p>
                {state.message} {photo.description}.
              </p>
              <button className="secondary" onClick={() => setRetry((v) => v + 1)}>
                Carregar a foto de novo
              </button>
            </>
          )}
        </div>
      )}
    </figure>
  );
}

/**
 * Fonte da verdade da questão: as fotos das páginas de origem enviadas com a prova. Sem nenhuma foto, mostra o aviso
 * de "sem fonte"; páginas de origem sem foto são listadas.
 */
export function ExamSourcePhotos({
  question,
  onAccessLost,
}: {
  question: Pick<ExamQuestionView, 'id' | 'number' | 'sourcePages' | 'photos'>;
  onAccessLost: ExamAccessLost;
}) {
  const { photos, sourcePages } = question;
  const missing = sourcePages.filter((page) => !photos.some((photo) => photo.page === page));
  return (
    <section className="exam-source" aria-label={`Fonte da questão ${question.number}: foto da prova`}>
      {photos.length === 0 ? (
        <p className="exam-source-missing" role="note">
          {noSourceWarning}
        </p>
      ) : (
        <>
          <p className="exam-meta">Fonte: foto da prova enviada, com as suas marcações.</p>
          {photos.map((photo) => (
            <ExamPagePhoto key={photo.sha256} questionId={question.id} photo={photo} onAccessLost={onAccessLost} />
          ))}
          {missing.length > 0 && (
            <p className="exam-meta">
              Sem foto {missing.length === 1 ? 'da página' : 'das páginas'} {missing.join(', ')}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Texto transcrito da prova, com as quebras de linha preservadas. */
export function ExamText({ text }: { text: string }) {
  return <p className="exam-text">{text}</p>;
}
