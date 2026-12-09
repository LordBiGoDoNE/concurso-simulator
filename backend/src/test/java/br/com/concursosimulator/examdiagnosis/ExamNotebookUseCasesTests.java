package br.com.concursosimulator.examdiagnosis;

import static br.com.concursosimulator.examdiagnosis.ExamFixtures.*;
import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.application.*;
import br.com.concursosimulator.examdiagnosis.application.port.ExamQuestionStore;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Function;
import org.junit.jupiter.api.Test;

/**
 * Casos de uso do caderno e do plano com portas substituíveis: idempotência da nova tentativa, recuperação só da
 * colisão conhecida depois do rollback, recusas sem gravação e o dia de hoje no fuso de São Paulo.
 */
class ExamNotebookUseCasesTests {
    static final UUID EXAM = UUID.fromString("00000000-0000-4000-8000-0000000000e1");
    static final UUID OTHER = UUID.fromString("00000000-0000-4000-8000-0000000000b2");
    static final ExamQuestion WRONG = question(2, "concordancia", "B", "C");
    static final ExamQuestion CORRECT = question(1, "concordancia", "A", "A");
    static final ExamQuestion VOIDED = question(6, "estatuto-municipal", null, "D");

    final MemoryQuestions store = new MemoryQuestions();
    final ExamNotebookUseCases notebook = new ExamNotebookUseCases(
            store, new MemoryExams(), Clock.fixed(Instant.parse("2026-12-09T12:00:00.123456789Z"), ZoneOffset.UTC));

    @Test
    void retryIsCorrectedRegisteredAndReplayedByTheSameOperation() {
        var miss = UUID.randomUUID();
        var first = notebook.retry(OWNER, WRONG.id(), miss, Letter.of("A"));
        assertThat(first.replayed()).isFalse();
        assertThat(first.retry().correct()).isFalse();
        assertThat(first.retry().answeredAt()).isEqualTo(Instant.parse("2026-12-09T12:00:00.123456Z"));
        assertThat(first.record().status()).isEqualTo(NotebookStatus.PENDING);
        assertThat(store.committed).hasSize(1);

        var replay = notebook.retry(OWNER, WRONG.id(), miss, Letter.of("A"));
        assertThat(replay.replayed()).isTrue();
        assertThat(replay.retry()).isEqualTo(first.retry());
        assertThat(store.committed).hasSize(1);

        var hit = notebook.retry(OWNER, WRONG.id(), UUID.randomUUID(), Letter.of("B"));
        assertThat(hit.retry().correct()).isTrue();
        assertThat(hit.record().status()).isEqualTo(NotebookStatus.RESOLVED);
        // O replay depois do acerto devolve a tentativa original com a situação atual.
        var late = notebook.retry(OWNER, WRONG.id(), miss, Letter.of("A"));
        assertThat(late.retry()).isEqualTo(first.retry());
        assertThat(late.record().status()).isEqualTo(NotebookStatus.RESOLVED);

        // Questão fora do caderno aceita tentativa, mas continua fora dele.
        var outside = notebook.retry(OWNER, CORRECT.id(), UUID.randomUUID(), Letter.of("B"));
        assertThat(outside.retry().correct()).isFalse();
        assertThat(outside.record().status()).isEqualTo(NotebookStatus.NOT_IN_NOTEBOOK);
        assertThat(store.committed).hasSize(3);
    }

    @Test
    void refusalsWriteNothing() {
        var used = UUID.randomUUID();
        notebook.retry(OWNER, WRONG.id(), used, Letter.of("A"));
        var before = List.copyOf(store.committed);
        assertFailure(() -> notebook.retry(OWNER, WRONG.id(), used, Letter.of("B")), "OPERATION_CONFLICT");
        assertFailure(() -> notebook.retry(OWNER, CORRECT.id(), used, Letter.of("A")), "OPERATION_CONFLICT");
        assertFailure(() -> notebook.retry(OWNER, VOIDED.id(), UUID.randomUUID(), Letter.of("A")), "QUESTION_VOIDED");
        assertFailure(() -> notebook.retry(OWNER, WRONG.id(), UUID.randomUUID(), Letter.of("E")), "INVALID_ANSWER");
        // Outro dono: inexistente, mesmo com um operationId já usado pelo dono.
        assertFailure(() -> notebook.retry(OTHER, WRONG.id(), used, Letter.of("A")), "NOT_FOUND");
        assertFailure(() -> notebook.retry(OWNER, UUID.randomUUID(), UUID.randomUUID(), Letter.of("A")), "NOT_FOUND");
        assertThat(store.committed).isEqualTo(before);
        assertThat(notebook.question(OTHER, WRONG.id())).isEmpty();
        assertThat(notebook.image(OTHER, WRONG.id(), "a".repeat(64))).isEmpty();
    }

