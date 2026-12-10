package br.com.concursosimulator.examdiagnosis;

import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.identity.application.UserPrincipal;
import br.com.concursosimulator.identity.application.port.AdministrativePasswords;
import br.com.concursosimulator.questionbank.QuestionBrowserFixtures;
import br.com.concursosimulator.shared.web.ErrorResponses;
import br.com.concursosimulator.support.TestPostgres;
import br.com.concursosimulator.support.TestPostgres.TestDatabase;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * HTTP real das provas realizadas (exam-diagnosis, grupo 6): cadeia de segurança, limites da importação, contrato do
 * {@code openapi.yaml}, {@code no-store}, posse e isolamento do acervo. Só usa o pacote sintético da skill.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("local")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class TakenExamHttpTests {
    static final TestDatabase PG = TestPostgres.newDatabase();
    static final Path SKILL = Path.of("..", "skills", "taken-exam-extraction", "examples");
    static final String EXAMS = "/api/v1/me/taken-exams";
    static final String ADMIN_PASSWORD = "synthetic-taken-exam-admin-password";
    static final List<String> PRIVATE_TABLES = List.of(
            "ed_exam", "ed_question", "ed_image", "ed_question_image", "ed_discipline", "ed_subject", "ed_retry");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", PG::getJdbcUrl);
        r.add("spring.datasource.username", PG::getUsername);
        r.add("spring.datasource.password", PG::getPassword);
    }

    @Autowired
    ConfigurableApplicationContext context;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    JdbcIndexedSessionRepository sessions;

    @Autowired
    AdministrativePasswords passwords;

    @MockitoSpyBean
    TakenExamPackageReader reader;

    @Value("${local.server.port}")
    int port;

    final HttpClient client = HttpClient.newHttpClient();
    final JsonMapper json = JsonMapper.builder().build();

    record Browser(String cookie, String token) {}

    @BeforeEach
    void seed() {
        if (jdbc.queryForObject("select count(*) from qb_question", Integer.class) == 0)
            QuestionBrowserFixtures.seed(context);
    }

    @Test
    @Order(1)
    void importReplayListReportAndDeleteFollowTheContract() throws Exception {
        var a = account(UUID.randomUUID());
        var created = send("POST", EXAMS, a, example());
        conforms(created, EXAMS, "post", 201);
        var exam = json.readTree(created.body()).get("exam");
        assertThat(json.readTree(created.body()).get("replayed").asBoolean()).isFalse();
        assertThat(created.headers().firstValue("Location")).isEmpty();
        assertThat(exam.get("key").asString()).isEqualTo("exemplo-prefeitura-2026-auxiliar");
        assertThat(exam.get("answerKeySource").asString()).isEqualTo("UNOFFICIAL");
        assertThat(exam.get("canonicalRoleId").asString()).isEqualTo("assistente-administrativo");
        assertThat(exam.get("appliedOn").asString()).isEqualTo("2026-11-29");
        assertThat(exam.get("questionCount").asInt()).isEqualTo(5);
        var counts = exam.get("counts");
        assertThat(List.of(
                        counts.get("correct").asInt(),
                        counts.get("wrong").asInt(),
                        counts.get("blank").asInt(),
                        counts.get("annulled").asInt(),
                        counts.get("annulledIncludingKey").asInt(),
                        counts.get("voided").asInt(),
                        counts.get("assessed").asInt()))
                .containsExactly(1, 1, 1, 1, 1, 1, 4);
        assertThat(counts.get("percentage").asDouble()).isEqualTo(25.0);
        assertThat(exam.get("pending").asInt()).isEqualTo(3);
        var id = exam.get("id").asString();

        var before = rows();
        var replay = send("POST", EXAMS, a, example());
        conforms(replay, EXAMS, "post", 200);
        assertThat(json.readTree(replay.body()).get("replayed").asBoolean()).isTrue();
        assertThat(json.readTree(replay.body()).get("exam")).isEqualTo(exam);
        assertThat(rows()).isEqualTo(before);

        var list = send("GET", EXAMS, a, null);
        conforms(list, EXAMS, "get", 200);
        assertThat(json.readTree(list.body()).get("exams")).containsExactly(exam);

        var report = send("GET", EXAMS + "/" + id, a, null);
        conforms(report, EXAMS + "/{id}", "get", 200);
        var diagnosis = json.readTree(report.body()).get("diagnosis");
        assertThat(json.readTree(report.body()).get("exam")).isEqualTo(exam);
        assertThat(diagnosis.get("totals")).isEqualTo(counts);
        assertThat(diagnosis.get("examCount").asInt()).isEqualTo(1);
        assertThat(diagnosis.get("pending").asInt()).isEqualTo(3);
        assertThat(diagnosis.get("disciplines")).hasSize(3);
        assertThat(diagnosis.get("subjects")).hasSize(4);
        var orphan = subject(diagnosis, "lei-organica");
        assertThat(orphan.get("canonicalTopicId").isNull()).isTrue();
        assertThat(subject(diagnosis, "crase").get("canonicalTopicId").asString())
                .isEqualTo("P10");
        assertThat(diagnosis.get("prioritySubjectKeys")).isNotEmpty();
        // O diagnóstico não carrega enunciado, alternativas, gabarito nem imagens.
        assertThat(report.body()).doesNotContain("statement", "alternatives", "base64", "resolution", "answer\"");

        var deleted = send("DELETE", EXAMS + "/" + id, a, null);
        conforms(deleted, EXAMS + "/{id}", "delete", 204);
        assertThat(deleted.body()).isEmpty();
        for (var table : PRIVATE_TABLES)
            assertThat(jdbc.queryForObject("select count(*) from " + table, Integer.class))
                    .as(table)
                    .isZero();
        conforms(send("GET", EXAMS + "/" + id, a, null), EXAMS + "/{id}", "get", 404);
        conforms(send("DELETE", EXAMS + "/" + id, a, null), EXAMS + "/{id}", "delete", 404);
        conforms(send("GET", EXAMS, a, null), EXAMS, "get", 200);
        assertThat(json.readTree(send("GET", EXAMS, a, null).body()).get("exams"))
                .isEmpty();
        // A mesma chave volta a ser aceita depois da exclusão.
        conforms(send("POST", EXAMS, a, example()), EXAMS, "post", 201);
    }

    @Test
    @Order(2)
    void anotherAccountGets404IndistinguishableFromAbsentAndChangesNothing() throws Exception {
        var owner = account(UUID.randomUUID());
        var id = json.readTree(send("POST", EXAMS, owner, example()).body())
                .get("exam")
                .get("id")
                .asString();
        var original = send("GET", EXAMS + "/" + id, owner, null).body();
        var other = account(UUID.randomUUID());
        var before = rows();
        for (var method : List.of("GET", "DELETE")) {
            var hidden = send(method, EXAMS + "/" + id, other, null);
            var absent = send(method, EXAMS + "/" + UUID.randomUUID(), other, null);
            conforms(hidden, EXAMS + "/{id}", method.toLowerCase(Locale.ROOT), 404);
            ErrorResponses.assertError(hidden, 404, "NOT_FOUND");
            assertThat(hidden.body()).isEqualTo(absent.body());
        }
        assertThat(json.readTree(send("GET", EXAMS, other, null).body()).get("exams"))
                .isEmpty();
        assertThat(rows()).isEqualTo(before);
        assertThat(send("GET", EXAMS + "/" + id, owner, null).body()).isEqualTo(original);
    }

    @Test
    @Order(3)
    void securityRejectsBeforeTheControllerAndBeforeTheLimitsWithoutWriting() throws Exception {
        var before = rows();
        // Visitante com sessão e token CSRF válido (o que a SPA envia): 401 em todas as rotas.
        var guest = browser(null);
        var guestPost = send("POST", EXAMS, guest, example());
        ErrorResponses.assertError(guestPost, 401, "UNAUTHENTICATED");
        conforms(guestPost, EXAMS, "post", 401);
        ErrorResponses.assertError(
                send("DELETE", EXAMS + "/" + UUID.randomUUID(), guest, null), 401, "UNAUTHENTICATED");
        // 401 vem antes de 415/413: os limites só rodam depois da segurança.
        ErrorResponses.assertError(
                raw(guest, "text/plain", Map.of("Content-Encoding", "gzip"), example()), 401, "UNAUTHENTICATED");
        for (var visitor : List.of(new Browser(null, null), guest)) {
            ErrorResponses.assertError(send("GET", EXAMS, visitor, null), 401, "UNAUTHENTICATED");
            ErrorResponses.assertError(
                    send("GET", EXAMS + "/" + UUID.randomUUID(), visitor, null), 401, "UNAUTHENTICATED");
        }
        // Sem sessão nem token, o CSRF recusa antes da autorização (403), também antes dos limites.
        var anonymous = new Browser(null, null);
        ErrorResponses.assertError(send("POST", EXAMS, anonymous, example()), 403, "FORBIDDEN");
        ErrorResponses.assertError(raw(anonymous, "text/plain", Map.of(), example()), 403, "FORBIDDEN");
        for (Authentication invalid : new Authentication[] {
            UsernamePasswordAuthenticationToken.authenticated("invalid", null, List.of()),
            UsernamePasswordAuthenticationToken.unauthenticated(new UserPrincipal(UUID.randomUUID()), null)
        }) {
            var b = browser(session(invalid).cookie());
            ErrorResponses.assertError(send("POST", EXAMS, b, example()), 401, "UNAUTHENTICATED");
            ErrorResponses.assertError(send("GET", EXAMS, b, null), 401, "UNAUTHENTICATED");
        }
        // Sessão expirada.
        var expired = account(UUID.randomUUID());
        var stored = repository().findById(expired.cookie().substring("SESSION=".length()));
        stored.setLastAccessedTime(Instant.now().minusSeconds(3600));
        repository().save(stored);
        ErrorResponses.assertError(send("GET", EXAMS, expired, null), 401, "UNAUTHENTICATED");
        // O token CSRF pertencia à sessão expirada: o POST é recusado pelo CSRF (403), sem chegar aos limites.
        ErrorResponses.assertError(send("POST", EXAMS, expired, example()), 403, "FORBIDDEN");
        // Conta inativa (substituída): 401 pelo ActiveAccountFilter, sessão invalidada.
        var inactiveId = UUID.randomUUID();
        var inactive = account(inactiveId);
        jdbc.update("update app_user set active=false where id=?", inactiveId);
        ErrorResponses.assertError(send("POST", EXAMS, inactive, example()), 401, "UNAUTHENTICATED");
        ErrorResponses.assertError(send("GET", EXAMS, inactive, null), 401, "UNAUTHENTICATED");
        // CSRF ausente ou inválido: 403 antes do controller e dos limites.
        var a = account(UUID.randomUUID());
        for (var token : Arrays.asList(null, "invalid-csrf-token")) {
            var b = new Browser(a.cookie(), token);
            var r = send("POST", EXAMS, b, example());
            ErrorResponses.assertError(r, 403, "FORBIDDEN");
            conforms(r, EXAMS, "post", 403);
            ErrorResponses.assertError(raw(b, "text/plain", Map.of(), example()), 403, "FORBIDDEN");
            ErrorResponses.assertError(send("DELETE", EXAMS + "/" + UUID.randomUUID(), b, null), 403, "FORBIDDEN");
        }
        assertThat(rows()).isEqualTo(before);
        // DELETE sem CSRF não apaga a prova do dono.
        var id = json.readTree(send("POST", EXAMS, a, example()).body())
                .get("exam")
                .get("id")
                .asString();
        var withExam = rows();
        ErrorResponses.assertError(
                send("DELETE", EXAMS + "/" + id, new Browser(a.cookie(), null), null), 403, "FORBIDDEN");
        assertThat(rows()).isEqualTo(withExam);
        assertThat(send("GET", EXAMS + "/" + id, a, null).statusCode()).isEqualTo(200);
    }

    @Test
    @Order(4)
    void administratorUsesTheAreaButPendingPasswordChangeIsRefused() throws Exception {
        var admin = UUID.randomUUID();
        jdbc.update("insert into app_user(id) values (?)", admin);
        jdbc.update(
                "update admin_registration set owner_id=?,password_hash=?,must_change=false,enabled=true,"
                        + "auth_version=auth_version+1,failed_attempts=0,failure_window=null,blocked_until=null",
                admin,
                passwords.encode(ADMIN_PASSWORD));
        try {
            var session = adminLogin();
            conforms(send("GET", EXAMS, session, null), EXAMS, "get", 200);
            jdbc.update("update admin_registration set must_change=true");
            var before = rows();
            var post = send("POST", EXAMS, session, example());
            ErrorResponses.assertError(post, 403, "PASSWORD_CHANGE_REQUIRED");
            conforms(post, EXAMS, "post", 403);
            ErrorResponses.assertError(send("GET", EXAMS, session, null), 403, "PASSWORD_CHANGE_REQUIRED");
            ErrorResponses.assertError(
                    send("DELETE", EXAMS + "/" + UUID.randomUUID(), session, null), 403, "PASSWORD_CHANGE_REQUIRED");
            assertThat(rows()).isEqualTo(before);
        } finally {
            jdbc.update("update admin_registration set must_change=false");
        }
    }

    @Test
    @Order(5)
    void mediaTypeEncodingAndSizeLimitsAnswerBeforeReadingThePackage() throws Exception {
        var a = account(UUID.randomUUID());
        var before = rows();
        for (var type : Arrays.asList(
                null,
                "text/plain",
                "application/json; charset=ISO-8859-1",
                "application/problem+json",
                "application/x-www-form-urlencoded",
                "application/json; charset=not-a-charset",
                "invalid")) {
            var r = raw(a, type, Map.of(), example());
            ErrorResponses.assertError(r, 415, "UNSUPPORTED_MEDIA_TYPE");
            conforms(r, EXAMS, "post", 415);
        }
        for (var encoding : List.of("gzip", "deflate", "br"))
            ErrorResponses.assertError(
                    raw(a, "application/json", Map.of("Content-Encoding", encoding), example()),
                    415,
                    "UNSUPPORTED_CONTENT_ENCODING");
        var accepted = raw(a, "application/json; charset=UTF-8", Map.of(), example());
        assertThat(accepted.statusCode()).isEqualTo(201);
        assertThat(raw(a, "application/json", Map.of("Content-Encoding", "identity"), example())
                        .statusCode())
                .isEqualTo(200);
        var id = json.readTree(accepted.body()).get("exam").get("id").asString();
        assertThat(send("DELETE", EXAMS + "/" + id, a, null).statusCode()).isEqualTo(204);
        assertThat(rows()).isEqualTo(before);
        // 413 pelo Content-Length, sem ler o corpo.
        var declared = declaredLength(a, TakenExamPackageReader.MAX_BODY_BYTES + 1L);
        assertThat(declared).startsWith("HTTP/1.1 413");
        assertThat(declared.toLowerCase(Locale.ROOT)).contains("cache-control: no-store");
        assertThat(declared).endsWith("{\"error\":\"REQUEST_TOO_LARGE\"}");
        // 413 sem Content-Length (chunks): o body advice lê no máximo o limite mais um byte.
        var chunked = chunked(a, TakenExamPackageReader.MAX_BODY_BYTES + 1L);
        ErrorResponses.assertError(chunked, 413, "REQUEST_TOO_LARGE");
        conforms(chunked, EXAMS, "post", 413);
        org.mockito.Mockito.verify(reader, org.mockito.Mockito.never())
                .read(org.mockito.ArgumentMatchers.argThat(
                        body -> body.length > TakenExamPackageReader.MAX_BODY_BYTES));
        assertThat(rows()).isEqualTo(before);
    }

    @Test
    @Order(6)
    void aThirdSimultaneousImportGets429AndCapacityIsReleased() throws Exception {
        var owner = UUID.randomUUID();
        var a = account(owner);
        var entered = new CountDownLatch(2);
        var release = new CountDownLatch(1);
        org.mockito.Mockito.doAnswer(call -> {
                    entered.countDown();
                    if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Timeout fixture");
                    return call.callRealMethod();
                })
                .when(reader)
                .read(org.mockito.ArgumentMatchers.any());
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> send("POST", EXAMS, a, example()));
            var second = pool.submit(() -> send("POST", EXAMS, a, example()));
            assertThat(entered.await(10, TimeUnit.SECONDS)).isTrue();
            var busy = send("POST", EXAMS, a, example());
            ErrorResponses.assertError(busy, 429, "IMPORT_BUSY");
            conforms(busy, EXAMS, "post", 429);
            assertThat(busy.headers().firstValue("Retry-After")).contains("1");
            release.countDown();
            // Mesmo pacote ao mesmo tempo: um grava, o outro devolve a prova gravada.
            var statuses = new ArrayList<>(List.of(
                    first.get(20, TimeUnit.SECONDS).statusCode(),
                    second.get(20, TimeUnit.SECONDS).statusCode()));
            Collections.sort(statuses);
            assertThat(statuses).containsExactly(200, 201);
        } finally {
            release.countDown();
            org.mockito.Mockito.reset(reader);
        }
        assertThat(jdbc.queryForObject("select count(*) from ed_exam where owner_id=?", Integer.class, owner))
                .isEqualTo(1);
        conforms(send("POST", EXAMS, a, example()), EXAMS, "post", 200);
    }

    @Test
    @Order(7)
    void invalidPackagesAndInputsAre400WithGenericReasonAndNothingIsWritten() throws Exception {
        var a = account(UUID.randomUUID());
        var before = rows();
        var body = new String(example(), StandardCharsets.UTF_8);
        var cases = new LinkedHashMap<String, byte[]>();
        cases.put("UNEXPECTED_STRUCTURE", mutated(m -> m.put("extra", 1)));
        cases.put(
                "MALFORMED_JSON",
                body.replaceFirst("\\{", "{\"format\":\"taken-exam-package/v1\",")
                        .getBytes(StandardCharsets.UTF_8));
        cases.put("OUTCOME_MISMATCH", Files.readAllBytes(SKILL.resolve("invalid-taken-exam-package.json")));
        cases.put("INVALID_CONTENT", mutated(m -> {
            question(m, 0).put("marked", List.of("F"));
            question(m, 0).remove("declaredOutcome");
        }));
        cases.put("INVALID_IMAGE", mutated(m -> image(m).put("sha256", "0".repeat(64))));
        for (var entry : cases.entrySet()) {
            var r = send("POST", EXAMS, a, entry.getValue());
            ErrorResponses.assertError(r, 400, "INVALID_PACKAGE", "reason");
            conforms(r, EXAMS, "post", 400);
            assertThat(json.readTree(r.body()).get("reason").asString())
                    .as(entry.getKey())
                    .isEqualTo(entry.getKey());
            assertThat(r.body()).doesNotContain("Fictícia", "exemplo-prefeitura", "crase", "Crase");
        }
        var empty = raw(a, "application/json", Map.of(), new byte[0]);
        ErrorResponses.assertError(empty, 400, "INVALID_PACKAGE", "reason");
        for (var query : List.of("?x=1", "?ownerId=" + UUID.randomUUID(), "?key=a&key=b")) {
            var r = send("POST", EXAMS + query, a, example());
            ErrorResponses.assertError(r, 400, "INVALID_REQUEST");
            conforms(r, EXAMS, "post", 400);
            ErrorResponses.assertError(send("GET", EXAMS + query, a, null), 400, "INVALID_REQUEST");
            ErrorResponses.assertError(
                    send("GET", EXAMS + "/" + UUID.randomUUID() + query, a, null), 400, "INVALID_REQUEST");
            ErrorResponses.assertError(
                    send("DELETE", EXAMS + "/" + UUID.randomUUID() + query, a, null), 400, "INVALID_REQUEST");
        }
        for (var id : List.of("not-a-uuid", "1-1-1-1-1", UUID.randomUUID() + "0")) {
            ErrorResponses.assertError(send("GET", EXAMS + "/" + id, a, null), 400, "INVALID_REQUEST");
            ErrorResponses.assertError(send("DELETE", EXAMS + "/" + id, a, null), 400, "INVALID_REQUEST");
        }
        assertThat(rows()).isEqualTo(before);
    }

    @Test
    @Order(8)
    void sameKeyCatalogConflictAndQuotaAre409WithoutWriting() throws Exception {
        var a = account(UUID.randomUUID());
        assertThat(send("POST", EXAMS, a, example()).statusCode()).isEqualTo(201);
        var before = rows();
        var sameKey = send("POST", EXAMS, a, mutated(m -> exam(m).put("title", "Outro título sintético")));
        ErrorResponses.assertError(sameKey, 409, "EXAM_ALREADY_IMPORTED");
        conforms(sameKey, EXAMS, "post", 409);
        var catalog = send("POST", EXAMS, a, mutated(m -> {
            exam(m).put("key", "outra-prova-sintetica");
            subjects(m).getFirst().put("name", "Crase com outro significado");
        }));
        ErrorResponses.assertError(catalog, 409, "CATALOG_CONFLICT", "conflicts");
        conforms(catalog, EXAMS, "post", 409);
        assertThat(json.readTree(catalog.body()).get("conflicts").toString()).isEqualTo("[\"subject:crase\"]");
        assertThat(rows()).isEqualTo(before);
        for (int i = 2; i <= 30; i++) {
            var key = "prova-sintetica-" + i;
            assertThat(send("POST", EXAMS, a, mutated(m -> exam(m).put("key", key)))
                            .statusCode())
                    .as(key)
                    .isEqualTo(201);
        }
        var full = rows();
        var quota = send("POST", EXAMS, a, mutated(m -> exam(m).put("key", "prova-sintetica-31")));
        ErrorResponses.assertError(quota, 409, "EXAM_QUOTA_EXCEEDED");
        conforms(quota, EXAMS, "post", 409);
        assertThat(rows()).isEqualTo(full);
        var list = send("GET", EXAMS, a, null);
        conforms(list, EXAMS, "get", 200);
        assertThat(json.readTree(list.body()).get("exams")).hasSize(30);
    }

    @Test
    @Order(9)
    void importingDoesNotChangeThePublicBankNorTheMockExamPool() throws Exception {
        var visitor = browser(null);
        var catalog = send("GET", "/api/v1/question-bank/catalog", null, null).body();
        var questions =
                send("GET", "/api/v1/question-bank/questions", null, null).body();
        var pool = send("POST", "/api/v1/attempts", visitor, poolProbe());
        ErrorResponses.assertError(pool, 409, "INSUFFICIENT_POOL", "available");
        var bank = bankRows();
        var a = account(UUID.randomUUID());
        assertThat(send("POST", EXAMS, a, mutated(m -> exam(m).put("key", "isolamento-acervo")))
                        .statusCode())
                .isEqualTo(201);
        assertThat(bankRows()).isEqualTo(bank);
        assertThat(send("GET", "/api/v1/question-bank/catalog", null, null).body())
                .isEqualTo(catalog);
        var after = send("GET", "/api/v1/question-bank/questions", null, null).body();
        assertThat(after).isEqualTo(questions);
        assertThat(after).doesNotContain("acento indicativo de crase", "Fictícia", "exemplo-prefeitura");
        assertThat(send("POST", "/api/v1/attempts", visitor, poolProbe()).body())
                .isEqualTo(pool.body());
    }

    // --- Pacotes sintéticos --------------------------------------------------------------------------------------

    byte[] example() throws Exception {
        return Files.readAllBytes(SKILL.resolve("taken-exam-package.json"));
    }

    @SuppressWarnings("unchecked")
    byte[] mutated(Consumer<Map<String, Object>> change) throws Exception {
        Map<String, Object> m = json.readValue(example(), LinkedHashMap.class);
        change.accept(m);
        return json.writeValueAsBytes(m);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> exam(Map<String, Object> m) {
        return (Map<String, Object>) m.get("exam");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> question(Map<String, Object> m, int index) {
        return ((List<Map<String, Object>>) m.get("questions")).get(index);
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> subjects(Map<String, Object> m) {
        return (List<Map<String, Object>>) m.get("subjects");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> image(Map<String, Object> m) {
        return ((List<Map<String, Object>>) m.get("images")).getFirst();
    }

    static JsonNode subject(JsonNode diagnosis, String key) {
        for (var s : diagnosis.get("subjects")) if (s.get("key").asString().equals(key)) return s;
        throw new AssertionError("Assunto ausente: " + key);
    }

    static String poolProbe() {
        return "{\"commandId\":\"" + UUID.randomUUID()
                + "\",\"roleId\":\"assistente-administrativo\",\"disciplines\":[{\"disciplineId\":\"portugues\","
                + "\"quantity\":100,\"topicIds\":[]}]}";
    }

    // --- Estado gravado ------------------------------------------------------------------------------------------

    List<List<String>> rows() {
        return PRIVATE_TABLES.stream()
                .map(t -> jdbc.queryForList("select row_to_json(r)::text from " + t + " r order by 1", String.class))
                .toList();
    }

    List<List<String>> bankRows() {
        return List.of("qb_question", "qb_revision", "qb_decision", "qb_discipline", "qb_topic", "qb_role").stream()
                .map(t -> jdbc.queryForList("select row_to_json(r)::text from " + t + " r order by 1", String.class))
                .toList();
    }

    // --- Sessões --------------------------------------------------------------------------------------------------

    Browser account(UUID id) throws Exception {
        jdbc.update("insert into app_user(id,created_at) values (?,now()) on conflict do nothing", id);
        return browser(
                session(UsernamePasswordAuthenticationToken.authenticated(new UserPrincipal(id), null, List.of()))
                        .cookie());
    }

    Browser session(Authentication authentication) {
        var s = repository().createSession();
        s.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(authentication));
        repository().save(s);
        return new Browser("SESSION=" + s.getId(), null);
    }

    Browser browser(String cookie) throws Exception {
        var r = send("GET", "/api/v1/csrf", new Browser(cookie, null), null);
        return new Browser(
                cookie == null
                        ? r.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0]
                        : cookie,
                json.readTree(r.body()).get("token").asString());
    }

    Browser adminLogin() throws Exception {
        var visitor = browser(null);
        var login = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/admin/auth/login"))
                .timeout(Duration.ofSeconds(10))
                .header("Cookie", visitor.cookie())
                .header("X-CSRF-TOKEN", visitor.token())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(
                        "{\"username\":\"admin\",\"password\":\"" + ADMIN_PASSWORD + "\"}"))
                .build();
        var response = client.send(login, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(204);
        var cookie = response.headers().allValues("Set-Cookie").stream()
                .filter(c -> c.startsWith("SESSION="))
                .findFirst()
                .map(c -> c.split(";", 2)[0])
                .orElse(visitor.cookie());
        return browser(cookie);
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    SessionRepository<Session> repository() {
        return (SessionRepository) sessions;
    }

    // --- Transporte -----------------------------------------------------------------------------------------------

    HttpResponse<String> send(String method, String path, Browser b, Object body) throws Exception {
        var bytes = body == null
                ? null
                : body instanceof byte[] raw ? raw : body.toString().getBytes(StandardCharsets.UTF_8);
        return raw(method, path, b, bytes == null ? null : "application/json", Map.of(), bytes);
    }

    HttpResponse<String> raw(Browser b, String contentType, Map<String, String> headers, byte[] body) throws Exception {
        return raw("POST", EXAMS, b, contentType, headers, body);
    }

    HttpResponse<String> raw(
            String method, String path, Browser b, String contentType, Map<String, String> headers, byte[] body)
            throws Exception {
        var r = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(20))
                .method(
                        method,
                        body == null
                                ? HttpRequest.BodyPublishers.noBody()
                                : HttpRequest.BodyPublishers.ofByteArray(body));
        if (b != null && b.cookie() != null) r.header("Cookie", b.cookie());
        if (b != null && b.token() != null) r.header("X-CSRF-TOKEN", b.token());
        if (contentType != null) r.header("Content-Type", contentType);
        headers.forEach(r::header);
        var response = client.send(r.build(), HttpResponse.BodyHandlers.ofString());
        if (path.startsWith(EXAMS)) {
            assertThat(response.headers().firstValue("Cache-Control").orElse(""))
                    .as("no-store em %s %s (%s)", method, path, response.statusCode())
                    .contains("no-store");
            assertThat(response.headers().firstValue("Location")).isEmpty();
        }
        return response;
    }

    /** Corpo em chunks, sem Content-Length. */
    HttpResponse<String> chunked(Browser b, long size) throws Exception {
        var r = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + EXAMS))
                .timeout(Duration.ofSeconds(60))
                .header("Cookie", b.cookie())
                .header("X-CSRF-TOKEN", b.token())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofInputStream(() -> new InputStream() {
                    long remaining = size;

                    @Override
                    public int read() {
                        return remaining-- > 0 ? ' ' : -1;
                    }

                    @Override
                    public int read(byte[] target, int offset, int length) {
                        if (remaining <= 0) return -1;
                        int n = (int) Math.min(length, remaining);
                        Arrays.fill(target, offset, offset + n, (byte) ' ');
                        remaining -= n;
                        return n;
                    }
                }))
                .build();
        var response = client.send(r, HttpResponse.BodyHandlers.ofString());
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        return response;
    }

    /**
     * Declara um {@code Content-Length} acima do limite e não envia o corpo: a recusa precisa vir só do cabeçalho.
     * Socket bruto porque o cliente HTTP do JDK não permite declarar um tamanho diferente do corpo.
     */
    String declaredLength(Browser b, long length) throws Exception {
        try (var socket = new Socket("127.0.0.1", port)) {
            socket.setSoTimeout(10_000);
            var head = "POST " + EXAMS + " HTTP/1.1\r\nHost: 127.0.0.1:" + port + "\r\nCookie: " + b.cookie()
                    + "\r\nX-CSRF-TOKEN: " + b.token() + "\r\nContent-Type: application/json\r\nContent-Length: "
                    + length + "\r\nConnection: close\r\n\r\n";
            socket.getOutputStream().write(head.getBytes(StandardCharsets.US_ASCII));
            socket.getOutputStream().flush();
            var input = socket.getInputStream();
            var headers = new ByteArrayOutputStream();
            while (!headers.toString(StandardCharsets.ISO_8859_1).endsWith("\r\n\r\n")) {
                int next = input.read();
                if (next < 0) break;
                headers.write(next);
            }
            var text = headers.toString(StandardCharsets.ISO_8859_1);
            var lengthHeader = text.lines()
                    .filter(l -> l.toLowerCase(Locale.ROOT).startsWith("content-length:"))
                    .findFirst();
            String body;
            if (lengthHeader.isPresent()) {
                int n = Integer.parseInt(lengthHeader.get().substring(15).trim());
                body = new String(input.readNBytes(n), StandardCharsets.UTF_8);
            } else {
                var decoded = new ByteArrayOutputStream();
                while (true) {
                    var size = new StringBuilder();
                    for (int c = input.read(); c != '\n' && c >= 0; c = input.read())
                        if (c != '\r') size.append((char) c);
                    int n = Integer.parseInt(size.toString().trim(), 16);
                    if (n == 0) break;
                    decoded.write(input.readNBytes(n));
                    input.readNBytes(2);
                }
                body = decoded.toString(StandardCharsets.UTF_8);
            }
            return text.strip() + "\n\n" + body;
        }
    }

    // --- Contrato do openapi.yaml ---------------------------------------------------------------------------------

    /** O status está documentado para a operação e o corpo segue o schema fechado dela (ou é vazio). */
    @SuppressWarnings("unchecked")
    void conforms(HttpResponse<String> response, String path, String method, int status) throws Exception {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(status);
        Map<String, Object> api = new Yaml().load(Files.readString(Path.of("openapi.yaml")));
        var components = (Map<String, Object>) api.get("components");
        var operation = (Map<String, Object>)
                ((Map<String, Object>) ((Map<String, Object>) api.get("paths")).get(path)).get(method);
        assertThat(operation).as("%s %s no openapi", method, path).isNotNull();
        var definition =
                (Map<String, Object>) ((Map<String, Object>) operation.get("responses")).get(Integer.toString(status));
        assertThat(definition).as("%s %s %s documentado", method, path, status).isNotNull();
        if (definition.containsKey("$ref"))
            definition = (Map<String, Object>) ((Map<String, Object>) components.get("responses"))
                    .get(definition.get("$ref").toString().replace("#/components/responses/", ""));
        var content = (Map<String, Object>) definition.get("content");
        if (content == null) {
            assertThat(response.body()).isEmpty();
            return;
        }
        assertThat(response.headers().firstValue("Content-Type").orElse("")).startsWith("application/json");
        var schema = (Map<String, Object>) ((Map<String, Object>) content.get("application/json")).get("schema");
        var schemas = (Map<String, Object>) components.get("schemas");
        var violations = violations(json.readTree(response.body()), schema, schemas, "$");
        assertThat(violations)
                .as("%s %s %s: %s", method, path, status, response.body())
                .isEmpty();
    }

    @SuppressWarnings("unchecked")
    static List<String> violations(JsonNode value, Map<String, Object> schema, Map<String, Object> schemas, String at) {
        if (schema.containsKey("$ref"))
            return violations(
                    value,
                    (Map<String, Object>)
                            schemas.get(schema.get("$ref").toString().replace("#/components/schemas/", "")),
                    schemas,
                    at);
        if (schema.containsKey("oneOf")) {
            var matches = ((List<Map<String, Object>>) schema.get("oneOf"))
                    .stream()
                            .filter(s -> violations(value, s, schemas, at).isEmpty())
                            .count();
            return matches == 1 ? List.of() : List.of(at + ": " + matches + " alternativas de oneOf");
        }
        var found = new ArrayList<String>();
        if (schema.containsKey("const") && !scalar(value).equals(schema.get("const")))
            found.add(at + ": diferente de const");
        if (schema.containsKey("enum") && !((List<Object>) schema.get("enum")).contains(scalar(value)))
            found.add(at + ": fora do enum");
        var type = schema.get("type");
        if (type == null) return found;
        var types = type instanceof List<?> list ? list : List.of(type);
        if (value.isNull()) {
            if (!types.contains("null")) found.add(at + ": nulo");
            return found;
        }
        var kind = types.stream()
                .filter(t -> !t.equals("null"))
                .findFirst()
                .orElseThrow()
                .toString();
        switch (kind) {
            case "object" -> {
                if (!value.isObject()) return List.of(at + ": não é objeto");
                if (!Boolean.FALSE.equals(schema.get("additionalProperties"))) found.add(at + ": schema aberto");
                var properties = (Map<String, Object>) schema.getOrDefault("properties", Map.of());
                var required = (List<String>) schema.getOrDefault("required", List.of());
                for (var name : required) if (!value.has(name)) found.add(at + "." + name + ": ausente");
                for (var name : value.propertyNames())
                    if (!properties.containsKey(name)) found.add(at + "." + name + ": campo fora do schema");
                    else
                        found.addAll(violations(
                                value.get(name), (Map<String, Object>) properties.get(name), schemas, at + "." + name));
            }
            case "array" -> {
                if (!value.isArray()) return List.of(at + ": não é lista");
                int i = 0;
                for (var item : value)
                    found.addAll(
                            violations(item, (Map<String, Object>) schema.get("items"), schemas, at + "[" + i++ + "]"));
            }
            case "string" -> {
                if (!value.isString()) return List.of(at + ": não é texto");
                var text = value.asString();
                if (schema.containsKey("pattern")
                        && !text.matches(schema.get("pattern").toString())) found.add(at + ": fora do padrão");
                try {
                    switch (String.valueOf(schema.get("format"))) {
                        case "uuid" -> UUID.fromString(text);
                        case "date" -> java.time.LocalDate.parse(text);
                        case "date-time" -> Instant.parse(text);
                        default -> {}
                    }
                } catch (RuntimeException invalid) {
                    found.add(at + ": formato " + schema.get("format"));
                }
            }
            case "integer" -> {
                if (!value.isIntegralNumber()) found.add(at + ": não é inteiro");
            }
            case "number" -> {
                if (!value.isNumber()) found.add(at + ": não é número");
            }
            case "boolean" -> {
                if (!value.isBoolean()) found.add(at + ": não é booleano");
            }
            default -> found.add(at + ": tipo não coberto " + kind);
        }
        return found;
    }

    static Object scalar(JsonNode value) {
        if (value.isNull()) return null;
        if (value.isBoolean()) return value.asBoolean();
        if (value.isIntegralNumber()) return value.asInt();
        if (value.isString()) return value.asString();
        return value.toString();
    }
}
