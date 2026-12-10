import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CurrentIdentity } from './identity-api';
import { apiBaseUrl } from './http-client';
import {
  examAccessLost,
  examErrorMessage,
  examPasswordChangeRequired,
  type TakenExamSummary,
} from './exam-diagnosis-api';
import { enabledExamSections, type ExamSection, type StudyRoute } from './study-navigation';
import type { TopicShortcuts } from './AttemptResult';
import ExamDiagnosisView, { type ExamAccessLost } from './ExamDiagnosisView';
import ExamImport from './ExamImport';
import ExamOverview from './ExamOverview';
import ExamQuestionList from './ExamQuestionList';
import ExamRetry from './ExamRetry';
import TakenExamList from './TakenExamList';
import './styles/exams.css';

/** Títulos das abas (D10). Só as seções habilitadas em `enabledExamSections` aparecem; "Provas" é a padrão. */
const sectionTitles: Record<ExamSection, string> = {
  questoes: 'Questões de provas',
  refazer: 'Refazer erradas',
  plano: 'Plano',
};
export type ExamRoutePatch = Pick<StudyRoute, 'examSection' | 'examId'>;

function GuestInvite({ identity, onBeforeLogin }: { identity: CurrentIdentity; onBeforeLogin?: () => boolean }) {
  return (
    <section className="exam-invite" aria-labelledby="exam-invite-title">
      <h3 id="exam-invite-title">Entre para usar Minhas provas</h3>
      <p>
        Importe as provas que você já fez para ver acertos, erros e os assuntos que pedem revisão. As provas são
        privadas e ficam só na sua conta, por isso esta área exige entrar. Como visitante, você continua com aulas,
        práticas e simulados.
      </p>
      {identity.googleEnabled ? (
        <a
          className="material-link"
          href={`${apiBaseUrl}/oauth2/authorization/google`}
          onClick={(event) => {
            if (onBeforeLogin && !onBeforeLogin()) event.preventDefault();
          }}
        >
          Entrar com Google para usar Minhas provas
        </a>
      ) : (
        <p>Login Google desativado neste ambiente.</p>
      )}
      <p className="exam-meta">Administra o app? Use o “Acesso administrativo”, no painel de sessão acima.</p>
    </section>
  );
}

/**
 * Área "Minhas provas" (#/provas). Montada com `key` igual à identidade (troca de conta remonta e limpa tudo);
 * nada vai para storage. 401/403/404 limpam o conteúdo privado e pedem nova conferência da sessão; a troca de senha
 * pendente (403 `PASSWORD_CHANGE_REQUIRED`) também limpa, mas fica explicada no painel, sem reconferir a sessão: a
 * identidade não muda e a reconferência remontaria a área e repetiria a consulta.
 */
export default function ExamWorkspace({
  identity,
  section,
  examId,
  onRouteChange,
  onUnavailable,
  onBeforeLogin,
  shortcuts,
}: {
  identity: CurrentIdentity;
  section?: ExamSection;
  examId?: string;
  onRouteChange: (patch: ExamRoutePatch, replace?: boolean) => void;
  onUnavailable: (message: string) => void;
  onBeforeLogin?: () => boolean;
  shortcuts?: TopicShortcuts;
}) {
  const [listRefresh, setListRefresh] = useState(0);
  const [exams, setExams] = useState<TakenExamSummary[] | null>(null);
  const [notice, setNotice] = useState('');
  const [blocked, setBlocked] = useState('');
  const listHeading = useRef<HTMLHeadingElement>(null);
  const previousExam = useRef(examId);
  const route = useRef(onRouteChange);
  route.current = onRouteChange;
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;
  const lose = useCallback<ExamAccessLost>((error, action) => {
    if (examPasswordChangeRequired(error)) {
      route.current({ examId: undefined }, true);
      setNotice('');
      setBlocked(examErrorMessage(error, action));
      return true;
    }
    if (!examAccessLost(error)) return false;
    // A prova do endereço não é reaberta depois da nova conferência de sessão.
    route.current({ examId: undefined }, true);
    unavailable.current(examErrorMessage(error, action));
    return true;
  }, []);
  useLayoutEffect(() => {
    if (previousExam.current && !examId) listHeading.current?.focus();
    previousExam.current = examId;
  }, [examId]);

  if (!identity.connected) return <GuestInvite identity={identity} onBeforeLogin={onBeforeLogin} />;
  const tabs: (ExamSection | undefined)[] = [undefined, ...enabledExamSections];
  return (
    <section className="exam-workspace" aria-labelledby="exam-workspace-title">
      <h3 id="exam-workspace-title" className="sr-only">
        Minhas provas
      </h3>
      <nav className="exam-tabs" aria-label="Seções de Minhas provas">
        {tabs.map((tab) => (
          <button
            key={tab ?? 'provas'}
            aria-current={section === tab ? 'page' : undefined}
            onClick={() => {
              setNotice('');
              onRouteChange({ examSection: tab, examId: undefined });
            }}
          >
            {tab ? sectionTitles[tab] : 'Provas'}
          </button>
        ))}
      </nav>
      <p role="status" aria-live="polite" className="exam-meta">
        {notice}
      </p>
      {blocked && (
        <div>
          <p role="alert">{blocked} O conteúdo privado saiu da tela.</p>
          <button className="secondary" onClick={() => setBlocked('')}>
            Tentar de novo
          </button>
        </div>
      )}
      {/* Grupo 9: Questões de provas e Refazer erradas; o parâmetro `prova` vira o filtro de prova. Grupo 10: plano. */}
      {!blocked && section === 'questoes' && (
        <ExamQuestionList
          examId={examId}
          onExamChange={(id) => onRouteChange({ examSection: 'questoes', examId: id }, true)}
          onAccessLost={lose}
        />
      )}
      {!blocked && section === 'refazer' && (
        <ExamRetry
          examId={examId}
          onExamChange={(id) => onRouteChange({ examSection: 'refazer', examId: id }, true)}
          onAccessLost={lose}
        />
      )}
      {!blocked && section === undefined && (
        <>
          {examId && (
            <ExamDiagnosisView
              key={examId}
              examId={examId}
              onBack={() => onRouteChange({ examId: undefined })}
              onDeleted={(title) => {
                setNotice(`Prova “${title}” excluída definitivamente.`);
                setListRefresh((v) => v + 1);
                onRouteChange({ examId: undefined }, true);
              }}
              onAccessLost={lose}
              shortcuts={shortcuts}
            />
          )}
          {examId && (
            <nav className="exam-tabs exam-shortcuts" aria-label="Atalhos desta prova">
              <button onClick={() => onRouteChange({ examSection: 'questoes', examId })}>
                Ver as questões desta prova
              </button>
              <button onClick={() => onRouteChange({ examSection: 'refazer', examId })}>
                Refazer as erradas desta prova
              </button>
            </nav>
          )}
          {/* Lista e importação seguem montadas durante o diagnóstico: um envio em andamento não é interrompido. */}
          <div hidden={!!examId}>
            <ExamOverview refresh={listRefresh} exams={exams} onAccessLost={lose} shortcuts={shortcuts} />
            <TakenExamList
              refresh={listRefresh}
              headingRef={listHeading}
              onOpen={(id) => {
                setNotice('');
                onRouteChange({ examId: id });
              }}
              onAccessLost={lose}
              onLoaded={setExams}
            />
            <ExamImport
              onImported={() => setListRefresh((v) => v + 1)}
              onOpen={(id) => {
                setNotice('');
                onRouteChange({ examId: id });
              }}
              onAccessLost={lose}
            />
          </div>
        </>
      )}
    </section>
  );
}