    @Test
    void onlyTheOperationKeyCollisionIsRereadAfterRollback() {
        // Corrida: outra requisição grava a mesma operação depois da leitura; a gravação viola a constraint, a
        // transação é desfeita e a segunda tentativa relê a gravada como replay.
        var op = UUID.randomUUID();
        store.concurrent = new Retry(UUID.randomUUID(), OWNER, WRONG.id(), op, Letter.of("A"), false, NOW);
        var replay = notebook.retry(OWNER, WRONG.id(), op, Letter.of("A"));
        assertThat(store.transactions).isEqualTo(2);
        assertThat(replay.replayed()).isTrue();
        assertThat(store.committed).extracting(Retry::operationId).containsExactly(op);

        // A gravação concorrente tinha outra letra: conflito, sem segunda gravação.
        var other = UUID.randomUUID();
        store.transactions = 0;
        store.concurrent = new Retry(UUID.randomUUID(), OWNER, WRONG.id(), other, Letter.of("C"), false, NOW);
        assertFailure(() -> notebook.retry(OWNER, WRONG.id(), other, Letter.of("A")), "OPERATION_CONFLICT");
        assertThat(store.transactions).isEqualTo(2);
        assertThat(store.committed).hasSize(2);

        // Qualquer outra falha de gravação não é tratada como replay nem repetida.
        store.transactions = 0;
        store.failure = new IllegalStateException("falha sintética");
        assertThatIllegalStateException()
                .isThrownBy(() -> notebook.retry(OWNER, WRONG.id(), UUID.randomUUID(), Letter.of("B")));
        assertThat(store.transactions).isEqualTo(1);
        assertThat(store.committed).hasSize(2);
    }

    @Test
    void overviewCountsPendingAndResolvedFromTheCurrentNotebook() {
        var exams = new MemoryExams();
        exams.evidence = evidence(Map.of(2, NotebookStatus.RESOLVED));
        var d = new ExamNotebookUseCases(store, exams, Clock.systemUTC()).overview(OWNER);
        // Errada resolvida, branco e dupla marcação pendentes.
        assertThat(d.pending()).isEqualTo(2);
        assertThat(d.resolved()).isEqualTo(1);
        var concordancia = d.subjects().stream()
                .filter(s -> s.key().equals("concordancia"))
                .findFirst()
                .orElseThrow();
        assertThat(concordancia.pending()).isZero();
        assertThat(concordancia.resolved()).isEqualTo(1);
    }

    @Test
    void planUsesTodayInSaoPauloAndTheLatestCanonicalRole() {
        var exams = new MemoryExams();
        exams.evidence = evidence(Map.of());
        exams.role = TargetRole.SCHOOL_SECRETARY;
        // 02:00 UTC do dia 10 ainda é dia 9 em São Paulo (UTC−3).
        var plans = new StudyPlanUseCase(exams, Clock.fixed(Instant.parse("2026-12-10T02:00:00Z"), ZoneOffset.UTC));
        var plan = plans.plan(OWNER, LocalDate.of(2026, 12, 16), 360);
        assertThat(plan.today()).isEqualTo(LocalDate.of(2026, 12, 9));
        assertThat(plan.horizon()).isEqualTo(7);
        var mock = plan.days().stream()
                .flatMap(day -> day.items().stream())
                .filter(i -> i.mock() != null)
                .findFirst()
                .orElseThrow()
                .mock();
        assertThat(mock.role()).isEqualTo(TargetRole.SCHOOL_SECRETARY);
        assertThat(plans.plan(OWNER, LocalDate.of(2026, 12, 16), 360)).isEqualTo(plan);
        // Amanhã em São Paulo é o primeiro dia aceito; hoje não.
        assertThat(plans.plan(OWNER, LocalDate.of(2026, 12, 10), 30).horizon()).isEqualTo(1);
        assertThat(plans.plan(OWNER, LocalDate.of(2026, 12, 9).plusDays(180), 720)
                        .horizon())
                .isEqualTo(180);
    }

    @Test
    void invalidPlanInputsAreRefusedBeforeReadingAndNoExamsIsNoExamData() {
        var exams = new MemoryExams();
        var plans = new StudyPlanUseCase(exams, Clock.fixed(Instant.parse("2026-12-09T15:00:00Z"), ZoneOffset.UTC));
        var today = LocalDate.of(2026, 12, 9);
        for (var date : List.of(today.minusDays(1), today, today.plusDays(181)))
            assertThatThrownBy(() -> plans.plan(OWNER, date, 60))
                    .isInstanceOfSatisfying(
                            StudyPlanFailure.class,
                            f -> assertThat(f.code()).isEqualTo(StudyPlanFailure.Code.INVALID_INPUT));
        for (int minutes : new int[] {0, 15, 29, 45 + 1, 735, 750, -30})
            assertThatThrownBy(() -> plans.plan(OWNER, today.plusDays(7), minutes))
                    .isInstanceOfSatisfying(
                            StudyPlanFailure.class,
                            f -> assertThat(f.code()).isEqualTo(StudyPlanFailure.Code.INVALID_INPUT));
        assertThat(exams.reads).isZero();
        assertThatThrownBy(() -> plans.plan(OWNER, today.plusDays(7), 60))
                .isInstanceOfSatisfying(
                        StudyPlanFailure.class,
                        f -> assertThat(f.code()).isEqualTo(StudyPlanFailure.Code.NO_EXAM_DATA));
    }

