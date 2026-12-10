package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.ExamNotebookUseCases;
import br.com.concursosimulator.examdiagnosis.application.QuestionFilter;
import br.com.concursosimulator.examdiagnosis.application.QuestionPage;
import br.com.concursosimulator.examdiagnosis.domain.Letter;
import br.com.concursosimulator.examdiagnosis.domain.NotebookStatus;
import br.com.concursosimulator.examdiagnosis.domain.QuestionOutcome;
import br.com.concursosimulator.identity.application.UserPrincipal;
import br.com.concursosimulator.questionbank.domain.Topic;
import br.com.concursosimulator.shared.web.RequestValues;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

/**
 * Questões de provas da conta, imagens e novas tentativas do caderno (D5, D9). A segurança já exigiu conta
 * autenticada, sessão válida e CSRF; aqui só há tradução HTTP. Questão ou imagem de outro dono é indistinguível de
 * inexistente (404). Parâmetro de consulta desconhecido, vazio ou repetido é 400.
 */
@RestController
@RequestMapping("/api/v1/me/exam-questions")
public class ExamQuestionController {
    static final Pattern UUID_TEXT =
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final Pattern KEY = Pattern.compile("[a-z0-9][a-z0-9-]{0,63}");
    private static final Pattern SHA256 = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern NUMBER = Pattern.compile("[0-9]{1,9}");
    private static final Set<String> FILTERS =
            Set.of("examId", "disciplineKey", "subjectKey", "topicId", "outcome", "notebook", "page", "size");

    private final ExamNotebookUseCases notebook;

    public ExamQuestionController(ExamNotebookUseCases notebook) {
        this.notebook = notebook;
    }

    @GetMapping
    public ResponseEntity<ExamNotebookContracts.ExamQuestionPage> questions(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @RequestParam MultiValueMap<String, String> params) {
        parameters(params, FILTERS);
        var filter = new QuestionFilter(
                optional(params, "examId", ExamQuestionController::uuid),
                optional(params, "disciplineKey", ExamQuestionController::key),
                optional(params, "subjectKey", ExamQuestionController::key),
                optional(params, "topicId", t -> RequestValues.parse(() -> Topic.fromId(t))),
                optional(params, "outcome", o -> RequestValues.parse(() -> QuestionOutcome.valueOf(o))),
                optional(params, "notebook", n -> RequestValues.parse(() -> NotebookStatus.valueOf(n))));
        int page = numberOr(params, "page", 0);
        int size = numberOr(params, "size", QuestionPage.DEFAULT_SIZE);
        var request = RequestValues.parse(() -> new QuestionPage.Request(page, size));
        return ok(ExamNotebookContracts.ExamQuestionPage.from(notebook.questions(principal.id(), filter, request)));
    }

    @GetMapping("/{questionId}")
    public ResponseEntity<ExamNotebookContracts.ExamQuestionView> question(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @PathVariable String questionId,
            @RequestParam MultiValueMap<String, String> params) {
        parameters(params, Set.of());
        var record = notebook.question(principal.id(), uuid(questionId)).orElseThrow(ExamFailureAdvice.NotFound::new);
        return ok(ExamNotebookContracts.ExamQuestionView.from(record));
    }

    @GetMapping("/{questionId}/images/{sha256}")
    public ResponseEntity<ExamNotebookContracts.ExamImageContent> image(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @PathVariable String questionId,
            @PathVariable String sha256,
            @RequestParam MultiValueMap<String, String> params) {
        parameters(params, Set.of());
        var id = uuid(questionId);
        RequestValues.require(SHA256.matcher(sha256).matches());
        var image = notebook.image(principal.id(), id, sha256).orElseThrow(ExamFailureAdvice.NotFound::new);
        return ok(ExamNotebookContracts.ExamImageContent.from(image));
    }

    /** 201 com a correção; 200 no reenvio da mesma operação, sem gravar outra tentativa. */
    @PostMapping("/{questionId}/retries")
    public ResponseEntity<ExamNotebookContracts.RetryOutcome> retry(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @PathVariable String questionId,
            @RequestBody ExamNotebookContracts.RetryRequest body,
            @RequestParam MultiValueMap<String, String> params) {
        parameters(params, Set.of());
        var id = uuid(questionId);
        RequestValues.require(body != null);
        var operation = uuid(body.operationId());
        var chosen = RequestValues.parse(() -> Letter.of(body.chosenLetter()));
        var result = notebook.retry(principal.id(), id, operation, chosen);
        return ResponseEntity.status(result.replayed() ? 200 : 201)
                .cacheControl(CacheControl.noStore())
                .body(ExamNotebookContracts.RetryOutcome.from(result));
    }

    static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    /** Só os nomes permitidos, cada um uma única vez e não vazio. */
    static void parameters(MultiValueMap<String, String> params, Set<String> allowed) {
        RequestValues.require(allowed.containsAll(params.keySet())
                && params.values().stream()
                        .allMatch(v -> v.size() == 1 && !v.getFirst().isBlank()));
    }

    static UUID uuid(String text) {
        RequestValues.require(text != null && UUID_TEXT.matcher(text).matches());
        return UUID.fromString(text);
    }

    private static String key(String text) {
        RequestValues.require(KEY.matcher(text).matches());
        return text;
    }

    static int numberOr(MultiValueMap<String, String> params, String name, int fallback) {
        var value = params.getFirst(name);
        if (value == null) return fallback;
        RequestValues.require(NUMBER.matcher(value).matches());
        return Integer.parseInt(value);
    }

    private static <T> T optional(MultiValueMap<String, String> params, String name, Function<String, T> conversion) {
        var value = params.getFirst(name);
        return value == null ? null : conversion.apply(value);
    }
}
