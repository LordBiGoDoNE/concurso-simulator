import { useEffect, useRef, useState } from 'react';
import {
  examErrorMessage,
  listTakenExams,
  readExamDiagnosisOverview,
  type ExamDiagnosisOverview,
  type TakenExamSummary,
} from './exam-diagnosis-api';
import type { ExamAccessLost } from './ExamDiagnosisView';

export interface ExamCatalog {
  exams: TakenExamSummary[];
  overview: ExamDiagnosisOverview;
}
export interface ExamCatalogState {
  /** Último catálogo confirmado; continua na tela enquanto uma atualização carrega. */
  value: ExamCatalog | null;
  loading: boolean;
  error: string;
  reload: () => void;
}

/**
 * Provas da conta e diagnóstico consolidado, usados nas opções dos filtros e no progresso do caderno. `refresh`
 * pede nova leitura (por exemplo, depois de uma resposta em Refazer erradas). Nada vai para storage.
 */
export function useExamCatalog(onAccessLost: ExamAccessLost, refresh = 0): ExamCatalogState {
  const [value, setValue] = useState<ExamCatalog | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const lost = useRef(onAccessLost);
  lost.current = onAccessLost;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([listTakenExams(controller.signal), readExamDiagnosisOverview(controller.signal)])
      .then(([exams, overview]) => {
        if (controller.signal.aborted) return;
        setValue({ exams, overview });
        setError('');
        setLoading(false);
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted || lost.current(failure, 'overview')) return;
        controller.abort();
        setError(examErrorMessage(failure, 'overview'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [refresh, retry]);
  return { value, loading, error, reload: () => setRetry((v) => v + 1) };
}
