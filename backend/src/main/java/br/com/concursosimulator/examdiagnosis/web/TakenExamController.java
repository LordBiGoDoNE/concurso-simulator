package br.com.concursosimulator.examdiagnosis.web;

import br.com.concursosimulator.examdiagnosis.application.TakenExamUseCases;
import br.com.concursosimulator.identity.application.UserPrincipal;
import br.com.concursosimulator.shared.web.RequestValues;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

/**
 * Provas realizadas da conta (D9). A segurança já exigiu conta autenticada, sessão válida e CSRF; aqui só há
 * tradução HTTP. Prova de outro dono é indistinguível de inexistente (404). Nenhum parâmetro de consulta é aceito.
 */
@RestController
public class TakenExamController {
    private static final Pattern UUID_TEXT =
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    private final TakenExamUseCases exams;

    public TakenExamController(TakenExamUseCases exams) {
        this.exams = exams;
    }

    /** Corpo bruto: o leitor da aplicação valida o pacote inteiro (UTF-8, campos, duplicados) antes de gravar. */
    @PostMapping("/api/v1/me/taken-exams")
    public ResponseEntity<ExamContracts.TakenExamImported> importExam(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @RequestParam MultiValueMap<String, String> params,
            @RequestBody(required = false) byte[] body) {
        RequestValues.require(params.isEmpty());
        var result = exams.importExam(principal.id(), body == null ? new byte[0] : body);
        return ResponseEntity.status(result.replayed() ? 200 : 201)
                .cacheControl(CacheControl.noStore())
                .body(ExamContracts.TakenExamImported.from(result));
    }

    @GetMapping("/api/v1/me/taken-exams")
    public ResponseEntity<ExamContracts.TakenExamList> list(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @RequestParam MultiValueMap<String, String> params) {
        RequestValues.require(params.isEmpty());
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ExamContracts.TakenExamList.from(exams.list(principal.id())));
    }

    @GetMapping("/api/v1/me/taken-exams/{id}")
    public ResponseEntity<ExamContracts.TakenExamDiagnosis> report(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @PathVariable String id,
            @RequestParam MultiValueMap<String, String> params) {
        RequestValues.require(params.isEmpty());
        var report = exams.report(principal.id(), examId(id)).orElseThrow(ExamFailureAdvice.NotFound::new);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ExamContracts.TakenExamDiagnosis.from(report));
    }

    @DeleteMapping("/api/v1/me/taken-exams/{id}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal(errorOnInvalidType = true) UserPrincipal principal,
            @PathVariable String id,
            @RequestParam MultiValueMap<String, String> params) {
        RequestValues.require(params.isEmpty());
        if (!exams.delete(principal.id(), examId(id))) throw new ExamFailureAdvice.NotFound();
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static UUID examId(String id) {
        RequestValues.require(UUID_TEXT.matcher(id).matches());
        return UUID.fromString(id);
    }
}
