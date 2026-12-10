package br.com.concursosimulator.examdiagnosis;

import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.application.*;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.examdiagnosis.infrastructure.importing.TakenExamPackageValidator;
import br.com.concursosimulator.examdiagnosis.infrastructure.persistence.JpaTakenExamStore;
import br.com.concursosimulator.support.TestPostgres;
import br.com.concursosimulator.support.TestPostgres.TestDatabase;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.util.function.Function;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import tools.jackson.databind.json.JsonMapper;

/** Importação de provas realizadas em PostgreSQL isolado: replay, conflitos, cota, corrida e exclusão. */
class TakenExamImportTests {
    static final TestDatabase PG = TestPostgres.newDatabase();
    static final Path EXAMPLE = Path.of("..", "skills", "taken-exam-extraction", "examples", "taken-exam-package.json")
            .toAbsolutePath()
            .normalize();
    static final JsonMapper JSON = JsonMapper.builder().build();
    static final UUID OWNER = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
    static final UUID OTHER = UUID.fromString("00000000-0000-4000-8000-0000000000b2");
    final Clock clock = Clock.fixed(Instant.parse("2026-12-09T12:00:00.123456789Z"), ZoneOffset.UTC);
    JdbcTemplate jdbc;
    jakarta.persistence.EntityManagerFactory factory;
    JpaTakenExamStore store;
    TakenExamUseCases exams;

    @BeforeEach
    void open() {
        String schema = "edi_" + UUID.randomUUID().toString().replace("-", "");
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
        store = new JpaTakenExamStore(
                SharedEntityManagerCreator.createSharedEntityManager(factory), new JpaTransactionManager(factory));
        exams = useCases(store);
        jdbc.update("insert into app_user(id) values (?)", OWNER);
        jdbc.update("insert into app_user(id) values (?)", OTHER);
    }

    @AfterEach
    void close() {
        factory.close();
    }

    TakenExamUseCases useCases(TakenExamStore target) {
        return new TakenExamUseCases(target, new TakenExamPackageValidator(), clock);
    }

    static byte[] example() throws Exception {
        return Files.readAllBytes(EXAMPLE);
    }

