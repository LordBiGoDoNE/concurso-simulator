package br.com.concursosimulator.examdiagnosis;

import br.com.concursosimulator.ConcursoSimulatorApplication;
import br.com.concursosimulator.identity.application.UserPrincipal;
import br.com.concursosimulator.questionbank.QuestionFixtures;
import br.com.concursosimulator.questionbank.application.ApplyQuestionCandidatesUseCase;
import br.com.concursosimulator.questionbank.application.DecideQuestionUseCase;
import br.com.concursosimulator.questionbank.application.port.QuestionStore;
import br.com.concursosimulator.questionbank.domain.*;
import br.com.concursosimulator.support.TestPostgres;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.time.Instant;
import java.util.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;

/**
 * Fixture de navegador de Minhas provas (exam-diagnosis 10.3), somente teste e nunca no bootJar: PostgreSQL efêmero,
 * API real nas portas 19184 (API) e 19185 (controle) para a UI em 5384, sem Google. O controle {@code GET /fixture}
 * cria duas contas novas e devolve uma sessão de cada; {@code GET /ready} (204, sem efeitos) só responde
 * depois do seed e serve de prontidão ao Playwright; o acervo sintético tem questões de simulado e de prática de
 * M07 e P10, os assuntos canônicos com erro no pacote de exemplo da skill. Nenhum dado real.
 */
public final class ExamDiagnosisBrowserFixture {
    static final int UI_PORT = 5384, API_PORT = 19184, CONTROL_PORT = 19185;

    public static void main(String[] args) throws Exception {
        var pg = new PostgreSQLContainer(TestPostgres.IMAGE);
        pg.start();
        ConfigurableApplicationContext app = null;
        HttpServer control = null;
        try {
            app = new SpringApplicationBuilder(ConcursoSimulatorApplication.class)
                    .run(
                            "--spring.profiles.active=local",
                            "--server.port=" + API_PORT,
                            "--server.address=127.0.0.1",
                            "--spring.datasource.url=" + pg.getJdbcUrl(),
                            "--spring.datasource.username=" + pg.getUsername(),
                            "--spring.datasource.password=" + pg.getPassword(),
                            "--app.cors-origins=http://127.0.0.1:" + UI_PORT,
                            "--spring.session.timeout=30m",
                            "--app.google.enabled=false");
            seed(app.getBean(QuestionStore.class));
            var repository = repository(app);
            var jdbc = app.getBean(JdbcTemplate.class);
            var json = JsonMapper.builder().build();
            control = HttpServer.create(new InetSocketAddress("127.0.0.1", CONTROL_PORT), 0);
            // Prontidão do Playwright: o controle só sobe depois do seed, e /ready não cria contas nem sessões.
            control.createContext("/ready", exchange -> {
                exchange.sendResponseHeaders(exchange.getRequestMethod().equals("GET") ? 204 : 405, -1);
                exchange.close();
            });
            control.createContext("/fixture", exchange -> {
                if (!exchange.getRequestMethod().equals("GET")) {
                    exchange.sendResponseHeaders(405, -1);
                    exchange.close();
                    return;
                }
                var id = UUID.randomUUID();
                var other = UUID.randomUUID();
                jdbc.update("insert into app_user(id) values (?)", id);
                jdbc.update("insert into app_user(id) values (?)", other);
                var bytes = json.writeValueAsBytes(
                        Map.of("cookie", session(repository, id), "otherCookie", session(repository, other)));
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
                exchange.close();
            });
            control.start();
        } catch (Exception failure) {
            if (control != null) control.stop(0);
            if (app != null) app.close();
            pg.stop();
            throw failure;
        }
        var running = app;
        var server = control;
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            server.stop(0);
            running.close();
            pg.stop();
        }));
        System.out.println("EXAM_DIAGNOSIS_READY: UI " + UI_PORT + " / API " + API_PORT + " / fixture " + CONTROL_PORT
                + " / PostgreSQL efêmero");
        new java.util.concurrent.CountDownLatch(1).await();
    }

    /** 12 questões de simulado e 6 de prática de aula para M07 e P10, nos dois cargos, aprovadas no banco efêmero. */
    static void seed(QuestionStore store) {
        var candidates = new ArrayList<ApplyQuestionCandidatesUseCase.Candidate>();
        for (var topic : List.of(Topic.M07, Topic.P10))
            for (int i = 1; i <= 18; i++) {
                boolean practice = i > 12;
                var fixture = QuestionFixtures.content(
                        "Questão sintética de " + topic.name() + " número " + i + " para Minhas provas.");
                var content = new QuestionContent(
                        fixture.statement(),
                        fixture.alternatives(),
                        fixture.correctAlternativeId(),
                        fixture.resolution(),
                        new QuestionClassification(
                                topic.discipline(),
                                topic,
                                Set.of(TargetRole.ADMINISTRATIVE_ASSISTANT, TargetRole.SCHOOL_SECRETARY)),
                        fixture.references(),
                        fixture.provenance());
                candidates.add(new ApplyQuestionCandidatesUseCase.Candidate(
                        new QuestionOrigin(
                                practice ? QuestionPurpose.PRACTICE_NAMESPACE : "fixture-exam-browser",
                                topic.name().toLowerCase(Locale.ROOT) + "-" + i),
                        content,
                        null));
            }
        for (var result : new ApplyQuestionCandidatesUseCase(store).execute(candidates))
            for (var action : List.of(EditorialDecision.Action.SUBMIT, EditorialDecision.Action.APPROVE)) {
                var q = store.transaction(
                        s -> s.loadForUpdate(result.questionId()).orElseThrow());
                new DecideQuestionUseCase(store)
                        .execute(
                                new EditorialDecision(
                                        action,
                                        q.id(),
                                        result.revisionId(),
                                        q.revision(result.revisionId()).fingerprint(),
                                        "Fixture de navegador, sem validade editorial",
                                        Instant.now(),
                                        Set.of(EditorialDecision.Check.values()),
                                        "Banco Testcontainers exclusivo, não aprovação do acervo",
                                        EditorialDecision.ReviewKind.HUMAN_PEER),
                                q.eligible().map(QuestionRevision::id).orElse(null),
                                q.editorialSequence());
            }
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    static SessionRepository<Session> repository(ConfigurableApplicationContext app) {
        return (SessionRepository) app.getBean(JdbcIndexedSessionRepository.class);
    }

    static String session(SessionRepository<Session> repository, UUID id) {
        var s = repository.createSession();
        s.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(new UserPrincipal(id), null, List.of())));
        repository.save(s);
        return s.getId();
    }
}
