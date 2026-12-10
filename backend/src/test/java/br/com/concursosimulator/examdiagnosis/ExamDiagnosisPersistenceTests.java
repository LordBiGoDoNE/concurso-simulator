package br.com.concursosimulator.examdiagnosis;

import static br.com.concursosimulator.examdiagnosis.ExamFixtures.*;
import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.application.ExamSummary;
import br.com.concursosimulator.examdiagnosis.application.QuestionFilter;
import br.com.concursosimulator.examdiagnosis.application.port.ExamQuestionStore;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.examdiagnosis.infrastructure.persistence.JpaExamQuestionStore;
import br.com.concursosimulator.examdiagnosis.infrastructure.persistence.JpaTakenExamStore;
import br.com.concursosimulator.identity.infrastructure.persistence.JpaAdministrativeAccounts;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import br.com.concursosimulator.support.TestPostgres;
import br.com.concursosimulator.support.TestPostgres.TestDatabase;
import java.util.*;
import java.util.stream.Stream;
import org.assertj.core.api.ThrowableAssert;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.postgresql.util.PSQLException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;

/** V18 e stores de provas realizadas em PostgreSQL isolado: constraints, gatilhos, cascata e posse. */
class ExamDiagnosisPersistenceTests {
    static final TestDatabase PG = TestPostgres.newDatabase();
    static final UUID OTHER = UUID.fromString("00000000-0000-4000-8000-0000000000b2");
    static final UUID EXAM = UUID.fromString("00000000-0000-4000-8000-0000000000e1");
    JdbcTemplate jdbc;
    jakarta.persistence.EntityManagerFactory factory;
    JpaTransactionManager manager;
    TakenExamStore exams;
    ExamQuestionStore questions;

