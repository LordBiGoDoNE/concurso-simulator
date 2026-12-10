package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.ExamNotebookUseCases;
import br.com.concursosimulator.examdiagnosis.application.StudyPlanUseCase;
import br.com.concursosimulator.identity.application.UserPrincipal;
import br.com.concursosimulator.shared.web.RequestValues;
import java.time.LocalDate;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

/**
 * Diagnóstico consolidado de todas as provas da conta e plano {@code exam-study-plan/v1} (D6, D7, D9). Só tradução
 * HTTP: a faixa válida da data e dos minutos depende do relógio e é decidida pela aplicação. Nada é gravado.
 */
@RestController
public class ExamStudyController {
    private static final Pattern DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");

    private final ExamNotebookUseCases notebook;
    private final StudyPlanUseCase plans;

    public ExamStudyController(ExamNotebookUseCases notebook, StudyPlanUseCase plans) {
        this.notebook = notebook;
        this.plans = plans;
    }

    @GetMapping("/api/v1/me/exam-diagnosis")
    public ResponseEntity<ExamNotebookContracts.ExamDiagnosisOverview> overview(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @RequestParam MultiValueMap<String, String> params) {
        ExamQuestionController.parameters(params, Set.of());
        return ExamQuestionController.ok(
                ExamNotebookContracts.ExamDiagnosisOverview.from(notebook.overview(principal.id())));
    }

    /** {@code examDate} no formato {@code AAAA-MM-DD} e {@code minutesPerDay} inteiro, ambos obrigatórios. */
    @GetMapping("/api/v1/me/exam-study-plan")
    public ResponseEntity<ExamNotebookContracts.StudyPlan> plan(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @RequestParam MultiValueMap<String, String> params) {
        var names = Set.of("examDate", "minutesPerDay");
        ExamQuestionController.parameters(params, names);
        RequestValues.require(params.keySet().equals(names));
        var text = params.getFirst("examDate");
        RequestValues.require(DATE.matcher(text).matches());
        var examDate = RequestValues.parse(() -> {
            try {
                return LocalDate.parse(text);
            } catch (java.time.format.DateTimeParseException invalid) {
                throw new IllegalArgumentException("Data inválida", invalid);
            }
        });
        int minutes = ExamQuestionController.numberOr(params, "minutesPerDay", -1);
        return ExamQuestionController.ok(
                ExamNotebookContracts.StudyPlan.from(plans.plan(principal.id(), examDate, minutes)));
    }
}