    static void assertFailure(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String code) {
        assertThatThrownBy(call)
                .isInstanceOfSatisfying(
                        ExamNotebookFailure.class,
                        f -> assertThat(f.code().name()).isEqualTo(code));
    }

    /** Evidência das 6 questões de {@link ExamFixtures#questions()}; situação padrão do caderno pelo resultado. */
    static ExamEvidence evidence(Map<Integer, NotebookStatus> statuses) {
        return new ExamEvidence(
                catalog(),
                questions().stream()
                        .map(q -> new ExamDiagnosis.Evidence(
                                EXAM,
                                q.subjectKey(),
                                q.outcome(),
                                statuses.getOrDefault(
                                        q.number(),
                                        q.outcome().inNotebook()
                                                ? NotebookStatus.PENDING
                                                : NotebookStatus.NOT_IN_NOTEBOOK)))
                        .toList());
    }

    /** Questões do dono em memória; cada transação trabalha numa cópia e só confirma no fim. */
    static final class MemoryQuestions implements ExamQuestionStore {
        final List<Retry> committed = new ArrayList<>();
        final Map<UUID, ExamQuestion> questions = new HashMap<>();
        Retry concurrent;
        RuntimeException failure;
        int transactions;

        MemoryQuestions() {
            for (var q : List.of(WRONG, CORRECT, VOIDED)) questions.put(q.id(), q);
        }

        Optional<QuestionRecord> find(UUID owner, UUID id, List<Retry> retries) {
            if (!owner.equals(OWNER) || !questions.containsKey(id)) return Optional.empty();
            var q = questions.get(id);
            var catalog = catalog();
            var subject = catalog.subject(q.subjectKey()).orElseThrow();
            return Optional.of(new QuestionRecord(
                    EXAM,
                    "Prova sintética",
                    AnswerKeySource.UNOFFICIAL,
                    catalog.discipline(subject.disciplineKey()).orElseThrow(),
                    subject,
                    q,
                    retries.stream().filter(r -> r.questionId().equals(id)).toList()));
        }

        @Override
        public QuestionPage questions(UUID owner, QuestionFilter filter, int page, int size) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<QuestionRecord> question(UUID owner, UUID questionId) {
            return find(owner, questionId, committed);
        }

        @Override
        public Optional<ImageContent> image(UUID owner, UUID questionId, String sha256) {
            return Optional.empty();
        }

        @Override
        public <T> T retryTransaction(Function<RetrySession, T> operation) {
            transactions++;
            var working = new ArrayList<>(committed);
            var result = operation.apply(new RetrySession() {
                @Override
                public Optional<QuestionRecord> question(UUID owner, UUID questionId) {
                    return find(owner, questionId, working);
                }

                @Override
                public Optional<Retry> byOperation(UUID owner, UUID operationId) {
                    return working.stream()
                            .filter(r ->
                                    r.owner().equals(owner) && r.operationId().equals(operationId))
                            .findFirst();
                }

                @Override
                public void add(Retry retry) {
                    if (failure != null) {
                        var f = failure;
                        failure = null;
                        throw f;
                    }
                    if (concurrent != null) {
                        committed.add(concurrent);
                        concurrent = null;
                    }
                    if (committed.stream()
                            .anyMatch(r -> r.owner().equals(retry.owner())
                                    && r.operationId().equals(retry.operationId())))
                        throw new Collision(new IllegalStateException("ed_retry_owner_operation_key"));
                    working.add(retry);
                }
            });
            committed.clear();
            committed.addAll(working);
            return result;
        }
    }

    static final class MemoryExams implements TakenExamStore {
        ExamEvidence evidence = new ExamEvidence(new ExamCatalog(List.of(), List.of()), List.of());
        TargetRole role;
        int reads;

        @Override
        public ExamEvidence allEvidence(UUID owner) {
            reads++;
            return evidence;
        }

        @Override
        public Optional<TargetRole> latestCanonicalRole(UUID owner) {
            reads++;
            return Optional.ofNullable(role);
        }

        @Override
        public <T> T transaction(Function<Session, T> operation) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<ExamSummary> list(UUID owner) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<ExamSummary> summary(UUID owner, UUID examId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<ExamEvidence> examEvidence(UUID owner, UUID examId) {
            throw new UnsupportedOperationException();
        }
    }
}