    @SuppressWarnings("unchecked")
    static byte[] variant(Consumer<Map<String, Object>> change) throws Exception {
        var pkg = JSON.readValue(example(), LinkedHashMap.class);
        change.accept(pkg);
        return JSON.writeValueAsBytes(pkg);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> exam(Map<String, Object> pkg) {
        return (Map<String, Object>) pkg.get("exam");
    }

    static byte[] withKey(String key) throws Exception {
        return variant(p -> exam(p).put("key", key));
    }

    long count(String table) {
        return jdbc.queryForObject("select count(*) from " + table, Long.class);
    }

    @Test
    void importCreatesThenReplaysAndRefusesTheSameKeyWithOtherContent() throws Exception {
        var first = exams.importExam(OWNER, example());
        assertThat(first.replayed()).isFalse();
        var summary = first.summary();
        assertThat(summary.metadata().key()).isEqualTo("exemplo-prefeitura-2026-auxiliar");
        assertThat(summary.importedAt()).isEqualTo(Instant.parse("2026-12-09T12:00:00.123456Z"));
        assertThat(summary.counts()).isEqualTo(new ExamDiagnosis.Counts(1, 1, 1, 1, 1, 1));
        assertThat(summary.pending()).isEqualTo(3);

        var replay = exams.importExam(OWNER, example());
        assertThat(replay.replayed()).isTrue();
        assertThat(replay.summary()).isEqualTo(summary);

        assertThatExceptionOfType(TakenExamFailure.class)
                .isThrownBy(() -> exams.importExam(OWNER, variant(p -> exam(p).put("title", "Outro título"))))
                .satisfies(f -> assertThat(f.code()).isEqualTo(TakenExamFailure.Code.EXAM_ALREADY_IMPORTED));
        assertThat(count("ed_exam")).isEqualTo(1);
        assertThat(count("ed_question")).isEqualTo(5);
        assertThat(count("ed_image")).isEqualTo(2); // fotos das páginas 2 e 3
        assertThat(count("ed_question_image")).isEqualTo(3); // questões 1 (pág. 2), 2 e 3 (pág. 3)

        // Outra conta importa o mesmo arquivo de forma independente.
        assertThat(exams.importExam(OTHER, example()).replayed()).isFalse();
        assertThat(exams.list(OWNER)).containsExactly(summary);

        var report = exams.report(OWNER, summary.id()).orElseThrow();
        assertThat(report.diagnosis().totals()).isEqualTo(summary.counts());
        assertThat(report.diagnosis().priorities()).isNotEmpty();
        assertThat(exams.report(OTHER, summary.id())).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void catalogConflictAndInvalidPackageWriteNothing() throws Exception {
        exams.importExam(OWNER, example());
        long subjects = count("ed_subject");
        var conflicting = variant(p -> {
            exam(p).put("key", "outra-prova");
            var crase = (Map<String, Object>) ((List<Object>) p.get("subjects")).getFirst();
            crase.put("name", "Crase e regência");
        });
        assertThatExceptionOfType(TakenExamFailure.class)
                .isThrownBy(() -> exams.importExam(OWNER, conflicting))
                .satisfies(f -> {
                    assertThat(f.code()).isEqualTo(TakenExamFailure.Code.CATALOG_CONFLICT);
                    assertThat(f.details()).containsExactly("subject:crase");
                });
        assertThatExceptionOfType(TakenExamPackageReader.InvalidPackage.class)
                .isThrownBy(() -> exams.importExam(OTHER, variant(p -> p.put("extra", true))));
        assertThat(count("ed_exam")).isEqualTo(1);
        assertThat(count("ed_subject")).isEqualTo(subjects);
        assertThat(jdbc.queryForObject("select count(*) from ed_discipline where owner_id=?", Long.class, OTHER))
                .isZero();
    }

    @Test
    void eachAccountHoldsAtMostThirtyExams() throws Exception {
        for (int i = 0; i < TakenExamUseCases.MAX_EXAMS_PER_ACCOUNT; i++)
            assertThat(exams.importExam(OWNER, withKey("prova-" + i)).replayed())
                    .isFalse();
        assertThatExceptionOfType(TakenExamFailure.class)
                .isThrownBy(() -> exams.importExam(OWNER, withKey("prova-extra")))
                .satisfies(f -> assertThat(f.code()).isEqualTo(TakenExamFailure.Code.EXAM_QUOTA_EXCEEDED));
        // Replay de prova existente continua respondendo com a cota cheia.
        assertThat(exams.importExam(OWNER, withKey("prova-0")).replayed()).isTrue();
        assertThat(count("ed_exam")).isEqualTo(30);
    }

    @Test
    void concurrentImportsOfTheSamePackageCreateOnceAndReplayOnce() throws Exception {
        var body = example();
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> {
                start.await();
                return exams.importExam(OWNER, body);
            });
            var b = pool.submit(() -> {
                start.await();
                return exams.importExam(OWNER, body);
            });
            var results = List.of(a.get(30, TimeUnit.SECONDS), b.get(30, TimeUnit.SECONDS));
            assertThat(results)
                    .extracting(TakenExamUseCases.ImportResult::replayed)
                    .containsExactlyInAnyOrder(true, false);
            assertThat(results.get(0).summary().id())
                    .isEqualTo(results.get(1).summary().id());
        }
        assertThat(count("ed_exam")).isEqualTo(1);
    }

    @Test
    void onlyTheUniqueImportKeysAreRecoveredAsReplayAfterRollback() throws Exception {
        var created = exams.importExam(OWNER, example()).summary();
        // Leitura desatualizada na primeira tentativa: a gravação viola ed_exam_owner_digest_key, a transação é
        // desfeita e a segunda tentativa relê a prova gravada.
        var stale = new StaleFirstReadStore(store);
        var replay = useCases(stale).importExam(OWNER, example());
        assertThat(stale.attempts).isEqualTo(2);
        assertThat(replay.replayed()).isTrue();
        assertThat(replay.summary()).isEqualTo(created);
        assertThat(count("ed_exam")).isEqualTo(1);

        // Conta inativa (barreira do banco) nunca é tratada como replay nem repetida.
        jdbc.update("update app_user set active=false where id=?", OTHER);
        var inactive = new StaleFirstReadStore(store);
        assertThatThrownBy(() -> useCases(inactive).importExam(OTHER, example()))
                .isNotInstanceOf(TakenExamStore.Collision.class);
        assertThat(inactive.attempts).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from ed_exam where owner_id=?", Long.class, OTHER))
                .isZero();
    }

