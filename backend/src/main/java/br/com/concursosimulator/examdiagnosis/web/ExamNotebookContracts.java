package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.ExamNotebookUseCases;
import br.com.concursosimulator.examdiagnosis.application.ImageContent;
import br.com.concursosimulator.examdiagnosis.application.QuestionPage;
import br.com.concursosimulator.examdiagnosis.application.QuestionRecord;
import br.com.concursosimulator.examdiagnosis.domain.ExamDiagnosis;
import br.com.concursosimulator.examdiagnosis.domain.ExamText;
import br.com.concursosimulator.examdiagnosis.domain.Letter;
import br.com.concursosimulator.examdiagnosis.domain.StudyPlanPolicy;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Contrato JSON das questões de provas, do caderno de erros, do diagnóstico consolidado e do plano (D5–D7, D9). Records
 * web fechados com mapeadores explícitos; nenhum componente usa tipo de {@code domain}/{@code application}. Opcionais
 * vêm como {@code null}. Gabarito e resolução vêm nulos enquanto a questão está pendente no caderno.
 */
public final class ExamNotebookContracts {
    private ExamNotebookContracts() {}

    // --- Questões de provas ------------------------------------------------------------------------------------------

    /** Referência a uma imagem da questão; os bytes vêm de {@code /images/{sha256}}. */
    public record ExamImageRef(String sha256, String description) {}

    /** Bloco de texto: enunciado ou resolução. */
    public record ExamTextBlock(String text, List<ExamImageRef> images) {
        static ExamTextBlock from(ExamText t) {
            return new ExamTextBlock(
                    t.text(),
                    t.images().stream()
                            .map(i -> new ExamImageRef(i.sha256(), i.description()))
                            .toList());
        }
    }

    public record ExamAlternative(String letter, String text, List<ExamImageRef> images) {}

    /** Gabarito: a letra, ou {@code voided=true} com letra nula para questão anulada pela banca. */
    public record ExamAnswer(String letter, boolean voided) {}

    public record ExamQuestionDiscipline(String key, String name, String canonicalDisciplineId) {}

    public record ExamQuestionSubject(String key, String name, String canonicalTopicId) {}

    /**
     * Questão de prova do dono. {@code notebook}: {@code PENDING}, {@code RESOLVED} ou {@code NOT_IN_NOTEBOOK};
     * {@code answer} e {@code resolution} são nulos enquanto {@code PENDING} (e {@code resolution} também quando a
     * prova não trouxe resolução). {@code markedIncludesKey}: só em dupla marcação, se a letra certa estava entre as
     * marcadas, também enquanto pendente (não revela a letra); nulo nos demais resultados.
     */
    public record ExamQuestionView(
            UUID id,
            UUID examId,
            String examTitle,
            String answerKeySource,
            int number,
            String theme,
            Integer page,
            ExamQuestionDiscipline discipline,
            ExamQuestionSubject subject,
            ExamTextBlock statement,
            List<ExamAlternative> alternatives,
            List<String> marked,
            String outcome,
            Boolean markedIncludesKey,
            String notebook,
            ExamAnswer answer,
            ExamTextBlock resolution,
            int retryCount) {
        static ExamQuestionView from(QuestionRecord r) {
            var q = r.question();
            var status = r.status();
            boolean reveals = status.revealsAnswer();
            var d = r.discipline();
            var s = r.subject();
            return new ExamQuestionView(
                    q.id(),
                    r.examId(),
                    r.examTitle(),
                    r.answerKeySource().name(),
                    q.number(),
                    q.theme().orElse(null),
                    q.page().orElse(null),
                    new ExamQuestionDiscipline(
                            d.key(),
                            d.name(),
                            d.canonical() == null ? null : d.canonical().id()),
                    new ExamQuestionSubject(
                            s.key(),
                            s.name(),
                            s.canonical() == null ? null : s.canonical().id()),
                    ExamTextBlock.from(q.statement()),
                    q.alternatives().stream()
                            .map(a -> {
                                var block = ExamTextBlock.from(a.content());
                                return new ExamAlternative(a.letter().toString(), block.text(), block.images());
                            })
                            .toList(),
                    q.marked().letters().stream().map(Letter::toString).toList(),
                    q.outcome().name(),
                    q.markedIncludesKey().orElse(null),
                    status.name(),
                    reveals
                            ? new ExamAnswer(
                                    q.answerKey()
                                            .correctLetter()
                                            .map(Letter::toString)
                                            .orElse(null),
                                    q.answerKey().isVoided())
                            : null,
                    reveals ? q.resolution().map(ExamTextBlock::from).orElse(null) : null,
                    r.retries().size());
        }
    }

    public record ExamQuestionPage(List<ExamQuestionView> items, int page, int size, long total) {
        static ExamQuestionPage from(QuestionPage p) {
            return new ExamQuestionPage(
                    p.items().stream().map(ExamQuestionView::from).toList(), p.page(), p.size(), p.total());
        }
    }

    /** Imagem referenciada pela questão do dono, em Base64 (D9); {@code description} é o texto alternativo. */
    public record ExamImageContent(String sha256, String mediaType, String description, String base64) {
        static ExamImageContent from(ImageContent c) {
            var image = c.image();
            return new ExamImageContent(
                    image.sha256(),
                    image.mediaType().value(),
                    c.description(),
                    Base64.getEncoder().encodeToString(image.bytes()));
        }
    }

