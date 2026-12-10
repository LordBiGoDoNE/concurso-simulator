import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoginPanel from './LoginPanel';
import QuestionBrowser from './QuestionBrowser';
import AttemptWorkspace, { type AttemptWorkspaceHandle } from './AttemptWorkspace';
import ExamWorkspace, { type ExamRoutePatch } from './ExamWorkspace';
import LessonPracticeWorkspace, { type PracticeRequest } from './LessonPracticeWorkspace';
import type { TopicShortcuts } from './AttemptResult';
import StudyHome from './StudyHome';
import LessonLibrary, { LessonPagination } from './LessonLibrary';
import { lessons, lessonSupportsRole } from './study-catalog';
import type { CurrentIdentity } from './identity-api';
import type { ReinforcementMock } from './directed-practice';
import { apiStatus } from './status-api';
import { useStudyNavigation, locationForRole, type Area } from './study-navigation';
import ThemeSelect from './ThemeSelect';
import './styles/shell.css';

const areaNames: Record<Area, string> = {
  home: 'Início',
  attempts: 'Simulados',
  lessons: 'Aulas',
  practice: 'Práticas',
  questions: 'Banco de questões',
  exams: 'Minhas provas',
};

export default function App() {
  const { route, notice: navigationNotice, navigate: updateRoute } = useStudyNavigation();
  const area = route.area;
  const [runActive, setRunActive] = useState(false);
  const [lessonsOpened, setLessonsOpened] = useState(area === 'lessons');
  // Minhas provas só consulta a API depois da primeira visita à área.
  const [examsOpened, setExamsOpened] = useState(area === 'exams');
  const lesson = area === 'lessons' ? lessons.find((topic) => topic.id === route.topicId) : undefined;
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const previousArea = useRef(area);
  // "Praticar este assunto" troca de área e entrega o foco ao painel da aula; o título da área não o retoma.
  const practiceFocus = useRef(false);
  function navigate(next: Area) {
    updateRoute({ area: next });
  }
  useEffect(() => {
    if (area === 'lessons') setLessonsOpened(true);
    if (area === 'exams') setExamsOpened(true);
    if (previousArea.current !== area && !practiceFocus.current) pageHeading.current?.focus();
    practiceFocus.current = false;
    previousArea.current = area;
  }, [area]);
  // Se a rota não mudou de área (troca recusada ou já em Aulas), o sinal não pode suprimir um foco de área posterior.
  const [practiceRequest, setPracticeRequest] = useState<PracticeRequest>();
  useEffect(() => {
    practiceFocus.current = false;
  }, [practiceRequest]);
  function openLessons(discipline?: string, roleId?: string) {
    updateRoute({
      ...(roleId === undefined ? {} : locationForRole(route, roleId)),
      area: 'lessons',
      ...(discipline === undefined ? {} : { disciplineId: discipline, topicId: '', search: '' }),
    });
  }
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'up' | 'down'>('loading');
  const [identity, setIdentity] = useState<CurrentIdentity | null>(null);
  const [checking, setChecking] = useState(true);
  const guestActive = useRef({ attempt: false, practice: false });
  const [privateNotice, setPrivateNotice] = useState('');
  const setGuestActive = useCallback((value: boolean) => {
    guestActive.current.attempt = value;
  }, []);
  const setPracticeGuestActive = useCallback((value: boolean) => {
    guestActive.current.practice = value;
  }, []);
  const backToLesson = useCallback(
    (id: string) => {
      const topic = lessons.find((t) => t.id === id);
      updateRoute({
        area: 'lessons',
        topicId: id,
        roleId: topic && lessonSupportsRole(topic, route.roleId) ? route.roleId : '',
      });
    },
    [updateRoute, route.roleId],
  );
  const shortcuts = useMemo<TopicShortcuts>(
    () => ({
      review: backToLesson,
      practice: (id) => {
        practiceFocus.current = previousArea.current !== 'lessons';
        backToLesson(id);
        setPracticeRequest((r) => ({ topicId: id, nonce: (r?.nonce ?? 0) + 1 }));
      },
    }),
    [backToLesson],
  );
  // Simulado de reforço do plano de ação: o composer de Simulados abre preenchido e a pessoa confere antes de iniciar.
  const attempts = useRef<AttemptWorkspaceHandle>(null);
  const openMock = useCallback(
    (mock: ReinforcementMock) => {
      if (!attempts.current?.practice(mock)) return false;
      // O composer recebe o foco quando carrega o catálogo; o título da área não o retoma.
      practiceFocus.current = true;
      updateRoute({ area: 'attempts' });
      return true;
    },
    [updateRoute],
  );
  const lastAccountId = useRef<string | null>(null);
  const changedIdentity = useCallback(
    (value: CurrentIdentity | null) => {
      if (value?.connected) {
        if (lastAccountId.current && lastAccountId.current !== value.id) {
          setPrivateNotice('');
          // A prova aberta pertence à conta anterior: a nova conta não a consulta.
          updateRoute({ examId: undefined }, true);
        }
        lastAccountId.current = value.id;
      } else if (value && lastAccountId.current) updateRoute({ examId: undefined }, true);
      setIdentity(value);
      setChecking(false);
    },
    [updateRoute],
  );
  const checkingIdentity = useCallback(() => setChecking(true), []);
  const privateUnavailable = useCallback(() => {
    setIdentity(null);
    setChecking(true);
    setPrivateNotice(
      'Tentativa ou sessão indisponível. O conteúdo privado foi limpo; confira sua sessão e o histórico da conta.',
    );
    window.dispatchEvent(new Event('identity-recheck'));
  }, []);
  const examUnavailable = useCallback((message: string) => {
    setIdentity(null);
    setChecking(true);
    setPrivateNotice(message);
    window.dispatchEvent(new Event('identity-recheck'));
  }, []);
  const examRoute = useCallback(
    (patch: ExamRoutePatch, replace?: boolean) => updateRoute({ ...patch, area: 'exams' }, replace),
    [updateRoute],
  );
  const beforeLogin = useCallback(() => {
    if (
      !identity?.connected &&
      (guestActive.current.attempt || guestActive.current.practice) &&
      !window.confirm(
        'As realizações visitantes não serão transferidas para a conta. Entrar agora encerra o simulado e a prática visitantes na interface. Deseja continuar?',
      )
    )
      return false;
    setIdentity(null);
    return true;
  }, [identity]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setStatus('loading');
    void apiStatus(controller.signal).then((value) => {
      if (active) setStatus(value);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  return (
    <div className={`app-layout${area === 'attempts' && runActive && !checking ? ' exam-mode' : ''}`}>
      <a
        className="skip-link"
        href="#study-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('study-content')?.focus();
        }}
      >
        Pular para o conteúdo
      </a>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-symbol" aria-hidden="true">
            CS
          </span>
          <span>
            Concurso Simulator<small>Seu espaço de estudo</small>
          </span>
        </div>
        <details className="study-menu" open={!(area === 'attempts' && runActive && !checking)}>
          <summary>Ir para outra área</summary>
          <nav aria-label="Navegação principal">
            {(Object.keys(areaNames) as Area[]).map((item) => (
              <button key={item} aria-current={area === item ? 'page' : undefined} onClick={() => navigate(item)}>
                {areaNames[item]}
              </button>
            ))}
          </nav>
        </details>
        <div className="sidebar-foot">
          <p>
            Aprenda no seu ritmo.
            <br />
            <small>Aulas, prática e revisão.</small>
          </p>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            Seu espaço de estudo <span aria-hidden="true">/</span> <strong>{areaNames[area]}</strong>
          </span>
          <span className="topbar-tools">
            <ThemeSelect />
            <span className="identity-pill">
              {checking ? 'Conferindo sessão' : identity?.connected ? 'Conta conectada' : 'Acesso visitante'}
            </span>
          </span>
        </header>
        <main id="study-content" tabIndex={-1} className={lesson ? 'lesson-reading' : undefined}>
          <h2 ref={pageHeading} tabIndex={-1} className="sr-only">
            {areaNames[area]}
          </h2>
          {navigationNotice && <p role="status">{navigationNotice}</p>}
          <div hidden={area !== 'home'}>
            <StudyHome
              roleId={route.roleId}
              onRoleChange={(roleId) => updateRoute(locationForRole(route, roleId))}
              onCompose={() => navigate('attempts')}
              onQuestions={() => navigate('questions')}
              onLessons={openLessons}
              onOpenLesson={(topicId) => updateRoute({ area: 'lessons', topicId })}
            />
          </div>
          <div className="identity-panel">
            <LoginPanel onIdentity={changedIdentity} onChecking={checkingIdentity} onBeforeLogin={beforeLogin} />
          </div>
          {privateNotice && <p role="status">{privateNotice}</p>}
          {checking && area === 'attempts' && <p role="status">Conferindo acesso aos simulados…</p>}
          <div hidden={checking || area !== 'attempts'}>
            {identity && (
              <AttemptWorkspace
                ref={attempts}
                key={identity.connected ? identity.id : 'visitor'}
                identity={identity}
                contextActive={!checking}
                reviewActive={!checking && area === 'attempts'}
                onUnavailable={privateUnavailable}
                onGuestActive={setGuestActive}
                onRunActiveChange={setRunActive}
                shortcuts={shortcuts}
              />
            )}
          </div>
          <div hidden={area !== 'lessons'}>
            {(lessonsOpened || area === 'lessons') && (
              <LessonLibrary
                location={route}
                onLocationChange={(value, replace) => updateRoute({ ...value, area: 'lessons' }, replace)}
                showPagination={false}
              />
            )}
          </div>
          <div hidden={lesson ? false : checking || area !== 'practice'}>
            <LessonPracticeWorkspace
              key={identity ? (identity.connected ? identity.id : 'visitor') : 'no-identity'}
              identity={identity}
              contextActive={!checking && identity !== null}
              inlineLesson={lesson ? { topic: lesson } : undefined}
              onUnavailable={privateUnavailable}
              onGuestActive={setPracticeGuestActive}
              onChooseLesson={() => openLessons()}
              onBackToLesson={backToLesson}
              shortcuts={shortcuts}
              practiceRequest={practiceRequest}
            />
          </div>
          {lesson && (
            <LessonPagination
              topicId={lesson.id}
              roleId={route.roleId}
              onSelect={(topicId) => updateRoute({ topicId })}
            />
          )}
          <div hidden={area !== 'questions'}>
            <QuestionBrowser />
          </div>
          {checking && area === 'exams' && <p role="status">Conferindo acesso a Minhas provas…</p>}
          {!checking && !identity && area === 'exams' && (
            <p role="alert">
              Sessão indisponível. Minhas provas exige uma conta conectada; use Atualizar sessão para tentar de novo.
            </p>
          )}
          <div hidden={checking || area !== 'exams'}>
            {examsOpened && identity && (
              <ExamWorkspace
                key={identity.connected ? identity.id : 'visitor'}
                identity={identity}
                section={route.examSection}
                examId={route.examId}
                onRouteChange={examRoute}
                onUnavailable={examUnavailable}
                onBeforeLogin={beforeLogin}
                shortcuts={shortcuts}
                onMock={openMock}
              />
            )}
          </div>
          <footer className="availability">
            <a
              href="#/aulas"
              onClick={(event) => {
                event.preventDefault();
                updateRoute({ area: 'lessons', topicId: '', disciplineId: '', search: '' });
              }}
            >
              Acessar material de estudo
            </a>
            <p role="status" aria-live="polite">
              {status === 'loading'
                ? 'Verificando disponibilidade da API…'
                : status === 'up'
                  ? 'API disponível.'
                  : 'API indisponível. Você pode continuar acessando as aulas.'}
            </p>
            <button disabled={status === 'loading'} onClick={() => setAttempt((value) => value + 1)}>
              Verificar novamente
            </button>
          </footer>
        </main>
      </div>
    </div>
  );
}
