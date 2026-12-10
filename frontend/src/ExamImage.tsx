import { useEffect, useRef, useState } from 'react';
import { examErrorMessage, readExamImage, type ExamImageRef, type ExamTextBlock } from './exam-diagnosis-api';
import type { ExamAccessLost } from './ExamDiagnosisView';
import './styles/exam-questions.css';

type State = { phase: 'loading' } | { phase: 'ready'; url: string; alt: string } | { phase: 'error'; message: string };

/**
 * Imagem privada da questão (D9): chega em JSON com Base64, vira um Blob local e a Blob URL é revogada ao desmontar
 * ou trocar de imagem. A descrição da prova é o texto alternativo; enquanto carrega ou se falhar, ela fica visível.
 */
export function ExamImage({
  questionId,
  image,
  onAccessLost,
}: {
  questionId: string;
  image: ExamImageRef;
  onAccessLost: ExamAccessLost;
}) {
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [retry, setRetry] = useState(0);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setState({ phase: 'loading' });
    readExamImage(questionId, image.sha256, controller.signal)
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
  }, [questionId, image.sha256, retry]);

  if (state.phase === 'ready') return <img className="exam-image" src={state.url} alt={state.alt} />;
  return (
    <div className="exam-image-placeholder">
      {state.phase === 'loading' ? (
        <p>Carregando a imagem. Descrição: {image.description}</p>
      ) : (
        <>
          <p>
            {state.message} Descrição da imagem: {image.description}
          </p>
          <button className="secondary" onClick={() => setRetry((v) => v + 1)}>
            Carregar a imagem de novo
          </button>
        </>
      )}
    </div>
  );
}

/** Texto da prova (quebras de linha preservadas) seguido das imagens do bloco. */
export function ExamText({
  questionId,
  block,
  onAccessLost,
}: {
  questionId: string;
  block: ExamTextBlock;
  onAccessLost: ExamAccessLost;
}) {
  return (
    <>
      {block.text.trim() && <p className="exam-text">{block.text}</p>}
      {block.images.map((image) => (
        <ExamImage key={image.sha256} questionId={questionId} image={image} onAccessLost={onAccessLost} />
      ))}
    </>
  );
}
