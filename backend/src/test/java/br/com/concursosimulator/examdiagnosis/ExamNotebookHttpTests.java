package br.com.concursosimulator.examdiagnosis;

import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.domain.ExamImage;
import br.com.concursosimulator.identity.application.UserPrincipal;
import br.com.concursosimulator.shared.web.ErrorResponses;
import br.com.concursosimulator.support.TestPostgres;
import br.com.concursosimulator.support.TestPostgres.TestDatabase;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Consumer;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * HTTP real das questões de provas, do caderno, do diagnóstico consolidado e do plano (exam-diagnosis, grupo 7): cadeia
 * de segurança, posse (outro dono = inexistente, sem efeito), gabarito oculto enquanto pendente, idempotência da nova
 * tentativa, filtros e paginação, entradas do plano e contrato do {@code openapi.yaml} com {@code no-store}. Relógio
 * fixo; só o pacote sintético da skill e variações dele.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("local")
@Import(ExamNotebookHttpTests.FixedClock.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ExamNotebookHttpTests {
    static final TestDatabase PG = TestPostgres.newDatabase();
    static final Path SKILL = Path.of("..", "skills", "taken-exam-extraction", "examples");
    /** 12:00 em São Paulo (UTC−3): hoje é 2026-12-09. */
    static final Instant NOW = Instant.parse("2026-12-09T15:00:00Z");

    static final LocalDate TODAY = LocalDate.of(2026, 12, 9);
    static final String EXAMS = "/api/v1/me/taken-exams";
    static final String QUESTIONS = "/api/v1/me/exam-questions";
    static final String DIAGNOSIS = "/api/v1/me/exam-diagnosis";
    static final String PLAN = "/api/v1/me/exam-study-plan";
    /** Foto sintética da página 3 do exemplo da skill (questões 2 e 3; a 3 atravessa as páginas 3 e 4). */
    static final String IMAGE_SHA = "f0e33ab2ba55d38e134dbdafeeb7747d8b63ac3ec034ac4b20ce52be7fe27f48";

    static final String PAGE_2_SHA = "b06f221e25c370ea819f9d10f9b29a9c4e0638b41cff2428c68e9600ec955af2";
    static final List<String> PRIVATE_TABLES = List.of(
            "ed_exam", "ed_question", "ed_image", "ed_question_image", "ed_discipline", "ed_subject", "ed_retry");

    @TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", PG::getJdbcUrl);
        r.add("spring.datasource.username", PG::getUsername);
        r.add("spring.datasource.password", PG::getPassword);
    }

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    JdbcIndexedSessionRepository sessions;

    @Value("${local.server.port}")
    int port;

    final HttpClient client = HttpClient.newHttpClient();
    final JsonMapper json = JsonMapper.builder().build();

    record Browser(String cookie, String token) {}

    @Test
    @Order(1)
    void pendingQuestionsHideAnswerAndResolutionUntilTheRetryRevealsThem() throws Exception {
        var a = account();
        var examId = importExample(a, example());
        var report = send("GET", EXAMS + "/" + examId, a, null).body();

        var page = send("GET", QUESTIONS, a, null);
        conforms(page, QUESTIONS, "get", 200);
        var body = json.readTree(page.body());
        assertThat(body.get("total").asInt()).isEqualTo(5);
        assertThat(body.get("page").asInt()).isZero();
        assertThat(body.get("size").asInt()).isEqualTo(20);
        assertThat(body.get("items")).extracting(i -> i.get("number").asInt()).containsExactly(1, 2, 3, 4, 5);
        var wrong = item(body, 1);
        assertThat(wrong.get("examId").asString()).isEqualTo(examId);
        assertThat(wrong.get("outcome").asString()).isEqualTo("WRONG");
        assertThat(wrong.get("notebook").asString()).isEqualTo("PENDING");
        assertThat(wrong.get("marked").toString()).isEqualTo("[\"B\"]");
        assertThat(wrong.get("answer").isNull()).isTrue();
        assertThat(wrong.get("resolution").isNull()).isTrue();
        assertThat(wrong.get("subject").get("canonicalTopicId").asString()).isEqualTo("P10");
        assertThat(wrong.get("discipline").get("canonicalDisciplineId").asString())
                .isEqualTo("portugues");
        // Nada do gabarito nem da resolução vaza nas pendentes (questões 1, 3 e 4).
        for (int n : new int[] {1, 3, 4}) {
            assertThat(item(body, n).get("notebook").asString()).isEqualTo("PENDING");
            assertThat(item(body, n).get("answer").isNull()).isTrue();
            assertThat(item(body, n).get("resolution").isNull()).isTrue();
        }
        assertThat(page.body()).doesNotContain("Resolução gerada por IA");
        // Dupla marcação pendente: diz que a letra certa estava entre as marcadas, sem revelar qual é.
        var doubleMark = item(body, 3);
        assertThat(doubleMark.get("outcome").asString()).isEqualTo("ANNULLED_MULTIPLE_MARK");
        assertThat(doubleMark.get("markedIncludesKey").asBoolean()).isTrue();
        assertThat(doubleMark.get("answer").isNull()).isTrue();
        for (int n : new int[] {1, 2, 4, 5})
            assertThat(item(body, n).get("markedIncludesKey").isNull()).isTrue();
        // Fora do caderno, o gabarito aparece desde o início; anulada pela banca sem letra.
        assertThat(item(body, 2).get("notebook").asString()).isEqualTo("NOT_IN_NOTEBOOK");
        assertThat(item(body, 2).get("answer").toString()).isEqualTo("{\"letter\":\"B\",\"voided\":false}");
        assertThat(item(body, 5).get("answer").toString()).isEqualTo("{\"letter\":null,\"voided\":true}");
        // Fotos das páginas de origem aparecem também nas pendentes: são a prova com as marcações, não o gabarito.
        assertThat(item(body, 3).get("statement").asString()).contains("[Figura: gráfico de barras");
        assertThat(item(body, 3).get("sourcePages").toString()).isEqualTo("[3,4]");
        assertThat(item(body, 3).get("photos").toString())
                .isEqualTo("[{\"page\":3,\"sha256\":\"" + IMAGE_SHA
                        + "\",\"description\":\"Foto da página 3 da prova\"}]");
        assertThat(wrong.get("sourcePages").toString()).isEqualTo("[2]");
        assertThat(wrong.get("photos").get(0).get("sha256").asString()).isEqualTo(PAGE_2_SHA);
        // Questões 4 e 5 (página 4) não têm foto: sem fonte para conferir.
        for (int n : new int[] {4, 5}) {
            assertThat(item(body, n).get("sourcePages").toString()).isEqualTo("[4]");
            assertThat(item(body, n).get("photos")).isEmpty();
        }
        var qid = wrong.get("id").asString();
        var single = send("GET", QUESTIONS + "/" + qid, a, null);
        conforms(single, QUESTIONS + "/{questionId}", "get", 200);
        assertThat(json.readTree(single.body())).isEqualTo(wrong);

        // Errar de novo: vê a letra correta e a resolução, e continua pendente.
        var miss = UUID.randomUUID();
        var first = send("POST", retries(qid), a, retry(miss, "C"));
        conforms(first, QUESTIONS + "/{questionId}/retries", "post", 201);
        var outcome = json.readTree(first.body());
        assertThat(outcome.get("correct").asBoolean()).isFalse();
        assertThat(outcome.get("correctLetter").asString()).isEqualTo("A");
        assertThat(outcome.get("chosenLetter").asString()).isEqualTo("C");
        assertThat(outcome.get("resolution").asString()).startsWith("Resolução gerada por IA");
        assertThat(outcome.get("notebook").asString()).isEqualTo("PENDING");
        assertThat(outcome.get("replayed").asBoolean()).isFalse();
        assertThat(outcome.get("answeredAt").asString()).isEqualTo(NOW.toString());
        var stillPending =
                json.readTree(send("GET", QUESTIONS + "/" + qid, a, null).body());
        assertThat(stillPending.get("answer").isNull()).isTrue();
        assertThat(stillPending.get("resolution").isNull()).isTrue();
        assertThat(stillPending.get("retryCount").asInt()).isEqualTo(1);

        // Acertar: resolvida, e a questão passa a mostrar gabarito e resolução.
        var hit = send("POST", retries(qid), a, retry(UUID.randomUUID(), "A"));
        conforms(hit, QUESTIONS + "/{questionId}/retries", "post", 201);
        assertThat(json.readTree(hit.body()).get("correct").asBoolean()).isTrue();
        assertThat(json.readTree(hit.body()).get("notebook").asString()).isEqualTo("RESOLVED");
        var resolved = json.readTree(send("GET", QUESTIONS + "/" + qid, a, null).body());
        assertThat(resolved.get("notebook").asString()).isEqualTo("RESOLVED");
        assertThat(resolved.get("answer").toString()).isEqualTo("{\"letter\":\"A\",\"voided\":false}");
        assertThat(resolved.get("resolution").asString()).startsWith("Resolução gerada por IA");
        assertThat(resolved.get("outcome").asString()).isEqualTo("WRONG");
        assertThat(resolved.get("retryCount").asInt()).isEqualTo(2);

        // Reenvio da mesma operação: resultado original, sem segunda gravação.
        var before = rows();
        var replay = send("POST", retries(qid), a, retry(miss, "C"));
        conforms(replay, QUESTIONS + "/{questionId}/retries", "post", 200);
        var replayed = json.readTree(replay.body());
        assertThat(replayed.get("replayed").asBoolean()).isTrue();
        for (var field : List.of("questionId", "operationId", "chosenLetter", "correct", "correctLetter", "resolution"))
            assertThat(replayed.get(field)).as(field).isEqualTo(outcome.get(field));
        assertThat(replayed.get("notebook").asString()).isEqualTo("RESOLVED");
        // Mesma operação com outra letra ou em outra questão: 409, nada gravado.
        var conflict = send("POST", retries(qid), a, retry(miss, "A"));
        ErrorResponses.assertError(conflict, 409, "CONFLICT");
        conforms(conflict, QUESTIONS + "/{questionId}/retries", "post", 409);
        ErrorResponses.assertError(
                send("POST", retries(item(body, 4).get("id").asString()), a, retry(miss, "C")), 409, "CONFLICT");
        // Anulada pela banca: 409; letra fora das alternativas: 400.
        var voided = send("POST", retries(item(body, 5).get("id").asString()), a, retry(UUID.randomUUID(), "A"));
        ErrorResponses.assertError(voided, 409, "QUESTION_VOIDED");
        conforms(voided, QUESTIONS + "/{questionId}/retries", "post", 409);
        assertThat(rows()).isEqualTo(before);

        // A prova original continua com o resultado da folha; só o caderno muda.
        var after = json.readTree(send("GET", EXAMS + "/" + examId, a, null).body());
        var original = json.readTree(report);
        assertThat(after.get("exam").get("counts"))
                .isEqualTo(original.get("exam").get("counts"));
        assertThat(after.get("diagnosis").get("totals"))
                .isEqualTo(original.get("diagnosis").get("totals"));
        assertThat(after.get("exam").get("pending").asInt()).isEqualTo(2);
    }

    @Test
    @Order(2)
    void invalidRetryBodiesAre400Or415AndWriteNothing() throws Exception {
        var a = account();
        importExample(a, example());
        var qid = questionId(a, 1);
        var before = rows();
        var op = UUID.randomUUID().toString();
        for (var invalid : List.of(
                "{\"operationId\":\"" + op + "\",\"chosenLetter\":\"E\"}",
                "{\"operationId\":\"" + op + "\",\"chosenLetter\":\"a\"}",
                "{\"operationId\":\"" + op + "\",\"chosenLetter\":\"AB\"}",
                "{\"operationId\":\"" + op + "\",\"chosenLetter\":null}",
                "{\"operationId\":\"" + op + "\"}",
                "{\"chosenLetter\":\"A\"}",
                "{\"operationId\":\"not-a-uuid\",\"chosenLetter\":\"A\"}",
                "{\"operationId\":\"" + op + "\",\"chosenLetter\":\"A\",\"correct\":true}",
                "{\"operationId\":\"" + op + "\",\"chosenLetter\":\"A\"} []",
                "[]",
                "")) {
            var r = send("POST", retries(qid), a, invalid);
            ErrorResponses.assertError(r, 400, "INVALID_REQUEST");
            conforms(r, QUESTIONS + "/{questionId}/retries", "post", 400);
        }
        var media = raw("POST", retries(qid), a, "text/plain", retry(UUID.randomUUID(), "A"));
        ErrorResponses.assertError(media, 415, "UNSUPPORTED_MEDIA_TYPE");
        conforms(media, QUESTIONS + "/{questionId}/retries", "post", 415);
        for (var query : List.of("?x=1", "?operationId=" + op))
            ErrorResponses.assertError(
                    send("POST", retries(qid) + query, a, retry(UUID.randomUUID(), "A")), 400, "INVALID_REQUEST");
        for (var id : List.of("not-a-uuid", "1-1-1-1-1", UUID.randomUUID() + "0"))
            ErrorResponses.assertError(
                    send("POST", retries(id), a, retry(UUID.randomUUID(), "A")), 400, "INVALID_REQUEST");
        assertThat(rows()).isEqualTo(before);
    }

    @Test
    @Order(3)
    void imagesAndQuestionsOfAnotherOwnerAre404WithoutEffect() throws Exception {
        var owner = account();
        importExample(owner, example());
        var chart = questionId(owner, 3);
        var image = send("GET", image(chart, IMAGE_SHA), owner, null);
        conforms(image, QUESTIONS + "/{questionId}/images/{sha256}", "get", 200);
        var content = json.readTree(image.body());
        assertThat(content.get("mediaType").asString()).isEqualTo("image/png");
        assertThat(content.get("description").asString()).isEqualTo("Foto da página 3 da prova");
        var bytes = Base64.getDecoder().decode(content.get("base64").asString());
        assertThat(ExamImage.sha256Of(bytes)).isEqualTo(IMAGE_SHA);

        // A mesma foto serve à questão 2, da mesma página.
        assertThat(send("GET", image(questionId(owner, 2), IMAGE_SHA), owner, null)
                        .statusCode())
                .isEqualTo(200);
        // A foto existe na prova, mas a questão 1 (página 2) não está ligada a ela; a 4 (página 4) não tem foto.
        ErrorResponses.assertError(send("GET", image(questionId(owner, 4), IMAGE_SHA), owner, null), 404, "NOT_FOUND");
        var unrelated = send("GET", image(questionId(owner, 1), IMAGE_SHA), owner, null);
        ErrorResponses.assertError(unrelated, 404, "NOT_FOUND");
        conforms(unrelated, QUESTIONS + "/{questionId}/images/{sha256}", "get", 404);
        ErrorResponses.assertError(send("GET", image(chart, "0".repeat(64)), owner, null), 404, "NOT_FOUND");
        for (var sha : List.of(IMAGE_SHA.toUpperCase(Locale.ROOT), "abc", IMAGE_SHA + "0"))
            ErrorResponses.assertError(send("GET", image(chart, sha), owner, null), 400, "INVALID_REQUEST");

        // Outra conta com o mesmo pacote tem as próprias cópias e não lê as do dono.
        var other = account();
        importExample(other, example());
        var before = rows();
        var absentImage = send("GET", image(UUID.randomUUID().toString(), IMAGE_SHA), other, null)
                .body();
        var hiddenImage = send("GET", image(chart, IMAGE_SHA), other, null);
        ErrorResponses.assertError(hiddenImage, 404, "NOT_FOUND");
        assertThat(hiddenImage.body()).isEqualTo(absentImage);
        var absent = send("GET", QUESTIONS + "/" + UUID.randomUUID(), other, null);
        var hidden = send("GET", QUESTIONS + "/" + chart, other, null);
        ErrorResponses.assertError(hidden, 404, "NOT_FOUND");
        conforms(hidden, QUESTIONS + "/{questionId}", "get", 404);
        assertThat(hidden.body()).isEqualTo(absent.body());
        var ownerWrong = questionId(owner, 1);
        var foreignRetry = send("POST", retries(ownerWrong), other, retry(UUID.randomUUID(), "A"));
        ErrorResponses.assertError(foreignRetry, 404, "NOT_FOUND");
        conforms(foreignRetry, QUESTIONS + "/{questionId}/retries", "post", 404);
        ErrorResponses.assertError(
                send("POST", retries(UUID.randomUUID().toString()), other, retry(UUID.randomUUID(), "A")),
                404,
                "NOT_FOUND");
        // A outra conta só vê as próprias questões, mesmo filtrando pela prova do dono.
        var ownerExam = json.readTree(
                        send("GET", QUESTIONS + "/" + chart, owner, null).body())
                .get("examId")
                .asString();
        var filtered = json.readTree(
                send("GET", QUESTIONS + "?examId=" + ownerExam, other, null).body());
        assertThat(filtered.get("total").asInt()).isZero();
        assertThat(json.readTree(send("GET", QUESTIONS, other, null).body()).get("items"))
                .allSatisfy(i -> assertThat(i.get("examId").asString()).isNotEqualTo(ownerExam));
        assertThat(rows()).isEqualTo(before);
        assertThat(json.readTree(send("GET", QUESTIONS + "/" + ownerWrong, owner, null)
                                .body())
                        .get("retryCount")
                        .asInt())
                .isZero();
    }

    @Test
    @Order(4)
    void filtersCrossExamsAndPaginationRespectsTheLimits() throws Exception {
        var a = account();
        var first = importExample(a, example());
        var second = importExample(a, mutated(m -> exam(m).put("key", "segunda-prova-sintetica")));
        assertThat(total(a, "")).isEqualTo(10);
        // Assunto canônico P10 (crase): uma questão de cada prova, com a prova de origem.
        var p10 = json.readTree(send("GET", QUESTIONS + "?topicId=P10", a, null).body());
        assertThat(p10.get("items"))
                .extracting(i -> i.get("examId").asString())
                .containsExactlyInAnyOrder(first, second);
        assertThat(total(a, "?examId=" + first)).isEqualTo(5);
        assertThat(total(a, "?disciplineKey=matematica")).isEqualTo(6);
        assertThat(total(a, "?subjectKey=porcentagem")).isEqualTo(4);
        assertThat(total(a, "?subjectKey=porcentagem&examId=" + second)).isEqualTo(2);
        assertThat(total(a, "?disciplineKey=inexistente")).isZero();
        assertThat(total(a, "?outcome=WRONG")).isEqualTo(2);
        assertThat(total(a, "?outcome=VOIDED_BY_BOARD")).isEqualTo(2);
        assertThat(total(a, "?notebook=PENDING")).isEqualTo(6);
        assertThat(total(a, "?notebook=NOT_IN_NOTEBOOK")).isEqualTo(4);
        assertThat(total(a, "?notebook=RESOLVED")).isZero();
        var wrong = json.readTree(send("GET", QUESTIONS + "?outcome=WRONG&examId=" + first, a, null)
                        .body())
                .get("items")
                .get(0)
                .get("id")
                .asString();
        assertThat(send("POST", retries(wrong), a, retry(UUID.randomUUID(), "A"))
                        .statusCode())
                .isEqualTo(201);
        assertThat(total(a, "?notebook=PENDING")).isEqualTo(5);
        assertThat(total(a, "?notebook=RESOLVED&topicId=P10")).isEqualTo(1);
        assertThat(total(a, "?notebook=RESOLVED&topicId=P10&examId=" + second)).isZero();

        // Paginação.
        var seen = new HashSet<String>();
        for (int p = 0; p < 4; p++) {
            var r = send("GET", QUESTIONS + "?size=3&page=" + p, a, null);
            conforms(r, QUESTIONS, "get", 200);
            var items = json.readTree(r.body()).get("items");
            assertThat(items).hasSize(p < 3 ? 3 : 1);
            for (var i : items) seen.add(i.get("id").asString());
        }
        assertThat(seen).hasSize(10);
        assertThat(json.readTree(send("GET", QUESTIONS + "?size=3&page=4", a, null)
                                .body())
                        .get("items"))
                .isEmpty();
        var max = json.readTree(send("GET", QUESTIONS + "?size=50", a, null).body());
        assertThat(max.get("size").asInt()).isEqualTo(50);
        assertThat(max.get("items")).hasSize(10);
        for (var query : List.of(
                "?size=51",
                "?size=0",
                "?size=-1",
                "?page=-1",
                "?page=x",
                "?size=1.5",
                "?size=",
                "?page=1&page=2",
                "?topicId=X99",
                "?topicId=p10",
                "?outcome=wrong",
                "?outcome=CORRETA",
                "?notebook=OPEN",
                "?examId=not-a-uuid",
                "?disciplineKey=Matematica",
                "?subjectKey=" + "a".repeat(65),
                "?ownerId=" + UUID.randomUUID(),
                "?x=1")) {
            var r = send("GET", QUESTIONS + query, a, null);
            ErrorResponses.assertError(r, 400, "INVALID_REQUEST");
            conforms(r, QUESTIONS, "get", 400);
        }
        for (var path : List.of(QUESTIONS + "/" + wrong, image(wrong, IMAGE_SHA), DIAGNOSIS))
            ErrorResponses.assertError(send("GET", path + "?x=1", a, null), 400, "INVALID_REQUEST");
        ErrorResponses.assertError(send("GET", QUESTIONS + "/not-a-uuid", a, null), 400, "INVALID_REQUEST");
    }

    @Test
    @Order(5)
    void overviewConsolidatesOnlyTheOwnersExamsAndTheNotebookProgress() throws Exception {
        var a = account();
        var empty = send("GET", DIAGNOSIS, a, null);
        conforms(empty, DIAGNOSIS, "get", 200);
        var zero = json.readTree(empty.body());
        assertThat(zero.get("diagnosis").get("examCount").asInt()).isZero();
        assertThat(zero.get("diagnosis").get("subjects")).isEmpty();
        assertThat(zero.get("notebook").toString()).isEqualTo("{\"pending\":0,\"resolved\":0,\"subjects\":[]}");

        importExample(a, example());
        importExample(a, mutated(m -> exam(m).put("key", "segunda-prova-consolidada")));
        var crase = json.readTree(
                        send("GET", QUESTIONS + "?topicId=P10", a, null).body())
                .get("items");
        for (var q : crase)
            assertThat(send("POST", retries(q.get("id").asString()), a, retry(UUID.randomUUID(), "A"))
                            .statusCode())
                    .isEqualTo(201);
        var other = account();
        importExample(other, example());

        var r = send("GET", DIAGNOSIS, a, null);
        conforms(r, DIAGNOSIS, "get", 200);
        var overview = json.readTree(r.body());
        var diagnosis = overview.get("diagnosis");
        assertThat(diagnosis.get("examCount").asInt()).isEqualTo(2);
        assertThat(diagnosis.get("totals").get("wrong").asInt()).isEqualTo(2);
        assertThat(diagnosis.get("pending").asInt()).isEqualTo(4);
        assertThat(TakenExamHttpTests.subject(diagnosis, "crase")
                        .get("examCount")
                        .asInt())
                .isEqualTo(2);
        assertThat(TakenExamHttpTests.subject(diagnosis, "crase").get("pending").asInt())
                .isZero();
        var notebook = overview.get("notebook");
        assertThat(notebook.get("pending").asInt()).isEqualTo(4);
        assertThat(notebook.get("resolved").asInt()).isEqualTo(2);
        // Mesma prioridade do diagnóstico (D6): os três empatam em proporção e quantidade; desempata a chave asc.
        assertThat(notebook.get("subjects").toString())
                .isEqualTo("[{\"key\":\"crase\",\"pending\":0,\"resolved\":2},"
                        + "{\"key\":\"graficos\",\"pending\":2,\"resolved\":0},"
                        + "{\"key\":\"lei-organica\",\"pending\":2,\"resolved\":0}]");
        assertThat(notebook.get("subjects").valueStream().map(s -> s.get("key").asString()))
                .containsExactlyElementsOf(diagnosis
                        .get("prioritySubjectKeys")
                        .valueStream()
                        .map(k -> k.asString())
                        .toList());
        // A outra conta só vê a própria prova, sem as tentativas do dono.
        var others = json.readTree(send("GET", DIAGNOSIS, other, null).body());
        assertThat(others.get("diagnosis").get("examCount").asInt()).isEqualTo(1);
        assertThat(others.get("notebook").get("resolved").asInt()).isZero();
        assertThat(others.get("notebook").get("pending").asInt()).isEqualTo(3);
    }

    @Test
    @Order(6)
    void planIsDeterministicWithTheFixedClockAndNoExamDataIs409() throws Exception {
        var a = account();
        var none = send("GET", plan(TODAY.plusDays(6), 360), a, null);
        ErrorResponses.assertError(none, 409, "NO_EXAM_DATA");
        conforms(none, PLAN, "get", 409);

        importExample(a, example());
        var before = rows();
        var r = send("GET", plan(TODAY.plusDays(6), 360), a, null);
        conforms(r, PLAN, "get", 200);
        var body = json.readTree(r.body());
        assertThat(body.get("policy").asString()).isEqualTo("exam-study-plan/v1");
        assertThat(body.get("today").asString()).isEqualTo("2026-12-09");
        assertThat(body.get("examDate").asString()).isEqualTo("2026-12-15");
        assertThat(body.get("horizon").asInt()).isEqualTo(6);
        var days = body.get("days");
        assertThat(days).hasSize(6);
        assertThat(days.get(0).get("date").asString()).isEqualTo("2026-12-09");
        assertThat(days)
                .extracting(d -> d.get("kind").asString())
                .containsExactly("STUDY", "STUDY", "STUDY", "STUDY", "MOCK_EXAM", "LIGHT_REVIEW");
        assertThat(days).allSatisfy(d -> assertThat(d.get("minutes").asInt()).isBetween(1, 360));
        var mock = days.get(4).get("items").get(0).get("mock");
        assertThat(mock.get("roleId").asString()).isEqualTo("assistente-administrativo");
        assertThat(mock.get("topicIds").toString()).doesNotContain("null");
        var subjects = body.get("subjects");
        assertThat(subjects).hasSize(4);
        assertThat(subjects.get(0).get("rank").asInt()).isEqualTo(1);
        assertThat(subjects)
                .allSatisfy(s -> assertThat(s.get("priority").asString()).matches("[0-9]+\\.[0-9]{3}"));
        var porcentagem = subjects.findValues("key").stream()
                .map(JsonNode::asString)
                .toList()
                .indexOf("porcentagem");
        assertThat(subjects.get(porcentagem).get("class").asString()).isEqualTo("MAINTENANCE");
        // Assunto sem canônico nunca recebe aula, prática nem simulado.
        for (var day : days)
            for (var i : day.get("items"))
                if ("lei-organica".equals(i.get("subjectKey").asString(null)))
                    assertThat(i.get("activity").asString()).isNotIn("LESSON", "PRACTICE", "MOCK_EXAM");
        // Mesmas entradas, mesmo plano; nada é gravado.
        assertThat(send("GET", plan(TODAY.plusDays(6), 360), a, null).body()).isEqualTo(r.body());
        assertThat(rows()).isEqualTo(before);
        // Prova amanhã: um único dia de revisão leve, até 60 minutos.
        var tomorrow =
                json.readTree(send("GET", plan(TODAY.plusDays(1), 720), a, null).body());
        assertThat(tomorrow.get("days")).hasSize(1);
        assertThat(tomorrow.get("days").get(0).get("kind").asString()).isEqualTo("LIGHT_REVIEW");
        assertThat(tomorrow.get("days").get(0).get("minutes").asInt()).isLessThanOrEqualTo(60);
        conforms(send("GET", plan(TODAY.plusDays(180), 30), a, null), PLAN, "get", 200);
    }

    @Test
    @Order(7)
    void invalidPlanInputsAre400() throws Exception {
        var a = account();
        importExample(a, example());
        var queries = new ArrayList<String>();
        for (var date : List.of(TODAY.minusDays(1), TODAY, TODAY.plusDays(181)))
            queries.add("?examDate=" + date + "&minutesPerDay=60");
        for (var minutes : List.of("0", "15", "29", "40", "735", "750", "-30", "6h", "360.0", "", "99999999999"))
            queries.add("?examDate=" + TODAY.plusDays(7) + "&minutesPerDay=" + minutes);
        for (var date : List.of("2026-12-9", "2026-02-30", "16/12/2026", "amanha", "2026-12-16T00:00", ""))
            queries.add("?examDate=" + URLEncoder.encode(date, StandardCharsets.UTF_8) + "&minutesPerDay=60");
        queries.add("?examDate=" + TODAY.plusDays(7));
        queries.add("?minutesPerDay=60");
        queries.add("");
        queries.add("?examDate=" + TODAY.plusDays(7) + "&minutesPerDay=60&minutesPerDay=90");
        queries.add("?examDate=" + TODAY.plusDays(7) + "&minutesPerDay=60&roleId=assistente-administrativo");
        for (var query : queries) {
            var r = send("GET", PLAN + query, a, null);
            ErrorResponses.assertError(r, 400, "INVALID_REQUEST");
            conforms(r, PLAN, "get", 400);
        }
    }

    @Test
    @Order(8)
    void visitorsGet401AndRetryWithoutCsrfGets403WithoutWriting() throws Exception {
        var owner = account();
        importExample(owner, example());
        var qid = questionId(owner, 1);
        var before = rows();
        var guest = browser(null);
        for (var visitor : List.of(new Browser(null, null), guest)) {
            for (var path : List.of(
                    QUESTIONS, QUESTIONS + "/" + qid, image(qid, IMAGE_SHA), DIAGNOSIS, plan(TODAY.plusDays(7), 60))) {
                var r = send("GET", path, visitor, null);
                ErrorResponses.assertError(r, 401, "UNAUTHENTICATED");
            }
        }
        // Visitante com sessão e token CSRF válido: 401 antes do controller.
        var guestRetry = send("POST", retries(qid), guest, retry(UUID.randomUUID(), "A"));
        ErrorResponses.assertError(guestRetry, 401, "UNAUTHENTICATED");
        conforms(guestRetry, QUESTIONS + "/{questionId}/retries", "post", 401);
        // Sem sessão nem token, o CSRF recusa antes da autorização.
        ErrorResponses.assertError(
                send("POST", retries(qid), new Browser(null, null), retry(UUID.randomUUID(), "A")), 403, "FORBIDDEN");
        // Conta sem token CSRF ou com token inválido: 403, nada gravado.
        for (var token : Arrays.asList(null, "invalid-csrf-token")) {
            var r = send("POST", retries(qid), new Browser(owner.cookie(), token), retry(UUID.randomUUID(), "A"));
            ErrorResponses.assertError(r, 403, "FORBIDDEN");
            conforms(r, QUESTIONS + "/{questionId}/retries", "post", 403);
        }
        // Principal inválido na sessão: 401.
        var invalid = browser(session(UsernamePasswordAuthenticationToken.authenticated("invalid", null, List.of())));
        ErrorResponses.assertError(
                send("POST", retries(qid), invalid, retry(UUID.randomUUID(), "A")), 401, "UNAUTHENTICATED");
        ErrorResponses.assertError(send("GET", DIAGNOSIS, invalid, null), 401, "UNAUTHENTICATED");
        assertThat(rows()).isEqualTo(before);
    }

    // --- Dados e caminhos --------------------------------------------------------------------------------------------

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

    String importExample(Browser b, byte[] pkg) throws Exception {
        var r = send("POST", EXAMS, b, pkg);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return json.readTree(r.body()).get("exam").get("id").asString();
    }

    /** ID da questão de número {@code number} na prova importada mais recente da conta. */
    String questionId(Browser b, int number) throws Exception {
        var items = json.readTree(send("GET", QUESTIONS + "?size=50", b, null).body())
                .get("items");
        for (var i : items)
            if (i.get("number").asInt() == number) return i.get("id").asString();
        throw new AssertionError("Questão ausente: " + number);
    }

    int total(Browser b, String query) throws Exception {
        var r = send("GET", QUESTIONS + query, b, null);
        conforms(r, QUESTIONS, "get", 200);
        return json.readTree(r.body()).get("total").asInt();
    }

    static JsonNode item(JsonNode page, int number) {
        for (var i : page.get("items")) if (i.get("number").asInt() == number) return i;
        throw new AssertionError("Questão ausente: " + number);
    }

    static String retries(String questionId) {
        return QUESTIONS + "/" + questionId + "/retries";
    }

    static String image(String questionId, String sha) {
        return QUESTIONS + "/" + questionId + "/images/" + sha;
    }

    static String plan(LocalDate examDate, int minutes) {
        return PLAN + "?examDate=" + examDate + "&minutesPerDay=" + minutes;
    }

    static String retry(UUID operationId, String letter) {
        return "{\"operationId\":\"" + operationId + "\",\"chosenLetter\":\"" + letter + "\"}";
    }

    List<List<String>> rows() {
        return PRIVATE_TABLES.stream()
                .map(t -> jdbc.queryForList("select row_to_json(r)::text from " + t + " r order by 1", String.class))
                .toList();
    }

    // --- Sessões e transporte ----------------------------------------------------------------------------------------

    Browser account() throws Exception {
        var id = UUID.randomUUID();
        jdbc.update("insert into app_user(id,created_at) values (?,now())", id);
        return browser(
                session(UsernamePasswordAuthenticationToken.authenticated(new UserPrincipal(id), null, List.of())));
    }

    String session(org.springframework.security.core.Authentication authentication) {
        var s = repository().createSession();
        s.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(authentication));
        repository().save(s);
        return "SESSION=" + s.getId();
    }

    Browser browser(String cookie) throws Exception {
        var r = send("GET", "/api/v1/csrf", new Browser(cookie, null), null);
        return new Browser(
                cookie == null
                        ? r.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0]
                        : cookie,
                json.readTree(r.body()).get("token").asString());
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    SessionRepository<Session> repository() {
        return (SessionRepository) sessions;
    }

    HttpResponse<String> send(String method, String path, Browser b, Object body) throws Exception {
        return raw(method, path, b, body == null ? null : "application/json", body);
    }

    HttpResponse<String> raw(String method, String path, Browser b, String contentType, Object body) throws Exception {
        var bytes = body == null
                ? null
                : body instanceof byte[] raw ? raw : body.toString().getBytes(StandardCharsets.UTF_8);
        var r = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(20))
                .method(
                        method,
                        bytes == null
                                ? HttpRequest.BodyPublishers.noBody()
                                : HttpRequest.BodyPublishers.ofByteArray(bytes));
        if (b != null && b.cookie() != null) r.header("Cookie", b.cookie());
        if (b != null && b.token() != null) r.header("X-CSRF-TOKEN", b.token());
        if (contentType != null) r.header("Content-Type", contentType);
        var response = client.send(r.build(), HttpResponse.BodyHandlers.ofString());
        if (path.startsWith("/api/v1/me/")) {
            assertThat(response.headers().firstValue("Cache-Control").orElse(""))
                    .as("no-store em %s %s (%s)", method, path, response.statusCode())
                    .contains("no-store");
            assertThat(response.headers().firstValue("Location")).isEmpty();
        }
        return response;
    }

    /** O status está documentado para a operação e o corpo segue o schema fechado dela (mesmo verificador do grupo 6). */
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
        var violations = TakenExamHttpTests.violations(json.readTree(response.body()), schema, schemas, "$");
        assertThat(violations)
                .as("%s %s %s: %s", method, path, status, response.body())
                .isEmpty();
    }
}