    // --- Caderno: nova tentativa ---------------------------------------------------------------------------------

    /** Corpo de {@code POST .../retries}: ID da operação (UUID gerado pelo cliente) e a letra escolhida. */
    public record RetryRequest(
            @JsonProperty(required = true) String operationId,
            @JsonProperty(required = true) String chosenLetter) {}

    /**
     * Correção da nova tentativa: sempre traz a letra correta e a resolução (nula se a prova não trouxe). {@code
     * notebook} é a situação atual da questão; {@code replayed=true} no reenvio da mesma operação.
     */
    public record RetryOutcome(
            UUID questionId,
            UUID operationId,
            String chosenLetter,
            boolean correct,
            String correctLetter,
            ExamTextBlock resolution,
            String notebook,
            Instant answeredAt,
            boolean replayed) {
        static RetryOutcome from(ExamNotebookUseCases.RetryResult r) {
            var q = r.record().question();
            var retry = r.retry();
            return new RetryOutcome(
                    q.id(),
                    retry.operationId(),
                    retry.chosen().toString(),
                    retry.correct(),
                    q.answerKey().correctLetter().orElseThrow().toString(),
                    q.resolution().map(ExamTextBlock::from).orElse(null),
                    r.record().status().name(),
                    retry.answeredAt(),
                    r.replayed());
        }
    }

    // --- Diagnóstico consolidado -----------------------------------------------------------------------------------

    /** Caderno por assunto: pendentes e resolvidas (só assuntos com questão no caderno). */
    public record ExamNotebookSubject(String key, int pending, int resolved) {}

    public record ExamNotebookProgress(int pending, int resolved, List<ExamNotebookSubject> subjects) {}

    /** Diagnóstico de todas as provas da conta, com o progresso do caderno de erros. */
    public record ExamDiagnosisOverview(ExamContracts.ExamDiagnosisMetrics diagnosis, ExamNotebookProgress notebook) {
        /** {@code notebook.subjects} segue {@code d.priorities()}: a mesma prioridade do diagnóstico da prova (D6). */
        static ExamDiagnosisOverview from(ExamDiagnosis d) {
            var byKey = d.subjects().stream()
                    .collect(Collectors.toMap(ExamDiagnosis.SubjectMetric::key, Function.identity()));
            return new ExamDiagnosisOverview(
                    ExamContracts.ExamDiagnosisMetrics.from(d),
                    new ExamNotebookProgress(
                            d.pending(),
                            d.resolved(),
                            d.priorities().stream()
                                    .map(byKey::get)
                                    .map(s -> new ExamNotebookSubject(s.key(), s.pending(), s.resolved()))
                                    .toList()));
        }
    }

    // --- Plano exam-study-plan/v1 ----------------------------------------------------------------------------------

    /** {@code priority}: decimal com 3 casas, só para exibição; {@code class}: {@code FOCUS} ou {@code MAINTENANCE}. */
    public record StudyPlanSubject(
            int rank,
            String key,
            String name,
            String disciplineKey,
            String canonicalTopicId,
            int q,
            int m,
            int p,
            int r,
            String priority,
            @JsonProperty("class") String subjectClass,
            int minutes) {
        static StudyPlanSubject from(StudyPlanPolicy.Subject s) {
            return new StudyPlanSubject(
                    s.rank(),
                    s.key(),
                    s.name(),
                    s.disciplineKey(),
                    s.canonical() == null ? null : s.canonical().id(),
                    s.q(),
                    s.m(),
                    s.p(),
                    s.r(),
                    s.priority().display().toPlainString(),
                    s.subjectClass().name(),
                    s.minutes());
        }
    }

    /** Simulado de reforço; {@code roleId} nulo quando nenhuma prova tem cargo canônico. */
    public record StudyPlanMock(String roleId, List<String> topicIds, int questionCount) {}

    public record StudyPlanItem(
            String activity, String subjectKey, String canonicalTopicId, int minutes, StudyPlanMock mock) {
        static StudyPlanItem from(StudyPlanPolicy.Item i) {
            var m = i.mock();
            return new StudyPlanItem(
                    i.activity().name(),
                    i.subjectKey(),
                    i.canonical() == null ? null : i.canonical().id(),
                    i.minutes(),
                    m == null
                            ? null
                            : new StudyPlanMock(
                                    m.role() == null ? null : m.role().id(),
                                    m.topics().stream().map(t -> t.id()).toList(),
                                    m.questionCount()));
        }
    }

    public record StudyPlanDay(LocalDate date, String kind, int minutes, List<StudyPlanItem> items) {}

    public record StudyPlan(
            String policy,
            LocalDate today,
            LocalDate examDate,
            int minutesPerDay,
            int horizon,
            List<StudyPlanSubject> subjects,
            List<StudyPlanDay> days) {
        static StudyPlan from(StudyPlanPolicy.Plan p) {
            return new StudyPlan(
                    p.policy(),
                    p.today(),
                    p.examDate(),
                    p.minutesPerDay(),
                    p.horizon(),
                    p.subjects().stream().map(StudyPlanSubject::from).toList(),
                    p.days().stream()
                            .map(d -> new StudyPlanDay(
                                    d.date(),
                                    d.kind().name(),
                                    d.minutes(),
                                    d.items().stream().map(StudyPlanItem::from).toList()))
                            .toList());
        }
    }
}