    @BeforeEach
    void open() {
        String schema = "ed_" + UUID.randomUUID().toString().replace("-", "");
        var url = "jdbc:postgresql://" + PG.getHost() + ":" + PG.getMappedPort(5432) + "/" + PG.getDatabaseName()
                + "?currentSchema=" + schema + "&logServerErrorDetail=false";
        var ds = new DriverManagerDataSource(url, PG.getUsername(), PG.getPassword());
        jdbc = new JdbcTemplate(ds);
        Flyway.configure()
                .dataSource(ds)
                .schemas(schema)
                .defaultSchema(schema)
                .load()
                .migrate();
        var bean = new LocalContainerEntityManagerFactoryBean();
        bean.setDataSource(ds);
        bean.setPackagesToScan("br.com.concursosimulator.examdiagnosis.infrastructure.persistence");
        bean.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
        bean.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "validate"));
        bean.afterPropertiesSet();
        factory = bean.getObject();
        manager = new JpaTransactionManager(factory);
        var em = SharedEntityManagerCreator.createSharedEntityManager(factory);
        exams = new JpaTakenExamStore(em, manager);
        questions = new JpaExamQuestionStore(em, manager);
        jdbc.update("insert into app_user(id) values (?)", OWNER);
        jdbc.update("insert into app_user(id) values (?)", OTHER);
    }

    @AfterEach
    void close() {
        factory.close();
    }

    static ExamImage png() {
        var bytes = new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 1};
        return new ExamImage(ExamImage.sha256Of(bytes), ExamImage.MediaType.PNG, bytes);
    }

    /**
     * Prova sintética das fixtures com a foto da página 3: a questão 2 atravessa as páginas 3 e 4 (só a 3 tem foto) e a
     * questão 3 também está na página 3, com resolução. As demais questões não têm página (sem fonte).
     */
    static TakenExam exam(UUID id, UUID owner, String key, String digest) {
        var png = png();
        var page3 = new PagePhoto(3, png);
        var list = new ArrayList<>(questions());
        var two = list.get(1);
        list.set(
                1,
                ExamQuestion.create(
                        uuid(id, 2),
                        2,
                        "concordancia",
                        "Concordância verbal",
                        3,
                        List.of(3, 4),
                        new ExamText("Observe a figura.\n[Figura: gráfico de barras]"),
                        two.alternatives(),
                        two.answerKey(),
                        two.marked(),
                        text("Resolução da questão 2"),
                        List.of(page3.source()),
                        QuestionOutcome.WRONG));
        var renumbered = list.stream()
                .map(q -> q.number() == 2
                        ? q
                        : ExamQuestion.create(
                                uuid(id, q.number()),
                                q.number(),
                                q.subjectKey(),
                                null,
                                q.number() == 3 ? 3 : null,
                                null,
                                q.statement(),
                                q.alternatives(),
                                q.answerKey(),
                                q.marked(),
                                q.number() == 3 ? text("Resolução da questão 3") : null,
                                q.number() == 3 ? List.of(page3.source()) : List.of(),
                                null))
                .toList();
        return TakenExam.create(
                id, owner, metadata(key), new PackageDigest(digest), NOW, catalog(), renumbered, List.of(page3));
    }

    static UUID uuid(UUID exam, int number) {
        return UUID.nameUUIDFromBytes((exam + ":" + number).getBytes());
    }

    void store(TakenExam exam) {
        exams.transaction(s -> {
            s.lockOwner(exam.owner());
            var merge = CatalogMerge.merge(s.disciplines(exam.owner()), s.subjects(exam.owner()), exam.catalog());
            assertThat(merge.conflicts()).isEmpty();
            s.addCatalog(exam.owner(), merge.newDisciplines(), merge.newSubjects());
            s.add(exam);
            return null;
        });
    }

    @Test
    void importedExamRoundTripsSummaryEvidenceQuestionsAndImages() {
        var exam = exam(EXAM, OWNER, "prova-exemplo", DIGEST);
        store(exam);

        var summary = exams.list(OWNER).getFirst();
        assertThat(summary.id()).isEqualTo(EXAM);
        assertThat(summary.metadata()).isEqualTo(exam.metadata());
        assertThat(summary.importedAt()).isEqualTo(NOW);
        assertThat(summary.counts()).isEqualTo(new ExamDiagnosis.Counts(2, 1, 1, 1, 1, 1));
        assertThat(summary.pending()).isEqualTo(3);
        assertThat(exams.summary(OWNER, EXAM)).contains(summary);
        assertThat(exams.<Optional<ExamSummary>>transaction(s -> s.byDigest(OWNER, new PackageDigest(DIGEST))))
                .contains(summary);
        assertThat(exams.<Optional<ExamSummary>>transaction(s -> s.byKey(OWNER, "prova-exemplo")))
                .contains(summary);
        assertThat(exams.<Integer>transaction(s -> s.count(OWNER))).isEqualTo(1);
        assertThat(exams.latestCanonicalRole(OWNER)).contains(TargetRole.SCHOOL_SECRETARY);

        var diagnosis = exams.examEvidence(OWNER, EXAM).orElseThrow().diagnosis();
        assertThat(diagnosis.totals()).isEqualTo(exam.diagnosis().totals());
        assertThat(diagnosis.subjects()).isEqualTo(exam.diagnosis().subjects());
        assertThat(diagnosis.disciplines()).isEqualTo(exam.diagnosis().disciplines());
        assertThat(exams.allEvidence(OWNER).diagnosis().priorities())
                .isEqualTo(exam.diagnosis().priorities());

        var page = questions.questions(OWNER, QuestionFilter.NONE, 0, 50);
        assertThat(page.total()).isEqualTo(6);
        for (var record : page.items()) {
            var original = exam.questions().get(record.question().number() - 1);
            var read = record.question();
            assertThat(read.id()).isEqualTo(original.id());
            assertThat(read.subjectKey()).isEqualTo(original.subjectKey());
            assertThat(read.theme()).isEqualTo(original.theme());
            assertThat(read.page()).isEqualTo(original.page());
            assertThat(read.sourcePages()).isEqualTo(original.sourcePages());
            assertThat(read.photos()).isEqualTo(original.photos());
            assertThat(read.statement()).isEqualTo(original.statement());
            assertThat(read.alternatives()).isEqualTo(original.alternatives());
            assertThat(read.answerKey()).isEqualTo(original.answerKey());
            assertThat(read.marked()).isEqualTo(original.marked());
            assertThat(read.resolution()).isEqualTo(original.resolution());
            assertThat(read.outcome()).isEqualTo(original.outcome());
            assertThat(record.examId()).isEqualTo(EXAM);
            assertThat(record.answerKeySource()).isEqualTo(AnswerKeySource.UNOFFICIAL);
        }
        assertThat(page.items()).extracting(r -> r.question().number()).containsExactly(1, 2, 3, 4, 5, 6);
        var two = page.items().get(1).question();
        assertThat(two.sourcePages()).containsExactly(3, 4);
        assertThat(two.photos()).containsExactly(new SourcePhoto(3, png().sha256()));
        assertThat(page.items().get(0).question().photos()).isEmpty(); // sem fonte

        // A mesma foto de página serve às duas questões da página 3.
        for (int number : List.of(2, 3)) {
            var image =
                    questions.image(OWNER, uuid(EXAM, number), png().sha256()).orElseThrow();
            assertThat(image.image().bytes()).isEqualTo(png().bytes());
            assertThat(image.description()).isEqualTo("Foto da página 3 da prova");
        }
        assertThat(jdbc.queryForObject("select count(*) from ed_image where exam_id=?", Integer.class, EXAM))
                .isEqualTo(1);
        // Só pela questão ligada à foto, e só para o dono.
        assertThat(questions.image(OWNER, uuid(EXAM, 1), png().sha256())).isEmpty();
        assertThat(questions.image(OTHER, uuid(EXAM, 2), png().sha256())).isEmpty();
    }

    @Test
    void filtersAndPagingStayInsideTheOwner() {
        store(exam(EXAM, OWNER, "prova-exemplo", DIGEST));
        var second = UUID.fromString("00000000-0000-4000-8000-0000000000e2");
        store(exam(second, OTHER, "prova-exemplo", DIGEST));

        assertThat(questions.questions(OWNER, QuestionFilter.NONE, 0, 50).total())
                .isEqualTo(6);
        assertThat(questions
                        .questions(OWNER, filter(null, null, null, null, NotebookStatus.PENDING), 0, 50)
                        .items())
                .extracting(r -> r.question().number())
                .containsExactly(2, 4, 5);
        assertThat(questions
                        .questions(OWNER, filter(null, "crase", null, null, null), 0, 50)
                        .items())
                .extracting(r -> r.question().number())
                .containsExactly(3, 4);
        assertThat(questions
                        .questions(OWNER, filter(null, null, Topic.P07, null, null), 0, 50)
                        .total())
                .isEqualTo(2);
        assertThat(questions
                        .questions(OWNER, filter("legislacao-local", null, null, null, null), 0, 50)
                        .total())
                .isEqualTo(2);
        assertThat(questions
                        .questions(OWNER, filter(null, null, null, QuestionOutcome.CORRECT, null), 0, 50)
                        .total())
                .isEqualTo(2);
        assertThat(questions
                        .questions(OWNER, filter(null, null, null, null, NotebookStatus.NOT_IN_NOTEBOOK), 0, 50)
                        .total())
                .isEqualTo(3);
        var page = questions.questions(OWNER, QuestionFilter.NONE, 1, 4);
        assertThat(page.total()).isEqualTo(6);
        assertThat(page.items()).extracting(r -> r.question().number()).containsExactly(5, 6);
        assertThat(questions
                        .questions(OWNER, new QuestionFilter(second, null, null, null, null, null), 0, 50)
                        .total())
                .isZero();
        assertThat(questions.question(OTHER, uuid(EXAM, 1))).isEmpty();
        assertThat(exams.summary(OTHER, EXAM)).isEmpty();
        assertThat(exams.examEvidence(OTHER, EXAM)).isEmpty();
    }

    static QuestionFilter filter(
            String discipline, String subject, Topic topic, QuestionOutcome outcome, NotebookStatus notebook) {
        return new QuestionFilter(null, discipline, subject, topic, outcome, notebook);
    }

    @Test
    void onlyTheTwoUniqueImportKeysBecomeCollisionsAndOtherOwnersAreIndependent() {
        store(exam(EXAM, OWNER, "prova-exemplo", DIGEST));
        var again = UUID.fromString("00000000-0000-4000-8000-0000000000e3");
        assertThatExceptionOfType(TakenExamStore.Collision.class)
                .isThrownBy(() -> exams.transaction(s -> {
                    s.add(exam(again, OWNER, "outra-chave", DIGEST));
                    return null;
                }));
        assertThatExceptionOfType(TakenExamStore.Collision.class)
                .isThrownBy(() -> exams.transaction(s -> {
                    s.add(exam(again, OWNER, "prova-exemplo", "b".repeat(64)));
                    return null;
                }));
        // Outras violações (PK, FK de catálogo ausente) nunca são corrida de importação.
        assertThatThrownBy(() -> exams.transaction(s -> {
                    s.add(exam(EXAM, OWNER, "outra-chave", "c".repeat(64)));
                    return null;
                }))
                .isNotInstanceOf(TakenExamStore.Collision.class);
        assertThatThrownBy(() -> exams.transaction(s -> {
                    s.add(exam(again, OTHER, "prova-exemplo", DIGEST));
                    return null;
                }))
                .isNotInstanceOf(TakenExamStore.Collision.class);
        assertThat(count("ed_exam")).isEqualTo(1);
        store(exam(again, OTHER, "prova-exemplo", DIGEST));
        assertThat(count("ed_exam")).isEqualTo(2);
    }

    @Test
    void retriesResolveTheNotebookAreIdempotentByOperationAndCoherentInTheDatabase() {
        store(exam(EXAM, OWNER, "prova-exemplo", DIGEST));
        var wrong = UUID.randomUUID();
        var right = UUID.randomUUID();
        var q2 = uuid(EXAM, 2);
        questions.retryTransaction(s -> {
            var record = s.question(OWNER, q2).orElseThrow();
            s.add(record.question().retry(UUID.randomUUID(), OWNER, wrong, Letter.of("A"), NOW));
            return null;
        });
        assertThat(questions.question(OWNER, q2).orElseThrow().status()).isEqualTo(NotebookStatus.PENDING);
        questions.retryTransaction(s -> {
            var record = s.question(OWNER, q2).orElseThrow();
            s.add(record.question().retry(UUID.randomUUID(), OWNER, right, Letter.of("B"), NOW.plusSeconds(60)));
            return null;
        });
        var record = questions.question(OWNER, q2).orElseThrow();
        assertThat(record.status()).isEqualTo(NotebookStatus.RESOLVED);
        assertThat(record.retries()).extracting(Retry::operationId).containsExactly(wrong, right);
        assertThat(questions.<Optional<Retry>>retryTransaction(s -> s.byOperation(OWNER, right)))
                .hasValueSatisfying(
                        r -> assertThat(r.replays(q2, Letter.of("B"))).isTrue());
        assertThat(questions.<Optional<Retry>>retryTransaction(s -> s.byOperation(OTHER, right)))
                .isEmpty();
        assertThat(exams.summary(OWNER, EXAM).orElseThrow().pending()).isEqualTo(2);

        assertThatExceptionOfType(ExamQuestionStore.Collision.class)
                .isThrownBy(() -> questions.retryTransaction(s -> {
                    s.add(record.question().retry(UUID.randomUUID(), OWNER, right, Letter.of("C"), NOW));
                    return null;
                }));
        // O banco recusa tentativa incoerente: acerto falso, letra fora das alternativas, questão anulada, outro dono.
        var q6 = uuid(EXAM, 6);
        // Outro dono: o gatilho não encontra a questão daquele dono antes mesmo da FK composta.
        for (var row : List.of(
                new Object[] {q2, OWNER, "B", false},
                new Object[] {q2, OWNER, "E", false},
                new Object[] {q6, OWNER, "A", false},
                new Object[] {q2, OTHER, "B", true}))
            assertViolates(
                    () -> jdbc.update(
                            "insert into ed_retry values (?,?,?,?,?,?,now())",
                            UUID.randomUUID(),
                            row[1],
                            row[0],
                            UUID.randomUUID(),
                            row[2],
                            row[3]),
                    CHECK_VIOLATION,
                    "ed_retry_consistent");
        assertThat(count("ed_retry")).isEqualTo(2);
    }

    @Test
    void rowsAreImmutableAndTheOutcomeAndCanonicalConstraintsHoldInTheDatabase() {
        store(exam(EXAM, OWNER, "prova-exemplo", DIGEST));
        for (var update : List.of(
                "update ed_exam set title='x'",
                "update ed_question set outcome=outcome",
                "update ed_discipline set name='x'",
                "update ed_subject set name='x'",
                "update ed_image set media_type=media_type",
                "update ed_question_image set description='x'"))
            assertViolates(() -> jdbc.update(update), CHECK_VIOLATION, "ed_immutable");
        var question =
                "insert into ed_question(id,exam_id,owner_id,number,subject_key,letters,answer_key,marked,outcome,"
                        + "payload) values (?,?,?,?,'crase','ABCD',?,?,?,'{}')";
        var outcome = "ed_question_outcome";
        // Gabarito e marcação fora de `letters` violam só os CHECKs de coluna (nomes gerados pelo PostgreSQL);
        // o resultado informado é coerente com as letras, então ed_question_outcome não é o motivo.
        for (var row : List.of(
                new Object[] {"A", "A", "WRONG", outcome},
                new Object[] {"A", "B", "CORRECT", outcome},
                new Object[] {"A", "", "WRONG", outcome},
                new Object[] {"A", "AB", "WRONG", outcome},
                new Object[] {null, "A", "CORRECT", outcome},
                new Object[] {"E", "A", "WRONG", check("ed_question", "answer_key", "letters")},
                new Object[] {"A", "E", "WRONG", check("ed_question", "marked", "letters")}))
            assertViolates(
                    () -> jdbc.update(question, UUID.randomUUID(), EXAM, OWNER, 50, row[0], row[1], row[2]),
                    CHECK_VIOLATION,
                    (String) row[3]);
        jdbc.update(question, UUID.randomUUID(), EXAM, OWNER, 51, null, "AB", "VOIDED_BY_BOARD");
        // Tópico canônico de outra disciplina canônica e par incompleto são recusados.
        jdbc.update("insert into ed_discipline values (?,'mat','Matemática','matematica-raciocinio')", OWNER);
        // s1: disciplina coerente com ed_discipline, mas P10 não é tópico de matematica-raciocinio (qb_topic).
        assertViolates(
                () -> jdbc.update(
                        "insert into ed_subject values (?,'s1','mat','S1','matematica-raciocinio','P10')", OWNER),
                FOREIGN_KEY_VIOLATION,
                foreignKey("ed_subject", "qb_topic", 2));
        // s2: par (P10, portugues) existe em qb_topic, mas diverge da disciplina canônica de 'mat'.
        assertViolates(
                () -> jdbc.update("insert into ed_subject values (?,'s2','mat','S2','portugues','P10')", OWNER),
                FOREIGN_KEY_VIOLATION,
                foreignKey("ed_subject", "ed_discipline", 3));
        assertViolates(
                () -> jdbc.update("insert into ed_subject values (?,'s3','mat','S3',null,'M01')", OWNER),
                CHECK_VIOLATION,
                "ed_subject_canonical_pair");
        jdbc.update("insert into ed_subject values (?,'s4','mat','S4','matematica-raciocinio','M01')", OWNER);
    }

    static final String CHECK_VIOLATION = "23514";
    static final String FOREIGN_KEY_VIOLATION = "23503";

    /** Afirma a constraint violada pelo SQLState e pelo nome informado pelo servidor, não só que houve erro. */
    static void assertViolates(ThrowableAssert.ThrowingCallable call, String sqlState, String constraint) {
        assertThat(constraint).isNotBlank();
        var thrown = catchThrowable(call);
        assertThat(thrown).as("esperava violar %s", constraint).isNotNull();
        var server = Stream.iterate(thrown, Objects::nonNull, Throwable::getCause)
                .filter(PSQLException.class::isInstance)
                .map(t -> ((PSQLException) t).getServerErrorMessage())
                .filter(Objects::nonNull)
                .findFirst()
                .orElseThrow(() -> new AssertionError("sem erro do PostgreSQL", thrown));
        assertThat(server.getSQLState()).as("SQLState de %s", constraint).isEqualTo(sqlState);
        assertThat(server.getConstraint()).isEqualTo(constraint);
    }

    /**
     * Nome gerado pelo PostgreSQL para o CHECK que referencia exatamente {@code columns} (os CHECKs com mais de
     * uma coluna recebem nomes genéricos como {@code ed_question_check1}).
     */
    String check(String table, String... columns) {
        return jdbc.queryForObject(
                "select c.conname from pg_constraint c where c.conrelid = ?::regclass and c.contype = 'c'"
                        + " and (select array_agg(a.attname::text order by a.attname) from pg_attribute a"
                        + " where a.attrelid = c.conrelid and a.attnum = any(c.conkey))"
                        + " = (select array_agg(x order by x) from unnest(?::text[]) x)",
                String.class,
                table,
                columns);
    }

    /** Nome gerado pelo PostgreSQL para a FK de {@code table} para {@code referenced} com {@code columns} colunas. */
    String foreignKey(String table, String referenced, int columns) {
        return jdbc.queryForObject(
                "select conname from pg_constraint where conrelid = ?::regclass and confrelid = ?::regclass"
                        + " and contype = 'f' and cardinality(conkey) = ?",
                String.class,
                table,
                referenced,
                columns);
    }

    @Test
    void doubleMarkingWithTheKeyIsDerivedFromTheStoredKeyAndMarking() {
        var id = UUID.fromString("00000000-0000-4000-8000-0000000000e3");
        var annulled = List.of(
                ExamFixtures.question(1, "crase", "A", "A", "B"),
                ExamFixtures.question(2, "crase", "A", "B", "C"),
                ExamFixtures.question(3, "crase", "C", "B", "C", "D"));
        var exam = TakenExam.create(
                id,
                OWNER,
                metadata("prova-duplas"),
                new PackageDigest("c".repeat(64)),
                NOW,
                new ExamCatalog(
                        catalog().disciplines().subList(0, 1),
                        catalog().subjects().subList(1, 2)),
                annulled,
                List.of());
        store(exam);

        var expected = new ExamDiagnosis.Counts(0, 0, 0, 3, 0, 2);
        assertThat(exams.summary(OWNER, id).orElseThrow().counts()).isEqualTo(expected);
        var diagnosis = exams.examEvidence(OWNER, id).orElseThrow().diagnosis();
        assertThat(diagnosis.totals())
                .isEqualTo(expected)
                .isEqualTo(exam.diagnosis().totals());
        assertThat(diagnosis.subjects()).isEqualTo(exam.diagnosis().subjects());
        assertThat(questions.questions(OWNER, QuestionFilter.NONE, 0, 50).items())
                .extracting(r -> r.question().markedIncludesKey().orElseThrow())
                .containsExactly(true, false, true);
    }

    @Test
    void deleteCascadesTheExamAndOnlyOrphanCatalogEntries() {
        store(exam(EXAM, OWNER, "prova-exemplo", DIGEST));
        var second = UUID.fromString("00000000-0000-4000-8000-0000000000e2");
        var other = TakenExam.create(
                second,
                OWNER,
                metadata("prova-dois"),
                new PackageDigest("b".repeat(64)),
                NOW.plusSeconds(1),
                new ExamCatalog(
                        catalog().disciplines().subList(0, 1),
                        catalog().subjects().subList(1, 2)),
                List.of(ExamFixtures.question(1, "crase", "A", "B")),
                List.of());
        store(other);
        questions.retryTransaction(s -> {
            s.add(s.question(OWNER, uuid(EXAM, 2))
                    .orElseThrow()
                    .question()
                    .retry(UUID.randomUUID(), OWNER, UUID.randomUUID(), Letter.of("B"), NOW));
            return null;
        });
        assertThat(exams.list(OWNER)).extracting(s -> s.id()).containsExactly(second, EXAM);

        assertThat(exams.<Boolean>transaction(s -> s.delete(OTHER, EXAM))).isFalse();
        assertThat(exams.<Boolean>transaction(s -> s.delete(OWNER, EXAM))).isTrue();
        assertThat(exams.<Boolean>transaction(s -> s.delete(OWNER, EXAM))).isFalse();
        assertThat(count("ed_question")).isEqualTo(1);
        assertThat(count("ed_image") + count("ed_question_image") + count("ed_retry"))
                .isZero();
        assertThat(jdbc.queryForList("select key from ed_subject order by key", String.class))
                .containsExactly("crase");
        assertThat(jdbc.queryForList("select key from ed_discipline order by key", String.class))
                .containsExactly("portugues");
        assertThat(exams.list(OWNER)).extracting(s -> s.id()).containsExactly(second);
    }

    @Test
    void inactiveAccountCannotImportAndImportedExamsCountAsAccountHistory() {
        var accounts =
                new JpaAdministrativeAccounts(SharedEntityManagerCreator.createSharedEntityManager(factory), manager);
        assertThat(accounts.<Boolean>atomic(s -> s.hasHistory(OWNER))).isFalse();
        store(exam(EXAM, OWNER, "prova-exemplo", DIGEST));
        assertThat(accounts.<Boolean>atomic(s -> s.hasHistory(OWNER))).isTrue();

        jdbc.update("update app_user set active=false where id=?", OTHER);
        var blocked = exam(UUID.randomUUID(), OTHER, "prova-exemplo", DIGEST);
        assertThatThrownBy(() -> store(blocked))
                .isNotInstanceOf(TakenExamStore.Collision.class)
                .satisfies(e -> assertThat(stack(e)).contains("Inactive account"));
        assertThat(jdbc.queryForObject("select count(*) from ed_discipline where owner_id=?", Long.class, OTHER))
                .isZero();
    }

    @Test
    void v18AppliesOverExistingV17DataWithoutTouchingIt() {
        String schema = "ed_v17_" + UUID.randomUUID().toString().replace("-", "");
        var url = "jdbc:postgresql://" + PG.getHost() + ":" + PG.getMappedPort(5432) + "/" + PG.getDatabaseName()
                + "?currentSchema=" + schema + "&logServerErrorDetail=false";
        var ds = new DriverManagerDataSource(url, PG.getUsername(), PG.getPassword());
        var old = new JdbcTemplate(ds);
        var flyway = Flyway.configure().dataSource(ds).schemas(schema).defaultSchema(schema);
        flyway.target("17").load().migrate();
        var user = UUID.randomUUID();
        old.update("insert into app_user(id) values (?)", user);
        old.update(
                "insert into me_attempt(id,owner_kind,owner_id,account_id,created_at,payload)"
                        + " values (?,'ACCOUNT',?,?,now(),'{\"version\":0}')",
                UUID.randomUUID(),
                user,
                user);
        var before = old.queryForList("select row_to_json(a)::text from me_attempt a", String.class);

        flyway.target("latest").load().migrate();
        assertThat(old.queryForObject("select max(version::int) from flyway_schema_history", Integer.class))
                .isEqualTo(18);
        assertThat(old.queryForList("select row_to_json(a)::text from me_attempt a", String.class))
                .isEqualTo(before);
        assertThat(old.queryForObject("select count(*) from ed_exam", Long.class))
                .isZero();
        old.update("insert into ed_discipline values (?,'portugues','Português','portugues')", user);
        assertThat(old.queryForObject("select count(*) from ed_discipline where owner_id=?", Long.class, user))
                .isEqualTo(1);
    }

    static String stack(Throwable failure) {
        var out = new StringBuilder();
        for (var c = failure; c != null; c = c.getCause()) out.append(c).append('\n');
        return out.toString();
    }

    long count(String table) {
        return jdbc.queryForObject("select count(*) from " + table, Long.class);
    }
}