    @Test
    void deletionAndImportOfTheSameAccountAreSerialized() throws Exception {
        var first = exams.importExam(OWNER, example()).summary();
        var deleting = new CountDownLatch(1);
        var slowDelete = new DelegatingStore(store) {
            @Override
            Session wrap(Session s) {
                return new DelegatingSession(s) {
                    @Override
                    public boolean delete(UUID owner, UUID examId) {
                        deleting.countDown();
                        try {
                            Thread.sleep(500);
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                        }
                        return super.delete(owner, examId);
                    }
                };
            }
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var deletion = pool.submit(() -> useCases(slowDelete).delete(OWNER, first.id()));
            assertThat(deleting.await(10, TimeUnit.SECONDS)).isTrue();
            // Reaproveita todo o catálogo que a exclusão concorrente vai limpar: com a trava por conta, a importação
            // espera a exclusão e recria o catálogo, em vez de falhar por FK.
            var second = pool.submit(() -> exams.importExam(OWNER, withKey("segunda-prova")));
            assertThat(deletion.get(30, TimeUnit.SECONDS)).isTrue();
            assertThat(second.get(30, TimeUnit.SECONDS).replayed()).isFalse();
        }
        assertThat(exams.list(OWNER)).extracting(s -> s.metadata().key()).containsExactly("segunda-prova");
        assertThat(count("ed_subject")).isEqualTo(4);
    }

    @Test
    void deleteIsOwnerScopedAndAllowsReimportingTheSameKey() throws Exception {
        var created = exams.importExam(OWNER, example()).summary();
        assertThat(exams.delete(OTHER, created.id())).isFalse();
        assertThat(exams.delete(OWNER, created.id())).isTrue();
        assertThat(count("ed_exam") + count("ed_subject") + count("ed_discipline") + count("ed_image"))
                .isZero();
        var corrected = exams.importExam(OWNER, variant(p -> exam(p).put("answerKeySource", "OFFICIAL_FINAL")));
        assertThat(corrected.replayed()).isFalse();
        assertThat(corrected.summary().metadata().answerKeySource()).isEqualTo(AnswerKeySource.OFFICIAL_FINAL);
    }

    /** Store que delega e permite trocar a sessão. */
    static class DelegatingStore implements TakenExamStore {
        final TakenExamStore target;
        int attempts;

        DelegatingStore(TakenExamStore target) {
            this.target = target;
        }

        Session wrap(Session s) {
            return s;
        }

        @Override
        public <T> T transaction(Function<Session, T> operation) {
            attempts++;
            return target.transaction(s -> operation.apply(wrap(s)));
        }

        public List<ExamSummary> list(UUID owner) {
            return target.list(owner);
        }

        public Optional<ExamSummary> summary(UUID owner, UUID examId) {
            return target.summary(owner, examId);
        }

        public Optional<ExamEvidence> examEvidence(UUID owner, UUID examId) {
            return target.examEvidence(owner, examId);
        }

        public ExamEvidence allEvidence(UUID owner) {
            return target.allEvidence(owner);
        }

        public Optional<br.com.concursosimulator.questionbank.domain.TargetRole> latestCanonicalRole(UUID owner) {
            return target.latestCanonicalRole(owner);
        }
    }

    /** Primeira transação não enxerga a prova já gravada (simula a corrida sem depender de tempo). */
    static final class StaleFirstReadStore extends DelegatingStore {
        StaleFirstReadStore(TakenExamStore target) {
            super(target);
        }

        @Override
        Session wrap(Session s) {
            if (attempts > 1) return s;
            return new DelegatingSession(s) {
                @Override
                public Optional<ExamSummary> byDigest(UUID owner, PackageDigest digest) {
                    return Optional.empty();
                }

                @Override
                public Optional<ExamSummary> byKey(UUID owner, String examKey) {
                    return Optional.empty();
                }
            };
        }
    }

    static class DelegatingSession implements TakenExamStore.Session {
        final TakenExamStore.Session s;

        DelegatingSession(TakenExamStore.Session s) {
            this.s = s;
        }

        public void lockOwner(UUID owner) {
            s.lockOwner(owner);
        }

        public Optional<ExamSummary> byDigest(UUID owner, PackageDigest digest) {
            return s.byDigest(owner, digest);
        }

        public Optional<ExamSummary> byKey(UUID owner, String examKey) {
            return s.byKey(owner, examKey);
        }

        public int count(UUID owner) {
            return s.count(owner);
        }

        public List<ExamDiscipline> disciplines(UUID owner) {
            return s.disciplines(owner);
        }

        public List<ExamSubject> subjects(UUID owner) {
            return s.subjects(owner);
        }

        public void addCatalog(UUID owner, List<ExamDiscipline> disciplines, List<ExamSubject> subjects) {
            s.addCatalog(owner, disciplines, subjects);
        }

        public void add(TakenExam exam) {
            s.add(exam);
        }

        public boolean delete(UUID owner, UUID examId) {
            return s.delete(owner, examId);
        }
    }
}
